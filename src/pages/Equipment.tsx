import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { errText, loadEquipment, must, useLoad } from '../lib/data'
import { monthRange } from '../lib/format'
import type { Booking, Equipment, Tx } from '../lib/types'
import { Badge, Button, Card, Choice, Empty, Field, Input, Loading, Money, NumInput, PageTitle, PeriodPicker, Stat, TextArea, toast } from '../components/ui'
import { Sheet } from '../components/ui'
import { TxList, TX_SELECT } from '../components/TxList'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { BOOKING_SELECT, BookingCard, BookingDetail } from './Bookings'

const statusTone = { available: 'green', maintenance: 'amber', out_of_service: 'red' } as const

export default function EquipmentPage() {
  const { t } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const [form, setForm] = useState<Equipment | 'new' | null>(null)
  const { data, loading, reload } = useLoad(async () => {
    const [eq, active] = await Promise.all([
      loadEquipment(showAll),
      supabase.from('bookings').select('equipment_id').eq('status', 'in_progress'),
    ])
    const busy = new Set((active.data ?? []).map((b) => b.equipment_id as string))
    return eq.map((e) => ({ ...e, busy: busy.has(e.id) }))
  }, [showAll])

  return (
    <div>
      <PageTitle action={<Button onClick={() => setForm('new')}>➕ {t('newEquipment')}</Button>}>{t('equipment')}</PageTitle>
      {loading ? <Loading /> : !data?.length ? <Empty /> : (
        <div className="grid sm:grid-cols-2 gap-3">
          {data.map((e) => (
            <Link key={e.id} to={`/equipment/${e.id}`}>
              <Card className={`h-full ${!e.active ? 'opacity-50' : ''}`}>
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="text-xl font-extrabold">🚜 {e.name}</div>
                    <div className="text-stone-500">{[e.kind, e.plate_no].filter(Boolean).join(' · ')}</div>
                  </div>
                  {e.busy ? <Badge tone="amber">{t('busyNow')}</Badge> : <Badge tone={statusTone[e.status]}>{t(e.status)}</Badge>}
                </div>
                <div className="flex flex-wrap gap-x-4 text-sm text-stone-600 mt-2">
                  {e.rate_hour != null && <span>⏱️ <Money v={e.rate_hour} /></span>}
                  {e.rate_day != null && <span>📆 <Money v={e.rate_day} /></span>}
                  {e.rate_trip != null && <span>🚚 <Money v={e.rate_trip} /></span>}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 mt-4 text-stone-500"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{t('showDisabled')}</label>
      <EquipmentForm value={form} onClose={() => setForm(null)} onSaved={reload} />
    </div>
  )
}

function EquipmentForm({ value, onClose, onSaved }: { value: Equipment | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const editing = value && value !== 'new' ? value : null
  const [f, setF] = useState({ name: '', kind: '', plate_no: '', rate_hour: '', rate_day: '', rate_trip: '', meter_hours: '', notes: '', status: 'available' as Equipment['status'], active: true })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!value) return
    const e = editing
    setF({
      name: e?.name ?? '', kind: e?.kind ?? '', plate_no: e?.plate_no ?? '',
      rate_hour: e?.rate_hour?.toString() ?? '', rate_day: e?.rate_day?.toString() ?? '', rate_trip: e?.rate_trip?.toString() ?? '',
      meter_hours: e?.meter_hours?.toString() ?? '', notes: e?.notes ?? '', status: e?.status ?? 'available', active: e?.active ?? true,
    })
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = (v: string) => (v === '' ? null : Number(v))

  async function save() {
    if (!f.name.trim()) return toast(t('equipmentName') + '?', true)
    setBusy(true)
    const row = { name: f.name.trim(), kind: f.kind || null, plate_no: f.plate_no || null, rate_hour: n(f.rate_hour), rate_day: n(f.rate_day), rate_trip: n(f.rate_trip), meter_hours: n(f.meter_hours) ?? 0, notes: f.notes || null, status: f.status, active: f.active }
    const { error } = editing ? await supabase.from('equipment').update(row).eq('id', editing.id) : await supabase.from('equipment').insert(row)
    setBusy(false)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onSaved(); onClose()
  }

  return (
    <Sheet open={!!value} onClose={onClose} title={editing ? t('edit') : t('newEquipment')}>
      <Field label={t('equipmentName')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="شيول 950 / حفار CAT" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('kind')}><Input value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} /></Field>
        <Field label={t('plate')}><Input value={f.plate_no} onChange={(e) => setF({ ...f, plate_no: e.target.value })} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('rateHour')}><NumInput value={f.rate_hour} onChange={(v) => setF({ ...f, rate_hour: v })} /></Field>
        <Field label={t('rateDay')}><NumInput value={f.rate_day} onChange={(v) => setF({ ...f, rate_day: v })} /></Field>
        <Field label={t('rateTrip')}><NumInput value={f.rate_trip} onChange={(v) => setF({ ...f, rate_trip: v })} /></Field>
      </div>
      <Field label={t('meter')}><NumInput value={f.meter_hours} onChange={(v) => setF({ ...f, meter_hours: v })} /></Field>
      <Field label={t('status')}>
        <Choice value={f.status} onChange={(s) => setF({ ...f, status: s })} options={[
          { v: 'available', label: `✅ ${t('available')}` }, { v: 'maintenance', label: `🔧 ${t('maintenance')}` }, { v: 'out_of_service', label: `⛔ ${t('out_of_service')}` },
        ]} />
      </Field>
      <Field label={`${t('notes')} (${t('optional')})`}><TextArea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      {editing && (
        <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />{t('active')}</label>
      )}
      <Button big className="w-full" disabled={busy} onClick={save}>✓ {t('save')}</Button>
    </Sheet>
  )
}

export function EquipmentDetail() {
  const { id } = useParams()
  const { t } = useI18n()
  const nav = useNavigate()
  const [range, setRange] = useState(monthRange())
  const [tab, setTab] = useState<'money' | 'bookings'>('money')
  const [form, setForm] = useState<Equipment | null>(null)
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [detail, setDetail] = useState<Booking | null>(null)

  const { data, loading, reload } = useLoad(async () => {
    const [e, txs, bks] = await Promise.all([
      supabase.from('equipment').select('*').eq('id', id!).single(),
      supabase.from('transactions').select(TX_SELECT).eq('equipment_id', id!).gte('tx_date', range.from).lte('tx_date', range.to).order('tx_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('bookings').select(BOOKING_SELECT).eq('equipment_id', id!).gte('start_at', range.from).lte('start_at', range.to + 'T23:59:59').order('start_at', { ascending: false }),
    ])
    return { eq: must(e) as Equipment, txs: must(txs) as Tx[], bookings: must(bks) as Booking[] }
  }, [id, range.from, range.to])

  if (loading || !data) return <Loading />
  const inc = data.txs.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const exp = data.txs.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
  const hours = data.bookings.reduce((s, b) => s + (b.meter_end != null && b.meter_start != null ? Number(b.meter_end) - Number(b.meter_start) : 0), 0)

  async function remove() {
    if (!confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('equipment').delete().eq('id', id!)
    if (error) return toast(errText(error, t), true)
    nav('/equipment')
  }

  return (
    <div>
      <button onClick={() => nav('/equipment')} className="text-brand-700 font-bold mb-2">← {t('equipment')}</button>
      <PageTitle action={<Button variant="light" onClick={() => setForm(data.eq)}>✏️ {t('edit')}</Button>}>🚜 {data.eq.name}</PageTitle>
      <div className="flex flex-wrap gap-2 mb-4 text-stone-600">
        <Badge tone={statusTone[data.eq.status]}>{t(data.eq.status)}</Badge>
        {data.eq.plate_no && <span>🔢 {data.eq.plate_no}</span>}
        <span>⏲️ {t('meter')}: <span className="num">{data.eq.meter_hours}</span></span>
      </div>

      <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label={t('income')} tone="green" value={<Money v={inc} />} />
        <Stat label={t('expense')} tone="red" value={<Money v={exp} />} />
        <Stat label={t('profit')} tone={inc - exp >= 0 ? 'brand' : 'red'} value={<Money v={inc - exp} />} />
        <Stat label={t('workHours')} value={<span className="num">{Math.round(hours * 10) / 10}</span>} />
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        <Button variant="green" onClick={() => setTx({ kind: 'income', equipment_id: id })}>➕ {t('income')}</Button>
        <Button variant="red" onClick={() => setTx({ kind: 'expense', equipment_id: id })}>➖ {t('expense')}</Button>
      </div>

      <div className="mb-3">
        <Choice value={tab} onChange={setTab} cols={2} options={[{ v: 'money', label: `💰 ${t('movements')}` }, { v: 'bookings', label: `📅 ${t('bookings')}` }]} />
      </div>
      {tab === 'money' ? <TxList items={data.txs} onChanged={reload} showEquipment={false} /> : (
        data.bookings.length ? <div className="space-y-3">{data.bookings.map((b) => <BookingCard key={b.id} b={b} onClick={() => setDetail(b)} />)}</div> : <Empty text={t('noBookings')} />
      )}

      <button onClick={remove} className="mt-8 text-sm text-stone-400 underline">{t('delete')}</button>
      <EquipmentForm value={form} onClose={() => setForm(null)} onSaved={reload} />
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reload} />
      <BookingDetail b={detail} onClose={() => setDetail(null)} onChanged={reload} />
    </div>
  )
}
