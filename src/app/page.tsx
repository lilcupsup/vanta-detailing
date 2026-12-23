import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { isLang } from '@/lib/i18n'
export default async function Root() {
  const chosen = (await cookies()).get('language')?.value
  const list =
    (await headers())
      .get('accept-language')
      ?.split(',')
      .map((s) => s.trim().slice(0, 2)) || []
  redirect('/' + (chosen && isLang(chosen) ? chosen : list.find(isLang) || 'ru'))
}
