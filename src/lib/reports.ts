import type { Workspace, Admin } from '../server/manage'
import { dayOf, minute, weekday, dayMs } from './date'
export function summary(visits: Workspace['visits'], from: number, to: number) {
  const period = visits.filter((v) => v.start >= from && v.start < to)
  const payments = visits.filter((v) => v.paidAt && v.paidAt >= from && v.paidAt < to)
  const anticipated = period.filter(
    (v) => !v.paidAt && (v.status === 'CONFIRMED' || v.status === 'STARTED'),
  )
  const days: Record<string, number> = {}
  for (const v of payments) {
    const d = dayOf(v.paidAt!)
    days[d] = (days[d] || 0) + v.total
  }
  const valid = period.filter((v) => v.status !== 'MISSED' && v.status !== 'CANCELLED')
  const existing = new Set(
    visits.filter((v) => v.start < from && v.status === 'DONE').map((v) => v.phone),
  )
  const clients = [...new Set(valid.map((v) => v.phone))]
  const returning = clients.filter((id) => existing.has(id)).length
  const sums = (vs: typeof visits) => vs.reduce((a, v) => a + v.total, 0)
  return {
    days,
    period,
    valid,
    returning,
    new: clients.length - returning,
    revenue: sums(payments),
    expected: sums(anticipated),
    cancelled: period.filter((v) => v.status === 'CANCELLED').length,
  }
}
export function utilization(
  visits: Workspace['visits'],
  resources: Admin['resources'],
  from: number,
  to: number,
) {
  const center = resources.find((r) => r.kind === 'CENTER')!
  return resources
    .filter((r) => r.kind !== 'CENTER')
    .map((r) => {
      let free = 0,
        busy = 0
      for (let day = from; day < to; day += dayMs) {
        const wd = weekday(dayOf(day))
        for (const s of r.shifts.filter((s) => s.weekday === wd))
          for (const c of center.shifts.filter((c) => c.weekday === wd)) {
            const a = day + Math.max(s.start, c.start) * minute,
              b = day + Math.min(s.end, c.end) * minute
            if (a >= b) continue
            let cursor = a
            for (const br of [...r.breaks, ...center.breaks].sort((x, y) => x.start - y.start)) {
              if (br.start >= b || br.end <= cursor) continue
              free += Math.max(0, br.start - cursor)
              cursor = Math.min(b, br.end)
            }
            free += b - cursor
          }
      }
      for (const v of visits)
        if (v.staffId === r.id || v.bayId === r.id)
          busy += Math.max(0, Math.min(to, v.until) - Math.max(v.start, from))
      return { r, percent: free ? Math.min(100, Math.round((100 * busy) / free)) : 0 }
    })
}
