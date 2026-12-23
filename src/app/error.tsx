'use client'
import { label, isLang } from '@/lib/i18n'
export default function ErrorPage({ reset }: { reset: () => void }) {
  const lang = typeof location === 'undefined' ? 'ru' : location.pathname.split('/')[1],
    l = isLang(lang) ? lang : 'ru'
  return (
    <main className="wrap section">
      <h2>VANTA</h2>
      <p>{label(l, 'error')}</p>
      <button className="cta" onClick={reset}>
        {label(l, 'retry')}
      </button>
    </main>
  )
}
