import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { PageId, Role } from './types'
import { logoutSession, restoreSession, type AuthSession } from './services/auth'
import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import CopilotDrawer from './components/CopilotDrawer'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import Overview from './pages/Overview'
import TeacherStudio from './modules/teacher-studio/Index'
import AlertsReminders from './modules/alerts-reminders/Index'
import RiskPrediction from './modules/risk-prediction/Index'
import AiRoutingMemory from './modules/ai-routing-memory/Index'
import AiSecurity from './modules/ai-security/Index'

const pages: Record<PageId, (props: { role: Role }) => React.JSX.Element> = {
  overview: Overview,
  'teacher-studio': TeacherStudio,
  'alerts-reminders': AlertsReminders,
  'risk-prediction': RiskPrediction,
  'ai-routing-memory': AiRoutingMemory,
  'ai-security': AiSecurity,
}

export default function App() {
  const [inApp, setInApp] = useState<boolean>(() => window.location.hash === '#dashboard')
  const [page, setPage] = useState<PageId>('overview')
  const [session, setSession] = useState<AuthSession | null>(null)
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true)
  const Page = pages[page]

  useEffect(() => {
    let active = true
    void restoreSession().then((restored) => {
      if (active) {
        setSession(restored)
        setCheckingAuth(false)
      }
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const onHashChange = () => {
      setInApp(window.location.hash === '#dashboard')
    }
    const onNavigateEvent = (e: Event) => {
      const target = (e as CustomEvent<PageId>).detail
      if (target) {
        setPage(target)
        window.scrollTo({ top: 0 })
      }
    }
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('dplms:navigate', onNavigateEvent)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('dplms:navigate', onNavigateEvent)
    }
  }, [])

  const handleEnterApp = (targetPage: PageId = 'overview') => {
    setPage(targetPage)
    setInApp(true)
    window.location.hash = 'dashboard'
    window.scrollTo({ top: 0 })
  }

  const handleBackHome = () => {
    setInApp(false)
    window.location.hash = ''
    window.scrollTo({ top: 0 })
  }

  const handleLogout = () => {
    const token = session?.token ?? null
    setSession(null)
    void logoutSession(token)
  }

  if (!inApp) {
    return <LandingPage onEnterApp={handleEnterApp} />
  }

  if (checkingAuth) {
    return (
      <div className="flex h-screen items-center justify-center bg-page text-slate-600">
        <Loader2 size={22} className="animate-spin text-brand" />
      </div>
    )
  }

  if (!session) {
    return <LoginPage onSuccess={setSession} onBack={handleBackHome} />
  }

  return (
    <div className="flex h-screen bg-page">
      <Sidebar active={page} onNavigate={setPage} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          role={session.role}
          instituteId={session.instituteId}
          onLogout={handleLogout}
        />
        <main className="flex-1 overflow-y-auto p-6">
          <Page role={session.role} />
        </main>
      </div>
      <CopilotDrawer role={session.role} />
    </div>
  )
}
