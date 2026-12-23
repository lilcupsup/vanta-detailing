import { dayMs, dayOf, midnight, minute, weekday } from '../lib/date'
import { Tx, check } from './db'
import type { Filter } from '../lib/validation'
import type { Settings, Shift, Closure } from '../generated/client'

export const occupied = ['CONFIRMED', 'STARTED', 'DONE'] as const
export type Block = { start: Date; until: Date; staffId: string; bayId: string }
type Work = {
  id: string
  kind: string
  shifts: Pick<Shift, 'weekday' | 'start' | 'end'>[]
  breaks: Pick<Closure, 'start' | 'end'>[]
}
export const overlap = (a: number, b: number, c: number, d: number) => a < d && c < b
export function open(r: Work, start: number, end: number, day: string, dayStart: number) {
  return (
    r.shifts.some(
      (s) =>
        s.weekday === weekday(day) &&
        dayStart + s.start * minute <= start &&
        dayStart + s.end * minute >= end,
    ) && !r.breaks.some((v) => overlap(start, end, +v.start, +v.end))
  )
}
export function canChange(start: number, cutoff: number, now = Date.now()) {
  return start - now >= cutoff * minute && start > now
}
export function findSlots(
  settings: Pick<Settings, 'step' | 'horizon' | 'lead' | 'buffer'>,
  duration: number,
  resources: Work[],
  occupied: Block[],
  now: number,
  only?: number,
) {
  const first = midnight(dayOf(now)),
    last = first + dayMs * settings.horizon
  const center = resources.find((r) => r.kind === 'CENTER')
  const staff = resources.filter((r) => r.kind === 'STAFF'),
    bays = resources.filter((r) => r.kind === 'BAY')
  const slots: { start: number; staffId: string; bayId: string }[] = []
  if (!center) return slots
  for (let base = first; base < last; base += dayMs) {
    if (only && (only < base || only >= base + dayMs)) continue
    const day = dayOf(base),
      events = occupied.filter((v) => +v.start < base + dayMs && +v.until > base)
    const loads = new Map(
      resources.map((r) => [
        r.id,
        events
          .filter((v) => v.staffId === r.id || v.bayId === r.id)
          .reduce((n, v) => n + (+v.until - +v.start), 0),
      ]),
    )
    const order = (a: Work, b: Work) => loads.get(a.id)! - loads.get(b.id)! || a.id.localeCompare(b.id)
    staff.sort(order)
    bays.sort(order)
    for (let start = base; start < base + dayMs; start += settings.step * minute) {
      if ((only && only !== start) || start < now + settings.lead * minute) continue
      const end = start + (duration + settings.buffer) * minute
      if (!open(center, start, end, day, base)) continue
      const free = (r: Work) =>
        open(r, start, end, day, base) &&
        !events.some(
          (v) => (v.staffId === r.id || v.bayId === r.id) && overlap(start, end, +v.start, +v.until),
        )
      const s = staff.find(free),
        b = bays.find(free)
      if (s && b) slots.push({ start, staffId: s.id, bayId: b.id })
    }
  }
  return slots
}
export async function quote(t: Tx, f: Filter) {
  const rates = await t.rate.findMany({
    where: {
      classId: f.classId,
      serviceId: { in: f.services },
      service: { active: true, category: { active: true } },
    },
    include: { service: true },
  })
  check(rates.length === f.services.length, 'changed', 409)
  const items = f.services.map((serviceId, rank) => {
    const r = rates.find((v) => v.serviceId === serviceId)!
    return { serviceId, rank, names: r.service.names, minutes: r.minutes, price: r.price }
  })
  return {
    items,
    total: items.reduce((a, i) => a + i.price, 0),
    minutes: items.reduce((a, i) => a + i.minutes, 0),
  }
}
export async function available(t: Tx, f: Filter, duration: number, only?: number, exclude?: string) {
  const settings = await t.settings.findUniqueOrThrow({ where: { id: 1 } })
  const now = Date.now(),
    base = midnight(dayOf(now)),
    from = new Date(base),
    to = new Date(base + settings.horizon * dayMs)
  const resources = await t.resource.findMany({
    where: { active: true },
    include: {
      services: { select: { id: true } },
      shifts: true,
      breaks: { where: { start: { lt: to }, end: { gt: from } } },
    },
  })
  const eligible = resources.filter(
    (r) =>
      r.kind === 'CENTER' ||
      ((r.kind === 'BAY' || !f.staffId || r.id === f.staffId) &&
        f.services.every((id) => r.services.some((v) => v.id === id))),
  )
  const taken = await t.booking.findMany({
    where: {
      id: exclude ? { not: exclude } : undefined,
      status: { in: [...occupied] },
      start: { lt: to },
      until: { gt: from },
    },
    select: { staffId: true, bayId: true, start: true, until: true },
  })
  return { settings, slots: findSlots(settings, duration, eligible, taken, now, only) }
}
