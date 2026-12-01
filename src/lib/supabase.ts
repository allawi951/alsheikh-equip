import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_KEY as string,
)

/** Turns a phone number + PIN into the credentials stored in Supabase Auth. */
export function staffCredentials(phone: string, pin: string) {
  return { email: `${normalizePhone(phone)}@staff.local`, password: `pin#${pin}#eq` }
}

/** Converts Arabic/Persian digits to Latin and keeps digits only. 9665xxxxxxx → 05xxxxxxxx */
export function normalizePhone(v: string) {
  let d = toLatinDigits(v).replace(/\D/g, '')
  if (d.startsWith('00966')) d = d.slice(5)
  if (d.startsWith('966')) d = d.slice(3)
  if (d.length === 9 && d.startsWith('5')) d = '0' + d
  return d
}

export function toLatinDigits(v: string) {
  return v
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
}
