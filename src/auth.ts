import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { z } from 'zod'
import { db, check } from './server/db'
import { limit, ip } from './server/http'
import { verify } from './server/security'
export const { handlers, auth } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt', maxAge: 8 * 3600 },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(data, req) {
        const v = z.object({ email: z.email().max(160), password: z.string().max(180) }).safeParse(data)
        if (!v.success) return null
        const email = v.data.email.toLowerCase()
        await limit('login' + ip(req), 50)
        await limit('account' + email, 12)
        const u = await db.user.findUnique({ where: { email } })
        const valid = await verify(v.data.password, u?.hash || 'dummy:' + '0'.repeat(128))
        if (!u?.active || !valid) return null
        return { id: u.id, name: u.name, email: u.email, version: u.version }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user && 'version' in user) token.version = user.version
      return token
    },
    session({ session, token }) {
      session.user.id = token.sub!
      return { ...session, version: token.version }
    },
  },
})
export async function current() {
  const s = await auth()
  if (!s?.user?.id) return null
  const u = await db.user.findUnique({
    where: { id: s.user.id },
    include: { resource: { select: { id: true } } },
  })
  if (!u?.active || !('version' in s) || u.version !== s.version) return null
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    staffId: u.resource?.id,
    linked: !!u.chat,
    alerts: u.alerts,
    lang: u.lang,
  }
}
export type Actor = NonNullable<Awaited<ReturnType<typeof current>>>
export async function staff(owner = false) {
  const u = await current()
  check(u && (!owner || u.role === 'OWNER'), 'denied', 403)
  return u
}
