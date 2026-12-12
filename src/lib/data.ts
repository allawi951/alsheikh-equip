import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { DEFAULT_MSG, type MsgSettings } from './whatsapp'
import type { Account, Booking, Category, Customer, Equipment, Establishment, Profile, Unit } from './types'

/** Tiny data hook: runs `fn`, re-runs when deps change, exposes reload(). */
export function useLoad<T>(fn: () => PromiseLike<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((x) => x + 1), [])
  useEffect(() => {
    let alive = true
    setLoading(true)
    Promise.resolve(fn()).then((d) => { if (alive) { setData(d); setLoading(false) } })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { data, loading, reload }
}

/** Throws on supabase error so callers can show one message. */
export function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export const loadEquipment = async (all = false) => {
  let q = supabase.from('equipment').select('*').order('name')
  if (!all) q = q.eq('active', true)
  return must(await q) as Equipment[]
}
export const loadCustomers = async () => must(await supabase.from('customers').select('*').order('name')) as Customer[]
export const loadStaffCustomers = async () => must(await supabase.rpc('staff_customers')) as Customer[]
export const loadCategories = async () =>
  must(await supabase.from('categories').select('*').eq('active', true).order('sort')) as Category[]
export const loadUnits = async () => must(await supabase.from('units').select('*').order('name_ar')) as Unit[]
const typeOrder = { cash: 0, card: 1, bank: 2 } as const
export const loadAccountsWithBalance = async () =>
  (must(await supabase.from('account_balances').select('*').order('name')) as Account[])
    .sort((a, b) => typeOrder[a.type] - typeOrder[b.type])
export const loadStaffAccounts = async () => must(await supabase.rpc('staff_accounts')) as Account[]
export const loadStaff = async () => must(await supabase.from('profiles').select('*').order('role').order('name')) as Profile[]

export function errText(e: unknown, t: (k: string) => string) {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
  if (m.includes('bookings_no_overlap')) return t('overlap')
  if (m.includes('bookings_time_ok')) return t('endBeforeStart')
  if (m.includes('profiles_phone_key') || m.includes('users_email') || m.includes('duplicate key')) return t('phoneUsed')
  if (m.includes('bad_phone')) return t('badPhone')
  if (m.includes('bad_pin')) return t('badPin')
  if (m.includes('foreign key')) return t('inUse')
  return `${t('error')}: ${m}`
}

export const loadEstablishments = async () =>
  must(await supabase.from('establishments').select('*').order('sort')) as Establishment[]

/** True for the "other income / other expense" categories that need a typed label. */
export const isOtherCategory = (c: { name_en: string } | null | undefined) => !!c && /\bother\b/i.test(c.name_en)

/** Accounts of the main establishment only (bookings, stock sales and purchases belong to it). */
export const loadMainAccounts = async () => {
  const [a, e] = await Promise.all([loadStaffAccounts(), loadEstablishments()])
  const main = e.find((x) => x.is_main)?.id
  return a.filter((x) => x.establishment_id === main)
}

export const BOOKING_SELECT = '*, equipment:equipment(name), customer:customers(name, phone), worker:profiles!bookings_worker_id_fkey(name, phone, urdu_script)'

type Pay = { amount: number; booking_id: string | null; customer_id: string | null }

/**
 * Paid amount per booking. Payments linked to a booking count for it; payments a customer made
 * without a booking (and any overpayment on a booking) go to that customer's oldest unpaid bookings first,
 * so the sum matches the customer's balance.
 */
export function allocatePayments(bookings: Booking[], pays: Pay[]) {
  const paid = new Map<string, number>()
  const pool = new Map<string, number>()
  const byId = new Map(bookings.map((b) => [b.id, b]))
  for (const p of pays) {
    const b = p.booking_id ? byId.get(p.booking_id) : undefined
    if (b) paid.set(b.id, (paid.get(b.id) ?? 0) + Number(p.amount))
    else if (p.customer_id && !p.booking_id) pool.set(p.customer_id, (pool.get(p.customer_id) ?? 0) + Number(p.amount))
  }
  for (const b of bookings) {
    let over = (paid.get(b.id) ?? 0) - Number(b.total)
    if (over <= 0) continue
    // a payment on one machine of a multi-machine booking covers its other machines first
    if (b.group_id) {
      for (const sib of bookings) {
        if (over <= 0.0001) break
        if (sib.id === b.id || sib.group_id !== b.group_id) continue
        const room = Number(sib.total) - (paid.get(sib.id) ?? 0)
        if (room <= 0) continue
        const take = Math.min(room, over)
        paid.set(sib.id, (paid.get(sib.id) ?? 0) + take); paid.set(b.id, (paid.get(b.id) ?? 0) - take); over -= take
      }
    }
    if (over > 0 && b.customer_id) { paid.set(b.id, Number(b.total)); pool.set(b.customer_id, (pool.get(b.customer_id) ?? 0) + over) }
  }
  for (const b of [...bookings].sort((x, y) => x.start_at.localeCompare(y.start_at))) {
    const extra = b.customer_id ? pool.get(b.customer_id) ?? 0 : 0
    if (extra <= 0) continue
    const take = Math.min(extra, Math.max(0, Number(b.total) - (paid.get(b.id) ?? 0)))
    if (take > 0) { paid.set(b.id, (paid.get(b.id) ?? 0) + take); pool.set(b.customer_id!, extra - take) }
  }
  return paid
}

export interface OpenBooking { b: Booking; paid: number; remaining: number }

const statusRank = { in_progress: 0, booked: 1, done: 2, cancelled: 3 } as const
const byOrder = (a: Booking, b: Booking) => (a.invoice_no ?? 0) - (b.invoice_no ?? 0) || a.start_at.localeCompare(b.start_at)

/** One display booking for the machine rows of a multi-machine booking: machines joined, totals summed. */
export function mergeGroup(rows: Booking[]): Booking {
  if (rows.length <= 1) return rows[0]
  const items = [...rows].sort(byOrder)
  const live = items.filter((r) => r.status !== 'cancelled')
  const use = live.length ? live : items
  const status = [...use].sort((a, b) => statusRank[a.status] - statusRank[b.status])[0].status
  return {
    ...items[0], status, items,
    total: use.reduce((s, r) => s + Number(r.total), 0),
    start_at: items.map((r) => r.start_at).sort()[0], end_at: items.map((r) => r.end_at).sort().reverse()[0],
    equipment: { name: items.map((r) => r.equipment?.name ?? '').join(' + ') },
  }
}
/** Collapse multi-machine bookings in a list, keeping the order of their first row. */
export function mergeGroups(list: Booking[]): Booking[] {
  const groups = new Map<string, Booking[]>()
  for (const b of list) { const k = b.group_id ?? b.id; groups.set(k, [...(groups.get(k) ?? []), b]) }
  const seen = new Set<string>()
  const out: Booking[] = []
  for (const b of list) {
    const k = b.group_id ?? b.id
    if (seen.has(k)) continue
    seen.add(k); out.push(mergeGroup(groups.get(k)!))
  }
  return out
}
/** All machine rows of the booking b belongs to (fresh from the database). */
export async function loadGroup(b: Booking): Promise<Booking[]> {
  const q = supabase.from('bookings').select(BOOKING_SELECT)
  const rows = must(await (b.group_id ? q.eq('group_id', b.group_id) : q.eq('id', b.id))) as Booking[]
  return (rows.length ? rows : [b]).sort(byOrder)
}

/** Bookings that still have money owed on them, oldest first (multi-machine bookings as one). */
export async function loadOpenBookings(): Promise<OpenBooking[]> {
  const [bk, tx] = await Promise.all([
    supabase.from('bookings').select(BOOKING_SELECT).neq('status', 'cancelled').gt('total', 0).order('start_at'),
    supabase.from('transactions').select('amount, booking_id, customer_id').eq('kind', 'income').or('customer_id.not.is.null,booking_id.not.is.null'),
  ])
  const bookings = must(bk) as Booking[]
  const paid = allocatePayments(bookings, must(tx) as Pay[])
  return mergeGroups(bookings)
    .map((b) => {
      const rows = b.items ?? [b]
      const p = rows.reduce((s, r) => s + (paid.get(r.id) ?? 0), 0)
      return { b, paid: p, remaining: Math.round((Number(b.total) - p) * 100) / 100 }
    })
    .filter((x) => x.remaining > 0.009)
}

/** Paid amount per machine row of a booking, using the same allocation as loadOpenBookings. */
export async function loadGroupPaidMap(rows: Booking[]): Promise<Map<string, number>> {
  const ids = rows.map((r) => r.id)
  const cust = rows[0]?.customer_id
  if (!cust) {
    const r = must(await supabase.from('transactions').select('amount, booking_id, customer_id').in('booking_id', ids).eq('kind', 'income')) as Pay[]
    return allocatePayments(rows, r)
  }
  const [bk, tx] = await Promise.all([
    supabase.from('bookings').select('id, customer_id, total, start_at, group_id').eq('customer_id', cust).neq('status', 'cancelled'),
    supabase.from('transactions').select('amount, booking_id, customer_id').eq('kind', 'income').or(`customer_id.eq.${cust},booking_id.in.(${ids.join(',')})`),
  ])
  const list = must(bk) as Booking[]
  for (const r of rows) if (!list.some((x) => x.id === r.id)) list.push(r)
  return allocatePayments(list, must(tx) as Pay[])
}
export async function loadGroupPaid(rows: Booking[]) {
  const m = await loadGroupPaidMap(rows)
  return rows.reduce((s, r) => s + (m.get(r.id) ?? 0), 0)
}
export const loadBookingPaid = (b: Booking) => loadGroupPaid([b])

export interface SplitPart { booking_id: string; equipment_id: string; remaining: number }
/** Split one payment over the machines of a booking: fill each machine's remaining in order; any extra goes to the last. */
export function splitAmount(amount: number, parts: SplitPart[]) {
  let left = Math.round(amount * 100) / 100
  const out = parts.map((p) => {
    const take = Math.min(left, Math.max(0, Math.round(p.remaining * 100) / 100))
    left = Math.round((left - take) * 100) / 100
    return { booking_id: p.booking_id, equipment_id: p.equipment_id, amount: take }
  })
  if (left > 0 && out.length) out[out.length - 1].amount = Math.round((out[out.length - 1].amount + left) * 100) / 100
  return out.filter((x) => x.amount > 0)
}

/** Find a customer by phone (last 9 digits) or exact name; create one if none matches. */
export async function ensureCustomer(name: string, phone: string, list: Customer[]) {
  const n = name.trim()
  const ph = phone.trim()
  if (!n && !ph) return null
  const key = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').slice(-9)
  const hit = (ph && list.find((c) => key(c.phone) && key(c.phone) === key(ph))) || (n && list.find((c) => c.name.trim() === n))
  if (hit) {
    if (ph && !hit.phone) await supabase.from('customers').update({ phone: ph }).eq('id', hit.id)
    return hit.id
  }
  const c = must(await supabase.from('customers').insert({ name: n || ph, phone: ph || null }).select('id').single()) as { id: string }
  return c.id
}

/** Active bank accounts that have an IBAN (owner only; workers get an empty list). */
export const loadIbanAccounts = async () => {
  const r = await supabase.from('accounts').select('id, name, type, bank_name, iban, establishment_id').eq('active', true).eq('type', 'bank').not('iban', 'is', null).order('name')
  return ((r.data ?? []) as Account[]).filter((a) => a.iban)
}

let msgCache: Promise<MsgSettings> | null = null
/** Customer WhatsApp message style chosen in settings (cached until saved again). */
export function loadMsgSettings() {
  msgCache ??= (async () => {
    const r = await supabase.from('app_settings').select('value').eq('key', 'customer_msg').maybeSingle()
    return { ...DEFAULT_MSG, ...((r.data?.value as MsgSettings | undefined) ?? {}) }
  })()
  return msgCache
}
export async function saveMsgSettings(v: MsgSettings) {
  must(await supabase.from('app_settings').upsert({ key: 'customer_msg', value: v, updated_at: new Date().toISOString() }))
  msgCache = Promise.resolve(v)
}

export type Settle = 'settled' | 'partial' | 'open'
/**
 * Father's-establishment ledger: expenses I paid for them, repayments they made back.
 * Repayments close the oldest expenses first.
 */
export function ledger(txs: { id: string; kind: string; amount: number; tx_date: string; created_at?: string }[]) {
  const exps = txs.filter((x) => x.kind === 'expense').sort((a, b) => (a.tx_date + (a.created_at ?? '')).localeCompare(b.tx_date + (b.created_at ?? '')))
  const spent = exps.reduce((s, x) => s + Number(x.amount), 0)
  const repaid = txs.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  let pool = repaid
  const status = new Map<string, Settle>()
  for (const e of exps) {
    const a = Number(e.amount)
    status.set(e.id, pool >= a - 0.009 ? 'settled' : pool > 0.009 ? 'partial' : 'open')
    pool = Math.max(0, pool - a)
  }
  return { spent, repaid, owed: Math.round((spent - repaid) * 100) / 100, status }
}
