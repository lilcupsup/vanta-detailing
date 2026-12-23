import { check } from '@/server/db'
import { route } from '@/server/http'
import { bind } from '@/server/jobs'
import { z } from 'zod'
export const POST = route(async (r) => {
  check(
    process.env.VERCEL_ENV !== 'preview' &&
      process.env.TELEGRAM_SECRET &&
      r.headers.get('x-telegram-bot-api-secret-token') === process.env.TELEGRAM_SECRET,
    'denied',
    403,
  )
  const msg = z
    .object({ text: z.string(), chat: z.object({ id: z.int(), type: z.literal('private') }) })
    .safeParse((await r.json()).message)
  if (!msg.success) return
  const code = /^\/start ([a-zA-Z0-9_-]{43})$/.exec(msg.data.text)?.[1]
  if (code) await bind(code, String(msg.data.chat.id))
}, true)
