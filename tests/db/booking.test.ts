import { it, expect, afterAll } from 'vitest'
import { db } from '../../src/server/db'
import { available, quote } from '../../src/server/availability'
import { reserve, change, guest } from '../../src/server/bookings'
import { dayOf, midnight, dayMs } from '../../src/lib/date'
afterAll(() => db.$disconnect())
it('one winner under contention, idempotent replay, rollback and cancellation', async () => {
  const services = (await db.service.findMany({ where: { rank: { in: [0, 1] } } })).map((s) => s.id)
  const f = { services, classId: 0 }
  const { minutes, total } = await quote(db, f)
  const { slots } = await available(db, f, minutes)
  const slot = slots.find((s) => s.start >= midnight(dayOf()) + 3 * dayMs)!
  const o = {
    ...f,
    staffId: slot.staffId,
    minutes,
    total,
    start: slot.start,
    make: 'BMW',
    model: 'X3',
    name: 'Test',
    phone: '+37400000100',
    lang: 'ru' as const,
    email: '',
    note: '',
    plate: '',
    requestKey: crypto.randomUUID(),
  }
  const b = { ...o, requestKey: crypto.randomUUID() }
  const result = await Promise.allSettled([reserve(o), reserve(b)])
  expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(result.find((r) => r.status === 'rejected')?.reason.status).toBe(409)
  const saved = await reserve(result[0].status === 'fulfilled' ? o : b)
  expect(saved.fresh).toBe(false)
  const { token, visit } = saved
  expect(await db.job.count({ where: { bookingId: visit.id } })).toBe(4)
  await expect(guest(db, 'bad')).rejects.toThrow('denied')
  const base = { id: visit.id, version: 0 }
  await expect(
    change({ ...base, action: 'move', start: slot.start + 10 }, undefined, token),
  ).rejects.toThrow('conflict')
  expect(+(await guest(db, token)).start).toBe(o.start)
  const changed = await change(
    {
      ...base,
      action: 'move',
      start: slots.find((s) => s.staffId === o.staffId && s.start > o.start)!.start,
    },
    undefined,
    token,
  )
  const cancelled = await change(
    { ...base, action: 'status', status: 'CANCELLED', version: changed.version },
    undefined,
    token,
  )
  expect(cancelled.status).toBe('CANCELLED')
  expect((await available(db, f, minutes, o.start)).slots).toHaveLength(1)
  await db.access.update({ where: { bookingId: visit.id }, data: { revoked: true } })
  await expect(guest(db, token)).rejects.toThrow('denied')
})
