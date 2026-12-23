import { test, expect } from 'vitest'
import { booking, phone } from '../../src/lib/validation'
import { summary } from '../../src/lib/reports'
import type { VisitData } from '../../src/server/bookings'
import { dayOf, midnight } from '../../src/lib/date'
import { password, verify } from '../../src/server/security'
test('rejects malformed phone numbers, empty orders, duplicates and wrong passwords', async () => {
  expect(phone.parse('+374 (91) 123-456')).toBe('+37491123456')
  expect(phone.safeParse('+374').success).toBe(false)
  const id = crypto.randomUUID()
  expect(booking.shape.services.safeParse([id, id]).success).toBe(false)
  expect(booking.shape.services.safeParse([]).success).toBe(false)
  const value = await password('correct-password')
  expect(await verify('wrong', value)).toBe(false)
  expect(await verify('correct-password', value)).toBe(true)
})
test('revenue follows payment date, expected value and distinct visitors follow appointment date', () => {
  const a = midnight('2032-01-01')
  const row = (
    start: number,
    total: number,
    status: string,
    phone: string,
    paidAt: number | null = null,
  ) => ({ start, total, status, phone, paidAt }) as VisitData
  const v = [
    row(a - 1, 500, 'DONE', '1', a),
    row(a, 100, 'CONFIRMED', '1'),
    row(a, 200, 'CONFIRMED', '2'),
    row(a, 400, 'CANCELLED', '3'),
    row(a + 100, 10, 'CONFIRMED', '4'),
  ]
  const r = summary(v, a, a + 100)
  expect(r).toMatchObject({ expected: 300, revenue: 500, new: 1, returning: 1, cancelled: 1 })
  expect(r.days[dayOf(a)]).toBe(500)
})
