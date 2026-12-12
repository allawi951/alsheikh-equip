import { supabase } from './supabase'
import { must } from './data'
import type { Debt } from './types'

export interface DebtRow { d: Debt; settled: number; remaining: number; overdue: boolean }

/**
 * payable (we owe): the loan may come in as an income linked to it; installments are expenses linked to it.
 * receivable (owed to us): lending goes out as an expense linked to it; collections are incomes linked to it.
 * Linked movements move account balances but are kept out of profit.
 */
export async function loadDebts(): Promise<DebtRow[]> {
  const [ds, tx] = await Promise.all([
    supabase.from('debts').select('*').order('closed').order('start_date', { ascending: false }),
    supabase.from('transactions').select('debt_id, kind, amount').not('debt_id', 'is', null),
  ])
  const list = must(ds) as Debt[]
  const moves = must(tx) as { debt_id: string; kind: string; amount: number }[]
  const today = new Date().toISOString().slice(0, 10)
  return list.map((d) => {
    const back = d.direction === 'payable' ? 'expense' : 'income'
    const settled = moves.filter((m) => m.debt_id === d.id && m.kind === back).reduce((s, m) => s + Number(m.amount), 0)
    const remaining = Math.max(0, Math.round((Number(d.amount) - settled) * 100) / 100)
    return { d, settled, remaining, overdue: !d.closed && remaining > 0 && !!d.due_date && d.due_date < today }
  })
}

export const debtLabel = (d: Pick<Debt, 'direction' | 'party' | 'title'>, step: 'start' | 'pay', ar = true) => {
  const what = d.direction === 'payable'
    ? (step === 'start' ? (ar ? 'استلام قرض' : 'Loan received') : (ar ? 'سداد قسط' : 'Installment paid'))
    : (step === 'start' ? (ar ? 'سلفة / دين لنا' : 'Money lent') : (ar ? 'تحصيل دين' : 'Debt collected'))
  return `${what} — ${d.party}${d.title ? ` (${d.title})` : ''}`
}
