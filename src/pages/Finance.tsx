import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { locName, useI18n } from '../lib/i18n'
import { loadAccountsWithBalance, loadEquipment, must, useLoad } from '../lib/data'
import { downloadCSV, monthRange } from '../lib/format'
import type { Tx } from '../lib/types'
import { Button, Card, Choice, Field, Loading, Money, PageTitle, PeriodPicker, Select, Stat } from '../components/ui'
import { TxList, TX_SELECT } from '../components/TxList'
import { TxSheet, type TxPreset } from '../components/TxForm'

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const

export default function Finance() {
  const { t, lang } = useI18n()
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [range, setRange] = useState(monthRange())
  const [kind, setKind] = useState<'all' | 'income' | 'expense' | 'transfer'>('all')
  const [acc, setAcc] = useState('')
  const [eq, setEq] = useState('') // '' = all, 'general' = company-wide

  const accounts = useLoad(loadAccountsWithBalance)
  const eqs = useLoad(() => loadEquipment(true))
  const list = useLoad(async () => {
    let q = supabase.from('transactions').select(TX_SELECT).gte('tx_date', range.from).lte('tx_date', range.to)
      .order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    if (kind !== 'all') q = q.eq('kind', kind)
    if (acc) q = q.or(`account_id.eq.${acc},to_account_id.eq.${acc}`)
    if (eq === 'general') q = q.is('equipment_id', null)
    else if (eq) q = q.eq('equipment_id', eq)
    return must(await q) as Tx[]
  }, [range.from, range.to, kind, acc, eq])

  const reloadAll = () => { accounts.reload(); list.reload() }
  const items = list.data ?? []
  const inc = items.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const exp = items.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
  const totalBal = (accounts.data ?? []).filter((a) => a.active).reduce((s, a) => s + Number(a.balance), 0)

  function exportCsv() {
    downloadCSV(`transactions_${range.from}_${range.to}`, [
      [t('date'), t('category'), t('amount'), t('account'), t('equipment'), t('customer'), t('notes')],
      ...items.map((x) => [
        x.tx_date,
        x.kind === 'transfer' ? `${t('transfer')}: ${x.account?.name} → ${x.to_account?.name}` : `${t(x.kind)} - ${locName(x.category, lang)}`,
        x.kind === 'expense' ? -x.amount : x.amount,
        x.account?.name, x.equipment?.name ?? t('general'), x.customer?.name, x.notes,
      ]),
    ])
  }

  return (
    <div>
      <PageTitle>{t('finance')}</PageTitle>
      <div className="grid grid-cols-3 gap-2 mb-5">
        <Button big variant="green" onClick={() => setTx({ kind: 'income' })}>➕ {t('income')}</Button>
        <Button big variant="red" onClick={() => setTx({ kind: 'expense' })}>➖ {t('expense')}</Button>
        <Button big variant="light" onClick={() => setTx({ kind: 'transfer' })}>🔁 {t('transfer')}</Button>
      </div>

      <h2 className="text-xl font-extrabold mb-2 flex justify-between"><span>🏦 {t('accounts')}</span><span className="text-brand-700"><Money v={totalBal} /></span></h2>
      {accounts.loading ? <Loading /> : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-6">
          {(accounts.data ?? []).filter((a) => a.active).map((a) => (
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
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('accounts')}>
          <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
            <option value="">{t('all')}</option>
            {(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label={t('equipment')}>
          <Select value={eq} onChange={(e) => setEq(e.target.value)}>
            <option value="">{t('all')}</option>
            <option value="general">🏢 {t('general')}</option>
            {(eqs.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-3">
        <Stat label={t('income')} tone="green" value={<Money v={inc} />} />
        <Stat label={t('expense')} tone="red" value={<Money v={exp} />} />
        <Stat label={t('net')} tone={inc - exp >= 0 ? 'brand' : 'red'} value={<Money v={inc - exp} />} />
      </div>
      <div className="flex justify-end mb-2"><Button variant="light" onClick={exportCsv}>⬇️ {t('excel')}</Button></div>
      {list.loading ? <Loading /> : <TxList items={items} onChanged={reloadAll} />}

      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reloadAll} />
    </div>
  )
}
