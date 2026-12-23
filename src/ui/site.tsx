'use client'
import { useRouter } from 'next/navigation'
import { useState, useEffect } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Phone,
  Menu,
  X,
  Globe2,
  UserRound,
  Lock,
  Check,
} from 'lucide-react'
import { signIn } from 'next-auth/react'
import { motion, MotionConfig } from 'motion/react'
import type { Actor } from '@/auth'
import type { Catalog } from '@/server/catalog'
import { Lang, langs, messages } from '@/lib/i18n'
import { dayOf, weekday, hhmm, money, zone } from '@/lib/date'
import { Logo, useText, api, useTask } from './shared'
import { Booking, Visit } from './booking'
import { Dashboard } from './dashboard'

type Props = { catalog: Catalog; lang: Lang; path: string[]; user: Actor | null; initial: string }
export function Site({ lang, path, catalog, user, initial }: Props) {
  const [l, set] = useState(lang)
  function change(next: Lang) {
    document.cookie = 'language=' + next + '; Path=/; Max-Age=31536000; SameSite=Lax'
    history.replaceState(history.state, '', location.href.replace('/' + l, '/' + next))
    set(next)
  }
  useEffect(() => {
    document.documentElement.lang = l
  }, [l])
  const route = path[0],
    dash = route === 'admin' && user
  const select = (
    <label className="locale">
      <Globe2 size={17} />
      {l.toUpperCase()}
      <ChevronDown size={14} />
      <select aria-label="Language" value={l} onChange={(e) => change(e.target.value as Lang)}>
        {langs.map((v) => (
          <option key={v} value={v}>
            {v.toUpperCase()}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <NextIntlClientProvider locale={l} messages={messages(l)} timeZone={zone}>
      <MotionConfig reducedMotion="user">
        <div lang={l}>
          {dash ? (
            <Dashboard user={user} catalog={catalog} select={select} />
          ) : (
            <>
              <Header select={select} />
              {route === 'login' || route === 'admin' ? (
                <Login />
              ) : route === 'book' ? (
                <Booking catalog={catalog} initial={initial} owner={user?.role === 'OWNER'} />
              ) : route === 'visit' ? (
                <Visit catalog={catalog} />
              ) : (
                <Showroom data={catalog} path={path} />
              )}
              <Footer data={catalog} />
            </>
          )}
        </div>
      </MotionConfig>
    </NextIntlClientProvider>
  )
}
function Header({ select }: { select: React.ReactNode }) {
  const { l, t } = useText(),
    [open, set] = useState(false)
  const links = (
    <>
      <a href={'/' + l + '#services'}>{t('services')}</a>
      <a href={'/' + l + '#team'}>{t('team')}</a>
      <a href="#contacts">{t('contacts')}</a>
    </>
  )
  return (
    <header>
      <div className="wrap top">
        <Logo />
        <nav>{links}</nav>
        <div className="tools">
          <a href="#contacts" className="place">
            <MapPin size={17} />
            {t('city')}
          </a>
          {select}
          <a href={'/' + l + '/admin'} className="icon staff-link" aria-label={t('login')}>
            <UserRound size={19} />
          </a>
          <button className="icon burger" onClick={() => set(!open)} aria-label={t('menu')}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div className="mobile-nav" onClick={() => set(false)}>
          {links}
          <a href={'/' + l + '/admin'}>{t('login')}</a>
        </div>
      )}
    </header>
  )
}
function Footer({ data }: { data: Catalog }) {
  const { t, l, n } = useText()
  const shifts = data.shifts.filter((s) => s.weekday === weekday(dayOf()))
  return (
    <footer id="contacts">
      <div className="wrap row between wrapline">
        <div>
          <Logo />
          <p className="muted">
            {t('demo')} · {t('city')}
          </p>
        </div>
        <div className="stack">
          <a
            href={'https://maps.google.com/?q=' + encodeURIComponent(n(data.settings.address))}
            target="_blank"
            rel="noreferrer"
          >
            <MapPin />
            {n(data.settings.address)} <ArrowUpRight />
          </a>
          <span>
            <Clock3 />
            {t('today')} · {shifts.map((s) => hhmm(s.start) + ' – ' + hhmm(s.end)).join(', ') || '—'}
          </span>
        </div>
        <div className="stack">
          <a href={'tel:' + data.settings.phone}>
            <Phone />
            {data.settings.phone}
          </a>
          <a href={'/' + l + '/admin'}>
            <Lock />
            {t('login')}
          </a>
        </div>
      </div>
    </footer>
  )
}
function Showroom({ data, path }: { data: Catalog; path: string[] }) {
  const { l, t, n } = useText(),
    [slide, set] = useState(0),
    [group, setGroup] = useState('')
  const { services, resources, classes } = data
  const list = path[0] === 'services',
    service = list && services.find((s) => s.id === path[1])
  const visuals = ['/art/hero.webp', '/art/rear.webp', '/art/macro.webp']
  const book = '/' + l + '/book'
  if (service)
    return (
      <main className="wrap section">
        <a href={'/' + l + '/services'} className="sub">
          <ArrowLeft />
          {t('all')}
        </a>
        <div className="detail">
          <img src={service.photo} alt={n(service.names)} />
          <div>
            <h1>{n(service.names)}</h1>
            <p>{n(service.details)}</p>
            {service.rates.map((r) => (
              <div key={r.classId} className="rate">
                <span>{n(classes[r.classId].names)}</span>
                <small>
                  {r.minutes} {t('mins')}
                </small>
                <b>{money(r.price)}</b>
              </div>
            ))}
            <a href={book + '?service=' + service.id} className="cta">
              {t('book')} <ArrowUpRight />
            </a>
          </div>
        </div>
      </main>
    )
  const groups = [...new Map(services.map((s) => [s.categoryId, s.category])).values()]
  return (
    <main>
      {!list && (
        <section className="hero">
          <motion.img
            key={slide}
            initial={slide ? { opacity: 0.4 } : false}
            animate={{ opacity: 1 }}
            className={'heroArt slide' + slide}
            src={visuals[slide]}
            alt=""
            fetchPriority="high"
          />
          <div className="wrap heroInner">
            <div className="heroText">
              <div className="eyebrow">
                <i /> VANTA DETAILING
              </div>
              <h1>
                {t('title')}
                <br />
                {t('place')}
              </h1>
              <p>{t('tagline')}</p>
              <a className="cta" href={book}>
                {t('book')}
                <ArrowUpRight size={24} strokeWidth={2.25} />
              </a>
            </div>
            <div className="slides">
              <button className="icon" aria-label={t('back')} onClick={() => set((slide + 2) % 3)}>
                <ChevronLeft />
              </button>
              <b>0{slide + 1}</b>
              <span>/</span>
              <span>03</span>
              <button className="icon" aria-label={t('next')} onClick={() => set((slide + 1) % 3)}>
                <ChevronRight />
              </button>
            </div>
          </div>
        </section>
      )}
      <section id="services" className="wrap section">
        <div className="row between titleRow">
          <h2>{list ? t('all') : t('services')}</h2>
          {list ? (
            <a href={'/' + l} className="sub">
              <ArrowLeft />
              {t('home')}
            </a>
          ) : (
            <a href={'/' + l + '/services'} className="sub">
              {t('all')} <ArrowRight size={19} />
            </a>
          )}
        </div>
        {list && (
          <div className="row wrapline tabs">
            {[null, ...groups].map((c) => (
              <button
                key={c?.id ?? 'all'}
                className={group === (c?.id ?? '') ? 'selected' : ''}
                onClick={() => setGroup(c?.id ?? '')}
              >
                {c ? n(c.names) : t('filter')}
              </button>
            ))}
          </div>
        )}
        <div className="tiles">
          {(list ? services.filter((s) => !group || s.categoryId === group) : services.slice(0, 3)).map(
            (s) => (
              <a className="tile" key={s.id} href={'/' + l + '/services/' + s.id}>
                <img src={s.photo} alt="" />
                <div className="tileText">
                  <h3>{n(s.names)}</h3>
                  <span>
                    {t('from')} {money(s.rates[0].price)} <em /> <Clock3 size={14} />
                    {s.rates[0].minutes} {t('mins')}
                  </span>
                </div>
                <ArrowUpRight className="arrow" />
              </a>
            ),
          )}
        </div>
        {!services.length && <p>{t('empty')}</p>}
      </section>
      {!list && (
        <section className="wrap section" id="team">
          <h2>{t('team')}</h2>
          <div className="people">
            {resources
              .filter((r) => r.kind === 'STAFF')
              .map((r) => (
                <a href={book + '?staff=' + r.id} key={r.id}>
                  {r.photo ? <img loading="lazy" src={r.photo} alt="" /> : <UserRound />}
                  <b>{r.name}</b>
                  <small>{n(r.bio)}</small>
                </a>
              ))}
          </div>
        </section>
      )}
    </main>
  )
}
function Login() {
  const router = useRouter()
  const { t, l } = useText(),
    task = useTask(),
    [forgot, setForgot] = useState(false),
    [code, setCode] = useState(''),
    [done, setDone] = useState(false)
  useEffect(() => {
    if (location.hash) {
      const token = location.hash.slice(1)
      history.replaceState(history.state, '', location.pathname)
      queueMicrotask(() => setCode(token))
    }
  }, [])
  return (
    <main className="wrap login">
      <form
        className="panel form"
        onSubmit={(e) => {
          e.preventDefault()
          const v = Object.fromEntries(new FormData(e.currentTarget))
          task.run(async () => {
            if (forgot || code) {
              await api('reset', { ...v, lang: l, code })
              setDone(true)
              return
            }
            const r = await signIn('credentials', { ...v, redirect: false })
            if (!r?.ok || r.error) throw Error('wrong')
            router.replace('/' + l + '/admin')
            router.refresh()
          })
        }}
      >
        <h2>{t(code ? 'newpass' : forgot ? 'reset' : 'login')}</h2>
        {done ? (
          <>
            <p>
              <Check />
              {t(code ? 'saved' : 'sent')}
            </p>
            <a href={'/' + l + '/login'} className="cta">
              {t('enter')}
            </a>
          </>
        ) : (
          <>
            {!code && (
              <label>
                Email
                <input name="email" autoComplete="username" type="email" required />
              </label>
            )}
            {!forgot && (
              <label>
                {t('pass')}
                <input
                  name="password"
                  type="password"
                  autoComplete={code ? 'new-password' : 'current-password'}
                  minLength={code ? 12 : 1}
                  required
                />
              </label>
            )}
            {task.notice}
            <button className="cta" disabled={task.busy}>
              {t(code ? 'save' : forgot ? 'reset' : 'enter')}
              <ArrowRight />
            </button>
            {!code && (
              <button
                type="button"
                onClick={() => {
                  setForgot(!forgot)
                  task.setMsg('')
                }}
              >
                {t(forgot ? 'back' : 'reset')}
              </button>
            )}
          </>
        )}
      </form>
    </main>
  )
}
