import { z } from 'zod'
import { db, check, write } from '@/server/db'
import { limit, ip, route, origin } from '@/server/http'
import { password, secret, digest } from '@/server/security'
import { mail } from '@/server/mail'
import { lang } from '@/lib/validation'
import { label } from '@/lib/i18n'
export const POST = route(async (r) => {
  await limit('reset' + ip(r), 10)
  const input = await r.json()
  if (input.code) {
    const p = z.string().min(12).max(180).parse(input.password)
    const hash = await password(p),
      key = digest(z.string().parse(input.code))
    await write(async (t) => {
      const c = await t.code.findUnique({ where: { digest: key } })
      check(c && c.kind === 'password' && !c.used && c.expires > new Date(), 'denied', 403)
      await t.user.update({ where: { id: c.userId }, data: { hash, version: { increment: 1 } } })
      await t.code.updateMany({ where: { userId: c.userId, kind: 'password' }, data: { used: true } })
    })
  } else {
    const email = z.email().parse(input.email).toLowerCase(),
      l = lang.parse(input.lang)
    const u = await db.user.findUnique({ where: { email } })
    if (u?.active) {
      const token = secret()
      await db.code.create({
        data: {
          digest: digest(token),
          userId: u.id,
          kind: 'password',
          expires: new Date(Date.now() + 900000),
        },
      })
      await mail(email, label(l, 'reset'), origin() + '/' + l + '/login#' + token).catch(() => {})
    }
  }
})
