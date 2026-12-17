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
  sendChatMessage,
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
    historySeqRef.current += 1
    setActiveConversationId(null)
    setMessages([])
    setChatError(null)
  }

  async function handleSelectConversation(conversationId: number) {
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

  async function handleSendPrompt(prompt: string, useCache: boolean): Promise<boolean> {
    const tempUserId = -Date.now()
    const optimisticUser: UiChatMessage = {
      id: tempUserId,
      role: 'user',
      content: prompt,
      created_at: new Date().toISOString(),
    }

    setChatError(null)
    setSending(true)
    setMessages((prev) => [...prev, optimisticUser])

    try {
      const response = await sendChatMessage(
        {
          prompt,
          feature: 'ai_routing',
          use_cache: useCache,
          conversation_id: activeConversationId,
        },
        identity,
      )

      const assistantMessage: UiChatMessage = {
        id: -(Date.now() + 1),
        conversation_id: response.conversation_id ?? activeConversationId ?? undefined,
        role: 'assistant',
        content: response.reply,
        tier: response.tier,
        model: response.model,
        tokens_in: response.tokens_in,
        tokens_out: response.tokens_out,
        cost_usd: response.cost_usd,
        created_at: new Date().toISOString(),
        telemetry: {
          tier: response.tier,
          provider: response.provider,
          model: response.model,
          reason: response.reason,
          cache_hit: response.cache_hit,
          fallback_used: response.fallback_used,
          truncated: response.truncated,
          latency_ms: response.latency_ms,
          cost_usd: response.cost_usd,
          tokens_in: response.tokens_in,
          tokens_out: response.tokens_out,
          status: response.status,
        },
      }

      setMessages((prev) => [...prev, assistantMessage])

      if (typeof response.quota_used === 'number' && typeof response.quota_limit === 'number') {
        setQuota({ used: response.quota_used, limit: response.quota_limit })
        setSettings((prev) =>
          prev
            ? { ...prev, quota_used_today: response.quota_used, daily_limit: response.quota_limit }
            : prev,
        )
      }

      // Capture the auto-created thread ID without refetching history, preserving live telemetry badges.
      if (activeConversationId === null && typeof response.conversation_id === 'number') {
        const newId = response.conversation_id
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

      void loadConversations()
      return true
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId))
      setChatError({
        status: err instanceof AiApiError ? err.status : undefined,
        message: err instanceof Error ? err.message : 'Failed to send prompt',
      })
      return false
    } finally {
      setSending(false)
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