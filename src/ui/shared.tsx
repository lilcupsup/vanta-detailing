'use client'
import { useLocale, useTranslations } from 'next-intl'
import { Lang, translate, Key } from '@/lib/i18n'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState } from 'react'
export function useText() {
  const l = useLocale() as Lang,
    t = useTranslations()
  return { l, t, n: (names: string[]) => translate(l, names) }
}
export async function api<T>(path: string, data?: unknown): Promise<T> {
  const r = await fetch(
    '/api/' + path,
    data === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) },
  )
  const json = await r.json()
  if (!r.ok) throw Error(json.error || 'error')
  return json as T
}
export function useTask() {
  const { t } = useText()
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState('')
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(
        e instanceof Error && e.message.startsWith('busy:')
          ? t('busy') + ' · ' + e.message.slice(5)
          : e instanceof Error && t.has(e.message)
            ? t(e.message as Key)
            : t('error'),
      )
    } finally {
      setBusy(false)
    }
  }
  return {
    busy,
    msg,
    run,
    setMsg,
    notice: msg ? (
      <p role="alert" className="notice">
        {msg}
      </p>
    ) : null,
  }
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const { t } = useText()
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content aria-describedby={undefined} className="dialog">
          <div className="row between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon" aria-label={t('close')}>
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Logo() {
  const { l } = useText()
  return (
    <a aria-label="VANTA" className="logo" href={'/' + l}>
      <svg width="158" height="26" viewBox="0 0 167 26" fill="currentColor" aria-hidden>
        <g transform="skewX(-17) translate(9 2)">
          <path d="M0 0h8l5 14L23 0h9L15 22H7zM19 22L36 0h10l5 22h-8l-.7-4H31l-3 4zm16-9h6l-1-7zM53 22V0h8l12 13V0h8v22h-8L61 9v13zM84 0h27v6h-10v16h-8V6h-9zM101 22l17-22h10l5 22h-8l-.7-4H113l-3 4zm16-9h6l-1-7z" />
          <path fill="#c1ff38" d="M144 0h6l-4 22h-6zm9 0h6l-4 22h-6z" />
        </g>
      </svg>
    </a>
  )
}
