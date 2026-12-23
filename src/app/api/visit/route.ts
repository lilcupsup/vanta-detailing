import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/server/db'
import { route, origin, ip, limit } from '@/server/http'
import { action, change, guest, present, timesFor } from '@/server/bookings'
const cookie = 'vanta-visit'
export const GET = route(async (r) => {
  const v = await guest(db, r.cookies.get(cookie)?.value)
  return r.nextUrl.searchParams.has('times') ? timesFor(v) : present(v)
})
export const POST = route(async (r) => {
  await limit('guest' + ip(r), 70)
  const data = await r.json()
  if (data.token) {
    const token = z.string().length(43).parse(data.token)
    const v = await guest(db, token)
    const res = NextResponse.json(present(v))
    res.cookies.set(cookie, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: origin().startsWith('https:'),
      path: '/api/visit',
      maxAge: 7200,
    })
    return res
  }
  return change(action.parse(data), undefined, r.cookies.get(cookie)?.value)
})
