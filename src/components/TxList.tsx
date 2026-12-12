import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { locName, useI18n } from '../lib/i18n'
import { errText } from '../lib/data'
import { fmtDate } from '../lib/format'
import { invoiceUrl, openInvoice, uploadInvoice } from '../lib/upload'
import type { Lang, Tx } from '../lib/types'
import { Button, Empty, FilePick, Loading, Money, Sheet, toast } from './ui'

export const TX_SELECT = '*, category:categories(name_ar,name_en,name_ur,icon), equipment:equipment(name), account:accounts!transactions_account_id_fkey(name), to_account:accounts!transactions_to_account_id_fkey(name), customer:customers(name), creator:profiles!transactions_created_by_fkey(name)'

/** Category name, or the typed text when the category is "other". */
export function txCategoryLabel(x: Pick<Tx, 'category' | 'custom_category'>, lang: Lang) {
  if (x.category?.name_en === 'Repayment') return [locName(x.category, lang), x.custom_category].filter(Boolean).join(' — ')
  return x.custom_category ? x.custom_category : locName(x.category, lang)
}

export function TxList({ items, onChanged, showEquipment = true, otherEst, status }: {
  items: Tx[]; onChanged?: () => void; showEquipment?: boolean
  /** names of other establishments, to tag movements paid for them from my accounts */
  otherEst?: Record<string, string>
  /** optional settled/unsettled badge per movement (father's ledger) */
  status?: (x: Tx) => { label: string; cls: string } | null
}) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const isOwner = profile?.role === 'owner'
  const [open, setOpen] = useState<Tx | null>(null)
  if (!items.length) return <Empty />

  async function remove(x: Tx) {
    if (!confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('transactions').delete().eq('id', x.id)
    if (error) return toast(errText(error, t), true)
    if (x.invoice_path) await supabase.storage.from('invoices').remove([x.invoice_path])
    toast(t('saved'))
    onChanged?.()
  }

  return (
    <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
      {items.map((x) => {
        const color = x.kind === 'income' ? 'text-emerald-700' : x.kind === 'expense' ? 'text-rose-700' : 'text-stone-700'
        const sign = x.kind === 'income' ? '+' : x.kind === 'expense' ? '−' : ''
        return (
          <div key={x.id} onClick={() => setOpen(x)} className="p-3 flex items-start gap-3 cursor-pointer active:bg-stone-50">
            <div className="text-3xl w-10 text-center shrink-0">{x.kind === 'transfer' ? '🔁' : x.debt_id ? '📒' : x.category?.icon ?? '•'}</div>
            <div className="flex-1 min-w-0">
              <div className="font-bold">
                {x.kind === 'transfer' ? `${x.account?.name} ${lang === 'en' ? '→' : '←'} ${x.to_account?.name}` : txCategoryLabel(x, lang) || t(x.kind)}
                {x.kind === 'transfer' && x.to_establishment_id && x.to_establishment_id !== x.establishment_id && <span className="ms-2 text-xs font-bold text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{t('betweenEst')}</span>}
                {otherEst?.[x.establishment_id] && <span className="ms-2 text-xs font-bold text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">👴 {otherEst[x.establishment_id]}</span>}
                {(() => { const st = status?.(x); return st && <span className={`ms-2 text-xs font-bold rounded-full px-2 py-0.5 ${st.cls}`}>{st.label}</span> })()}
              </div>
              <div className="text-sm text-stone-500 flex flex-wrap gap-x-2">
                <span>{fmtDate(x.tx_date, lang)}</span>
                {x.kind !== 'transfer' && <span>· {x.account?.name}</span>}
                {showEquipment && x.kind !== 'transfer' && !otherEst?.[x.establishment_id] && <span>· {x.equipment?.name ? `🚜 ${x.equipment.name}` : `🏢 ${t('general')}`}</span>}
                {x.customer?.name && <span>· 👤 {x.customer.name}</span>}
                {isOwner && x.creator?.name && <span>· {t('by')} {x.creator.name}</span>}
              </div>
              {x.notes && <div className="text-sm text-stone-600">{x.notes}</div>}
              {x.invoice_path && <div className="text-sm text-sky-700 font-bold mt-1 no-print">🧾 {t('hasInvoice')}</div>}
            </div>
            <div className={`font-extrabold text-lg shrink-0 ${color}`}><Money v={x.amount} sign={sign} /></div>
          </div>
        )
      })}
      <TxDetail x={open} onClose={() => setOpen(null)} onDelete={(x) => { setOpen(null); remove(x) }} onChanged={() => { setOpen(null); onChanged?.() }} />
    </div>
  )
}

/** One movement with its invoice shown inline; the owner can attach or replace the invoice. */
export function TxDetail({ x, onClose, onDelete, onChanged }: { x: Tx | null; onClose: () => void; onDelete: (x: Tx) => void; onChanged: () => void }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const isOwner = profile?.role === 'owner'
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setUrl(null); setFile(null)
    if (!x?.invoice_path) return
    setLoading(true)
    invoiceUrl(x.invoice_path).then(setUrl).catch(() => setUrl(null)).finally(() => setLoading(false))
  }, [x])
  if (!x) return null
  const isPdf = /\.pdf$/i.test(x.invoice_path ?? '')
  const color = x.kind === 'income' ? 'text-emerald-700' : x.kind === 'expense' ? 'text-rose-700' : 'text-stone-700'

  async function attach() {
    if (!x || !file || !profile) return
    setBusy(true)
    try {
      const path = await uploadInvoice(file, profile.id)
      const { error } = await supabase.from('transactions').update({ invoice_path: path }).eq('id', x.id)
      if (error) throw error
      if (x.invoice_path) await supabase.storage.from('invoices').remove([x.invoice_path])
      toast(t('saved')); onChanged()
    } catch (e) { toast(errText(e, t), true) } finally { setBusy(false) }
  }

  const row = (k: string, v: React.ReactNode) => v ? <div className="flex justify-between gap-3 py-1.5 border-b border-stone-100"><span className="text-stone-500">{k}</span><span className="font-bold text-end">{v}</span></div> : null
  return (
    <Sheet open={!!x} onClose={onClose} title={`${x.kind === 'transfer' ? '🔁' : x.category?.icon ?? ''} ${x.kind === 'transfer' ? t('transfer') : txCategoryLabel(x, lang) || t(x.kind)}`}
      footer={file ? <Button big disabled={busy} onClick={attach}>{busy ? '…' : `✓ ${t('saveInvoice')}`}</Button> : undefined}>
      <div className={`text-center text-4xl font-extrabold mb-4 ${color}`}><Money v={x.amount} sign={x.kind === 'income' ? '+' : x.kind === 'expense' ? '−' : ''} /></div>
      <div className="mb-5 text-lg">
        {row(t('date'), fmtDate(x.tx_date, lang))}
        {row(x.kind === 'transfer' ? t('fromAccount') : t('account'), x.account?.name)}
        {x.kind === 'transfer' && row(t('toAccount'), x.to_account?.name)}
        {row(t('equipment'), x.equipment?.name)}
        {row(t('customer'), x.customer?.name)}
        {isOwner && row(t('by'), x.creator?.name)}
        {row(t('notes'), x.notes)}
      </div>

      <div className="font-extrabold text-lg mb-2">🧾 {t('invoicePhoto')}</div>
      {x.invoice_path ? (
        loading ? <Loading /> : url ? (
          isPdf ? <a href={url} target="_blank" rel="noreferrer"><Button variant="light" className="w-full">📄 {t('openPdf')}</Button></a>
            : <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="" className="w-full max-h-[60vh] object-contain rounded-2xl border bg-white" /></a>
        ) : <button className="text-sky-700 font-bold" onClick={() => openInvoice(x.invoice_path!)}>{t('viewInvoice')}</button>
      ) : <div className="text-stone-400 mb-2">{t('noInvoice')}</div>}
      {isOwner && (
        <div className="mt-3">
          <div className="text-sm font-bold text-stone-500 mb-1">{x.invoice_path ? t('replaceInvoice') : t('attachInvoice')}</div>
          <FilePick file={file} onChange={setFile} />
        </div>
      )}
      {isOwner && <button onClick={() => onDelete(x)} className="mt-8 text-sm text-stone-400 underline">{t('delete')}</button>}
    </Sheet>
  )
}
