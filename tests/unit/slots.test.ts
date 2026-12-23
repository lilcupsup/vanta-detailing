import { expect, test } from 'vitest'
import { findSlots, canChange } from '../../src/server/availability'
import { dayOf, midnight, minute, dayMs, clock } from '../../src/lib/date'
import { messages, langs } from '../../src/lib/i18n'
const rules = { step: 15, horizon: 1, lead: 60, buffer: 0 }
const start = midnight('2030-01-01')
const team = ['CENTER', 'BAY', 'STAFF'].map((kind) => ({
  kind,
  id: kind,
  shifts: [{ weekday: 2, start: 540, end: 720 }],
  breaks: [],
}))
test('Yerevan day boundaries and lead time', () => {
  expect(dayOf(start - 1)).toBe('2029-12-31')
  expect(dayOf(start)).toBe('2030-01-01')
  expect(findSlots(rules, 60, team, [], start + 540 * minute).map((s) => clock(s.start))).toEqual([
    '10:00',
    '10:15',
    '10:30',
    '10:45',
    '11:00',
  ])
  expect(findSlots(rules, 60, team, [], start, start + dayMs)).toHaveLength(0)
  expect(canChange(start, 180, start - 180 * minute)).toBe(true)
  expect(canChange(start, 180, start - 179 * minute)).toBe(false)
})
test('buffer, leave, breaks, bay conflict and staff availability', () => {
  const t = start + 540 * minute
  const events = [
    { start: new Date(t + 75 * minute), until: new Date(t + 90 * minute), staffId: 'X', bayId: 'BAY' },
  ]
  expect(
    findSlots({ ...rules, buffer: 15 }, 60, team, events, start).map((s) => clock(s.start)),
  ).toEqual(['09:00', '10:30', '10:45'])
  for (const member of team) {
    const closed = team.map((r) =>
      r === member ? { ...r, breaks: [{ start: new Date(t), end: new Date(start + dayMs) }] } : r,
    )
    expect(findSlots(rules, 30, closed, [], start)).toEqual([])
  }
  expect(findSlots(rules, 30, team.slice(1), [], start)).toEqual([])
})
test('translations are complete', () => {
  for (const l of langs) expect(Object.values(messages(l)).every(Boolean)).toBe(true)
})
