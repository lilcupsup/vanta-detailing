'use client'
import { useEffect, useState, useMemo, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  UserRound,
  CarFront,
  Sparkles,
  Car,
  Truck,
  Van,
  CalendarPlus,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useForm } from 'react-hook-form'
import type { Catalog } from '@/server/catalog'
import type { VisitData } from '@/server/bookings'
import { contact } from '@/lib/validation'
import { dayOf, addDays, localDay, weekday, clock, money, minute } from '@/lib/date'
import { useText, api, useTask } from './shared'
type Times = { times: number[]; total?: number; minutes?: number }
export function Picker({
  times,
  value,
  pick,
}: {
  times: number[]
  value: number
  pick: (v: number) => void
}) {
  const { t, l } = useText()
  const byDay = useMemo(() => {
    const m = new Map<string, number[]>()
    for (const time of times) {
      const day = dayOf(time)
      if (!m.has(day)) m.set(day, [])
      m.get(day)!.push(time)
    }
    return m
  }, [times])
  const dates = [...byDay.keys()]
  const [current, set] = useState(value ? dayOf(value) : dates[0])
  const day = current && byDay.has(current) ? current : dates[0]
  if (!day) return <p className="notice">{t('none')}</p>
  const month = day.slice(0, 7),
    first = month + '-01'
  const days = new Date(Date.UTC(+month.slice(0, 4), +month.slice(-2), 0)).getUTCDate()
  const prev = dates.filter((s) => s.slice(0, 7) < month).at(-1),
    next = dates.find((s) => s.slice(0, 7) > month)
  function go(d?: string) {
    if (d) {
      set(d)
      pick(0)
    }
  }
  const nearest = times[0]
  return (
    <div className="picker">
      <div>
        <div className="row between">
          <button
            type="button"
            aria-label={t('back')}
            className="icon"
            disabled={!prev}
            onClick={() => go(prev)}
          >
            <ChevronLeft />
          </button>
          <b className="capitalize">{localDay(day, l, { month: 'long', year: 'numeric' })}</b>
          <button
            type="button"
            className="icon"
            disabled={!next}
            aria-label={t('next')}
            onClick={() => go(next)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="dates">
          {Array.from({ length: 7 }, (_, i) => (
            <small key={i}>{localDay(addDays('2024-01-01', i), l, { weekday: 'short' })}</small>
          ))}
          {Array.from({ length: (weekday(first) + 6) % 7 }, (_, i) => (
            <i key={i} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const d = addDays(first, i)
            return (
              <button
                type="button"
                key={d}
                aria-label={localDay(d, l)}
                aria-pressed={d === day}
                disabled={!byDay.has(d)}
                onClick={() => go(d)}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="nearest"
          onClick={() => {
            set(dayOf(nearest))
            pick(nearest)
          }}
        >
          {t('nearest')}{' '}
          <b>
            {localDay(dayOf(nearest), l)} · {clock(nearest)}
          </b>
        </button>
      </div>
      <div className="slots">
        <b>{localDay(day, l)}</b>
        <small>{t('local')}</small>
        {['morning', 'midday', 'evening'].map((key, i) => {
          const data = byDay.get(day)!.filter((v) => {
            const h = +clock(v).slice(0, 2)
            return (h < 12 ? 0 : h < 17 ? 1 : 2) === i
          })
          return data.length ? (
            <div key={key}>
              <small>{t(key)}</small>
              <div className="times">
                {data.map((v) => (
                  <button key={v} type="button" aria-pressed={value === v} onClick={() => pick(v)}>
                    {clock(v)}
                  </button>
                ))}
              </div>
            </div>
          ) : null
        })}
      </div>
    </div>
  )
}
const stages = ['car', 'services', 'staff', 'time', 'confirm']
const titles = ['chooseCar', 'chooseServices', 'chooseStaff', 'chooseTime', 'chooseConfirm']
type Fields = {
  make: string
  model: string
  name: string
  email: string
  phone: string
  note: string
  plate: string
}
export function Booking({
  catalog,
  initial,
  owner,
}: {
  catalog: Catalog
  initial: string
  owner: boolean
}) {
  const { l, t, n } = useText(),
    task = useTask()
  const { services, classes, resources, settings } = catalog
  const person = resources.find((r) => r.kind === 'STAFF' && r.id === initial)
  const [step, setStep] = useState(0),
    [car, setCar] = useState(0),
    [ids, setIds] = useState<string[]>(services.some((s) => s.id === initial) ? [initial] : []),
    [staff, setStaff] = useState(person?.id || ''),
    [start, setStart] = useState(0)
  const [times, setTimes] = useState<number[] | null>(null),
    [quote, setQuote] = useState<Times>(),
    [revision, refresh] = useState(0)
  const key = useRef(''),
    {
      register,
      getValues,
      trigger,
      setError,
      formState: { errors },
    } = useForm<Fields>({ defaultValues: { phone: '+374' } })
  const selected = services.filter((s) => ids.includes(s.id))
  const matching = resources.filter((r) => ids.every((id) => r.services.some((s) => s.id === id)))
  const masters = matching.filter((r) => r.kind === 'STAFF'),
    compatible = masters.length > 0 && matching.some((r) => r.kind === 'BAY')
  const rates = selected.map((s) => s.rates.find((r) => r.classId === car)!)
  const total = quote?.total ?? rates.reduce((acc, r) => acc + r.price, 0),
    minutes = quote?.minutes ?? rates.reduce((acc, r) => acc + r.minutes, 0)
  const filter = useMemo(
    () => ({ classId: car, services: ids, staffId: staff || undefined }),
    [car, ids, staff],
  )
  const { setMsg } = task
  useEffect(() => {
    if (step !== 3) return
    let active = true
    api<Times>('availability', filter)
      .then((res) => {
        if (active) {
          setTimes(res.times)
          setQuote(res)
          setStart((s) => (res.times.includes(s) ? s : 0))
        }
      })
      .catch((e) => {
        if (active) {
          setTimes([])
          setMsg(t(t.has(e.message) ? e.message : 'error'))
        }
      })
    return () => {
      active = false
    }
  }, [filter, revision, step, setMsg, t])
  function go(i: number) {
    setStep(i)
    task.setMsg('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function clear() {
    setStart(0)
    setTimes(null)
    setQuote(undefined)
    key.current = ''
  }
  function toggle(id: string) {
    const updated = ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]
    if (!masters.find((r) => r.id === staff && updated.every((k) => r.services.some((s) => s.id === k))))
      setStaff('')
    setIds(updated)
    clear()
  }
  async function submit() {
    if (
      step === 0 &&
      (!(await trigger(['make', 'model'])) || !getValues('make').trim() || !getValues('model').trim())
    )
      throw Error('invalid')
    if (step < 4) {
      go(step + 1)
      return
    }
    const fields = getValues()
    const valid = contact.safeParse(fields)
    if (!valid.success) {
      const field = valid.error.issues[0].path[0] as keyof Fields
      setError(field, { type: 'validate' }, { shouldFocus: true })
      throw Error('invalid')
    }
    if (!(await trigger())) throw Error('invalid')
    key.current ||= crypto.randomUUID()
    try {
      const result = await api<{ token: string }>('bookings', {
        ...fields,
        ...filter,
        total,
        minutes,
        start,
        requestKey: key.current,
        lang: l,
      })
      location.replace('/' + l + '/visit?created=1#' + result.token)
    } catch (e) {
      if (e instanceof Error && ['conflict', 'changed'].includes(e.message)) {
        clear()
        go(3)
        refresh((n) => n + 1)
      }
      throw e
    }
  }
  const disable = (step === 1 && (!ids.length || !compatible)) || (step === 3 && !start) || task.busy
  const input = (
    field: keyof Fields,
    title: string,
    placeholder = '',
    required = false,
    type = 'text',
  ) => (
    <label>
      {title}
      {!required ? ' · ' + t('optional') : ''}
      <input
        {...register(field, { required })}
        type={type}
        placeholder={placeholder}
        maxLength={field === 'plate' ? 16 : field === 'email' ? 160 : 90}
        required={required}
        aria-invalid={!!errors[field]}
      />
      {errors[field] && <small>{field === 'phone' ? '+374 00 000 000' : t('invalid')}</small>}
    </label>
  )
  return (
    <main className="wrap booking">
      <div className="progressSteps">
        {stages.map((s, i) => (
          <button
            key={s}
            className={i <= step ? 'on' : ''}
            aria-current={i === step ? 'step' : undefined}
            disabled={i >= step}
            onClick={() => go(i)}
          >
            <b>{step > i ? <Check size={16} /> : i + 1}</b>
            <span>{t(s)}</span>
          </button>
        ))}
      </div>
      <h1>{t(titles[step])}</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!disable) task.run(submit)
        }}
        className="bookGrid"
      >
        <motion.div
          key={step}
          className="panel"
          initial={{ opacity: 0.75, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
        >
          {step === 0 && (
            <div className="form">
              <div className="options">
                {classes.map((c, i) => {
                  const Icon = [CarFront, Car, Truck, Van][i]
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={car === c.id ? 'option selected' : 'option'}
                      aria-pressed={car === c.id}
                      onClick={() => {
                        setCar(c.id)
                        clear()
                      }}
                    >
                      <Icon size={29} />
                      {n(c.names)}
                      {car === c.id && <Check size={18} />}
                    </button>
                  )
                })}
              </div>
              <div className="fields">
                {input('make', t('make'), 'BMW', true)}
                {input('model', t('model'), 'X5', true)}
              </div>
            </div>
          )}
          {step === 1 && (
            <div className="choices">
              {services.map((s) => {
                const r = s.rates.find((r) => r.classId === car)!,
                  chosen = ids.includes(s.id)
                return (
                  <button
                    type="button"
                    key={s.id}
                    className={'choice ' + (chosen ? 'selected' : '')}
                    aria-pressed={chosen}
                    onClick={() => toggle(s.id)}
                  >
                    <img src={s.photo} alt="" />
                    <span>
                      {n(s.names)}
                      <small>
                        {r.minutes} {t('mins')}
                      </small>
                    </span>
                    <strong>{money(r.price)}</strong>
                    <i>{chosen && <Check size={16} />}</i>
                  </button>
                )
              })}
              {!compatible && <p className="notice">{t('incompatible')}</p>}
            </div>
          )}
          {step === 2 && (
            <div className="choices">
              {[null, ...masters].map((r) => (
                <button
                  type="button"
                  key={r?.id || 'any'}
                  className={'choice master ' + (staff === (r?.id ?? '') ? 'selected' : '')}
                  onClick={() => {
                    setStaff(r?.id || '')
                    clear()
                  }}
                >
                  {r?.photo ? <img src={r.photo} alt="" /> : r ? <UserRound /> : <Sparkles />}
                  <span>
                    {r ? r.name : t('any')}
                    <small>{r ? n(r.bio) : t('nearest')}</small>
                  </span>
                  {staff === (r?.id ?? '') && <Check />}
                </button>
              ))}
            </div>
          )}
          {step === 3 &&
            (times ? <Picker times={times} pick={setStart} value={start} /> : <p>{t('loading')}</p>)}
          {step === 4 && (
            <div className="form">
              <div className="fields">
                {input('name', t('name'), '', true)}
                {input('phone', t('phone'), '+374 00 000 000', true, 'tel')}
                {input('email', 'Email', '', false, 'email')}
                {input('plate', t('plate'))}
              </div>
              <label>
                {t('note')} · {t('optional')}
                <textarea {...register('note')} maxLength={500} />
              </label>
              <small>
                {n(settings.address)} · {t('pay')}
                <br />
                {t('policy')} {settings.cutoff} {t('mins')}
              </small>
            </div>
          )}
        </motion.div>
        <aside className="panel form">
          <h3>{t('order')}</h3>
          <div className="line">
            <CarFront />
            <span>
              {step > 0 ? getValues('make') + ' ' + getValues('model') : t('car')}
              <small>{n(classes[car].names)}</small>
            </span>
          </div>
          {selected.map((s, i) => (
            <div className="row between" key={s.id}>
              <span>{n(s.names)}</span>
              <b>{money(rates[i].price)}</b>
            </div>
          ))}
          {step >= 2 && (
            <div className="line">
              <UserRound />
              {masters.find((r) => r.id === staff)?.name || t('any')}
            </div>
          )}
          {start > 0 && (
            <div className="line">
              <CalendarDays />
              {localDay(dayOf(start), l)} · {clock(start)}
            </div>
          )}
          <div className="total row between">
            <span>
              {t('sum')}
              <small>
                {minutes} {t('mins')}
              </small>
            </span>
            {money(total)}
          </div>
          {task.notice}
          {step === 3 && times?.length === 0 && (
            <button
              type="button"
              className="outlined"
              onClick={() => {
                task.setMsg('')
                setTimes(null)
                refresh((r) => r + 1)
              }}
            >
              {t('retry')}
            </button>
          )}
          <button className="cta" type="submit" disabled={disable}>
            {task.busy ? t('loading') : t(step === 4 ? 'submit' : 'next')} <ArrowRight size={19} />
          </button>
          {step > 0 && (
            <button type="button" className="sub" onClick={() => go(step - 1)}>
              <ArrowLeft size={18} />
              {t('back')}
            </button>
          )}
          {owner && (
            <a className="muted" href={'/' + l + '/admin'}>
              {t('admin')}
            </a>
          )}
        </aside>
      </form>
    </main>
  )
}
function download(v: VisitData) {
  const fmt = (stamp: number) => new Date(stamp).toISOString().replace(/[-:]/g, '').replace('.000Z', 'Z')
  const data = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VANTA//Booking//EN',
    'BEGIN:VEVENT',
    'UID:' + v.id + '@vanta',
    'DTSTAMP:' + fmt(Date.now()),
    'DTSTART:' + fmt(v.start),
    'DTEND:' + fmt(v.end),
    'SUMMARY:VANTA Detailing ' + v.number,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar' }))
  a.download = v.number + '.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function Visit({ catalog }: { catalog: Catalog }) {
  const { l, t, n } = useText(),
    task = useTask(),
    { run } = task
  const [v, set] = useState<VisitData>(),
    [moving, move] = useState<number[]>(),
    [time, pick] = useState(0),
    [link, setLink] = useState(''),
    [copied, copy] = useState(false)
  const once = useRef(false)
  const [timeNow, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (once.current) return
    once.current = true
    const token = location.hash.slice(1)
    history.replaceState(history.state, '', location.pathname)
    queueMicrotask(() =>
      run(async () => {
        const visit = await api<VisitData>('visit', token ? { token } : undefined)
        if (token) setLink(location.origin + location.pathname + '#' + token)
        set(visit)
      }),
    )
  }, [run])
  if (!v) return <main className="wrap section">{task.notice || t('loading')}</main>
  const active = v.status === 'CONFIRMED'
  const editable = active && v.start - timeNow >= catalog.settings.cutoff * minute
  async function update(data: object) {
    await task.run(async () => {
      const changed = await api<VisitData>('visit', { ...data, id: v!.id, version: v!.version })
      set(changed)
      move(undefined)
      pick(0)
    })
  }
  return (
    <main className="wrap section visit form">
      <div className="eyebrow">
        <i />
        {v.number}
      </div>
      <h1>{active ? t('success') : t(v.status)}</h1>
      <div className="panel form">
        <div className="line">
          <CalendarDays />
          {localDay(dayOf(v.start), l)} · {clock(v.start)} – {clock(v.end)}
        </div>
        <small>
          {n(catalog.settings.address)} · {t('local')}
        </small>
        <div className="line">
          <UserRound />
          {v.staff} · {t('bay')} {v.bay}
        </div>
        <div className="line">
          <CarFront />
          {v.vehicle.make} {v.vehicle.model}
        </div>
        {v.items.map((i) => (
          <div className="row between" key={i.serviceId}>
            {n(i.names)}
            <b>{money(i.price)}</b>
          </div>
        ))}
        <div className="row between total">
          <span>
            {t('sum')}
            <small>{t('pay')}</small>
          </span>
          {money(v.total)}
        </div>
        {active && link && (
          <>
            <p>{t('saveLink')}</p>
            <input aria-label={t('visit')} readOnly onFocus={(e) => e.target.select()} value={link} />
            <button
              className="cta"
              onClick={() =>
                task.run(async () => {
                  await navigator.clipboard.writeText(link)
                  copy(true)
                })
              }
            >
              <Copy size={18} />
              {t(copied ? 'copied' : 'copy')}
            </button>
          </>
        )}
        {active && (
          <button className="outlined" onClick={() => download(v)}>
            <CalendarPlus size={18} />
            {t('calendar')}
          </button>
        )}
        {editable ? (
          moving ? (
            <>
              <Picker times={moving} pick={pick} value={time} />
              <button
                className="cta"
                disabled={!time || task.busy}
                onClick={() => update({ action: 'move', start: time })}
              >
                {t('move')}
              </button>
              <button onClick={() => move(undefined)}>{t('back')}</button>
            </>
          ) : (
            <div className="row between wrapline">
              <button
                className="outlined"
                onClick={() => task.run(async () => move((await api<Times>('visit?times')).times))}
              >
                <Clock3 size={18} />
                {t('move')}
              </button>
              <button
                disabled={task.busy}
                onClick={() => {
                  if (confirm(t('sure'))) update({ action: 'status', status: 'CANCELLED' })
                }}
              >
                {t('cancel')}
              </button>
            </div>
          )
        ) : (
          active && <p>{t('expired')}</p>
        )}
        {task.notice}
      </div>
      <a className="sub" href={'/' + l}>
        {t('home')}
        <ArrowUpRight />
      </a>
    </main>
  )
}
