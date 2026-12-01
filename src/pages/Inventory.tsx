import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { locName, useI18n } from '../lib/i18n'
import { errText, loadUnits, must, useLoad } from '../lib/data'
import { fmtDate, qtyFmt } from '../lib/format'
import type { Item, Move, Unit } from '../lib/types'
import { Badge, Button, Card, Choice, Empty, Field, Input, Loading, Money, NumInput, PageTitle, Select, Sheet, toast } from '../components/ui'
import { StockSheet, type MoveType } from '../components/StockForm'

export default function Inventory() {
  const { t, lang } = useI18n()
  const [tab, setTab] = useState<'items' | 'moves'>('items')
  const [form, setForm] = useState<Item | 'new' | null>(null)
  const [move, setMove] = useState<{ itemId?: string; type: MoveType } | null>(null)
  const [q, setQ] = useState('')

  const items = useLoad(async () => must(await supabase.from('inventory_items').select('*, unit:units(*)').order('active', { ascending: false }).order('name')) as Item[])
  const moves = useLoad(async () => tab !== 'moves' ? [] : must(await supabase.from('inventory_moves')
    .select('*, item:inventory_items(name, unit:units(*)), equipment:equipment(name), creator:profiles!inventory_moves_created_by_fkey(name)')
    .order('created_at', { ascending: false }).limit(300)) as Move[], [tab])
  const reload = () => { items.reload(); moves.reload() }

  const list = (items.data ?? []).filter((i) => !q || i.name.includes(q))

  async function removeMove(m: Move) {
    if (!confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('inventory_moves').delete().eq('id', m.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload()
  }

  return (
    <div>
      <PageTitle action={<Button onClick={() => setForm('new')}>➕ {t('newItem')}</Button>}>{t('inventory')}</PageTitle>
      <div className="grid grid-cols-2 gap-2 mb-4">
        <Button big variant="red" onClick={() => setMove({ type: 'out' })}>📤 {t('moveOut')}</Button>
        <Button big variant="green" onClick={() => setMove({ type: 'in' })}>📥 {t('moveIn')}</Button>
      </div>
      <div className="mb-3"><Choice value={tab} onChange={setTab} cols={2} options={[{ v: 'items', label: `📦 ${t('inventory')}` }, { v: 'moves', label: `📋 ${t('movements')}` }]} /></div>

      {tab === 'items' ? (
        <>
          <Input placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" />
          {items.loading ? <Loading /> : !list.length ? <Empty /> : (
            <div className="space-y-2">
              {list.map((i) => {
                const low = Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty)
                return (
                  <Card key={i.id} className={`!p-3 ${!i.active ? 'opacity-50' : ''} ${low ? 'border-amber-300 bg-amber-50' : ''}`}>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0" onClick={() => setForm(i)}>
                        <div className="font-extrabold text-lg">{i.name} {low && <Badge tone="amber">{t('lowStock')}</Badge>}</div>
                        <div className="text-sm text-stone-500">
                          {i.cost_price != null && <span>{t('costPrice')}: <Money v={i.cost_price} /> </span>}
                          {i.sell_price != null && <span>· {t('sellPrice')}: <Money v={i.sell_price} /></span>}
                        </div>
                      </div>
                      <div className="text-center">
                        <div className={`text-2xl font-extrabold num ${Number(i.qty) < 0 ? 'text-rose-700' : ''}`}>{qtyFmt(i.qty)}</div>
                        <div className="text-sm text-stone-500">{locName(i.unit, lang)}</div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <button onClick={() => setMove({ itemId: i.id, type: 'in' })} className="w-11 h-9 rounded-lg bg-emerald-100 text-emerald-800 font-extrabold text-xl">+</button>
                        <button onClick={() => setMove({ itemId: i.id, type: 'out' })} className="w-11 h-9 rounded-lg bg-rose-100 text-rose-800 font-extrabold text-xl">−</button>
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </>
      ) : moves.loading ? <Loading /> : !(moves.data ?? []).length ? <Empty /> : (
        <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
          {(moves.data ?? []).map((m) => (
            <div key={m.id} className="p-3 flex items-center gap-3">
              <div className="text-2xl">{m.move_type === 'in' ? '📥' : m.move_type === 'out' ? '📤' : '🧮'}</div>
              <div className="flex-1 min-w-0">
                <div className="font-bold">{m.item?.name}</div>
                <div className="text-sm text-stone-500">
                  {fmtDate(m.move_date, lang)}{m.equipment?.name && ` · 🚜 ${m.equipment.name}`}{m.creator?.name && ` · ${t('by')} ${m.creator.name}`}
                </div>
                {m.notes && <div className="text-sm text-stone-600">{m.notes}</div>}
              </div>
              <div className={`font-extrabold text-lg ${m.move_type === 'out' || Number(m.qty) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                <span className="num">{m.move_type === 'out' ? '−' : Number(m.qty) > 0 ? '+' : ''}{qtyFmt(m.qty)}</span> <span className="text-sm">{locName(m.item?.unit, lang)}</span>
              </div>
              <button className="text-stone-400 text-sm" onClick={() => removeMove(m)}>✕</button>
            </div>
          ))}
        </div>
      )}

      <ItemForm value={form} onClose={() => setForm(null)} onSaved={reload} onAdjust={(id) => { setForm(null); setMove({ itemId: id, type: 'adjust' }) }} />
      <StockSheet open={!!move} itemId={move?.itemId} type={move?.type} onClose={() => setMove(null)} onSaved={reload} />
    </div>
  )
}

function ItemForm({ value, onClose, onSaved, onAdjust }: { value: Item | 'new' | null; onClose: () => void; onSaved: () => void; onAdjust: (id: string) => void }) {
  const { t, lang } = useI18n()
  const editing = value && value !== 'new' ? value : null
  const [units, setUnits] = useState<Unit[]>([])
  const [f, setF] = useState({ name: '', unit_id: '', qty: '', min_qty: '', cost_price: '', sell_price: '', active: true })
  useEffect(() => {
    if (!value) return
    setF({
      name: editing?.name ?? '', unit_id: editing?.unit_id ?? '', qty: '',
      min_qty: editing?.min_qty?.toString() ?? '', cost_price: editing?.cost_price?.toString() ?? '',
      sell_price: editing?.sell_price?.toString() ?? '', active: editing?.active ?? true,
    })
    loadUnits().then((u) => {
      setUnits(u)
      setF((x) => (x.unit_id ? x : { ...x, unit_id: u[0]?.id ?? '' }))
    })
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = (v: string) => (v === '' ? null : Number(v))

  async function save() {
    if (!f.name.trim() || !f.unit_id) return toast(t('itemName') + '?', true)
    const row = { name: f.name.trim(), unit_id: f.unit_id, min_qty: n(f.min_qty) ?? 0, cost_price: n(f.cost_price), sell_price: n(f.sell_price), active: f.active }
    try {
      if (editing) must(await supabase.from('inventory_items').update(row).eq('id', editing.id))
      else {
        const it = must(await supabase.from('inventory_items').insert(row).select('id').single()) as { id: string }
        const q = Number(f.qty)
        if (q > 0) must(await supabase.from('inventory_moves').insert({ item_id: it.id, move_type: 'in', qty: q, notes: t('openingBalance') }))
      }
      toast(t('saved')); onSaved(); onClose()
    } catch (e) { toast(errText(e, t), true) }
  }
  async function remove() {
    if (!editing || !confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('inventory_items').delete().eq('id', editing.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onSaved(); onClose()
  }

  return (
    <Sheet open={!!value} onClose={onClose} title={editing ? editing.name : t('newItem')}>
      <Field label={t('itemName')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="رمل / ديزل / فلتر زيت" /></Field>
      <Field label={t('unit')}>
        <Select value={f.unit_id} onChange={(e) => setF({ ...f, unit_id: e.target.value })}>
          {units.map((u) => <option key={u.id} value={u.id}>{locName(u, lang)}</option>)}
        </Select>
      </Field>
      {!editing && <Field label={t('qty')}><NumInput value={f.qty} onChange={(v) => setF({ ...f, qty: v })} placeholder="0" /></Field>}
      <Field label={t('minQty')}><NumInput value={f.min_qty} onChange={(v) => setF({ ...f, min_qty: v })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={`${t('costPrice')} (${t('optional')})`}><NumInput value={f.cost_price} onChange={(v) => setF({ ...f, cost_price: v })} /></Field>
        <Field label={`${t('sellPrice')} (${t('optional')})`}><NumInput value={f.sell_price} onChange={(v) => setF({ ...f, sell_price: v })} /></Field>
      </div>
      {editing && (
        <>
          <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />{t('active')}</label>
          <Button variant="light" className="w-full mb-3" onClick={() => onAdjust(editing.id)}>🧮 {t('adjust')}</Button>
        </>
      )}
      <Button big className="w-full" onClick={save}>✓ {t('save')}</Button>
      {editing && <button onClick={remove} className="mt-4 text-sm text-stone-400 underline">{t('delete')}</button>}
    </Sheet>
  )
}
