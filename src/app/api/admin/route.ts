import { staff } from '@/auth'
import { route } from '@/server/http'
import { command, configure } from '@/server/manage'
import { load, timesFor } from '@/server/bookings'
import { db } from '@/server/db'
import { z } from 'zod'
export const GET = route(async (r) => {
  await staff(true)
  const id = z.uuid().parse(r.nextUrl.searchParams.get('id'))
  const person = z
    .uuid()
    .optional()
    .parse(r.nextUrl.searchParams.get('staff') || undefined)
  return timesFor(await load(db, id), person)
})
export const POST = route(async (r) => configure(await staff(true), command.parse(await r.json())))
