import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight, BadgeCheck, Building2, CircleAlert, Download, FileScan,
  Fingerprint, KeyRound, LoaderCircle, LogOut, ShieldCheck, UserRound,
} from 'lucide-react'
import { client, local, message, signIn } from './api'
import type { Api, Identity } from './api'
import { DocumentPanel, FilePanel } from './Tools'
import AuditLog from './AuditLog'
import './security.css'

type Session = { api: Api; me: Identity; permissions: string[]; expires: number }

const permissionLabels = new Map([
  ['inspect_documents', 'Inspect documents'],
  ['request_own_file_access', 'Request access to my files'],
  ['download_own_files', 'Download my files'],
  ['view_institute_audit_logs', 'View institute audit logs'],
])

function Login({ start, notice }: { start: (email: string, password: string) => Promise<void>; notice: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    e.currentTarget.reset()
    setBusy(true)
    setError('')
    try {
      await start(String(form.get('email')).trim(), String(form.get('password')))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return <div className="mx-auto my-4 grid max-w-4xl overflow-hidden rounded-2xl border border-line bg-white shadow-sm @3xl:my-16 @3xl:grid-cols-2">
    <div className="relative flex flex-col justify-between overflow-hidden bg-brand-dark p-7 text-white @3xl:p-10">
      <div className="flex items-center gap-2 text-sm font-semibold tracking-wide"><ShieldCheck size={20}/> DP LMS</div>
      <div className="sec-emblem relative mx-auto my-10 hidden size-44 place-items-center rounded-full @3xl:grid" aria-hidden>
        <ShieldCheck size={94} strokeWidth={1.3} />
        <KeyRound className="absolute -left-3 top-8 rounded-full bg-white p-2 text-brand" size={36}/>
        <Fingerprint className="absolute -right-2 bottom-6 rounded-full bg-white p-2 text-brand" size={36}/>
      </div>
      <div className="relative mt-6">
        <h1 className="text-2xl font-semibold tracking-tight">Security &amp; Isolation</h1>
        <p className="mt-2 text-sm leading-6 text-emerald-50">Access private files, inspect documents and review activity within your institute.</p>
      </div>
    </div>
    <form onSubmit={submit} className="flex flex-col justify-center gap-5 p-7 @3xl:p-10">
      <div>
        <p className="sec-label mb-2 text-brand">Local workspace</p>
        <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
        <p className="mt-2 text-sm text-gray-600">Use a local Supabase test account.</p>
      </div>
      {local ? <>
        <label>Email address<input name="email" type="email" autoComplete="username" required placeholder="Email address" /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required placeholder="Password" /></label>
        {(error || notice) && <p role="alert">{error || notice}</p>}
        <button className="sec-btn" disabled={busy}>{busy ? <><LoaderCircle size={17} className="animate-spin"/> Verifying identity…</> : <>Sign in securely <ArrowRight size={17}/></>}</button>
      </> : <a className="sec-btn" href="http://127.0.0.1:8765/security">Open local dashboard <ArrowRight size={16}/></a>}
      <p className="text-xs leading-5 text-gray-500">Your verified membership determines access. The workspace role selector has no effect here.</p>
    </form>
  </div>
}

function Dashboard({ session, logout }: { session: Session; logout: () => void }) {
  const { api, me, permissions } = session
  const [counts, setCounts] = useState({ inspected: 0, flagged: 0, downloads: 0 })
  const stats = [
    { name: 'Documents inspected', value: counts.inspected, Icon: FileScan },
    { name: 'Flagged documents', value: counts.flagged, Icon: CircleAlert },
    { name: 'Files downloaded', value: counts.downloads, Icon: Download },
  ]
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Security &amp; Isolation</h1>
        <p className="mt-1 text-sm text-gray-500">Manage your verified access and inspect untrusted content.</p>
      </div>
      <button className="sec-btn sec-secondary" onClick={logout}><LogOut size={16}/> Sign out</button>
    </header>
    <section className="sec-card">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2><ShieldCheck/> Verified identity</h2>
        <span className="flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand"><BadgeCheck size={15}/> Authenticated</span>
      </div>
      <dl className="grid gap-4 text-sm @xl:grid-cols-[2fr_1fr_1fr]">
        <div><dt><Fingerprint/>User ID</dt><dd className="break-all font-mono text-xs">{me.user_id}</dd></div>
        <div><dt><Building2/>Institute</dt><dd>{me.institute_id}</dd></div>
        <div><dt><UserRound/>Role</dt><dd className="capitalize">{me.role}</dd></div>
        <div className="col-span-full border-t border-line pt-4">
          <dt><KeyRound/>Explicit permissions</dt>
          <dd className="flex flex-wrap gap-2">
            {permissions.length ? permissions.map(action => (
              <span key={action} className="rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand">
                {permissionLabels.get(action) ?? action.replaceAll('_', ' ')}
              </span>
            )) : 'None listed'}
          </dd>
        </div>
      </dl>
    </section>
    <section aria-label="Session activity">
      <h2 className="sec-label mb-2 text-gray-500">This sign-in session</h2>
      <div className="grid gap-3 @xl:grid-cols-3">
        {stats.map(({ name, value, Icon }) => <div key={name} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3">
          <span className={Icon === CircleAlert ? 'rounded-xl bg-amber-50 p-3 text-amber-700' : 'rounded-xl bg-brand-soft p-3 text-brand'}><Icon size={21}/></span>
          <div><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-gray-600">{name}</p></div>
        </div>)}
      </div>
    </section>
    <div className="grid gap-5 @3xl:grid-cols-2">
      <FilePanel api={api} onDownload={() => setCounts(c => ({ ...c, downloads: c.downloads + 1 }))}/>
      <DocumentPanel api={api} onInspect={flagged => setCounts(c => ({
        ...c, inspected: c.inspected + 1, flagged: c.flagged + Number(flagged),
      }))}/>
    </div>
    {me.role === 'admin' && permissions.includes('view_institute_audit_logs') &&
      <AuditLog api={api} institute={me.institute_id}/>}
  </div>
}

export default function AiSecurity() {
  const [session, setSession] = useState<Session | null>(null)
  const [notice, setNotice] = useState('')
  const generation = useRef(0)

  function end(reason: string) {
    generation.current++
    setSession(null)
    setNotice(reason)
  }

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(() => end('Session expired. Sign in again.'), session.expires - Date.now())
    return () => window.clearTimeout(timer)
  }, [session])

  async function start(email: string, password: string) {
    const id = ++generation.current
    setNotice('')
    const { token, expires } = await signIn(email, password)
    const api = client(token, () => {
      if (generation.current === id) end('Session expired. Sign in again.')
    })
    try {
      const { data: me } = await api.me()
      const result = await api.permissions()
      if (result.meta.institute_id !== me.institute_id || result.data.role !== me.role) {
        throw new Error('Membership changed. Please sign in again.')
      }
      if (generation.current === id) setSession({ api, me, permissions: result.data.permissions, expires })
    } catch (error) {
      void api.logout().catch(() => {})
      throw error
    }
  }

  function logout() {
    end('')
    const id = generation.current
    void session?.api.logout().catch(() => {
      if (id === generation.current) setNotice('Signed out here. Server logout could not be confirmed.')
    })
  }

  return <div className="sec-root @container mx-auto max-w-7xl">
    {session ? <Dashboard session={session} logout={logout}/> : <Login start={start} notice={notice}/>}
  </div>
}
