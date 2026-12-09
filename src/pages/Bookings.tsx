import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { BOOKING_SELECT, ensureCustomer, errText, loadBookingPaid, loadEstablishments, loadIbanAccounts, loadMsgSettings, loadCategories, loadCustomers, loadEquipment, loadStaff, loadMainAccounts, must, useLoad } from '../lib/data'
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
          <div className="font-extrabold text-lg">🚜 {b.equipment?.name}</div>
          <div className="text-stone-600">👤 {b.customer?.name ?? '—'}{b.worker?.name ? ` · 👷 ${b.worker.name}` : ''}</div>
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
  const dayList = (data ?? []).filter((b) => new Date(b.start_at) < addDays(day, 1) && new Date(b.end_at) > day)
  const countFor = (d: Date) => (data ?? []).filter((b) => b.status !== 'cancelled' && new Date(b.start_at) < addDays(d, 1) && new Date(b.end_at) > d).length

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

export function BookingForm({ value, defaultDay, onClose, onSaved }: { value: Booking | 'new' | null; defaultDay?: Date; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useI18n()
  const [eqs, setEqs] = useState<Equipment[]>([])
  const [custs, setCusts] = useState<Customer[]>([])
  const [workers, setWorkers] = useState<Profile[]>([])
  const [accs, setAccs] = useState<Account[]>([])
  const [eq, setEq] = useState('')
  const [custName, setCustName] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custId, setCustId] = useState('')
  const [sent, setSent] = useState<{ b: Booking; paid: number } | null>(null)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [ptype, setPtype] = useState<PricingType>('hour')
  const [qty, setQty] = useState('1')
  const [rate, setRate] = useState('')
  const [worker, setWorker] = useState('')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [deposit, setDeposit] = useState('')
  const [depAcc, setDepAcc] = useState('')
  const [busy, setBusy] = useState(false)
  const editing = value && value !== 'new' ? value : null

  useEffect(() => {
    if (!value) return
    Promise.all([loadEquipment(), loadCustomers(), loadStaff(), loadMainAccounts()]).then(([e, c, w, a]) => {
      setEqs(e); setCusts(c); setWorkers(w.filter((x) => x.active)); setAccs(a); setDepAcc(a[0]?.id ?? '')
      if (!editing) {
        const first = e.find((x) => x.status === 'available') ?? e[0]
        setEq((cur) => cur || first?.id || '')
        setPtype(first?.rate_hour ? 'hour' : first?.rate_day ? 'day' : first?.rate_trip ? 'trip' : 'hour')
        setRate((cur) => cur || String(first?.rate_hour ?? first?.rate_day ?? first?.rate_trip ?? ''))
      }
    })
    setDeposit(''); setSent(null)
    if (editing) {
      setEq(editing.equipment_id); setCustName(editing.customer?.name ?? ''); setCustPhone(editing.customer?.phone ?? ''); setCustId(editing.customer_id ?? ''); setWorker(editing.worker_id ?? '')
      setStart(localDT(new Date(editing.start_at))); setEnd(localDT(new Date(editing.end_at)))
      setPtype(editing.pricing_type); setQty(String(editing.qty)); setRate(String(editing.rate))
      setLocation(editing.location ?? ''); setNotes(editing.notes ?? '')
    } else {
      const d = new Date(defaultDay ?? new Date())
      const s = new Date(d); s.setHours(7, 0, 0, 0)
      const e2 = new Date(d); e2.setHours(17, 0, 0, 0)
      setStart(localDT(s)); setEnd(localDT(e2)); setCustName(''); setCustPhone(''); setCustId(''); setWorker(''); setLocation(''); setNotes(''); setQty('10'); setEq(''); setRate('')
    }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  const curEq = eqs.find((e) => e.id === eq)
  function pickPricing(p: PricingType, e = curEq) {
    setPtype(p)
    const r = p === 'hour' ? e?.rate_hour : p === 'day' ? e?.rate_day : e?.rate_trip
    if (r != null) setRate(String(r))
    autoQty(p, start, end)
  }
  function autoQty(p: PricingType, s: string, e: string) {
    if (!s || !e) return
    const h = hoursBetween(s, e)
    if (p === 'hour') setQty(String(Math.round(h * 10) / 10 || 1))
    else if (p === 'day') setQty(String(Math.max(1, Math.ceil(h / 24))))
  }

  async function save() {
    if (!eq || !start || !end) return
    if (new Date(end) <= new Date(start)) return toast(t('endBeforeStart'), true)
    setBusy(true)
    try {
      let customer_id: string | null
      const picked = custs.find((c) => c.id === custId)
      if (picked) {
        customer_id = picked.id
        if (custPhone.trim() && !picked.phone) await supabase.from('customers').update({ phone: custPhone.trim() }).eq('id', picked.id)
      } else customer_id = await ensureCustomer(custName, custPhone, custs)
      const row = {
        equipment_id: eq, customer_id, worker_id: worker || null,
        start_at: new Date(start).toISOString(), end_at: new Date(end).toISOString(),
        pricing_type: ptype, qty: Number(qty) || 1, rate: Number(rate) || 0,
        location: location || null, notes: notes || null,
      }
      const saved = must(editing
        ? await supabase.from('bookings').update(row).eq('id', editing.id).select('id').single()
        : await supabase.from('bookings').insert(row).select('id').single()) as { id: string }
      const dep = Number(deposit)
      if (!editing && dep > 0 && depAcc) {
        const cats = await loadCategories()
        const cat = cats.find((c) => c.name_en === 'Equipment rent') ?? cats.find((c) => c.kind === 'income')
        must(await supabase.from('transactions').insert({
          kind: 'income', amount: dep, account_id: depAcc, category_id: cat?.id,
          equipment_id: eq, booking_id: saved.id, customer_id, notes: t('deposit'),
        }))
      }
      toast(t('saved'))
      onSaved()
      const full = must(await supabase.from('bookings').select(BOOKING_SELECT).eq('id', saved.id).single()) as Booking
      setSent({ b: full, paid: editing ? await loadBookingPaid(full) : dep > 0 && depAcc ? dep : 0 })
    } catch (e) {
      toast(errText(e, t), true)
    } finally {
      setBusy(false)
    }
  }

  const total = (Number(qty) || 0) * (Number(rate) || 0)
  const qtyUnit = ptype === 'hour' ? t('hours') : ptype === 'day' ? t('days') : t('trips')

  return (
    <>
    <Sheet open={!!value && !sent} onClose={onClose} title={editing ? t('edit') : t('newBooking')} footer={<Button big disabled={busy} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
      <Field label={t('equipment')}>
        <Select value={eq} onChange={(e) => {
          setEq(e.target.value)
          const ne = eqs.find((x) => x.id === e.target.value)
          pickPricing(ptype, ne)
        }}>
          {eqs.map((e) => <option key={e.id} value={e.id}>🚜 {e.name}{e.status !== 'available' ? ` (${t(e.status)})` : ''}</option>)}
        </Select>
      </Field>

      <CustomerPicker custs={custs} name={custName} phone={custPhone} id={custId}
        onChange={(v) => { setCustName(v.name); setCustPhone(v.phone); setCustId(v.id) }} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2">
        <Field label={t('start')}><Input type="datetime-local" value={start} onChange={(e) => { setStart(e.target.value); autoQty(ptype, e.target.value, end) }} /></Field>
        <Field label={t('end')}><Input type="datetime-local" value={end} onChange={(e) => { setEnd(e.target.value); autoQty(ptype, start, e.target.value) }} /></Field>
      </div>

      <Field label={t('pricing')}>
        <Choice value={ptype} onChange={(p) => pickPricing(p)} options={[
          { v: 'hour', label: `⏱️ ${t('hour')}` }, { v: 'day', label: `📆 ${t('day')}` }, { v: 'trip', label: `🚚 ${t('trip')}` },
        ]} />
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label={`${t('qty')} (${qtyUnit})`}><NumInput value={qty} onChange={setQty} /></Field>
        <Field label={t('price')}><NumInput value={rate} onChange={setRate} /></Field>
      </div>
      <div className="bg-brand-50 rounded-xl p-3 mb-3 flex justify-between font-extrabold text-lg">
        <span>{t('total')}</span><Money v={total} />
      </div>

      <Field label={t('worker')}>
        <Select value={worker} onChange={(e) => setWorker(e.target.value)}>
          <option value="">{t('noWorker')}</option>
          {workers.map((w) => <option key={w.id} value={w.id}>👷 {w.name}</option>)}
        </Select>
      </Field>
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
    try { setPreview(invoiceHtml(b, paid, await loadBookingPayments(b.id), chosen)) } catch (e) { toast(errText(e, t), true) }
  }
  const cls = 'flex items-center justify-center gap-3 rounded-2xl py-4 px-3 text-lg font-extrabold text-white shadow-sm active:opacity-80'
  return (
    <div>
      <div className="font-bold text-stone-500 mb-2">💬 {t('sendWhats')}</div>
      <div className="grid gap-3">
        <a className={`${cls} bg-green-600`} href={waLink(b.worker?.phone, workerMessage(b, b.worker?.urdu_script))} target="_blank" rel="noreferrer">
          <span className="text-3xl">👷</span><span>{t('sendWorker')}{b.worker?.name ? ` — ${b.worker.name}` : ''}</span>
        </a>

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
  const [paid, setPaid] = useState(0)
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [rentCat, setRentCat] = useState<string | null>(null)
  const [pays, setPays] = useState<Tx[]>([])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!b) return
    loadBookingPaid(b).then(setPaid).catch(() => setPaid(0))
    supabase.from('transactions').select(TX_SELECT).eq('booking_id', b.id).order('tx_date', { ascending: false }).then(({ data }) => setPays((data ?? []) as Tx[]))
    loadCategories().then((c) => setRentCat(c.find((x) => x.name_en === 'Equipment rent')?.id ?? null))
  }, [b, tx, tick])

  if (!b) return null
  const remaining = Math.max(0, Number(b.total) - paid)

  async function setStatus(s: BookingStatus) {
    if (!b) return
    if (s === 'cancelled' && !confirm(t('cancelBooking') + '؟')) return
    const { error } = await supabase.from('bookings').update({ status: s }).eq('id', b.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }
  async function remove() {
    if (!b || !confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('bookings').delete().eq('id', b.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }

  return (
    <>
      <Sheet open={!!b && !tx} onClose={onClose} title={`🚜 ${b.equipment?.name ?? ''}`}>
        <div className="space-y-2 text-lg mb-4">
          <div className="flex justify-between"><span className="text-stone-500">{t('status')}</span><Badge tone={statusTone[b.status]}>{t(b.status)}</Badge></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('customer')}</span>
            <span className="font-bold">{b.customer?.name ?? '—'} {b.customer?.phone && <a className="text-sky-700 ms-1" href={`tel:${b.customer.phone}`}>📞</a>}</span></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('worker')}</span><span className="font-bold">{b.worker?.name ?? '—'}</span></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('start')}</span><span className="font-bold">{fmtDateTime(b.start_at, lang)}</span></div>
          <div className="flex justify-between"><span className="text-stone-500">{t('end')}</span><span className="font-bold">{fmtDateTime(b.end_at, lang)}</span></div>
          {b.location && <div className="flex justify-between"><span className="text-stone-500">{t('location')}</span><span className="font-bold">{b.location}</span></div>}
          <div className="flex justify-between"><span className="text-stone-500">{t('pricing')}</span><span className="font-bold"><span className="num">{b.qty}</span> × <Money v={b.rate} /> ({t(b.pricing_type)})</span></div>
          {(b.meter_start != null || b.meter_end != null) && (
            <div className="flex justify-between"><span className="text-stone-500">{t('meter')}</span><span className="font-bold num">{b.meter_start ?? '—'} → {b.meter_end ?? '—'}</span></div>
          )}
          {b.notes && <div className="text-stone-600 bg-white rounded-xl p-2">{b.notes}</div>}
        </div>
        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          <div className="bg-white rounded-xl p-2 border"><div className="text-xs text-stone-500">{t('total')}</div><div className="font-extrabold"><Money v={b.total} /></div></div>
          <div className="bg-emerald-50 rounded-xl p-2 border border-emerald-200"><div className="text-xs text-stone-500">{t('paid')}</div><div className="font-extrabold text-emerald-700"><Money v={paid} /></div></div>
          <div className="bg-rose-50 rounded-xl p-2 border border-rose-200"><div className="text-xs text-stone-500">{t('remaining')}</div><div className="font-extrabold text-rose-700"><Money v={remaining} /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {b.status !== 'cancelled' && (
            <Button variant="green" className="col-span-2" big onClick={() => setTx({ kind: 'income', booking_id: b.id, customer_id: b.customer_id, equipment_id: b.equipment_id, amount: remaining || undefined, category_id: rentCat })}>
              💵 {t('receivePayment')}
            </Button>
          )}
          {b.status === 'booked' && <Button variant="light" onClick={() => setStatus('in_progress')}>{t('startWork')}</Button>}
          {b.status === 'in_progress' && <Button variant="light" onClick={() => setStatus('done')}>{t('finishWork')}</Button>}
          {onEdit && b.status !== 'cancelled' && <Button variant="light" onClick={() => onEdit(b)}>✏️ {t('edit')}</Button>}
          {b.status !== 'cancelled' && b.status !== 'done' && <Button variant="light" onClick={() => setStatus('cancelled')}>🚫 {t('cancelBooking')}</Button>}
          {b.status === 'cancelled' && <Button variant="red" onClick={remove}>🗑️ {t('delete')}</Button>}
        </div>
        {pays.length > 0 && (
          <div className="mt-5">
            <div className="font-bold text-stone-500 mb-2">🧾 {t('bookingPayments')}</div>
            <TxList items={pays} onChanged={() => { setTick((x) => x + 1); onChanged() }} />
          </div>
        )}
        {b.status !== 'cancelled' && <div className="mt-5"><BookingWhatsApp b={b} paid={paid} /></div>}
      </Sheet>
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={onChanged} />
    </>
  )
}
