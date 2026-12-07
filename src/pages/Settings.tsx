import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { supabase, normalizePhone } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { LANGS, locName, useI18n } from '../lib/i18n'
import { errText, loadIbanAccounts, loadMsgSettings, saveMsgSettings, loadAccountsWithBalance, loadEstablishments, loadStaff, loadUnits, must, useLoad } from '../lib/data'
import type { Account, Category, Establishment, Lang, Profile, Unit } from '../lib/types'
import { Badge, Button, Card, Choice, Field, Input, Loading, Money, NumInput, PageTitle, Sheet, toast } from '../components/ui'
import { LangSwitch } from '../components/LangSwitch'
import { cleanIban, customerMessage, DEFAULT_MSG, ibanOk, PLACEHOLDERS, PRESETS, SAMPLE_BOOKING, templateOf, type MsgSettings, type MsgStyle, type UrduScript } from '../lib/whatsapp'

export default function Settings() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [pinOpen, setPinOpen] = useState<Profile | null>(null)
  return (
    <div>
      <PageTitle>{t('settings')}</PageTitle>
      <Card className="mb-6 flex flex-wrap gap-3 items-center justify-between">
        <div><div className="font-extrabold">{t('myAccount')}: {profile?.name}</div><div className="text-stone-500 num">{profile?.phone}</div></div>
        <div className="flex gap-2 items-center"><LangSwitch /><Button variant="light" onClick={() => setPinOpen(profile)}>🔑 {t('changePin')}</Button></div>
      </Card>
      <StaffSection onPin={setPinOpen} />
      <EstablishmentsSection />
      <MessagesSection />
      <AccountsSection />
      <CategoriesSection />
      <UnitsSection />
      <PinSheet user={pinOpen} onClose={() => setPinOpen(null)} />
    </div>
  )
}

function Section({ title, onAdd, children }: { title: string; onAdd?: () => void; children: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <section className="mb-8">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-xl font-extrabold">{title}</h2>
        {onAdd && <Button variant="light" onClick={onAdd}>➕ {t('add')}</Button>}
      </div>
      {children}
    </section>
  )
}

function PinSheet({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const { t } = useI18n()
  const [pin, setPin] = useState('')
  useEffect(() => setPin(''), [user])
  async function save() {
    const { error } = await supabase.rpc('set_pin', { p_user: user!.id, p_pin: pin })
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); onClose()
  }
  return (
    <Sheet open={!!user} onClose={onClose} title={`🔑 ${t('changePin')} — ${user?.name ?? ''}`} footer={<Button big disabled={pin.length < 4} onClick={save}>✓ {t('save')}</Button>}>
      <Field label={t('newPin')} hint={t('pinHelp')}>
        <NumInput value={pin} onChange={(v) => setPin(v.replace(/\D/g, '').slice(0, 6))} className="!text-3xl text-center tracking-[0.5em]" inputMode="numeric" />
      </Field>
    </Sheet>
  )
}

function StaffSection({ onPin }: { onPin: (p: Profile) => void }) {
  const { t } = useI18n()
  const { profile: me } = useAuth()
  const { data, loading, reload } = useLoad(loadStaff)
  const [form, setForm] = useState<Profile | 'new' | null>(null)
  const [f, setF] = useState({ name: '', phone: '', pin: '', role: 'worker' as Profile['role'], lang: 'ur' as Lang, can_collect: true, active: true, urdu_script: 'arabic' as UrduScript })
  const editing = form && form !== 'new' ? form : null
  useEffect(() => {
    if (!form) return
    setF(editing ? { name: editing.name, phone: editing.phone, pin: '', role: editing.role, lang: editing.lang, can_collect: editing.can_collect, active: editing.active, urdu_script: editing.urdu_script ?? 'arabic' }
      : { name: '', phone: '', pin: '', role: 'worker', lang: 'ur', can_collect: true, active: true, urdu_script: 'arabic' })
  }, [form]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!f.name.trim()) return toast(t('name') + '?', true)
    const phone = normalizePhone(f.phone)
    try {
      if (editing) {
        if (editing.id === me?.id && (f.role !== 'owner' || !f.active)) return toast(t('error'), true)
        must(await supabase.from('profiles').update({ name: f.name.trim(), role: f.role, lang: f.lang, can_collect: f.can_collect, active: f.active, urdu_script: f.urdu_script }).eq('id', editing.id))
        if (phone !== editing.phone) must(await supabase.rpc('update_staff_phone', { p_user: editing.id, p_phone: phone }))
      } else {
        must(await supabase.rpc('create_staff', { p_name: f.name.trim(), p_phone: phone, p_pin: f.pin, p_role: f.role, p_lang: f.lang, p_can_collect: f.can_collect }))
        if (f.urdu_script !== 'arabic') must(await supabase.from('profiles').update({ urdu_script: f.urdu_script }).eq('phone', phone))
      }
      toast(t('saved')); reload(); setForm(null)
    } catch (e) { toast(errText(e, t), true) }
  }

  return (
    <Section title={`👷 ${t('staff')}`} onAdd={() => setForm('new')}>
      {loading ? <Loading /> : (
        <div className="space-y-2">
          {(data ?? []).map((p) => (
            <Card key={p.id} className={`!p-3 flex justify-between items-center ${!p.active ? 'opacity-50' : ''}`} onClick={() => setForm(p)}>
              <div>
                <div className="font-extrabold">{p.role === 'owner' ? '👑' : '👷'} {p.name}</div>
                <div className="text-stone-500 text-sm"><span className="num">{p.phone}</span> · {LANGS.find((l) => l.code === p.lang)?.label}</div>
              </div>
              {!p.active ? <Badge>{t('inactive')}</Badge> : <Badge tone={p.role === 'owner' ? 'amber' : 'blue'}>{p.role === 'owner' ? t('owner').split(' (')[0] : t('workerRole')}</Badge>}
            </Card>
          ))}
        </div>
      )}
      <Sheet open={!!form} onClose={() => setForm(null)} title={editing ? editing.name : t('newStaff')} footer={<Button big disabled={!editing && f.pin.length < 4} onClick={save}>✓ {t('save')}</Button>}>
        <Field label={t('name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('phone')}><Input type="tel" dir="ltr" className="num" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="05xxxxxxxx" /></Field>
        {!editing && (
          <Field label={t('pin')} hint={t('pinHelp')}>
            <NumInput value={f.pin} onChange={(v) => setF({ ...f, pin: v.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" className="tracking-[0.4em]" />
          </Field>
        )}
        <Field label={t('role')}>
          <Choice value={f.role} cols={2} onChange={(r) => setF({ ...f, role: r, lang: r === 'owner' ? 'ar' : f.lang })} options={[{ v: 'worker', label: `👷 ${t('workerRole')}` }, { v: 'owner', label: `👑 ${t('owner')}` }]} />
        </Field>
        <Field label={t('language')}>
          <Choice value={f.lang} onChange={(l) => setF({ ...f, lang: l })} options={LANGS.map((l) => ({ v: l.code, label: l.label }))} />
        </Field>
        {f.role === 'worker' && (
          <Field label={`💬 ${t('urduScript')}`} hint={t('urduScriptHint')}>
            <Choice value={f.urdu_script} cols={2} onChange={(v) => setF({ ...f, urdu_script: v })} options={[
              { v: 'arabic', label: <span><span className="block text-xl">نئی بکنگ</span><span className="text-xs">{t('urduArabic')}</span></span> },
              { v: 'roman', label: <span><span className="block text-xl" dir="ltr">Nayi Booking</span><span className="text-xs">{t('urduRoman')}</span></span> },
            ]} />
          </Field>
        )}
        {f.role === 'worker' && (
          <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.can_collect} onChange={(e) => setF({ ...f, can_collect: e.target.checked })} />{t('canCollect')}</label>
        )}
        {editing && editing.id !== me?.id && (
          <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />{t('active')}</label>
        )}
        {editing && <Button variant="light" className="w-full" onClick={() => { setForm(null); onPin(editing) }}>🔑 {t('changePin')}</Button>}
      </Sheet>
    </Section>
  )
}

const accIcon = { cash: '💵', card: '💳', bank: '🏦' } as const

function AccountsSection() {
  const { t } = useI18n()
  const { data, loading, reload } = useLoad(loadAccountsWithBalance)
  const ests = useLoad(loadEstablishments)
  const estList = ests.data ?? []
  const [form, setForm] = useState<Account | 'new' | null>(null)
  const editing = form && form !== 'new' ? form : null
  const [f, setF] = useState({ name: '', type: 'bank' as Account['type'], bank_name: '', iban: '', opening_balance: '', active: true, establishment_id: '' })
  useEffect(() => {
    if (!form) return
    const main = estList.find((e) => e.is_main)?.id ?? ''
    setF({ name: editing?.name ?? '', type: editing?.type ?? 'bank', bank_name: editing?.bank_name ?? '', iban: editing?.iban ?? '', opening_balance: editing?.opening_balance?.toString() ?? '', active: editing?.active ?? true, establishment_id: editing?.establishment_id ?? main })
  }, [form]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!f.name.trim()) return toast(t('name') + '?', true)
    if (f.type === 'bank' && f.iban.trim() && !ibanOk(f.iban)) return toast(t('ibanBad'), true)
    const row = { name: f.name.trim(), type: f.type, bank_name: f.bank_name || null, iban: f.type === 'bank' && f.iban.trim() ? cleanIban(f.iban) : null, opening_balance: Number(f.opening_balance) || 0, active: f.active }
    const { error } = editing ? await supabase.from('accounts').update(row).eq('id', editing.id) : await supabase.from('accounts').insert({ ...row, establishment_id: f.establishment_id })
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  async function remove() {
    if (!editing || !confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('accounts').delete().eq('id', editing.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  return (
    <Section title={`🏦 ${t('accounts')}`} onAdd={() => setForm('new')}>
      {loading ? <Loading /> : estList.map((e) => (
        <div key={e.id} className="mb-3">
          <div className={`font-extrabold mb-1 ${e.is_main ? 'text-brand-700' : 'text-violet-700'}`}>{e.is_main ? '🏢' : '👴'} {e.name}</div>
          <div className="space-y-2">
            {(data ?? []).filter((a) => a.establishment_id === e.id).map((a) => (
              <Card key={a.id} onClick={() => setForm(a)} className={`!p-3 flex justify-between ${!a.active ? 'opacity-50' : ''}`}>
                <span className="font-bold">{accIcon[a.type]} {a.name}</span><Money v={a.balance} className="font-extrabold" />
              </Card>
            ))}
          </div>
        </div>
      ))}
      <Sheet open={!!form} onClose={() => setForm(null)} title={editing ? editing.name : t('newAccount')} footer={<Button big onClick={save}>✓ {t('save')}</Button>}>
        {!editing && estList.length > 1 && (
          <Field label={t('forEst')}>
            <Choice value={f.establishment_id} cols={estList.length} onChange={(v) => setF({ ...f, establishment_id: v })}
              options={estList.map((e) => ({ v: e.id, label: `${e.is_main ? '🏢' : '👴'} ${e.is_main ? t('myEst') : e.name}` }))} />
          </Field>
        )}
        <Field label={t('accountType')}>
          <Choice value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ v: 'cash', label: `💵 ${t('cash')}` }, { v: 'card', label: `💳 ${t('card')}` }, { v: 'bank', label: `🏦 ${t('bank')}` }]} />
        </Field>
        <Field label={t('name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="الراجحي - الحساب الجاري" /></Field>
        {f.type === 'bank' && (
          <>
            <Field label={t('bankName')}><Input value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })} /></Field>
            <Field label={`${t('iban')} (${t('optional')})`}><Input dir="ltr" value={f.iban} onChange={(e) => setF({ ...f, iban: e.target.value })} placeholder="SA..." /></Field>
          </>
        )}
        <Field label={t('openingBalance')}><NumInput value={f.opening_balance} onChange={(v) => setF({ ...f, opening_balance: v })} placeholder="0" /></Field>
        {editing && <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />{t('active')}</label>}
        {editing && <button onClick={remove} className="mt-4 text-sm text-stone-400 underline">{t('delete')}</button>}
      </Sheet>
    </Section>
  )
}

function CategoriesSection() {
  const { t, lang } = useI18n()
  const { data, reload } = useLoad(async () => must(await supabase.from('categories').select('*').order('kind').order('sort')) as Category[])
  const [form, setForm] = useState<Category | 'new' | null>(null)
  const editing = form && form !== 'new' ? form : null
  const [f, setF] = useState({ kind: 'expense' as Category['kind'], name_ar: '', name_en: '', name_ur: '', icon: '📌', active: true })
  useEffect(() => {
    if (!form) return
    setF(editing ? { kind: editing.kind, name_ar: editing.name_ar, name_en: editing.name_en, name_ur: editing.name_ur, icon: editing.icon, active: editing.active }
      : { kind: 'expense', name_ar: '', name_en: '', name_ur: '', icon: '📌', active: true })
  }, [form]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!f.name_ar.trim()) return toast(t('nameAr') + '?', true)
    const row = { ...f, name_en: f.name_en || f.name_ar, name_ur: f.name_ur || f.name_ar }
    const { error } = editing ? await supabase.from('categories').update(row).eq('id', editing.id) : await supabase.from('categories').insert({ ...row, sort: 50 })
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  return (
    <Section title={`🏷️ ${t('categories')}`} onAdd={() => setForm('new')}>
      <div className="flex flex-wrap gap-2">
        {(data ?? []).map((c) => (
          <button key={c.id} onClick={() => setForm(c)}
            className={`rounded-full px-3 py-1.5 font-bold border ${c.kind === 'income' ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'} ${!c.active ? 'opacity-40 line-through' : ''}`}>
            {c.icon} {locName(c, lang)}
          </button>
        ))}
      </div>
      <Sheet open={!!form} onClose={() => setForm(null)} title={editing ? locName(editing, lang) : t('add')} footer={<Button big onClick={save}>✓ {t('save')}</Button>}>
        <Field label={t('category')}>
          <Choice value={f.kind} cols={2} onChange={(k) => setF({ ...f, kind: k })} options={[{ v: 'income', label: `➕ ${t('income')}` }, { v: 'expense', label: `➖ ${t('expense')}` }]} />
        </Field>
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <Field label={t('icon')}><Input value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} className="text-center" /></Field>
          <Field label={t('nameAr')}><Input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
        </div>
        <Field label={t('nameUr')}><Input value={f.name_ur} onChange={(e) => setF({ ...f, name_ur: e.target.value })} /></Field>
        <Field label={t('nameEn')}><Input dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        {editing && <label className="flex items-center gap-3 mb-3 font-bold"><input type="checkbox" className="w-6 h-6" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />{t('active')}</label>}
      </Sheet>
    </Section>
  )
}

function UnitsSection() {
  const { t, lang } = useI18n()
  const { data, reload } = useLoad(loadUnits)
  const [form, setForm] = useState<Unit | 'new' | null>(null)
  const editing = form && form !== 'new' ? form : null
  const [f, setF] = useState({ name_ar: '', name_en: '', name_ur: '' })
  useEffect(() => { if (form) setF({ name_ar: editing?.name_ar ?? '', name_en: editing?.name_en ?? '', name_ur: editing?.name_ur ?? '' }) }, [form]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!f.name_ar.trim()) return toast(t('nameAr') + '?', true)
    const row = { name_ar: f.name_ar, name_en: f.name_en || f.name_ar, name_ur: f.name_ur || f.name_ar }
    const { error } = editing ? await supabase.from('units').update(row).eq('id', editing.id) : await supabase.from('units').insert(row)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  async function remove() {
    if (!editing || !confirm(t('confirmDelete'))) return
    const { error } = await supabase.from('units').delete().eq('id', editing.id)
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  return (
    <Section title={`📏 ${t('units')}`} onAdd={() => setForm('new')}>
      <div className="flex flex-wrap gap-2">
        {(data ?? []).map((u) => <button key={u.id} onClick={() => setForm(u)} className="rounded-full px-3 py-1.5 font-bold bg-white border">{locName(u, lang)}</button>)}
      </div>
      <Sheet open={!!form} onClose={() => setForm(null)} title={editing ? locName(editing, lang) : t('add')} footer={<Button big onClick={save}>✓ {t('save')}</Button>}>
        <Field label={t('nameAr')}><Input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} placeholder="رد" /></Field>
        <Field label={t('nameUr')}><Input value={f.name_ur} onChange={(e) => setF({ ...f, name_ur: e.target.value })} /></Field>
        <Field label={t('nameEn')}><Input dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        {editing && <button onClick={remove} className="mt-4 text-sm text-stone-400 underline">{t('delete')}</button>}
      </Sheet>
    </Section>
  )
}


function EstablishmentsSection() {
  const { t } = useI18n()
  const { data, reload } = useLoad(loadEstablishments)
  const [form, setForm] = useState<Establishment | 'new' | null>(null)
  const editing = form && form !== 'new' ? form : null
  const [name, setName] = useState('')
  useEffect(() => { if (form) setName(editing?.name ?? '') }, [form]) // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!name.trim()) return toast(t('name') + '?', true)
    const { error } = editing
      ? await supabase.from('establishments').update({ name: name.trim() }).eq('id', editing.id)
      : await supabase.from('establishments').insert({ name: name.trim(), sort: 50 })
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); reload(); setForm(null)
  }
  return (
    <Section title={`🏢 ${t('establishments')}`} onAdd={() => setForm('new')}>
      <div className="space-y-2">
        {(data ?? []).map((e) => (
          <Card key={e.id} onClick={() => setForm(e)} className="!p-3 flex justify-between items-center">
            <span className="font-bold">{e.is_main ? '🏢' : '👴'} {e.name}</span>
            <span className="text-stone-400">✏️</span>
          </Card>
        ))}
      </div>
      <Sheet open={!!form} onClose={() => setForm(null)} title={editing ? editing.name : t('establishment')} footer={<Button big onClick={save}>✓ {t('save')}</Button>}>
        <Field label={t('name')}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </Sheet>
    </Section>
  )
}

const STYLE_ICON: Record<MsgStyle, string> = { natural: '🙂', friendly: '🤝', formal: '🎩', firm: '⚠️', custom: '✍️' }

/** Customer WhatsApp message: pick a ready style or write your own template with fill-in fields; live preview. */
function MessagesSection() {
  const { t } = useI18n()
  const [cur, setCur] = useState<MsgSettings>(DEFAULT_MSG)
  const [draft, setDraft] = useState<MsgSettings | null>(null)
  const [ibans, setIbans] = useState<Account[]>([])
  const area = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  // put the cursor right after an inserted field once the new text is on screen
  useLayoutEffect(() => {
    const el = area.current
    if (el && caret.current != null) { el.focus(); el.setSelectionRange(caret.current, caret.current); caret.current = null }
  }, [draft?.template])
  useEffect(() => { loadMsgSettings().then(setCur); loadIbanAccounts().then((a) => setIbans(a.slice(0, 1))) }, [])

  const styles: MsgStyle[] = ['natural', 'friendly', 'formal', 'firm', 'custom']
  function pick(st: MsgStyle) {
    if (!draft) return
    // starting a custom message: begin from the style that was showing, so there is something to edit
    setDraft(st === 'custom' ? { style: 'custom', template: draft.style === 'custom' ? draft.template : templateOf(draft) } : { ...draft, style: st })
  }
  function insert(ph: string) {
    if (!draft) return
    const el = area.current
    const tpl = draft.template ?? ''
    const at = el ? Math.min(el.selectionStart, tpl.length) : tpl.length
    const end = el ? Math.min(el.selectionEnd, tpl.length) : at
    const tag = `{${ph}}`
    caret.current = at + tag.length
    setDraft({ ...draft, template: tpl.slice(0, at) + tag + tpl.slice(end) })
  }
  async function save() {
    if (!draft) return
    if (draft.style === 'custom' && !draft.template?.trim()) return toast(t('msgEmpty'), true)
    try { await saveMsgSettings(draft); setCur(draft); setDraft(null); toast(t('saved')) } catch (e) { toast(errText(e, t), true) }
  }
  const show = draft ?? cur
  const preview = customerMessage(SAMPLE_BOOKING, 500, ibans, show)

  return (
    <Section title={`💬 ${t('waMessages')}`}>
      <Card onClick={() => setDraft({ ...cur })} className="!p-3 flex justify-between items-center">
        <div>
          <div className="font-extrabold">👤 {t('customerMsgStyle')}</div>
          <div className="text-stone-500 text-sm">{t('workerMsgNote')}</div>
        </div>
        <Badge tone="amber">{STYLE_ICON[cur.style]} {t(`style_${cur.style}`)}</Badge>
      </Card>
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={`💬 ${t('customerMsgStyle')}`} footer={<Button big onClick={save}>✓ {t('save')}</Button>}>
        {draft && <>
          <div className="grid grid-cols-2 gap-2 mb-4">
            {styles.map((st) => (
              <button key={st} type="button" onClick={() => pick(st)} aria-pressed={draft.style === st}
                className={`rounded-2xl border-2 p-3 text-start ${st === 'custom' ? 'col-span-2' : ''} ${draft.style === st ? 'border-brand-600 bg-brand-50' : 'border-stone-200 bg-white'}`}>
                <div className="font-extrabold text-lg">{STYLE_ICON[st]} {t(`style_${st}`)}</div>
                <div className="text-xs text-stone-500">{t(`styleHint_${st}`)}</div>
              </button>
            ))}
          </div>
          {draft.style === 'custom' && <>
            <Field label={`✍️ ${t('writeMsg')}`} hint={t('writeMsgHint')}>
              <textarea ref={area} dir="rtl" rows={12} value={draft.template ?? ''} onChange={(e) => setDraft({ ...draft, template: e.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </Field>
            <div className="font-bold text-stone-600 mb-2 -mt-1">{t('tapToInsert')}</div>
            <div className="flex flex-wrap gap-2 mb-4">
              {PLACEHOLDERS.map((ph) => (
                <button key={ph} type="button" onClick={() => insert(ph)} className="rounded-full border-2 border-brand-300 bg-white px-3 py-1.5 font-bold text-brand-800">+ {ph}</button>
              ))}
            </div>
            <button type="button" onClick={() => setDraft({ ...draft, template: PRESETS.natural })} className="text-sm underline text-stone-500 mb-4">{t('resetMsg')}</button>
          </>}
          <div className="font-extrabold mb-2">👁️ {t('preview')}</div>
          <div className="rounded-2xl bg-[#e5ddd5] p-3">
            <div className="ms-auto max-w-[92%] rounded-2xl rounded-se-sm bg-[#dcf8c6] p-3 shadow-sm whitespace-pre-wrap text-[15px] leading-relaxed">{preview}</div>
          </div>
        </>}
      </Sheet>
    </Section>
  )
}
