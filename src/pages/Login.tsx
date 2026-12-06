import { useState } from 'react'
import { supabase, staffCredentials, toLatinDigits } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { Button, Field, Input } from '../components/ui'
import { LangSwitch } from '../components/LangSwitch'

export default function Login() {
  const { t } = useI18n()
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword(staffCredentials(phone, pin))
    setBusy(false)
    if (error) setErr(t('loginFailed'))
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <div className="bg-brand-600 text-white px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-16 text-center relative">
        <div className="absolute top-[calc(1rem+env(safe-area-inset-top))] end-4"><LangSwitch dark /></div>
        <img src={`${import.meta.env.BASE_URL}icon.svg`} className="w-20 h-20 mx-auto rounded-3xl shadow-lg" alt="" />
        <h1 className="text-3xl font-extrabold mt-4">{t('appName')}</h1>
        <p className="opacity-90 mt-1">{t('orgName')}</p>
      </div>
      <form onSubmit={submit} className="relative z-10 bg-white -mt-8 mx-4 rounded-3xl shadow-lg p-6 max-w-md sm:mx-auto sm:w-full">
        <Field label={t('phone')}>
          <Input type="tel" inputMode="tel" autoComplete="username" dir="ltr" className="num text-center !text-2xl tracking-widest"
            placeholder="05xxxxxxxx" value={phone} onChange={(e) => setPhone(toLatinDigits(e.target.value))} />
        </Field>
        <Field label={t('pin')}>
          <Input type="password" inputMode="numeric" autoComplete="current-password" dir="ltr" maxLength={6}
            className="num text-center !text-3xl tracking-[0.5em]" placeholder="••••"
            value={pin} onChange={(e) => setPin(toLatinDigits(e.target.value).replace(/\D/g, ''))} />
        </Field>
        {err && <div className="bg-rose-50 text-rose-700 rounded-xl p-3 mb-3 font-bold text-center">{err}</div>}
        <Button big className="w-full" disabled={busy || !phone || pin.length < 4}>{busy ? '…' : t('login')}</Button>
      </form>
      <p className="text-center text-stone-500 text-sm mt-6 px-6">{t('installHint')}</p>
    </div>
  )
}
