import type { Account, Booking } from './types'
import { fmtDateTime, money } from './format'

const ORG = 'مؤسسة أحمد إبراهيم الشيخ علي'

/** Saudi-style local numbers (05xxxxxxxx) become 9665xxxxxxxx; numbers with a country code are kept. */
export function waNumber(phone: string | null | undefined) {
  let d = (phone ?? '').replace(/\D/g, '')
  if (!d) return ''
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('966')) return d
  if (d.startsWith('0')) d = d.slice(1)
  return d.length === 9 ? '966' + d : d
}

/** wa.me link; without a number WhatsApp asks which chat to send to. */
export function waLink(phone: string | null | undefined, text?: string) {
  const n = waNumber(phone)
  const q = text ? `?text=${encodeURIComponent(text)}` : ''
  return `https://wa.me/${n}${q}`
}

const GAP = '\u0000'
const lines = (xs: (string | false | null | undefined)[]) =>
  xs.filter(Boolean).map((x) => (x === GAP ? '' : x)).join('\n')

const urUnit = { hour: 'گھنٹے', day: 'دن', trip: 'ٹرپ' } as const
const arPer = { hour: 'للساعة', day: 'لليوم', trip: 'للرحلة' } as const
const arForms = { hour: ['ساعة', 'ساعتين', 'ساعات'], day: ['يوم', 'يومين', 'أيام'], trip: ['رحلة', 'رحلتين', 'رحلات'] } as const
/** Arabic count + noun with the right plural form. */
function arCount(n: number, k: keyof typeof arForms) {
  const [one, two, few] = arForms[k]
  if (n === 1) return one
  if (n === 2) return two
  if (Number.isInteger(n) && n >= 3 && n <= 10) return `${n} ${few}`
  return `${n} ${one}`
}

/** Job details for the worker, in Urdu (no prices). */
export function workerMessage(b: Booking) {
  return lines([
    '🚜 *نئی بکنگ — الشیخ مشینری*',
    GAP,
    `🚜 مشین: *${b.equipment?.name ?? ''}*`,
    `📅 شروع: ${fmtDateTime(b.start_at, 'en')}`,
    `🏁 ختم: ${fmtDateTime(b.end_at, 'en')}`,
    `⏱️ کام: ${Number(b.qty)} ${urUnit[b.pricing_type]}`,
    b.location && `📍 جگہ: ${b.location}`,
    b.customer?.name && `👤 گاہک: ${b.customer.name}`,
    b.customer?.phone && `📞 گاہک کا نمبر: ${b.customer.phone}`,
    b.notes && `📝 نوٹ: ${b.notes}`,
    GAP,
    'براہ کرم وقت پر پہنچیں۔ شکریہ 🙏',
  ])
}

/** Booking confirmation for the customer, in Arabic. */
export function customerMessage(b: Booking, paid: number, ibans: Account[] = []) {
  const total = Number(b.total)
  const rest = Math.max(0, total - paid)
  return lines([
    `السلام عليكم${b.customer?.name ? ` أ. ${b.customer.name}` : ''} 🌹`,
    `✅ *تم تأكيد حجزكم* لدى ${ORG}`,
    GAP,
    `🚜 المعدة: *${b.equipment?.name ?? ''}*`,
    `📅 من: ${fmtDateTime(b.start_at, 'ar')}`,
    `🏁 إلى: ${fmtDateTime(b.end_at, 'ar')}`,
    b.location && `📍 الموقع: ${b.location}`,
    `💵 السعر: ${money(b.rate)} ر.س ${arPer[b.pricing_type]} × ${arCount(Number(b.qty), b.pricing_type)}`,
    `💰 *الإجمالي: ${money(total)} ر.س*`,
    paid > 0 && `✔️ المدفوع: ${money(paid)} ر.س`,
    paid > 0 && `⏳ المتبقي: ${money(rest)} ر.س`,
    b.notes && `📝 ملاحظات: ${b.notes}`,
    ...(ibans.length ? [GAP, `🏦 *للتحويل البنكي:*`, ...ibans.flatMap((a) => [
      `• ${a.bank_name || a.name}${a.bank_name && a.name !== a.bank_name ? ` — ${a.name}` : ''}`,
      `${a.iban}`,
    ])] : []),
    GAP,
    'نشكر ثقتكم بنا 🙏',
    ORG,
  ])
}

/** Uppercase, no spaces. Saudi IBANs are SA + 22 digits. */
export const cleanIban = (v: string) => v.replace(/\s+/g, '').toUpperCase()
export const ibanOk = (v: string) => { const x = cleanIban(v); return x.startsWith('SA') ? /^SA\d{22}$/.test(x) : /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(x) }
