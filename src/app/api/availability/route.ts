import { db } from '@/server/db'
import { filter } from '@/lib/validation'
import { route, limit, ip } from '@/server/http'
import { available, quote } from '@/server/availability'
export const POST = route(async (r) => {
  await limit('slots' + ip(r), 300)
  const f = filter.parse(await r.json()),
    { total, minutes } = await quote(db, f)
  const { slots } = await available(db, f, minutes)
  return { total, minutes, times: slots.map((s) => s.start) }
})
