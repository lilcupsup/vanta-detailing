'use client'
import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { Tab } from './dashboard'
import type { Catalog } from '@/server/catalog'
import type { Admin } from '@/server/manage'
import { dayOf, clock, hhmm, localDay, addDays } from '@/lib/date'
import { langs } from '@/lib/i18n'
import { Modal, useTask, useText, api } from './shared'
type Props = { tab: Tab; admin: Admin; catalog: Catalog; refresh: () => Promise<void> }
export function Editors({ tab, admin: a, catalog, refresh }: Props) {
  const { t, n } = useText(),
    task = useTask()
  const [editing, set] = useState<{ op: string; id?: string }>()
  const close = () => set(undefined)
  if (tab === 'schedule') return <Schedules admin={a} refresh={refresh} />
  if (tab === 'settings')
    return (
      <form
        className="panel form"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          task.run(async () => {
            const settings = Object.fromEntries(
              [...form.entries()]
                .filter(([k]) => k !== 'address')
                .map(([k, v]) => [k, k === 'phone' ? v : Number(v)]),
            )
            await api('admin', { op: 'settings', ...settings, address: form.getAll('address') })
            await refresh()
            task.setMsg(t('saved'))
          })
        }}
      >
        <Labels title={t('address')} name="address" values={a.settings.address} />
        <div className="fields">
          <label>
            {t('phone')}
            <input name="phone" defaultValue={a.settings.phone} required />
          </label>
          {(['step', 'lead', 'horizon', 'cutoff', 'buffer'] as const).map((k) => (
            <label key={k}>
              {t(k)} {k !== 'horizon' && ' · ' + t('mins')}
              <input required min={0} type="number" name={k} defaultValue={a.settings[k]} />
            </label>
          ))}
        </div>
        {task.notice}
        <button disabled={task.busy} className="cta">
          {t('save')}
        </button>
      </form>
    )
  const items =
    tab === 'services'
      ? a.services
      : a.resources.filter((r) => r.kind === (tab === 'bays' ? 'BAY' : 'STAFF'))
  const op = tab === 'services' ? 'service' : 'resource'
  return (
    <div className="form">
      <div className="row wrapline">
        <button className="cta" onClick={() => set({ op })}>
          <Plus />
          {t('add')}
        </button>
        {tab === 'services' && (
          <>
            <button className="outlined" onClick={() => set({ op: 'category' })}>
              <Plus />
              {t('category')}
            </button>
            {a.categories.map((c) => (
              <button key={c.id} className="outlined" onClick={() => set({ op: 'category', id: c.id })}>
                {n(c.names)}
                {!c.active && ' · ×'}
                <Pencil size={14} />
              </button>
            ))}
          </>
        )}
      </div>
      <div className="panel records">
        {items.map((v) => (
          <button className="row" key={v.id} onClick={() => set({ op, id: v.id })}>
            {v.photo && <img width="54" height="45" src={v.photo} alt="" />}
            {'name' in v ? v.name : n(v.names)}
            {!v.active && ' · ×'}
            <Pencil className="ml-auto" size={16} />
          </button>
        ))}
      </div>
      {editing && (
        <Modal title={t(editing.id ? 'edit' : 'add')} close={close}>
          <Edit tab={tab} admin={a} catalog={catalog} refresh={refresh} close={close} {...editing} />
        </Modal>
      )}
    </div>
  )
}
function Labels({ title, name, values }: { title: string; name: string; values?: string[] }) {
  return (
    <fieldset className="form">
      {langs.map((l, i) => (
        <label key={l}>
          {title} · {l.toUpperCase()}
          <input
            name={name}
            defaultValue={values?.[i]}
            required={name !== 'bio' && name !== 'details'}
            maxLength={name === 'details' ? 550 : 90}
          />
        </label>
      ))}
    </fieldset>
  )
}
function Edit({
  op,
  id,
  tab,
  admin: a,
  catalog,
  refresh,
  close,
}: Props & { op: string; id?: string; close: () => void }) {
  const { t, n } = useText(),
    task = useTask()
  const r = a.resources.find((x) => x.id === id),
    s = a.services.find((x) => x.id === id),
    c = a.categories.find((x) => x.id === id)
  const team = tab === 'team'
  async function submit(form: FormData) {
    const val = (k: string) => String(form.get(k) || '')
    const common = { op, id, active: form.has('active') }
    let photo = s?.photo || r?.photo || ''
    const file = form.get('photo')
    if (file instanceof File && file.size) {
      if (file.size > 4000000) throw Error('invalid')
      const fd = new FormData()
      fd.set('photo', file)
      const res = await fetch('/api/upload', { method: 'POST', body: fd })
      if (!res.ok) throw Error('invalid')
      photo = (await res.json()).url
    }
    if (op === 'category') await api('admin', { ...common, names: form.getAll('names') })
    if (op === 'service')
      await api('admin', {
        ...common,
        names: form.getAll('names'),
        details: form.getAll('details'),
        photo: photo || '/art/tiles0.webp',
        categoryId: val('category'),
        rates: catalog.classes.map(({ id }) => ({
          classId: id,
          price: +val('price' + id),
          minutes: +val('minutes' + id),
        })),
      })
    if (op === 'resource')
      await api('admin', {
        ...common,
        kind: team ? 'STAFF' : 'BAY',
        name: val('name'),
        email: val('email') || undefined,
        pass: val('pass') || undefined,
        photo,
        bio: form.getAll('bio'),
        services: form.getAll('services'),
      })
    await refresh()
    close()
  }
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        task.run(() => submit(form))
      }}
    >
      {op === 'resource' ? (
        <>
          <label>
            {t('name')}
            <input name="name" defaultValue={r?.name} required />
          </label>
          {team && (
            <>
              <label>
                Email
                <input
                  type="email"
                  autoComplete="off"
                  required
                  defaultValue={r?.user?.email}
                  name="email"
                />
              </label>
              <label>
                {t('newpass')} {id && ' · ' + t('optional')}
                <input
                  type="password"
                  autoComplete="new-password"
                  name="pass"
                  minLength={12}
                  required={!id}
                />
              </label>
              <Labels name="bio" title={t('description')} values={r?.bio} />
            </>
          )}
          <b>{t('services')}</b>
          <div className="fields">
            {a.services.map((service) => (
              <div key={service.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    name="services"
                    value={service.id}
                    defaultChecked={!!r?.services.some((x) => x.id === service.id)}
                  />
                  {n(service.names)}
                </label>
              </div>
            ))}
          </div>
        </>
      ) : (
        <Labels title={t('name')} name="names" values={c?.names || s?.names} />
      )}
      {op === 'service' && (
        <>
          <label>
            {t('category')}
            <select name="category" defaultValue={s?.categoryId}>
              {a.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {n(c.names)}
                </option>
              ))}
            </select>
          </label>
          <Labels title={t('description')} name="details" values={s?.details} />
          {catalog.classes.map((k) => (
            <div key={k.id}>
              <b>{n(k.names)}</b>
              <div className="fields">
                <label>
                  {t('price')} · AMD
                  <input
                    required
                    type="number"
                    min={0}
                    name={'price' + k.id}
                    defaultValue={s?.rates[k.id].price}
                  />
                </label>
                <label>
                  {t('mins')}
                  <input
                    type="number"
                    required
                    min={1}
                    name={'minutes' + k.id}
                    defaultValue={s?.rates[k.id].minutes}
                  />
                </label>
              </div>
            </div>
          ))}
        </>
      )}
      {(op === 'service' || team) && (
        <label>
          {t('photo')} · JPEG, PNG, WebP ≤ 4 MB
          <input type="file" accept="image/png,image/jpeg,image/webp" name="photo" />
        </label>
      )}
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={(r ?? s ?? c)?.active ?? true} />
        {t('active')}
      </label>
      {task.notice}
      <button disabled={task.busy} className="cta">
        {t('save')}
      </button>
    </form>
  )
}
function Schedules({ admin: a, refresh }: { admin: Admin; refresh: () => Promise<void> }) {
  const { t, l } = useText(),
    task = useTask()
  const [id, set] = useState(a.resources.find((r) => r.kind === 'CENTER')!.id)
  const [editing, edit] = useState('')
  const r = a.resources.find((v) => v.id === id)!
  const shift = r.shifts.find((s) => s.id === editing)
  const days = [1, 2, 3, 4, 5, 6, 0],
    title = (wd: number) => localDay(addDays('2024-01-07', wd), l, { weekday: 'long' })
  const send = (params: object) =>
    task.run(async () => {
      await api('admin', { resourceId: id, ...params })
      edit('')
      await refresh()
      task.setMsg(t('saved'))
    })
  function remove(entity: string, id: string) {
    if (confirm(t('sure'))) send({ op: 'remove', entity, id })
  }
  function submit(e: React.FormEvent<HTMLFormElement>, op: string) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const convert = (s: string) => {
      const v = String(fields.get(s))
      return op === 'shift' ? +v.slice(0, 2) * 60 + +v.slice(3) : Date.parse(v + ':00+04:00')
    }
    send({
      op,
      id: op === 'shift' ? shift?.id : undefined,
      start: convert('start'),
      end: convert('end'),
      reason: fields.get('reason'),
      weekday: Number(fields.get('weekday')),
    })
  }
  return (
    <section className="form">
      <select
        value={id}
        onChange={(e) => {
          edit('')
          set(e.target.value)
          task.setMsg('')
        }}
      >
        {a.resources.map((r) => (
          <option key={r.id} value={r.id}>
            {r.kind === 'BAY' ? t('bay') + ' ' : ''}
            {r.name}
          </option>
        ))}
      </select>
      {task.notice}
      <div className="report">
        <div className="panel">
          <h3>{t('working')}</h3>
          <form className="form" key={id + editing} onSubmit={(e) => submit(e, 'shift')}>
            <select name="weekday" defaultValue={shift?.weekday}>
              {days.map((d) => (
                <option key={d} value={d}>
                  {title(d)}
                </option>
              ))}
            </select>
            <div className="fields">
              <input
                type="time"
                name="start"
                defaultValue={shift ? hhmm(shift.start) : '09:00'}
                required
              />
              <input type="time" name="end" defaultValue={shift ? hhmm(shift.end) : '20:00'} required />
            </div>
            <button className="outlined">{t(shift ? 'save' : 'add')}</button>
            {shift && (
              <button type="button" onClick={() => edit('')}>
                {t('back')}
              </button>
            )}
          </form>
          <div className="records">
            {days.map((d) =>
              r.shifts
                .filter((s) => s.weekday === d)
                .map((s) => (
                  <div key={s.id} className="row between">
                    <span>
                      {title(d)}{' '}
                      <b>
                        {hhmm(s.start)} – {hhmm(s.end)}
                      </b>
                    </span>
                    <button className="icon ml-auto" title={t('edit')} onClick={() => edit(s.id)}>
                      <Pencil size={17} />
                    </button>
                    <button title={t('remove')} onClick={() => remove('shift', s.id)} className="icon">
                      <Trash2 size={17} />
                    </button>
                  </div>
                )),
            )}
          </div>
        </div>
        <div className="panel">
          <h3>{t('pause')}</h3>
          <form className="form" onSubmit={(e) => submit(e, 'closure')}>
            <small>{t('local')}</small>
            <input type="datetime-local" name="start" required />
            <input type="datetime-local" name="end" required />
            <input placeholder={t('reason')} name="reason" required />
            <button className="outlined">{t('add')}</button>
          </form>
          {r.breaks.map((v) => (
            <div className="row between" key={v.id}>
              <span>
                {v.reason}
                <small>
                  {dayOf(v.start)} {clock(v.start)} – {dayOf(v.end)} {clock(v.end)}
                </small>
              </span>
              <button className="icon" title={t('remove')} onClick={() => remove('closure', v.id)}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
