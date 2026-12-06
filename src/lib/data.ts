import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Account, Category, Customer, Equipment, Establishment, Profile, Unit } from './types'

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
