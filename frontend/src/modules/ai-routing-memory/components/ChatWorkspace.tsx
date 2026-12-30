import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  AlertCircle,
  Bot,
  Clock,
  Database,
  DollarSign,
  Layers,
  Loader2,
  Send,
  Sparkles,
  Square,
  User,
  Zap,
} from 'lucide-react'
import { MarkdownMessage } from './MarkdownMessage'
import type { ChatTelemetry, QuotaState, UiChatMessage } from '../types'

const SLIDING_WINDOW_SIZE = 8

const STARTER_PROMPTS = [
  'What is an API?',
  'Compare SQL and NoSQL databases in a short table.',
  'Give me 3 random MCQ quiz questions on DBMS.',
]

const TIER_BADGE_CLASSES: Record<string, string> = {
  simple: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  complex: 'bg-blue-50 text-blue-700 border-blue-200',
  hard: 'bg-purple-50 text-purple-700 border-purple-200',
}

function formatCost(cost?: number | null): string | null {
  if (cost === undefined || cost === null || Number.isNaN(cost)) return null
  if (cost === 0) return '$0.00'
  return cost < 0.001 ? `$${cost.toFixed(6)}` : `$${cost.toFixed(4)}`
}

interface ChatWorkspaceProps {
  activeConversationId: number | null
  activeTitle: string | null
  messages: UiChatMessage[]
  loadingHistory: boolean
  sending: boolean
  error: { status?: number; message: string } | null
  quota: QuotaState | null
  onDismissError: () => void
  onSend: (prompt: string, useCache: boolean) => Promise<boolean>
  onStop: () => void
}

export function ChatWorkspace({
  activeConversationId,
  activeTitle,
  messages,
  loadingHistory,
  sending,
  error,
  quota,
  onDismissError,
  onSend,
  onStop,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState('')
  const [useCache, setUseCache] = useState(true)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const lastMessageLength = messages[messages.length - 1]?.content.length ?? 0

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: sending ? 'auto' : 'smooth' })
  }, [messages.length, lastMessageLength, sending])

  const hasHistory = messages.length > 0
  const windowSplitIndex =
    messages.length > SLIDING_WINDOW_SIZE ? messages.length - SLIDING_WINDOW_SIZE : -1
  const quotaPct =
    quota && quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0

  async function submitPrompt(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setDraft('')
    const ok = await onSend(trimmed, useCache)
    if (!ok) {
      // Restore draft so the user does not lose their prompt on 400/429/502 errors.
      setDraft(trimmed)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void submitPrompt(draft)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void submitPrompt(draft)
    }
  }

  function renderTelemetryPills(msg: UiChatMessage) {
    const t: ChatTelemetry = msg.telemetry ?? {
      tier: msg.tier ?? undefined,
      model: msg.model ?? undefined,
      tokens_in: msg.tokens_in ?? undefined,
      tokens_out: msg.tokens_out ?? undefined,
      cost_usd: msg.cost_usd ?? undefined,
    }

    const tierKey = t.tier?.toLowerCase() ?? ''
    const tierClass = TIER_BADGE_CLASSES[tierKey] ?? 'bg-gray-50 text-gray-600 border-line'
    const costLabel = formatCost(t.cost_usd)

    const hasAny =
      msg.streaming ||
      t.tier ||
      t.model ||
      t.latency_ms !== undefined ||
      costLabel !== null ||
      t.cache_hit ||
      t.fallback_used ||
      t.truncated ||
      t.aborted

    if (!hasAny) return null

    return (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {msg.streaming && (
          <span className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2 py-0.5 font-medium text-brand">
            <Loader2 className="h-3 w-3 animate-spin" />
            Streaming
          </span>
        )}
        {t.tier && (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${tierClass}`}>
            <Layers className="h-3 w-3" />
            {t.tier}
          </span>
        )}
        {t.model && (
          <span className="inline-flex items-center rounded-full border border-line bg-page px-2 py-0.5 font-mono text-gray-600">
            {t.model}
          </span>
        )}
        {t.cache_hit && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
            <Database className="h-3 w-3" />
            Cached
          </span>
        )}
        {t.fallback_used && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
            <Zap className="h-3 w-3" />
            Fallback
          </span>
        )}
        {t.aborted && (
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
            Stopped
          </span>
        )}
        {t.truncated && (
          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-700">
            Truncated
          </span>
        )}
        {typeof t.latency_ms === 'number' && (
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-gray-500">
            <Clock className="h-3 w-3" />
            {t.latency_ms} ms
          </span>
        )}
        {costLabel !== null && (
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-gray-500">
            <DollarSign className="h-3 w-3" />
            {msg.streaming ? `~${costLabel}` : costLabel}
          </span>
        )}
        {(typeof t.tokens_in === 'number' || typeof t.tokens_out === 'number') && (
          <span className="rounded-full border border-line bg-white px-2 py-0.5 text-gray-500">
            {t.tokens_in ?? 0} in / {t.tokens_out ?? 0} out
          </span>
        )}
      </div>
    )
  }

  return (
    <section className="flex h-full min-h-[520px] min-w-0 flex-1 flex-col rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-gray-900">
            {activeConversationId
              ? activeTitle?.trim() || `Conversation #${activeConversationId}`
              : 'New conversation'}
          </h2>
          <p className="text-[11px] text-gray-500">
            {activeConversationId
              ? `Thread #${activeConversationId} · Active AI window: last ${SLIDING_WINDOW_SIZE} messages (4 turns)`
              : 'Turn 1 auto-creates a thread in Supabase'}
          </p>
        </div>

        {quota && (
          <div className="flex items-center gap-2.5 rounded-lg border border-line bg-page px-3 py-1.5">
            <div className="text-right">
              <div className="text-[11px] font-medium text-gray-700">
                Daily quota: {quota.used} / {quota.limit}
              </div>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-gray-200">
                <div
                  className={`h-full rounded-full transition-all ${
                    quotaPct >= 90 ? 'bg-red-500' : quotaPct >= 70 ? 'bg-amber-500' : 'bg-brand'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loadingHistory ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading full message history...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">
              Test AI routing, caching & memory
            </h3>
            <p className="mt-1 max-w-md text-xs text-gray-500">
              Repeat a standalone concept prompt to trigger a $0 cache hit, or ask follow-ups to verify sliding-window memory.
            </p>
            <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => void submitPrompt(sample)}
                  className="rounded-lg border border-line bg-page px-3 py-2 text-left text-xs text-gray-700 transition hover:border-brand/40 hover:bg-brand-soft/60 cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user'
              const showWindowMarker = idx === windowSplitIndex

              return (
                <div key={`${msg.id}-${idx}`}>
                  {showWindowMarker && (
                    <div className="my-4 flex items-center gap-2 text-[11px] text-amber-700">
                      <span className="h-px flex-1 bg-amber-200" />
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-medium">
                        Older turns stay saved · Below is the active {SLIDING_WINDOW_SIZE}-message AI window
                      </span>
                      <span className="h-px flex-1 bg-amber-200" />
                    </div>
                  )}

                  <div className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
                    {!isUser && (
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div className={`max-w-[85%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
                      <div
                        className={`rounded-xl px-3.5 py-2.5 ${
                          isUser
                            ? 'bg-brand text-sm leading-relaxed text-white whitespace-pre-wrap'
                            : 'border border-line bg-page text-gray-900'
                        }`}
                      >
                        {isUser ? (
                          msg.content
                        ) : msg.streaming && !msg.content ? (
                          <div className="flex items-center gap-2 text-xs text-gray-500">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                            Routing prompt...
                          </div>
                        ) : (
                          <MarkdownMessage content={msg.content} />
                        )}
                      </div>
                      {!isUser && renderTelemetryPills(msg)}
                    </div>

                    {isUser && (
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {error && (
        <div className="mx-4 mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <span className="font-semibold">
              {error.status === 400
                ? 'Budget / validation error (400): '
                : error.status === 429
                  ? 'Quota or rate limit reached (429): '
                  : error.status === 502
                    ? 'Provider fallback failed (502): '
                    : 'Request failed: '}
            </span>
            {error.message}
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="font-medium text-red-600 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="border-t border-line p-3">
        <div className="flex items-end gap-2 rounded-xl border border-line bg-page p-2 focus-within:border-brand focus-within:ring-1 focus-within:ring-brand/30">
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question or follow up on the current thread... (Enter to send, Shift+Enter for newline)"
            disabled={sending}
            className="max-h-36 flex-1 resize-none bg-transparent px-1.5 py-1 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none disabled:opacity-60"
          />
          {sending ? (
            <button
              type="button"
              onClick={onStop}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white transition hover:bg-red-700 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-medium text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-gray-500">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useCache}
              onChange={(e) => setUseCache(e.target.checked)}
              className="accent-brand"
            />
            Allow 24h response cache
          </label>
          <span>
            {hasHistory
              ? 'Follow-up turn detected — backend auto-bypasses cache'
              : 'Standalone Turn 1 queries under 300 chars can hit cache'}
          </span>
        </div>
      </form>
    </section>
  )
}