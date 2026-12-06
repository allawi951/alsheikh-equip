import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { locName, useI18n } from '../lib/i18n'
import { errText, isOtherCategory, loadCategories, loadEquipment, loadEstablishments, loadStaffAccounts, loadStaffCustomers, must } from '../lib/data'
import { uploadInvoice } from '../lib/upload'
import { ymd } from '../lib/format'
import type { Account, Category, Customer, Equipment, Establishment } from '../lib/types'
import { Button, Choice, Field, Input, NumInput, Select, Sheet, TextArea, toast } from './ui'

export interface TxPreset {
  kind: 'income' | 'expense' | 'transfer'
  equipment_id?: string | null
  booking_id?: string | null
  customer_id?: string | null
  amount?: number
  category_id?: string | null
  establishment_id?: string | null
}

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const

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
  const fileRef = useRef<HTMLInputElement>(null)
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
      const mine = a.filter((x) => x.establishment_id === chosen)
      setAcc(mine.find((x) => x.id === last)?.id ?? mine[0]?.id ?? '')
    })
  }, [preset])

  function pickEst(id: string) {
    setEst(id)
    setAcc(accs.find((x) => x.establishment_id === id)?.id ?? '')
    setToAcc('')
    if (!ests.find((x) => x.id === id)?.is_main) setEq('')
  }
  const estAccs = useMemo(() => accs.filter((a) => a.establishment_id === est), [accs, est])
  const isMainEst = !!ests.find((x) => x.id === est)?.is_main
  const estLabel = (e: Establishment | undefined) => (e ? (e.is_main ? t('myEst') : e.name) : '')
  const selectedCat = cats.find((c) => c.id === cat)
  const needsCustom = kind !== 'transfer' && isOtherCategory(selectedCat)

  const kindCats = useMemo(() => cats.filter((c) => c.kind === kind), [cats, kind])
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])

  async function save() {
    const amt = Number(amount)
    if (!amt || amt <= 0) return toast(t('amountRequired'), true)
    if (!acc) return toast(t('chooseAccount'), true)
    if (kind !== 'transfer' && !cat) return toast(t('chooseCategory'), true)
    if (kind === 'transfer' && (!toAcc || toAcc === acc)) return toast(t('chooseAccount'), true)
    if (needsCustom && !custom.trim()) return toast(t('otherRequired'), true)
    setBusy(true)
    try {
      const invoice_path = file && profile ? await uploadInvoice(file, profile.id) : null
      must(await supabase.from('transactions').insert({
        kind, amount: amt, tx_date: date, account_id: acc,
        to_account_id: kind === 'transfer' ? toAcc : null,
        category_id: kind === 'transfer' ? null : cat,
        equipment_id: kind === 'transfer' || !isMainEst ? null : eq || null,
        custom_category: needsCustom ? custom.trim() : null,
        customer_id: kind === 'income' ? cust || null : null,
        booking_id: preset?.booking_id ?? null,
        notes: notes || null, invoice_path,
      }))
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

  const title = kind === 'income' ? t('newIncome') : kind === 'expense' ? t('newExpense') : t('newTransfer')
  const tone = kind === 'income' ? 'green' : kind === 'expense' ? 'red' : 'primary'

  return (
    <Sheet open={!!preset} onClose={onClose} title={title} footer={<Button big variant={tone} disabled={busy} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
      {isOwner && !preset?.booking_id && (
        <div className="mb-4">
          <Choice value={kind} onChange={(k) => { setKind(k); setCat('') }} options={[
            { v: 'income', label: `➕ ${t('income')}`, cls: 'border-emerald-600 bg-emerald-50 text-emerald-800' },
            { v: 'expense', label: `➖ ${t('expense')}`, cls: 'border-rose-600 bg-rose-50 text-rose-800' },
            { v: 'transfer', label: `🔁 ${t('transfer')}` },
          ]} />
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

      {kind !== 'transfer' && (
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

      <Field label={kind === 'transfer' ? t('fromAccount') : t('account')}>
        <div className="grid grid-cols-2 gap-2">
          {estAccs.map((a) => (
            <button type="button" key={a.id} onClick={() => setAcc(a.id)}
              className={`rounded-xl p-3 border-2 font-bold text-start ${acc === a.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200 bg-white'}`}>
              {accIcon[a.type]} {a.name}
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

      {kind === 'income' && !preset?.booking_id && (
        <Field label={`${t('customer')} (${t('optional')})`}>
          <Select value={cust} onChange={(e) => setCust(e.target.value)}>
            <option value="">{t('noCustomer')}</option>
            {custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      )}

      {kind !== 'transfer' && (
        <Field label={`${t('invoicePhoto')} (${t('optional')})`}>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file ? (
            <div className="flex items-center gap-3">
              {preview && file.type.startsWith('image/') ? <img src={preview} className="w-20 h-20 object-cover rounded-xl border" alt="" /> : <span className="text-3xl">📄</span>}
              <Button type="button" variant="light" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = '' }}>{t('removePhoto')}</Button>
            </div>
          ) : (
            <Button type="button" variant="light" className="w-full" onClick={() => fileRef.current?.click()}>{t('takePhoto')}</Button>
          )}
        </Field>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Field label={t('date')}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`${t('notes')} (${t('optional')})`}><TextArea rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>

    </Sheet>
  )
}
