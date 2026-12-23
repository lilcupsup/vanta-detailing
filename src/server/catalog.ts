import { db } from './db'
export async function catalog() {
  const [settings, classes, services, resources, shifts] = await Promise.all([
    db.settings.findUniqueOrThrow({ where: { id: 1 } }),
    db.vehicleClass.findMany({ orderBy: { id: 'asc' } }),
    db.service.findMany({
      where: { active: true, category: { active: true } },
      include: { rates: { orderBy: { classId: 'asc' } }, category: true },
      orderBy: [{ rank: 'asc' }, { id: 'asc' }],
    }),
    db.resource.findMany({
      where: { active: true, kind: { not: 'CENTER' } },
      select: {
        id: true,
        kind: true,
        name: true,
        bio: true,
        photo: true,
        services: { select: { id: true } },
      },
      orderBy: { photo: 'asc' },
    }),
    db.shift.findMany({ where: { resource: { kind: 'CENTER' } }, orderBy: { start: 'asc' } }),
  ])
  return { settings, classes, services, resources, shifts }
}
export type Catalog = Awaited<ReturnType<typeof catalog>>
