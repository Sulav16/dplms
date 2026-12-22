import { useEffect, useRef, useState } from 'react'
import type { Role } from '../types'
import { Bot, X, Send, Copy, Check, Loader2, ShieldCheck, Download, FileText, Printer } from 'lucide-react'


const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

interface Message {
  from: 'user' | 'ai'
  text: string
  sources?: string[]
  isError?: boolean
  canCopy?: boolean
}

interface Props {
  role: Role
}

const QUICK_PROMPTS = [
  'Overdue fees above 5,000?',
  '75% bhanda kam attendance kasko cha?',
  'Midterm exam average?',
]

const WEEKLY_BRIEF_PROMPT =
  'Give a concise Weekly Principal Brief for SULAV: total students, new enrollments, overdue fees count and total balance, overall attendance %, lowest 3 attendance students, and top/bottom 3 exam scores. Use clean numbered lines. Reply strictly in English.'

const MONTHLY_BRIEF_PROMPT =
  'Give a concise Monthly Institute Brief for SULAV: total students, new students this month, courses and enrollments, fee collection vs overdue balance, attendance rate, exam average by subject, and instructor class-log activity. Use clean numbered lines. Reply strictly in English.'


function downloadCsvFromText(text: string) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^\d+[.)]\s+/.test(l))
  if (lines.length === 0) return

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`
  const rows = [
    '#,Entry',
    ...lines.map((line, idx) => `${idx + 1},${escapeCsv(line.replace(/^\d+[.)]\s+/, ''))}`),
  ]
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `dplms-copilot-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

function hasListItems(text: string) {
  return /^\d+[.)]\s+/m.test(text)
}

function printBrief(text: string) {
  const win = window.open('', '_blank', 'width=800,height=900')
  if (!win) return
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>DPLMS Report - ${dateStr}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 40px; color: #1f2937; max-width: 720px; margin: 0 auto; }
    .header { border-bottom: 3px solid #0E6B47; padding-bottom: 12px; margin-bottom: 24px; }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #0E6B47; }
    h1 { margin: 4px 0 4px; font-size: 22px; color: #0f172a; }
    .date { font-size: 12px; color: #64748b; }
    pre { white-space: pre-wrap; font-family: inherit; font-size: 14px; line-height: 1.65; margin: 0; }
    @media print { body { padding: 20px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">DPLMS · Management Copilot Report</div>
    <h1>Institute Summary</h1>
    <div class="date">Generated on ${dateStr} · SULAV</div>
  </div>
  <pre>${escaped}</pre>
</body>
</html>`)
  win.document.close()
  win.focus()
  win.print()
}


export default function CopilotDrawer({ role }: Props) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([
    {
      from: 'ai',
      text: 'Ask about students, fees, attendance, exams, or class logs in English, Roman Nepali, or नेपाली.',
    },
  ])
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

    useEffect(() => {
    const onAskEvent = (e: Event) => {
      const prompt = (e as CustomEvent<string>).detail
      setOpen(true)
      if (prompt) {
        send(prompt)
      }
    }
    window.addEventListener('dplms:ask-copilot', onAskEvent)
    return () => window.removeEventListener('dplms:ask-copilot', onAskEvent)
  }, [role, loading])


   async function send(question: string) {
    const text = question.trim()
    if (!text || loading) return

    const history = messages
      .slice(1)
      .filter((m) => !m.isError && m.text.trim())
      .slice(-4)
      .map((m) => ({
        role: m.from === 'user' ? 'user' : 'assistant',
        content: m.text.slice(0, 450),
      }))

    setMessages((prev) => [...prev, { from: 'user', text }])
    setInput('')
    setLoading(true)

    let bubbleCreated = false
    let accumulated = ''

    const updateAiBubble = (content: string, sources?: string[]) => {
      if (!bubbleCreated) {
        bubbleCreated = true
        setLoading(false)
        setMessages((prev) => [
          ...prev,
          { from: 'ai', text: content, sources, canCopy: true },
        ])
      } else {
        setMessages((prev) => {
          const next = [...prev]
          const last = next.length - 1
          if (last >= 0 && next[last].from === 'ai') {
            next[last] = {
              ...next[last],
              text: content,
              sources: sources ?? next[last].sources,
            }
          }
          return next
        })
      }
    }

    try {
      const resp = await fetch(`${API_BASE}/api/v1/copilot/ask-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-institute-id': 'SULAV',
          'x-user-role': role,
        },
        body: JSON.stringify({ question: text, history }),
      })

      if (!resp.ok || !resp.body) {
        let msg = `Request failed (${resp.status})`
        try {
          const errJson = await resp.json()
          if (errJson?.error) msg = errJson.error
        } catch {
          // keep default message
        }
        throw new Error(msg)
      }

      const reader = resp.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let streamSources: string[] | undefined

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const events = buffer.split('\n\n')
        buffer = events.pop() || ''

        for (const ev of events) {
          const line = ev.trim()
          if (!line.startsWith('data:')) continue
          const payload = JSON.parse(line.slice(5).trim())

          if (payload.sources) {
            streamSources = payload.sources
          }
          if (payload.chunk) {
            accumulated += payload.chunk
            updateAiBubble(accumulated, streamSources)
          }
          if (payload.error) {
            if (!bubbleCreated) {
              setMessages((prev) => [
                ...prev,
                { from: 'ai', text: payload.error, isError: true },
              ])
            } else {
              accumulated = `${accumulated}\n\n(${payload.error})`
              updateAiBubble(accumulated, streamSources)
            }
          }
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong'
      setMessages((prev) => [...prev, { from: 'ai', text: message, isError: true }])
    } finally {
      setLoading(false)
    }
  }



  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    } catch {
      // Clipboard can be blocked by the browser; nothing else to do.
    }
  }

  return (
    <>
      {/* Floating trigger */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-brand px-4.5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand/25 transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-dark hover:shadow-xl cursor-pointer"
      >
        <Bot size={17} />
        <span>AI Copilot</span>
      </button>

      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[2px] transition-opacity"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Drawer */}
      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        aria-hidden={!open}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Bot size={19} />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Management Copilot</h2>
              <p className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <ShieldCheck size={12} className="text-brand" />
                Read-only · Live database
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close copilot"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/50 p-5">
          {messages.map((m, i) => (
            <div
              key={i}
              className={m.from === 'user' ? 'flex justify-end' : 'flex justify-start'}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${
                  m.from === 'user'
                    ? 'rounded-tr-sm bg-slate-900 text-white'
                    : m.isError
                      ? 'rounded-tl-sm border border-red-200 bg-red-50 text-red-700'
                      : 'rounded-tl-sm border border-slate-200 bg-white text-slate-800 shadow-xs'
                }`}
              >
                               <p className="whitespace-pre-wrap">{m.text}</p>
                             {m.canCopy && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                    <span className="max-w-[160px] truncate font-medium text-brand-dark">
                      {m.sources && m.sources.length > 0
                        ? `Sources: ${m.sources.join(', ')}`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {hasListItems(m.text) && (
                        <>
                          <button
                            type="button"
                            onClick={() => downloadCsvFromText(m.text)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark cursor-pointer"
                          >
                            <Download size={12} />
                            CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => printBrief(m.text)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark cursor-pointer"
                          >
                            <Printer size={12} />
                            PDF
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => copy(m.text, i)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedIndex === i ? (
                          <Check size={12} className="text-brand" />
                        ) : (
                          <Copy size={12} />
                        )}
                        {copiedIndex === i ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}


          {loading && (
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-xs">
              <Loader2 size={15} className="animate-spin text-brand" />
              Checking live records...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
               <div className="border-t border-slate-200 bg-white p-4">
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              onClick={() => send(WEEKLY_BRIEF_PROMPT)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand/30 bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-dark transition-colors hover:bg-brand hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <FileText size={13} />
              Weekly Brief
            </button>
            <button
              type="button"
              onClick={() => send(MONTHLY_BRIEF_PROMPT)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <FileText size={13} />
              Monthly Brief
            </button>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => send(prompt)}
                disabled={loading}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send(input)}
              disabled={loading}
              placeholder="Ask in English, Roman Nepali, or नेपाली"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[15px] text-slate-800 placeholder:text-slate-400 outline-none transition-all focus:border-brand focus:bg-white focus:ring-3 focus:ring-brand/15 disabled:bg-slate-100"
            />
            <button
              type="button"
              onClick={() => send(input)}
              disabled={loading || !input.trim()}
              aria-label="Send"
              className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-brand text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Send size={17} />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
