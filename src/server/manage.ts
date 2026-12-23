import { z } from 'zod'
import type { Actor } from '../auth'
import { include, present } from './bookings'
import { check, db, write, Tx } from './db'
import { open } from './availability'
import { dayOf, midnight } from '../lib/date'
import { password } from './security'
import { text, phone } from '../lib/validation'
const title = z.array(text).length(3)
const id = z.uuid(),
  integer = z.int().min(0).max(1440),
  active = z.boolean()
const item = { id: id.optional(), active }
const photo = z
  .string()
  .max(500)
  .regex(
    /^(?:|\/art\/\w+\.webp|\/api\/upload\?id=[a-f0-9-]+|https:\/\/[\w.-]+\.public\.blob\.vercel-storage\.com\/[\w./-]+)$/,
  )
export const command = z.discriminatedUnion('op', [
  z.object({ op: z.literal('category'), ...item, names: title }),
  z.object({
    op: z.literal('service'),
    ...item,
    names: title,
    details: z.array(z.string().max(550)).length(3),
    categoryId: id,
    photo: photo.min(1),
    rates: z
      .array(
        z.object({
          classId: z.int().min(0).max(3),
          price: z.int().min(0).max(10000000),
          minutes: integer.min(1),
        }),
      )
      .length(4),
  }),
  z.object({
    op: z.literal('resource'),
    ...item,
    name: text,
    bio: z.array(z.string().max(90)).max(3),
    photo,
    kind: z.enum(['STAFF', 'BAY']),
    services: z.array(id),
    email: z.email().optional(),
    pass: z.string().min(12).max(160).optional(),
  }),
  z.object({
    op: z.literal('settings'),
    step: integer.min(5).max(60),
    horizon: z.int().min(1).max(90),
    buffer: integer,
    lead: integer,
    cutoff: integer,
    phone,
    address: title,
  }),
  z.object({
    op: z.literal('shift'),
    id: id.optional(),
    resourceId: id,
    weekday: z.int().min(0).max(6),
    start: integer,
    end: integer,
  }),
  z.object({ op: z.literal('closure'), resourceId: id, start: z.int(), end: z.int(), reason: text }),
  z.object({ op: z.literal('remove'), entity: z.enum(['shift', 'closure']), id }),
])
export async function scheduleSafe(t: Tx, resourceId: string) {
  const r = await t.resource.findUniqueOrThrow({
    where: { id: resourceId },
    include: { shifts: true, breaks: true, services: true },
  })
  const list = await t.booking.findMany({
    where: {
      status: { in: ['CONFIRMED', 'STARTED'] },
      until: { gt: new Date() },
      ...(r.kind === 'CENTER' ? {} : { OR: [{ staffId: r.id }, { bayId: r.id }] }),
    },
    include: { items: true },
  })
  const conflicts = list.filter(
    (v) =>
      !r.active ||
      !open(r, +v.start, +v.until, dayOf(v.start), midnight(dayOf(v.start))) ||
      (r.kind !== 'CENTER' && v.items.some((i) => !r.services.some((s) => s.id === i.serviceId))),
  )
  check(!conflicts.length, 'busy:' + conflicts.map((c) => c.number).join(', '), 409)
}
export async function configure(actor: Actor, input: z.infer<typeof command>) {
  check(actor.role === 'OWNER', 'denied', 403)
  const hash = input.op === 'resource' && input.pass ? await password(input.pass) : undefined
  return write(async (t) => {
    let target = 'VANTA'
    switch (input.op) {
      case 'settings': {
        const { step, lead, cutoff, buffer, horizon, address, phone } = input
        await t.settings.update({
          where: { id: 1 },
          data: { step, lead, cutoff, buffer, horizon, address, phone },
        })
        break
      }
      case 'category': {
        const { id, names, active } = input,
          data = { names, active }
        target = (
          id ? await t.category.update({ where: { id }, data }) : await t.category.create({ data })
        ).id
        break
      }
      case 'service': {
        const { id, names, details, active, photo, categoryId, rates } = input
        check(new Set(rates.map((r) => r.classId)).size === 4)
        const data = { names, details, active, photo, categoryId }
        target = (
          id ? await t.service.update({ where: { id }, data }) : await t.service.create({ data })
        ).id
        for (const rate of rates)
          await t.rate.upsert({
            where: { serviceId_classId: { serviceId: target, classId: rate.classId } },
            update: rate,
            create: { ...rate, serviceId: target },
          })
        break
      }
      case 'resource': {
        const { name, bio, photo, kind, active, id, services } = input
        const r = id ? await t.resource.findUniqueOrThrow({ where: { id } }) : null
        check(!r || r.kind === kind)
        let userId = r?.userId
        if (kind === 'STAFF') {
          const email = input.email?.toLowerCase()
          check(email && (userId || hash))
          if (userId)
            await t.user.update({
              where: { id: userId },
              data: {
                email,
                name,
                hash,
                active,
                version: hash || !active ? { increment: 1 } : undefined,
              },
            })
          else
            userId = (
              await t.user.create({ data: { email, name, hash: hash!, role: 'SPECIALIST', active } })
            ).id
        }
        const data = { name, bio, photo, kind, active, userId }
        const ids = services.map((id) => ({ id }))
        target = (
          id
            ? await t.resource.update({ where: { id }, data: { ...data, services: { set: ids } } })
            : await t.resource.create({ data: { ...data, services: { connect: ids } } })
        ).id
        await scheduleSafe(t, target)
        break
      }
      case 'shift': {
        const { resourceId, weekday, start, end } = input
        check(start < end)
        const other = await t.shift.count({
          where: {
            resourceId,
            weekday,
            id: input.id ? { not: input.id } : undefined,
            start: { lt: end },
            end: { gt: start },
          },
        })
        check(!other)
        if (input.id) {
          const original = await t.shift.findUniqueOrThrow({ where: { id: input.id } })
          check(original.resourceId === resourceId)
          await t.shift.update({ where: { id: input.id }, data: { weekday, start, end } })
          await scheduleSafe(t, resourceId)
        } else await t.shift.create({ data: { resourceId, weekday, start, end } })
        target = resourceId
        break
      }
      case 'closure': {
        const { resourceId, start, end, reason } = input
        check(start < end)
        await t.closure.create({
          data: { resourceId, start: new Date(start), end: new Date(end), reason },
        })
        target = resourceId
        await scheduleSafe(t, target)
        break
      }
      case 'remove': {
        const where = { id: input.id }
        target = (
          input.entity === 'shift' ? await t.shift.delete({ where }) : await t.closure.delete({ where })
        ).resourceId
        await scheduleSafe(t, target)
      }
    }
    await t.audit.create({ data: { actor: actor.email, action: input.op, target } })
  })
}
export async function workspace(actor: Actor) {
  const owner = actor.role === 'OWNER'
  check(owner || actor.staffId, 'denied', 403)
  const list = await db.booking.findMany({
    where: owner ? {} : { staffId: actor.staffId },
    include,
    orderBy: { start: 'asc' },
  })
  const visits = list.map((v) => ({ ...present(v), paidAt: owner && v.paidAt ? +v.paidAt : null }))
  const enabled =
    !!process.env.TELEGRAM_BOT_TOKEN &&
    !!process.env.TELEGRAM_BOT_NAME &&
    process.env.VERCEL_ENV !== 'preview'
  if (!owner) return { visits, enabled, admin: null }
  const [resources, categories, services, logs, jobs, settings] = await Promise.all([
    db.resource.findMany({
      include: {
        shifts: { orderBy: [{ weekday: 'asc' }, { start: 'asc' }] },
        breaks: true,
        user: { select: { email: true } },
        services: { select: { id: true } },
      },
      orderBy: { name: 'asc' },
    }),
    db.category.findMany({ orderBy: { id: 'asc' } }),
    db.service.findMany({
      include: { rates: { orderBy: { classId: 'asc' } } },
      orderBy: { rank: 'asc' },
    }),
    db.audit.findMany({ orderBy: { created: 'desc' }, take: 100 }),
    db.job.findMany({
      orderBy: { due: 'desc' },
      take: 100,
      select: {
        key: true,
        event: true,
        state: true,
        due: true,
        tries: true,
        user: { select: { name: true } },
        booking: { select: { number: true } },
      },
    }),
    db.settings.findUniqueOrThrow({ where: { id: 1 } }),
  ])
  return {
    visits,
    enabled,
    admin: {
      settings,
      services,
      categories,
      resources: resources.map((r) => ({
        ...r,
        breaks: r.breaks.map((b) => ({ ...b, start: +b.start, end: +b.end })),
      })),
      logs: logs.map((i) => ({ ...i, created: +i.created })),
      jobs: jobs.map((i) => ({ ...i, due: +i.due })),
    },
  }
}
export type Workspace = Awaited<ReturnType<typeof workspace>>
export type Admin = NonNullable<Workspace['admin']>
