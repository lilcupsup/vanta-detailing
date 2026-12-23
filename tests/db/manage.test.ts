import { expect, it, afterAll } from 'vitest'
import { db } from '../../src/server/db'
import { configure, workspace } from '../../src/server/manage'
import { change } from '../../src/server/bookings'
import { linkCode, bind, dispatch } from '../../src/server/jobs'
import { summary, utilization } from '../../src/lib/reports'
import { midnight, dayOf, minute, dayMs } from '../../src/lib/date'
import type { Actor } from '../../src/auth'
async function person(email: string): Promise<Actor> {
  const u = await db.user.findUniqueOrThrow({
    where: { email: email + '@vanta.test' },
    include: { resource: true },
  })
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    name: u.name,
    linked: false,
    alerts: true,
    staffId: u.resource?.id,
    lang: 'ru',
  }
}
afterAll(() => db.$disconnect())
it('restricts employees and blocks closing a bay with a confirmed appointment', async () => {
  const owner = await person('owner'),
    staff = await person('staff5')
  const all = await workspace(owner),
    own = await workspace(staff)
  expect(own.admin).toBeNull()
  expect(own.visits.every((v) => v.staffId === staff.staffId)).toBe(true)
  const v = all.visits.find(
    (v) => v.status === 'CONFIRMED' && v.staffId !== staff.staffId && v.start > Date.now(),
  )!
  const cmd = {
    op: 'closure' as const,
    resourceId: v.bayId,
    start: v.start,
    end: v.until,
    reason: 'test',
  }
  await expect(configure(staff, cmd)).rejects.toThrow('denied')
  await expect(configure(owner, cmd)).rejects.toThrow('busy')
  await expect(
    change({ action: 'status', status: 'STARTED', id: v.id, version: v.version }, staff),
  ).rejects.toThrow('denied')
  const day = midnight(dayOf(v.start))
  const report = summary(all.visits, day, day + dayMs)
  expect(report.expected).toBe(
    report.valid.filter((x) => !x.paidAt && x.status === 'CONFIRMED').reduce((a, x) => a + x.total, 0),
  )
  expect(summary([], day, day + dayMs).revenue).toBe(0)
  expect(utilization([], all.admin!.resources, day, day).every((r) => !r.percent)).toBe(true)
})
it('Telegram link is one-use and a transient delivery failure is retried only once', async () => {
  const user = await person('staff5')
  const code = await linkCode(user, 'ru')
  const start = midnight(dayOf()) + 481 * minute
  try {
    await db.job.create({
      data: {
        key: crypto.randomUUID(),
        userId: user.id,
        event: 'CANCELLED',
        version: 1,
        due: new Date(start - 1000),
      },
    })
    await bind(code, 'mock-chat')
    expect(await db.job.count({ where: { userId: user.id, state: 'WAIT' } })).toBe(0)
    await expect(bind(code, 'another')).rejects.toThrow('denied')
    await db.job.deleteMany({ where: { userId: user.id, event: 'daily' } })
    await db.job.updateMany({
      where: { state: 'WAIT', userId: { not: user.id } },
      data: { state: 'SKIP' },
    })
    let attempts = 0
    const send = async () => {
      attempts++
      if (attempts === 1) throw Error('fake')
    }
    expect((await dispatch(send, start)).sent).toBe(0)
    expect((await dispatch(send, start + minute)).sent).toBe(0)
    await Promise.all([dispatch(send, start + 3 * minute), dispatch(send, start + 3 * minute)])
    expect(attempts).toBe(2)
  } finally {
    await db.user.update({ where: { id: user.id }, data: { chat: null } })
  }
})
it('guest, owner, specialist and payment share one lifecycle, history survives rate changes', async () => {
  const owner = await person('owner')
  const { available, quote } = await import('../../src/server/availability')
  const { reserve } = await import('../../src/server/bookings')
  const initial = await workspace(owner)
  const service = initial.admin!.services.find((s) => s.rank === 0)!
  const f = { services: [service.id], classId: 0 }
  const { total, minutes } = await quote(db, f)
  const slot = (await available(db, f, minutes)).slots.find((s) => s.start > Date.now() + dayMs)!
  const result = await reserve(
    {
      ...f,
      total,
      minutes,
      staffId: slot.staffId,
      start: slot.start,
      make: 'Audi',
      model: 'S3',
      phone: '+37400000101',
      email: '',
      plate: '',
      note: '',
      name: 'Test',
      lang: 'en',
      requestKey: crypto.randomUUID(),
    },
    owner.email,
  )
  const id = result.visit.id
  const staff = await person(
    initial.admin!.resources.find((r) => r.id === slot.staffId)!.user!.email.split('@')[0],
  )
  expect((await workspace(staff)).visits.some((v) => v.id === id)).toBe(true)
  const rate = service.rates[0],
    where = { serviceId_classId: { serviceId: service.id, classId: 0 } }
  try {
    await db.rate.update({ where, data: { price: rate.price + 100 } })
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).total).toBe(total)
  } finally {
    await db.rate.update({ where, data: { price: rate.price } })
  }
  // Place this test fixture in the past to exercise the actual status transition rules.
  const past = Date.UTC(2004, 0, 1) - (await db.booking.count()) * dayMs
  await db.booking.update({
    where: { id },
    data: {
      start: new Date(past),
      end: new Date(past + minutes * minute),
      until: new Date(past + minutes * minute),
    },
  })
  const start = await change({ action: 'status', status: 'STARTED', id, version: 0 }, staff)
  const end = await change({ action: 'status', status: 'DONE', id, version: start.version }, staff)
  await expect(change({ action: 'paid', paid: true, id, version: end.version }, staff)).rejects.toThrow(
    'denied',
  )
  const paid = await change({ action: 'paid', paid: true, id, version: end.version }, owner)
  expect(summary([paid], paid.paidAt!, paid.paidAt! + 1).revenue).toBe(total)
})
