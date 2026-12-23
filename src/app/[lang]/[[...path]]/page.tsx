import { notFound } from 'next/navigation'
import { isLang } from '@/lib/i18n'
import { Site } from '@/ui/site'
import { catalog } from '@/server/catalog'
import { current } from '@/auth'
export const dynamic = 'force-dynamic'
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; path?: string[] }>
  searchParams: Promise<{ service?: string; staff?: string }>
}) {
  const { lang, path = [] } = await params
  if (
    !isLang(lang) ||
    path.length > 2 ||
    (path.length === 2 && path[0] !== 'services') ||
    (path.length && !['admin', 'login', 'book', 'visit', 'services'].includes(path[0]))
  )
    notFound()
  const data = await catalog(),
    query = await searchParams
  if (path[1] && !data.services.some((s) => s.id === path[1])) notFound()
  const user = ['admin', 'book'].includes(path[0]) ? await current() : null
  return (
    <Site
      lang={lang}
      catalog={data}
      path={path}
      user={user}
      initial={query.service || query.staff || ''}
    />
  )
}
