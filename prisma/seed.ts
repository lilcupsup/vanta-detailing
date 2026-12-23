import 'dotenv/config'
import { db } from '../src/server/db'
import { password } from '../src/server/security'
import { midnight, dayOf, dayMs, minute } from '../src/lib/date'
const names = [
  ['Экспресс-мойка', 'Express wash', 'Էքսպրես լվացում'],
  ['Комплексная мойка', 'Full wash', 'Համալիր լվացում'],
  ['Детейлинг-мойка', 'Detail wash', 'Դետեյլինգ լվացում'],
  ['Химчистка салона', 'Interior deep clean', 'Սրահի քիմմաքրում'],
  ['Полировка кузова', 'Paint correction', 'Թափքի փայլեցում'],
  ['Керамическое покрытие', 'Ceramic coating', 'Կերամիկական ծածկույթ'],
  ['Антидождь', 'Rain repellent', 'Հակաանձրև'],
  ['Полировка фар', 'Headlight polishing', 'Լուսարձակների փայլեցում'],
  ['Очистка дисков', 'Wheel detailing', 'Անվահեծերի մաքրում'],
]
const details = [
  [
    'Бесконтактная мойка кузова и сушка.',
    'Touchless exterior wash and drying.',
    'Թափքի անկոնտակտ լվացում և չորացում։',
  ],
  [
    'Мойка кузова, ковриков, стёкол и уборка пылесосом.',
    'Body, mats, glass and interior vacuum.',
    'Թափքի, գորգերի, ապակիների լվացում և փոշեկուլով մաքրում։',
  ],
  [
    'Бережная трёхфазная мойка с очисткой решёток, проёмов и колёс.',
    'Three-stage wash including grilles, door jambs and wheels.',
    'Եռափուլ լվացում, ցանցերի, դռների բացվածքների և անիվների մաքրում։',
  ],
  [
    'Глубокая очистка сидений, напольного покрытия и панелей.',
    'Deep cleaning of seats, carpets and trim.',
    'Նստատեղերի, հատակի և վահանակների խորը մաքրում։',
  ],
  [
    'Устраняем мелкие царапины и возвращаем блеск лаку.',
    'Remove fine scratches and restore paint gloss.',
    'Մանր քերծվածքների հեռացում և փայլի վերականգնում։',
  ],
  [
    'Подготовка лака и нанесение гидрофобной защиты.',
    'Surface preparation and water-repellent ceramic finish.',
    'Լաքի նախապատրաստում և ջրակայուն շերտի կիրառում։',
  ],
  [
    'Очистка стёкол и нанесение водоотталкивающего состава.',
    'Glass cleaning and water-repellent treatment.',
    'Ապակիների մաքրում և ջրակայուն շերտի կիրառում։',
  ],
  [
    'Восстановление прозрачности обеих передних фар.',
    'Restore clarity to both front lights.',
    'Երկու լուսարձակների թափանցիկության վերականգնում։',
  ],
  [
    'Удаление тормозной пыли и дорожного налёта.',
    'Remove brake dust and road grime.',
    'Արգելակների փոշու և կեղտի հեռացում։',
  ],
]
async function main() {
  const url = new URL(process.env.DATABASE_URL!)
  if (
    process.env.VERCEL ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    !process.env.DEMO_PASSWORD
  )
    throw Error('Local demo seed only')
  const hash = await password(process.env.DEMO_PASSWORD)
  await db.$transaction(
    async (t) => {
      if (await t.settings.count()) return
      await t.settings.create({
        data: {
          phone: '+374 00 000 000',
          address: [
            'Ереван, ул. Давида Анахта, 27',
            '27 Davit Anhaght St, Yerevan',
            'Երևան, Դավիթ Անհաղթի 27',
          ],
        },
      })
      await t.user.create({ data: { name: 'Արամ', role: 'OWNER', email: 'owner@vanta.test', hash } })
      const classes = [
        ['Седан / Хэтчбек', 'Sedan / Hatchback', 'Սեդան / Հեչբեք'],
        ['Кроссовер', 'Crossover', 'Քրոսովեր'],
        ['Внедорожник', 'SUV', 'Ամենագնաց'],
        ['Минивэн / Микроавтобус', 'Minivan / Van', 'Մինիվեն / Միկրոավտոբուս'],
      ]
      await t.vehicleClass.createMany({ data: classes.map((names, id) => ({ id, names })) })
      const cats = []
      for (const names of [
        ['Мойка', 'Wash', 'Լվացում'],
        ['Салон', 'Interior', 'Սրահ'],
        ['Полировка', 'Polishing', 'Փայլեցում'],
        ['Защита', 'Protection', 'Պաշտպանություն'],
      ])
        cats.push(await t.category.create({ data: { names } }))
      const list: { id: string }[] = []
      for (const [i, title] of names.entries()) {
        const base = [4000, 8000, 15000, 45000, 60000, 90000, 7000, 12000, 10000][i]
        const duration = [30, 60, 90, 240, 300, 360, 30, 60, 45][i]
        list.push(
          await t.service.create({
            data: {
              names: title,
              details: details[i],
              rank: [2, 4, 5, 3, 1, 0, 6, 7, 8].indexOf(i),
              categoryId: cats[[0, 0, 0, 1, 2, 3, 3, 2, 0][i]].id,
              photo: '/art/tiles' + i + '.webp',
              rates: {
                create: classes.map((_, classId) => ({
                  classId,
                  price: Math.round((base * (1 + classId * 0.15)) / 500) * 500,
                  minutes: duration + (i < 6 && classId >= 2 ? 15 : 0),
                })),
              },
            },
          }),
        )
      }
      const res: { id: string }[] = []
      const people = [
        'Армен Саакян',
        'Давид Акопян',
        'Ани Григорян',
        'Нарек Петросян',
        'Гор Мкртчян',
        '01',
        '02',
        '03',
        'VANTA',
      ]
      for (const [i, name] of people.entries()) {
        const ids = [
          [0, 1, 2, 3, 4, 5, 6, 7, 8],
          [0, 1, 2, 6, 8],
          [3, 4, 5, 6, 7],
          [0, 1, 2, 3, 8],
          [0, 1, 2, 4, 5, 7],
          [0, 1, 2, 3, 4, 5, 6, 7, 8],
          [0, 1, 2, 3, 6, 8],
          [3, 4, 5, 6, 7],
          [],
        ][i]
        const shifts = Array.from({ length: 7 }, (_, weekday) => weekday)
          .filter((d) => i >= 5 || d !== [1, 2, 3, 4, 5][i])
          .flatMap((weekday) =>
            i === 1
              ? [
                  { weekday, start: 540, end: 780 },
                  { weekday, start: 840, end: 1200 },
                ]
              : [{ weekday, start: 540, end: 1200 }],
          )
        res.push(
          await t.resource.create({
            data: {
              name,
              kind: i < 5 ? 'STAFF' : i < 8 ? 'BAY' : 'CENTER',
              shifts: { create: shifts },
              services: { connect: ids.map((k) => ({ id: list[k].id })) },
              ...(i < 5
                ? {
                    photo: '/art/staff' + i + '.webp',
                    bio:
                      i === 0
                        ? ['Старший мастер', 'Lead detailer', 'Ավագ մասնագետ']
                        : cats[i === 2 || i === 4 ? 2 : 0].names,
                    user: {
                      create: {
                        email: 'staff' + (i + 1) + '@vanta.test',
                        name,
                        hash,
                        role: 'SPECIALIST',
                      },
                    },
                  }
                : {}),
            },
          }),
        )
      }
      for (let i = 0; i < 6; i++) {
        const phone = '+3740000000' + i,
          name = ['Арман', 'Мари', 'Артур', 'Анаит', 'Левон', 'Гаяне'][i]
        const c = await t.customer.create({
          data: {
            name,
            phone,
            vehicles: {
              create: {
                make: ['BMW', 'Audi', 'Porsche', 'Toyota', 'MINI', 'Lexus'][i],
                model: ['M3', 'A4', '911', 'Camry', 'Cooper', 'IS'][i],
                plate: '',
                classId: 0,
              },
            },
          },
          include: { vehicles: true },
        })
        for (let n = i - 6; n <= 1; n += 3) {
          const start = midnight(dayOf()) + n * dayMs + (540 + i * 90) * minute,
            end = new Date(start + 60 * minute)
          const s = [0, 1, 3, 4].find(
            (k) => res[k] && [1, 2, 4, 5][[0, 1, 3, 4].indexOf(k)] !== new Date(start).getUTCDay(),
          )!
          const past = +end < Date.now()
          await t.booking.create({
            data: {
              staffId: res[s].id,
              bayId: res[5].id,
              start: new Date(start),
              end,
              until: end,
              requestKey: crypto.randomUUID(),
              number: 'VT-' + (1080 + i * 10 + n),
              name,
              phone,
              note: '',
              lang: 'ru',
              customerId: c.id,
              vehicleId: c.vehicles[0].id,
              status: past ? 'DONE' : 'CONFIRMED',
              paidAt: past ? end : null,
              total: 8000,
              items: {
                create: { names: names[1], price: 8000, minutes: 60, rank: 0, serviceId: list[1].id },
              },
            },
          })
        }
      }
    },
    { timeout: 20000 },
  )
  console.log(
    'Services, resources, visits:',
    await db.service.count(),
    await db.resource.count(),
    await db.booking.count(),
  )
}
main().finally(() => db.$disconnect())
