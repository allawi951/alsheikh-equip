import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { useState, type ReactNode } from 'react'
import { I18nProvider, useI18n } from './lib/i18n'
import { AuthProvider, useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { Loading, Toaster } from './components/ui'
import { LangSwitch } from './components/LangSwitch'
import Login from './pages/Login'
import Home from './pages/Home'
import Bookings from './pages/Bookings'
import EquipmentPage, { EquipmentDetail } from './pages/Equipment'
import Finance from './pages/Finance'
import Inventory from './pages/Inventory'
import Customers from './pages/Customers'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import WorkerHome from './pages/WorkerHome'

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Toaster />
          <Gate />
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  )
}

function Gate() {
  const { session, profile, loading } = useAuth()
  const { t } = useI18n()
  if (loading) return <Loading />
  if (!session) return <Login />
  if (!profile || !profile.active) {
    return (
      <div className="p-8 text-center">
        <p className="text-xl font-bold mb-4">{t('accountDisabled')}</p>
        <button className="underline" onClick={() => supabase.auth.signOut()}>{t('logout')}</button>
      </div>
    )
  }
  if (profile.role === 'worker') return <WorkerHome />
  return (
    <OwnerShell>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/bookings" element={<Bookings />} />
        <Route path="/equipment" element={<EquipmentPage />} />
        <Route path="/equipment/:id" element={<EquipmentDetail />} />
        <Route path="/finance" element={<Finance />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </OwnerShell>
  )
}

const NAV = [
  { to: '/', icon: '🏠', k: 'home' },
  { to: '/bookings', icon: '📅', k: 'bookings' },
  { to: '/equipment', icon: '🚜', k: 'equipment' },
  { to: '/finance', icon: '💰', k: 'finance' },
]
const MORE = [
  { to: '/inventory', icon: '📦', k: 'inventory' },
  { to: '/customers', icon: '👥', k: 'customers' },
  { to: '/reports', icon: '📊', k: 'reports' },
  { to: '/settings', icon: '⚙️', k: 'settings' },
]

function OwnerShell({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [more, setMore] = useState(false)
  const loc = useLocation()
  const moreActive = MORE.some((m) => loc.pathname.startsWith(m.to))
  return (
    <div className="min-h-dvh pb-24 md:pb-6">
      <header className="bg-brand-600 text-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between sticky top-0 z-30 no-print">
        <div className="flex items-center gap-2 min-w-0">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} className="w-9 h-9 rounded-xl" alt="" />
          <div className="min-w-0">
            <div className="font-extrabold leading-tight">{t('appName')}</div>
            <div className="text-xs opacity-80 truncate">{profile?.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LangSwitch dark />
          <button onClick={() => supabase.auth.signOut()} className="text-sm bg-black/20 rounded-full px-3 py-1.5 font-bold whitespace-nowrap">{t('logout')}</button>
        </div>
      </header>

      {/* side nav for tablets / computers */}
      <nav className="hidden md:flex flex-col gap-1 fixed top-16 bottom-0 start-0 w-56 bg-white border-e border-stone-200 p-3 no-print">
        {[...NAV, ...MORE].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => `rounded-xl px-3 py-3 font-bold flex items-center gap-3 ${isActive ? 'bg-brand-50 text-brand-700' : 'text-stone-700 hover:bg-stone-100'}`}>
            <span className="text-2xl">{n.icon}</span>{t(n.k)}
          </NavLink>
        ))}
      </nav>

      <main className="md:ms-56 print:ms-0"><div className="p-4 max-w-4xl mx-auto">{children}</div></main>

      {/* bottom nav for phones */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 grid grid-cols-5 z-30 pb-[env(safe-area-inset-bottom)] no-print">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setMore(false)}
            className={({ isActive }) => `flex flex-col items-center py-2 text-xs font-bold ${isActive ? 'text-brand-700' : 'text-stone-500'}`}>
            <span className="text-2xl leading-none mb-0.5">{n.icon}</span>{t(n.k)}
          </NavLink>
        ))}
        <button onClick={() => setMore((m) => !m)} className={`flex flex-col items-center py-2 text-xs font-bold ${moreActive || more ? 'text-brand-700' : 'text-stone-500'}`}>
          <span className="text-2xl leading-none mb-0.5">☰</span>{t('more')}
        </button>
      </nav>
      {more && (
        <div className="md:hidden fixed inset-0 z-20 bg-black/30" onClick={() => setMore(false)}>
          <div className="absolute bottom-16 inset-x-3 bg-white rounded-3xl p-3 grid grid-cols-2 gap-2 shadow-xl" onClick={(e) => e.stopPropagation()}>
            {MORE.map((n) => (
              <NavLink key={n.to} to={n.to} onClick={() => setMore(false)}
                className="rounded-2xl bg-stone-100 p-4 flex flex-col items-center font-bold">
                <span className="text-3xl">{n.icon}</span>{t(n.k)}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
