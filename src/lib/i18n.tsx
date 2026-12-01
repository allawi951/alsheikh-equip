import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Lang } from './types'

type Dict = Record<string, [ar: string, en: string, ur: string]>

const D: Dict = {
  appName: ['معدات الشيخ', 'Al-Sheikh Equipment', 'الشیخ مشینری'],
  orgName: ['مؤسسة أحمد إبراهيم الشيخ علي', 'Ahmed Ibrahim Al-Sheikh Ali Est.', 'مؤسسہ احمد ابراہیم الشیخ علی'],
  // auth
  phone: ['رقم الجوال', 'Mobile number', 'موبائل نمبر'],
  pin: ['الرقم السري', 'PIN', 'خفیہ نمبر'],
  login: ['دخول', 'Sign in', 'داخل ہوں'],
  logout: ['خروج', 'Sign out', 'باہر نکلیں'],
  loginFailed: ['رقم الجوال أو الرقم السري غير صحيح', 'Wrong mobile number or PIN', 'موبائل نمبر یا خفیہ نمبر غلط ہے'],
  accountDisabled: ['هذا الحساب موقوف', 'This account is disabled', 'یہ اکاؤنٹ بند ہے'],
  // nav
  home: ['الرئيسية', 'Home', 'ہوم'],
  bookings: ['الحجوزات', 'Bookings', 'بکنگ'],
  equipment: ['المعدات', 'Equipment', 'مشینیں'],
  finance: ['المالية', 'Money', 'حساب کتاب'],
  inventory: ['المخزون', 'Stock', 'اسٹاک'],
  customers: ['العملاء', 'Customers', 'گاہک'],
  reports: ['التقارير', 'Reports', 'رپورٹ'],
  settings: ['الإعدادات', 'Settings', 'ترتیبات'],
  more: ['المزيد', 'More', 'مزید'],
  // common
  save: ['حفظ', 'Save', 'محفوظ کریں'],
  cancel: ['إلغاء', 'Cancel', 'منسوخ'],
  close: ['إغلاق', 'Close', 'بند کریں'],
  delete: ['حذف', 'Delete', 'حذف کریں'],
  edit: ['تعديل', 'Edit', 'تبدیل کریں'],
  add: ['إضافة', 'Add', 'شامل کریں'],
  confirmDelete: ['متأكد من الحذف؟', 'Delete this?', 'کیا آپ حذف کرنا چاہتے ہیں؟'],
  saved: ['تم الحفظ ✓', 'Saved ✓', 'محفوظ ہو گیا ✓'],
  error: ['حدث خطأ', 'Something went wrong', 'غلطی ہو گئی'],
  loading: ['جاري التحميل…', 'Loading…', 'لوڈ ہو رہا ہے…'],
  nothing: ['لا يوجد شيء بعد', 'Nothing yet', 'ابھی کچھ نہیں'],
  name: ['الاسم', 'Name', 'نام'],
  notes: ['ملاحظة', 'Note', 'نوٹ'],
  optional: ['اختياري', 'optional', 'اختیاری'],
  date: ['التاريخ', 'Date', 'تاریخ'],
  from: ['من', 'From', 'سے'],
  to: ['إلى', 'To', 'تک'],
  all: ['الكل', 'All', 'سب'],
  total: ['الإجمالي', 'Total', 'کل'],
  amount: ['المبلغ', 'Amount', 'رقم'],
  sar: ['ر.س', 'SAR', 'ریال'],
  search: ['بحث…', 'Search…', 'تلاش…'],
  print: ['طباعة / PDF', 'Print / PDF', 'پرنٹ / PDF'],
  excel: ['تصدير Excel', 'Export Excel', 'Excel'],
  whatsapp: ['واتساب', 'WhatsApp', 'واٹس ایپ'],
  today: ['اليوم', 'Today', 'آج'],
  thisMonth: ['هذا الشهر', 'This month', 'اس مہینے'],
  lastMonth: ['الشهر الماضي', 'Last month', 'پچھلا مہینہ'],
  thisYear: ['هذه السنة', 'This year', 'اس سال'],
  language: ['اللغة', 'Language', 'زبان'],
  general: ['عام للمؤسسة', 'General (company)', 'عام (کمپنی)'],
  // money
  income: ['دخل', 'Income', 'آمدنی'],
  expense: ['مصروف', 'Expense', 'خرچہ'],
  transfer: ['تحويل', 'Transfer', 'منتقلی'],
  addIncome: ['دخل', 'Income', 'آمدنی'],
  addExpense: ['مصروف', 'Expense', 'خرچہ'],
  newIncome: ['تسجيل دخل', 'New income', 'نئی آمدنی'],
  newExpense: ['تسجيل مصروف', 'New expense', 'نیا خرچہ'],
  newTransfer: ['تحويل بين الحسابات', 'Move money between accounts', 'اکاؤنٹس کے درمیان منتقلی'],
  category: ['النوع', 'Type', 'قسم'],
  forWhat: ['على أي معدة؟', 'For which machine?', 'کس مشین کے لیے؟'],
  account: ['طريقة الدفع / الحساب', 'Paid by / account', 'ادائیگی کا طریقہ'],
  fromAccount: ['من حساب', 'From account', 'اکاؤنٹ سے'],
  toAccount: ['إلى حساب', 'To account', 'اکاؤنٹ میں'],
  invoicePhoto: ['صورة الفاتورة', 'Invoice photo', 'رسید کی تصویر'],
  takePhoto: ['📷 صوّر الفاتورة', '📷 Take photo', '📷 تصویر لیں'],
  removePhoto: ['إزالة الصورة', 'Remove photo', 'تصویر ہٹائیں'],
  viewInvoice: ['عرض الفاتورة', 'View invoice', 'رسید دیکھیں'],
  customer: ['العميل', 'Customer', 'گاہک'],
  noCustomer: ['بدون عميل', 'No customer', 'گاہک کے بغیر'],
  accounts: ['الحسابات', 'Accounts', 'اکاؤنٹس'],
  balance: ['الرصيد', 'Balance', 'بیلنس'],
  cash: ['كاش', 'Cash', 'نقد'],
  card: ['بطاقة / شبكة', 'Card / POS', 'کارڈ'],
  bank: ['بنك', 'Bank', 'بینک'],
  movements: ['الحركات', 'Transactions', 'لین دین'],
  incomeMonth: ['دخل الشهر', 'Income this month', 'اس مہینے کی آمدنی'],
  expenseMonth: ['مصروف الشهر', 'Expenses this month', 'اس مہینے کا خرچہ'],
  profitMonth: ['صافي ربح الشهر', 'Net profit this month', 'اس مہینے کا منافع'],
  incomeToday: ['دخل اليوم', 'Income today', 'آج کی آمدنی'],
  net: ['الصافي', 'Net', 'خالص'],
  profit: ['الربح', 'Profit', 'منافع'],
  amountRequired: ['اكتب المبلغ', 'Enter the amount', 'رقم لکھیں'],
  chooseAccount: ['اختر الحساب', 'Choose the account', 'اکاؤنٹ چنیں'],
  chooseCategory: ['اختر النوع', 'Choose the type', 'قسم چنیں'],
  // equipment
  newEquipment: ['معدة جديدة', 'New machine', 'نئی مشین'],
  equipmentName: ['اسم المعدة', 'Machine name', 'مشین کا نام'],
  kind: ['النوع (شيول، حفار…)', 'Type (loader, excavator…)', 'قسم (لوڈر، کھدائی…)'],
  plate: ['رقم اللوحة', 'Plate no.', 'نمبر پلیٹ'],
  rateHour: ['سعر الساعة', 'Price per hour', 'فی گھنٹہ'],
  rateDay: ['سعر اليوم', 'Price per day', 'فی دن'],
  rateTrip: ['سعر الرحلة / النقلة', 'Price per trip', 'فی ٹرپ'],
  meter: ['عداد الساعات', 'Hour meter', 'گھنٹہ میٹر'],
  available: ['متاحة', 'Available', 'دستیاب'],
  busyNow: ['تعمل الآن', 'Working now', 'ابھی کام پر'],
  maintenance: ['في الصيانة', 'In maintenance', 'مرمت میں'],
  out_of_service: ['متوقفة', 'Out of service', 'بند'],
  status: ['الحالة', 'Status', 'حالت'],
  availableNow: ['المعدات المتاحة الآن', 'Machines free now', 'ابھی فارغ مشینیں'],
  // bookings
  newBooking: ['حجز جديد', 'New booking', 'نئی بکنگ'],
  start: ['البداية', 'Start', 'شروع'],
  end: ['النهاية', 'End', 'ختم'],
  pricing: ['طريقة السعر', 'Pricing', 'قیمت کا طریقہ'],
  hour: ['بالساعة', 'Per hour', 'گھنٹہ'],
  day: ['باليوم', 'Per day', 'دن'],
  trip: ['بالرحلة', 'Per trip', 'ٹرپ'],
  qty: ['الكمية', 'Quantity', 'مقدار'],
  hours: ['ساعات', 'hours', 'گھنٹے'],
  days: ['أيام', 'days', 'دن'],
  trips: ['رحلات', 'trips', 'ٹرپ'],
  price: ['السعر', 'Price', 'قیمت'],
  worker: ['العامل', 'Worker', 'مزدور'],
  noWorker: ['بدون عامل', 'No worker', 'بغیر مزدور'],
  location: ['الموقع', 'Location', 'جگہ'],
  deposit: ['عربون / دفعة مقدمة', 'Deposit paid now', 'پیشگی رقم'],
  booked: ['محجوز', 'Booked', 'بک'],
  in_progress: ['يعمل الآن', 'Working', 'کام جاری'],
  done: ['منتهي', 'Done', 'مکمل'],
  cancelled: ['ملغي', 'Cancelled', 'منسوخ'],
  cancelBooking: ['إلغاء الحجز', 'Cancel booking', 'بکنگ منسوخ کریں'],
  overlap: ['المعدة محجوزة في هذا الوقت!', 'This machine is already booked at this time!', 'یہ مشین اس وقت پہلے سے بک ہے!'],
  endBeforeStart: ['وقت النهاية قبل البداية', 'End is before start', 'ختم کا وقت شروع سے پہلے ہے'],
  bookingsToday: ['حجوزات اليوم', "Today's bookings", 'آج کی بکنگ'],
  noBookings: ['لا توجد حجوزات', 'No bookings', 'کوئی بکنگ نہیں'],
  receivePayment: ['استلام دفعة', 'Receive payment', 'رقم وصول کریں'],
  paid: ['المدفوع', 'Paid', 'ادا شدہ'],
  remaining: ['المتبقي', 'Remaining', 'باقی'],
  // worker
  myWork: ['أعمال اليوم', 'Work today', 'آج کا کام'],
  startWork: ['▶ بدأت العمل', '▶ Start work', '▶ کام شروع'],
  finishWork: ['■ انتهيت', '■ Finish work', '■ کام ختم'],
  meterNow: ['قراءة العداد الآن', 'Meter reading now', 'ابھی میٹر ریڈنگ'],
  collect: ['استلام مبلغ', 'Collect money', 'رقم وصول'],
  stockOut: ['صرف من المخزون', 'Take from stock', 'اسٹاک سے نکالیں'],
  stockIn: ['إدخال للمخزون', 'Add to stock', 'اسٹاک میں ڈالیں'],
  myRecent: ['آخر ما سجلته', 'My recent entries', 'میری حالیہ اندراجات'],
  call: ['اتصال', 'Call', 'کال'],
  map: ['الخريطة', 'Map', 'نقشہ'],
  // inventory
  newItem: ['صنف جديد', 'New item', 'نئی چیز'],
  itemName: ['اسم الصنف', 'Item name', 'چیز کا نام'],
  unit: ['الوحدة', 'Unit', 'اکائی'],
  minQty: ['الحد الأدنى (للتنبيه)', 'Alert when below', 'کم از کم (انتباہ)'],
  costPrice: ['سعر الشراء', 'Cost price', 'خرید قیمت'],
  sellPrice: ['سعر البيع', 'Sell price', 'فروخت قیمت'],
  item: ['الصنف', 'Item', 'چیز'],
  lowStock: ['مخزون ناقص', 'Low stock', 'کم اسٹاک'],
  adjust: ['تعديل جرد', 'Stock count fix', 'گنتی درست کریں'],
  newQty: ['الكمية الفعلية الآن', 'Actual quantity now', 'اصل مقدار'],
  moveIn: ['إدخال', 'In', 'اندر'],
  moveOut: ['صرف', 'Out', 'باہر'],
  alsoExpense: ['سجّلها كمصروف شراء أيضاً', 'Also record as purchase expense', 'خرچے میں بھی لکھیں'],
  alsoIncome: ['بيع لعميل (سجّل دخل)', 'Sold to customer (record income)', 'گاہک کو بیچا (آمدنی لکھیں)'],
  forEquipment: ['لمعدة', 'For machine', 'مشین کے لیے'],
  // customers
  newCustomer: ['عميل جديد', 'New customer', 'نیا گاہک'],
  owed: ['عليه', 'Owes', 'باقی رقم'],
  billed: ['قيمة الأعمال', 'Work value', 'کام کی قیمت'],
  // reports
  repEquipment: ['تقرير معدة', 'Machine report', 'مشین رپورٹ'],
  repCompany: ['تقرير المؤسسة', 'Company report', 'کمپنی رپورٹ'],
  repAccounts: ['تقرير الحسابات', 'Accounts report', 'اکاؤنٹس رپورٹ'],
  repCustomers: ['ذمم العملاء', 'Customer balances', 'گاہک بقایا'],
  repStock: ['تقرير المخزون', 'Stock report', 'اسٹاک رپورٹ'],
  period: ['الفترة', 'Period', 'مدت'],
  workHours: ['ساعات التشغيل', 'Working hours', 'کام کے گھنٹے'],
  byCategory: ['حسب النوع', 'By type', 'قسم کے لحاظ سے'],
  byMonth: ['حسب الشهر', 'By month', 'مہینے کے لحاظ سے'],
  chooseEquipment: ['اختر المعدة', 'Choose machine', 'مشین چنیں'],
  // settings
  staff: ['المستخدمون (العمال)', 'Users (workers)', 'صارفین'],
  newStaff: ['مستخدم جديد', 'New user', 'نیا صارف'],
  role: ['الصلاحية', 'Role', 'اختیار'],
  owner: ['صاحب المؤسسة (كل الصلاحيات)', 'Owner (full access)', 'مالک'],
  workerRole: ['عامل', 'Worker', 'مزدور'],
  canCollect: ['يستطيع استلام مبالغ من العملاء', 'Can collect money from customers', 'گاہک سے رقم لے سکتا ہے'],
  active: ['فعّال', 'Active', 'فعال'],
  inactive: ['موقوف', 'Disabled', 'بند'],
  changePin: ['تغيير الرقم السري', 'Change PIN', 'خفیہ نمبر تبدیل کریں'],
  newPin: ['الرقم السري الجديد (4 أرقام)', 'New PIN (4 digits)', 'نیا خفیہ نمبر (4 ہندسے)'],
  pinHelp: ['4 إلى 6 أرقام', '4 to 6 digits', '4 سے 6 ہندسے'],
  newAccount: ['حساب جديد', 'New account', 'نیا اکاؤنٹ'],
  accountType: ['نوع الحساب', 'Account type', 'اکاؤنٹ کی قسم'],
  bankName: ['اسم البنك', 'Bank name', 'بینک کا نام'],
  iban: ['رقم الآيبان', 'IBAN', 'IBAN'],
  openingBalance: ['الرصيد الحالي عند الإضافة', 'Starting balance', 'شروع کا بیلنس'],
  units: ['الوحدات', 'Units', 'اکائیاں'],
  categories: ['أنواع الدخل والمصروف', 'Income & expense types', 'آمدنی و خرچ کی اقسام'],
  nameAr: ['الاسم بالعربي', 'Arabic name', 'عربی نام'],
  nameEn: ['الاسم بالإنجليزي', 'English name', 'انگریزی نام'],
  nameUr: ['الاسم بالأوردو', 'Urdu name', 'اردو نام'],
  icon: ['أيقونة', 'Icon', 'نشان'],
  myAccount: ['حسابي', 'My account', 'میرا اکاؤنٹ'],
  alerts: ['تنبيهات', 'Alerts', 'انتباہ'],
  installHint: ['لتثبيت التطبيق: من المتصفح اختر "إضافة إلى الشاشة الرئيسية"', 'To install: browser menu → "Add to Home screen"', 'انسٹال کرنے کے لیے: براؤزر مینو ← "ہوم اسکرین پر شامل کریں"'],
  phoneUsed: ['رقم الجوال مستخدم من قبل', 'This mobile number is already used', 'یہ نمبر پہلے سے موجود ہے'],
  badPhone: ['رقم الجوال غير صحيح', 'Invalid mobile number', 'غلط موبائل نمبر'],
  badPin: ['الرقم السري يجب أن يكون 4 إلى 6 أرقام', 'PIN must be 4 to 6 digits', 'خفیہ نمبر 4 سے 6 ہندسوں کا ہو'],
  inUse: ['لا يمكن الحذف لأنه مستخدم في سجلات أخرى. يمكنك إيقافه بدلاً من ذلك.', 'Cannot delete: it is used in other records. Disable it instead.', 'حذف نہیں ہو سکتا، یہ استعمال میں ہے۔'],
  showDisabled: ['إظهار الموقوف', 'Show disabled', 'بند بھی دکھائیں'],
  details: ['التفاصيل', 'Details', 'تفصیل'],
  by: ['بواسطة', 'by', 'از'],
}

export const LANGS: { code: Lang; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'اردو' },
]

const idx: Record<Lang, number> = { ar: 0, en: 1, ur: 2 }

interface I18n { lang: Lang; setLang: (l: Lang) => void; t: (k: keyof typeof D | string) => string; dir: 'rtl' | 'ltr' }
const Ctx = createContext<I18n>(null as unknown as I18n)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try { return (localStorage.getItem('lang') as Lang) || 'ar' } catch { return 'ar' }
  })
  const dir = lang === 'en' ? 'ltr' : 'rtl'
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = dir
    document.title = D.appName[idx[lang]]
  }, [lang, dir])
  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try { localStorage.setItem('lang', l) } catch { /* ignore */ }
  }, [])
  const t = useCallback((k: string) => D[k]?.[idx[lang]] ?? k, [lang])
  return <Ctx.Provider value={{ lang, setLang, t, dir }}>{children}</Ctx.Provider>
}

export const useI18n = () => useContext(Ctx)

/** Picks name_ar / name_en / name_ur from a row. */
export function locName(row: { name_ar: string; name_en: string; name_ur: string } | null | undefined, lang: Lang) {
  if (!row) return ''
  return lang === 'en' ? row.name_en : lang === 'ur' ? row.name_ur : row.name_ar
}
