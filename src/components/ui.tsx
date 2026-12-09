import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { useI18n } from '../lib/i18n'
import { toLatinDigits } from '../lib/supabase'

type Variant = 'primary' | 'green' | 'red' | 'ghost' | 'light'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white active:bg-brand-700',
  green: 'bg-emerald-600 text-white active:bg-emerald-700',
  red: 'bg-rose-600 text-white active:bg-rose-700',
  ghost: 'bg-transparent text-stone-700 active:bg-stone-200',
  light: 'bg-white text-stone-800 border border-stone-300 active:bg-stone-100',
}

export function Button({ variant = 'primary', big, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; big?: boolean }) {
  return (
    <button
      {...p}
      className={`rounded-2xl font-bold disabled:opacity-50 transition-colors ${big ? 'px-5 py-4 text-lg' : 'px-4 py-2.5'} ${variants[variant]} ${className}`}
    />
  )
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`bg-white rounded-2xl shadow-sm border border-stone-200 p-4 ${onClick ? 'cursor-pointer active:bg-stone-50' : ''} ${className}`}>
      {children}
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className="block mb-3">
      <span id={id} className="block text-sm font-bold text-stone-600 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-stone-500 mt-1">{hint}</span>}
    </div>
  )
}

const inputCls = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-lg focus:outline-none focus:ring-2 focus:ring-brand-500'

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={`${inputCls} ${p.className ?? ''}`} />
}

/** Number input that accepts Arabic digits too. Value is a string. */
export function NumInput({ value, onChange, className = '', ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  return (
    <input
      {...p}
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(toLatinDigits(e.target.value).replace(/[^\d.-]/g, ''))}
      className={`${inputCls} num text-start ${className}`}
      dir="ltr"
    />
  )
}

export function Select({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={`${inputCls} ${p.className ?? ''}`}>{children}</select>
}

export function TextArea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={2} {...p} className={`${inputCls} ${p.className ?? ''}`} />
}

/*
 * Phone/browser "back" closes the top sheet instead of leaving the page.
 * One history entry is kept while at least one sheet is open.
 */
type SheetEntry = { close: () => void; popped: boolean }
const sheetStack: SheetEntry[] = []
let historyPushed = false
let ignorePops = 0
function syncHistory() {
  setTimeout(() => {
    if (sheetStack.length && !historyPushed) {
      history.pushState({ ...(history.state ?? {}), sheet: true }, '')
      historyPushed = true
    } else if (!sheetStack.length && historyPushed) {
      historyPushed = false
      ignorePops++
      history.back()
    }
  }, 0)
}
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops) { ignorePops--; return }
    if (!historyPushed) return
    historyPushed = false
    const top = sheetStack[sheetStack.length - 1]
    if (top) { top.popped = true; top.close() }
    syncHistory()
  })
}
function useBackButtonClose(open: boolean, onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    if (!open) return
    const entry: SheetEntry = { close: () => ref.current(), popped: false }
    sheetStack.push(entry)
    syncHistory()
    return () => {
      const i = sheetStack.indexOf(entry)
      if (i >= 0) sheetStack.splice(i, 1)
      syncHistory()
    }
  }, [open])
}

/**
 * Full-screen sheet on phones (uses dvh so Safari's toolbars never hide the header),
 * centered card on larger screens. Header has a clear "Back" button and the footer
 * always shows the form's action (e.g. Save) next to a Cancel button.
 */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const { t, dir } = useI18n()
  useBackButtonClose(open, onClose)
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-stretch sm:items-center justify-center no-print" onClick={onClose}>
      <div
        className="bg-stone-50 w-full sm:max-w-lg h-dvh sm:h-auto sm:max-h-[90dvh] flex flex-col sm:rounded-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={title}
      >
        <div className="shrink-0 bg-white border-b border-stone-200 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2 px-3 py-2.5">
            <button onClick={onClose} className="shrink-0 flex items-center gap-1 rounded-xl bg-stone-100 active:bg-stone-200 px-3 py-2 font-bold text-stone-700">
              <span className="text-xl leading-none">{dir === 'rtl' ? '→' : '←'}</span>{t('back')}
            </button>
            <h2 className="text-xl font-extrabold truncate flex-1 text-center pe-16">{title}</h2>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        <div className="shrink-0 bg-white border-t border-stone-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex gap-2">
          {footer && <div className="flex-1 [&>button]:w-full">{footer}</div>}
          <Button big variant="light" className={footer ? 'w-28 shrink-0' : 'w-full'} onClick={onClose}>{footer ? t('cancel') : t('close')}</Button>
        </div>
      </div>
    </div>
  )
}

/** Row of big toggle buttons for picking one value. */
export function Choice<T extends string>({ value, onChange, options, cols = 3 }: { value: T; onChange: (v: T) => void; options: { v: T; label: ReactNode; cls?: string }[]; cols?: number }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button
          type="button"
          key={o.v}
          onClick={() => onChange(o.v)}
          className={`rounded-xl px-2 py-3 font-bold border-2 text-center leading-tight ${value === o.v ? (o.cls ?? 'border-brand-600 bg-brand-50 text-brand-700') : 'border-stone-200 bg-white text-stone-700'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Money({ v, className = '', sign = '' }: { v: number | null | undefined; className?: string; sign?: string }) {
  const { t } = useI18n()
  return <span className={className}><span className="num">{sign}{Number(v ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span> <span className="text-[0.75em] opacity-70">{t('sar')}</span></span>
}

export function Stat({ label, value, tone = 'stone', icon }: { label: string; value: ReactNode; tone?: 'green' | 'red' | 'stone' | 'brand'; icon?: string }) {
  const tones = { green: 'text-emerald-700', red: 'text-rose-700', stone: 'text-stone-800', brand: 'text-brand-700' }
  return (
    <Card className="!p-3">
      <div className="text-sm text-stone-500 font-bold flex items-center gap-1">{icon && <span>{icon}</span>}{label}</div>
      <div className={`text-2xl font-extrabold mt-1 ${tones[tone]}`}>{value}</div>
    </Card>
  )
}

export function Empty({ text }: { text?: string }) {
  const { t } = useI18n()
  return <div className="text-center text-stone-400 py-10 text-lg">{text ?? t('nothing')}</div>
}

export function Loading() {
  const { t } = useI18n()
  return <div className="text-center text-stone-400 py-10">{t('loading')}</div>
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-4">
      <h1 className="text-2xl font-extrabold">{children}</h1>
      {action}
    </div>
  )
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'green' | 'red' | 'amber' | 'blue' | 'stone' }) {
  const c = {
    green: 'bg-emerald-100 text-emerald-800',
    red: 'bg-rose-100 text-rose-800',
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-sky-100 text-sky-800',
    stone: 'bg-stone-200 text-stone-700',
  }[tone]
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-bold whitespace-nowrap ${c}`}>{children}</span>
}

/** Small toast for "saved" / errors. */
let pushToast: (m: string, bad?: boolean) => void = () => {}
export function toast(m: string, bad = false) { pushToast(m, bad) }
export function Toaster() {
  const [msg, setMsg] = useState<{ m: string; bad: boolean } | null>(null)
  useEffect(() => {
    let timer: number
    pushToast = (m, bad = false) => {
      setMsg({ m, bad })
      clearTimeout(timer)
      timer = window.setTimeout(() => setMsg(null), bad ? 5000 : 2200)
    }
  }, [])
  if (!msg) return null
  return (
    <div className="fixed top-4 inset-x-4 z-[60] flex justify-center pointer-events-none no-print">
      <div className={`rounded-2xl px-5 py-3 font-bold shadow-lg text-white ${msg.bad ? 'bg-rose-600' : 'bg-emerald-600'}`}>{msg.m}</div>
    </div>
  )
}

/** Period picker used in finance and reports. */
export function PeriodPicker({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="grid grid-cols-2 gap-2">
      <Field label={t('from')}><Input type="date" value={from} onChange={(e) => onChange(e.target.value, to)} /></Field>
      <Field label={t('to')}><Input type="date" value={to} onChange={(e) => onChange(from, e.target.value)} /></Field>
    </div>
  )
}

/** Invoice photo/PDF picker: camera or gallery/files, with a small preview. */
export function FilePick({ file, onChange }: { file: File | null; onChange: (f: File | null) => void }) {
  const { t } = useI18n()
  const cam = useRef<HTMLInputElement>(null)
  const gal = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setUrl(null); return }
    const u = URL.createObjectURL(file); setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  const pick = (e: { target: HTMLInputElement }) => { onChange(e.target.files?.[0] ?? null); e.target.value = '' }
  return (
    <div>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
      <input ref={gal} type="file" accept="image/*,application/pdf" className="hidden" onChange={pick} />
      {file ? (
        <div className="flex items-center gap-3">
          {url ? <img src={url} className="w-20 h-20 object-cover rounded-xl border" alt="" /> : <span className="text-4xl">📄</span>}
          <div className="min-w-0 flex-1 text-sm text-stone-600 truncate">{file.name}</div>
          <Button type="button" variant="light" onClick={() => onChange(null)}>{t('removePhoto')}</Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="light" onClick={() => cam.current?.click()}>📷 {t('camera')}</Button>
          <Button type="button" variant="light" onClick={() => gal.current?.click()}>🖼️ {t('gallery')}</Button>
        </div>
      )}
    </div>
  )
}
