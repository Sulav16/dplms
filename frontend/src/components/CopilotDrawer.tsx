import { useEffect, useRef, useState } from 'react'
import { Bot, X, Send, Copy, Check, Loader2 } from 'lucide-react'
import { askCopilot } from '../services/api'
import type { Role } from '../types'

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
  'How many courses & students?',
  'Recent class logs?',
  'Aaja ko enrollment kati cha?',
]

export default function CopilotDrawer({ role }: Props) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([
    { from: 'ai', text: 'Ask me about students, instructors, courses, enrollment or class logs in English, Nepali or Roman Nepali.' },
  ])
  const bottomRef = useRef<HTMLDivElement>(null)

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  async function send(question: string) {
    const text = question.trim()
    if (!text || loading) return
    setMessages((prev) => [...prev, { from: 'user', text }])
    setInput('')
    setLoading(true)
    try {
      const result = await askCopilot(text, role)
      setMessages((prev) => [
        ...prev,
        { from: 'ai', text: result.answer, sources: result.sources_used, canCopy: true },
      ])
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
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-30 flex items-center gap-2 rounded-full bg-gray-900 px-5 py-3 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
      >
        <Bot size={18} />
        AI Copilot
      </button>

      {open && <div className="fixed inset-0 z-40 bg-black/20" onClick={() => setOpen(false)} />}

      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-line bg-white transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-semibold">AI Copilot</h2>
          <button onClick={() => setOpen(false)} aria-label="Close copilot" className="rounded-lg p-1 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {messages.map((m, i) => (
            <div key={i} className={m.from === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={`max-w-[85%] rounded-xl px-4 py-2 text-sm ${
                  m.from === 'user'
                    ? 'bg-brand text-white'
                    : m.isError
                      ? 'border border-red-200 bg-red-50 text-red-700'
                      : 'border border-line bg-page'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.canCopy && (
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-gray-500">
                    <span>{m.sources && m.sources.length > 0 ? `Sources: ${m.sources.join(', ')}` : ''}</span>
                    <button
                      onClick={() => copy(m.text, i)}
                      className="flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-gray-600 hover:bg-gray-50"
                    >
                      {copiedIndex === i ? <Check size={12} /> : <Copy size={12} />}
                      {copiedIndex === i ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <Loader2 size={16} className="animate-spin" />
              Thinking...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-line p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => send(prompt)}
                disabled={loading}
                className="rounded-full border border-line bg-white px-3 py-1 text-xs text-gray-600 hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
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
              placeholder="Ask in English, Nepali or Roman Nepali"
              className="flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:bg-gray-50"
            />
            <button
              onClick={() => send(input)}
              disabled={loading || !input.trim()}
              aria-label="Send"
              className="rounded-lg bg-brand px-3 text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
