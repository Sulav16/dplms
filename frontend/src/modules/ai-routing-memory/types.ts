import type { Role } from '../../types'

export interface AiIdentity {
  instituteId: string
  userId: string
  role: Role
}

export interface ChatTelemetry {
  tier?: string
  provider?: string
  model?: string
  reason?: string
  cache_hit?: boolean
  fallback_used?: boolean
  truncated?: boolean
  aborted?: boolean
  latency_ms?: number
  cost_usd?: number
  tokens_in?: number
  tokens_out?: number
  status?: string
}

export interface ChatRequestPayload {
  prompt: string
  feature?: string
  use_cache?: boolean
  conversation_id?: number | null
}

export interface ChatResponse extends ChatTelemetry {
  reply: string
  conversation_id?: number | null
  institute_id?: string
  user_id?: string
  role?: string
  mode?: string
  quota_used?: number
  quota_limit?: number
}

export interface ConversationSummary {
  id: number
  institute_id?: string
  user_id?: string
  title: string | null
  feature?: string | null
  created_at?: string
  updated_at?: string
}

export interface ConversationMessage {
  id: number
  conversation_id?: number
  role: 'user' | 'assistant' | string
  content: string
  tier?: string | null
  model?: string | null
  tokens_in?: number | null
  tokens_out?: number | null
  cost_usd?: number | null
  created_at?: string
}

export interface UiChatMessage extends ConversationMessage {
  telemetry?: ChatTelemetry
  streaming?: boolean
}

export interface RoutingLogItem {
  id?: number | string
  institute_id?: string
  user_id?: string
  feature?: string
  prompt_hash?: string
  tier?: string | null
  provider?: string
  model?: string | null
  reason?: string | null
  cache_hit?: boolean
  fallback_used?: boolean
  truncated?: boolean
  status?: string
  tokens_in?: number | null
  tokens_out?: number | null
  cost_usd?: number | null
  latency_ms?: number | null
  created_at?: string
}

export interface AiSettingsResponse {
  institute_id?: string
  user_id?: string
  mode?: string
  daily_limit?: number
  quota_used_today?: number
}

export interface QuotaState {
  used: number
  limit: number
}

export interface ChatStreamDeltaEvent {
  type: 'delta'
  delta: string
  conversation_id?: number
  tier?: string
  provider?: string
  model?: string
  tokens_in?: number
  tokens_out?: number
  cost_usd?: number
  quota_used?: number
  quota_limit?: number
}

export interface ChatStreamDoneEvent extends ChatResponse {
  type: 'done'
  aborted?: boolean
}

export interface ChatStreamErrorEvent {
  type: 'error'
  detail: string
}

export type ChatStreamEvent =
  | ChatStreamDeltaEvent
  | ChatStreamDoneEvent
  | ChatStreamErrorEvent