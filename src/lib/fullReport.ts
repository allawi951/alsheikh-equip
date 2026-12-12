// Comprehensive financial report of my establishment for a period: profit, cash vs bank, transfers/withdrawals,
// receivables, debts & loans, the father's ledger. Rendered by PrintReport (PDF) and exportExcel.
import { supabase } from './supabase'
import { ledger, loadAccountsWithBalance, loadEquipment, loadEstablishments, loadOpenBookings, must } from './data'
import { loadDebts } from './debts'
import { fmtDate } from './format'
import type { Cell, ReportDoc, ReportTable } from './report'
import type { Account, Lang, Tx } from './types'
import { TX_SELECT, txCategoryLabel } from '../components/TxList'

type T = (k: string) => string
const sum = (l: { amount: number }[]) => l.reduce((s, x) => s + Number(x.amount), 0)
const r2 = (n: number) => Math.round(n * 100) / 100

export async function buildFullReport(range: { from: string; to: string }, t: T, lang: Lang): Promise<ReportDoc> {
  const ests = await loadEstablishments()
  const main = ests.find((e) => e.is_main)!
  const accsAll = await loadAccountsWithBalance()
  const accs = accsAll.filter((a) => a.establishment_id === main.id)
  const accIds = accs.map((a) => a.id)
  const byId = new Map(accsAll.map((a) => [a.id, a]))
  const icon = { cash: '💵', card: '💳', bank: '🏦' } as const
  const typeName = (ty: Account['type']) => `${icon[ty]} ${t(ty)}`

  const [txr, open, debts, eqs, fathers] = await Promise.all([
    supabase.from('transactions').select(TX_SELECT).gte('tx_date', range.from).lte('tx_date', range.to)
      .or([`establishment_id.eq.${main.id}`, `to_establishment_id.eq.${main.id}`, accIds.length ? `account_id.in.(${accIds.join(',')})` : ''].filter(Boolean).join(','))
      .order('tx_date').order('created_at').limit(5000),
    loadOpenBookings(),
    loadDebts(),
    loadEquipment(true),
    Promise.all(ests.filter((e) => !e.is_main).map(async (e) => {
      const r = must(await supabase.from('transactions').select('id, kind, amount, tx_date, created_at').eq('establishment_id', e.id).neq('kind', 'transfer').is('debt_id', null)) as { id: string; kind: string; amount: number; tx_date: string; created_at: string }[]
      return { e, book: ledger(r) }
    })),
  ])
  const txs = must(txr) as Tx[]
  const mine = txs.filter((x) => x.establishment_id === main.id && x.kind !== 'transfer')
  const ops = mine.filter((x) => !x.debt_id)
  const incs = ops.filter((x) => x.kind === 'income'), exps = ops.filter((x) => x.kind === 'expense')
  const inc = sum(incs), exp = sum(exps)
  const debtMoves = mine.filter((x) => x.debt_id)
  const transfers = txs.filter((x) => x.kind === 'transfer')
  const fatherPaid = txs.filter((x) => x.kind !== 'transfer' && x.establishment_id !== main.id && accIds.includes(x.account_id))
  const openTotal = open.reduce((s, x) => s + x.remaining, 0)
  const myDebts = debts.filter((r) => r.d.establishment_id === main.id)
  const weOwe = myDebts.filter((r) => !r.d.closed && r.d.direction === 'payable').reduce((s, r) => s + r.remaining, 0)
  const balance = accs.filter((a) => a.active).reduce((s, a) => s + Number(a.balance), 0)

  // movement in/out per account in the period (all kinds, as the account sees it)
  const flow = (id: string) => {
    const o = { inc: 0, exp: 0, tin: 0, tout: 0, debtIn: 0, debtOut: 0 }
    for (const x of txs) {
      const a = Number(x.amount)
      if (x.kind === 'transfer') { if (x.account_id === id) o.tout += a; if (x.to_account_id === id) o.tin += a; continue }
      if (x.account_id !== id) continue
      if (x.debt_id) { if (x.kind === 'income') o.debtIn += a; else o.debtOut += a }
      else if (x.kind === 'income') o.inc += a; else o.exp += a
    }
    return o
  }
  const types = (['cash', 'bank', 'card'] as const).filter((ty) => accs.some((a) => a.type === ty))
  const typeRows = types.map((ty) => {
    const list = accs.filter((a) => a.type === ty)
    const f = list.map((a) => flow(a.id)).reduce((s, o) => ({ inc: s.inc + o.inc, exp: s.exp + o.exp, tin: s.tin + o.tin, tout: s.tout + o.tout, debtIn: s.debtIn + o.debtIn, debtOut: s.debtOut + o.debtOut }), { inc: 0, exp: 0, tin: 0, tout: 0, debtIn: 0, debtOut: 0 })
    return [typeName(ty), f.inc, f.exp, f.tin, f.tout, r2(f.debtIn - f.debtOut), list.reduce((s, a) => s + Number(a.balance), 0)] as Cell[]
  })
  const col = (rows: Cell[][], i: number) => r2(rows.reduce((s, r) => s + Number(r[i] ?? 0), 0))

  const transferKind = (x: Tx) => {
    const f = byId.get(x.account_id), to = x.to_account_id ? byId.get(x.to_account_id) : undefined
    if (f && to && f.establishment_id !== to.establishment_id) return `↔️ ${t('betweenEst')}`
    if (f?.type === 'cash' && to && to.type !== 'cash') return `⬆️ ${t('bankDeposit')}`
    if (f && f.type !== 'cash' && to?.type === 'cash') return `⬇️ ${t('withdrawal')}`
    return `🔁 ${t('transfer')}`
  }
  const accLabel = (id: string | null) => { const a = id ? byId.get(id) : undefined; return a ? `${icon[a.type]} ${a.name}` : '' }

  const byCat = (list: Tx[]) => {
    const m = new Map<string, number>()
    list.forEach((x) => { const n = `${x.category?.icon ?? ''} ${txCategoryLabel(x, lang) || t(x.kind)}`; m.set(n, (m.get(n) ?? 0) + Number(x.amount)) })
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v] as Cell[])
  }
  const eqRows = [...eqs.map((e) => ({ id: e.id as string | null, name: '🚜 ' + e.name })), { id: null, name: '🏢 ' + t('general') }].map((e) => {
    const l = ops.filter((x) => x.equipment_id === e.id)
    const a = sum(l.filter((x) => x.kind === 'income')), b = sum(l.filter((x) => x.kind === 'expense'))
    return [e.name, a, b, r2(a - b)] as Cell[]
  }).filter((r) => r[1] || r[2])

  const tables: ReportTable[] = []
  tables.push({ title: t('byPayMethod'), icon: '💳', head: [t('payMethod'), t('income'), t('expense'), t('transferIn'), t('transferOut'), t('debtsNet'), t('balanceNow')],
    rows: typeRows, foot: [t('total'), col(typeRows, 1), col(typeRows, 2), col(typeRows, 3), col(typeRows, 4), col(typeRows, 5), col(typeRows, 6)],
    colTones: [null, 'green', 'red', null, null, null, 'brand'] })
  const accRows = accs.filter((a) => a.active || Number(a.balance)).map((a) => { const f = flow(a.id); return [`${icon[a.type]} ${a.name}`, r2(f.inc + f.tin + f.debtIn), r2(f.exp + f.tout + f.debtOut), Number(a.balance)] as Cell[] })
  tables.push({ title: t('accounts'), icon: '🏦', head: [t('account'), `${t('inflow')} ⬇️`, `${t('outflow')} ⬆️`, t('balanceNow')], rows: accRows,
    foot: [t('total'), col(accRows, 1), col(accRows, 2), col(accRows, 3)], colTones: [null, 'green', 'red', 'brand'] })
  const ir = byCat(incs), er = byCat(exps)
  tables.push({ title: `${t('income')} — ${t('byCategory')}`, icon: '📈', head: [t('category'), t('amount')], rows: ir, foot: [t('total'), inc], rowTones: ir.map(() => 'green' as const) })
  tables.push({ title: `${t('expense')} — ${t('byCategory')}`, icon: '📉', head: [t('category'), t('amount')], rows: er, foot: [t('total'), exp], rowTones: er.map(() => 'red' as const) })
  if (eqRows.length) tables.push({ title: t('repEquipment'), icon: '🚜', head: [t('equipment'), t('income'), t('expense'), t('profit')], rows: eqRows, foot: [t('total'), col(eqRows, 1), col(eqRows, 2), col(eqRows, 3)] })
  if (transfers.length) tables.push({ title: t('transfersTitle'), icon: '🔁', head: [t('date'), t('type'), t('fromAccount'), t('toAccount'), t('notes'), t('amount')],
    kinds: ['text', 'text', 'text', 'text', 'text', 'money'],
    rows: transfers.map((x) => [fmtDate(x.tx_date, lang), transferKind(x), accLabel(x.account_id), accLabel(x.to_account_id), x.notes ?? '', Number(x.amount)] as Cell[]),
    foot: [t('total'), '', '', '', '', sum(transfers)] })
  if (incs.length) tables.push({ title: t('incomeDetail'), icon: '📥', head: [t('date'), t('category'), t('customer'), t('receivedIn'), t('amount')],
    rows: incs.map((x) => [fmtDate(x.tx_date, lang), [`${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}`, x.notes].filter(Boolean).join('\n'), x.customer?.name ?? '', accLabel(x.account_id), Number(x.amount)] as Cell[]),
    foot: [t('total'), '', '', '', inc], colTones: [null, null, null, null, 'green'] })
  if (exps.length) tables.push({ title: t('expenseDetail'), icon: '📤', head: [t('date'), t('category'), t('equipment'), t('paidFrom'), t('amount')],
    rows: exps.map((x) => [fmtDate(x.tx_date, lang), [`${x.category?.icon ?? ''} ${txCategoryLabel(x, lang)}`, x.notes].filter(Boolean).join('\n'), x.equipment?.name ?? t('general'), accLabel(x.account_id), Number(x.amount)] as Cell[]),
    foot: [t('total'), '', '', '', exp], colTones: [null, null, null, null, 'red'] })
  if (open.length) tables.push({ title: t('pendingAmounts'), icon: '💰', head: [t('customer'), t('equipment'), t('date'), t('total'), t('paid'), t('remaining')],
    kinds: ['text', 'text', 'text', 'money', 'money', 'money'],
    rows: open.map(({ b, paid, remaining }) => [b.customer?.name ?? '—', b.equipment?.name ?? '', fmtDate(b.start_at, lang), Number(b.total), paid, remaining] as Cell[]),
    foot: [t('total'), '', '', r2(open.reduce((s, x) => s + Number(x.b.total), 0)), r2(open.reduce((s, x) => s + x.paid, 0)), openTotal], colTones: [null, null, null, null, 'green', 'red'] })
  const liveDebts = myDebts.filter((r) => !r.d.closed || r.remaining > 0)
  if (liveDebts.length) tables.push({ title: t('debts'), icon: '🏦', head: [t('debtParty'), t('debtType'), t('total'), t('paid'), t('remaining'), t('dueDate')],
    kinds: ['text', 'text', 'money', 'money', 'money', 'text'],
    rows: liveDebts.map((r) => [[r.d.party, r.d.title].filter(Boolean).join(' — '), r.d.direction === 'payable' ? `📤 ${t('weOwe')}` : `📥 ${t('owedUs')}`, Number(r.d.amount), r.settled, r.remaining, r.d.due_date ? fmtDate(r.d.due_date, lang) + (r.overdue ? ' ⚠️' : '') : '—'] as Cell[]),
    rowTones: liveDebts.map((r) => (r.d.direction === 'payable' ? 'red' : null)) })
  if (debtMoves.length) tables.push({ title: t('debtMoves'), icon: '📒', head: [t('date'), t('category'), t('account'), t('amount')],
    rows: debtMoves.map((x) => [fmtDate(x.tx_date, lang), x.custom_category ?? '', accLabel(x.account_id), x.kind === 'expense' ? -Number(x.amount) : Number(x.amount)] as Cell[]),
    rowTones: debtMoves.map((x) => (x.kind === 'income' ? 'green' : 'red')) })
  for (const { e, book } of fathers) {
    const paidHere = fatherPaid.filter((x) => x.establishment_id === e.id)
    if (!book.spent && !book.repaid && !paidHere.length) continue
    tables.push({ title: `👴 ${e.name}`, icon: '', head: [t('item'), t('amount')], kinds: ['text', 'money'], rows: [
      [`🧾 ${t('expensesPaid')} (${t('sinceStart')})`, book.spent],
      [`🤝 ${t('repaid')} (${t('sinceStart')})`, book.repaid],
      [`💸 ${t('paidForFatherInPeriod')}`, r2(sum(paidHere.filter((x) => x.kind === 'expense')))],
    ], foot: [`⏳ ${t('owedToMe')}`, book.owed] })
  }

  return {
    org: main.name, title: t('fullReport'), icon: '📑', period: `${fmtDate(range.from, lang)} – ${fmtDate(range.to, lang)}`,
    issued: `${t('issued')}: ${fmtDate(new Date(), lang)}`, currency: t('sar'),
    stats: [
      { label: t('income'), value: inc, tone: 'green', icon: '📈' },
      { label: t('expense'), value: exp, tone: 'red', icon: '📉' },
      { label: t('netProfit'), value: r2(inc - exp), tone: inc - exp >= 0 ? 'brand' : 'red', icon: '💰' },
      { label: t('balanceNow'), value: balance, tone: 'brand', icon: '🏦' },
      { label: t('pendingAmounts'), value: openTotal, tone: 'red', icon: '⏳' },
      { label: t('weOwe'), value: weOwe, tone: 'violet', icon: '📒' },
    ],
    tables,
  }
}

