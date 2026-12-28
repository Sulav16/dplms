import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  Loader2,
  LogOut,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import type { PageId, Role } from '../types'
import { getOverviewDetails, type OverviewDetailItem } from '../services/api'

interface Props {
  role: Role
  instituteId: string
  onLogout: () => void
}

interface NavShortcut {
  page: PageId
  label: string
  keywords: string
}

const NAV_SHORTCUTS: NavShortcut[] = [
  { page: 'overview', label: 'Overview', keywords: 'dashboard kpi stats fees attendance exams' },
  { page: 'teacher-studio', label: 'Teacher Studio', keywords: 'quiz lesson notes syllabus teacher studio' },
  { page: 'alerts-reminders', label: 'Alerts & Reminders', keywords: 'alerts reminders rules overdue notifications email sms' },
  { page: 'risk-prediction', label: 'Risk Prediction', keywords: 'risk dropout prediction at-risk student' },
  { page: 'ai-routing-memory', label: 'AI Routing & Logs', keywords: 'routing logs cache memory models groq gemini' },
  { page: 'ai-security', label: 'Security & Isolation', keywords: 'security isolation audit files tenant auth rls' },
]

interface DirectoryResults {
  students: { items: OverviewDetailItem[]; total: number }
  instructors: { items: OverviewDetailItem[]; total: number }
  courses: { items: OverviewDetailItem[]; total: number }
}

const EMPTY_RESULTS: DirectoryResults = {
  students: { items: [], total: 0 },
  instructors: { items: [], total: 0 },
  courses: { items: [], total: 0 },
}

export default function Topbar({ role, instituteId, onLogout }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<DirectoryResults>(EMPTY_RESULTS)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const reqIdRef = useRef(0)

  const trimmed = query.trim()
  const isAdmin = role === 'admin'

  const matchingPages = trimmed
    ? NAV_SHORTCUTS.filter((item) => {
        const q = trimmed.toLowerCase()
        return item.label.toLowerCase().includes(q) || item.keywords.includes(q)
      })
    : NAV_SHORTCUTS

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      } else if (e.key === 'Escape') {
        setOpen(false)
        inputRef.current?.blur()
      }
    }
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [])

  useEffect(() => {
    if (!isAdmin || trimmed.length < 2) {
      reqIdRef.current += 1
      setResults(EMPTY_RESULTS)
      setLoading(false)
      setError('')
      return
    }

    const currentReq = ++reqIdRef.current
    setLoading(true)
    setError('')

    const timer = window.setTimeout(() => {
      void Promise.all([
        getOverviewDetails('students', role, { search: trimmed, limit: 5 }, instituteId),
        getOverviewDetails('instructors', role, { search: trimmed, limit: 5 }, instituteId),
        getOverviewDetails('courses', role, { search: trimmed, limit: 5 }, instituteId),
      ])
        .then(([studentsRes, instructorsRes, coursesRes]) => {
          if (reqIdRef.current !== currentReq) return
          setResults({
            students: { items: studentsRes.items, total: studentsRes.total },
            instructors: { items: instructorsRes.items, total: instructorsRes.total },
            courses: { items: coursesRes.items, total: coursesRes.total },
          })
        })
        .catch((err) => {
          if (reqIdRef.current !== currentReq) return
          setError(err instanceof Error ? err.message : 'Search failed')
        })
        .finally(() => {
          if (reqIdRef.current === currentReq) setLoading(false)
        })
    }, 300)

    return () => window.clearTimeout(timer)
  }, [trimmed, isAdmin, role, instituteId])

  const navigateTo = (page: PageId) => {
    window.dispatchEvent(new CustomEvent<PageId>('dplms:navigate', { detail: page }))
    setOpen(false)
    setQuery('')
  }

  const totalDirectoryHits =
    results.students.items.length +
    results.instructors.items.length +
    results.courses.items.length

  const hasNothing =
    !loading &&
    !error &&
    trimmed.length >= 2 &&
    matchingPages.length === 0 &&
    (!isAdmin || totalDirectoryHits === 0)

  return (
    <header className="flex items-center gap-4 border-b border-line bg-white px-6 py-3.5">
      <div ref={containerRef} className="relative max-w-md flex-1">
        <Search
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          placeholder={
            isAdmin
              ? 'Search students, instructors, courses, pages...'
              : 'Jump to workspace modules...'
          }
          aria-label="Global workspace search"
          className="w-full rounded-xl border border-line bg-page py-2 pl-10 pr-16 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X size={15} />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-400 sm:inline-block">
            Ctrl K
          </kbd>
        )}

        {open && (
          <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-96 overflow-y-auto rounded-2xl border border-line bg-white p-2 shadow-lg">
            {loading && (
              <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
                <Loader2 size={14} className="animate-spin text-brand" />
                Searching directory...
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            {isAdmin && results.students.items.length > 0 && (
              <div className="mb-2">
                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Students ({results.students.total})
                </p>
                {results.students.items.map((item) => (
                  <button
                    key={`student-${item.id}`}
                    type="button"
                    onClick={() => navigateTo('overview')}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-page cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <GraduationCap size={15} className="shrink-0 text-brand-dark" />
                      <span className="truncate font-medium text-slate-800">{item.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">{item.detail}</span>
                  </button>
                ))}
              </div>
            )}

            {isAdmin && results.instructors.items.length > 0 && (
              <div className="mb-2">
                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Instructors ({results.instructors.total})
                </p>
                {results.instructors.items.map((item) => (
                  <button
                    key={`instructor-${item.id}`}
                    type="button"
                    onClick={() => navigateTo('overview')}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-page cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Users size={15} className="shrink-0 text-brand-dark" />
                      <span className="truncate font-medium text-slate-800">{item.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">{item.detail}</span>
                  </button>
                ))}
              </div>
            )}

            {isAdmin && results.courses.items.length > 0 && (
              <div className="mb-2">
                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Courses ({results.courses.total})
                </p>
                {results.courses.items.map((item) => (
                  <button
                    key={`course-${item.id}`}
                    type="button"
                    onClick={() => navigateTo('overview')}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-page cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <BookOpen size={15} className="shrink-0 text-brand-dark" />
                      <span className="truncate font-medium text-slate-800">{item.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">{item.detail}</span>
                  </button>
                ))}
              </div>
            )}

            {matchingPages.length > 0 && (
              <div>
                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Workspace Modules
                </p>
                {matchingPages.map((item) => (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => navigateTo(item.page)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-page hover:text-slate-900 cursor-pointer"
                  >
                    <span className="font-medium">{item.label}</span>
                    <ArrowRight size={14} className="text-slate-400" />
                  </button>
                ))}
              </div>
            )}

            {hasNothing && (
              <p className="px-3 py-4 text-center text-xs text-slate-500">
                No matches for &ldquo;{trimmed}&rdquo;
              </p>
            )}

            {!isAdmin && trimmed.length >= 2 && (
              <p className="mt-1 border-t border-line px-3 pt-2 text-[11px] text-slate-400">
                Directory search for students &amp; instructors is available to Admin accounts.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        <span className="rounded-full bg-brand-soft px-3.5 py-1.5 text-sm font-medium text-brand-dark">
          {instituteId}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-page px-3 py-1.5 text-sm font-medium capitalize text-slate-800">
          <ShieldCheck size={15} className="text-brand-dark" />
          {role}
        </span>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
        >
          <LogOut size={15} />
          Sign out
        </button>
      </div>
    </header>
  )
}
