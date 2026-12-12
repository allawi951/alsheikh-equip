// Non-tax customer invoice for a booking, rendered as an image-based A4 PDF so Arabic shapes correctly.
import { supabase } from './supabase'
import { must } from './data'
import { fmtDate, fmtDateTime, money } from './format'
import type { Account, Booking } from './types'

export const ORG_NAME = 'مؤسسة أحمد إبراهيم الشيخ علي'
const UNIT: Record<string, string> = { hour: 'ساعة', day: 'يوم', trip: 'رحلة' }

type Pay = { tx_date: string; amount: number; created_at?: string; account: { name: string } | null }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const sar = (n: number) => `<span dir="ltr" style="unicode-bidi:isolate">${money(n)}</span> ر.س`

/** Payments linked to the booking (all its machines); one payment split over machines shows as one line. */
export async function loadBookingPayments(b: Booking) {
  const ids = (b.items ?? [b]).map((r) => r.id)
  const r = must(await supabase.from('transactions').select('tx_date, amount, created_at, account:accounts!transactions_account_id_fkey(name)')
    .in('booking_id', ids).eq('kind', 'income').order('tx_date').order('created_at')) as unknown as Pay[]
  const out = new Map<string, Pay>()
  for (const p of r) {
    const k = `${p.tx_date}|${p.account?.name ?? ''}|${(p.created_at ?? '').slice(0, 19)}`
    const cur = out.get(k)
    out.set(k, cur ? { ...cur, amount: Number(cur.amount) + Number(p.amount) } : p)
  }
  return [...out.values()]
}

export function invoiceNo(b: Booking) { return `INV-${b.invoice_no ?? b.id.slice(0, 6).toUpperCase()}` }

export function invoiceHtml(b: Booking, paid: number, pays: Pay[], ibans: Account[]) {
  const lines = (b.items ?? [b]).filter((r) => r.status !== 'cancelled' || b.status === 'cancelled')
  const total = Number(b.total)
  const remaining = Math.max(0, total - paid)
  const linked = pays.reduce((s, p) => s + Number(p.amount), 0)
  const rows = pays.map((p) => [fmtDate(p.tx_date, 'ar'), p.account?.name ?? '', Number(p.amount)] as const)
  if (paid - linked > 0.009) rows.push(['—', 'دفعات سابقة من حساب العميل', paid - linked])
  const state = remaining <= 0.009 ? ['مدفوعة بالكامل', '#047857', '#ecfdf5'] : paid > 0 ? ['مدفوعة جزئياً', '#b45309', '#fffbeb'] : ['غير مدفوعة', '#be123c', '#fff1f2']
  const td = 'padding:10px 12px;border-bottom:1px solid #e7e5e4;'
  const th = 'padding:10px 12px;background:#44403c;color:#fff;font-weight:800;text-align:right;'

  return `
<div dir="rtl" style="width:794px;min-height:1123px;box-sizing:border-box;padding:48px 52px;background:#fff;color:#1c1917;font-family:'Segoe UI',Tahoma,'Noto Naskh Arabic','Geeza Pro',Arial,sans-serif;font-size:16px;line-height:1.6">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:4px solid #b45309;padding-bottom:18px">
    <div style="display:flex;gap:14px;align-items:center">
      <div style="width:64px;height:64px;border-radius:14px;background:#b45309;display:flex;align-items:center;justify-content:center;font-size:36px">🚜</div>
      <div>
        <div style="font-size:24px;font-weight:900">${esc(ORG_NAME)}</div>
        <div style="color:#78716c">تأجير المعدات الثقيلة</div>
      </div>
    </div>
    <div style="text-align:left">
      <div style="font-size:30px;font-weight:900;color:#b45309">فاتورة</div>
      <div style="font-weight:800" dir="ltr">${esc(invoiceNo(b))}</div>
      <div style="color:#78716c;font-size:13px">فاتورة غير ضريبية</div>
    </div>
  </div>

  <div style="display:flex;gap:16px;margin:22px 0">
    <div style="flex:1;background:#fafaf9;border:1px solid #e7e5e4;border-radius:14px;padding:14px 16px">
      <div style="color:#78716c;font-size:13px;font-weight:700">العميل</div>
      <div style="font-size:19px;font-weight:900">${esc(b.customer?.name ?? '—')}</div>
      ${b.customer?.phone ? `<div dir="ltr" style="text-align:right">${esc(b.customer.phone)}</div>` : ''}
    </div>
    <div style="flex:1;background:#fafaf9;border:1px solid #e7e5e4;border-radius:14px;padding:14px 16px">
      <div style="color:#78716c;font-size:13px;font-weight:700">تاريخ الفاتورة</div>
      <div style="font-weight:800">${esc(fmtDate(new Date(), 'ar'))}</div>
      <div style="color:#78716c;font-size:13px;font-weight:700;margin-top:4px">مدة العمل</div>
      <div style="font-size:14px">${esc(fmtDateTime(b.start_at, 'ar'))} ← ${esc(fmtDateTime(b.end_at, 'ar'))}</div>
      ${b.location ? `<div style="font-size:14px">📍 ${esc(b.location)}</div>` : ''}
    </div>
  </div>

  <table style="width:100%;border-collapse:collapse;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden">
    <thead><tr>
      <th style="${th}">الخدمة</th><th style="${th}">الوحدة</th><th style="${th}">الكمية</th><th style="${th}">سعر الوحدة</th><th style="${th}">الإجمالي</th>
    </tr></thead>
    <tbody>${lines.map((r) => `<tr>
      <td style="${td}font-weight:800">تأجير ${esc(r.equipment?.name ?? 'معدة')}</td>
      <td style="${td}">${UNIT[r.pricing_type] ?? ''}</td>
      <td style="${td}" dir="ltr">${esc(r.qty)}</td>
      <td style="${td}">${sar(Number(r.rate))}</td>
      <td style="${td}font-weight:800">${sar(Number(r.total))}</td>
    </tr>`).join('')}${lines.length > 1 ? `<tr style="background:#fafaf9"><td colspan="4" style="${td}font-weight:900">الإجمالي</td><td style="${td}font-weight:900">${sar(total)}</td></tr>` : ''}</tbody>
  </table>

  <div style="display:flex;gap:20px;margin-top:22px;align-items:flex-start">
    <div style="flex:1.2">
      <div style="font-weight:900;margin-bottom:6px">الدفعات المستلمة</div>
      ${rows.length ? `<table style="width:100%;border-collapse:collapse;font-size:14px">
        ${rows.map((r) => `<tr><td style="${td}">${esc(r[0])}</td><td style="${td}">${esc(r[1])}</td><td style="${td}font-weight:800;color:#047857">${sar(r[2])}</td></tr>`).join('')}
      </table>` : '<div style="color:#78716c">لا توجد دفعات بعد</div>'}
    </div>
    <div style="flex:1;border:2px solid #e7e5e4;border-radius:14px;overflow:hidden">
      <div style="display:flex;justify-content:space-between;padding:10px 14px"><span>الإجمالي</span><b>${sar(total)}</b></div>
      <div style="display:flex;justify-content:space-between;padding:10px 14px;background:#ecfdf5;color:#047857"><span>المدفوع</span><b>${sar(paid)}</b></div>
      <div style="display:flex;justify-content:space-between;padding:12px 14px;background:${remaining > 0 ? '#fff1f2' : '#fafaf9'};color:${remaining > 0 ? '#be123c' : '#57534e'};font-size:19px"><span style="font-weight:800">المتبقي</span><b>${sar(remaining)}</b></div>
    </div>
  </div>

  <div style="text-align:center;margin:30px 0 10px">
    <span style="display:inline-block;border:3px solid ${state[1]};color:${state[1]};background:${state[2]};border-radius:14px;padding:8px 26px;font-size:24px;font-weight:900;transform:rotate(-3deg)">${state[0]}</span>
  </div>

  ${remaining > 0 && ibans.length ? `<div style="margin-top:20px;background:#fafaf9;border:1px solid #e7e5e4;border-radius:14px;padding:14px 16px">
    <div style="font-weight:900;margin-bottom:6px">🏦 للتحويل البنكي</div>
    ${ibans.map((a) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0"><span style="font-weight:700">${esc(a.bank_name || a.name)}</span><span dir="ltr" style="font-family:monospace;font-size:15px">${esc(a.iban)}</span></div>`).join('')}
  </div>` : ''}

  ${b.notes ? `<div style="margin-top:16px;color:#57534e;font-size:14px">ملاحظات: ${esc(b.notes)}</div>` : ''}
  <div style="margin-top:36px;text-align:center;color:#78716c;font-size:13px">شكراً لتعاملكم معنا — ${esc(ORG_NAME)}</div>
</div>`
}

export async function invoicePdf(b: Booking, paid: number, ibans: Account[]) {
  const pays = await loadBookingPayments(b)
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1'
  host.innerHTML = invoiceHtml(b, paid, pays, ibans)
  document.body.appendChild(host)
  try {
    await Promise.all([...host.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r }))))
    if (document.fonts?.ready) await document.fonts.ready
    const canvas = await html2canvas(host.firstElementChild as HTMLElement, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
    const w = pdf.internal.pageSize.getWidth(), h = pdf.internal.pageSize.getHeight()
    const ih = (canvas.height * w) / canvas.width
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, Math.min(ih, h))
    return new File([pdf.output('blob')], `${invoiceNo(b)}.pdf`, { type: 'application/pdf' })
  } finally { host.remove() }
}

/** Share via the phone's share sheet (pick WhatsApp → the customer); falls back to download. */
export async function shareOrDownload(file: File, text: string) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], text }); return 'shared' }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled' }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url; a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'downloaded'
}
