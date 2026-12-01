import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'
import { useI18n } from './i18n'

interface Auth { session: Session | null; profile: Profile | null; loading: boolean; reloadProfile: () => Promise<void> }
const Ctx = createContext<Auth>({ session: null, profile: null, loading: true, reloadProfile: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const { setLang } = useI18n()

  async function load(s: Session | null) {
    setSession(s)
    if (!s) { setProfile(null); setLoading(false); return }
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    setProfile(data as Profile | null)
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') {
        setLoading(true)
        // defer to avoid calling supabase inside the auth callback
        setTimeout(() => load(s).then(() => {}), 0)
      } else setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // apply the user's saved language when they sign in
  useEffect(() => { if (profile?.lang) setLang(profile.lang) }, [profile?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Ctx.Provider value={{ session, profile, loading, reloadProfile: () => load(session) }}>
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)
