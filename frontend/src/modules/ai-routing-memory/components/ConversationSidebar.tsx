import { Loader2, MessageSquare, Plus, RefreshCw, Trash2 } from 'lucide-react'
import type { ConversationSummary } from '../types'

interface ConversationSidebarProps {
  conversations: ConversationSummary[]
  activeConversationId: number | null
  loading: boolean
  deletingId: number | null
  onNewChat: () => void
  onSelect: (conversationId: number) => void
  onDelete: (conversationId: number) => void
  onRefresh: () => void
}

function formatShortTimestamp(iso?: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  loading,
  deletingId,
  onNewChat,
  onSelect,
  onDelete,
  onRefresh,
}: ConversationSidebarProps) {
  return (
    <aside className="flex h-full min-h-[260px] flex-col rounded-xl border border-line bg-white lg:w-72 lg:shrink-0">
      <div className="flex items-center gap-2 border-b border-line p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:bg-brand-dark cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>
        <button
          type="button"
          onClick={onRefresh}
          title="Refresh conversations"
          className="rounded-lg border border-line p-2 text-gray-500 transition hover:bg-page hover:text-gray-800 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loading && conversations.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading threads...
          </div>
        ) : conversations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-page p-4 text-center text-xs text-gray-500">
            No saved conversations yet. Send a message and Turn 1 will create one automatically.
          </div>
        ) : (
          <ul className="space-y-1">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId
              const isDeleting = conv.id === deletingId
              const label = conv.title?.trim() || `Conversation #${conv.id}`
              const timeLabel = formatShortTimestamp(conv.updated_at ?? conv.created_at)

              return (
                <li
                  key={conv.id}
                  className={`group flex items-start gap-2 rounded-lg border px-2.5 py-2 transition ${
                    isActive
                      ? 'border-brand/30 bg-brand-soft text-brand-dark'
                      : 'border-transparent text-gray-700 hover:bg-page'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(conv.id)}
                    className="flex min-w-0 flex-1 items-start gap-2 text-left cursor-pointer"
                  >
                    <MessageSquare
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-brand' : 'text-gray-400'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{label}</span>
                      {timeLabel && (
                        <span className="block text-[11px] text-gray-400">{timeLabel}</span>
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => onDelete(conv.id)}
                    title="Delete conversation"
                    className="mt-0.5 rounded p-1 text-gray-400 opacity-70 transition hover:bg-red-50 hover:text-red-600 hover:opacity-100 disabled:opacity-40 cursor-pointer"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </aside>
  )
}