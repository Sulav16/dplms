import { useEffect, useState } from 'react'
import type { PageId, Role } from './types'
import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import CopilotDrawer from './components/CopilotDrawer'
import LandingPage from './pages/LandingPage'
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
  const [role, setRole] = useState<Role>('admin')
  const Page = pages[page]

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

  if (!inApp) {
    return <LandingPage onEnterApp={handleEnterApp} />
  }

  return (
    <div className="flex h-screen bg-page">
      <Sidebar active={page} onNavigate={setPage} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={role} onRoleChange={setRole} />
        <main className="flex-1 overflow-y-auto p-6">
          <Page role={role} />
        </main>
      </div>
      <CopilotDrawer role={role} />
    </div>
  )
}
