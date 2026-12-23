import { ZodError } from 'zod'
import { NextRequest, NextResponse } from 'next/server'
import { check, db, Problem } from './db'
import { digest } from './security'
export function origin() {
  return new URL(process.env.APP_URL || 'http://localhost:3000').origin
}
export async function limit(key: string, max: number) {
  const now = Date.now(),
    bucket = Math.floor(now / 600000)
  const row = await db.limit.upsert({
    where: { key: digest(key + ':' + bucket) },
    update: { hits: { increment: 1 } },
    create: { key: digest(key + ':' + bucket), expires: new Date(now + 1200000) },
  })
  check(row.hits <= max, 'limited', 429)
}
export function ip(r: Request) {
  return r.headers.get('x-vercel-forwarded-for') || r.headers.get('x-real-ip') || 'local'
}
export function route(fn: (r: NextRequest) => Promise<unknown>, trusted = false) {
  return async (r: NextRequest) => {
    try {
      if (r.method !== 'GET' && !trusted) {
        const incoming = r.headers.get('origin')
        const url = origin()
        const loopback =
          !process.env.VERCEL &&
          url.startsWith('http://localhost:') &&
          incoming === url.replace('localhost', '127.0.0.1')
        check(incoming === url || loopback, 'denied', 403)
        check(
          !r.headers.get('sec-fetch-site') || r.headers.get('sec-fetch-site') === 'same-origin',
          'denied',
          403,
        )
        check(Number(r.headers.get('content-length')) <= 5000000)
      }
      const value = await fn(r)
      const res = value instanceof Response ? value : NextResponse.json(value ?? { ok: true })
      res.headers.set('Cache-Control', 'private, no-store')
      return res
    } catch (e) {
      const code = e && typeof e === 'object' && 'code' in e ? e.code : ''
      const err =
        e instanceof Problem
          ? e
          : e instanceof ZodError || e instanceof SyntaxError || code === 'P2002' || code === 'P2025'
            ? new Problem('invalid')
            : new Problem('error', 500)
      if (err.status === 500)
        console.error(
          'VANTA',
          r.nextUrl.pathname,
          e instanceof Error ? e.name : 'server error',
          e && typeof e === 'object' && 'code' in e ? e.code : '',
        )
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  }
}
