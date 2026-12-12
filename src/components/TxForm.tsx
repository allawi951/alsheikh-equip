import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { locName, useI18n } from '../lib/i18n'
import { errText, isOtherCategory, splitAmount, type SplitPart, loadCategories, loadEquipment, loadEstablishments, loadStaffAccounts, loadStaffCustomers, must } from '../lib/data'
import { uploadInvoice } from '../lib/upload'
import { ymd } from '../lib/format'
import type { Account, Category, Customer, Equipment, Establishment } from '../lib/types'
import { Button, Choice, FilePick, Field, Input, NumInput, Select, Sheet, TextArea, toast } from './ui'

export interface TxPreset {
  kind: 'income' | 'expense' | 'transfer'
  equipment_id?: string | null
  booking_id?: string | null
  customer_id?: string | null
  amount?: number
  category_id?: string | null
  establishment_id?: string | null
  /** multi-machine booking: the payment is split over its machine rows */
  split?: SplitPart[]
}

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const
/** Income category used for repayments from the father's establishment. */
export const isRepayment = (c: { name_en: string } | null | undefined) => c?.name_en === 'Repayment'

/** One form for income, expense and transfers. Used by owner and worker. */
export function TxSheet({ preset, onClose, onSaved }: { preset: TxPreset | null; onClose: () => void; onSaved?: () => void }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const [cats, setCats] = useState<Category[]>([])
  const [accs, setAccs] = useState<Account[]>([])
  const [eqs, setEqs] = useState<Equipment[]>([])
  const [custs, setCusts] = useState<Customer[]>([])
  const [kind, setKind] = useState<TxPreset['kind']>('expense')
  const [amount, setAmount] = useState('')
  const [cat, setCat] = useState<string>('')
  const [acc, setAcc] = useState<string>('')
  const [toAcc, setToAcc] = useState<string>('')
  const [eq, setEq] = useState<string>('')
  const [cust, setCust] = useState<string>('')
  const [ests, setEsts] = useState<Establishment[]>([])
  const [est, setEst] = useState<string>('')
  const [custom, setCustom] = useState('')
  const [date, setDate] = useState(ymd())
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const isOwner = profile?.role === 'owner'

  useEffect(() => {
    if (!preset) return
    setKind(preset.kind)
    setAmount(preset.amount ? String(preset.amount) : '')
    setCat(preset.category_id ?? '')
    setEq(preset.equipment_id ?? '')
    setCust(preset.customer_id ?? '')
    setDate(ymd())
    setNotes('')
    setFile(null)
    setToAcc('')
    setCustom('')
    Promise.all([loadCategories(), loadStaffAccounts(), loadEquipment(), loadStaffCustomers(), loadEstablishments()]).then(([c, a, e, cu, es]) => {
      setCats(c); setAccs(a); setEqs(e); setCusts(cu); setEsts(es)
      let last = '', lastEst = ''
      try { last = localStorage.getItem('lastAccount') ?? ''; lastEst = localStorage.getItem('lastEst') ?? '' } catch { /* ignore */ }
      const main = es.find((x) => x.is_main)?.id ?? es[0]?.id ?? ''
      // bookings and machine expenses always belong to the main establishment
      const chosen = preset.booking_id || preset.equipment_id ? main : es.find((x) => x.id === preset.establishment_id)?.id ?? es.find((x) => x.id === lastEst)?.id ?? main
      setEst(chosen)
      const isMain = chosen === main
      if (!isMain && preset.kind === 'transfer') setKind('expense')
      // the father's establishment is paid from my own accounts, so all of them are offered there
      const mine = isMain ? a.filter((x) => x.establishment_id === chosen) : sortMainFirst(a, main)
      setAcc(mine.find((x) => x.id === last)?.id ?? mine[0]?.id ?? '')
      if (!isMain && preset.kind === 'income') setCat(c.find(isRepayment)?.id ?? '')
    })
  }, [preset])

  const mainId = ests.find((x) => x.is_main)?.id ?? ''
  const isMainEst = !ests.length || est === mainId
  function pickEst(id: string) {
    setEst(id)
    setToAcc('')
    if (id === mainId) {
      setAcc(accs.find((x) => x.establishment_id === id)?.id ?? '')
      if (isRepayment(cats.find((c) => c.id === cat))) setCat('')
    } else {
      setEq(''); setCust('')
      if (kind === 'transfer') setKind('expense')
      setAcc(sortMainFirst(accs, mainId)[0]?.id ?? '')
      setCat(kind === 'income' ? cats.find(isRepayment)?.id ?? '' : '')
    }
  }
  function pickKind(k: TxPreset['kind']) {
    setKind(k)
    setCat(!isMainEst && k === 'income' ? cats.find(isRepayment)?.id ?? '' : '')
  }
  const estAccs = useMemo(() => (isMainEst ? accs.filter((a) => a.establishment_id === est) : sortMainFirst(accs, mainId)), [accs, est, isMainEst, mainId])
  const estLabel = (e: Establishment | undefined) => (e ? (e.is_main ? t('myEst') : e.name) : '')
  const selectedCat = cats.find((c) => c.id === cat)
  const repay = !isMainEst && kind === 'income'
  const needsCustom = kind !== 'transfer' && !repay && isOtherCategory(selectedCat)

  const kindCats = useMemo(() => cats.filter((c) => c.kind === kind && !isRepayment(c)), [cats, kind])

  async function save() {
    const amt = Number(amount)
    if (!amt || amt <= 0) return toast(t('amountRequired'), true)
    if (!acc) return toast(t('chooseAccount'), true)
    if (kind !== 'transfer' && !cat) return toast(t('chooseCategory'), true)
    if (kind === 'transfer' && (!toAcc || toAcc === acc)) return toast(t('chooseAccount'), true)
    if (needsCustom && !custom.trim()) return toast(t('otherRequired'), true)
    if (repay && !custom.trim()) return toast(t('whoPaid') + '?', true)
    setBusy(true)
    try {
      const invoice_path = file && profile ? await uploadInvoice(file, profile.id) : null
      const base = {
        kind, amount: amt, tx_date: date, account_id: acc,
        to_account_id: kind === 'transfer' ? toAcc : null,
        category_id: kind === 'transfer' ? null : cat,
        equipment_id: kind === 'transfer' || !isMainEst ? null : eq || null,
        custom_category: needsCustom || repay ? custom.trim() : null,
        establishment_id: kind === 'transfer' ? null : est || null,
        customer_id: kind === 'income' ? cust || null : null,
        booking_id: preset?.booking_id ?? null,
        notes: notes || null, invoice_path,
      }
      const parts = kind === 'income' && preset?.split && preset.split.length > 1 ? splitAmount(amt, preset.split) : null
      must(await supabase.from('transactions').insert(parts
        ? parts.map((p, i) => ({ ...base, amount: p.amount, booking_id: p.booking_id, equipment_id: p.equipment_id, invoice_path: i === 0 ? invoice_path : null }))
        : base))
      try { localStorage.setItem('lastAccount', acc); localStorage.setItem('lastEst', est) } catch { /* ignore */ }
      toast(t('saved'))
      onSaved?.()
      onClose()
    } catch (e) {
      toast(errText(e, t), true)
    } finally {
      setBusy(false)
    }
  }

  const title = repay ? t('newRepayment') : kind === 'income' ? t('newIncome') : kind === 'expense' ? (isMainEst ? t('newExpense') : t('fatherExpense')) : t('newTransfer')
  const tone = kind === 'income' ? 'green' : kind === 'expense' ? 'red' : 'primary'
  const fatherName = ests.find((x) => x.id === est)?.name ?? ''

  return (
    <Sheet open={!!preset} onClose={onClose} title={title} footer={<Button big variant={tone} disabled={busy} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
      {isOwner && !preset?.booking_id && (
        <div className="mb-4">
          {isMainEst ? (
            <Choice value={kind} onChange={pickKind} options={[
              { v: 'income', label: `➕ ${t('income')}`, cls: 'border-emerald-600 bg-emerald-50 text-emerald-800' },
              { v: 'expense', label: `➖ ${t('expense')}`, cls: 'border-rose-600 bg-rose-50 text-rose-800' },
              { v: 'transfer', label: `🔁 ${t('transfer')}` },
            ]} />
          ) : (
            <Choice value={kind} onChange={pickKind} cols={2} options={[
              { v: 'expense', label: `➖ ${t('expense')}`, cls: 'border-rose-600 bg-rose-50 text-rose-800' },
              { v: 'income', label: `🤝 ${t('repayment')}`, cls: 'border-emerald-600 bg-emerald-50 text-emerald-800' },
            ]} />
          )}
        </div>
      )}

      {ests.length > 1 && !preset?.booking_id && (
        <Field label={t('forEst')}>
          <Choice value={est} onChange={pickEst} cols={ests.length} options={ests.map((e) => ({
            v: e.id, label: <span className="text-lg">{e.is_main ? '🏢' : '👴'} {estLabel(e)}</span>,
            cls: e.is_main ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-violet-600 bg-violet-50 text-violet-800',
          }))} />
        </Field>
      )}

      <Field label={t('amount')}>
        <NumInput autoFocus value={amount} onChange={setAmount} placeholder="0" className="!text-3xl !py-4 font-extrabold" />
      </Field>

      {!isMainEst && (
        <div className="-mt-2 mb-4 rounded-xl bg-violet-50 border border-violet-200 p-3 text-sm text-violet-900 font-bold">
          {repay ? `🤝 ${t('repayHint').replace('{x}', fatherName)}` : `👴 ${t('fatherExpHint').replace('{x}', fatherName)}`}
        </div>
      )}

      {repay && (
        <Field label={t('whoPaid')}>
          <div className="flex flex-wrap gap-2 mb-2">
            {[t('payerFather'), t('payerBrother')].map((n) => (
              <button type="button" key={n} onClick={() => setCustom(n)} className={`rounded-full border-2 px-4 py-2 font-bold ${custom === n ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-white'}`}>{n}</button>
            ))}
          </div>
          <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t('whoPaidPh')} />
        </Field>
      )}

      {kind !== 'transfer' && !repay && (
        <Field label={t('category')}>
          <div className="grid grid-cols-3 gap-2">
            {kindCats.map((c) => (
              <button type="button" key={c.id} onClick={() => setCat(c.id)}
                className={`rounded-xl p-2 border-2 text-sm font-bold leading-tight ${cat === c.id ? (kind === 'income' ? 'border-emerald-600 bg-emerald-50' : 'border-rose-600 bg-rose-50') : 'border-stone-200 bg-white'}`}>
                <div className="text-2xl">{c.icon}</div>{locName(c, lang)}
              </button>
            ))}
          </div>
          {needsCustom && (
            <div className="mt-3">
              <Input autoFocus value={custom} onChange={(e) => setCustom(e.target.value)}
                placeholder={kind === 'income' ? t('otherTypeIncome') : t('otherTypeExpense')}
                className="!border-2 !border-amber-400 bg-amber-50" />
            </div>
          )}
        </Field>
      )}

      <Field label={kind === 'transfer' ? t('fromAccount') : repay ? t('receivedIn') : !isMainEst ? t('paidFrom') : t('account')}>
        <div className="grid grid-cols-2 gap-2">
          {estAccs.map((a) => (
            <button type="button" key={a.id} onClick={() => setAcc(a.id)}
              className={`rounded-xl p-3 border-2 font-bold text-start ${acc === a.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200 bg-white'}`}>
              {accIcon[a.type]} {a.name}
              {!isMainEst && a.establishment_id !== mainId && <div className="text-xs text-violet-700">{estLabel(ests.find((e) => e.id === a.establishment_id))}</div>}
            </button>
          ))}
        </div>
      </Field>

      {kind === 'transfer' && (
        <Field label={t('toAccount')}>
          <div className="grid grid-cols-2 gap-2">
            {accs.filter((a) => a.id !== acc).map((a) => (
              <button type="button" key={a.id} onClick={() => setToAcc(a.id)}
                className={`rounded-xl p-3 border-2 font-bold text-start ${toAcc === a.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200 bg-white'}`}>
                {accIcon[a.type]} {a.name}
                {a.establishment_id !== est && <div className="text-xs text-violet-700">{estLabel(ests.find((e) => e.id === a.establishment_id))}</div>}
              </button>
            ))}
          </div>
        </Field>
      )}

      {kind !== 'transfer' && !preset?.booking_id && isMainEst && (
        <Field label={t('forWhat')}>
          <Select value={eq} onChange={(e) => setEq(e.target.value)}>
            <option value="">🏢 {t('general')}</option>
            {eqs.map((e) => <option key={e.id} value={e.id}>🚜 {e.name}</option>)}
          </Select>
        </Field>
      )}

      {kind === 'income' && !preset?.booking_id && isMainEst && (
        <Field label={`${t('customer')} (${t('optional')})`}>
          <Select value={cust} onChange={(e) => setCust(e.target.value)}>
            <option value="">{t('noCustomer')}</option>
            {custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      )}

      {kind !== 'transfer' && (
        <Field label={`${t('invoicePhoto')} (${t('optional')})`}>
          <FilePick file={file} onChange={setFile} />
        </Field>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Field label={t('date')}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`${t('notes')} (${t('optional')})`}><TextArea rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>

    </Sheet>
  )
}

/** Main-establishment accounts first (cash, card, bank), then the others. */
function sortMainFirst(a: Account[], mainId: string) {
  return [...a].sort((x, y) => Number(x.establishment_id !== mainId) - Number(y.establishment_id !== mainId))
}
