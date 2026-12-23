import 'dotenv/config'
import { z } from 'zod'
import { db } from '../src/server/db'
import { password } from '../src/server/security'
import { phone } from '../src/lib/validation'
// This creates only the centre, vehicle classes and its first owner. No demo accounts.
async function init() {
  const env = z
    .object({
      OWNER_EMAIL: z.email(),
      OWNER_PASSWORD: z.string().min(16),
      STUDIO_PHONE: phone,
      ADDRESS_RU: z.string().min(2),
      ADDRESS_EN: z.string().min(2),
      ADDRESS_HY: z.string().min(2),
    })
    .safeParse(process.env)
  if (!env.success)
    throw Error('Missing setup fields: ' + env.error.issues.map((i) => i.path.join('.')).join(', '))
  const data = env.data
  if (process.env.DEMO_PASSWORD) throw Error('Do not use the demo environment to bootstrap production')
  const hash = await password(data.OWNER_PASSWORD)
  await db.$transaction(async (t) => {
    if ((await t.settings.count()) || (await t.user.count())) throw Error('Already configured')
    await t.settings.create({
      data: { phone: data.STUDIO_PHONE, address: [data.ADDRESS_RU, data.ADDRESS_EN, data.ADDRESS_HY] },
    })
    await t.user.create({
      data: { hash, name: 'VANTA', role: 'OWNER', email: data.OWNER_EMAIL.toLowerCase() },
    })
    await t.resource.create({ data: { name: 'VANTA', kind: 'CENTER' } })
    const demo = [
      ['Седан / Хэтчбек', 'Sedan / Hatchback', 'Սեդան / Հեչբեք'],
      ['Кроссовер', 'Crossover', 'Քրոսովեր'],
      ['Внедорожник', 'SUV', 'Ամենագնաց'],
      ['Минивэн / Микроавтобус', 'Minivan / Van', 'Մինիվեն / Միկրոավտոբուս'],
    ]
    await t.vehicleClass.createMany({ data: demo.map((names, id) => ({ id, names })) })
  })
}
init().finally(() => db.$disconnect())
