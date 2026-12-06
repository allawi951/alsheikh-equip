import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { locName, useI18n } from '../lib/i18n'
import { errText } from '../lib/data'
import { fmtDate } from '../lib/format'
import { openInvoice } from '../lib/upload'
import type { Lang, Tx } from '../lib/types'
import { Empty, Money, toast } from './ui'

export const TX_SELECT = '*, category:categories(name_ar,name_en,name_ur,icon), equipment:equipment(name), account:accounts!transactions_account_id_fkey(name), to_account:accounts!transactions_to_account_id_fkey(name), customer:customers(name), creator:profiles!transactions_created_by_fkey(name)'

/** Category name, or the typed text when the category is "other". */
export function txCategoryLabel(x: Pick<Tx, 'category' | 'custom_category'>, lang: Lang) {
  return x.custom_category ? x.custom_category : locName(x.category, lang)
}

export function TxList({ items, onChanged, showEquipment = true }: { items: Tx[]; onChanged?: () => void; showEquipment?: boolean }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const isOwner = profile?.role === 'owner'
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
          <div key={x.id} className="p-3 flex items-start gap-3">
            <div className="text-3xl w-10 text-center shrink-0">{x.kind === 'transfer' ? '🔁' : x.category?.icon ?? '•'}</div>
            <div className="flex-1 min-w-0">
              <div className="font-bold">
                {x.kind === 'transfer' ? `${x.account?.name} ${lang === 'en' ? '→' : '←'} ${x.to_account?.name}` : txCategoryLabel(x, lang) || t(x.kind)}
                {x.kind === 'transfer' && x.to_establishment_id && x.to_establishment_id !== x.establishment_id && <span className="ms-2 text-xs font-bold text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{t('betweenEst')}</span>}
              </div>
              <div className="text-sm text-stone-500 flex flex-wrap gap-x-2">
                <span>{fmtDate(x.tx_date, lang)}</span>
                {x.kind !== 'transfer' && <span>· {x.account?.name}</span>}
                {showEquipment && x.kind !== 'transfer' && <span>· {x.equipment?.name ? `🚜 ${x.equipment.name}` : `🏢 ${t('general')}`}</span>}
                {x.customer?.name && <span>· 👤 {x.customer.name}</span>}
                {isOwner && x.creator?.name && <span>· {t('by')} {x.creator.name}</span>}
              </div>
              {x.notes && <div className="text-sm text-stone-600">{x.notes}</div>}
              <div className="flex gap-3 mt-1 no-print">
                {x.invoice_path && <button className="text-sm text-sky-700 font-bold" onClick={() => openInvoice(x.invoice_path!)}>🧾 {t('viewInvoice')}</button>}
                {isOwner && <button className="text-sm text-stone-400" onClick={() => remove(x)}>{t('delete')}</button>}
              </div>
            </div>
            <div className={`font-extrabold text-lg shrink-0 ${color}`}><Money v={x.amount} sign={sign} /></div>
          </div>
        )
      })}
    </div>
  )
}
