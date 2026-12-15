// Short WhatsApp text: everything entered on a day (bookings, income, expenses, transfers, debts),
// then a separate summary of the whole establishment for that date.
import { supabase } from './supabase'
import { allocatePayments, BOOKING_SELECT, loadEstablishments, loadOpenBookings, mergeGroups, must } from './data'
import { addDays, fmtDate, money, startOfDay, ymd } from './format'
import type { Booking, Debt, Tx } from './types'
import { TX_SELECT, txCategoryLabel } from '../components/TxList'

const sar = (n: number) => `${money(n)} ر.س`
const accOf = (name?: string | null) => (name ? ` · 💳 ${name}` : '')

export async function buildDailyReport(day: Date) {
  const from = startOfDay(day), to = addDays(from, 1)
  const d = ymd(from)
  const ests = await loadEstablishments()
  const main = ests.find((e) => e.is_main)
  const fatherName = Object.fromEntries(ests.filter((e) => !e.is_main).map((e) => [e.id, e.name]))

  const [bkNew, allBk, pays, txNew, debtsNew, dayTx, open] = await Promise.all([
    supabase.from('bookings').select(BOOKING_SELECT).gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at'),
    supabase.from('bookings').select('id, customer_id, total, start_at, group_id').neq('status', 'cancelled'),
    supabase.from('transactions').select('amount, booking_id, customer_id').eq('kind', 'income').or('customer_id.not.is.null,booking_id.not.is.null'),
    supabase.from('transactions').select(TX_SELECT).gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at'),
    supabase.from('debts').select('*').gte('created_at', from.toISOString()).lt('created_at', to.toISOString()),
    supabase.from('transactions').select('kind, amount').eq('tx_date', d).eq('establishment_id', main?.id ?? '').neq('kind', 'transfer').is('debt_id', null),
    loadOpenBookings(),
  ])
  const paid = allocatePayments(must(allBk) as Booking[], must(pays) as { amount: number; booking_id: string | null; customer_id: string | null }[])
  const bookings = mergeGroups(must(bkNew) as Booking[])
  const txs = must(txNew) as Tx[]
  const debts = (debtsNew.data ?? []) as Debt[]
  const now = new Date()

  const out: string[] = []
  const weekday = from.toLocaleDateString('ar-SA-u-nu-latn-ca-gregory', { weekday: 'long' })
  out.push('📋 *تقرير مدخلات اليوم*', `${weekday} ${fmtDate(from, 'ar')}`, '')

  const empty = !bookings.length && !txs.length && !debts.length
  if (empty) out.push('لا توجد مدخلات في هذا اليوم.', '')

  if (bookings.length) {
    out.push(`📅 *الحجوزات (${bookings.length})*`)
    bookings.forEach((b, i) => {
      const rows = (b.items ?? [b]).filter((r) => r.status !== 'cancelled' || b.status === 'cancelled')
      const p = rows.reduce((s, r) => s + (paid.get(r.id) ?? 0), 0)
      const total = Number(b.total)
      const when = new Date(b.end_at) < now ? 'سابق' : 'قادم'
      const state = b.status === 'cancelled' ? '🚫 ملغي'
        : total <= 0 ? 'بدون سعر'
        : p >= total - 0.009 ? '✅ مدفوع بالكامل'
        : p > 0 ? `🟡 مدفوع ${sar(p)} — باقي ${sar(total - p)}`
        : '⚠️ غير مدفوع'
      out.push(`${i + 1}) ${b.customer?.name ?? 'بدون عميل'} — ${rows.map((r) => r.equipment?.name).join(' + ')}`)
      out.push(`   📆 ${fmtDate(b.start_at, 'ar')} (${when}) · ${sar(total)}`)
      out.push(`   ${state}`)
    })
    out.push('')
  }

  const line = (x: Tx) => {
    const parts = [sar(Number(x.amount)), txCategoryLabel(x, 'ar') || (x.kind === 'income' ? 'دخل' : 'مصروف')]
    if (x.customer?.name) parts.push(x.customer.name)
    if (x.equipment?.name) parts.push(`🚜 ${x.equipment.name}`)
    if (fatherName[x.establishment_id]) parts.push(`👴 ${fatherName[x.establishment_id]}`)
    if (x.booking_id && !x.customer?.name) parts.push('دفعة حجز')
    return `• ${parts.join(' — ')}${accOf(x.account?.name)}${x.notes ? ` · ${x.notes}` : ''}`
  }
  const ops = txs.filter((x) => !x.debt_id), debtTx = txs.filter((x) => x.debt_id)
  const inc = ops.filter((x) => x.kind === 'income'), exp = ops.filter((x) => x.kind === 'expense'), trf = ops.filter((x) => x.kind === 'transfer')
  const sum = (l: Tx[]) => l.reduce((s, x) => s + Number(x.amount), 0)
  if (inc.length) { out.push(`📥 *الإيرادات (${inc.length}) — ${sar(sum(inc))}*`, ...inc.map(line), '') }
  if (exp.length) { out.push(`📤 *المصروفات (${exp.length}) — ${sar(sum(exp))}*`, ...exp.map(line), '') }
  if (trf.length) {
    out.push(`🔁 *التحويلات (${trf.length})*`, ...trf.map((x) => `• ${sar(Number(x.amount))} — ${x.account?.name ?? ''} ← ${x.to_account?.name ?? ''}${x.notes ? ` · ${x.notes}` : ''}`), '')
  }
  // loans/advances: their money movements, plus new debts recorded without one (old debts)
  const noMove = debts.filter((x) => !debtTx.some((m) => m.debt_id === x.id))
  if (debtTx.length || noMove.length) {
    out.push(`📒 *ديون وقروض (${debtTx.length + noMove.length})*`)
    debtTx.forEach((x) => out.push(`• ${sar(Number(x.amount))} — ${x.custom_category ?? ''}${x.kind === 'expense' ? ' (طلع)' : ' (دخل)'}${accOf(x.account?.name)}`))
    noMove.forEach((x) => out.push(`• ${sar(Number(x.amount))} — دين ${x.direction === 'payable' ? 'علينا' : 'لنا'} — ${x.party}${x.title ? ` (${x.title})` : ''} (تسجيل فقط)`))
    out.push('')
  }

  const dInc = (must(dayTx) as { kind: string; amount: number }[]).filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const dExp = (must(dayTx) as { kind: string; amount: number }[]).filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount), 0)
  const openTotal = open.reduce((s, x) => s + x.remaining, 0)
  out.push('━━━━━━━━━━━━')
  out.push(`📊 *ملخص المؤسسة — ${fmtDate(from, 'ar')}*`)
  out.push(`📥 إيرادات اليوم: ${sar(dInc)}`)
  out.push(`📤 مصروفات اليوم: ${sar(dExp)}`)
  out.push(`💰 صافي اليوم: ${sar(dInc - dExp)}`)
  out.push(`⏳ المبالغ المعلقة عند العملاء: ${sar(openTotal)}${open.length ? ` (${open.length} حجز)` : ''}`)
  return out.join('\n')
}
