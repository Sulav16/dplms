import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, History, RefreshCw } from 'lucide-react'
import type { Api, AuditRow } from './api'
import { message } from './api'

const label = (value: string) => value.replaceAll('_', ' ')

export default function AuditLog({ api, institute }: { api: Api; institute: string }) {
  const [history, setHistory] = useState([''])
  const [rows, setRows] = useState<AuditRow[]>([])
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)

  function navigate(cursors: string[]) {
    setBusy(true)
    setError('')
    setHistory(cursors)
  }

  useEffect(() => {
    let active = true
    api.events(history[history.length - 1]).then(({ data, meta }) => {
      if (!active) return
      if (meta.institute_id !== institute || data.some(row => row.institute_id !== institute)) {
        throw new Error('Institute changed. Sign in again.')
      }
      setRows(data)
      setNext(meta.next_cursor ?? '')
    }).catch(err => {
      if (active) {
        setRows([])
        setNext('')
        setError(message(err))
      }
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [api, history, institute])

  return <section className="sec-card" aria-busy={busy}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2><History/> Security audit log</h2>
        <p className="sec-description">Administrator view · {institute} · Local time</p></div>
      <button className="sec-btn sec-secondary" disabled={busy} onClick={() => navigate([''])}>
        <RefreshCw size={15} className={busy ? 'animate-spin' : ''}/> Refresh
      </button>
    </div>
    <div className="mt-4 overflow-x-auto">
      {busy ? <p className="py-8 text-center text-sm text-gray-500" role="status">Loading events…</p> :
        error ? <p role="alert">{error}</p> :
        !rows.length ? <p className="py-8 text-center text-sm text-gray-500">No events to display.</p> :
        <table className="w-full text-left text-sm">
          <thead className="bg-page text-xs text-gray-600">
            <tr>{['Time', 'Event', 'Action', 'User ID', 'Status', 'Reason', 'Request ID'].map(title => <th key={title}>{title}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(row => <tr key={row.id} className="hover:bg-page">
              <td className="whitespace-nowrap text-xs text-gray-600"><time dateTime={row.timestamp}>{new Date(row.timestamp).toLocaleString()}</time></td>
              <td className="capitalize">{label(row.event_type)}</td>
              <td>{label(row.action)}</td>
              <td className="font-mono text-xs" title={row.user_id ?? undefined}>{row.user_id ? row.user_id.slice(0,8) + '…' : 'Unavailable'}</td>
              <td><span className={'rounded-full px-2 py-1 text-xs font-medium capitalize ' +
                (row.status === 'success' ? 'bg-brand-soft text-brand' : row.status === 'flagged' ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-700')}>
                {row.status}</span></td>
              <td className="text-gray-600">{label(row.reason)}</td>
              <td className="font-mono text-xs" title={row.request_id}>{row.request_id.slice(0,8)}…</td>
            </tr>)}
          </tbody>
        </table>}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm text-gray-600">
      <span>Page {history.length}</span>
      <div className="flex gap-2">
        <button className="sec-btn sec-secondary" disabled={busy || history.length === 1} onClick={() => navigate(history.slice(0,-1))}><ChevronLeft size={15}/> Newer</button>
        <button className="sec-btn sec-secondary" disabled={busy || !next} onClick={() => navigate([...history,next])}>Older <ChevronRight size={15}/></button>
      </div>
    </div>
  </section>
}
