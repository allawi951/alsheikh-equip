import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { loadAccountsWithBalance, loadEquipment, loadEstablishments, must, useLoad } from '../lib/data'
import { fmtDate, monthRange } from '../lib/format'
import { exportExcel } from '../lib/excel'
import type { Cell, ReportDoc } from '../lib/report'
import type { Tx } from '../lib/types'
import { Button, Card, Choice, Field, Loading, Money, PageTitle, PeriodPicker, Select, Stat, toast } from '../components/ui'
import { TxList, TX_SELECT, txCategoryLabel } from '../components/TxList'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { PrintReport } from '../components/PrintReport'

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const

export default function Finance() {
  const { t, lang } = useI18n()
  const [params, setParams] = useSearchParams()
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [range, setRange] = useState(monthRange())
  const [kind, setKind] = useState<'all' | 'income' | 'expense' | 'transfer'>('all')
  const [acc, setAcc] = useState('')
  const [eq, setEq] = useState('') // '' = all, 'general' = company-wide

  const ests = useLoad(loadEstablishments)
  const estList = ests.data ?? []
  const estParam = params.get('est') ?? ''
  const curEst = estList.find((e) => e.id === estParam) ?? estList.find((e) => e.is_main)
  const isMain = !!curEst?.is_main
  useEffect(() => { setAcc(''); setEq('') }, [curEst?.id])

  const accounts = useLoad(loadAccountsWithBalance)
  const eqs = useLoad(() => loadEquipment(true))
  const list = useLoad(async () => {
    if (!curEst) return [] as Tx[]
    let q = supabase.from('transactions').select(TX_SELECT).gte('tx_date', range.from).lte('tx_date', range.to)
      .or(`establishment_id.eq.${curEst.id},to_establishment_id.eq.${curEst.id}`)
      .order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    if (kind !== 'all') q = q.eq('kind', kind)
    if (acc) q = q.or(`account_id.eq.${acc},to_account_id.eq.${acc}`)
    if (eq === 'general') q = q.is('equipment_id', null)
    else if (eq) q = q.eq('equipment_id', eq)
    return must(await q) as Tx[]
  }, [range.from, range.to, kind, acc, eq, curEst?.id])

  const reloadAll = () => { accounts.reload(); list.reload() }
  const items = list.data ?? []
  const estAccounts = (accounts.data ?? []).filter((a) => a.establishment_id === curEst?.id)
  const inc = items.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const exp = items.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
  const totalBal = estAccounts.filter((a) => a.active).reduce((s, a) => s + Number(a.balance), 0)

  const doc: ReportDoc | null = curEst ? {
    org: curEst.name, title: t('movements'), icon: '📋',
    period: `${fmtDate(range.from, lang)} – ${fmtDate(range.to, lang)}`,
    issued: `${t('issued')}: ${fmtDate(new Date(), lang)}`, currency: t('sar'),
    stats: [
      { label: t('income'), value: inc, tone: 'green', icon: '📈' },
      { label: t('expense'), value: exp, tone: 'red', icon: '📉' },
      { label: t('net'), value: inc - exp, tone: inc - exp >= 0 ? 'brand' : 'red', icon: '💰' },
    ],
    tables: [
      {
        title: t('accounts'), icon: '🏦', head: [t('account'), t('balance')],
        rows: estAccounts.filter((a) => a.active).map((a) => [`${accIcon[a.type]} ${a.name}`, Number(a.balance)] as Cell[]),
        foot: [t('total'), totalBal],
      },
      {
        title: t('movements'), icon: '📋',
        head: [t('date'), t('category'), t('account'), ...(isMain ? [t('equipment')] : []), t('notes'), t('amount')],
        rows: items.map((x) => [
          fmtDate(x.tx_date, lang),
          x.kind === 'transfer' ? `🔁 ${x.account?.name} ← ${x.to_account?.name}` : `${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}`,
          x.kind === 'transfer' ? '' : x.account?.name,
          ...(isMain ? [x.kind === 'transfer' ? '' : x.equipment?.name ?? t('general')] : []),
          [x.customer?.name, x.notes].filter(Boolean).join(' — '),
          x.kind === 'expense' || (x.kind === 'transfer' && x.establishment_id === curEst.id && x.to_establishment_id !== curEst.id) ? -Number(x.amount) : Number(x.amount),
        ] as Cell[]),
        rowTones: items.map((x) => (x.kind === 'income' ? 'green' : x.kind === 'expense' ? 'red' : null)),
        foot: [t('net'), '', '', ...(isMain ? [''] : []), '', inc - exp],
      },
    ],
  } : null

  async function excel() {
    if (!doc) return
    try { await exportExcel(doc, `transactions-${isMain ? 'alsheikh' : 'father'}-${range.from}-to-${range.to}`, lang !== 'en') }
    catch (e) { toast(String(e), true) }
  }

  return (
    <div>
      <div className="print:hidden">
        <PageTitle>{t('finance')}</PageTitle>

        {estList.length > 1 && (
          <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: `repeat(${estList.length}, minmax(0,1fr))` }}>
            {estList.map((e) => (
              <button key={e.id} onClick={() => setParams(e.is_main ? {} : { est: e.id }, { replace: true })}
                className={`rounded-2xl p-3 border-2 font-extrabold text-lg ${curEst?.id === e.id ? (e.is_main ? 'border-brand-600 bg-brand-600 text-white' : 'border-violet-600 bg-violet-600 text-white') : 'border-stone-200 bg-white text-stone-700'}`}>
                {e.is_main ? '🏢' : '👴'} {e.is_main ? t('myEst') : e.name}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-5">
          <Button big variant="green" onClick={() => setTx({ kind: 'income', establishment_id: curEst?.id })}>➕ {t('income')}</Button>
          <Button big variant="red" onClick={() => setTx({ kind: 'expense', establishment_id: curEst?.id })}>➖ {t('expense')}</Button>
          <Button big variant="light" onClick={() => setTx({ kind: 'transfer', establishment_id: curEst?.id })}>🔁 {t('transfer')}</Button>
        </div>

        <h2 className="text-xl font-extrabold mb-2 flex justify-between"><span>🏦 {t('accounts')}</span><span className="text-brand-700"><Money v={totalBal} /></span></h2>
        {accounts.loading ? <Loading /> : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-6">
            {estAccounts.filter((a) => a.active).map((a) => (
              <Card key={a.id} onClick={() => setAcc(acc === a.id ? '' : a.id)} className={`!p-3 ${acc === a.id ? 'ring-2 ring-brand-500' : ''}`}>
                <div className="font-bold text-stone-600 truncate">{accIcon[a.type]} {a.name}</div>
                <div className={`text-xl font-extrabold ${Number(a.balance) < 0 ? 'text-rose-700' : ''}`}><Money v={a.balance} /></div>
              </Card>
            ))}
          </div>
        )}

        <h2 className="text-xl font-extrabold mb-2">📋 {t('movements')}</h2>
        <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
        <div className="flex gap-2 mb-2 overflow-x-auto">
          {[{ k: 'thisMonth', r: monthRange() }, { k: 'lastMonth', r: monthRange(-1) }].map((p) => (
            <button key={p.k} onClick={() => setRange(p.r)} className="rounded-full bg-white border px-3 py-1 text-sm font-bold whitespace-nowrap">{t(p.k)}</button>
          ))}
        </div>
        <div className="mb-3"><Choice value={kind} onChange={setKind} cols={4} options={[
          { v: 'all', label: t('all') }, { v: 'income', label: t('income') }, { v: 'expense', label: t('expense') }, { v: 'transfer', label: t('transfer') },
        ]} /></div>
        <div className={`grid gap-2 ${isMain ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <Field label={t('accounts')}>
            <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="">{t('all')}</option>
              {estAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
          {isMain && (
            <Field label={t('equipment')}>
              <Select value={eq} onChange={(e) => setEq(e.target.value)}>
                <option value="">{t('all')}</option>
                <option value="general">🏢 {t('general')}</option>
                {(eqs.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
            </Field>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <Stat label={t('income')} tone="green" value={<Money v={inc} />} />
          <Stat label={t('expense')} tone="red" value={<Money v={exp} />} />
          <Stat label={t('net')} tone={inc - exp >= 0 ? 'brand' : 'red'} value={<Money v={inc - exp} />} />
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <button onClick={() => window.print()} disabled={!doc} className="rounded-2xl py-3 bg-stone-800 text-white font-extrabold flex items-center justify-center gap-2"><span className="text-2xl">🖨️</span>{t('pdf')}</button>
          <button onClick={excel} disabled={!doc} className="rounded-2xl py-3 bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-2"><span className="text-2xl">📊</span>{t('excelFile')}</button>
        </div>
        {list.loading ? <Loading /> : <TxList items={items} onChanged={reloadAll} showEquipment={isMain} />}
      </div>
      <PrintReport doc={doc} />
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reloadAll} />
    </div>
  )
}
