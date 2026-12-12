import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { BOOKING_SELECT, ensureCustomer, errText, loadEstablishments, loadGroup, loadGroupPaid, loadGroupPaidMap, mergeGroup, mergeGroups, splitAmount, loadIbanAccounts, loadMsgSettings, loadCategories, loadCustomers, loadEquipment, loadStaff, loadMainAccounts, must, useLoad } from '../lib/data'
import { cleanIban, customerMessage, DEFAULT_MSG, ibanOk, waLink, workerMessage, type MsgSettings } from '../lib/whatsapp'
import { useAuth } from '../lib/auth'
import { addDays, fmtDate, fmtDateTime, fmtDay, fmtTime, localDT, startOfDay, ymd } from '../lib/format'
import type { Account, Booking, BookingStatus, Customer, Equipment, PricingType, Profile } from '../lib/types'
import { Badge, Button, Card, Choice, Empty, Field, Input, Loading, Money, NumInput, PageTitle, Select, Sheet, TextArea, toast } from '../components/ui'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { BookingsTable } from './BookingsTable'
import { invoiceHtml, invoiceNo, invoicePdf, loadBookingPayments, ORG_NAME, shareOrDownload } from '../lib/invoice'
import { TxList, TX_SELECT } from '../components/TxList'
import type { Tx } from '../lib/types'

export { BOOKING_SELECT }

export const statusTone: Record<BookingStatus, 'blue' | 'amber' | 'green' | 'stone'> = {
  booked: 'blue', in_progress: 'amber', done: 'green', cancelled: 'stone',
}

export function BookingCard({ b, onClick }: { b: Booking; onClick?: () => void }) {
  const { t, lang } = useI18n()
  const sameDay = ymd(new Date(b.start_at)) === ymd(new Date(b.end_at))
  return (
    <Card onClick={onClick} className={`border-s-8 ${b.status === 'in_progress' ? 'border-s-amber-500' : b.status === 'done' ? 'border-s-emerald-500' : b.status === 'cancelled' ? 'border-s-stone-300 opacity-60' : 'border-s-sky-500'}`}>
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0">
          <div className="font-extrabold text-lg">🚜 {b.equipment?.name}{b.items && b.items.length > 1 && <span className="ms-2 text-xs font-bold rounded-full bg-brand-100 text-brand-800 px-2 py-0.5 align-middle">{b.items.length} {t('machines')}</span>}</div>
          <div className="text-stone-600">👤 {b.customer?.name ?? '—'}{(() => { const w = [...new Set((b.items ?? [b]).map((r) => r.worker?.name).filter(Boolean))].join('، '); return w ? ` · 👷 ${w}` : '' })()}</div>
          <div className="text-stone-500 text-sm mt-1">
            🕒 {sameDay ? `${fmtDate(b.start_at, lang)} · ${fmtTime(b.start_at, lang)} – ${fmtTime(b.end_at, lang)}` : `${fmtDateTime(b.start_at, lang)} → ${fmtDateTime(b.end_at, lang)}`}
          </div>
          {b.location && <div className="text-stone-500 text-sm">📍 {b.location}</div>}
        </div>
        <div className="text-end shrink-0">
          <Badge tone={statusTone[b.status]}>{t(b.status)}</Badge>
          <div className="font-extrabold mt-2"><Money v={b.total} /></div>
        </div>
      </div>
    </Card>
  )
}

export default function Bookings() {
  const { t, lang } = useI18n()
  const [day, setDay] = useState(startOfDay(new Date()))
  const [weekStart, setWeekStart] = useState(addDays(startOfDay(new Date()), -1))
  const [form, setForm] = useState<Booking | 'new' | null>(null)
  const [detail, setDetail] = useState<Booking | null>(null)
  const [view, setViewState] = useState<'calendar' | 'table'>(() => { try { return localStorage.getItem('bookingsView') === 'table' ? 'table' : 'calendar' } catch { return 'calendar' } })
  const setView = (v: 'calendar' | 'table') => { setViewState(v); try { localStorage.setItem('bookingsView', v) } catch { /* ignore */ } }
  const [tick, setTick] = useState(0)
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])

  // load whole visible week once, so we can show dots per day
  const { data, loading, reload } = useLoad(async () => {
    const from = days[0].toISOString()
    const to = addDays(days[6], 1).toISOString()
    return must(await supabase.from('bookings').select(BOOKING_SELECT)
      .lt('start_at', to).gt('end_at', from).order('start_at')) as Booking[]
  }, [weekStart])

  const reloadAll = () => { reload(); setTick((x) => x + 1) }
  const dayList = mergeGroups((data ?? []).filter((b) => new Date(b.start_at) < addDays(day, 1) && new Date(b.end_at) > day))
  const countFor = (d: Date) => mergeGroups(data ?? []).filter((b) => b.status !== 'cancelled' && new Date(b.start_at) < addDays(d, 1) && new Date(b.end_at) > d).length

  return (
    <div>
      <div className="print:hidden">
      <PageTitle action={<Button onClick={() => setForm('new')}>➕ {t('newBooking')}</Button>}>{t('bookings')}</PageTitle>
      <div className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-2xl bg-stone-200/70">
        {(['calendar', 'table'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
            className={`rounded-xl py-2.5 font-extrabold text-lg ${view === v ? 'bg-white shadow text-brand-700' : 'text-stone-600'}`}>
            {v === 'calendar' ? `📅 ${t('calendarView')}` : `📋 ${t('tableView')}`}
          </button>
        ))}
      </div>
      </div>

      {view === 'table' ? <BookingsTable onOpen={setDetail} tick={tick} /> : <>

      <div className="flex items-center gap-1 mb-4">
        <button className="w-10 h-14 rounded-xl bg-white border text-xl" onClick={() => setWeekStart(addDays(weekStart, -7))}>{lang === 'en' ? '‹' : '›'}</button>
        <div className="grid grid-cols-7 gap-1 flex-1">
          {days.map((d) => {
            const sel = ymd(d) === ymd(day)
            const n = countFor(d)
            const isToday = ymd(d) === ymd(new Date())
            return (
              <button key={ymd(d)} onClick={() => setDay(d)}
                className={`rounded-xl py-2 text-xs font-bold border-2 ${sel ? 'bg-brand-600 text-white border-brand-600' : isToday ? 'bg-brand-50 border-brand-500' : 'bg-white border-stone-200'}`}>
                <div>{fmtDay(d, lang).split(' ')[0]}</div>
                <div className="text-lg num">{d.getDate()}</div>
                <div className={`text-[10px] ${n ? '' : 'invisible'}`}>{'●'.repeat(Math.min(n, 3))}</div>
              </button>
            )
          })}
        </div>
        <button className="w-10 h-14 rounded-xl bg-white border text-xl" onClick={() => setWeekStart(addDays(weekStart, 7))}>{lang === 'en' ? '›' : '‹'}</button>
      </div>

      <h2 className="font-bold text-stone-500 mb-2">{fmtDate(day, lang)}</h2>
      {loading ? <Loading /> : dayList.length === 0 ? <Empty text={t('noBookings')} /> : (
        <div className="space-y-3">{dayList.map((b) => <BookingCard key={b.id} b={b} onClick={() => setDetail(b)} />)}</div>
      )}
      </>}

      <BookingForm value={form} defaultDay={day} onClose={() => setForm(null)} onSaved={reloadAll} />
      <BookingDetail b={detail} onClose={() => setDetail(null)} onChanged={reloadAll} onEdit={(b) => { setDetail(null); setForm(b) }} />
    </div>
  )
}

function hoursBetween(a: string, b: string) { return Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 36e5) }

/** Arabic-friendly search key: unify alef/ta-marbuta/ya forms, drop diacritics and spaces. */
const normAr = (s: string) => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '')
const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

/** Customer combobox: tap to list all customers, type to filter by name or mobile, or keep the typed name as a new customer. */
function CustomerPicker({ custs, name, phone, id, onChange }: {
  custs: Customer[]; name: string; phone: string; id: string
  onChange: (v: { name: string; phone: string; id: string }) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', h)
    return () => document.removeEventListener('pointerdown', h)
  }, [open])

  const q = normAr(name)
  const qd = digits(name)
  const list = (id ? custs : custs.filter((c) => !q || normAr(c.name).includes(q) || (qd.length >= 3 && digits(c.phone).includes(qd))))
  const exact = custs.find((c) => normAr(c.name) === q)
  const picked = custs.find((c) => c.id === id)

  return (
    <div className="mb-3">
      <div className="grid grid-cols-2 gap-2">
        <div ref={box} className="relative">
          <label className="block font-bold text-stone-700 mb-1" htmlFor="cust-name">👤 {t('customerName')}</label>
          <div className="relative">
            <Input id="cust-name" role="combobox" aria-expanded={open} aria-controls="cust-options" autoComplete="off" value={name}
              className="!pe-10" placeholder={t('searchOrNew')}
              onFocus={() => setOpen(true)}
              onChange={(e) => { onChange({ name: e.target.value, phone: id ? '' : phone, id: '' }); setOpen(true) }} />
            <button type="button" aria-label={t('customers')} tabIndex={-1} onClick={() => setOpen(!open)}
              className="absolute inset-y-0 end-0 w-10 flex items-center justify-center text-stone-500 text-lg">▾</button>
          </div>
          {open && (
            <div id="cust-options" role="listbox" className="absolute z-30 mt-1 w-[calc(200%+0.5rem)] max-h-72 overflow-y-auto rounded-2xl border-2 border-stone-200 bg-white shadow-xl">
              {name.trim() && !exact && !id && !/^[\d\s+]+$/.test(name.trim()) && (
                <button type="button" role="option" aria-selected={false} onClick={() => setOpen(false)}
                  className="w-full text-start px-4 py-3 border-b bg-brand-50 font-extrabold text-brand-800">➕ {t('newCustomer')}: «{name.trim()}»</button>
              )}
              {list.length === 0 && !name.trim() && <div className="px-4 py-3 text-stone-500">{t('noCustomersYet')}</div>}
              {list.map((c) => (
                <button key={c.id} type="button" role="option" aria-selected={c.id === id}
                  onClick={() => { onChange({ name: c.name, phone: c.phone ?? '', id: c.id }); setOpen(false) }}
                  className={`w-full flex justify-between items-center gap-2 text-start px-4 py-3 border-b last:border-b-0 active:bg-stone-100 ${c.id === id ? 'bg-emerald-50' : ''}`}>
                  <span className="font-bold truncate">👤 {c.name}</span>
                  <span className="text-sm text-stone-500 num shrink-0" dir="ltr">{c.phone ?? ''}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label={`📞 ${t('customerPhone')}`}><Input type="tel" dir="ltr" inputMode="tel" placeholder="05xxxxxxxx" value={phone} onChange={(e) => onChange({ name, phone: e.target.value, id })} /></Field>
      </div>
      <p className="text-sm font-bold mt-1">
        {picked ? <span className="text-emerald-700">✓ {t('existingCustomer')}</span>
          : name.trim() ? <span className="text-brand-700">➕ {t('customerAuto')}</span>
          : <span className="text-stone-400">{t('pickOrType')}</span>}
      </p>
    </div>
  )
}

interface Line { id?: string; eq: string; worker: string; ptype: PricingType; qty: string; rate: string }
const rateOf = (e: Equipment | undefined, p: PricingType) => (p === 'hour' ? e?.rate_hour : p === 'day' ? e?.rate_day : e?.rate_trip)
const firstType = (e: Equipment | undefined): PricingType => (e?.rate_hour ? 'hour' : e?.rate_day ? 'day' : e?.rate_trip ? 'trip' : 'hour')
function qtyFor(p: PricingType, s: string, e: string, cur: string) {
  if (!s || !e) return cur
  const h = hoursBetween(s, e)
  if (p === 'hour') return String(Math.round(h * 10) / 10 || 1)
  if (p === 'day') return String(Math.max(1, Math.ceil(h / 24)))
  return cur
}

export function BookingForm({ value, defaultDay, onClose, onSaved }: { value: Booking | 'new' | null; defaultDay?: Date; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useI18n()
  const [eqs, setEqs] = useState<Equipment[]>([])
  const [custs, setCusts] = useState<Customer[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [accs, setAccs] = useState<Account[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [orig, setOrig] = useState<Booking[]>([])
  const [custName, setCustName] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custId, setCustId] = useState('')
  const [sent, setSent] = useState<{ b: Booking; paid: number } | null>(null)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [deposit, setDeposit] = useState('')
  const [depAcc, setDepAcc] = useState('')
  const [busy, setBusy] = useState(false)
  const editing = value && value !== 'new' ? value : null

  useEffect(() => {
    if (!value) return
    setDeposit(''); setSent(null); setOrig([])
    let s0 = '', e0 = ''
    if (editing) {
      setCustName(editing.customer?.name ?? ''); setCustPhone(editing.customer?.phone ?? ''); setCustId(editing.customer_id ?? '')
      s0 = localDT(new Date(editing.start_at)); e0 = localDT(new Date(editing.end_at))
      setLocation(editing.location ?? ''); setNotes(editing.notes ?? '')
      setLines([])
    } else {
      const d = new Date(defaultDay ?? new Date())
      const s = new Date(d); s.setHours(7, 0, 0, 0)
      const e2 = new Date(d); e2.setHours(17, 0, 0, 0)
      s0 = localDT(s); e0 = localDT(e2)
      setCustName(''); setCustPhone(''); setCustId(''); setLocation(''); setNotes(''); setLines([])
    }
    setStart(s0); setEnd(e0)
    Promise.all([loadEquipment(), loadCustomers(), loadStaff(), loadMainAccounts(), editing ? loadGroup(editing) : Promise.resolve([] as Booking[])]).then(([e, c, w, a, rows]) => {
      setEqs(e); setCusts(c); setWorkers(w.filter((x) => x.active)); setAccs(a); setDepAcc(a[0]?.id ?? '')
      if (editing) {
        const live = rows.filter((r) => r.status !== 'cancelled')
        const use = live.length ? live : rows
        setOrig(use)
        setStart(localDT(new Date(use[0].start_at))); setEnd(localDT(new Date(use[0].end_at)))
        setLines(use.map((r) => ({ id: r.id, eq: r.equipment_id, worker: r.worker_id ?? '', ptype: r.pricing_type, qty: String(r.qty), rate: String(r.rate) })))
      } else {
        const first = e.find((x) => x.status === 'available') ?? e[0]
        const p = firstType(first)
        setLines([{ eq: first?.id ?? '', worker: '', ptype: p, qty: qtyFor(p, s0, e0, '1'), rate: String(rateOf(first, p) ?? '') }])
      }
    })
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  function pickEq(i: number, id: string) {
    const e = eqs.find((x) => x.id === id)
    const p = rateOf(e, lines[i].ptype) != null ? lines[i].ptype : firstType(e)
    setLine(i, { eq: id, ptype: p, rate: String(rateOf(e, p) ?? lines[i].rate), qty: qtyFor(p, start, end, lines[i].qty) })
  }
  function pickPricing(i: number, p: PricingType) {
    const r = rateOf(eqs.find((x) => x.id === lines[i].eq), p)
    setLine(i, { ptype: p, ...(r != null ? { rate: String(r) } : {}), qty: qtyFor(p, start, end, lines[i].qty) })
  }
  function setTimes(s: string, e: string) {
    setStart(s); setEnd(e)
    setLines((ls) => ls.map((l) => ({ ...l, qty: qtyFor(l.ptype, s, e, l.qty) })))
  }
  function addLine() {
    const used = new Set(lines.map((l) => l.eq))
    const next = eqs.find((x) => !used.has(x.id) && x.status === 'available') ?? eqs.find((x) => !used.has(x.id))
    if (!next) return toast(t('noMoreEquipment'), true)
    const p = firstType(next)
    setLines((ls) => [...ls, { eq: next.id, worker: ls[ls.length - 1]?.worker ?? '', ptype: p, qty: qtyFor(p, start, end, '1'), rate: String(rateOf(next, p) ?? '') }])
  }

  async function save() {
    if (!lines.length || lines.some((l) => !l.eq) || !start || !end) return
    if (new Date(end) <= new Date(start)) return toast(t('endBeforeStart'), true)
    if (new Set(lines.map((l) => l.eq)).size !== lines.length) return toast(t('sameEquipmentTwice'), true)
    setBusy(true)
    try {
      let customer_id: string | null
      const picked = custs.find((c) => c.id === custId)
      if (picked) {
        customer_id = picked.id
        if (custPhone.trim() && !picked.phone) await supabase.from('customers').update({ phone: custPhone.trim() }).eq('id', picked.id)
      } else customer_id = await ensureCustomer(custName, custPhone, custs)
      const group_id = orig.find((r) => r.group_id)?.group_id ?? (lines.length > 1 ? crypto.randomUUID() : null)
      const shared = {
        customer_id, start_at: new Date(start).toISOString(), end_at: new Date(end).toISOString(),
        location: location || null, notes: notes || null, group_id,
      }
      const rowOf = (l: Line) => ({ ...shared, equipment_id: l.eq, worker_id: l.worker || null, pricing_type: l.ptype, qty: Number(l.qty) || 1, rate: Number(l.rate) || 0 })
      let ids: string[]
      if (!editing) {
        const saved = must(await supabase.from('bookings').insert(lines.map(rowOf)).select('id, equipment_id, total')) as { id: string; equipment_id: string; total: number }[]
        ids = saved.map((r) => r.id)
        const dep = Number(deposit)
        if (dep > 0 && depAcc) {
          const cats = await loadCategories()
          const cat = cats.find((c) => c.name_en === 'Equipment rent') ?? cats.find((c) => c.kind === 'income')
          const parts = splitAmount(dep, saved.map((r) => ({ booking_id: r.id, equipment_id: r.equipment_id, remaining: Number(r.total) })))
          must(await supabase.from('transactions').insert(parts.map((p) => ({
            kind: 'income', amount: p.amount, account_id: depAcc, category_id: cat?.id,
            equipment_id: p.equipment_id, booking_id: p.booking_id, customer_id, notes: t('deposit'),
          }))))
        }
      } else {
        const keep = lines.filter((l) => l.id)
        for (const l of keep) must(await supabase.from('bookings').update(rowOf(l)).eq('id', l.id!).select('id'))
        const added = lines.filter((l) => !l.id)
        const ins = added.length ? must(await supabase.from('bookings').insert(added.map(rowOf)).select('id')) as { id: string }[] : []
        ids = [...keep.map((l) => l.id!), ...ins.map((r) => r.id)]
        const removed = orig.filter((r) => !lines.some((l) => l.id === r.id))
        if (removed.length) {
          // payments on a removed machine move to the booking's first machine
          must(await supabase.from('transactions').update({ booking_id: ids[0] }).in('booking_id', removed.map((r) => r.id)).select('id'))
          must(await supabase.from('bookings').delete().in('id', removed.map((r) => r.id)).select('id'))
        }
      }
      toast(t('saved'))
      onSaved()
      const rows = must(await supabase.from('bookings').select(BOOKING_SELECT).in('id', ids)) as Booking[]
      const full = mergeGroup(rows)
      setSent({ b: full, paid: await loadGroupPaid(rows) })
    } catch (e) {
      toast(errText(e, t), true)
    } finally {
      setBusy(false)
    }
  }

  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0)
  const unitOf = (p: PricingType) => (p === 'hour' ? t('hours') : p === 'day' ? t('days') : t('trips'))
  const multi = lines.length > 1

  return (
    <>
    <Sheet open={!!value && !sent} onClose={onClose} title={editing ? t('edit') : t('newBooking')} footer={<Button big disabled={busy || !lines.length} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
      <CustomerPicker custs={custs} name={custName} phone={custPhone} id={custId}
        onChange={(v) => { setCustName(v.name); setCustPhone(v.phone); setCustId(v.id) }} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2">
        <Field label={t('start')}><Input type="datetime-local" value={start} onChange={(e) => setTimes(e.target.value, end)} /></Field>
        <Field label={t('end')}><Input type="datetime-local" value={end} onChange={(e) => setTimes(start, e.target.value)} /></Field>
      </div>

      <div className="font-bold text-stone-700 mb-1">🚜 {t('equipmentInBooking')}</div>
      <div className="space-y-3 mb-3">
        {lines.map((l, i) => {
          const lineTotal = (Number(l.qty) || 0) * (Number(l.rate) || 0)
          return (
            <div key={l.id ?? `n${i}`} className={`rounded-2xl border-2 p-3 ${multi ? 'border-brand-200 bg-white' : 'border-transparent bg-transparent !p-0'}`}>
              {multi && (
                <div className="flex justify-between items-center mb-2">
                  <span className="font-extrabold text-brand-800">🚜 {t('equipment')} {i + 1}</span>
                  <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded-full bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1 text-sm font-bold">✕ {t('remove')}</button>
                </div>
              )}
              <Field label={t('equipment')}>
                <Select value={l.eq} onChange={(e) => pickEq(i, e.target.value)}>
                  {eqs.map((e) => <option key={e.id} value={e.id} disabled={e.id !== l.eq && lines.some((x) => x.eq === e.id)}>🚜 {e.name}{e.status !== 'available' ? ` (${t(e.status)})` : ''}</option>)}
                </Select>
              </Field>
              <Field label={t('pricing')}>
                <Choice value={l.ptype} onChange={(p) => pickPricing(i, p)} options={[
                  { v: 'hour', label: `⏱️ ${t('hour')}` }, { v: 'day', label: `📆 ${t('day')}` }, { v: 'trip', label: `🚚 ${t('trip')}` },
                ]} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={`${t('qty')} (${unitOf(l.ptype)})`}><NumInput value={l.qty} onChange={(v) => setLine(i, { qty: v })} /></Field>
                <Field label={t('price')}><NumInput value={l.rate} onChange={(v) => setLine(i, { rate: v })} /></Field>
              </div>
              <Field label={t('worker')}>
                <Select value={l.worker} onChange={(e) => setLine(i, { worker: e.target.value })}>
                  <option value="">{t('noWorker')}</option>
                  {workers.map((w) => <option key={w.id} value={w.id}>👷 {w.name}</option>)}
                </Select>
              </Field>
              {multi && <div className="flex justify-between font-bold text-stone-600 -mt-1"><span>{t('subtotal')}</span><Money v={lineTotal} /></div>}
            </div>
          )
        })}
      </div>
      <button type="button" onClick={addLine} className="w-full mb-3 rounded-2xl border-2 border-dashed border-brand-500 py-3 font-extrabold text-brand-800 bg-brand-50/50">➕ {t('addEquipmentLine')}</button>

      <div className="bg-brand-50 rounded-xl p-3 mb-3 flex justify-between font-extrabold text-lg">
        <span>{t('total')}{multi ? ` (${lines.length} ${t('machines')})` : ''}</span><Money v={total} />
      </div>

      <Field label={`${t('location')} (${t('optional')})`}><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>

      {!editing && (
        <div className="grid grid-cols-2 gap-2">
          <Field label={`${t('deposit')} (${t('optional')})`}><NumInput value={deposit} onChange={setDeposit} placeholder="0" /></Field>
          <Field label={t('account')}>
            <Select value={depAcc} onChange={(e) => setDepAcc(e.target.value)}>
              {accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <Field label={`${t('notes')} (${t('optional')})`}><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

    </Sheet>
    <Sheet open={!!sent} onClose={() => { setSent(null); onClose() }} title={`✅ ${t('bookingSaved')}`}
      footer={<Button big onClick={() => { setSent(null); onClose() }}>✓ {t('finishBtn')}</Button>}>
      {sent && <>
        <div className="text-center mb-5">
          <div className="text-6xl mb-2">✅</div>
          <div className="text-xl font-extrabold">🚜 {sent.b.equipment?.name}</div>
          <div className="text-stone-600">{fmtDateTime(sent.b.start_at, lang)}</div>
          <div className="text-2xl font-extrabold text-brand-700 mt-1"><Money v={sent.b.total} /></div>
        </div>
        <BookingWhatsApp b={sent.b} paid={sent.paid} />
      </>}
    </Sheet>
    </>
  )
}

const IBAN_KEY = 'waIbans'
const readSel = (): string[] | null => { try { const v = localStorage.getItem(IBAN_KEY); return v ? JSON.parse(v) : null } catch { return null } }
const writeSel = (ids: string[]) => { try { localStorage.setItem(IBAN_KEY, JSON.stringify(ids)) } catch { /* ignore */ } }

/** Two big WhatsApp buttons: job details to the worker (Urdu) and a confirmation to the customer (Arabic, with chosen IBANs). */
export function BookingWhatsApp({ b, paid }: { b: Booking; paid: number }) {
  const { t } = useI18n()
  const { profile } = useAuth()
  const isOwner = profile?.role === 'owner'
  const [ibans, setIbans] = useState<Account[]>([])
  const [sel, setSel] = useState<string[]>([])
  const [adding, setAdding] = useState<{ bank: string; iban: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<MsgSettings>(DEFAULT_MSG)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => { loadMsgSettings().then(setMsg).catch(() => {}) }, [])

  async function load(selectId?: string) {
    const list = await loadIbanAccounts()
    setIbans(list)
    const saved = readSel()
    let next = (saved ?? (list[0] ? [list[0].id] : [])).filter((id) => list.some((a) => a.id === id))
    if (selectId && !next.includes(selectId)) next = [...next, selectId]
    setSel(next)
    if (selectId) writeSel(next)
  }
  useEffect(() => { if (isOwner) load() }, [isOwner]) // eslint-disable-line react-hooks/exhaustive-deps

  function toggle(id: string) {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]
    setSel(next); writeSel(next)
  }
  async function addIban() {
    if (!adding) return
    if (!adding.bank.trim()) return toast(t('bankName') + '?', true)
    if (!ibanOk(adding.iban)) return toast(t('ibanBad'), true)
    const dup = ibans.find((x) => x.iban === cleanIban(adding.iban))
    if (dup) { setAdding(null); if (!sel.includes(dup.id)) toggle(dup.id); return toast(t('ibanExists')) }
    setBusy(true)
    try {
      const est = (await loadEstablishments()).find((e) => e.is_main)
      const r = must(await supabase.from('accounts').insert({
        name: adding.bank.trim(), type: 'bank', bank_name: adding.bank.trim(), iban: cleanIban(adding.iban), establishment_id: est?.id,
      }).select('id').single()) as { id: string }
      setAdding(null)
      toast(t('saved'))
      await load(r.id)
    } catch (e) { toast(errText(e, t), true) } finally { setBusy(false) }
  }

  const chosen = ibans.filter((a) => sel.includes(a.id))
  async function sendInvoice() {
    setBusy(true)
    try {
      const f = await invoicePdf(b, paid, chosen)
      const r = await shareOrDownload(f, `${invoiceNo(b)} — ${ORG_NAME}`)
      if (r === 'downloaded') toast(t('invoiceDownloaded'))
    } catch (e) { toast(errText(e, t), true) } finally { setBusy(false) }
  }
  async function showPreview() {
    try { setPreview(invoiceHtml(b, paid, await loadBookingPayments(b), chosen)) } catch (e) { toast(errText(e, t), true) }
  }
  const cls = 'flex items-center justify-center gap-3 rounded-2xl py-4 px-3 text-lg font-extrabold text-white shadow-sm active:opacity-80'
  return (
    <div>
      <div className="font-bold text-stone-500 mb-2">💬 {t('sendWhats')}</div>
      <div className="grid gap-3">
        {(b.items ?? [b]).filter((r) => r.status !== 'cancelled').map((r) => (
          <a key={r.id} className={`${cls} bg-green-600`} href={waLink(r.worker?.phone, workerMessage(r, r.worker?.urdu_script))} target="_blank" rel="noreferrer">
            <span className="text-3xl">👷</span>
            <span>{t('sendWorker')}{r.worker?.name ? ` — ${r.worker.name}` : ''}{b.items && b.items.length > 1 ? <span className="block text-sm font-bold opacity-90">🚜 {r.equipment?.name}</span> : null}</span>
          </a>
        ))}

        {isOwner && (
          <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-3">
            <div className="font-extrabold text-emerald-900 mb-2">🏦 {t('ibansInMsg')}</div>
            {ibans.length === 0 && !adding && <div className="text-sm text-stone-600 mb-2">{t('noIbans')}</div>}
            <div className="space-y-2">
              {ibans.map((a) => {
                const on = sel.includes(a.id)
                return (
                  <button key={a.id} type="button" onClick={() => toggle(a.id)} aria-pressed={on}
                    className={`w-full flex items-center gap-3 rounded-xl border-2 p-3 text-start ${on ? 'border-emerald-600 bg-white' : 'border-stone-200 bg-white/60 opacity-70'}`}>
                    <span className={`w-7 h-7 shrink-0 rounded-lg border-2 flex items-center justify-center text-lg font-extrabold ${on ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-stone-300'}`}>{on ? '✓' : ''}</span>
                    <span className="min-w-0">
                      <span className="block font-extrabold truncate">{a.bank_name || a.name}{a.bank_name && a.name !== a.bank_name ? ` — ${a.name}` : ''}</span>
                      <span className="block text-sm text-stone-600 num truncate" dir="ltr">{a.iban}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {adding ? (
              <div className="mt-3 rounded-xl bg-white border p-3">
                <Field label={t('bankName')}><Input value={adding.bank} placeholder="مصرف الراجحي" onChange={(e) => setAdding({ ...adding, bank: e.target.value })} /></Field>
                <Field label={t('iban')}><Input dir="ltr" value={adding.iban} placeholder="SA00 0000 0000 0000 0000 0000" onChange={(e) => setAdding({ ...adding, iban: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" disabled={busy} onClick={addIban}>{busy ? '…' : `✓ ${t('save')}`}</Button>
                  <Button type="button" variant="light" onClick={() => setAdding(null)}>{t('cancel')}</Button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setAdding({ bank: '', iban: '' })} className="mt-2 w-full rounded-xl border-2 border-dashed border-emerald-400 py-2.5 font-bold text-emerald-800">➕ {t('addIban')}</button>
            )}
          </div>
        )}

        <a className={`${cls} bg-emerald-700`} href={waLink(b.customer?.phone, customerMessage(b, paid, chosen, msg))} target="_blank" rel="noreferrer">
          <span className="text-3xl">👤</span><span>{t('sendCustomer')}{b.customer?.name ? ` — ${b.customer.name}` : ''}</span>
        </a>

        {isOwner && Number(b.total) > 0 && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" disabled={busy} onClick={sendInvoice} className={`${cls} bg-sky-700 disabled:opacity-60`}>
              <span className="text-3xl">📄</span><span>{busy ? '…' : t('invoicePdf')}</span>
            </button>
            <button type="button" onClick={showPreview} className="rounded-2xl px-4 border-2 border-sky-700 text-sky-800 font-extrabold">👁️ {t('preview')}</button>
          </div>
        )}
        {isOwner && Number(b.total) > 0 && <div className="text-sm text-stone-500 -mt-1">{t('invoiceHint')}</div>}
      </div>
      <Sheet open={!!preview} onClose={() => setPreview(null)} title={`📄 ${invoiceNo(b)}`}>
        <div className="overflow-hidden rounded-xl border bg-white" style={{ height: 1123 * 0.44 }}>
          <div style={{ transform: 'scale(0.44)', transformOrigin: 'top right', width: 794 }} dangerouslySetInnerHTML={{ __html: preview ?? '' }} />
        </div>
        <Button big className="w-full mt-3" disabled={busy} onClick={sendInvoice}>📤 {t('invoicePdf')}</Button>
      </Sheet>
    </div>
  )
}

export function BookingDetail({ b, onClose, onChanged, onEdit }: { b: Booking | null; onClose: () => void; onChanged: () => void; onEdit?: (b: Booking) => void }) {
  const { t, lang } = useI18n()
  const [rows, setRows] = useState<Booking[]>([])
  const [paidBy, setPaidBy] = useState<Map<string, number>>(new Map())
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [rentCat, setRentCat] = useState<string | null>(null)
  const [pays, setPays] = useState<Tx[]>([])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!b) { setRows([]); return }
    let live = true
    loadGroup(b).then(async (r) => {
      if (!live) return
      setRows(r)
      const ids = r.map((x) => x.id)
      const [m, p] = await Promise.all([
        loadGroupPaidMap(r.filter((x) => x.status !== 'cancelled').length ? r.filter((x) => x.status !== 'cancelled') : r).catch(() => new Map<string, number>()),
        supabase.from('transactions').select(TX_SELECT).in('booking_id', ids).order('tx_date', { ascending: false }),
      ])
      if (!live) return
      setPaidBy(m); setPays((p.data ?? []) as Tx[])
    }).catch(() => setRows([b]))
    loadCategories().then((c) => setRentCat(c.find((x) => x.name_en === 'Equipment rent')?.id ?? null))
    return () => { live = false }
  }, [b, tx, tick])

  if (!b) return null
  const g = rows.length ? mergeGroup(rows) : b
  const items = rows.length ? rows : [b]
  const live = items.filter((r) => r.status !== 'cancelled')
  const used = live.length ? live : items
  const paid = used.reduce((s, r) => s + (paidBy.get(r.id) ?? 0), 0)
  const remaining = Math.max(0, Number(g.total) - paid)
  const multi = items.length > 1
  const split = used.map((r) => ({ booking_id: r.id, equipment_id: r.equipment_id, remaining: Math.max(0, Number(r.total) - (paidBy.get(r.id) ?? 0)) }))

  async function setStatus(s: BookingStatus) {
    if (s === 'cancelled' && !confirm(t('cancelBooking') + '؟')) return
    const ids = (s === 'cancelled' ? items : live).map((r) => r.id)
    const { error } = await supabase.from('bookings').update({ status: s }).in('id', ids)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }
  async function remove() {
    if (!confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('bookings').delete().in('id', items.map((r) => r.id))
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }

  return (
    <>
      <Sheet open={!!b && !tx} onClose={onClose} title={multi ? `🚜 ${t('bookingOf')} ${items.length} ${t('machines')}` : `🚜 ${g.equipment?.name ?? ''}`}>
        <div className="space-y-2 text-lg mb-4">
          <div className="flex justify-between"><span className="text-stone-500">{t('status')}</span><Badge tone={statusTone[g.status]}>{t(g.status)}</Badge></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('customer')}</span>
            <span className="font-bold">{g.customer?.name ?? '—'} {g.customer?.phone && <a className="text-sky-700 ms-1" href={`tel:${g.customer.phone}`}>📞</a>}</span></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('start')}</span><span className="font-bold">{fmtDateTime(g.start_at, lang)}</span></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('end')}</span><span className="font-bold">{fmtDateTime(g.end_at, lang)}</span></div>
          {g.location && <div className="flex justify-between"><span className="text-stone-500">{t('location')}</span><span className="font-bold">{g.location}</span></div>}
          {g.notes && <div className="text-stone-600 bg-white rounded-xl p-2">{g.notes}</div>}
        </div>
        <div className="space-y-2 mb-4">
          {items.map((r) => (
            <div key={r.id} className={`rounded-2xl border bg-white p-3 ${r.status === 'cancelled' && g.status !== 'cancelled' ? 'opacity-50' : ''}`}>
              <div className="flex justify-between gap-2">
                <span className="font-extrabold">🚜 {r.equipment?.name}</span>
                <span className="font-extrabold"><Money v={r.total} /></span>
              </div>
              <div className="text-stone-600 text-sm">
                <span className="num">{r.qty}</span> × <Money v={r.rate} /> ({t(r.pricing_type)}) · 👷 {r.worker?.name ?? t('noWorker')}
              </div>
              {(r.meter_start != null || r.meter_end != null) && <div className="text-sm text-stone-500">{t('meter')}: <span className="num">{r.meter_start ?? '—'} → {r.meter_end ?? '—'}</span></div>}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          <div className="bg-white rounded-xl p-2 border"><div className="text-xs text-stone-500">{t('total')}</div><div className="font-extrabold"><Money v={g.total} /></div></div>
          <div className="bg-emerald-50 rounded-xl p-2 border border-emerald-200"><div className="text-xs text-stone-500">{t('paid')}</div><div className="font-extrabold text-emerald-700"><Money v={paid} /></div></div>
          <div className="bg-rose-50 rounded-xl p-2 border border-rose-200"><div className="text-xs text-stone-500">{t('remaining')}</div><div className="font-extrabold text-rose-700"><Money v={remaining} /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {g.status !== 'cancelled' && (
            <Button variant="green" className="col-span-2" big onClick={() => setTx({ kind: 'income', booking_id: used[0].id, customer_id: g.customer_id, equipment_id: used[0].equipment_id, amount: remaining || undefined, category_id: rentCat, split: multi ? split : undefined })}>
              💵 {t('receivePayment')}
            </Button>
          )}
          {g.status === 'booked' && <Button variant="light" onClick={() => setStatus('in_progress')}>{t('startWork')}</Button>}
          {g.status === 'in_progress' && <Button variant="light" onClick={() => setStatus('done')}>{t('finishWork')}</Button>}
          {onEdit && g.status !== 'cancelled' && <Button variant="light" onClick={() => onEdit(g)}>✏️ {t('edit')}</Button>}
          {g.status !== 'cancelled' && g.status !== 'done' && <Button variant="light" onClick={() => setStatus('cancelled')}>🚫 {t('cancelBooking')}</Button>}
          {g.status === 'cancelled' && <Button variant="red" onClick={remove}>🗑️ {t('delete')}</Button>}
        </div>
        {pays.length > 0 && (
          <div className="mt-5">
            <div className="font-bold text-stone-500 mb-2">🧾 {t('bookingPayments')}</div>
            <TxList items={pays} onChanged={() => { setTick((x) => x + 1); onChanged() }} />
          </div>
        )}
        {g.status !== 'cancelled' && <div className="mt-5"><BookingWhatsApp b={g} paid={paid} /></div>}
      </Sheet>
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={onChanged} />
    </>
  )
}
