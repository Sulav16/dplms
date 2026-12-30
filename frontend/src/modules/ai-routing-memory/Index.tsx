import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, MessageSquareText } from 'lucide-react'
import { DEFAULT_INSTITUTE_ID } from '../../services/api'
import type { Role } from '../../types'
import { ChatWorkspace } from './components/ChatWorkspace'
import { ConversationSidebar } from './components/ConversationSidebar'
import { RoutingLogsPanel } from './components/RoutingLogsPanel'
import {
  AiApiError,
  deleteConversation,
  fetchAiSettings,
  fetchRoutingLogs,
  getConversationMessages,
  listConversations,
  streamChatMessage,
} from './services/aiRoutingApi'
import type {
  AiIdentity,
  AiSettingsResponse,
  ConversationSummary,
  QuotaState,
  RoutingLogItem,
  UiChatMessage,
} from './types'

interface AiRoutingMemoryProps {
  role?: Role
  instituteId?: string
  userId?: string
}

type ActiveTab = 'chat' | 'logs'

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  )
}

export default function AiRoutingMemory({
  role = 'admin',
  instituteId = DEFAULT_INSTITUTE_ID,
  userId = 'demo-user',
}: AiRoutingMemoryProps = {}) {
  const [identity, setIdentity] = useState<AiIdentity>({ instituteId, userId, role })
  const [showTenantBar, setShowTenantBar] = useState(false)
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat')

  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [loadingConversations, setLoadingConversations] = useState(true)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const [activeConversationId, setActiveConversationId] = useState<number | null>(null)
  const [messages, setMessages] = useState<UiChatMessage[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState<{ status?: number; message: string } | null>(null)

  const [quota, setQuota] = useState<QuotaState | null>(null)
  const [settings, setSettings] = useState<AiSettingsResponse | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  const [logs, setLogs] = useState<RoutingLogItem[]>([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [logsError, setLogsError] = useState<string | null>(null)

  const historySeqRef = useRef(0)
  const logsSeqRef = useRef(0)
  const streamSeqRef = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)

  const cancelActiveStream = useCallback(() => {
    streamSeqRef.current += 1
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setSending(false)
  }, [])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  const loadConversations = useCallback(async () => {
    setLoadingConversations(true)
    try {
      const items = await listConversations(identity)
      setConversations(items)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load conversations'
      const status = err instanceof AiApiError ? err.status : undefined
      setChatError({ status, message: msg })
    } finally {
      setLoadingConversations(false)
    }
  }, [identity])

  const loadSettings = useCallback(
    async (targetIdentity: AiIdentity = identity) => {
      setSettingsError(null)
      try {
        const data = await fetchAiSettings(targetIdentity)
        setSettings(data)
        if (typeof data?.quota_used_today === 'number' && typeof data?.daily_limit === 'number') {
          setQuota({ used: data.quota_used_today, limit: data.daily_limit })
        }
      } catch (err) {
        // Non-admin roles commonly receive 403 on GET /ai/settings.
        setSettings(null)
        setSettingsError(err instanceof Error ? err.message : 'Unable to load settings')
      }
    },
    [identity],
  )

  const loadLogs = useCallback(
    async (targetIdentity: AiIdentity = identity) => {
      const seq = ++logsSeqRef.current
      setLoadingLogs(true)
      setLogsError(null)
      try {
        const items = await fetchRoutingLogs(targetIdentity)
        if (seq === logsSeqRef.current) {
          setLogs(items)
        }
      } catch (err) {
        if (seq === logsSeqRef.current) {
          setLogsError(err instanceof Error ? err.message : 'Failed to load routing logs')
        }
      } finally {
        if (seq === logsSeqRef.current) {
          setLoadingLogs(false)
        }
      }
    },
    [identity],
  )

  useEffect(() => {
    let cancelled = false

    listConversations(identity)
      .then((items) => {
        if (!cancelled) setConversations(items)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to load conversations'
          const status = err instanceof AiApiError ? err.status : undefined
          setChatError({ status, message: msg })
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConversations(false)
      })

    fetchAiSettings(identity)
      .then((data) => {
        if (!cancelled) {
          setSettings(data)
          if (typeof data?.quota_used_today === 'number' && typeof data?.daily_limit === 'number') {
            setQuota({ used: data.quota_used_today, limit: data.daily_limit })
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSettings(null)
          setSettingsError(err instanceof Error ? err.message : 'Unable to load settings')
        }
      })

    return () => {
      cancelled = true
    }
  }, [identity])

  function handleIdentityChange(patch: Partial<AiIdentity>) {
    cancelActiveStream()
    const next: AiIdentity = { ...identity, ...patch }
    historySeqRef.current += 1
    logsSeqRef.current += 1

    setIdentity(next)
    setConversations([])
    setLoadingConversations(true)
    setActiveConversationId(null)
    setMessages([])
    setChatError(null)
    setQuota(null)
    setSettings(null)
    setSettingsError(null)
    setLogs([])
    setLogsError(null)

    if (activeTab === 'logs') {
      void loadLogs(next)
    }
  }

  function handleTabChange(nextTab: ActiveTab) {
    setActiveTab(nextTab)
    if (nextTab === 'logs') {
      void loadLogs()
      void loadSettings()
    }
  }

  function handleNewChat() {
    cancelActiveStream()
    historySeqRef.current += 1
    setActiveConversationId(null)
    setMessages([])
    setChatError(null)
  }

  async function handleSelectConversation(conversationId: number) {
    cancelActiveStream()
    const seq = ++historySeqRef.current
    setActiveConversationId(conversationId)
    setChatError(null)
    setLoadingHistory(true)
    try {
      const history = await getConversationMessages(conversationId, identity)
      if (seq === historySeqRef.current) {
        setMessages(history)
      }
    } catch (err) {
      if (seq === historySeqRef.current) {
        setMessages([])
        setChatError({
          status: err instanceof AiApiError ? err.status : undefined,
          message: err instanceof Error ? err.message : 'Failed to load conversation history',
        })
      }
    } finally {
      if (seq === historySeqRef.current) {
        setLoadingHistory(false)
      }
    }
  }

  async function handleDeleteConversation(conversationId: number) {
    const confirmed = window.confirm('Delete this conversation and all its saved messages?')
    if (!confirmed) return

    setDeletingId(conversationId)
    setChatError(null)
    try {
      await deleteConversation(conversationId, identity)
      setConversations((prev) => prev.filter((c) => c.id !== conversationId))
      if (activeConversationId === conversationId) {
        handleNewChat()
      }
    } catch (err) {
      setChatError({
        status: err instanceof AiApiError ? err.status : undefined,
        message: err instanceof Error ? err.message : 'Failed to delete conversation',
      })
    } finally {
      setDeletingId(null)
    }
  }

  function handleStopStream() {
    abortControllerRef.current?.abort()
  }

  async function handleSendPrompt(prompt: string, useCache: boolean): Promise<boolean> {
    const seq = ++streamSeqRef.current
    const controller = new AbortController()
    abortControllerRef.current = controller

    const now = Date.now()
    const tempUserId = -now
    const tempAssistantId = -(now + 1)
    const timestamp = new Date().toISOString()

    const optimisticUser: UiChatMessage = {
      id: tempUserId,
      role: 'user',
      content: prompt,
      created_at: timestamp,
    }
    const streamingAssistant: UiChatMessage = {
      id: tempAssistantId,
      conversation_id: activeConversationId ?? undefined,
      role: 'assistant',
      content: '',
      created_at: timestamp,
      streaming: true,
    }

    setChatError(null)
    setSending(true)
    setMessages((prev) => [...prev, optimisticUser, streamingAssistant])

    let accumulatedText = ''
    let receivedDone = false
    let receivedStreamError = false
    let capturedConvId = activeConversationId

    const captureConversation = (newId: number) => {
      if (capturedConvId !== null) return
      capturedConvId = newId
      setActiveConversationId(newId)
      setConversations((prev) => {
        if (prev.some((c) => c.id === newId)) return prev
        const previewTitle = prompt.length > 52 ? `${prompt.slice(0, 52)}...` : prompt
        return [
          {
            id: newId,
            title: previewTitle,
            feature: 'ai_routing',
            updated_at: new Date().toISOString(),
          },
          ...prev,
        ]
      })
    }

    try {
      await streamChatMessage(
        {
          prompt,
          feature: 'ai_routing',
          use_cache: useCache,
          conversation_id: activeConversationId,
        },
        identity,
        (event) => {
          if (seq !== streamSeqRef.current) return

          if (event.type === 'delta') {
            accumulatedText += event.delta

            if (typeof event.conversation_id === 'number') {
              captureConversation(event.conversation_id)
            }

            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      conversation_id: event.conversation_id ?? m.conversation_id,
                      content: accumulatedText,
                      tier: event.tier ?? m.tier,
                      model: event.model ?? m.model,
                      tokens_in: event.tokens_in ?? m.tokens_in,
                      tokens_out: event.tokens_out ?? m.tokens_out,
                      cost_usd: event.cost_usd ?? m.cost_usd,
                      streaming: true,
                      telemetry: {
                        ...m.telemetry,
                        tier: event.tier ?? m.telemetry?.tier,
                        provider: event.provider ?? m.telemetry?.provider,
                        model: event.model ?? m.telemetry?.model,
                        tokens_in: event.tokens_in ?? m.telemetry?.tokens_in,
                        tokens_out: event.tokens_out ?? m.telemetry?.tokens_out,
                        cost_usd: event.cost_usd ?? m.telemetry?.cost_usd,
                      },
                    }
                  : m,
              ),
            )

            if (typeof event.quota_used === 'number' && typeof event.quota_limit === 'number') {
              setQuota({ used: event.quota_used, limit: event.quota_limit })
            }
            return
          }

          if (event.type === 'done') {
            receivedDone = true
            accumulatedText = event.reply

            if (typeof event.conversation_id === 'number') {
              captureConversation(event.conversation_id)
            }

            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      conversation_id: event.conversation_id ?? m.conversation_id,
                      content: event.reply,
                      tier: event.tier,
                      model: event.model,
                      tokens_in: event.tokens_in,
                      tokens_out: event.tokens_out,
                      cost_usd: event.cost_usd,
                      streaming: false,
                      telemetry: {
                        tier: event.tier,
                        provider: event.provider,
                        model: event.model,
                        reason: event.reason,
                        cache_hit: event.cache_hit,
                        fallback_used: event.fallback_used,
                        truncated: event.truncated,
                        aborted: event.aborted,
                        latency_ms: event.latency_ms,
                        cost_usd: event.cost_usd,
                        tokens_in: event.tokens_in,
                        tokens_out: event.tokens_out,
                        status: event.status,
                      },
                    }
                  : m,
              ),
            )

            if (typeof event.quota_used === 'number' && typeof event.quota_limit === 'number') {
              setQuota({ used: event.quota_used, limit: event.quota_limit })
              setSettings((prev) =>
                prev
                  ? { ...prev, quota_used_today: event.quota_used, daily_limit: event.quota_limit }
                  : prev,
              )
            }
            return
          }

          if (event.type === 'error') {
            receivedStreamError = true
            setChatError({ message: event.detail })
            if (accumulatedText.trim()) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? {
                        ...m,
                        content: `${accumulatedText.trim()}\n\n*(Response interrupted)*`,
                        streaming: false,
                      }
                    : m,
                ),
              )
            } else {
              setMessages((prev) =>
                prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId),
              )
            }
          }
        },
        controller.signal,
      )

      if (seq !== streamSeqRef.current) return true
      if (receivedStreamError && !accumulatedText.trim()) return false

      if (receivedDone) {
        void loadConversations()
      }
      return true
    } catch (err) {
      if (seq !== streamSeqRef.current) return true

      if (controller.signal.aborted || isAbortError(err)) {
        const stoppedContent = accumulatedText.trim()
          ? `${accumulatedText.trim()}\n\n*(Stopped by user)*`
          : '*(Stopped by user)*'

        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId
              ? {
                  ...m,
                  content: stoppedContent,
                  streaming: false,
                  telemetry: {
                    ...m.telemetry,
                    aborted: true,
                    status: 'aborted',
                  },
                }
              : m,
          ),
        )

        // Wait briefly so FastAPI's finally block finishes committing the aborted row to Supabase.
        window.setTimeout(() => {
          if (seq === streamSeqRef.current) {
            void loadConversations()
            void loadSettings()
          }
        }, 350)

        return true
      }

      if (!accumulatedText.trim()) {
        setMessages((prev) =>
          prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId),
        )
        setChatError({
          status: err instanceof AiApiError ? err.status : undefined,
          message: err instanceof Error ? err.message : 'Failed to send prompt',
        })
        return false
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === tempAssistantId ? { ...m, streaming: false } : m)),
      )
      setChatError({
        status: err instanceof AiApiError ? err.status : undefined,
        message: err instanceof Error ? err.message : 'Stream interrupted',
      })
      return true
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
      }
      if (seq === streamSeqRef.current) {
        setSending(false)
      }
    }
  }

  const activeTitle =
    conversations.find((c) => c.id === activeConversationId)?.title ?? null

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-5 py-3.5">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">AI Routing, Caching & Memory</h1>
          <p className="text-xs text-gray-500">
            Multi-provider router (Groq / Gemini) · 24h tenant cache · 8-message sliding window
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTenantBar((v) => !v)}
            className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-[11px] font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            {identity.instituteId} · {identity.userId} · {identity.role}
          </button>

          <div className="flex rounded-lg border border-line bg-page p-0.5">
            <button
              type="button"
              onClick={() => handleTabChange('chat')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-white text-brand shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Chat & Memory
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('logs')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'logs'
                  ? 'bg-white text-brand shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Routing Logs
            </button>
          </div>
        </div>
      </header>

      {showTenantBar && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-white px-4 py-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600">X-Institute-Id</span>
            <input
              type="text"
              value={identity.instituteId}
              onChange={(e) => handleIdentityChange({ instituteId: e.target.value })}
              className="w-32 rounded-lg border border-line bg-page px-2.5 py-1.5 text-gray-900 focus:border-brand focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600">X-User-Id</span>
            <input
              type="text"
              value={identity.userId}
              onChange={(e) => handleIdentityChange({ userId: e.target.value })}
              className="w-36 rounded-lg border border-line bg-page px-2.5 py-1.5 text-gray-900 focus:border-brand focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600">X-User-Role</span>
            <select
              value={identity.role}
              onChange={(e) => handleIdentityChange({ role: e.target.value as Role })}
              className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-gray-900 focus:border-brand focus:outline-none"
            >
              <option value="admin">admin</option>
              <option value="teacher">teacher</option>
              <option value="student">student</option>
            </select>
          </label>
          <span className="pb-1.5 text-[11px] text-gray-500">
            Change values to verify cross-tenant/user isolation live.
          </span>
        </div>
      )}

      {activeTab === 'chat' ? (
        <div className="flex flex-col gap-4 lg:h-[calc(100vh-210px)] lg:flex-row">
          <ConversationSidebar
            conversations={conversations}
            activeConversationId={activeConversationId}
            loading={loadingConversations}
            deletingId={deletingId}
            onNewChat={handleNewChat}
            onSelect={(id) => void handleSelectConversation(id)}
            onDelete={(id) => void handleDeleteConversation(id)}
            onRefresh={() => void loadConversations()}
          />
          <ChatWorkspace
            activeConversationId={activeConversationId}
            activeTitle={activeTitle}
            messages={messages}
            loadingHistory={loadingHistory}
            sending={sending}
            error={chatError}
            quota={quota}
            onDismissError={() => setChatError(null)}
            onSend={handleSendPrompt}
            onStop={handleStopStream}
          />
        </div>
      ) : (
        <RoutingLogsPanel
          logs={logs}
          loadingLogs={loadingLogs}
          logsError={logsError}
          settings={settings}
          settingsError={settingsError}
          onRefresh={() => {
            void loadLogs()
            void loadSettings()
          }}
        />
      )}
    </div>
  )
}