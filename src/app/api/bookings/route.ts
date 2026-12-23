import { after, NextResponse } from 'next/server'
import { current } from '@/auth'
import { booking } from '@/lib/validation'
import { label } from '@/lib/i18n'
import { reserve } from '@/server/bookings'
import { route, limit, ip, origin } from '@/server/http'
import { mail } from '@/server/mail'
export const POST = route(async (r) => {
  await limit('reserve' + ip(r), 35)
  const o = booking.parse(await r.json()),
    actor = await current()
  const { fresh, ...result } = await reserve(o, actor?.email)
  if (fresh && o.email)
    after(() =>
      mail(
        o.email,
        'VANTA · ' + label(o.lang, 'success'),
        origin() + '/' + o.lang + '/visit#' + result.token,
      ).catch(() => {
        console.error('VANTA mail unavailable')
      }),
    )
  return NextResponse.json(result, { status: fresh ? 201 : 200 })
})
