import { useState } from 'react'
import { Bot, X, Send } from 'lucide-react'

interface Message {
  from: 'user' | 'ai'
  text: string
}

// Mock reply: replace with the real Management Copilot API later.
function mockReply(question: string): string {
  return `Mock reply: I received "${question}". The real Management Copilot will answer this from your institute data.`
}

export default function CopilotDrawer() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([
    { from: 'ai', text: 'Ask me about fees, attendance, enrollment or exam results in English, Nepali or Roman Nepali.' },
  ])

  function send() {
    const text = input.trim()
    if (!text) return
    setMessages((prev) => [...prev, { from: 'user', text }, { from: 'ai', text: mockReply(text) }])
    setInput('')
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
            <div
              key={i}
              className={`max-w-[85%] rounded-xl px-4 py-2 text-sm ${
                m.from === 'user' ? 'ml-auto bg-brand text-white' : 'border border-line bg-page'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>

        <div className="flex gap-2 border-t border-line p-4">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
            placeholder="Ask in English, Nepali or Roman Nepali"
            className="flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
          <button onClick={send} aria-label="Send" className="rounded-lg bg-brand px-3 text-white hover:bg-brand-dark">
            <Send size={16} />
          </button>
        </div>
      </aside>
    </>
  )
}
