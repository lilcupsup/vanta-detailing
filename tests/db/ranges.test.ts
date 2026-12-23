import { it, expect, afterAll } from 'vitest'
import { db } from '../../src/server/db'
afterAll(() => db.$disconnect())
it('Postgres rejects overlapping staff and bay independently but accepts touching visits', async () => {
  const { id, ...base } = await db.booking.findFirstOrThrow({
    where: { number: { startsWith: 'VT-10' } },
  })
  expect(id).toBeTruthy()
  const staffId = (
    await db.resource.findFirstOrThrow({ where: { kind: 'STAFF', NOT: { id: base.staffId } } })
  ).id
  const bayId = (await db.resource.findFirstOrThrow({ where: { kind: 'BAY', NOT: { id: base.bayId } } }))
    .id
  const probe = (staff: string, bay: string, offset: number) =>
    db.$transaction(async (t) => {
      const start = new Date('2045-01-01T12:00Z'),
        end = new Date(+start + 3600000)
      const a = await t.booking.create({
        data: {
          ...base,
          number: 'p1',
          requestKey: 'p1',
          staffId: base.staffId,
          bayId: base.bayId,
          start,
          end,
          until: end,
          status: 'CONFIRMED',
        },
      })
      const next = new Date(+start + offset * 60000),
        last = new Date(+next + 3600000)
      await t.booking.create({
        data: {
          ...base,
          number: 'p2',
          requestKey: 'p2',
          staffId: staff,
          bayId: bay,
          start: next,
          end: last,
          until: last,
          status: 'CONFIRMED',
        },
      })
      await t.booking.deleteMany({ where: { OR: [{ id: a.id }, { number: 'p2' }] } })
    })
  await expect(probe(staffId, base.bayId, 30)).rejects.toThrow(/bay_free|exclusion/i)
  await expect(probe(base.staffId, bayId, 30)).rejects.toThrow(/staff_free|exclusion/i)
  await expect(probe(base.staffId, base.bayId, 60)).resolves.toBeUndefined()
})
