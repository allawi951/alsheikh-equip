import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { allocatePayments, BOOKING_SELECT, mergeGroups, must, useLoad } from '../lib/data'
import { addDays, fmtDate, fmtTime, monthRange, startOfDay, ymd } from '../lib/format'
import { exportExcel } from '../lib/excel'
import type { Cell, ReportDoc } from '../lib/report'
import type { Booking } from '../lib/types'
import { Badge, Empty, Loading, Money, PeriodPicker, toast } from '../components/ui'
import { PrintReport } from '../components/PrintReport'
import { statusTone } from './Bookings'

type Show = 'upcoming' | 'unpaid' | 'done' | 'cancelled' | 'all'
type When = 'any' | 'today' | 'week' | 'month' | 'custom'
const workersOf = (b: Booking) => [...new Set((b.items ?? [b]).map((r) => r.worker?.name).filter(Boolean))].join('\n')
interface Row { b: Booking; paid: number; remaining: number }

/** Bookings as a filterable table, with PDF (print) and Excel export. */
export function BookingsTable({ onOpen, tick }: { onOpen: (b: Booking) => void; tick: number }) {
  const { t, lang } = useI18n()
  const [show, setShow] = useState<Show>('upcoming')
  const [when, setWhen] = useState<When>('any')
  const [range, setRange] = useState(monthRange())

  const { data, loading } = useLoad(async () => {
    const [bk, tx] = await Promise.all([
      supabase.from('bookings').select(BOOKING_SELECT).order('start_at').limit(3000),
      supabase.from('transactions').select('amount, booking_id, customer_id').eq('kind', 'income').or('customer_id.not.is.null,booking_id.not.is.null'),
    ])
    const all = must(bk) as Booking[]
    const live = all.filter((b) => b.status !== 'cancelled')
    const paid = allocatePayments(live, must(tx) as { amount: number; booking_id: string | null; customer_id: string | null }[])
    // one row per booking: machines of a multi-machine booking are shown together
    return mergeGroups(all).map((b): Row => {
      const rows = (b.items ?? [b]).filter((r) => r.status !== 'cancelled')
      const p = b.status === 'cancelled' ? 0 : rows.reduce((s, r) => s + (paid.get(r.id) ?? 0), 0)
      return { b, paid: p, remaining: b.status === 'cancelled' ? 0 : Math.max(0, Math.round((Number(b.total) - p) * 100) / 100) }
    })
  }, [tick])

  const span = useMemo((): [Date, Date] | null => {
    const today = startOfDay(new Date())
    if (when === 'today') return [today, addDays(today, 1)]
    if (when === 'week') return [today, addDays(today, 7)]
    if (when === 'month') { const m = monthRange(); return [new Date(m.from + 'T00:00'), addDays(new Date(m.to + 'T00:00'), 1)] }
    if (when === 'custom') return [new Date(range.from + 'T00:00'), addDays(new Date(range.to + 'T00:00'), 1)]
    return null
  }, [when, range.from, range.to])

  const rows = useMemo(() => {
    const now = new Date()
    const list = (data ?? []).filter(({ b, remaining }) => {
      if (show === 'upcoming' && !((b.status === 'booked' || b.status === 'in_progress') && new Date(b.end_at) >= now)) return false
      if (show === 'unpaid' && !(remaining > 0.009)) return false
      if (show === 'done' && b.status !== 'done') return false
      if (show === 'cancelled' && b.status !== 'cancelled') return false
      if (span && !(new Date(b.start_at) < span[1] && new Date(b.end_at) > span[0])) return false
      return true
    })
    return show === 'upcoming' ? list : [...list].reverse()
  }, [data, show, span])

  const sum = (k: 'total' | 'paid' | 'remaining') => rows.reduce((s, r) => s + (k === 'total' ? (r.b.status === 'cancelled' ? 0 : Number(r.b.total)) : r[k]), 0)
  const total = sum('total'), paid = sum('paid'), remaining = sum('remaining')

  const showOpts: { v: Show; label: string }[] = [
    { v: 'upcoming', label: `⏭️ ${t('upcomingAll')}` }, { v: 'unpaid', label: `💰 ${t('unpaid')}` },
    { v: 'done', label: `✅ ${t('finished')}` }, { v: 'cancelled', label: `🚫 ${t('cancelled')}` }, { v: 'all', label: `📋 ${t('all')}` },
  ]
  const whenOpts: { v: When; label: string }[] = [
    { v: 'any', label: t('anyDate') }, { v: 'today', label: t('today') }, { v: 'week', label: t('next7') },
    { v: 'month', label: t('thisMonth') }, { v: 'custom', label: `📅 ${t('pickDates')}` },
  ]
  const periodText = span ? `${fmtDate(span[0], lang)} – ${fmtDate(addDays(span[1], -1), lang)}` : t('anyDate')
  const when2 = (b: Booking) => {
    const same = ymd(new Date(b.start_at)) === ymd(new Date(b.end_at))
    return same ? `${fmtDate(b.start_at, lang)}\n${fmtTime(b.start_at, lang)} – ${fmtTime(b.end_at, lang)}` : `${fmtDate(b.start_at, lang)} →\n${fmtDate(b.end_at, lang)}`
  }

  const doc: ReportDoc = {
    org: t('orgName'), title: `${t('bookings')} — ${showOpts.find((o) => o.v === show)!.label.replace(/^\S+\s/, '')} (${rows.length})`, icon: '📅',
    period: periodText, issued: `${t('issued')}: ${fmtDate(new Date(), lang)}`, currency: t('sar'),
    stats: [
      { label: t('total'), value: total, tone: 'brand', icon: '🧾' },
      { label: t('paid'), value: paid, tone: 'green', icon: '✅' },
      { label: t('remaining'), value: remaining, tone: 'red', icon: '⏳' },
    ],
    tables: [{
      head: [t('date'), t('equipment'), t('customer'), t('worker'), t('status'), t('total'), t('paid'), t('remaining')],
      kinds: ['text', 'text', 'text', 'text', 'text', 'money', 'money', 'money'],
      rows: rows.map(({ b, paid: p, remaining: r }) => [
        when2(b), (b.items ?? [b]).map((r) => r.equipment?.name).join('\n'), [b.customer?.name, b.customer?.phone].filter(Boolean).join('\n'), workersOf(b),
        t(b.status), b.status === 'cancelled' ? 0 : Number(b.total), p, r,
      ] as Cell[]),
      colTones: [null, null, null, null, null, null, 'green', 'red'],
      foot: [t('total'), '', '', '', '', total, paid, remaining],
    }],
  }

  async function excel() {
    try { await exportExcel(doc, `bookings-${show}-${ymd()}`, lang !== 'en') } catch (e) { toast(String(e), true) }
  }

  const chip = (on: boolean) => `rounded-full px-3.5 py-2 font-bold whitespace-nowrap border-2 ${on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-stone-200 text-stone-700'}`
  return (
    <div>
      <div className="print:hidden">
        <div className="flex gap-2 overflow-x-auto pb-2 mb-1 -mx-1 px-1">
          {showOpts.map((o) => <button key={o.v} onClick={() => setShow(o.v)} className={chip(show === o.v)}>{o.label}</button>)}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2 mb-2 -mx-1 px-1">
          {whenOpts.map((o) => <button key={o.v} onClick={() => setWhen(o.v)} className={`${chip(when === o.v)} !py-1.5 text-sm`}>{o.label}</button>)}
        </div>
        {when === 'custom' && <PeriodPicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />}

        <div className="grid grid-cols-3 gap-2 mb-3 text-center">
          <div className="bg-white rounded-xl p-2 border"><div className="text-xs text-stone-500 font-bold">{t('total')} (<span className="num">{rows.length}</span>)</div><div className="font-extrabold"><Money v={total} /></div></div>
          <div className="bg-emerald-50 rounded-xl p-2 border border-emerald-200"><div className="text-xs text-stone-500 font-bold">{t('paid')}</div><div className="font-extrabold text-emerald-700"><Money v={paid} /></div></div>
          <div className="bg-rose-50 rounded-xl p-2 border border-rose-200"><div className="text-xs text-stone-500 font-bold">{t('remaining')}</div><div className="font-extrabold text-rose-700"><Money v={remaining} /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <button onClick={() => window.print()} disabled={!rows.length} className="rounded-2xl py-3 bg-stone-800 text-white font-extrabold flex items-center justify-center gap-2 disabled:opacity-40"><span className="text-2xl">🖨️</span>{t('pdf')}</button>
          <button onClick={excel} disabled={!rows.length} className="rounded-2xl py-3 bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-2 disabled:opacity-40"><span className="text-2xl">📊</span>{t('excelFile')}</button>
        </div>

        {loading ? <Loading /> : !rows.length ? <Empty text={t('noBookings')} /> : (
          <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
            <table className="w-full text-start border-collapse">
              <thead className="bg-stone-800 text-white text-sm">
                <tr>
                  <th className="p-2.5 text-start">{t('date')}</th>
                  <th className="p-2.5 text-start">{t('equipment')} / {t('customer')}</th>
                  <th className="p-2.5 text-start hidden md:table-cell">{t('worker')}</th>
                  <th className="p-2.5 text-start hidden md:table-cell">{t('status')}</th>
                  <th className="p-2.5 text-end hidden md:table-cell">{t('total')}</th>
                  <th className="p-2.5 text-end hidden md:table-cell">{t('paid')}</th>
                  <th className="p-2.5 text-end">{t('remaining')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ b, paid: p, remaining: r }, i) => (
                  <tr key={b.id} onClick={() => onOpen(b)} className={`cursor-pointer border-t border-stone-100 active:bg-amber-50 ${i % 2 ? 'bg-stone-50' : ''} ${b.status === 'cancelled' ? 'opacity-50' : ''}`}>
                    <td className="p-2.5 align-top whitespace-nowrap">
                      <div className="font-bold">{fmtDate(b.start_at, lang)}</div>
                      <div className="text-xs text-stone-500">{fmtTime(b.start_at, lang)}</div>
                      <div className="md:hidden mt-1"><Badge tone={statusTone[b.status]}>{t(b.status)}</Badge></div>
                    </td>
                    <td className="p-2.5 align-top min-w-0">
                      <div className="font-extrabold">🚜 {b.equipment?.name}</div>
                      <div className="text-stone-600 text-sm">👤 {b.customer?.name ?? '—'}</div>
                      <div className="md:hidden text-xs text-stone-500 mt-0.5">{t('total')}: <Money v={b.total} /></div>
                    </td>
                    <td className="p-2.5 align-top hidden md:table-cell">{workersOf(b) || '—'}</td>
                    <td className="p-2.5 align-top hidden md:table-cell"><Badge tone={statusTone[b.status]}>{t(b.status)}</Badge></td>
                    <td className="p-2.5 align-top text-end hidden md:table-cell font-bold"><Money v={b.total} /></td>
                    <td className="p-2.5 align-top text-end hidden md:table-cell text-emerald-700 font-bold"><Money v={p} /></td>
                    <td className="p-2.5 align-top text-end whitespace-nowrap">
                      {b.status === 'cancelled' ? '—' : r > 0 ? <span className="font-extrabold text-rose-700"><Money v={r} /></span> : <span className="text-emerald-600 font-extrabold">✓ {t('paidFull')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-amber-50 border-t-2 border-amber-600 font-extrabold">
                <tr>
                  <td className="p-2.5" colSpan={2}>{t('total')} (<span className="num">{rows.length}</span>)</td>
                  <td className="hidden md:table-cell" colSpan={2}></td>
                  <td className="p-2.5 text-end hidden md:table-cell"><Money v={total} /></td>
                  <td className="p-2.5 text-end hidden md:table-cell text-emerald-700"><Money v={paid} /></td>
                  <td className="p-2.5 text-end text-rose-700 whitespace-nowrap"><Money v={remaining} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      <PrintReport doc={rows.length ? doc : null} />
    </div>
  )
}
