export type Identity = { user_id: string; role: string; institute_id: string }
export type Inspection = { trusted: false; suspicious: boolean; flags: string[] }
export type Grant = { access_token: string; expires_in: number }
export type AuditRow = {
  id: string; timestamp: string; request_id: string; user_id: string | null
  institute_id: string; event_type: string; action: string; status: string; reason: string
}
type Envelope<T> = { data: T; meta: { institute_id: string; next_cursor?: string | null } }

export const local = location.origin === 'http://127.0.0.1:8765'
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not complete the request. Please retry.'

async function send(path: string, init: RequestInit, onExpired?: () => void) {
  let res: Response
  try {
    res = await fetch(path, {
      ...init, cache: 'no-store', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(45000),
    })
  } catch {
    throw new Error('Cannot reach the security service. Check the local launcher and retry.')
  }
  if (res.ok) return res
  if (res.status === 401) {
    onExpired?.()
    throw new Error(onExpired ? 'Session expired. Sign in again.' : 'Check your local email and password.')
  }
  const errors: Record<number, string> = {
    400: 'This page is no longer available. Refresh the audit log.',
    403: 'Access denied. Check your membership, file ownership or grant expiry.',
    404: 'Security service unavailable. Open the local dashboard launcher.',
    413: 'Document too large. Send a smaller excerpt.',
    422: 'Check your input and try again.',
    429: 'Too many requests. Wait and retry.',
    503: 'Security service unavailable. Check local Supabase and the audit setup.',
  }
  throw new Error(errors[res.status] ?? 'Security request failed. Please retry.')
}

export async function signIn(email: string, password: string) {
  if (!local) throw new Error('Use the local launcher to sign in.')
  const response = await send('/_local/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const { access_token, expires_in } = await response.json()
  if (typeof access_token !== 'string' || !(expires_in > 0)) throw new Error('Invalid session.')
  return { token: access_token, expires: Date.now() + expires_in * 1000 }
}

// This client exists only for the lifetime of a verified dashboard session.
export function client(token: string, expire: () => void) {
  const headers = { Authorization: 'Bearer ' + token }
  const root = '/api/v1/security'
  let institute: string | undefined
  function scoped(path: string) {
    const url = new URL(root + path, location.origin)
    if (institute) url.searchParams.set('institute_id', institute)
    return url
  }
  async function json<T>(path: string, body?: object) {
    const res = await send(scoped(path).toString(), body ? {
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
      const response = await send(scoped('/files/' + encodeURIComponent(id) + '/download').toString(), {
        headers: { ...headers, 'X-File-Access': grant },
      }, expire)
      return response.blob()
    },
    events: (cursor: string) => json<AuditRow[]>('/events?limit=10' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')),
    logout: async () => {
      try {
        return await send(root + '/logout', { method: 'POST', headers })
      } catch (error) {
        // Revoke the provider session even if membership or auditing is unavailable.
        if (local) await send('/_local/logout', { method: 'POST', headers })
        throw error
      }
    },
  }
}
export type Api = ReturnType<typeof client>
