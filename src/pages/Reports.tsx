import { useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { locName, useI18n } from '../lib/i18n'
import { loadAccountsWithBalance, loadEquipment, must, useLoad } from '../lib/data'
import { downloadCSV, fmtDate, money, monthRange, qtyFmt, shareWhatsApp, yearRange } from '../lib/format'
import type { Booking, Item, Tx } from '../lib/types'
import { Button, Loading, Money, PageTitle, PeriodPicker, Stat } from '../components/ui'

type Rep = 'equipment' | 'company' | 'accounts' | 'customers' | 'stock'
const REPS: { v: Rep; icon: string; k: string }[] = [
  { v: 'equipment', icon: '🚜', k: 'repEquipment' },
  { v: 'company', icon: '🏢', k: 'repCompany' },
  { v: 'accounts', icon: '🏦', k: 'repAccounts' },
  { v: 'customers', icon: '👥', k: 'repCustomers' },
  { v: 'stock', icon: '📦', k: 'repStock' },
]

type Cell = string | number | null | undefined
interface Table { head: string[]; rows: Cell[][]; foot?: Cell[] }

export default function Reports() {
  const { t, lang } = useI18n()
  const [rep, setRep] = useState<Rep>('equipment')
  const [range, setRange] = useState(monthRange())
  const needsPeriod = rep === 'equipment' || rep === 'company' || rep === 'accounts'

  const { data, loading } = useLoad(async () => {
    const txQ = () => supabase.from('transactions').select('kind, amount, tx_date, equipment_id, account_id, to_account_id, category:categories(name_ar,name_en,name_ur,icon)')
      .gte('tx_date', range.from).lte('tx_date', range.to)
    if (rep === 'equipment') {
      const [eqs, txs, bks] = await Promise.all([
        loadEquipment(true), txQ(),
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
      return { tables: [{ head: [t('equipment'), t('bookings'), t('workHours'), t('income'), t('expense'), t('profit')], rows, foot: [t('total'), sum(1), sum(2), sum(3), sum(4), sum(5)] }] as Table[], stats: [sum(3), sum(4)] }
    }
    if (rep === 'company') {
      const tx = (must(await txQ()) as unknown as Tx[]).filter((x) => x.kind !== 'transfer')
      const by = (k: 'income' | 'expense') => {
        const m = new Map<string, number>()
        tx.filter((x) => x.kind === k).forEach((x) => {
          const n = `${x.category?.icon ?? ''} ${locName(x.category, lang) || t(k)}`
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
      const incRows = by('income'); const expRows = by('expense')
      return {
        stats: [inc, exp],
        tables: [
          { head: [t('byMonth'), t('income'), t('expense'), t('net')], rows: [...months.entries()].sort().map(([m, [a, b]]) => [m, a, b, a - b]) },
          { head: [`${t('income')} — ${t('byCategory')}`, t('amount')], rows: incRows, foot: [t('total'), inc] },
          { head: [`${t('expense')} — ${t('byCategory')}`, t('amount')], rows: expRows, foot: [t('total'), exp] },
        ] as Table[],
        bars: [...months.entries()].sort().map(([m, v]) => ({ m, inc: v[0], exp: v[1] })),
      }
    }
    if (rep === 'accounts') {
      const [accs, txs] = await Promise.all([loadAccountsWithBalance(), txQ()])
      const tx = must(txs) as unknown as Tx[]
      const rows = accs.map((a) => {
        const inn = tx.filter((x) => (x.kind === 'income' && x.account_id === a.id) || (x.kind === 'transfer' && x.to_account_id === a.id)).reduce((s, x) => s + Number(x.amount), 0)
        const out = tx.filter((x) => (x.kind === 'expense' || x.kind === 'transfer') && x.account_id === a.id).reduce((s, x) => s + Number(x.amount), 0)
        return [a.name, inn, out, Number(a.balance)] as Cell[]
      })
      return { tables: [{ head: [t('account'), t('income'), t('expense'), t('balance')], rows, foot: [t('total'), '', '', rows.reduce((s, r) => s + Number(r[3]), 0)] }] as Table[] }
    }
    if (rep === 'customers') {
      const cs = must(await supabase.from('customer_balances').select('*').order('name')) as { name: string; phone: string | null; billed: number; paid: number }[]
      const rows = cs.map((c) => [c.name, c.phone, Number(c.billed), Number(c.paid), Number(c.billed) - Number(c.paid)] as Cell[]).filter((r) => Number(r[2]) || Number(r[3]))
        .sort((a, b) => Number(b[4]) - Number(a[4]))
      return { tables: [{ head: [t('customer'), t('phone'), t('billed'), t('paid'), t('remaining')], rows, foot: [t('total'), '', rows.reduce((s, r) => s + Number(r[2]), 0), rows.reduce((s, r) => s + Number(r[3]), 0), rows.reduce((s, r) => s + Number(r[4]), 0)] }] as Table[] }
    }
    const items = must(await supabase.from('inventory_items').select('*, unit:units(*)').eq('active', true).order('name')) as Item[]
    const rows = items.map((i) => [i.name, qtyFmt(i.qty), locName(i.unit, lang), qtyFmt(i.min_qty), i.cost_price != null ? Number(i.qty) * Number(i.cost_price) : null,
      Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty) ? '⚠️ ' + t('lowStock') : ''] as Cell[])
    return { tables: [{ head: [t('item'), t('qty'), t('unit'), t('minQty'), t('costPrice'), t('status')], rows, foot: [t('total'), '', '', '', rows.reduce((s, r) => s + Number(r[4] ?? 0), 0), ''] }] as Table[] }
  }, [rep, range.from, range.to, lang])

  const title = t(REPS.find((r) => r.v === rep)!.k)
  const periodText = needsPeriod ? `${fmtDate(range.from, lang)} – ${fmtDate(range.to, lang)}` : fmtDate(new Date(), lang)

  function exportCsv() {
    if (!data) return
    const rows: Cell[][] = [[title, periodText], []]
    data.tables.forEach((tb) => { rows.push(tb.head, ...tb.rows); if (tb.foot) rows.push(tb.foot); rows.push([]) })
    downloadCSV(`${rep}_${range.from}_${range.to}`, rows)
  }
  function share() {
    if (!data) return
    const lines = [`*${t('orgName')}*`, `${title} — ${periodText}`, '']
    data.tables.forEach((tb) => {
      lines.push(`*${tb.head[0]}*`)
      tb.rows.forEach((r) => lines.push(r.filter((c) => c !== null && c !== '').map((c) => (typeof c === 'number' ? money(c) : c)).join(' | ')))
      if (tb.foot) lines.push(`*${tb.foot.filter((c) => c !== '').map((c) => (typeof c === 'number' ? money(c) : c)).join(' | ')}*`)
      lines.push('')
    })
    shareWhatsApp(lines.join('\n'))
  }

  return (
    <div>
      <PageTitle>{t('reports')}</PageTitle>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-4 no-print">
        {REPS.map((r) => (
          <button key={r.v} onClick={() => setRep(r.v)}
            className={`rounded-2xl p-3 border-2 font-bold text-sm leading-tight ${rep === r.v ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-200 bg-white'}`}>
            <div className="text-3xl">{r.icon}</div>{t(r.k)}
          </button>
        ))}
      </div>
      {needsPeriod && (
        <div className="no-print">
          <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
          <div className="flex gap-2 mb-4 overflow-x-auto">
            {[{ k: 'thisMonth', r: monthRange() }, { k: 'lastMonth', r: monthRange(-1) }, { k: 'thisYear', r: yearRange() }].map((p) => (
              <button key={p.k} onClick={() => setRange(p.r)} className="rounded-full bg-white border px-3 py-1 text-sm font-bold whitespace-nowrap">{t(p.k)}</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 mb-4 no-print">
        <Button variant="light" onClick={() => window.print()}>🖨️ {t('print')}</Button>
        <Button variant="light" onClick={exportCsv}>⬇️ {t('excel')}</Button>
        <Button variant="light" onClick={share}>💬 {t('whatsapp')}</Button>
      </div>

      <div className="print-full">
        <div className="hidden print:block mb-4">
          <h1 className="text-2xl font-extrabold">{t('orgName')}</h1>
          <div className="text-lg">{title} — {periodText}</div>
        </div>
        {loading || !data ? <Loading /> : (
          <>
            {'stats' in data && data.stats && (
              <div className="grid grid-cols-3 gap-2 mb-4">
                <Stat label={t('income')} tone="green" value={<Money v={data.stats[0]} />} />
                <Stat label={t('expense')} tone="red" value={<Money v={data.stats[1]} />} />
                <Stat label={t('net')} tone={data.stats[0] - data.stats[1] >= 0 ? 'brand' : 'red'} value={<Money v={data.stats[0] - data.stats[1]} />} />
              </div>
            )}
            {'bars' in data && data.bars && data.bars.length > 0 && <Bars data={data.bars} />}
            {data.tables.map((tb, i) => <ReportTable key={i} tb={tb} />)}
          </>
        )}
      </div>
    </div>
  )
}

function fmtCell(c: Cell): ReactNode {
  if (c == null || c === '') return '—'
  if (typeof c === 'number') return <span className={`num ${c < 0 ? 'text-rose-700' : ''}`}>{money(c)}</span>
  return c
}

function ReportTable({ tb }: { tb: Table }) {
  const { t } = useI18n()
  return (
    <div className="bg-white rounded-2xl border border-stone-200 mb-4 overflow-x-auto">
      <table className="w-full text-start">
        <thead className="bg-stone-100">
          <tr>{tb.head.map((h, i) => <th key={i} className="p-3 text-start font-extrabold whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody>
          {tb.rows.length === 0 && <tr><td colSpan={tb.head.length} className="p-6 text-center text-stone-400">{t('nothing')}</td></tr>}
          {tb.rows.map((r, i) => <tr key={i} className="border-t border-stone-100">{r.map((c, j) => <td key={j} className={`p-3 ${j === 0 ? 'font-bold' : ''}`}>{fmtCell(c)}</td>)}</tr>)}
        </tbody>
        {tb.foot && (
          <tfoot className="bg-brand-50 font-extrabold">
            <tr>{tb.foot.map((c, j) => <td key={j} className="p-3">{c === '' ? '' : fmtCell(c)}</td>)}</tr>
          </tfoot>
        )}
      </table>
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
            <div className="text-xs text-stone-500 mt-1 num">{d.m.slice(2)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
