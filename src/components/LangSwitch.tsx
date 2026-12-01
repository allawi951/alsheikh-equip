import { LANGS, useI18n } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export function LangSwitch({ dark }: { dark?: boolean }) {
  const { lang, setLang } = useI18n()
  const { profile } = useAuth()
  return (
    <div className={`flex rounded-full p-0.5 text-sm font-bold ${dark ? 'bg-black/20' : 'bg-stone-200'}`}>
      {LANGS.map((l) => (
        <button key={l.code}
          onClick={() => { setLang(l.code); if (profile) supabase.rpc('set_my_lang', { p_lang: l.code }) }}
          className={`px-2.5 py-1 rounded-full ${lang === l.code ? 'bg-white text-stone-900 shadow' : dark ? 'text-white/90' : 'text-stone-600'}`}>
          {l.code === 'ur' ? 'اردو' : l.code === 'ar' ? 'ع' : 'EN'}
        </button>
      ))}
    </div>
  )
}
