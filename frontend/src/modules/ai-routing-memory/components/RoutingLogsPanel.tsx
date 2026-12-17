import { AlertCircle, Database, Loader2, RefreshCw, ShieldAlert, Zap } from 'lucide-react'
import type { AiSettingsResponse, RoutingLogItem } from '../types'

interface RoutingLogsPanelProps {
  logs: RoutingLogItem[]
  loadingLogs: boolean
  logsError: string | null
  settings: AiSettingsResponse | null
  settingsError: string | null
  onRefresh: () => void
}

function formatTime(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function RoutingLogsPanel({
  logs,
  loadingLogs,
  logsError,
  settings,
  settingsError,
  onRefresh,
}: RoutingLogsPanelProps) {
  const used = settings?.quota_used_today
  const limit = settings?.daily_limit
  const remaining = typeof used === 'number' && typeof limit === 'number' ? Math.max(0, limit - used) : null

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-gray-500">Routing Mode</div>
          <div className="mt-1 text-lg font-semibold text-gray-900 capitalize">
            {settings?.mode ?? '—'}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-gray-500">Daily Limit</div>
          <div className="mt-1 text-lg font-semibold text-gray-900">{limit ?? '—'}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-gray-500">Used Today</div>
          <div className="mt-1 text-lg font-semibold text-gray-900">{used ?? '—'}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-gray-500">Remaining</div>
          <div className="mt-1 text-lg font-semibold text-brand">{remaining ?? '—'}</div>
        </div>
      </div>

      {settingsError && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Settings endpoint note: {settingsError}</span>
        </div>
      )}

      <div className="rounded-xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Recent Routing Telemetry</h2>
            <p className="text-xs text-gray-500">
              Latest entries from <code className="font-mono">ai_routing_logs</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-page px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {logsError && (
          <div className="m-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {logsError}
          </div>
        )}

        {loadingLogs && logs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading routing logs...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No routing logs recorded yet for this tenant/user.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-page text-gray-600">
                <tr>
                  <th className="border-b border-line px-3 py-2 font-medium">Time</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Tier</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Model</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Tokens</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Latency</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Cost</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Flags</th>
                  <th className="border-b border-line px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.map((row, idx) => (
                  <tr key={row.id ?? idx} className="hover:bg-page/60">
                    <td className="whitespace-nowrap px-3 py-2 text-gray-500">
                      {formatTime(row.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium capitalize text-gray-800">
                      {row.tier ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-gray-700">
                      {row.model ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-gray-600">
                      {row.tokens_in ?? 0} / {row.tokens_out ?? 0}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-gray-600">
                      {typeof row.latency_ms === 'number' ? `${row.latency_ms} ms` : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-gray-600">
                      {typeof row.cost_usd === 'number'
                        ? row.cost_usd === 0
                          ? '$0.00'
                          : `$${row.cost_usd.toFixed(6)}`
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <div className="flex items-center gap-1">
                        {row.cache_hit && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <Database className="h-3 w-3" />
                            cache
                          </span>
                        )}
                        {row.fallback_used && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                            <Zap className="h-3 w-3" />
                            fallback
                          </span>
                        )}
                        {!row.cache_hit && !row.fallback_used && (
                          <span className="text-gray-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          row.status === 'success' || row.status === 'fallback_success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.status === 'cache_hit'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {row.status ?? '—'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}