import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useI18n } from '../lib/i18n'
import { errText, must, useLoad } from '../lib/data'
import { addDays, fmtTime, startOfDay } from '../lib/format'
import type { Booking, Tx } from '../lib/types'
import { Badge, Button, Card, Empty, Field, Loading, NumInput, Sheet, toast } from '../components/ui'
import { LangSwitch } from '../components/LangSwitch'
import { TxSheet, type TxPreset } from '../components/TxForm'
import { TxList, TX_SELECT } from '../components/TxList'
import { StockSheet, type MoveType } from '../components/StockForm'
import { BOOKING_SELECT, statusTone } from './Bookings'

export default function WorkerHome() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [stock, setStock] = useState<MoveType | null>(null)
  const [meter, setMeter] = useState<{ b: Booking; action: 'start' | 'finish' } | null>(null)
  const [meterVal, setMeterVal] = useState('')

  const jobs = useLoad(async () => {
    const today = startOfDay(new Date())
    const r = must(await supabase.from('bookings').select(BOOKING_SELECT).eq('worker_id', profile!.id)
      .in('status', ['booked', 'in_progress'])
      .lt('start_at', addDays(today, 2).toISOString()).order('start_at')) as Booking[]
    return r
  })
  const recent = useLoad(async () => must(await supabase.from('transactions').select(TX_SELECT).eq('created_by', profile!.id)
    .order('created_at', { ascending: false }).limit(10)) as Tx[])
  const reload = () => { jobs.reload(); recent.reload() }
  // expenses default to the machine the worker is running now
  const currentEq = (jobs.data ?? []).find((b) => b.status === 'in_progress')?.equipment_id ?? null

  async function doMeter() {
    if (!meter) return
    const fn = meter.action === 'start' ? 'start_booking' : 'finish_booking'
    const { error } = await supabase.rpc(fn, { p_id: meter.b.id, p_meter: meterVal === '' ? null : Number(meterVal) })
    if (error) return toast(errText(error, t), true)
    toast(t('saved')); setMeter(null); setMeterVal(''); jobs.reload()
  }

  const mapLink = (loc: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}`

  return (
    <div className="min-h-dvh pb-10">
      <header className="bg-brand-600 text-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between sticky top-0 z-30">
        <div className="font-extrabold text-lg">👷 {profile?.name}</div>
        <div className="flex items-center gap-2">
          <LangSwitch dark />
          <button onClick={() => supabase.auth.signOut()} className="text-sm bg-black/20 rounded-full px-3 py-1.5 font-bold whitespace-nowrap">{t('logout')}</button>
        </div>
      </header>

      <main className="p-4 max-w-xl mx-auto">
        <div className="grid grid-cols-2 gap-3 mb-6">
          <Tile icon="⛽" label={t('expense')} cls="bg-rose-600" onClick={() => setTx({ kind: 'expense', equipment_id: currentEq })} />
          {profile?.can_collect && <Tile icon="💵" label={t('collect')} cls="bg-emerald-600" onClick={() => setTx({ kind: 'income' })} />}
          <Tile icon="📤" label={t('stockOut')} cls="bg-amber-600" onClick={() => setStock('out')} />
          <Tile icon="📥" label={t('stockIn')} cls="bg-sky-600" onClick={() => setStock('in')} />
        </div>

        <h2 className="text-2xl font-extrabold mb-3">🚜 {t('myWork')}</h2>
        {jobs.loading ? <Loading /> : !(jobs.data ?? []).length ? <Empty text={t('noBookings')} /> : (
          <div className="space-y-3 mb-8">
            {(jobs.data ?? []).map((b) => (
              <Card key={b.id} className={`border-s-8 ${b.status === 'in_progress' ? 'border-s-amber-500' : 'border-s-sky-500'}`}>
                <div className="flex justify-between items-start mb-2">
                  <div className="text-xl font-extrabold">🚜 {b.equipment?.name}</div>
                  <Badge tone={statusTone[b.status]}>{t(b.status)}</Badge>
                </div>
                <div className="text-lg">🕒 <span className="num">{fmtTime(b.start_at, lang)}</span> – <span className="num">{fmtTime(b.end_at, lang)}</span>
                  {startOfDay(new Date(b.start_at)).getTime() > startOfDay(new Date()).getTime() && <span className="text-stone-500 text-sm"> ({new Date(b.start_at).toLocaleDateString('en-GB')})</span>}
                </div>
                {b.customer && <div className="text-lg">👤 {b.customer.name}</div>}
                {b.location && <div className="text-lg">📍 {b.location}</div>}
                {b.notes && <div className="text-stone-600 bg-stone-50 rounded-xl p-2 mt-1">{b.notes}</div>}
                <div className="flex gap-2 mt-3">
                  {b.customer?.phone && <a href={`tel:${b.customer.phone}`}><Button variant="light">📞 {t('call')}</Button></a>}
                  {b.location && <a href={mapLink(b.location)} target="_blank" rel="noreferrer"><Button variant="light">🗺️ {t('map')}</Button></a>}
                </div>
                <div className="mt-3">
                  {b.status === 'booked' && <Button big variant="green" className="w-full" onClick={() => setMeter({ b, action: 'start' })}>{t('startWork')}</Button>}
                  {b.status === 'in_progress' && <Button big variant="red" className="w-full" onClick={() => setMeter({ b, action: 'finish' })}>{t('finishWork')}</Button>}
                  {b.status === 'in_progress' && profile?.can_collect && (
                    <Button variant="light" className="w-full mt-2" onClick={() => setTx({ kind: 'income', booking_id: b.id, customer_id: b.customer_id, equipment_id: b.equipment_id })}>💵 {t('collect')}</Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}

        <h2 className="text-xl font-extrabold mb-3">🧾 {t('myRecent')}</h2>
        {recent.loading ? <Loading /> : <TxList items={recent.data ?? []} />}
      </main>

      <Sheet open={!!meter} onClose={() => setMeter(null)} title={meter?.action === 'start' ? t('startWork') : t('finishWork')} footer={<Button big variant={meter?.action === 'start' ? 'green' : 'red'} onClick={doMeter}>✓ {t('save')}</Button>}>
        <Field label={`${t('meterNow')} (${t('optional')})`}>
          <NumInput autoFocus value={meterVal} onChange={setMeterVal} className="!text-3xl text-center font-extrabold" placeholder="0" />
        </Field>
      </Sheet>
      <TxSheet preset={tx} onClose={() => setTx(null)} onSaved={reload} />
      <StockSheet open={!!stock} type={stock ?? 'out'} onClose={() => setStock(null)} onSaved={reload} />
    </div>
  )
}

function Tile({ icon, label, cls, onClick }: { icon: string; label: string; cls: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`${cls} text-white rounded-3xl p-5 flex flex-col items-center gap-1 shadow-md active:scale-95 transition-transform`}>
      <span className="text-5xl">{icon}</span>
      <span className="text-xl font-extrabold">{label}</span>
    </button>
  )
}
