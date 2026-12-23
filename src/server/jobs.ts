import { db, write, check } from './db'
import { secret, digest } from './security'
import { dayOf, clock, midnight, minute, dayMs, money } from '../lib/date'
import { isLang, label, translate, Lang } from '../lib/i18n'
import { include } from './bookings'
import type { Actor } from '../auth'
export async function linkCode(actor: Actor, lang: Lang) {
  const code = secret()
  await write(async (t) => {
    await t.code.updateMany({ where: { userId: actor.id, kind: 'telegram' }, data: { used: true } })
    await t.user.update({ where: { id: actor.id }, data: { lang } })
    await t.code.create({
      data: {
        kind: 'telegram',
        digest: digest(code),
        expires: new Date(Date.now() + 10 * minute),
        userId: actor.id,
      },
    })
  })
  return code
}
export function bind(code: string, chat: string) {
  return write(async (t) => {
    const key = digest(code)
    const c = await t.code.findUnique({ where: { digest: key }, include: { user: true } })
    check(
      c && c.user.active && !c.used && c.kind === 'telegram' && c.expires > new Date(),
      'denied',
      403,
    )
    await t.code.update({ where: { digest: key }, data: { used: true } })
    await t.job.updateMany({ where: { userId: c.userId, state: 'WAIT' }, data: { state: 'SKIP' } })
    await t.user.update({ where: { id: c.userId }, data: { chat } })
  })
}
export async function deliver(chat: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token || process.env.VERCEL_ENV === 'preview') throw Error('offline')
  const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chat,
      text: text.slice(0, 4000),
      link_preview_options: { is_disabled: true },
    }),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok || !(await res.json()).ok) throw Error('delivery')
}
async function digestJobs(now: number) {
  const date = dayOf(now),
    start = midnight(date)
  if (now < start + 480 * minute || now >= start + 720 * minute) return
  const users = await db.user.findMany({ where: { active: true, alerts: true, chat: { not: null } } })
  await db.job.createMany({
    data: users.map((u) => ({
      key: u.id + ':daily:' + date,
      event: 'daily',
      userId: u.id,
      version: 0,
      due: new Date(now),
    })),
    skipDuplicates: true,
  })
}
export async function dispatch(send = deliver, now = Date.now()) {
  await db.limit.deleteMany({ where: { expires: { lt: new Date(now) } } })
  await db.code.deleteMany({ where: { expires: { lt: new Date(now) } } })
  await digestJobs(now)
  await db.job.updateMany({
    where: { state: 'SENDING', due: { lte: new Date(now) } },
    data: { state: 'WAIT' },
  })
  const list = await db.job.findMany({
    where: { state: 'WAIT', due: { lte: new Date(now) } },
    take: 12,
    orderBy: { due: 'asc' },
    select: { key: true },
  })
  let sent = 0
  for (const { key } of list) {
    const claimed = await db.job.updateMany({
      where: { key, state: 'WAIT', due: { lte: new Date(now) } },
      data: { state: 'SENDING', tries: { increment: 1 }, due: new Date(now + 2 * minute) },
    })
    if (!claimed.count) continue
    const j = await db.job.findUniqueOrThrow({
      where: { key },
      include: { user: { include: { resource: true } }, booking: { include } },
    })
    const { user: u, booking: v, event } = j
    const l = isLang(u.lang) ? u.lang : 'ru',
      url = (process.env.APP_URL || 'http://localhost:3000') + '/' + l + '/admin'
    let state = 'SKIP',
      due = new Date(now)
    try {
      if (u.active && u.alerts && u.chat) {
        let text = ''
        if (event === 'daily' && key.endsWith(dayOf(now))) {
          const from = midnight(dayOf(now))
          const visits = await db.booking.findMany({
            where: {
              ...(u.role === 'OWNER' ? {} : { staffId: u.resource?.id ?? nullId }),
              start: { gte: new Date(from), lt: new Date(from + dayMs) },
              status: { in: ['CONFIRMED', 'STARTED'] },
            },
            orderBy: { start: 'asc' },
          })
          text = [
            label(l, 'today') + ' · ' + visits.length,
            ...visits.map((x) => clock(x.start) + ' · ' + x.number + ' · ' + x.name),
          ].join('\n')
        } else if (v && j.version === v.version) {
          const assigned = u.role === 'OWNER' || u.id === v.staff.userId
          if (!assigned && event === 'CANCELLED') text = v.number + ' · ' + label(l, 'CANCELLED')
          if (assigned && (event !== 'reminder' || (v.status === 'CONFIRMED' && +v.start > now)))
            text = [
              v.number + ' · ' + label(l, event),
              dayOf(v.start) + ' · ' + clock(v.start) + ' – ' + clock(v.end),
              v.name + ' · ' + v.vehicle.make + ' ' + v.vehicle.model,
              v.items.map((i) => translate(l, i.names)).join(', '),
              (+v.end - +v.start) / minute + ' ' + label(l, 'mins') + ' · ' + money(v.total),
            ].join('\n')
        }
        if (text) {
          await send(u.chat, 'VANTA · ' + text + '\n' + url)
          state = 'SENT'
          sent++
        }
      }
    } catch {
      state = j.tries >= 4 ? 'FAILED' : 'WAIT'
      due = new Date(now + minute * 2 ** j.tries)
    }
    await db.job.update({ where: { key }, data: { state, due } })
  }
  return { processed: list.length, sent }
}
const nullId = '00000000-0000-0000-0000-000000000000'
