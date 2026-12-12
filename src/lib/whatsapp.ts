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
const romanUnit = { hour: 'ghante', day: 'din', trip: 'trip' } as const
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

export type UrduScript = 'arabic' | 'roman'

/** Job details for the worker in Urdu (no prices): Urdu letters, or Roman Urdu (English letters). */
export function workerMessage(b: Booking, script: UrduScript = 'arabic') {
  const eq = b.equipment?.name ?? ''
  if (script === 'roman') {
    return lines([
      '🚜 *Nayi Booking — Al-Sheikh Machinery*',
      GAP,
      `🚜 Machine: *${eq}*`,
      `📅 Shuru: ${fmtDateTime(b.start_at, 'en')}`,
      `🏁 Khatam: ${fmtDateTime(b.end_at, 'en')}`,
      `⏱️ Kaam: ${Number(b.qty)} ${romanUnit[b.pricing_type]}`,
      b.location && `📍 Jagah: ${b.location}`,
      b.customer?.name && `👤 Customer: ${b.customer.name}`,
      b.customer?.phone && `📞 Customer ka number: ${b.customer.phone}`,
      b.notes && `📝 Note: ${b.notes}`,
      GAP,
      'Meharbani karke waqt par pahunchen. Shukriya 🙏',
    ])
  }
  return lines([
    '🚜 *نئی بکنگ — الشیخ مشینری*',
    GAP,
    `🚜 مشین: *${eq}*`,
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

/* ---------- customer message: preset styles or the owner's own template ---------- */

export type MsgStyle = 'natural' | 'friendly' | 'formal' | 'firm' | 'custom'
export interface MsgSettings { style: MsgStyle; template?: string }
export const DEFAULT_MSG: MsgSettings = { style: 'natural' }

/** Fill-in fields the owner can put in a template. */
export const PLACEHOLDERS = ['العميل', 'المعدة', 'من', 'إلى', 'الموقع', 'السعر', 'الإجمالي', 'المدفوع', 'المتبقي', 'ملاحظات', 'الآيبان', 'المؤسسة'] as const

export const PRESETS: Record<Exclude<MsgStyle, 'custom'>, string> = {
  natural: `السلام عليكم أ. {العميل} 🌹
✅ *تم تأكيد حجزكم* لدى {المؤسسة}

🚜 المعدة: *{المعدة}*
📅 من: {من}
🏁 إلى: {إلى}
📍 الموقع: {الموقع}
💵 السعر: {السعر}
💰 *الإجمالي: {الإجمالي}*
✔️ المدفوع: {المدفوع}
⏳ المتبقي: {المتبقي}
📝 ملاحظات: {ملاحظات}

{الآيبان}

نشكر ثقتكم بنا 🙏
{المؤسسة}`,
  friendly: `هلا والله {العميل} 🌹
أبشرك، حجزك تأكد ✅

🚜 المعدة: *{المعدة}*
📅 من: {من}
🏁 إلى: {إلى}
📍 الموقع: {الموقع}
💵 السعر: {السعر}
💰 *الإجمالي: {الإجمالي}*
✔️ المدفوع: {المدفوع}
⏳ المتبقي: {المتبقي}
📝 {ملاحظات}

{الآيبان}

حياك الله، وأي شي تحتاجه حنا بالخدمة 🤝
{المؤسسة}`,
  formal: `السيد/ {العميل} المحترم
السلام عليكم ورحمة الله وبركاته،

نفيدكم بتأكيد حجزكم لدى {المؤسسة} وفق التفاصيل التالية:

المعدة: {المعدة}
تاريخ البدء: {من}
تاريخ الانتهاء: {إلى}
موقع العمل: {الموقع}
السعر: {السعر}
إجمالي المبلغ: {الإجمالي}
المبلغ المدفوع: {المدفوع}
المبلغ المتبقي: {المتبقي}
ملاحظات: {ملاحظات}

{الآيبان}

وتفضلوا بقبول فائق الاحترام والتقدير،
{المؤسسة}`,
  firm: `عميلنا {العميل}،
تم تأكيد الحجز ✅ ويرجى الالتزام بالموعد التالي:

🚜 المعدة: {المعدة}
📅 من: {من}
🏁 إلى: {إلى}
📍 الموقع: {الموقع}
💵 السعر: {السعر}
💰 الإجمالي: *{الإجمالي}*
✔️ المدفوع: {المدفوع}
⚠️ المتبقي المطلوب سداده: *{المتبقي}*
📝 {ملاحظات}

{الآيبان}

⚠️ في حال وجود أي تغيير يرجى إبلاغنا مسبقاً.
{المؤسسة}`,
}

export const templateOf = (m: MsgSettings) =>
  m.style === 'custom' ? (m.template?.trim() ? m.template : PRESETS.natural) : PRESETS[m.style] ?? PRESETS.natural

/**
 * Fills {placeholders}. A line whose placeholders are all empty (no location, nothing paid yet, no IBAN…)
 * is dropped, so one template fits every booking.
 */
export function fillTemplate(tpl: string, vals: Record<string, string>) {
  const out: string[] = []
  for (const line of tpl.replace(/\r/g, '').split('\n')) {
    const keys = [...line.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1].trim())
    const known = keys.filter((k) => k in vals)
    if (known.length && known.every((k) => !vals[k])) continue
    out.push(line.replace(/\{([^{}]+)\}/g, (all, k: string) => (k.trim() in vals ? vals[k.trim()] : all)).replace(/[ \t]{2,}/g, ' ').trimEnd())
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Booking confirmation for the customer, in Arabic, in the owner's chosen style. */
export function customerMessage(b: Booking, paid: number, ibans: Account[] = [], m: MsgSettings = DEFAULT_MSG) {
  const items = (b.items ?? [b]).filter((r) => r.status !== 'cancelled' || b.status === 'cancelled')
  const multi = items.length > 1
  const priceOf = (r: Booking) => `${money(r.rate)} ر.س ${arPer[r.pricing_type]} × ${arCount(Number(r.qty), r.pricing_type)}`
  const total = Number(b.total)
  const rest = Math.max(0, total - paid)
  const ibanBlock = ibans.length ? lines([
    m.style === 'formal' ? 'بيانات التحويل البنكي:' : '🏦 *للتحويل البنكي:*',
    ...ibans.flatMap((a) => [`• ${a.bank_name || a.name}${a.bank_name && a.name !== a.bank_name ? ` — ${a.name}` : ''}`, `${a.iban}`]),
  ]) : ''
  return fillTemplate(templateOf(m), {
    'العميل': b.customer?.name ?? '',
    'المعدة': multi ? items.map((r) => r.equipment?.name ?? '').join('، ') : b.equipment?.name ?? '',
    'من': fmtDateTime(b.start_at, 'ar'),
    'إلى': fmtDateTime(b.end_at, 'ar'),
    'الموقع': b.location ?? '',
    'السعر': multi
      ? '\n' + items.map((r) => `• ${r.equipment?.name ?? ''}: ${priceOf(r)} = ${money(r.total)} ر.س`).join('\n')
      : priceOf(b),
    'الإجمالي': `${money(total)} ر.س`,
    'المدفوع': paid > 0 ? `${money(paid)} ر.س` : '',
    'المتبقي': paid > 0 ? `${money(rest)} ر.س` : '',
    'ملاحظات': b.notes ?? '',
    'الآيبان': ibanBlock,
    'المؤسسة': ORG,
  })
}

/** A sample booking used to preview the message in settings. */
export const SAMPLE_BOOKING = {
  id: 'sample', equipment_id: '', customer_id: null, worker_id: null,
  start_at: '2026-12-15T04:00:00Z', end_at: '2026-12-15T14:00:00Z', pricing_type: 'hour', qty: 10, rate: 150, total: 1500,
  status: 'booked', location: 'حي النرجس - الرياض', notes: null, started_at: null, finished_at: null, meter_start: null, meter_end: null,
  equipment: { name: 'شيول 950' }, customer: { name: 'محمد', phone: '0555123456' }, worker: null,
} as Booking

/** Uppercase, no spaces. Saudi IBANs are SA + 22 digits. */
export const cleanIban = (v: string) => v.replace(/\s+/g, '').toUpperCase()
export const ibanOk = (v: string) => { const x = cleanIban(v); return x.startsWith('SA') ? /^SA\d{22}$/.test(x) : /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(x) }
