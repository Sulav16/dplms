export type Identity = { user_id: string; role: string; institute_id: string }
export type Inspection = { trusted: false; suspicious: boolean; flags: string[] }
export type Grant = { access_token: string; expires_in: number }
export type AuditRow = {
  id: string; timestamp: string; request_id: string; user_id: string | null
  institute_id: string; event_type: string; action: string; status: string; reason: string
}
type Envelope<T> = { data: T; meta: { institute_id: string; next_cursor?: string | null } }

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
const backend = URL.canParse(API_BASE) ? new URL(API_BASE) : null
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(backend?.hostname ?? '')
const secureTransport = backend?.protocol === 'https:' || (loopback && backend?.protocol === 'http:')

export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not complete the request. Please retry.'

async function send(path: string, init: RequestInit, onExpired?: () => void) {
  if ((import.meta.env.PROD && !import.meta.env.VITE_API_URL) ||
      !backend || !secureTransport || backend.username || backend.password || backend.search || backend.hash) {
    throw new Error('Check the security API URL. Remote connections require HTTPS.')
  }
  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      ...init, cache: 'no-store', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(45000),
    })
  } catch {
    throw new Error('Cannot reach the security service. Check the backend connection and retry.')
  }
  if (res.ok) return res
  if (res.status === 401) {
    onExpired?.()
    throw new Error(onExpired ? 'Session expired. Sign in again.' : 'Check your email and password.')
  }
  const errors: Record<number, string> = {
    400: 'This page is no longer available. Refresh the audit log.',
    403: 'Access denied. Check your membership, file ownership or grant expiry.',
    404: 'This endpoint is unavailable on the configured backend.',
    405: 'This backend does not provide the requested operation.',
    413: 'Request too large. Reduce the input size.',
    422: 'Check your input and try again.',
    429: 'Too many requests. Wait and retry.',
    503: 'Security service unavailable. Check authentication and audit configuration.',
  }
  throw new Error(errors[res.status] ?? 'Security request failed. Please retry.')
}

export async function signIn(email: string, password: string) {
  const response = await send('/api/v1/security/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const { access_token, expires_in } = await response.json()
  if (typeof access_token !== 'string' || !access_token.trim() ||
      !Number.isFinite(expires_in) || expires_in <= 0) throw new Error('Invalid session.')
  return { token: access_token, expires: Date.now() + expires_in * 1000 }
}

// This client exists only for the lifetime of a verified dashboard session.
export function client(token: string, expire: () => void) {
  const headers = { Authorization: 'Bearer ' + token }
  const root = '/api/v1/security'
  let institute: string | undefined
  function scoped(path: string) {
    const [endpoint, query] = path.split('?')
    const params = new URLSearchParams(query)
    if (institute) params.set('institute_id', institute)
    return root + endpoint + (params.size ? '?' + params.toString() : '')
  }
  async function json<T>(path: string, body?: object) {
    const res = await send(scoped(path), body ? {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    } : { headers }, expire)
    const result = (await res.json()) as Envelope<T>
    if (institute && result.meta.institute_id !== institute) {
      expire()
      throw new Error('Institute changed. Sign in again.')
    }
    return result
  }
  return {
    me: async () => {
      const result = await json<Identity>('/me')
      institute = result.data.institute_id
      return result
    },
    permissions: () => json<{ role: string; permissions: string[] }>('/permissions'),
    inspect: (text: string) => json<Inspection>('/documents/inspect', { text }),
    access: (id: string) => json<Grant>('/files/' + encodeURIComponent(id) + '/access', {}),
    download: async (id: string, grant: string) => {
      const response = await send(scoped('/files/' + encodeURIComponent(id) + '/download'), {
        headers: { ...headers, 'X-File-Access': grant },
      }, expire)
      return response.blob()
    },
    events: (cursor: string) => json<AuditRow[]>('/events?limit=10' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')),
    logout: () => send(root + '/logout', { method: 'POST', headers }),
  }
}
export type Api = ReturnType<typeof client>
