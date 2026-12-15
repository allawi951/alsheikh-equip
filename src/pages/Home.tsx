import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { BOOKING_SELECT, ledger, loadEstablishments, loadOpenBookings, mergeGroups, must, useLoad } from '../lib/data'
import { addDays, fmtDate, monthRange, qtyFmt, startOfDay, ymd } from '../lib/format'
import type { Booking, Equipment, Item } from '../lib/types'
import { Button, Card, Empty, Loading, Money, Stat } from '../components/ui'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { BookingCard, BookingDetail } from './Bookings'
import { DailyReportSheet } from '../components/DailyReport'

export default function Home() {
  const { t, lang } = useI18n()
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [detail, setDetail] = useState<Booking | null>(null)
  const [allOpen, setAllOpen] = useState(false)
  const [report, setReport] = useState(false)

  const { data, loading, reload } = useLoad(async () => {
    const m = monthRange()
    const today = startOfDay(new Date())
    const [txs, bookings, eqs, items, owed, ests] = await Promise.all([
      supabase.from('transactions').select('kind, amount, tx_date, establishment_id').gte('tx_date', m.from).lte('tx_date', m.to).neq('kind', 'transfer').is('debt_id', null),
      supabase.from('bookings').select(BOOKING_SELECT).neq('status', 'cancelled')
        .lt('start_at', addDays(today, 1).toISOString()).gt('end_at', today.toISOString()).order('start_at'),
      supabase.from('equipment').select('*').eq('active', true),
      supabase.from('inventory_items').select('*, unit:units(*)').eq('active', true),
      loadOpenBookings(),
      loadEstablishments(),
    ])
    const all = must(txs) as { kind: string; amount: number; tx_date: string; establishment_id: string }[]
    const mainId = ests.find((e) => e.is_main)?.id
    const list = all.filter((x) => x.establishment_id === mainId)
    const sum = (k: string, pred: (d: string) => boolean = () => true) =>
      list.filter((x) => x.kind === k && pred(x.tx_date)).reduce((s, x) => s + Number(x.amount), 0)
    const others = await Promise.all(ests.filter((e) => !e.is_main).map(async (e) => {
      const exp = all.filter((x) => x.establishment_id === e.id && x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
      const book = ledger(must(await supabase.from('transactions').select('id, kind, amount, tx_date, created_at').eq('establishment_id', e.id).neq('kind', 'transfer').is('debt_id', null)) as { id: string; kind: string; amount: number; tx_date: string; created_at: string }[])
      return { ...e, exp, owed: book.owed }
    }))
    const td = ymd()
    const now = new Date()
    const bk = must(bookings) as Booking[]
    const eq = must(eqs) as Equipment[]
    const busy = new Set(bk.filter((b) => b.status === 'in_progress' || (new Date(b.start_at) <= now && new Date(b.end_at) > now && b.status === 'booked')).map((b) => b.equipment_id))
    const low = (must(items) as Item[]).filter((i) => Number(i.qty) <= Number(i.min_qty) && Number(i.min_qty) > 0)
    const open = owed
    return {
      incToday: sum('income', (d) => d === td), inc: sum('income'), exp: sum('expense'),
      bookings: mergeGroups(bk), eqTotal: eq.length, eqFree: eq.filter((e) => e.status === 'available' && !busy.has(e.id)).length,
      maint: eq.filter((e) => e.status === 'maintenance'), low, open, others,
    }
  })

  if (loading || !data) return <Loading />
  const profit = data.inc - data.exp
  const openTotal = data.open.reduce((s, x) => s + x.remaining, 0)
  const openShown = allOpen ? data.open : data.open.slice(0, 8)

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Button big variant="green" className="!py-6 !text-2xl" onClick={() => setTx({ kind: 'income' })}>➕ {t('addIncome')}</Button>
        <Button big variant="red" className="!py-6 !text-2xl" onClick={() => setTx({ kind: 'expense' })}>➖ {t('addExpense')}</Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat icon="📥" label={t('incomeToday')} tone="green" value={<Money v={data.incToday} />} />
        <Stat icon="📈" label={t('incomeMonth')} tone="green" value={<Money v={data.inc} />} />
        <Stat icon="📉" label={t('expenseMonth')} tone="red" value={<Money v={data.exp} />} />
        <Stat icon="💰" label={t('profitMonth')} tone={profit >= 0 ? 'brand' : 'red'} value={<Money v={profit} />} />
      </div>

      <button onClick={() => setReport(true)} className="w-full mb-6 rounded-2xl bg-green-600 text-white py-4 font-extrabold text-lg flex items-center justify-center gap-2 shadow-sm active:opacity-80">
        <span className="text-2xl">📤</span>{t('dailyReportBtn')}
      </button>

      {data.open.length > 0 && (
        <section className="mb-6">
          <div className="flex justify-between items-center mb-2 gap-2">
            <h2 className="text-xl font-extrabold">💰 {t('pendingAmounts')}</h2>
            <span className="text-xl font-extrabold text-rose-700 whitespace-nowrap"><Money v={openTotal} /></span>
          </div>
          <div className="space-y-2">
            {openShown.map(({ b, remaining }) => (
              <Card key={b.id} onClick={() => setDetail(b)} className="!p-3 border-s-8 border-s-rose-500 flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <div className="font-extrabold text-lg truncate">👤 {b.customer?.name ?? '—'}</div>
                  <div className="text-stone-500 text-sm truncate">🚜 {b.equipment?.name} · {fmtDate(b.start_at, lang)}</div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs text-stone-500 font-bold">{t('remaining')}</div>
                  <div className="text-xl font-extrabold text-rose-700"><Money v={remaining} /></div>
                </div>
              </Card>
            ))}
          </div>
          {data.open.length > 8 && (
            <button onClick={() => setAllOpen(!allOpen)} className="w-full mt-2 py-2 font-bold text-brand-700">
              {allOpen ? t('showLess') : `${t('showAll')} (${data.open.length})`}
            </button>
          )}
        </section>
      )}

      {data.others.map((e) => (
        <Link key={e.id} to={`/finance?est=${e.id}`}>
          <Card className="mb-4 !bg-violet-50 !border-violet-200">
            <div className="font-extrabold text-violet-800 mb-2">👴 {e.name}</div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div><div className="text-xs text-stone-500 font-bold">{t('expenseMonth')}</div><div className="font-extrabold text-rose-700"><Money v={e.exp} /></div></div>
              <div><div className="text-xs text-stone-500 font-bold">⏳ {t('owedToMe')}</div><div className="font-extrabold text-violet-800 text-xl"><Money v={e.owed} /></div></div>
            </div>
          </Card>
        </Link>
      ))}

      <Link to="/equipment">
        <Card className="mb-6 flex items-center justify-between">
          <span className="font-bold text-lg">🚜 {t('availableNow')}</span>
          <span className="text-3xl font-extrabold text-emerald-700"><span className="num">{data.eqFree}</span><span className="text-lg text-stone-400"> / <span className="num">{data.eqTotal}</span></span></span>
        </Card>
      </Link>

      {(data.low.length > 0 || data.maint.length > 0) && (
        <section className="mb-6">
          <h2 className="text-xl font-extrabold mb-2">⚠️ {t('alerts')}</h2>
          <div className="space-y-2">
            {data.low.map((i) => (
              <Link key={i.id} to="/inventory"><Card className="!py-3 bg-amber-50 border-amber-200 mb-2">
                📦 {t('lowStock')}: <b>{i.name}</b> — <span className="num">{qtyFmt(i.qty)}</span> {lang === 'en' ? i.unit?.name_en : lang === 'ur' ? i.unit?.name_ur : i.unit?.name_ar}
              </Card></Link>
            ))}
            {data.maint.map((e) => (
              <Link key={e.id} to={`/equipment/${e.id}`}><Card className="!py-3 bg-sky-50 border-sky-200 mb-2">🔧 {e.name} — {t('maintenance')}</Card></Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="flex justify-between items-center mb-2">
          <h2 className="text-xl font-extrabold">📅 {t('bookingsToday')}</h2>
          <Link to="/bookings" className="text-brand-700 font-bold">{t('all')}</Link>
        </div>
        {data.bookings.length === 0 ? <Empty text={t('noBookings')} /> : (
          <div className="space-y-3">{data.bookings.map((b) => <BookingCard key={b.id} b={b} onClick={() => setDetail(b)} />)}</div>
        )}
      </section>

      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reload} />
      <DailyReportSheet open={report} onClose={() => setReport(false)} />
      <BookingDetail b={detail} onClose={() => setDetail(null)} onChanged={reload} />
    </div>
  )
}
