import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { ledger, loadAccountsWithBalance, loadEquipment, loadEstablishments, loadOpenBookings, must, useLoad } from '../lib/data'
import { fmtDate, monthRange } from '../lib/format'
import { exportExcel } from '../lib/excel'
import type { Cell, ReportDoc } from '../lib/report'
import { Button, Card, Choice, Field, Loading, Money, PageTitle, PeriodPicker, Select, Stat, toast } from '../components/ui'
import { TxList, TX_SELECT, txCategoryLabel } from '../components/TxList'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { PrintReport } from '../components/PrintReport'
import { DebtsSection } from '../components/Debts'
import { BookingDetail } from './Bookings'
import { buildFullReport } from '../lib/fullReport'
import type { Booking, Tx } from '../lib/types'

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
  const otherEst = Object.fromEntries(estList.filter((e) => !e.is_main).map((e) => [e.id, e.name]))
  useEffect(() => { setAcc(''); setEq(''); setKind('all') }, [curEst?.id])

  const accounts = useLoad(loadAccountsWithBalance)
  const eqs = useLoad(() => loadEquipment(true))
  const list = useLoad(async () => {
    if (!curEst) return [] as Tx[]
    let q = supabase.from('transactions').select(TX_SELECT).gte('tx_date', range.from).lte('tx_date', range.to)
      .order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    if (isMain) {
      // my establishment: its own movements, plus what I paid for others from my accounts (shown, not counted)
      const ids = (must(await supabase.from('accounts').select('id').eq('establishment_id', curEst.id)) as { id: string }[]).map((a) => a.id)
      q = q.or([`establishment_id.eq.${curEst.id}`, `to_establishment_id.eq.${curEst.id}`, ids.length ? `account_id.in.(${ids.join(',')})` : ''].filter(Boolean).join(','))
    } else {
      q = q.eq('establishment_id', curEst.id).neq('kind', 'transfer')
    }
    if (kind !== 'all') q = q.eq('kind', kind)
    if (acc) q = q.or(`account_id.eq.${acc},to_account_id.eq.${acc}`)
    if (eq === 'general') q = q.is('equipment_id', null)
    else if (eq) q = q.eq('equipment_id', eq)
    return must(await q) as Tx[]
  }, [range.from, range.to, kind, acc, eq, curEst?.id])

  // father's ledger is all-time: repayments close the oldest expenses
  const book = useLoad(async () => {
    if (!curEst || isMain) return null
    const r = must(await supabase.from('transactions').select('id, kind, amount, tx_date, created_at').eq('establishment_id', curEst.id).neq('kind', 'transfer').is('debt_id', null)) as { id: string; kind: string; amount: number; tx_date: string; created_at: string }[]
    return ledger(r)
  }, [curEst?.id, list.data])

  // money flow of my accounts in the period, independent of the list filters
  const flowQ = useLoad(async () => {
    if (!curEst || !isMain) return null
    const accs = (await loadAccountsWithBalance()).filter((a) => a.establishment_id === curEst.id)
    const ids = accs.map((a) => a.id)
    if (!ids.length) return null
    const r = must(await supabase.from('transactions').select('kind, amount, account_id, to_account_id, debt_id').gte('tx_date', range.from).lte('tx_date', range.to)
      .or(`account_id.in.(${ids.join(',')}),to_account_id.in.(${ids.join(',')})`)) as { kind: string; amount: number; account_id: string; to_account_id: string | null; debt_id: string | null }[]
    const type = new Map(accs.map((a) => [a.id, a.type]))
    const isCash = (id: string | null) => !!id && type.get(id) === 'cash'
    const mineAcc = (id: string | null) => !!id && type.has(id)
    const f = { cashIn: 0, bankIn: 0, cashOut: 0, bankOut: 0, deposits: 0, withdrawals: 0 }
    for (const x of r) {
      const a = Number(x.amount)
      if (x.kind === 'transfer') {
        if (mineAcc(x.account_id) && mineAcc(x.to_account_id)) {
          if (isCash(x.account_id) && !isCash(x.to_account_id)) f.deposits += a
          else if (!isCash(x.account_id) && isCash(x.to_account_id)) f.withdrawals += a
        }
        continue
      }
      if (!mineAcc(x.account_id)) continue
      if (x.kind === 'income') { if (isCash(x.account_id)) f.cashIn += a; else f.bankIn += a }
      else { if (isCash(x.account_id)) f.cashOut += a; else f.bankOut += a }
    }
    return f
  }, [range.from, range.to, curEst?.id, list.data])
  const pending = useLoad(async () => (isMain ? loadOpenBookings() : []), [curEst?.id, list.data])
  const [pendOpen, setPendOpen] = useState(false)
  const [detail, setDetail] = useState<Booking | null>(null)
  const [fullDoc, setFullDoc] = useState<ReportDoc | null>(null)
  const [fullBusy, setFullBusy] = useState(false)
  useEffect(() => {
    if (!fullDoc) return
    const done = () => setFullDoc(null)
    window.addEventListener('afterprint', done, { once: true })
    const id = setTimeout(() => window.print(), 300)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [fullDoc])
  async function fullReport(kind: 'pdf' | 'excel') {
    setFullBusy(true)
    try {
      const d = await buildFullReport(range, t, lang)
      if (kind === 'pdf') setFullDoc(d)
      else await exportExcel(d, `full-report-${range.from}-to-${range.to}`, lang !== 'en')
    } catch (e) { toast(String(e), true) } finally { setFullBusy(false) }
  }

  const reloadAll = () => { accounts.reload(); list.reload() }
  const items = list.data ?? []
  const own = items.filter((x) => x.establishment_id === curEst?.id && !x.debt_id)
  const estAccounts = (accounts.data ?? []).filter((a) => a.establishment_id === curEst?.id)
  const inc = own.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const exp = own.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
  const totalBal = estAccounts.filter((a) => a.active).reduce((s, a) => s + Number(a.balance), 0)
  const period = `${fmtDate(range.from, lang)} – ${fmtDate(range.to, lang)}`
  const issued = `${t('issued')}: ${fmtDate(new Date(), lang)}`
  const settleLabel = (x: Tx) => {
    const s = book.data?.status.get(x.id)
    return s === 'settled' ? { label: `✓ ${t('settled')}`, cls: 'bg-emerald-100 text-emerald-800' }
      : s === 'partial' ? { label: t('partlySettled'), cls: 'bg-amber-100 text-amber-800' }
      : s === 'open' ? { label: t('notSettled'), cls: 'bg-rose-100 text-rose-800' } : null
  }

  const doc: ReportDoc | null = !curEst ? null : isMain ? {
    org: curEst.name, title: t('movements'), icon: '📋', period, issued, currency: t('sar'),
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
        head: [t('date'), t('category'), t('account'), t('equipment'), t('notes'), t('amount')],
        rows: items.map((x) => [
          fmtDate(x.tx_date, lang),
          x.kind === 'transfer' ? `🔁 ${x.account?.name} ← ${x.to_account?.name}` : `${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}${otherEst[x.establishment_id] ? ` (👴 ${otherEst[x.establishment_id]})` : ''}`,
          x.kind === 'transfer' ? '' : x.account?.name,
          x.kind === 'transfer' ? '' : x.equipment?.name ?? t('general'),
          [x.customer?.name, x.notes].filter(Boolean).join(' — '),
          x.kind === 'expense' || (x.kind === 'transfer' && x.establishment_id === curEst.id && x.to_establishment_id !== curEst.id) ? -Number(x.amount) : Number(x.amount),
        ] as Cell[]),
        rowTones: items.map((x) => (x.kind === 'income' ? 'green' : x.kind === 'expense' ? 'red' : null)),
        foot: [t('net'), '', '', '', '', inc - exp],
      },
    ],
  } : {
    org: curEst.name, title: t('ledgerTitle'), icon: '📒', period, issued, currency: t('sar'),
    stats: [
      { label: t('expensesPaid'), value: book.data?.spent ?? 0, tone: 'red', icon: '🧾' },
      { label: t('repaid'), value: book.data?.repaid ?? 0, tone: 'green', icon: '🤝' },
      { label: t('owedToMe'), value: book.data?.owed ?? 0, tone: 'violet', icon: '⏳' },
    ],
    tables: [{
      title: `${t('movements')} (${period})`, icon: '📋',
      head: [t('date'), t('type'), t('category'), t('account'), t('notes'), t('status'), t('amount')],
      kinds: ['text', 'text', 'text', 'text', 'text', 'text', 'money'],
      rows: items.map((x) => [
        fmtDate(x.tx_date, lang), x.kind === 'income' ? `🤝 ${t('repayment')}` : `➖ ${t('expense')}`,
        `${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}`, x.account?.name, x.notes ?? '',
        x.kind === 'expense' ? settleLabel(x)?.label ?? '' : '', x.kind === 'expense' ? -Number(x.amount) : Number(x.amount),
      ] as Cell[]),
      rowTones: items.map((x) => (x.kind === 'income' ? 'green' : 'red')),
      foot: [t('total'), '', '', '', '', '', inc - exp],
    }],
  }

  async function excel() {
    if (!doc) return
    try { await exportExcel(doc, `${isMain ? 'transactions-alsheikh' : 'ledger-father'}-${range.from}-to-${range.to}`, lang !== 'en') }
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

        {isMain ? <>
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

          <div className="rounded-2xl bg-gradient-to-br from-stone-800 to-stone-700 text-white p-4 mb-6">
            <div className="font-extrabold text-lg mb-1">📑 {t('fullReport')}</div>
            <div className="text-sm text-white/80 mb-3">{period}</div>
            <div className="grid grid-cols-2 gap-2">
              <button disabled={fullBusy} onClick={() => fullReport('pdf')} className="rounded-xl bg-white text-stone-900 py-3 font-extrabold disabled:opacity-60">{fullBusy ? '…' : `🖨️ ${t('pdf')}`}</button>
              <button disabled={fullBusy} onClick={() => fullReport('excel')} className="rounded-xl bg-emerald-600 py-3 font-extrabold disabled:opacity-60">📊 {t('excelFile')}</button>
            </div>
          </div>

          {flowQ.data && (
            <section className="mb-6">
              <h2 className="text-xl font-extrabold mb-2">💸 {t('cashFlow')}</h2>
              <div className="grid grid-cols-2 gap-2">
                {([['💵', 'cashIn', 'text-emerald-700'], ['🏦', 'bankIn', 'text-emerald-700'], ['💵', 'cashOut', 'text-rose-700'], ['🏦', 'bankOut', 'text-rose-700'], ['⬆️', 'deposits', 'text-stone-800'], ['⬇️', 'withdrawals', 'text-stone-800']] as const).map(([ic, k, cls]) => (
                  <div key={k} className="bg-white rounded-2xl border p-3">
                    <div className="text-xs font-bold text-stone-500">{ic} {t(k)}</div>
                    <div className={`text-lg font-extrabold ${cls}`}><Money v={flowQ.data![k]} /></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(pending.data?.length ?? 0) > 0 && (
            <section className="mb-6">
              <button onClick={() => setPendOpen(!pendOpen)} className="w-full rounded-2xl border-2 border-rose-200 bg-rose-50 p-4 flex justify-between items-center">
                <span className="text-start">
                  <span className="block font-extrabold text-lg">💰 {t('pendingAmounts')}</span>
                  <span className="text-sm text-stone-600">{pending.data!.length} {t('pendingCount')} · {pendOpen ? '▲' : '▼'}</span>
                </span>
                <span className="text-2xl font-extrabold text-rose-700"><Money v={pending.data!.reduce((s, x) => s + x.remaining, 0)} /></span>
              </button>
              {pendOpen && (
                <div className="space-y-2 mt-2">
                  {pending.data!.map(({ b, remaining }) => (
                    <Card key={b.id} onClick={() => setDetail(b)} className="!p-3 border-s-8 border-s-rose-500 flex justify-between items-center gap-3">
                      <div className="min-w-0">
                        <div className="font-extrabold truncate">👤 {b.customer?.name ?? '—'}</div>
                        <div className="text-stone-500 text-sm truncate">🚜 {b.equipment?.name} · {fmtDate(b.start_at, lang)}</div>
                      </div>
                      <div className="text-lg font-extrabold text-rose-700 shrink-0"><Money v={remaining} /></div>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          )}

          {curEst && <DebtsSection estId={curEst.id} onChanged={reloadAll} />}
        </> : <>
          <div className="rounded-2xl border-2 border-violet-200 bg-violet-50 p-4 mb-4">
            <div className="text-center">
              <div className="font-bold text-violet-900">⏳ {t('owedToMe')}</div>
              <div className="text-4xl font-extrabold text-violet-800 my-1"><Money v={book.data?.owed ?? 0} /></div>
              <div className="text-sm text-violet-900/70">{t('ledgerHint')}</div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3 text-center">
              <div className="bg-white rounded-xl p-2"><div className="text-xs text-stone-500 font-bold">🧾 {t('expensesPaid')}</div><div className="font-extrabold text-rose-700"><Money v={book.data?.spent ?? 0} /></div></div>
              <div className="bg-white rounded-xl p-2"><div className="text-xs text-stone-500 font-bold">🤝 {t('repaid')}</div><div className="font-extrabold text-emerald-700"><Money v={book.data?.repaid ?? 0} /></div></div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <Button big variant="red" onClick={() => setTx({ kind: 'expense', establishment_id: curEst?.id })}>➖ {t('expense')}</Button>
            <Button big variant="green" onClick={() => setTx({ kind: 'income', establishment_id: curEst?.id })}>🤝 {t('repayment')}</Button>
          </div>
          {(book.data?.owed ?? 0) > 0 && (
            <button onClick={() => setTx({ kind: 'income', establishment_id: curEst?.id, amount: book.data!.owed })}
              className="w-full mb-5 rounded-2xl border-2 border-dashed border-emerald-500 bg-white py-3 font-extrabold text-emerald-800">
              ✅ {t('settleAll')} — <Money v={book.data!.owed} />
            </button>
          )}
        </>}

        <h2 className="text-xl font-extrabold mb-2 mt-2">📋 {t('movements')}</h2>
        <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
        <div className="flex gap-2 mb-2 overflow-x-auto">
          {[{ k: 'thisMonth', r: monthRange() }, { k: 'lastMonth', r: monthRange(-1) }].map((p) => (
            <button key={p.k} onClick={() => setRange(p.r)} className="rounded-full bg-white border px-3 py-1 text-sm font-bold whitespace-nowrap">{t(p.k)}</button>
          ))}
        </div>
        <div className="mb-3">
          {isMain ? (
            <Choice value={kind} onChange={setKind} cols={4} options={[
              { v: 'all', label: t('all') }, { v: 'income', label: t('income') }, { v: 'expense', label: t('expense') }, { v: 'transfer', label: t('transfer') },
            ]} />
          ) : (
            <Choice value={kind} onChange={setKind} cols={3} options={[
              { v: 'all', label: t('all') }, { v: 'expense', label: t('expense') }, { v: 'income', label: t('repayment') },
            ]} />
          )}
        </div>
        {isMain && (
          <div className="grid gap-2 grid-cols-2">
            <Field label={t('accounts')}>
              <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
                <option value="">{t('all')}</option>
                {estAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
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
        )}

        {isMain ? (
          <div className="grid grid-cols-3 gap-2 mb-3">
            <Stat label={t('income')} tone="green" value={<Money v={inc} />} />
            <Stat label={t('expense')} tone="red" value={<Money v={exp} />} />
            <Stat label={t('net')} tone={inc - exp >= 0 ? 'brand' : 'red'} value={<Money v={inc - exp} />} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Stat label={`${t('expense')} — ${t('inPeriod')}`} tone="red" value={<Money v={exp} />} />
            <Stat label={`${t('repaid')} — ${t('inPeriod')}`} tone="green" value={<Money v={inc} />} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <button onClick={() => window.print()} disabled={!doc} className="rounded-2xl py-3 bg-stone-800 text-white font-extrabold flex items-center justify-center gap-2"><span className="text-2xl">🖨️</span>{t('pdf')}</button>
          <button onClick={excel} disabled={!doc} className="rounded-2xl py-3 bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-2"><span className="text-2xl">📊</span>{t('excelFile')}</button>
        </div>
        {list.loading ? <Loading /> : (
          <TxList items={items} onChanged={reloadAll} showEquipment={isMain} otherEst={isMain ? otherEst : undefined}
            status={isMain ? undefined : (x) => (x.kind === 'expense' ? settleLabel(x) : null)} />
        )}
      </div>
      <PrintReport doc={fullDoc ?? doc} />
      <BookingDetail b={detail} onClose={() => setDetail(null)} onChanged={() => { setDetail(null); reloadAll() }} />
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reloadAll} />
    </div>
  )
}
