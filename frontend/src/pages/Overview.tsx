import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Download,
  Gauge,
  GraduationCap,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react'

import { getOverview, getOverviewDetails } from '../services/api'
import type { OverviewData, OverviewDetailItem, OverviewMetric } from '../services/api'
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

  const canDrillDown = role === 'admin'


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

  const [activeMetric, setActiveMetric] = useState<OverviewMetric | null>(null)
  const [detailItems, setDetailItems] = useState<OverviewDetailItem[]>([])
  const [detailTotal, setDetailTotal] = useState(0)
  const [detailSearch, setDetailSearch] = useState('')
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)

  const loadDetails = (metric: OverviewMetric, search: string, offset = 0, append = false) => {
    setDetailLoading(true)
    setDetailError(null)
    getOverviewDetails(metric, role, { search, limit: 50, offset })
      .then((res) => {
        setDetailItems((prev) => (append ? [...prev, ...res.items] : res.items))
        setDetailTotal(res.total)
      })
      .catch((e: Error) => setDetailError(e.message))
      .finally(() => setDetailLoading(false))
  }

  useEffect(() => {
    if (!canDrillDown && activeMetric) setActiveMetric(null)
  }, [canDrillDown, activeMetric])


  useEffect(() => {
    if (!activeMetric) return
    const timer = setTimeout(() => {
      loadDetails(activeMetric, detailSearch, 0, false)
    }, 250)
    return () => clearTimeout(timer)
  }, [activeMetric, detailSearch, role])

  const exportDetailsCsv = () => {
    if (!activeMetric || detailItems.length === 0) return
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows = ['#,Name,Type', ...detailItems.map((it, idx) => `${idx + 1},${esc(it.name)},${esc(it.detail)}`)]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `dplms-${activeMetric}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const openCopilot = (prompt = '') => {
    window.dispatchEvent(new CustomEvent('dplms:ask-copilot', { detail: prompt }))
  }

  const goToModule = (page: PageId) => {
    window.dispatchEvent(new CustomEvent('dplms:navigate', { detail: page }))
  }

    const stats: {
    label: string
    metric?: OverviewMetric
    value: string | null
    sub: string
    live: boolean
    icon: typeof GraduationCap
  }[] = [
    {
      label: 'Total Students',
      metric: 'students',
      value: data ? data.total_students.toLocaleString() : error ? '—' : null,
      sub: 'Enrolled in SULAV · Click to view',
      live: true,
      icon: GraduationCap,
    },
    {
      label: 'Instructors',
      metric: 'instructors',
      value: data ? data.total_instructors.toLocaleString() : error ? '—' : null,
      sub: 'Active faculty · Click to view',
      live: true,
      icon: UserCheck,
    },
    {
      label: 'Courses',
      metric: 'courses',
      value: data ? data.total_courses.toLocaleString() : error ? '—' : null,
      sub: 'Running programs · Click to view',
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
        {stats.map(({ label, metric, value, sub, live, icon: Icon }) => {
          const clickable = canDrillDown && Boolean(metric)
          return (
            <button
              key={label}
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (!metric) return
                setDetailSearch('')
                setDetailItems([])
                setActiveMetric(metric)
              }}
              className={`rounded-xl border border-slate-200/90 bg-white p-4 text-left transition-all duration-200 ${
                clickable
                  ? 'cursor-pointer hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-xs'
                  : 'cursor-default'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">{label}</span>
                <Icon size={16} className={clickable ? 'text-brand/70' : 'text-slate-400'} />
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
            </button>
          )
        })}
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
            {/* KPI Drill-Down Modal */}
      {activeMetric && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-[2px]"
          onClick={() => setActiveMetric(null)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold capitalize text-slate-900">
                  {activeMetric} ({detailTotal.toLocaleString()})
                </h2>
                <p className="text-xs text-slate-500">Live records from SULAV</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportDetailsCsv}
                  disabled={detailItems.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark disabled:opacity-50 cursor-pointer"
                >
                  <Download size={13} />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMetric(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="border-b border-slate-100 px-5 py-3">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  placeholder={`Search ${activeMetric}...`}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-brand focus:bg-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {detailError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{detailError}</p>
              )}
              {!detailError && detailItems.length === 0 && !detailLoading && (
                <p className="py-8 text-center text-sm text-slate-400">No matching records found.</p>
              )}
              {detailItems.length > 0 && (
                <ul className="divide-y divide-slate-100">
                  {detailItems.map((it, idx) => (
                    <li key={it.id} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-medium text-slate-800">
                        <span className="mr-2 text-xs text-slate-400">{idx + 1}.</span>
                        {it.name}
                      </span>
                      <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-dark">
                        {it.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {detailLoading && (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500">
                  <Loader2 size={14} className="animate-spin text-brand" />
                  Loading live records...
                </div>
              )}
            </div>

            {detailItems.length < detailTotal && !detailLoading && (
              <div className="border-t border-slate-100 px-5 py-3 text-center">
                <button
                  type="button"
                  onClick={() => loadDetails(activeMetric, detailSearch, detailItems.length, true)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark cursor-pointer"
                >
                  Load more ({detailTotal - detailItems.length} remaining)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
