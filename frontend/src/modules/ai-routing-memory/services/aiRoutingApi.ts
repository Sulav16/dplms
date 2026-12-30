import type {
  AiIdentity,
  AiSettingsResponse,
  ChatRequestPayload,
  ChatResponse,
  ChatStreamEvent,
  ConversationMessage,
  ConversationSummary,
  RoutingLogItem,
} from '../types'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export class AiApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'AiApiError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function extractErrorMessage(body: unknown, status: number): string {
  if (isRecord(body)) {
    if (typeof body.error === 'string' && body.error.trim()) return body.error
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail
    if (typeof body.message === 'string' && body.message.trim()) return body.message
  }
  return `Request failed (${status})`
}

function unwrapPayload<T>(body: unknown): T {
  // Supports both DPLMS { data, error, meta } envelopes and raw FastAPI JSON responses.
  if (isRecord(body) && 'data' in body && ('error' in body || 'meta' in body)) {
    if (typeof body.error === 'string' && body.error.trim()) {
      throw new AiApiError(body.error, 400)
    }
    return body.data as T
  }
  return body as T
}

function extractList<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[]
  if (isRecord(payload)) {
    if (Array.isArray(payload[key])) return payload[key] as T[]
    if (Array.isArray(payload.items)) return payload.items as T[]
  }
  return []
}

async function aiRequest<T>(
  path: string,
  identity: AiIdentity,
  options: RequestInit = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-Institute-Id': identity.instituteId,
        'X-User-Id': identity.userId,
        'X-User-Role': identity.role,
        ...options.headers,
      },
    })
  } catch {
    throw new AiApiError(`Cannot reach the backend at ${API_URL}. Is FastAPI running?`, 0)
  }

  if (res.status === 204) {
    return undefined as T
  }

  const text = await res.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }

  if (!res.ok) {
    throw new AiApiError(extractErrorMessage(parsed, res.status), res.status)
  }

  return unwrapPayload<T>(parsed)
}

export function sendChatMessage(payload: ChatRequestPayload, identity: AiIdentity) {
  return aiRequest<ChatResponse>('/ai/chat', identity, {
    method: 'POST',
    body: JSON.stringify({
      prompt: payload.prompt,
      feature: payload.feature ?? 'ai_routing',
      use_cache: payload.use_cache ?? true,
      conversation_id: payload.conversation_id ?? null,
    }),
  })
}

export async function streamChatMessage(
  payload: ChatRequestPayload,
  identity: AiIdentity,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/ai/chat/stream`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'X-Institute-Id': identity.instituteId,
        'X-User-Id': identity.userId,
        'X-User-Role': identity.role,
      },
      body: JSON.stringify({
        prompt: payload.prompt,
        feature: payload.feature ?? 'ai_routing',
        use_cache: payload.use_cache ?? true,
        conversation_id: payload.conversation_id ?? null,
      }),
    })
  } catch (err) {
    if (
      signal?.aborted ||
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw err
    }
    throw new AiApiError(`Cannot reach the backend at ${API_URL}. Is FastAPI running?`, 0)
  }

  if (!res.ok) {
    const text = await res.text()
    let parsed: unknown = null
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
    }
    throw new AiApiError(extractErrorMessage(parsed, res.status), res.status)
  }

  if (!res.body) {
    throw new AiApiError('Streaming response body is unavailable.', 0)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const dispatchBlock = (block: string) => {
    const dataLines = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
    if (dataLines.length === 0) return

    const raw = dataLines.join('\n').trim()
    if (!raw) return

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return
    }
    if (isRecord(parsed) && typeof parsed.type === 'string') {
      onEvent(parsed as unknown as ChatStreamEvent)
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n')
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''

      for (const block of blocks) {
        dispatchBlock(block)
      }
    }

    buffer = (buffer + decoder.decode()).replace(/\r\n/g, '\n')
    if (buffer.trim()) {
      dispatchBlock(buffer)
    }
  } finally {
    reader.releaseLock()
  }
}

export async function listConversations(identity: AiIdentity, limit = 50) {
  const payload = await aiRequest<unknown>(`/ai/conversations?limit=${limit}`, identity)
  return extractList<ConversationSummary>(payload, 'conversations')
}

export async function getConversationMessages(
  conversationId: number,
  identity: AiIdentity,
  limit = 100,
) {
  const payload = await aiRequest<unknown>(
    `/ai/conversations/${conversationId}/messages?limit=${limit}`,
    identity,
  )
  return extractList<ConversationMessage>(payload, 'messages')
}

export function deleteConversation(conversationId: number, identity: AiIdentity) {
  return aiRequest<void>(`/ai/conversations/${conversationId}`, identity, {
    method: 'DELETE',
  })
}

export async function fetchRoutingLogs(identity: AiIdentity, limit = 50) {
  const payload = await aiRequest<unknown>(`/ai/logs?limit=${limit}`, identity)
  return extractList<RoutingLogItem>(payload, 'logs')
}

export function fetchAiSettings(identity: AiIdentity) {
  return aiRequest<AiSettingsResponse>('/ai/settings', identity)
}