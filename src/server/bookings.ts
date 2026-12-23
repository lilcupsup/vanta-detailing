import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Actor } from '../auth'
import { minute } from '../lib/date'
import { Order, contact } from '../lib/validation'
import { db, Tx, check, write } from './db'
import { digest, guestKey } from './security'
import { available, quote, canChange } from './availability'
export const include = {
  staff: { select: { name: true, id: true, userId: true } },
  bay: { select: { name: true } },
  items: { orderBy: { rank: 'asc' as const } },
  vehicle: true,
}
export async function load(t: Tx, id: string) {
  const v = await t.booking.findUnique({ where: { id }, include })
  check(v, 'denied', 403)
  return v
}
export type Full = Awaited<ReturnType<typeof load>>
export function present(v: Full) {
  return {
    id: v.id,
    number: v.number,
    start: +v.start,
    end: +v.end,
    until: +v.until,
    paidAt: v.paidAt ? +v.paidAt : null,
    status: v.status,
    total: v.total,
    name: v.name,
    phone: v.phone,
    email: v.email ?? '',
    note: v.note,
    vehicle: v.vehicle,
    staff: v.staff.name,
    staffId: v.staffId,
    bay: v.bay.name,
    bayId: v.bayId,
    items: v.items,
    version: v.version,
  }
}
export type VisitData = ReturnType<typeof present>
async function events(t: Tx, v: Full, event: string, actor: string, old?: string | null) {
  await t.audit.create({ data: { actor, action: event, target: v.number } })
  await t.job.updateMany({
    where: { bookingId: v.id, state: 'WAIT', event: 'reminder' },
    data: { state: 'SKIP' },
  })
  const users = await t.user.findMany({
    where: {
      active: true,
      alerts: true,
      OR: [{ role: 'OWNER' }, { id: { in: [old, v.staff.userId].filter((s): s is string => !!s) } }],
    },
  })
  for (const u of users) {
    const data = { state: u.chat ? 'WAIT' : 'SKIP', userId: u.id, bookingId: v.id, version: v.version }
    const key = [u.id, v.id, v.version].join(':')
    const removed = u.id === old && old !== v.staff.userId
    await t.job.create({ data: { ...data, key, event: removed ? 'CANCELLED' : event, due: new Date() } })
    const due = new Date(+v.start - 60 * minute)
    if (!removed && v.status === 'CONFIRMED' && due > new Date())
      await t.job.create({ data: { ...data, event: 'reminder', key: key + ':reminder', due } })
  }
}
export function reserve(o: Order, actor = 'guest') {
  return write(async (t) => {
    const existing = await t.booking.findUnique({ where: { requestKey: o.requestKey }, include })
    if (existing) {
      check(
        existing.phone === o.phone && existing.email === (o.email || null) && existing.name === o.name,
        'conflict',
        409,
      )
      return { visit: present(existing), token: guestKey(existing.id, o.requestKey), fresh: false }
    }
    const q = await quote(t, o)
    check(q.total === o.total && q.minutes === o.minutes, 'changed', 409)
    const { slots, settings } = await available(t, o, q.minutes, o.start)
    const slot = slots[0]
    check(slot, 'conflict', 409)
    const customer = await t.customer.upsert({
      where: { phone: o.phone },
      create: { phone: o.phone, name: o.name, email: o.email || null },
      update: {},
    })
    const car = {
      customerId: customer.id,
      classId: o.classId,
      make: o.make,
      model: o.model,
      plate: o.plate,
    }
    const vehicle = await t.vehicle.upsert({
      where: { customerId_classId_make_model_plate: car },
      create: car,
      update: {},
    })
    const id = crypto.randomUUID(),
      token = guestKey(id, o.requestKey)
    const end = o.start + q.minutes * minute
    const v = await t.booking.create({
      data: {
        id,
        requestKey: o.requestKey,
        number: 'VT-' + randomBytes(4).toString('hex').toUpperCase(),
        name: o.name,
        phone: o.phone,
        email: o.email || null,
        note: o.note,
        lang: o.lang,
        customerId: customer.id,
        vehicleId: vehicle.id,
        staffId: slot.staffId,
        bayId: slot.bayId,
        start: new Date(o.start),
        end: new Date(end),
        until: new Date(end + settings.buffer * minute),
        items: { create: q.items },
        total: q.total,
        access: { create: { digest: digest(token), expires: new Date(end + 7 * 86400000) } },
      },
      include,
    })
    await events(t, v, 'CONFIRMED', actor)
    return { visit: present(v), token, fresh: true }
  })
}
export async function guest(t: Tx, token?: string) {
  check(token, 'denied', 403)
  const access = await t.access.findUnique({ where: { digest: digest(token) } })
  check(access && !access.revoked && access.expires > new Date(), 'denied', 403)
  return load(t, access.bookingId)
}
const common = z.object({ id: z.uuid(), version: z.int().nonnegative() })
export const action = z.discriminatedUnion('action', [
  common.extend({ action: z.literal('move'), start: z.int().positive(), staffId: z.uuid().optional() }),
  common.extend({
    action: z.literal('status'),
    status: z.enum(['STARTED', 'DONE', 'CANCELLED', 'MISSED']),
    reason: z.string().trim().max(200).optional(),
  }),
  common.extend({ action: z.literal('paid'), paid: z.boolean() }),
  common.extend({ action: z.literal('edit'), ...contact.shape }),
])
export type Change = z.infer<typeof action>
export async function timesFor(v: Full, staffId = v.staffId) {
  const f = { services: v.items.map((i) => i.serviceId), classId: v.vehicle.classId, staffId }
  const { slots } = await available(db, f, (+v.end - +v.start) / minute, undefined, v.id)
  return {
    times: slots.map((s) => s.start).filter((time) => time !== +v.start || staffId !== v.staffId),
  }
}
export function change(input: Change, actor?: Actor, token?: string) {
  return write(async (t) => {
    const v = actor ? await load(t, input.id) : await guest(t, token)
    const owner = actor?.role === 'OWNER'
    check(input.id === v.id && (!actor || owner || actor.staffId === v.staffId), 'denied', 403)
    check(v.version === input.version, 'conflict', 409)
    const settings = await t.settings.findUniqueOrThrow({ where: { id: 1 } })
    if (!actor) {
      check(
        input.action === 'move' || (input.action === 'status' && input.status === 'CANCELLED'),
        'denied',
        403,
      )
      check(canChange(+v.start, settings.cutoff), 'expired', 409)
    }
    const where = { id: v.id },
      version = { increment: 1 },
      who = actor?.email ?? 'guest'
    if (input.action === 'move') {
      check((owner || !actor) && v.status === 'CONFIRMED', 'denied', 403)
      const staffId = (owner && input.staffId) || v.staffId
      const f = { staffId, services: v.items.map((i) => i.serviceId), classId: v.vehicle.classId }
      const duration = (+v.end - +v.start) / minute
      const { slots } = await available(t, f, duration, input.start, v.id)
      check(slots[0], 'conflict', 409)
      const end = input.start + duration * minute
      const next = await t.booking.update({
        where,
        data: {
          version,
          staffId,
          bayId: slots[0].bayId,
          start: new Date(input.start),
          end: new Date(end),
          until: new Date(end + settings.buffer * minute),
        },
        include,
      })
      await t.access.updateMany({
        where: { bookingId: v.id },
        data: { expires: new Date(end + 7 * 86400000) },
      })
      await events(t, next, 'move', who, v.staff.userId)
      return present(next)
    }
    if (input.action === 'status') {
      const status = input.status
      check(
        (v.status === 'CONFIRMED' && status !== 'DONE') || (v.status === 'STARTED' && status === 'DONE'),
      )
      if (status === 'CANCELLED') {
        check(!actor || owner, 'denied', 403)
        if (owner && !canChange(+v.start, settings.cutoff)) check(input.reason)
      } else check(actor && +v.start <= Date.now(), 'denied', 403)
      const next = await t.booking.update({ where, data: { version, status }, include })
      await events(t, next, status, who)
      if (input.reason)
        await t.audit.create({ data: { actor: who, action: input.reason, target: v.number } })
      return present(next)
    }
    check(owner, 'denied', 403)
    if (input.action === 'paid') {
      check(!input.paid || !['CANCELLED', 'MISSED'].includes(v.status))
      await t.booking.update({ where, data: { paidAt: input.paid ? (v.paidAt ?? new Date()) : null } })
    } else {
      const { name, phone, email, note, plate } = input
      const customer = await t.customer.upsert({
        where: { phone },
        create: { name, email, phone },
        update: { name, email },
      })
      const { classId, make, model } = v.vehicle,
        car = { classId, make, model, plate, customerId: customer.id }
      const vehicle = await t.vehicle.upsert({
        where: { customerId_classId_make_model_plate: car },
        create: car,
        update: {},
      })
      await t.booking.update({
        where,
        data: {
          name,
          phone,
          note,
          email: email || null,
          customerId: customer.id,
          vehicleId: vehicle.id,
        },
      })
    }
    await t.audit.create({ data: { actor: who, action: input.action, target: v.number } })
    return present(await load(t, v.id))
  })
}
