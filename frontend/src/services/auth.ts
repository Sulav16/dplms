import type { Role } from '../types'

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000'
const TOKEN_KEY = 'dplms_access_token'

export interface AuthSession {
  token: string
  userId: string
  instituteId: string
  role: Role
}

interface MeResponse {
  data?: {
    user_id: string
    institute_id: string
    role: Role
  }
}

export async function fetchMe(token: string): Promise<AuthSession> {
  const res = await fetch(`${API_BASE}/api/v1/security/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    throw new Error(res.status === 401 ? 'Session expired' : 'Could not verify session')
  }
  const json = (await res.json()) as MeResponse
  if (!json.data) {
    throw new Error('Invalid session response')
  }
  return {
    token,
    userId: json.data.user_id,
    instituteId: json.data.institute_id,
    role: json.data.role,
  }
}

export async function loginWithPassword(
  email: string,
  password: string,
): Promise<AuthSession> {
  const res = await fetch(`${API_BASE}/api/v1/security/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  })
  if (!res.ok) {
    let detail = 'Invalid email or password'
    try {
      const err = (await res.json()) as { detail?: string }
      if (err.detail) detail = err.detail
    } catch {
      // keep default message
    }
    throw new Error(detail)
  }
  const data = (await res.json()) as { access_token?: string }
  if (!data.access_token) {
    throw new Error('Login did not return a session token')
  }
  const session = await fetchMe(data.access_token)
  sessionStorage.setItem(TOKEN_KEY, data.access_token)
  return session
}

export async function restoreSession(): Promise<AuthSession | null> {
  const token = sessionStorage.getItem(TOKEN_KEY)
  if (!token) return null
  try {
    return await fetchMe(token)
  } catch {
    sessionStorage.removeItem(TOKEN_KEY)
    return null
  }
}

export async function logoutSession(token: string | null): Promise<void> {
  sessionStorage.removeItem(TOKEN_KEY)
  if (!token) return
  try {
    await fetch(`${API_BASE}/api/v1/security/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    // local session is already cleared
  }
}
