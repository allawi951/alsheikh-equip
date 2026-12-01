import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { errText, must, useLoad } from '../lib/data'
import type { Booking, Customer, Tx } from '../lib/types'
import { Button, Card, Choice, Empty, Field, Input, Loading, Money, PageTitle, Sheet, TextArea, toast } from '../components/ui'
import { TxList, TX_SELECT } from '../components/TxList'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { BOOKING_SELECT, BookingCard } from './Bookings'

interface Row extends Customer { billed: number; paid: number }

export default function Customers() {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Customer | 'new' | null>(null)
  const [open, setOpen] = useState<Row | null>(null)
  const { data, loading, reload } = useLoad(async () => must(await supabase.from('customer_balances').select('*').order('name')) as Row[])
  const list = (data ?? []).filter((c) => !q || c.name.includes(q) || (c.phone ?? '').includes(q))

  return (
    <div>
      <PageTitle action={<Button onClick={() => setForm('new')}>➕ {t('newCustomer')}</Button>}>{t('customers')}</PageTitle>
      <Input placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" />
      {loading ? <Loading /> : !list.length ? <Empty /> : (
        <div className="space-y-2">
          {list.map((c) => {
            const due = Number(c.billed) - Number(c.paid)
            return (
              <Card key={c.id} onClick={() => setOpen(c)} className="!p-3 flex justify-between items-center">
                <div>
                  <div className="font-extrabold text-lg">👤 {c.name}</div>
                  {c.phone && <div className="text-stone-500 num">{c.phone}</div>}
                </div>
                {due > 0 ? <div className="text-end"><div className="text-xs text-stone-500">{t('owed')}</div><div className="font-extrabold text-rose-700"><Money v={due} /></div></div>
                  : <span className="text-emerald-600 text-2xl">✓</span>}
              </Card>
            )
          })}
        </div>
      )}
      <CustomerForm value={form} onClose={() => setForm(null)} onSaved={reload} />
      <CustomerSheet c={open} onClose={() => setOpen(null)} onEdit={(c) => { setOpen(null); setForm(c) }} onChanged={reload} />
    </div>
  )
}

function CustomerForm({ value, onClose, onSaved }: { value: Customer | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const editing = value && value !== 'new' ? value : null
  const [f, setF] = useState({ name: '', phone: '', notes: '' })
  useEffect(() => { if (value) setF({ name: editing?.name ?? '', phone: editing?.phone ?? '', notes: editing?.notes ?? '' }) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!f.name.trim()) return toast(t('name') + '?', true)
    const row = { name: f.name.trim(), phone: f.phone || null, notes: f.notes || null }
    const { error } = editing ? await supabase.from('customers').update(row).eq('id', editing.id) : await supabase.from('customers').insert(row)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onSaved(); onClose()
  }
  async function remove() {
    if (!editing || !confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('customers').delete().eq('id', editing.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onSaved(); onClose()
  }
  return (
    <Sheet open={!!value} onClose={onClose} title={editing ? t('edit') : t('newCustomer')}>
      <Field label={t('name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label={t('phone')}><Input type="tel" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label={`${t('notes')} (${t('optional')})`}><TextArea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <Button big className="w-full" onClick={save}>✓ {t('save')}</Button>
      {editing && <button onClick={remove} className="mt-4 text-sm text-stone-400 underline">{t('delete')}</button>}
    </Sheet>
  )
}

function CustomerSheet({ c, onClose, onEdit, onChanged }: { c: Row | null; onClose: () => void; onEdit: (c: Customer) => void; onChanged: () => void }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'bookings' | 'money'>('bookings')
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [data, setData] = useState<{ bookings: Booking[]; txs: Tx[] } | null>(null)
  useEffect(() => {
    if (!c) return
    setData(null)
    Promise.all([
      supabase.from('bookings').select(BOOKING_SELECT).eq('customer_id', c.id).order('start_at', { ascending: false }).limit(100),
      supabase.from('transactions').select(TX_SELECT).eq('customer_id', c.id).order('tx_date', { ascending: false }).limit(200),
    ]).then(([b, x]) => setData({ bookings: (b.data ?? []) as Booking[], txs: (x.data ?? []) as Tx[] }))
  }, [c, tx])
  if (!c) return null
  const billed = data ? data.bookings.filter((b) => b.status !== 'cancelled').reduce((s, b) => s + Number(b.total), 0) : Number(c.billed)
  const paid = data ? data.txs.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0) : Number(c.paid)
  const due = billed - paid
  return (
    <>
      <Sheet open={!!c && !tx} onClose={onClose} title={`👤 ${c.name}`}>
        <div className="flex gap-2 mb-4">
          {c.phone && <a href={`tel:${c.phone}`} className="flex-1"><Button variant="light" className="w-full">📞 {t('call')}</Button></a>}
          {c.phone && <a href={`https://wa.me/966${c.phone.replace(/\D/g, '').replace(/^0/, '').replace(/^966/, '')}`} target="_blank" rel="noreferrer" className="flex-1"><Button variant="light" className="w-full">💬 {t('whatsapp')}</Button></a>}
          <Button variant="light" onClick={() => onEdit(c)}>✏️</Button>
        </div>
        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          <div className="bg-white rounded-xl p-2 border"><div className="text-xs text-stone-500">{t('billed')}</div><div className="font-extrabold"><Money v={billed} /></div></div>
          <div className="bg-emerald-50 rounded-xl p-2 border border-emerald-200"><div className="text-xs text-stone-500">{t('paid')}</div><div className="font-extrabold text-emerald-700"><Money v={paid} /></div></div>
          <div className="bg-rose-50 rounded-xl p-2 border border-rose-200"><div className="text-xs text-stone-500">{t('remaining')}</div><div className="font-extrabold text-rose-700"><Money v={due} /></div></div>
        </div>
        <Button big variant="green" className="w-full mb-4" onClick={() => setTx({ kind: 'income', customer_id: c.id, amount: due > 0 ? due : undefined })}>💵 {t('receivePayment')}</Button>
        <div className="mb-3"><Choice value={tab} onChange={setTab} cols={2} options={[{ v: 'bookings', label: t('bookings') }, { v: 'money', label: t('movements') }]} /></div>
        {!data ? <Loading /> : tab === 'bookings'
          ? (data.bookings.length ? <div className="space-y-2">{data.bookings.map((b) => <BookingCard key={b.id} b={b} />)}</div> : <Empty />)
          : <TxList items={data.txs} onChanged={() => { setData(null); onChanged() }} />}
      </Sheet>
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={onChanged} />
    </>
  )
}
