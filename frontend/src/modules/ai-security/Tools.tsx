import { useEffect, useRef, useState } from 'react'
import { Clock3, Download, FileLock2, KeyRound, ScanText, ShieldAlert, FileSearch } from 'lucide-react'
import type { Api, Inspection } from './api'
import { message } from './api'

type Access = { token: string; deadline: number; duration: number }

export function FilePanel({ api, onDownload }: { api: Api; onDownload: () => void }) {
  const [id, setId] = useState('')
  const [grant, setGrant] = useState<Access | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!grant) return
    function tick() {
      const remaining = Math.max(0, Math.ceil(((grant?.deadline ?? 0) - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) {
        setGrant(null)
        setError('Access expired. Request a new grant.')
      }
    }
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [grant])

  async function access() {
    setError('')
    setBusy(true)
    try {
      if (!grant) {
        const started = Date.now()
        const { data } = await api.access(id.trim())
        const deadline = started + data.expires_in * 1000
        if (deadline <= Date.now()) throw new Error('Access expired. Request a new grant.')
        setSeconds(Math.ceil((deadline - Date.now()) / 1000))
        setGrant({ token: data.access_token, deadline, duration: data.expires_in })
      } else {
        if (Date.now() >= grant.deadline) throw new Error('Access expired. Request a new grant.')
        const file = await api.download(id.trim(), grant.token)
        if (!mounted.current) return
        const url = URL.createObjectURL(file)
        const link = document.createElement('a')
        link.href = url
        link.download = id.trim()
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        onDownload()
      }
    } catch (err) {
      setGrant(null)
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return <form className="sec-card flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void access() }}>
    <div><h2><FileLock2/> Protected files</h2>
      <p className="sec-description">Request temporary access to a private file you own.</p></div>
    <label>File ID
      <input required disabled={busy} value={id} placeholder="Enter file UUID" spellCheck={false}
        pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
        title="Enter a UUID with 8-4-4-4-12 hexadecimal digits"
        onChange={e => { setId(e.target.value); setGrant(null); setError('') }}/>
    </label>
    <div className="rounded-lg bg-page p-3 text-sm text-gray-600">
      <div className="flex items-center gap-2"><Clock3 size={16}/>
        {grant ? <><span>Access expires in</span><strong role="timer" className="ml-auto font-mono text-brand">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</strong></> : 'No active file grant'}
      </div>
      {grant && <progress aria-label="Time remaining" max={grant.duration} value={seconds} className="mt-3 block h-1.5 w-full accent-brand"/>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="mt-auto flex flex-wrap gap-2">
      <button className="sec-btn" disabled={busy || !id.trim()}>
        {grant ? <Download size={16}/> : <KeyRound size={16}/>}
        {busy ? 'Please wait…' : grant ? 'Download file' : 'Request access'}
      </button>
      {grant && <button type="button" className="sec-btn sec-secondary" disabled={busy} onClick={() => setGrant(null)}>Clear grant</button>}
    </div>
  </form>
}

export function DocumentPanel({ api, onInspect }: { api: Api; onInspect: (flagged: boolean) => void }) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<Inspection | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function edit(value: string) {
    setText(value)
    setResult(null)
    setError('')
  }
  async function inspect() {
    setBusy(true)
    setResult(null)
    setError('')
    try {
      if (new Blob([JSON.stringify({ text })]).size > 256 * 1024) throw new Error('Request exceeds 256 KiB. Use a shorter excerpt.')
      const { data } = await api.inspect(text)
      setResult(data)
      onInspect(data.suspicious)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return <form className="sec-card flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void inspect() }}>
    <div><h2><ScanText/> Document inspection</h2>
      <p className="sec-description">Check extracted text for suspicious instructions.</p></div>
    <label>Document text
      <textarea rows={4} value={text} disabled={busy} onChange={e => edit(e.target.value)}
        spellCheck={false} placeholder="Paste text to inspect…" required/>
    </label>
    {error && <p role="alert">{error}</p>}
    {result && <div role="status" className={'rounded-lg p-3 text-sm ' + (result.suspicious ? 'bg-amber-50 text-amber-900' : 'bg-page text-gray-700')}>
      <strong className="flex items-center gap-2">{result.suspicious && <ShieldAlert size={17}/>}
        {result.suspicious ? 'Suspicious content detected' : 'No indicators detected'}</strong>
      {result.flags.map(flag => <p className="mt-1 capitalize" key={flag}>{flag.replaceAll('_', ' ')}</p>)}
      <p className="mt-2 text-xs">Treat this text as untrusted even when no flags appear.</p>
    </div>}
    <div className="mt-auto flex flex-wrap gap-2">
      <button className="sec-btn" disabled={busy || !text.trim()}><FileSearch size={16}/>{busy ? 'Inspecting…' : 'Inspect text'}</button>
      {text && <button type="button" className="sec-btn sec-secondary" disabled={busy} onClick={() => edit('')}>Clear</button>}
    </div>
  </form>
}
