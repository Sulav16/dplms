import type { Role } from '../types'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// Every backend answer has this shape.
export interface ApiResponse<T> {
  data: T | null
  error: string | null
  meta: Record<string, unknown>
}

export interface OverviewData {
  total_students: number
  total_instructors: number
  total_courses: number
}

export interface CopilotAnswer {
  answer: string
  sources_used: string[]
}

// Default institute until real login exists.
export const DEFAULT_INSTITUTE_ID = 'SULAV'

// One helper for every request: adds headers, unwraps { data, error, meta }.
async function request<T>(path: string, role: string, instituteId: string, options: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-Institute-Id': instituteId,
        'X-User-Role': role,
      },
    })
  } catch {
    throw new Error(`Cannot reach the backend at ${API_URL}. Is FastAPI running?`)
  }

  const body = (await res.json().catch(() => null)) as ApiResponse<T> | null
  if (!res.ok || !body || body.error || body.data === null) {
    throw new Error(body?.error ?? `Request failed (${res.status})`)
  }
  return body.data
}

export function getOverview(role: Role = 'admin', instituteId: string = DEFAULT_INSTITUTE_ID) {
  return request<OverviewData>('/api/v1/overview', role, instituteId)
}

export function askCopilot(question: string, role: string, instituteId: string = DEFAULT_INSTITUTE_ID) {
  return request<CopilotAnswer>('/api/v1/copilot/ask', role, instituteId, {
    method: 'POST',
    body: JSON.stringify({ question }),
  })
}
