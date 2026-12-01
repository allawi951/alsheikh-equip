import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { locName, useI18n } from '../lib/i18n'
import { errText, loadCategories, loadEquipment, loadStaffAccounts, loadStaffCustomers, must } from '../lib/data'
import { qtyFmt, ymd } from '../lib/format'
import type { Account, Customer, Equipment, Item } from '../lib/types'
import { Button, Choice, Field, Input, NumInput, Select, Sheet, TextArea, toast } from './ui'

export type MoveType = 'in' | 'out' | 'adjust'

export function StockSheet({ open, itemId, type: initType, onClose, onSaved }: { open: boolean; itemId?: string; type?: MoveType; onClose: () => void; onSaved?: () => void }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const isOwner = profile?.role === 'owner'
  const [items, setItems] = useState<Item[]>([])
  const [eqs, setEqs] = useState<Equipment[]>([])
  const [accs, setAccs] = useState<Account[]>([])
  const [custs, setCusts] = useState<Customer[]>([])
  const [item, setItem] = useState('')
  const [type, setType] = useState<MoveType>('out')
  const [qty, setQty] = useState('')
  const [eq, setEq] = useState('')
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(ymd())
  const [withMoney, setWithMoney] = useState(false)
  const [amount, setAmount] = useState('')
  const [acc, setAcc] = useState('')
  const [cust, setCust] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setType(initType ?? 'out'); setQty(''); setEq(''); setNotes(''); setDate(ymd()); setWithMoney(false); setAmount(''); setCust('')
    Promise.all([
      supabase.from('inventory_items').select('*, unit:units(*)').eq('active', true).order('name'),
      loadEquipment(), loadStaffAccounts(), loadStaffCustomers(),
    ]).then(([i, e, a, c]) => {
      const list = (i.data ?? []) as Item[]
      setItems(list); setEqs(e); setAccs(a); setCusts(c)
      setItem(itemId ?? list[0]?.id ?? '')
      setAcc(a[0]?.id ?? '')
    })
  }, [open, itemId, initType])

  const cur = items.find((i) => i.id === item)
  const unitName = locName(cur?.unit, lang)

  // suggest an amount from the item's price
  useEffect(() => {
    if (!withMoney || !cur || !qty) return
    const p = type === 'in' ? cur.cost_price : cur.sell_price
    if (p) setAmount(String(Math.round(Number(qty) * p * 100) / 100))
  }, [withMoney, qty, type, cur])

  async function save() {
    if (!item) return
    const q = Number(qty)
    if (type === 'adjust' ? isNaN(q) || q < 0 || qty === '' : !q || q <= 0) return toast(t('qty') + '?', true)
    setBusy(true)
    try {
      let transaction_id: string | null = null
      if (withMoney && (type === 'in' || type === 'out') && isOwner) {
        const amt = Number(amount)
        if (!amt || !acc) throw new Error(t('amountRequired'))
        const cats = await loadCategories()
        const cat = cats.find((c) => (type === 'in' ? c.name_en === 'Material purchase' : c.name_en === 'Material sale'))
          ?? cats.find((c) => c.kind === (type === 'in' ? 'expense' : 'income'))
        const tx = must(await supabase.from('transactions').insert({
          kind: type === 'in' ? 'expense' : 'income', amount: amt, tx_date: date, account_id: acc,
          category_id: cat?.id, customer_id: type === 'out' ? cust || null : null,
          notes: `${cur?.name} × ${qtyFmt(q)} ${unitName}`,
        }).select('id').single()) as { id: string }
        transaction_id = tx.id
      }
      const realQty = type === 'adjust' ? q - Number(cur?.qty ?? 0) : q
      if (type === 'adjust' && realQty === 0) { onClose(); return }
      must(await supabase.from('inventory_moves').insert({
        item_id: item, move_type: type, qty: realQty, move_date: date,
        equipment_id: type === 'out' ? eq || null : null,
        customer_id: type === 'out' && withMoney ? cust || null : null,
        transaction_id, notes: notes || null,
      }))
      toast(t('saved'))
      onSaved?.()
      onClose()
    } catch (e) {
      toast(errText(e, t), true)
    } finally {
      setBusy(false)
    }
  }

  const typeOpts: { v: MoveType; label: string; cls?: string }[] = [
    { v: 'out', label: `📤 ${t('moveOut')}`, cls: 'border-rose-600 bg-rose-50 text-rose-800' },
    { v: 'in', label: `📥 ${t('moveIn')}`, cls: 'border-emerald-600 bg-emerald-50 text-emerald-800' },
  ]
  if (isOwner) typeOpts.push({ v: 'adjust', label: `🧮 ${t('adjust')}` })

  return (
    <Sheet open={open} onClose={onClose} title={type === 'in' ? t('stockIn') : type === 'out' ? t('stockOut') : t('adjust')}>
      <div className="mb-4"><Choice value={type} onChange={(v) => { setType(v); setWithMoney(false) }} options={typeOpts} cols={typeOpts.length} /></div>
      <Field label={t('item')}>
        <Select value={item} onChange={(e) => setItem(e.target.value)}>
          {items.map((i) => <option key={i.id} value={i.id}>{i.name} — {qtyFmt(i.qty)} {locName(i.unit, lang)}</option>)}
        </Select>
      </Field>
      <Field label={type === 'adjust' ? t('newQty') : `${t('qty')} (${unitName})`}>
        <div className="flex items-center gap-2">
          <NumInput autoFocus value={qty} onChange={setQty} placeholder="0" className="!text-3xl font-extrabold" />
          <span className="text-xl font-bold text-stone-500 whitespace-nowrap">{unitName}</span>
        </div>
      </Field>
      {type === 'out' && (
        <Field label={`${t('forEquipment')} (${t('optional')})`}>
          <Select value={eq} onChange={(e) => setEq(e.target.value)}>
            <option value="">—</option>
            {eqs.map((e) => <option key={e.id} value={e.id}>🚜 {e.name}</option>)}
          </Select>
        </Field>
      )}
      {isOwner && type !== 'adjust' && (
        <label className="flex items-center gap-3 bg-white border border-stone-200 rounded-xl p-3 mb-3 font-bold">
          <input type="checkbox" className="w-6 h-6" checked={withMoney} onChange={(e) => setWithMoney(e.target.checked)} />
          {type === 'in' ? t('alsoExpense') : t('alsoIncome')}
        </label>
      )}
      {withMoney && (
        <div className="bg-white rounded-xl border border-stone-200 p-3 mb-3">
          <Field label={t('amount')}><NumInput value={amount} onChange={setAmount} /></Field>
          {type === 'out' && (
            <Field label={t('customer')}>
              <Select value={cust} onChange={(e) => setCust(e.target.value)}>
                <option value="">{t('noCustomer')}</option>
                {custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label={t('account')}>
            <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
              {accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('date')}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`${t('notes')} (${t('optional')})`}><TextArea rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <Button big className="w-full" disabled={busy || !item} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>
    </Sheet>
  )
}
