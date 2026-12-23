import { put } from '@vercel/blob'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { staff } from '@/auth'
import { route } from '@/server/http'
import { check } from '@/server/db'
import { z } from 'zod'
export const POST = route(async (r) => {
  await staff(true)
  const f = (await r.formData()).get('photo')
  check(
    f instanceof File && f.size <= 4000000 && ['image/png', 'image/jpeg', 'image/webp'].includes(f.type),
  )
  const image = sharp(Buffer.from(await f.arrayBuffer()), { limitInputPixels: 25000000 })
  const info = await image.metadata().catch(() => null)
  check(info && ['png', 'jpeg', 'webp'].includes(info.format))
  const bytes = await image
    .rotate()
    .resize(1500, 1500, { fit: 'inside', withoutEnlargement: true })
    .webp()
    .toBuffer()
  const id = crypto.randomUUID()
  if (process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
    check(process.env.BLOB_READ_WRITE_TOKEN, 'offline')
    const blob = await put('studio/' + id + '.webp', bytes, {
      access: 'public',
      contentType: 'image/webp',
    })
    return { url: blob.url }
  }
  await mkdir('.local/images', { recursive: true })
  await writeFile('.local/images/' + id, bytes)
  return { url: '/api/upload?id=' + id }
})
export const GET = route(async (r) => {
  check(!process.env.VERCEL, 'denied', 404)
  const id = z.uuid().parse(r.nextUrl.searchParams.get('id'))
  const data = await readFile('.local/images/' + id)
  return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'image/webp' } })
})
