import type { ComponentType } from 'react'
import {
  LayoutDashboard,
  Users,
  BookOpen,
  Wallet,
  Megaphone,
  Sparkles,
  Bell,
  ShieldAlert,
  Network,
  ShieldCheck,
  GraduationCap,
  ArrowLeft,
} from 'lucide-react'
import type { PageId } from '../types'

type IconType = ComponentType<{ size?: number; className?: string }>

interface Props {
  active: PageId
  onNavigate: (page: PageId) => void
}

const coreItems: { label: string; icon: IconType; page?: PageId }[] = [
  { label: 'Overview', icon: LayoutDashboard, page: 'overview' },
  { label: 'Users', icon: Users },
  { label: 'Courses', icon: BookOpen },
  { label: 'Finance', icon: Wallet },
  { label: 'Communicate', icon: Megaphone },
]

const aiItems: { label: string; icon: IconType; page: PageId }[] = [
  { label: 'Teacher Studio', icon: Sparkles, page: 'teacher-studio' },
  { label: 'Alerts & Reminders', icon: Bell, page: 'alerts-reminders' },
  { label: 'Risk Prediction', icon: ShieldAlert, page: 'risk-prediction' },
  { label: 'AI Routing & Logs', icon: Network, page: 'ai-routing-memory' },
  { label: 'Security & Isolation', icon: ShieldCheck, page: 'ai-security' },
]

export default function Sidebar({ active, onNavigate }: Props) {
  const goHome = () => {
    window.location.hash = ''
    window.scrollTo({ top: 0 })
  }

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-white md:flex">
      <button
        type="button"
        onClick={goHome}
        className="flex items-center gap-3 border-b border-line px-5 py-4 text-left transition-colors hover:bg-slate-50 cursor-pointer"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white">
          <GraduationCap size={19} />
        </span>
        <span className="text-lg font-bold tracking-tight text-slate-900">
          DP <span className="text-brand">LMS</span>
        </span>
      </button>

      <nav className="flex-1 space-y-6 overflow-y-auto p-3.5">
        <div className="space-y-1">
          {coreItems.map(({ label, icon: Icon, page }) => {
            const enabled = page !== undefined
            const isActive = enabled && active === page
            return (
              <button
                key={label}
                type="button"
                disabled={!enabled}
                onClick={() => page && onNavigate(page)}
                className={`flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand text-white shadow-xs'
                    : enabled
                      ? 'text-slate-700 hover:bg-slate-100 cursor-pointer'
                      : 'cursor-not-allowed text-slate-400'
                }`}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            )
          })}
        </div>

        <div>
          <p className="mb-2 px-3.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            AI Workspace
          </p>
          <div className="space-y-1">
            {aiItems.map(({ label, icon: Icon, page }) => {
              const isActive = active === page
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => onNavigate(page)}
                  className={`flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </nav>

      <div className="border-t border-line p-3.5">
        <button
          type="button"
          onClick={goHome}
          className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Back to home</span>
        </button>
      </div>
    </aside>
  )
}
