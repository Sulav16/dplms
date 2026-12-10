import type { ComponentType } from 'react'
import {
  LayoutDashboard, Users, BookOpen, Wallet, Megaphone,
  Sparkles, Bell, ShieldAlert, Network, ShieldCheck,
} from 'lucide-react'
import type { PageId } from '../types'

type IconType = ComponentType<{ size?: number; className?: string }>

interface Props {
  active: PageId
  onNavigate: (page: PageId) => void
}

// Core items: only "Overview" works for now, the rest are placeholders.
const coreItems: { label: string; icon: IconType; page?: PageId }[] = [
  { label: 'Overview', icon: LayoutDashboard, page: 'overview' },
  { label: 'User Management', icon: Users },
  { label: 'Course Management', icon: BookOpen },
  { label: 'Finance', icon: Wallet },
  { label: 'Communicate', icon: Megaphone },
]

// AI Workspace: one link per intern module.
const aiItems: { label: string; owner: string; icon: IconType; page: PageId }[] = [
  { label: 'Teacher Studio', owner: 'Kshitiz', icon: Sparkles, page: 'teacher-studio' },
  { label: 'Alerts & Reminders', owner: 'Karuna', icon: Bell, page: 'alerts-reminders' },
  { label: 'Risk Prediction', owner: 'Suraj', icon: ShieldAlert, page: 'risk-prediction' },
  { label: 'AI Routing & Logs', owner: 'Bijay', icon: Network, page: 'ai-routing-memory' },
  { label: 'Security & Isolation', owner: 'Naran', icon: ShieldCheck, page: 'ai-security' },
]

const activeClass = 'bg-brand text-white'
const idleClass = 'text-gray-600 hover:bg-gray-100'

export default function Sidebar({ active, onNavigate }: Props) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-white md:flex">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
          DP
        </span>
        <span className="text-lg font-semibold">DP LMS</span>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto p-3">
        <div className="space-y-1">
          {coreItems.map(({ label, icon: Icon, page }) => {
            const enabled = page !== undefined
            const isActive = enabled && active === page
            return (
              <button
                key={label}
                disabled={!enabled}
                onClick={() => page && onNavigate(page)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? activeClass : enabled ? idleClass : 'cursor-not-allowed text-gray-400'
                }`}
              >
                <Icon size={18} />
                {label}
                {!enabled && <span className="ml-auto text-xs">Soon</span>}
              </button>
            )
          })}
        </div>

        <div>
          <p className="mb-2 px-3 text-xs font-medium text-gray-500">AI Workspace</p>
          <div className="space-y-1">
            {aiItems.map(({ label, owner, icon: Icon, page }) => (
              <button
                key={page}
                onClick={() => onNavigate(page)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active === page ? activeClass : idleClass
                }`}
              >
                <Icon size={18} />
                <span className="flex-1 text-left">{label}</span>
                <span className={`text-xs ${active === page ? 'text-white/80' : 'text-gray-400'}`}>
                  {owner}
                </span>
              </button>
            ))}
          </div>
        </div>
      </nav>
    </aside>
  )
}
