'use client'
import { useState, useEffect, useCallback } from 'react'
import { signOut } from 'next-auth/react'
import {
  LayoutGrid,
  CalendarDays,
  ClipboardList,
  Users,
  Layers,
  Contact,
  Warehouse,
  CalendarClock,
  ChartNoAxesCombined,
  Bell,
  Settings,
  ScrollText,
  LogOut,
  Plus,
  Menu,
  ChevronRight,
  ChevronLeft,
  Search,
} from 'lucide-react'
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip } from 'recharts'
import type { Catalog } from '@/server/catalog'
import type { Actor } from '@/auth'
import type { Admin, Workspace } from '@/server/manage'
import type { VisitData } from '@/server/bookings'
import { summary, utilization } from '@/lib/reports'
import { dayOf, clock, money, localDay, addDays, midnight, weekday, dayMs } from '@/lib/date'
import { useText, api, useTask, Modal, Logo } from './shared'
import { Picker } from './booking'
import { Editors } from './editors'
const pages = {
  overview: LayoutGrid,
  calendar: CalendarDays,
  visits: ClipboardList,
  customers: Users,
  services: Layers,
  team: Contact,
  bays: Warehouse,
  schedule: CalendarClock,
  analytics: ChartNoAxesCombined,
  notifications: Bell,
  settings: Settings,
  logs: ScrollText,
}
export type Tab = keyof typeof pages
const statuses = ['CONFIRMED', 'STARTED', 'DONE', 'CANCELLED', 'MISSED']
export function Dashboard({
  user,
  catalog,
  select,
}: {
  user: Actor
  catalog: Catalog
  select: React.ReactNode
}) {
  const { l, t } = useText(),
    owner = user.role === 'OWNER'
  const [failed, fail] = useState(false)
  const [tab, setTab] = useState<Tab>(owner ? 'overview' : 'calendar'),
    [menu, setMenu] = useState(false),
    [data, setData] = useState<Workspace>(),
    [active, setActive] = useState<VisitData>()
  const task = useTask()
  const reload = useCallback(async () => {
    setData(await api<Workspace>('staff'))
    fail(false)
  }, [])
  useEffect(() => {
    let live = true
    const refresh = () => {
      if (live)
        reload().catch(() => {
          if (live) fail(true)
        })
    }
    queueMicrotask(() =>
      reload().catch(() => {
        if (live) fail(true)
      }),
    )
    const timer = setInterval(refresh, 30000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [reload])
  return (
    <div className="dashboard">
      <aside className={menu ? 'show' : ''}>
        <Logo />
        <nav>
          {(Object.keys(pages) as Tab[])
            .filter((key) => owner || ['calendar', 'visits', 'notifications'].includes(key))
            .map((id) => {
              const Icon = pages[id]
              return (
                <button
                  key={id}
                  className={tab === id ? 'on' : ''}
                  onClick={() => {
                    setTab(id)
                    setMenu(false)
                    task.setMsg('')
                  }}
                >
                  <Icon size={19} />
                  {t(id)}
                </button>
              )
            })}
        </nav>
        <button onClick={() => signOut({ redirectTo: '/' + l })}>
          <LogOut size={18} />
          {t('logout')}
        </button>
      </aside>
      <main>
        <div className="row between dashHead">
          <button className="icon burger" aria-label={t('menu')} onClick={() => setMenu(!menu)}>
            <Menu />
          </button>
          <div>
            <h1>{t(tab === 'overview' ? 'admin' : tab)}</h1>
            <small>VANTA Detailing · {user.name}</small>
          </div>
          {select}
        </div>
        {menu && <button className="backdrop" aria-label={t('close')} onClick={() => setMenu(false)} />}
        {task.notice}
        {!data || failed ? (
          <button className="outlined" onClick={() => task.run(reload)}>
            {t(failed ? 'error' : 'loading')} {t('retry')}
          </button>
        ) : (
          <>
            {['calendar', 'visits', 'customers'].includes(tab) && (
              <Agenda key={tab} visits={data.visits} admin={data.admin} tab={tab} open={setActive} />
            )}
            {data.admin && (tab === 'overview' || tab === 'analytics') && (
              <Reports
                data={data.admin}
                visits={data.visits}
                open={setActive}
                detailed={tab === 'analytics'}
              />
            )}
            {data.admin && ['services', 'team', 'bays', 'schedule', 'settings'].includes(tab) && (
              <Editors key={tab} tab={tab} admin={data.admin} catalog={catalog} refresh={reload} />
            )}
            {tab === 'notifications' && (
              <Notifications user={user} enabled={data.enabled} admin={data.admin} />
            )}
            {tab === 'logs' && data.admin && (
              <div className="panel records">
                {data.admin.logs.map((log) => (
                  <div className="row between wrapline" key={log.id}>
                    <small>
                      {dayOf(log.created)} {clock(log.created)}
                    </small>
                    <b>{log.actor}</b>
                    {t.has(log.action) ? t(log.action) : log.action}
                    <small>{log.target}</small>
                  </div>
                ))}
              </div>
            )}
            {active && (
              <VisitEditor
                visit={active}
                admin={data.admin}
                close={() => setActive(undefined)}
                refresh={reload}
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}
type Open = (v: VisitData) => void
function Rows({ visits, open }: { visits: VisitData[]; open: Open }) {
  const { n, l, t } = useText()
  return (
    <div className="records">
      {visits.length === 0 && <p className="muted">{t('empty')}</p>}
      {visits.map((v) => (
        <button className="visitRow" key={v.id} onClick={() => open(v)}>
          <div>
            <b>{clock(v.start)}</b>
            <small>{localDay(dayOf(v.start), l, { day: 'numeric', month: 'short' })}</small>
          </div>
          <div>
            <b>
              {v.vehicle.make} {v.vehicle.model}
            </b>
            <small>{v.items.map((i) => n(i.names)).join(', ')}</small>
          </div>
          <div>
            {v.name}
            <small>
              {v.staff} · {v.bay}
            </small>
          </div>
          <span className={'badge ' + v.status}>{t(v.status)}</span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  )
}
function Agenda({
  visits,
  admin,
  tab,
  open,
}: {
  visits: VisitData[]
  admin: Admin | null
  tab: Tab
  open: Open
}) {
  const { t, l } = useText()
  const [date, setDate] = useState(() => dayOf()),
    [view, change] = useState('day'),
    [q, search] = useState(''),
    [person, choose] = useState(''),
    [bay, box] = useState(''),
    [status, filter] = useState('')
  const month = date.slice(0, 7) + '-01',
    first = view === 'week' ? addDays(date, -((weekday(date) + 6) % 7)) : view === 'month' ? month : date
  const length =
    view === 'month'
      ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()
      : view === 'week'
        ? 7
        : 1
  const filtered = visits.filter(
    (v) =>
      (!bay || bay === v.bayId) &&
      (!person || person === v.staffId) &&
      (!status || v.status === status) &&
      [v.phone, v.name, v.vehicle.make, v.vehicle.model, v.vehicle.plate, v.number]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  const step = (dir: number) =>
    setDate(view === 'month' ? addDays(first, dir > 0 ? length : -1) : addDays(first, length * dir))
  const customers = [...new Map(filtered.map((v) => [v.phone, v])).values()]
  return (
    <section className="form">
      <div className="row wrapline between">
        <label className="row">
          <Search size={18} />
          <input
            type="search"
            value={q}
            placeholder={t('search')}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {admin && (
          <a className="cta" href={'/' + l + '/book'}>
            <Plus size={18} />
            {t('add')}
          </a>
        )}
      </div>
      {tab === 'customers' ? (
        customers.map((v) => (
          <details className="panel" key={v.phone}>
            <summary>
              {v.name} · {v.phone} · {v.vehicle.make} {v.vehicle.plate}
            </summary>
            <Rows visits={visits.filter((x) => x.phone === v.phone)} open={open} />
          </details>
        ))
      ) : (
        <>
          <div className="row wrapline filters">
            {admin &&
              (['STAFF', 'BAY'] as const).map((kind) => (
                <select
                  key={kind}
                  aria-label={t(kind === 'STAFF' ? 'staff' : 'bay')}
                  onChange={(e) => (kind === 'STAFF' ? choose : box)(e.target.value)}
                >
                  <option value="">
                    {t(kind === 'STAFF' ? 'team' : 'bays')} · {t('filter')}
                  </option>
                  {admin.resources
                    .filter((r) => r.kind === kind)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              ))}
            <select aria-label={t('status')} onChange={(e) => filter(e.target.value)}>
              <option value="">
                {t('status')} · {t('filter')}
              </option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </div>
          {tab === 'calendar' ? (
            <>
              <div className="row between wrapline">
                <div className="row">
                  <button className="icon" onClick={() => step(-1)}>
                    <ChevronLeft />
                  </button>
                  <input
                    aria-label={t('time')}
                    type="date"
                    value={date}
                    onChange={(e) => {
                      if (e.target.value) setDate(e.target.value)
                    }}
                  />
                  <button className="icon" onClick={() => step(1)}>
                    <ChevronRight />
                  </button>
                </div>
                <div className="tabs row wrapline">
                  {['day', 'week', 'month'].map((key) => (
                    <button
                      className={view === key ? 'selected' : ''}
                      key={key}
                      onClick={() => change(key)}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
              {view === 'month' ? (
                <div className="monthGrid">
                  {Array.from({ length: 7 }, (_, i) => (
                    <small key={i}>{localDay(addDays('2024-01-01', i), l, { weekday: 'short' })}</small>
                  ))}
                  {Array.from({ length: (weekday(first) + 6) % 7 }, (_, i) => (
                    <i key={i} />
                  ))}
                  {Array.from({ length }, (_, i) => {
                    const d = addDays(first, i),
                      list = filtered.filter((v) => dayOf(v.start) === d)
                    return (
                      <button
                        key={d}
                        className={date === d ? 'selected' : ''}
                        onClick={() => {
                          setDate(d)
                          change('day')
                        }}
                      >
                        {i + 1}
                        {list.length > 0 && <b>{list.length}</b>}
                      </button>
                    )
                  })}
                </div>
              ) : (
                Array.from({ length }, (_, i) => {
                  const d = addDays(first, i)
                  return (
                    <div key={d} className="panel">
                      <h3>{localDay(d, l)}</h3>
                      <Rows visits={filtered.filter((v) => dayOf(v.start) === d)} open={open} />
                    </div>
                  )
                })
              )}
            </>
          ) : (
            <div className="panel">
              <Rows visits={filtered.slice().reverse()} open={open} />
            </div>
          )}
        </>
      )}
    </section>
  )
}
function Reports({
  data,
  visits,
  open,
  detailed,
}: {
  data: Admin
  visits: VisitData[]
  open: Open
  detailed: boolean
}) {
  const { l, n, t } = useText()
  const [today] = useState(() => dayOf()),
    [from, setFrom] = useState(addDays(today, -6)),
    [until, setUntil] = useState(addDays(today, 7))
  const a = midnight(from),
    b = midnight(until) + dayMs
  const report = summary(visits, a, b)
  const graph = Array.from({ length: Math.max(0, Math.min(366, (b - a) / dayMs)) }, (_, i) => {
    const d = addDays(from, i)
    return { date: localDay(d, l, { day: 'numeric', month: 'short' }), value: report.days[d] ?? 0 }
  })
  const stats = {
    visits: report.period.length,
    revenue: money(report.revenue),
    expected: money(report.expected),
    cancelled: report.cancelled,
    new: report.new,
    returning: report.returning,
  }
  return (
    <div className="form">
      <div className="row wrapline filters">
        <input
          type="date"
          aria-label={t('from')}
          value={from}
          max={until}
          onChange={(e) => {
            if (e.target.value) setFrom(e.target.value)
          }}
        />
        –
        <input
          type="date"
          aria-label={t('time')}
          min={from}
          max={addDays(from, 365)}
          value={until}
          onChange={(e) => {
            if (e.target.value) setUntil(e.target.value)
          }}
        />
      </div>
      <div className="stats">
        {Object.entries(stats).map(([k, v]) => (
          <div className="panel" key={k}>
            <small>{t(k)}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="report">
        <div className="panel">
          <h3>{t('revenue')} · AMD</h3>
          <ResponsiveContainer width="100%" height={245}>
            <AreaChart data={graph} margin={{ top: 24, right: 10, bottom: 0, left: 10 }}>
              <defs>
                <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c1ff38" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#c1ff38" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                minTickGap={25}
                tick={{ fontSize: 12, fill: '#aaa' }}
              />
              <Tooltip contentStyle={{ background: '#161616', borderColor: '#333' }} />
              <Area
                dataKey="value"
                name={t('revenue')}
                isAnimationActive={false}
                stroke="#c1ff38"
                strokeWidth={3}
                fill="url(#fill)"
                type="monotone"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="panel today">
          <h3>{t('today')}</h3>
          <Rows visits={visits.filter((v) => dayOf(v.start) === today)} open={open} />
        </div>
      </div>
      {detailed && (
        <div className="report">
          <div className="panel records">
            <h3>{t('load')}</h3>
            {utilization(report.valid, data.resources, a, b).map(({ r, percent }) => (
              <div className="row between" key={r.id}>
                {r.kind === 'BAY' ? t('bay') + ' ' : ''}
                {r.name}
                <b>{percent}%</b>
              </div>
            ))}
          </div>
          <div className="panel records">
            <h3>{t('services')}</h3>
            {data.services
              .map((s) => ({
                s,
                count: report.valid.filter((v) => v.items.some((i) => i.serviceId === s.id)).length,
              }))
              .sort((x, y) => y.count - x.count)
              .map(({ s, count }) => (
                <div className="row between" key={s.id}>
                  {n(s.names)}
                  <b>{count}</b>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
function VisitEditor({
  visit: v,
  admin,
  close,
  refresh,
}: {
  visit: VisitData
  admin: Admin | null
  close: () => void
  refresh: () => Promise<void>
}) {
  const { l, t, n } = useText(),
    task = useTask()
  const [mode, setMode] = useState(''),
    [times, setTimes] = useState<number[]>([]),
    [start, pick] = useState(0),
    [staff, setStaff] = useState(v.staffId)
  const [now] = useState(() => Date.now())
  function send(params: object) {
    task.run(async () => {
      await api('staff', { id: v.id, version: v.version, ...params })
      await refresh()
      close()
    })
  }
  function load(person: string) {
    setStaff(person)
    pick(0)
    setTimes([])
    setMode('move')
    task.run(async () =>
      setTimes((await api<{ times: number[] }>('admin?id=' + v.id + '&staff=' + person)).times),
    )
  }
  return (
    <Modal title={v.number + ' · ' + t(v.status)} close={close}>
      <div className="form">
        <b>
          {localDay(dayOf(v.start), l)} · {clock(v.start)} – {clock(v.end)} · {v.staff} · {t('bay')}{' '}
          {v.bay}
        </b>
        <p>
          {v.name} · <a href={'tel:' + v.phone}>{v.phone}</a> {v.email}
          <br />
          {v.vehicle.make} {v.vehicle.model} {v.vehicle.plate}
          <br />
          {v.note}
        </p>
        {v.items.map((i) => (
          <div key={i.serviceId} className="row between">
            {n(i.names)}
            <b>{money(i.price)}</b>
          </div>
        ))}
        <div className="total row between">
          {money(v.total)}
          {admin && <span>{t(v.paidAt ? 'paid' : 'unpaid')}</span>}
        </div>
        {mode === 'move' ? (
          <>
            <select value={staff} onChange={(e) => load(e.target.value)}>
              {admin?.resources
                .filter((r) => r.kind === 'STAFF' && r.active)
                .map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
            {task.busy ? t('loading') : <Picker value={start} times={times} pick={pick} />}
            <button
              className="cta"
              disabled={!start || task.busy}
              onClick={() => send({ action: 'move', staffId: staff, start })}
            >
              {t('save')}
            </button>
          </>
        ) : mode === 'edit' ? (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              send({ action: 'edit', ...Object.fromEntries(new FormData(e.currentTarget)) })
            }}
          >
            {(['name', 'phone', 'email', 'plate', 'note'] as const).map((k) => (
              <label key={k}>
                {k === 'email' ? 'Email' : t(k)}
                <input name={k} defaultValue={k === 'plate' ? v.vehicle.plate : v[k]} />
              </label>
            ))}
            <button className="cta">{t('save')}</button>
          </form>
        ) : (
          <div className="row wrapline tabs">
            {admin && (
              <>
                <button onClick={() => setMode('edit')}>{t('edit')}</button>
                {(v.paidAt || !['CANCELLED', 'MISSED'].includes(v.status)) && (
                  <button onClick={() => send({ action: 'paid', paid: !v.paidAt })}>
                    {t(v.paidAt ? 'unpaid' : 'paid')}
                  </button>
                )}
              </>
            )}
            {v.status === 'CONFIRMED' && (
              <>
                {admin && (
                  <>
                    <button onClick={() => load(staff)}>{t('move')}</button>
                    <button
                      onClick={() => {
                        const reason = prompt(t('reason'))
                        if (reason) send({ action: 'status', status: 'CANCELLED', reason })
                      }}
                    >
                      {t('cancel')}
                    </button>
                  </>
                )}
                {now >= v.start &&
                  ['STARTED', 'MISSED'].map((s) => (
                    <button key={s} onClick={() => send({ action: 'status', status: s })}>
                      {t(s)}
                    </button>
                  ))}
              </>
            )}
            {v.status === 'STARTED' && (
              <button onClick={() => send({ action: 'status', status: 'DONE' })}>{t('DONE')}</button>
            )}
          </div>
        )}
        {task.notice}
      </div>
    </Modal>
  )
}
function Notifications({
  user,
  enabled,
  admin,
}: {
  user: Actor
  enabled: boolean
  admin: Admin | null
}) {
  const { t, l } = useText(),
    task = useTask(),
    [url, setURL] = useState('')
  function send(op: string) {
    task.run(async () => {
      const res = await api<{ url?: string }>('telegram/link', { op, lang: l })
      if (res.url) setURL(res.url)
      else location.reload()
    })
  }
  return (
    <div className="form">
      <div className="panel form">
        <h3>Telegram</h3>
        {!enabled && <p>{t('offline')}</p>}
        <div className="row wrapline">
          <button
            className="outlined"
            disabled={!user.linked && !enabled}
            onClick={() => send(user.linked ? 'unlink' : 'link')}
          >
            {t(user.linked ? 'unlink' : 'link')}
          </button>
          <label>
            <input type="checkbox" checked={user.alerts} onChange={() => send('alerts')} />
            {t('notifications')}
          </label>
        </div>
        {url && (
          <a className="cta" href={url} rel="noreferrer" target="_blank">
            Telegram ↗
          </a>
        )}
        {task.notice}
      </div>
      {admin && (
        <div className="panel records">
          {admin.jobs.map((j) => (
            <div className="row between wrapline" key={j.key}>
              <small>
                {dayOf(j.due)} {clock(j.due)}
              </small>
              <b>{j.user.name}</b>
              {j.booking?.number} {t.has(j.event) ? t(j.event) : j.event} · {t(j.state)} ({j.tries})
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
