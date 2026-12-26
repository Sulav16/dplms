import { useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react'
import { loginWithPassword, type AuthSession } from '../services/auth'

interface Props {
  onSuccess: (session: AuthSession) => void
  onBack: () => void
}

const DEMO_ACCOUNTS = [
  {
    label: 'Admin',
    email: 'admin@dplms.demo',
    password: 'DemoAdmin@2026',
    desc: 'Full workspace + Copilot',
  },
  {
    label: 'Teacher',
    email: 'teacher@dplms.demo',
    password: 'DemoTeacher@2026',
    desc: 'Studio & class tools',
  },
  {
    label: 'Student',
    email: 'student@dplms.demo',
    password: 'DemoStudent@2026',
    desc: 'Read-only student view',
  },
] as const

export default function LoginPage({ onSuccess, onBack }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const runLogin = async (targetEmail: string, targetPassword: string) => {
    setError('')
    setLoading(true)
    try {
      const session = await loginWithPassword(targetEmail, targetPassword)
      onSuccess(session)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter both email and password.')
      return
    }
    void runLogin(email, password)
  }

  const handleDemoClick = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail)
    setPassword(demoPassword)
    void runLogin(demoEmail, demoPassword)
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft size={16} />
          Back to home
        </button>

        <div className="rounded-2xl border border-line bg-white p-7 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                Sign in to DPLMS
              </h1>
              <p className="text-xs text-slate-500">
                Verified Supabase Auth &middot; Tenant-isolated workspace
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@institute.edu"
                  disabled={loading}
                  className="w-full rounded-xl border border-line bg-page py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={loading}
                  className="w-full rounded-xl border border-line bg-page py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-line pt-5">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Quick Demo Accounts (1-click sign in)
            </p>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((demo) => (
                <button
                  key={demo.label}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoClick(demo.email, demo.password)}
                  title={`${demo.email} / ${demo.password}`}
                  className="flex flex-col items-start rounded-xl border border-line bg-page px-3 py-2 text-left transition-all hover:border-brand hover:bg-brand-soft/40 disabled:opacity-50 cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-900">{demo.label}</span>
                  <span className="mt-0.5 text-[11px] leading-tight text-slate-500">
                    {demo.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
