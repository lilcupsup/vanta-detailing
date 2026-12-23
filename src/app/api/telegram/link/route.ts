import { staff } from '@/auth'
import { z } from 'zod'
import { lang } from '@/lib/validation'
import { route, limit } from '@/server/http'
import { check, write } from '@/server/db'
import { linkCode } from '@/server/jobs'
export const POST = route(async (r) => {
  const u = await staff()
  await limit('tg' + u.id, 30)
  const v = z.object({ op: z.enum(['link', 'unlink', 'alerts']), lang }).parse(await r.json())
  if (v.op === 'link') {
    const name = process.env.TELEGRAM_BOT_NAME
    check(name && process.env.TELEGRAM_BOT_TOKEN && process.env.VERCEL_ENV !== 'preview', 'offline')
    return { url: 'https://t.me/' + name + '?start=' + (await linkCode(u, v.lang)) }
  }
  await write(async (t) => {
    if (v.op === 'unlink')
      await t.code.updateMany({ where: { userId: u.id, kind: 'telegram' }, data: { used: true } })
    await t.user.update({
      where: { id: u.id },
      data: v.op === 'alerts' ? { alerts: !u.alerts, lang: v.lang } : { chat: null },
    })
  })
})
