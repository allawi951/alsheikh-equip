export type Lang = 'ar' | 'en' | 'ur'
export type Role = 'owner' | 'worker'

export interface Profile { id: string; name: string; phone: string; role: Role; lang: Lang; can_collect: boolean; active: boolean; urdu_script?: 'arabic' | 'roman' }
export interface Equipment { id: string; name: string; kind: string | null; plate_no: string | null; status: 'available' | 'maintenance' | 'out_of_service'; rate_hour: number | null; rate_day: number | null; rate_trip: number | null; meter_hours: number; notes: string | null; active: boolean }
export interface Customer { id: string; name: string; phone: string | null; notes?: string | null }
export interface Establishment { id: string; name: string; is_main: boolean; sort: number }
export interface Account { id: string; name: string; type: 'cash' | 'card' | 'bank'; establishment_id: string; bank_name?: string | null; iban?: string | null; opening_balance?: number; active?: boolean; balance?: number }
export interface Category { id: string; kind: 'income' | 'expense'; name_ar: string; name_en: string; name_ur: string; icon: string; sort: number; active: boolean }
export interface Unit { id: string; name_ar: string; name_en: string; name_ur: string }
export type PricingType = 'hour' | 'day' | 'trip'
export type BookingStatus = 'booked' | 'in_progress' | 'done' | 'cancelled'
export interface Booking {
  id: string; equipment_id: string; customer_id: string | null; worker_id: string | null
  start_at: string; end_at: string; pricing_type: PricingType; qty: number; rate: number; total: number
  status: BookingStatus; location: string | null; notes: string | null; invoice_no?: number
  /** rows of one multi-machine booking share this id */
  group_id?: string | null
  /** set on a merged display booking: its machine rows */
  items?: Booking[]
  started_at: string | null; finished_at: string | null; meter_start: number | null; meter_end: number | null
  equipment?: { name: string } | null; customer?: { name: string; phone: string | null } | null; worker?: { name: string; phone?: string | null; urdu_script?: 'arabic' | 'roman' } | null
}
export interface Tx {
  id: string; kind: 'income' | 'expense' | 'transfer'; amount: number; tx_date: string
  category_id: string | null; equipment_id: string | null; booking_id: string | null; customer_id: string | null
  account_id: string; to_account_id: string | null; establishment_id: string; to_establishment_id: string | null; custom_category: string | null; invoice_path: string | null; notes: string | null; created_by: string | null; created_at: string
  debt_id?: string | null
  category?: Pick<Category, 'name_ar' | 'name_en' | 'name_ur' | 'icon'> | null
  equipment?: { name: string } | null
  account?: { name: string } | null
  to_account?: { name: string } | null
  customer?: { name: string } | null
  creator?: { name: string } | null
}
export interface Item { id: string; name: string; unit_id: string; qty: number; min_qty: number; cost_price: number | null; sell_price: number | null; active: boolean; unit?: Unit | null }
export interface Move { id: string; item_id: string; move_type: 'in' | 'out' | 'adjust'; qty: number; equipment_id: string | null; customer_id: string | null; move_date: string; notes: string | null; created_at: string; item?: { name: string; unit: Unit | null } | null; equipment?: { name: string } | null; creator?: { name: string } | null }

export interface Debt {
  id: string; establishment_id: string; direction: 'payable' | 'receivable'; party: string; title: string | null
  amount: number; start_date: string; due_date: string | null; installment: number | null; notes: string | null; closed: boolean; created_at: string
}
