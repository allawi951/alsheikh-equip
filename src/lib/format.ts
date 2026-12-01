import type { Lang } from './types'

const locale = (l: Lang) => (l === 'en' ? 'en-GB' : l === 'ur' ? 'en-GB' : 'ar-SA-u-nu-latn-ca-gregory')

export function money(n: number | null | undefined) {
  const v = Number(n ?? 0)
  return v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })
}
export function qtyFmt(n: number | null | undefined) {
  return Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 3 })
}
export function fmtDate(d: string | Date, l: Lang) {
  const x = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T00:00:00' : d) : d
  return x.toLocaleDateString(locale(l), { day: 'numeric', month: 'short', year: 'numeric' })
}
export function fmtDay(d: Date, l: Lang) {
  return d.toLocaleDateString(locale(l), { weekday: 'short', day: 'numeric' })
}
export function fmtTime(d: string | Date, l: Lang) {
  const x = typeof d === 'string' ? new Date(d) : d
  return x.toLocaleTimeString(locale(l), { hour: 'numeric', minute: '2-digit' })
}
export function fmtDateTime(d: string, l: Lang) {
  return `${fmtDate(d, l)} ${fmtTime(d, l)}`
}
/** yyyy-mm-dd in local time */
export function ymd(d: Date = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** value for <input type="datetime-local"> */
export function localDT(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${ymd(d)}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export function monthRange(offset = 0) {
  const n = new Date()
  const a = new Date(n.getFullYear(), n.getMonth() + offset, 1)
  const b = new Date(n.getFullYear(), n.getMonth() + offset + 1, 0)
  return { from: ymd(a), to: ymd(b) }
}
export function yearRange() {
  const y = new Date().getFullYear()
  return { from: `${y}-01-01`, to: `${y}-12-31` }
}
export function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x }

/** Download rows as a CSV that Excel opens correctly with Arabic text. */
export function downloadCSV(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : filename + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function shareWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
}
