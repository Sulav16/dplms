import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Gauge,
  GraduationCap,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react'
import { getOverview } from '../services/api'
import type { OverviewData } from '../services/api'
import type { PageId, Role } from '../types'

interface Props {
  role: Role
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const COPILOT_PROMPTS = [
  {
    lang: 'English',
    prompt: 'Which students have overdue fees above 5,000?',
  },
  {
    lang: 'Roman Nepali',
    prompt: '75% bhanda kam attendance kasko cha?',
  },
  {
    lang: 'नेपाली',
    prompt: 'मिडटर्म परीक्षाको औसत नतिजा कति छ?',
  },
]

const QUICK_MODULES: {
  id: PageId
  title: string
  subtitle: string
  icon: typeof BookOpen
}[] = [
  {
    id: 'teacher-studio',
    title: 'Teacher Studio',
    subtitle: 'Lesson plans & study notes',
    icon: Sparkles,
  },
  {
    id: 'alerts-reminders',
    title: 'Alerts & Reminders',
    subtitle: 'Attendance, marks & fee rules',
    icon: BellRing,
  },
  {
    id: 'ai-routing-memory',
    title: 'AI Routing & Logs',
    subtitle: 'Model routing, cache & spend',
    icon: Gauge,
  },
]

const OVERVIEW_CACHE_TTL_MS = 60_000
const overviewCache: Record<string, { data: OverviewData; ts: number }> = {}

export default function Overview({ role }: Props) {
  const cached = overviewCache[role]
  const isFresh = cached && Date.now() - cached.ts < OVERVIEW_CACHE_TTL_MS

  const [data, setData] = useState<OverviewData | null>(cached?.data ?? null)
  const [loading, setLoading] = useState(!isFresh)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const hit = overviewCache[role]
    if (hit && Date.now() - hit.ts < OVERVIEW_CACHE_TTL_MS) {
      setData(hit.data)
      setError(null)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    getOverview(role)
      .then((d) => {
        if (!cancelled) {
          overviewCache[role] = { data: d, ts: Date.now() }
          setData(d)
          setError(null)
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [role])


  const openCopilot = (prompt = '') => {
    window.dispatchEvent(new CustomEvent('dplms:ask-copilot', { detail: prompt }))
  }

  const goToModule = (page: PageId) => {
    window.dispatchEvent(new CustomEvent('dplms:navigate', { detail: page }))
  }

  const stats = [
    {
      label: 'Total Students',
      value: data ? data.total_students.toLocaleString() : error ? '—' : null,
      sub: 'Enrolled in SULAV',
      live: true,
      icon: GraduationCap,
    },
    {
      label: 'Instructors',
      value: data ? data.total_instructors.toLocaleString() : error ? '—' : null,
      sub: 'Active faculty',
      live: true,
      icon: UserCheck,
    },
    {
      label: 'Courses',
      value: data ? data.total_courses.toLocaleString() : error ? '—' : null,
      sub: 'Running programs',
      live: true,
      icon: BookOpen,
    },
    {
      label: 'Estimated Revenue',
      value: 'Rs. 48.6 L',
      sub: 'Sample figure',
      live: false,
      icon: Wallet,
    },
  ]

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {getGreeting()}
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Live institute overview and AI workspace for{' '}
          <span className="font-medium text-slate-700">SULAV</span>.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-sm text-red-700">
          Could not load live numbers: {error}
        </div>
      )}

      {/* Compact KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, sub, live, icon: Icon }) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200/90 bg-white p-4 transition-all duration-200 hover:border-brand/30 hover:shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">{label}</span>
              <Icon size={16} className="text-slate-400" />
            </div>
            <div className="mt-2">
              {loading && live ? (
                <div className="h-7 w-16 animate-pulse rounded-md bg-slate-100" />
              ) : (
                <p className="text-2xl font-bold tracking-tight text-slate-900">
                  {value}
                </p>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">{sub}</p>
          </div>
        ))}
      </div>

      {/* Compact 2-column Bento grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Quick Copilot Queries */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Quick Copilot Queries
              </h2>
              <p className="text-xs text-slate-500">
                Click any question to run it live against your institute database.
              </p>
            </div>
            <span className="hidden rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark sm:inline-block">
              Read-only
            </span>
          </div>

          <div className="mt-4 space-y-2">
            {COPILOT_PROMPTS.map((item) => (
              <button
                key={item.lang}
                type="button"
                onClick={() => openCopilot(item.prompt)}
                className="group flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 px-3.5 py-2.5 text-left transition-all hover:border-brand/40 hover:bg-brand-soft/40 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-brand">
                    {item.lang}
                  </span>
                  <p className="truncate text-sm font-medium text-slate-800 group-hover:text-slate-900">
                    {item.prompt}
                  </p>
                </div>
                <ArrowUpRight
                  size={15}
                  className="shrink-0 text-slate-400 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand"
                />
              </button>
            ))}
          </div>
        </div>

        {/* Right: Workspace Modules */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">Workspace Modules</h2>
          <p className="text-xs text-slate-500">
            Jump directly into any live AI tool.
          </p>

          <div className="mt-4 space-y-2">
            {QUICK_MODULES.map(({ id, title, subtitle, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => goToModule(id)}
                className="group flex w-full items-center gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 text-left transition-all hover:border-brand/40 hover:bg-slate-50/70 cursor-pointer"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand transition-transform duration-200 group-hover:scale-105">
                  <Icon size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{title}</p>
                  <p className="truncate text-xs text-slate-500">{subtitle}</p>
                </div>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-brand"
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
