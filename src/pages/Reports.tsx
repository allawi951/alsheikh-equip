import { useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { locName, useI18n } from '../lib/i18n'
import { ledger, loadAccountsWithBalance, loadEquipment, loadEstablishments, must, useLoad } from '../lib/data'
import { fmtDate, money, monthRange, shareWhatsApp, yearRange } from '../lib/format'
import { exportExcel } from '../lib/excel'
import { colKind, type Cell, type ReportDoc, type ReportTable } from '../lib/report'
import type { Booking, Establishment, Item, Tx } from '../lib/types'
import { Loading, Money, PageTitle, PeriodPicker, Stat, toast } from '../components/ui'
import { PrintReport } from '../components/PrintReport'
import { buildFullReport } from '../lib/fullReport'
import { txCategoryLabel } from '../components/TxList'

type Rep = 'full' | 'equipment' | 'company' | 'accounts' | 'customers' | 'stock'
const REPS: { v: Rep; icon: string; k: string }[] = [
  { v: 'full', icon: '📑', k: 'fullReport' },
  { v: 'company', icon: '🏢', k: 'repCompany' },
  { v: 'equipment', icon: '🚜', k: 'repEquipment' },
  { v: 'accounts', icon: '🏦', k: 'repAccounts' },
  { v: 'customers', icon: '👥', k: 'repCustomers' },
  { v: 'stock', icon: '📦', k: 'repStock' },
]

type Built = Pick<ReportDoc, 'stats' | 'tables' | 'bars'>

export default function Reports() {
  const { t, lang } = useI18n()
  const [rep, setRep] = useState<Rep>('company')
  const [range, setRange] = useState(monthRange())
  const [estId, setEstId] = useState<string>('')
  const needsPeriod = rep === 'full' || rep === 'equipment' || rep === 'company' || rep === 'accounts'
  const needsEst = rep === 'company' || rep === 'accounts'

  const ests = useLoad(loadEstablishments)
  const estList = ests.data ?? []
  const main = estList.find((e) => e.is_main)
  const curEst: Establishment | undefined = estList.find((e) => e.id === estId) ?? main
  const estName = (e?: Establishment) => (e ? e.name : '')

  const { data, loading } = useLoad<Built | null>(async () => {
    if (!curEst && needsEst) return null
    const txQ = () => supabase.from('transactions')
      .select('kind, amount, tx_date, equipment_id, account_id, to_account_id, establishment_id, to_establishment_id, custom_category, category:categories(name_ar,name_en,name_ur,icon)')
      .gte('tx_date', range.from).lte('tx_date', range.to)

    if (rep === 'full') {
      const d = await buildFullReport(range, t, lang)
      return { stats: d.stats, tables: d.tables }
    }

    if (rep === 'equipment') {
      const [eqs, txs, bks] = await Promise.all([
        loadEquipment(true), txQ().eq('establishment_id', main?.id ?? '').is('debt_id', null),
        supabase.from('bookings').select('equipment_id, meter_start, meter_end, status').gte('start_at', range.from).lte('start_at', range.to + 'T23:59:59'),
      ])
      const tx = must(txs) as unknown as Tx[]
      const bk = must(bks) as Booking[]
      const rows = [...eqs.map((e) => ({ id: e.id as string | null, name: '🚜 ' + e.name })), { id: null, name: '🏢 ' + t('general') }].map((e) => {
        const mine = tx.filter((x) => x.equipment_id === e.id && x.kind !== 'transfer')
        const inc = mine.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
        const exp = mine.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
        const hrs = e.id ? bk.filter((b) => b.equipment_id === e.id && b.meter_end != null && b.meter_start != null).reduce((s, b) => s + Number(b.meter_end) - Number(b.meter_start), 0) : null
        const jobs = e.id ? bk.filter((b) => b.equipment_id === e.id && b.status !== 'cancelled').length : null
        return [e.name, jobs, hrs == null ? null : Math.round(hrs * 10) / 10, inc, exp, inc - exp] as Cell[]
      }).filter((r) => r[3] || r[4] || r[1])
      const sum = (i: number) => rows.reduce((s, r) => s + Number(r[i] ?? 0), 0)
      return {
        stats: stats(sum(3), sum(4)),
        tables: [{ title: t('repEquipment'), icon: '🚜', head: [t('equipment'), t('bookings'), t('workHours'), t('income'), t('expense'), t('profit')], rows, foot: [t('total'), sum(1), sum(2), sum(3), sum(4), sum(5)], kinds: ['text', 'num', 'num', 'money', 'money', 'money'] }],
      }
    }

    if (rep === 'company' && !curEst!.is_main) {
      // father: expenses I paid and their repayments — a ledger, no profit
      const all = must(await supabase.from('transactions').select('id, kind, amount, tx_date, created_at, notes, custom_category, account:accounts!transactions_account_id_fkey(name), category:categories(name_ar,name_en,name_ur,icon)')
        .eq('establishment_id', curEst!.id).neq('kind', 'transfer').is('debt_id', null).order('tx_date').order('created_at')) as unknown as (Tx & { created_at: string })[]
      const book = ledger(all)
      const inP = all.filter((x) => x.tx_date >= range.from && x.tx_date <= range.to)
      const st = (id: string) => ({ settled: `✓ ${t('settled')}`, partial: t('partlySettled'), open: t('notSettled') })[book.status.get(id) ?? 'open']
      const exps = inP.filter((x) => x.kind === 'expense'), reps = inP.filter((x) => x.kind === 'income')
      const sumOf = (l: Tx[]) => l.reduce((s, x) => s + Number(x.amount), 0)
      return {
        stats: [
          { label: t('expensesPaid'), value: book.spent, tone: 'red', icon: '🧾' },
          { label: t('repaid'), value: book.repaid, tone: 'green', icon: '🤝' },
          { label: t('owedToMe'), value: book.owed, tone: 'violet', icon: '⏳' },
        ],
        tables: [
          { title: `${t('expense')} (${t('inPeriod')})`, icon: '🧾', head: [t('date'), t('category'), t('account'), t('status'), t('amount')],
            kinds: ['text', 'text', 'text', 'text', 'money'],
            rows: exps.map((x) => [fmtDate(x.tx_date, lang), [`${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}`, x.notes].filter(Boolean).join('\n'), x.account?.name ?? '', st(x.id), Number(x.amount)] as Cell[]),
            colTones: [null, null, null, null, 'red'], foot: [t('total'), '', '', '', sumOf(exps)] },
          { title: `${t('repayment')} (${t('inPeriod')})`, icon: '🤝', head: [t('date'), t('whoPaid'), t('account'), t('amount')],
            kinds: ['text', 'text', 'text', 'money'],
            rows: reps.map((x) => [fmtDate(x.tx_date, lang), [x.custom_category, x.notes].filter(Boolean).join('\n') || '—', x.account?.name ?? '', Number(x.amount)] as Cell[]),
            rowTones: reps.map(() => 'green' as const), foot: [t('total'), '', '', sumOf(reps)] },
        ],
      }
    }

    if (rep === 'company') {
      const tx =(must(await txQ().eq('establishment_id', curEst!.id).is('debt_id', null)) as unknown as Tx[]).filter((x) => x.kind !== 'transfer')
      const by = (k: 'income' | 'expense') => {
        const m = new Map<string, number>()
        tx.filter((x) => x.kind === k).forEach((x) => {
          const n = `${x.category?.icon ?? ''} ${txCategoryLabel(x, lang) || t(k)}`
          m.set(n, (m.get(n) ?? 0) + Number(x.amount))
        })
        return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v] as Cell[])
      }
      const months = new Map<string, [number, number]>()
      tx.forEach((x) => {
        const k = x.tx_date.slice(0, 7)
        const v = months.get(k) ?? [0, 0]
        if (x.kind === 'income') v[0] += Number(x.amount); else v[1] += Number(x.amount)
        months.set(k, v)
      })
      const inc = tx.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
      const exp = tx.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
      const incRows = by('income'), expRows = by('expense')
      const monthRows = [...months.entries()].sort().map(([m, [a, b]]) => [m, a, b, a - b] as Cell[])
      return {
        stats: stats(inc, exp),
        bars: [...months.entries()].sort().map(([m, v]) => ({ m: m.slice(2), inc: v[0], exp: v[1] })),
        tables: [
          { title: `${t('income')} — ${t('byCategory')}`, icon: '📈', head: [t('category'), t('amount')], rows: incRows, foot: [t('total'), inc], rowTones: incRows.map(() => 'green' as const) },
          { title: `${t('expense')} — ${t('byCategory')}`, icon: '📉', head: [t('category'), t('amount')], rows: expRows, foot: [t('total'), exp], rowTones: expRows.map(() => 'red' as const) },
          ...(monthRows.length > 1 ? [{ title: t('byMonth'), icon: '📅', head: [t('byMonth'), t('income'), t('expense'), t('net')], rows: monthRows, foot: [t('total'), inc, exp, inc - exp] } as ReportTable] : []),
        ],
      }
    }

    if (rep === 'accounts') {
      const [accsAll, txs] = await Promise.all([loadAccountsWithBalance(), txQ()])
      const accs = accsAll.filter((a) => a.establishment_id === curEst!.id)
      const tx = must(txs) as unknown as Tx[]
      const icon = { cash: '💵', card: '💳', bank: '🏦' } as const
      const rows = accs.map((a) => {
        const inn = tx.filter((x) => (x.kind === 'income' && x.account_id === a.id) || (x.kind === 'transfer' && x.to_account_id === a.id)).reduce((s, x) => s + Number(x.amount), 0)
        const out = tx.filter((x) => (x.kind === 'expense' || x.kind === 'transfer') && x.account_id === a.id).reduce((s, x) => s + Number(x.amount), 0)
        return [`${icon[a.type]} ${a.name}`, inn, out, Number(a.balance)] as Cell[]
      })
      const total = rows.reduce((s, r) => s + Number(r[3]), 0)
      return {
        stats: [{ label: t('balance'), value: total, tone: 'brand', icon: '💰' }],
        tables: [{ title: t('repAccounts'), icon: '🏦', head: [t('account'), `${t('income')} ⬇️`, `${t('expense')} ⬆️`, t('balance')], rows, foot: [t('total'), rows.reduce((s, r) => s + Number(r[1]), 0), rows.reduce((s, r) => s + Number(r[2]), 0), total] }],
      }
    }

    if (rep === 'customers') {
      const cs = must(await supabase.from('customer_balances').select('*').order('name')) as { name: string; phone: string | null; billed: number; paid: number }[]
      const rows = cs.map((c) => [`👤 ${c.name}`, c.phone, Number(c.billed), Number(c.paid), Number(c.billed) - Number(c.paid)] as Cell[])
        .filter((r) => Number(r[2]) || Number(r[3])).sort((a, b) => Number(b[4]) - Number(a[4]))
      const due = rows.reduce((s, r) => s + Number(r[4]), 0)
      return {
        stats: [{ label: t('remaining'), value: due, tone: 'red', icon: '🧾' }],
        tables: [{ title: t('repCustomers'), icon: '👥', head: [t('customer'), t('phone'), t('billed'), t('paid'), t('remaining')], rows, foot: [t('total'), '', rows.reduce((s, r) => s + Number(r[2]), 0), rows.reduce((s, r) => s + Number(r[3]), 0), due] }],
      }
    }

    const items = must(await supabase.from('inventory_items').select('*, unit:units(*)').eq('active', true).order('name')) as Item[]
    const rows = items.map((i) => [`📦 ${i.name}`, Number(i.qty), locName(i.unit, lang), Number(i.min_qty), i.cost_price != null ? Number(i.qty) * Number(i.cost_price) : null,
      Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty) ? `⚠️ ${t('lowStock')}` : '✅'] as Cell[])
    const value = rows.reduce((s, r) => s + Number(r[4] ?? 0), 0)
    return {
      stats: [{ label: t('costPrice'), value, tone: 'brand', icon: '📦' }],
      tables: [{ title: t('repStock'), icon: '📦', head: [t('item'), t('qty'), t('unit'), t('minQty'), t('costPrice'), t('status')], rows, foot: [t('total'), '', '', '', value, ''], kinds: ['text', 'num', 'text', 'num', 'money', 'text'] }],
    }

    function stats(inc: number, exp: number): ReportDoc['stats'] {
      return [
        { label: t('income'), value: inc, tone: 'green', icon: '📈' },
        { label: t('expense'), value: exp, tone: 'red', icon: '📉' },
        { label: t('net'), value: inc - exp, tone: inc - exp >= 0 ? 'brand' : 'red', icon: '💰' },
      ]
    }
  }, [rep, range.from, range.to, lang, curEst?.id])

  const repInfo = REPS.find((r) => r.v === rep)!
  const periodText = needsPeriod ? `${fmtDate(range.from, lang)} – ${fmtDate(range.to, lang)}` : fmtDate(new Date(), lang)
  const orgName = needsEst ? estName(curEst) : estName(main) || t('orgName')
  const doc: ReportDoc | null = data ? {
    org: orgName, title: rep === 'company' && curEst && !curEst.is_main ? t('ledgerTitle') : t(repInfo.k), icon: repInfo.icon, period: periodText,
    issued: `${t('issued')}: ${fmtDate(new Date(), lang)}`, currency: t('sar'),
    barLabels: [t('income'), t('expense')], ...data,
  } : null

  async function excel() {
    if (!doc) return
    try { await exportExcel(doc, `${rep}-report-${needsEst && !curEst?.is_main ? 'father' : 'alsheikh'}-${needsPeriod ? range.from : new Date().toISOString().slice(0, 10)}`, lang !== 'en') }
    catch (e) { toast(String(e), true) }
  }
  function share() {
    if (!doc) return
    const lines = [`*${doc.org}*`, `${doc.icon} ${doc.title}`, `📅 ${doc.period}`, '']
    doc.stats?.forEach((s) => lines.push(`${s.icon} ${s.label}: *${money(s.value)} ${doc.currency}*`))
    if (doc.stats?.length) lines.push('')
    doc.tables.forEach((tb) => {
      lines.push(`*${tb.icon ?? ''} ${tb.title ?? tb.head[0]}*`)
      tb.rows.forEach((r) => lines.push('▫️ ' + r.filter((c) => c !== null && c !== '').map((c) => (typeof c === 'number' ? money(c) : c)).join(' | ')))
      if (tb.foot) lines.push(`*${tb.foot.filter((c) => c !== '').map((c) => (typeof c === 'number' ? money(c) : c)).join(' | ')}*`)
      lines.push('')
    })
    shareWhatsApp(lines.join('\n'))
  }

  return (
    <div>
      <div className="print:hidden">
        <PageTitle>{t('reports')}</PageTitle>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-4">
          {REPS.map((r) => (
            <button key={r.v} onClick={() => setRep(r.v)}
              className={`rounded-2xl p-3 border-2 font-bold leading-tight ${rep === r.v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-200 bg-white'}`}>
              <div className="text-4xl mb-1">{r.icon}</div>{t(r.k)}
            </button>
          ))}
        </div>

        {needsEst && estList.length > 1 && (
          <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: `repeat(${estList.length}, minmax(0,1fr))` }}>
            {estList.map((e) => (
              <button key={e.id} onClick={() => setEstId(e.id)}
                className={`rounded-2xl p-3 border-2 font-extrabold text-lg ${curEst?.id === e.id ? (e.is_main ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-violet-600 bg-violet-50 text-violet-800') : 'border-stone-200 bg-white'}`}>
                {e.is_main ? '🏢' : '👴'} {e.is_main ? t('myEst') : e.name}
              </button>
            ))}
          </div>
        )}

        {needsPeriod && (
          <>
            <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
            <div className="flex gap-2 mb-4 overflow-x-auto">
              {[{ k: 'thisMonth', r: monthRange() }, { k: 'lastMonth', r: monthRange(-1) }, { k: 'thisYear', r: yearRange() }].map((p) => (
                <button key={p.k} onClick={() => setRange(p.r)} className="rounded-full bg-white border px-4 py-1.5 font-bold whitespace-nowrap">{t(p.k)}</button>
              ))}
            </div>
          </>
        )}

        <div className="grid grid-cols-3 gap-2 mb-5">
          <ExportBtn icon="🖨️" label={t('pdf')} cls="bg-stone-800 text-white" onClick={() => window.print()} disabled={!doc} />
          <ExportBtn icon="📊" label={t('excelFile')} cls="bg-emerald-700 text-white" onClick={excel} disabled={!doc} />
          <ExportBtn icon="💬" label={t('whatsapp')} cls="bg-green-500 text-white" onClick={share} disabled={!doc} />
        </div>

        {loading || !doc ? <Loading /> : (
          <>
            <h2 className="text-xl font-extrabold mb-3">{doc.icon} {doc.title} — {doc.org}</h2>
            {doc.stats && (
              <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: `repeat(${doc.stats.length}, minmax(0,1fr))` }}>
                {doc.stats.map((s, i) => <Stat key={i} icon={s.icon} label={s.label} tone={s.tone === 'violet' ? 'brand' : s.tone} value={<Money v={s.value} />} />)}
              </div>
            )}
            {doc.bars && doc.bars.length > 1 && <Bars data={doc.bars} />}
            {doc.tables.map((tb, i) => <ScreenTable key={i} tb={tb} />)}
          </>
        )}
      </div>
      <PrintReport doc={doc} />
    </div>
  )
}

function ExportBtn({ icon, label, cls, onClick, disabled }: { icon: string; label: string; cls: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={`rounded-2xl py-3 px-2 flex flex-col items-center gap-1 font-extrabold shadow-sm disabled:opacity-50 active:scale-95 transition-transform ${cls}`}>
      <span className="text-4xl leading-none">{icon}</span><span className="text-sm sm:text-base">{label}</span>
    </button>
  )
}

function fmtCell(c: Cell, _kind?: string): ReactNode {
  if (c == null || c === '') return '—'
  if (typeof c === 'number') return <span className={`num ${c < 0 ? 'text-rose-700' : ''}`}>{money(c)}</span>
  return c
}

function ScreenTable({ tb }: { tb: ReportTable }) {
  const { t } = useI18n()
  const tones = { green: 'text-emerald-700', red: 'text-rose-700', brand: '', violet: 'text-violet-700' }
  return (
    <div className="mb-5">
      {tb.title && <h3 className="text-lg font-extrabold mb-2">{tb.icon} {tb.title}</h3>}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-start">
          <thead className="bg-stone-800 text-white">
            <tr>{tb.head.map((h, i) => <th key={i} className="p-3 text-start font-extrabold whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>
            {tb.rows.length === 0 && <tr><td colSpan={tb.head.length} className="p-6 text-center text-stone-400">{t('nothing')}</td></tr>}
            {tb.rows.map((r, i) => (
              <tr key={i} className={i % 2 ? 'bg-stone-50' : ''}>
                {r.map((c, j) => {
                  const kind = colKind(tb, j, c)
                  const tone = tb.rowTones?.[i]
                  return <td key={j} className={`p-3 border-t border-stone-100 ${j === 0 ? 'font-bold' : ''} ${kind !== 'text' ? 'font-bold whitespace-nowrap' : ''} ${kind === 'money' && tone ? tones[tone] : ''}`}>{fmtCell(c, kind)}</td>
                })}
              </tr>
            ))}
          </tbody>
          {tb.foot && (
            <tfoot className="bg-brand-50 font-extrabold border-t-2 border-brand-600">
              <tr>{tb.foot.map((c, j) => <td key={j} className="p-3 whitespace-nowrap">{c === '' ? '' : fmtCell(c, colKind(tb, j, c))}</td>)}</tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}

function Bars({ data }: { data: { m: string; inc: number; exp: number }[] }) {
  const { t } = useI18n()
  const max = Math.max(1, ...data.flatMap((d) => [d.inc, d.exp]))
  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-4 mb-4">
      <div className="flex gap-4 text-sm font-bold mb-3">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" />{t('income')}</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-rose-500 inline-block" />{t('expense')}</span>
      </div>
      <div className="flex items-end gap-3 h-40 overflow-x-auto">
        {data.map((d) => (
          <div key={d.m} className="flex flex-col items-center min-w-12 h-full justify-end">
            <div className="flex items-end gap-1 h-full">
              <div title={money(d.inc)} className="w-4 bg-emerald-600 rounded-t" style={{ height: `${(d.inc / max) * 100}%` }} />
              <div title={money(d.exp)} className="w-4 bg-rose-500 rounded-t" style={{ height: `${(d.exp / max) * 100}%` }} />
            </div>
            <div className="text-xs text-stone-500 mt-1 num">{d.m}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

