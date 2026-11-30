import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { NutritionalTargetsProvider } from './contexts/NutritionalTargetsContext'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { FirebaseDataProvider } from './contexts/FirebaseDataContext'
import Navbar from './components/Navbar'
import LoginScreen from './components/LoginScreen'
import ParentView from './pages/ParentView'
import NextMealView from './pages/NextMealView'

// Each screen is its own chunk, so a parent's phone doesn't download the clinician screens before the first
// paint. Next meal (where parents land) stays in the main bundle. The rest of the role's screens are fetched
// in the background once the app is idle (see prefetchFor), so the service worker has them for offline use.
const parentPages = {
  DailyView: () => import('./pages/DailyView'),
  LogMealView: () => import('./pages/LogMealView'),
  RefusalPlanView: () => import('./pages/RefusalPlanView'),
  HardMealView: () => import('./pages/HardMealView'),
  DebriefView: () => import('./pages/DebriefView'),
  JoinView: () => import('./pages/JoinView'),
  WeeklyView: () => import('./pages/WeeklyView'),
  StatsView: () => import('./pages/StatsView'),
  NotesView: () => import('./pages/NotesView'),
  AccountView: () => import('./pages/AccountView'),
}
const clinicianPages = {
  ClinicianView: () => import('./pages/ClinicianView'),
  ClinicianOverview: () => import('./pages/ClinicianOverview'),
  ClinicianInsights: () => import('./pages/ClinicianInsights'),
  ClinicianProgress: () => import('./pages/ClinicianProgress'),
  ClinicianCarePlan: () => import('./pages/ClinicianCarePlan'),
  ClinicianNotesView: () => import('./pages/ClinicianNotesView'),
  ClinicianSummary: () => import('./pages/ClinicianSummary'),
}
const P = Object.fromEntries(Object.entries({ ...parentPages, ...clinicianPages }).map(([k, load]) => [k, lazy(load)]))

function prefetchFor(role) {
  const loads = Object.values(role === 'clinician' ? clinicianPages : parentPages)
  const run = () => loads.forEach(load => load().catch(() => {}))
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 1500)
}

function PageLoading() {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
      <div style={{
        width: 28, height: 28, borderRadius: '50%',
        border: '3px solid var(--ink-mid)', borderTopColor: 'var(--ink)',
        animation: 'spin 0.8s linear infinite',
      }} />
    </div>
  )
}

function AppLayout() {
  const { user, role } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // Redirect to the correct view based on role; block access to the wrong view
  useEffect(() => {
    if (!user || !role) return
    const onParent    = pathname.startsWith('/parent')
    const onClinician = pathname.startsWith('/clinician')
    const onRoot      = pathname === '/'
    if (role === 'parent' && (onRoot || onClinician)) {
      navigate('/parent/daily', { replace: true })
    } else if (role === 'clinician' && (onRoot || onParent)) {
      navigate('/clinician', { replace: true })
    }
  }, [user, role, pathname, navigate])

  useEffect(() => { if (user && role) prefetchFor(role) }, [user, role])

  // Still resolving auth state — show neutral spinner
  if (user === undefined) {
    return (
      <div style={{
        minHeight: '100svh', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: 'var(--surface-warm)',
      }}>
        <div style={{
          width: 38, height: 38, borderRadius: '50%',
          border: '3px solid var(--ink)', borderTopColor: 'transparent',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  // Not authenticated — show Firebase login screen
  if (!user) return <LoginScreen />

  // Authenticated — show existing app unchanged
  return (
    <>
      {pathname !== '/' && <Navbar />}
      <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/" element={<Navigate to="/parent/next" replace />} />
        <Route path="/parent" element={<ParentView />}>
          <Route index element={<Navigate to="next" replace />} />
          <Route path="next" element={<NextMealView />} />
          <Route path="next/log/:meal" element={<P.LogMealView />} />
          <Route path="next/refused/:date/:meal" element={<P.RefusalPlanView />} />
          <Route path="next/hard/:meal" element={<P.HardMealView />} />
          <Route path="next/debrief/:date/:meal" element={<P.DebriefView />} />
          <Route path="join/:code" element={<P.JoinView />} />
          <Route path="daily" element={<P.DailyView />} />
          <Route path="weekly" element={<P.WeeklyView />} />
          <Route path="stats" element={<P.StatsView />} />
          <Route path="notes" element={<P.NotesView />} />
          <Route path="account" element={<P.AccountView />} />
        </Route>
        <Route path="/clinician/summary" element={<P.ClinicianSummary />} />
        <Route path="/clinician" element={<P.ClinicianView />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<P.ClinicianOverview />} />
          <Route path="progress" element={<P.ClinicianProgress />} />
          <Route path="insights" element={<P.ClinicianInsights />} />
          <Route path="care-plan" element={<P.ClinicianCarePlan />} />
          <Route path="notes" element={<P.ClinicianNotesView />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <FirebaseDataProvider>
        <NutritionalTargetsProvider>
          <BrowserRouter>
            <AppLayout />
          </BrowserRouter>
        </NutritionalTargetsProvider>
      </FirebaseDataProvider>
    </AuthProvider>
  )
}
