import { route } from '@/server/http'
import { check } from '@/server/db'
import { dispatch } from '@/server/jobs'
export const maxDuration = 90
export const GET = route(async (r) => {
  check(
    process.env.VERCEL_ENV !== 'preview' &&
      process.env.CRON_SECRET &&
      r.headers.get('authorization') === 'Bearer ' + process.env.CRON_SECRET,
    'denied',
    403,
  )
  return dispatch()
})
