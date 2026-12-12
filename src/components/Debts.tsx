import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { errText, loadAccountsWithBalance, must, useLoad } from '../lib/data'
import { debtLabel, loadDebts, type DebtRow } from '../lib/debts'
import { fmtDate, ymd } from '../lib/format'
import type { Account, Debt, Tx } from '../lib/types'
import { Button, Choice, Field, Input, Money, NumInput, Sheet, TextArea, toast } from './ui'
import { TxList, TX_SELECT } from './TxList'

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const

function AccountPick({ estId, value, onChange }: { estId: string; value: string; onChange: (v: string) => void }) {
  const accs = useLoad(loadAccountsWithBalance)
  const list = (accs.data ?? []).filter((a: Account) => a.active && a.establishment_id === estId)
  useEffect(() => { if (!value && list[0]) onChange(list[0].id) }, [list.length]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid grid-cols-2 gap-2">
      {list.map((a) => (
        <button type="button" key={a.id} onClick={() => onChange(a.id)}
          className={`rounded-xl p-3 border-2 font-bold text-start ${value === a.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200 bg-white'}`}>
          {accIcon[a.type]} {a.name}
        </button>
      ))}
    </div>
  )
}

export function DebtsSection({ estId, onChanged }: { estId: string; onChanged?: () => void }) {
  const { t } = useI18n()
  const [tick, setTick] = useState(0)
  const rows = useLoad(loadDebts, [tick])
  const [form, setForm] = useState<Debt | 'new' | null>(null)
  const [open, setOpen] = useState<DebtRow | null>(null)
  const [showClosed, setShowClosed] = useState(false)
  const all = (rows.data ?? []).filter((r) => r.d.establishment_id === estId)
  const active = all.filter((r) => !r.d.closed && r.remaining > 0)
  const done = all.filter((r) => r.d.closed || r.remaining <= 0)
  const weOwe = active.filter((r) => r.d.direction === 'payable').reduce((s, r) => s + r.remaining, 0)
  const owedUs = active.filter((r) => r.d.direction === 'receivable').reduce((s, r) => s + r.remaining, 0)
  const changed = () => { setTick((x) => x + 1); onChanged?.() }

  const card = (r: DebtRow) => {
    const pay = r.d.direction === 'payable'
    const pct = Math.min(100, Math.round((r.settled / Number(r.d.amount)) * 100))
    return (
      <button key={r.d.id} onClick={() => setOpen(r)} className={`w-full text-start bg-white rounded-2xl border p-3 border-s-8 ${pay ? 'border-s-rose-500' : 'border-s-sky-500'}`}>
        <div className="flex justify-between gap-2">
          <div className="min-w-0">
            <div className="font-extrabold truncate">{pay ? '📤' : '📥'} {r.d.party}{r.d.title ? ` — ${r.d.title}` : ''}</div>
            <div className="text-sm text-stone-500">
              {t('total')} <Money v={r.d.amount} /> · {t('paid')} <Money v={r.settled} />
              {r.d.due_date && <> · {t('dueDate')} {fmtDate(r.d.due_date, 'ar')}</>}
            </div>
            {r.overdue && <div className="text-xs font-extrabold text-rose-700">⚠️ {t('overdue')}</div>}
          </div>
          <div className="text-end shrink-0">
            <div className="text-xs text-stone-500 font-bold">{t('remaining')}</div>
            <div className={`text-lg font-extrabold ${r.remaining <= 0 ? 'text-emerald-700' : pay ? 'text-rose-700' : 'text-sky-700'}`}>{r.remaining <= 0 ? `✓ ${t('settled')}` : <Money v={r.remaining} />}</div>
          </div>
        </div>
        <div className="h-2 rounded-full bg-stone-100 mt-2 overflow-hidden"><div className={`h-full ${pay ? 'bg-rose-500' : 'bg-sky-500'}`} style={{ width: `${pct}%` }} /></div>
      </button>
    )
  }

  return (
    <section className="mb-6">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-xl font-extrabold">🏦 {t('debts')}</h2>
        <button onClick={() => setForm('new')} className="rounded-full bg-stone-800 text-white px-4 py-1.5 font-bold">➕ {t('addDebt')}</button>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2 text-center">
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3"><div className="text-xs font-bold text-rose-900">📤 {t('weOwe')}</div><div className="text-xl font-extrabold text-rose-700"><Money v={weOwe} /></div></div>
        <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3"><div className="text-xs font-bold text-sky-900">📥 {t('owedUs')}</div><div className="text-xl font-extrabold text-sky-700"><Money v={owedUs} /></div></div>
      </div>
      {active.length === 0 && <div className="text-center text-stone-500 py-2 text-sm">{t('noDebts')}</div>}
      <div className="space-y-2">{active.map(card)}</div>
      {done.length > 0 && (
        <>
          <button onClick={() => setShowClosed(!showClosed)} className="w-full mt-2 py-1 text-sm font-bold text-stone-500">{showClosed ? '▲' : '▼'} {t('closedDebts')} ({done.length})</button>
          {showClosed && <div className="space-y-2 opacity-70">{done.map(card)}</div>}
        </>
      )}
      <DebtForm estId={estId} debt={form} onClose={() => setForm(null)} onSaved={changed} />
      <DebtDetail row={open} estId={estId} onClose={() => setOpen(null)} onEdit={(d) => { setOpen(null); setForm(d) }} onChanged={changed} />
    </section>
  )
}

function DebtForm({ estId, debt, onClose, onSaved }: { estId: string; debt: Debt | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const editing = debt && debt !== 'new' ? debt : null
  const [dir, setDir] = useState<'payable' | 'receivable'>('payable')
  const [party, setParty] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [start, setStart] = useState(ymd())
  const [due, setDue] = useState('')
  const [inst, setInst] = useState('')
  const [notes, setNotes] = useState('')
  const [moved, setMoved] = useState<'yes' | 'no'>('no')
  const [acc, setAcc] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!debt) return
    const d = editing
    setDir(d?.direction ?? 'payable'); setParty(d?.party ?? ''); setTitle(d?.title ?? ''); setAmount(d ? String(d.amount) : '')
    setStart(d?.start_date ?? ymd()); setDue(d?.due_date ?? ''); setInst(d?.installment ? String(d.installment) : ''); setNotes(d?.notes ?? ''); setMoved('no')
  }, [debt]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    const amt = Number(amount)
    if (!party.trim()) return toast(t('debtParty') + '?', true)
    if (!(amt > 0)) return toast(t('amount') + '?', true)
    if (moved === 'yes' && !acc) return toast(t('account') + '?', true)
    setBusy(true)
    try {
      const row = { direction: dir, party: party.trim(), title: title.trim() || null, amount: amt, start_date: start, due_date: due || null, installment: Number(inst) > 0 ? Number(inst) : null, notes: notes.trim() || null }
      if (editing) {
        must(await supabase.from('debts').update(row).eq('id', editing.id).select('id'))
      } else {
        const d = must(await supabase.from('debts').insert({ ...row, establishment_id: estId }).select('*').single()) as Debt
        if (moved === 'yes') {
          must(await supabase.from('transactions').insert({
            kind: dir === 'payable' ? 'income' : 'expense', amount: amt, tx_date: start, account_id: acc,
            establishment_id: estId, debt_id: d.id, custom_category: debtLabel(d, 'start'), notes: row.notes,
          }).select('id'))
        }
      }
      toast(t('saved')); onSaved(); onClose()
    } catch (e) { toast(errText(e, t), true) } finally { setBusy(false) }
  }

  return (
    <Sheet open={!!debt} onClose={onClose} title={editing ? `✏️ ${t('editDebt')}` : `➕ ${t('addDebt')}`}
      footer={<Button big disabled={busy} onClick={save}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
      <Field label={t('debtType')}>
        <Choice value={dir} onChange={setDir} cols={2} options={[
          { v: 'payable', label: <span>📤 {t('weOwe')}<div className="text-xs font-normal">{t('weOweHint')}</div></span>, cls: 'border-rose-600 bg-rose-50 text-rose-800' },
          { v: 'receivable', label: <span>📥 {t('owedUs')}<div className="text-xs font-normal">{t('owedUsHint')}</div></span>, cls: 'border-sky-600 bg-sky-50 text-sky-800' },
        ]} />
      </Field>
      <Field label={t('debtParty')}><Input value={party} onChange={(e) => setParty(e.target.value)} placeholder={dir === 'payable' ? 'بنك الراجحي / مورد…' : 'اسم الشخص'} /></Field>
      <Field label={`${t('debtTitle')} (${t('optional')})`}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="قرض شراء معدة / تمويل…" /></Field>
      <Field label={t('amount')}><NumInput value={amount} onChange={setAmount} placeholder="0" className="!text-2xl font-extrabold" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('startDate')}><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label={`${t('dueDate')} (${t('optional')})`}><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
      {dir === 'payable' && <Field label={`${t('installment')} (${t('optional')})`}><NumInput value={inst} onChange={setInst} placeholder="0" /></Field>}
      {!editing && (
        <Field label={dir === 'payable' ? t('loanCameIn') : t('loanWentOut')}>
          <Choice value={moved} onChange={setMoved} cols={2} options={[{ v: 'no', label: t('noOldDebt') }, { v: 'yes', label: t('yesRecord') }]} />
          {moved === 'yes' && <div className="mt-2"><AccountPick estId={estId} value={acc} onChange={setAcc} /></div>}
          <div className="text-xs text-stone-500 mt-1">{t('debtNoProfit')}</div>
        </Field>
      )}
      <Field label={`${t('notes')} (${t('optional')})`}><TextArea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Sheet>
  )
}

function DebtDetail({ row, estId, onClose, onEdit, onChanged }: { row: DebtRow | null; estId: string; onClose: () => void; onEdit: (d: Debt) => void; onChanged: () => void }) {
  const { t } = useI18n()
  const [txs, setTxs] = useState<Tx[]>([])
  const [pay, setPay] = useState<{ amount: string; acc: string; date: string; notes: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const d = row?.d
  useEffect(() => {
    if (!d) return
    supabase.from('transactions').select(TX_SELECT).eq('debt_id', d.id).order('tx_date', { ascending: false }).then(({ data }) => setTxs((data ?? []) as Tx[]))
  }, [d, tick])
  if (!row || !d) return null
  const payable = d.direction === 'payable'
  const back = payable ? 'expense' : 'income'
  const settled = txs.filter((x) => x.kind === back).reduce((s, x) => s + Number(x.amount), 0)
  const remaining = Math.max(0, Number(d.amount) - settled)

  async function savePay() {
    if (!pay || !d) return
    const amt = Number(pay.amount)
    if (!(amt > 0)) return toast(t('amount') + '?', true)
    if (!pay.acc) return toast(t('account') + '?', true)
    setBusy(true)
    try {
      must(await supabase.from('transactions').insert({
        kind: back, amount: amt, tx_date: pay.date, account_id: pay.acc, establishment_id: estId, debt_id: d.id,
        custom_category: debtLabel(d, 'pay'), notes: pay.notes.trim() || null,
      }).select('id'))
      if (amt >= remaining - 0.009) await supabase.from('debts').update({ closed: true }).eq('id', d.id)
      toast(t('saved')); setPay(null); setTick((x) => x + 1); onChanged()
    } catch (e) { toast(errText(e, t), true) } finally { setBusy(false) }
  }
  async function toggleClosed() {
    const { error } = await supabase.from('debts').update({ closed: !d!.closed }).eq('id', d!.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }
  async function remove() {
    if (txs.length) return toast(t('debtHasMoves'), true)
    if (!confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('debts').delete().eq('id', d!.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onChanged(); onClose()
  }

  return (
    <>
      <Sheet open={!pay} onClose={onClose} title={`${payable ? '📤' : '📥'} ${d.party}`}>
        <div className="text-center mb-3">
          <div className="text-sm font-bold text-stone-500">{payable ? t('weOwe') : t('owedUs')}{d.title ? ` — ${d.title}` : ''}</div>
          <div className={`text-4xl font-extrabold ${remaining <= 0 ? 'text-emerald-700' : payable ? 'text-rose-700' : 'text-sky-700'}`}><Money v={remaining} /></div>
          <div className="text-sm text-stone-500">{t('remaining')}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3 text-center">
          <div className="bg-white rounded-xl border p-2"><div className="text-xs text-stone-500">{t('total')}</div><div className="font-extrabold"><Money v={d.amount} /></div></div>
          <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-2"><div className="text-xs text-stone-500">{payable ? t('paidBack') : t('collected')}</div><div className="font-extrabold text-emerald-700"><Money v={settled} /></div></div>
        </div>
        <div className="space-y-1 text-stone-700 mb-4">
          <div className="flex justify-between"><span className="text-stone-500">{t('startDate')}</span><b>{fmtDate(d.start_date, 'ar')}</b></div>
          {d.due_date && <div className="flex justify-between"><span className="text-stone-500">{t('dueDate')}</span><b className={row.overdue ? 'text-rose-700' : ''}>{fmtDate(d.due_date, 'ar')}{row.overdue ? ' ⚠️' : ''}</b></div>}
          {d.installment && <div className="flex justify-between"><span className="text-stone-500">{t('installment')}</span><b><Money v={d.installment} /></b></div>}
          {d.notes && <div className="bg-white rounded-xl p-2">{d.notes}</div>}
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          {remaining > 0 && (
            <Button big variant={payable ? 'red' : 'green'} className="col-span-2"
              onClick={() => setPay({ amount: String(Math.min(remaining, Number(d.installment) || remaining)), acc: '', date: ymd(), notes: '' })}>
              {payable ? `💸 ${t('payInstallment')}` : `💵 ${t('collectDebt')}`}
            </Button>
          )}
          <Button variant="light" onClick={() => onEdit(d)}>✏️ {t('edit')}</Button>
          <Button variant="light" onClick={toggleClosed}>{d.closed ? `↩️ ${t('reopen')}` : `✅ ${t('closeDebt')}`}</Button>
          {txs.length === 0 && <Button variant="red" className="col-span-2" onClick={remove}>🗑️ {t('delete')}</Button>}
        </div>
        {txs.length > 0 && <><div className="font-bold text-stone-500 mb-2">📋 {t('movements')}</div><TxList items={txs} showEquipment={false} onChanged={() => { setTick((x) => x + 1); onChanged() }} /></>}
      </Sheet>
      <Sheet open={!!pay} onClose={() => setPay(null)} title={payable ? `💸 ${t('payInstallment')} — ${d.party}` : `💵 ${t('collectDebt')} — ${d.party}`}
        footer={<Button big variant={payable ? 'red' : 'green'} disabled={busy} onClick={savePay}>{busy ? '…' : `✓ ${t('save')}`}</Button>}>
        {pay && <>
          <Field label={t('amount')}><NumInput autoFocus value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} className="!text-3xl !py-4 font-extrabold" /></Field>
          <div className="text-sm text-stone-500 -mt-2 mb-3">{t('remaining')}: <Money v={remaining} /></div>
          <Field label={payable ? t('paidFrom') : t('receivedIn')}><AccountPick estId={estId} value={pay.acc} onChange={(v) => setPay({ ...pay, acc: v })} /></Field>
          <Field label={t('date')}><Input type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
          <Field label={`${t('notes')} (${t('optional')})`}><TextArea rows={1} value={pay.notes} onChange={(e) => setPay({ ...pay, notes: e.target.value })} /></Field>
        </>}
      </Sheet>
    </>
  )
}
