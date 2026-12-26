import { useState, useEffect, useCallback } from 'react';
import DraftApprovalQueue from './components/DraftApprovalQueue';
import RulesConfigPanel from './components/RulesConfigPanel';
import AlertHistoryTable from './components/AlertHistoryTable';
import {
  fetchAlertRules,
  fetchAlerts,
  fetchDashboardMetrics,
} from './services/alertsService';
import type { AlertReminderDraft, AlertRule, DashboardMetrics } from './types';

type TabKey = 'queue' | 'rules' | 'history';

const EMPTY_METRICS: DashboardMetrics = {
  total: 0,
  drafts: 0,
  scheduled: 0,
  sent: 0,
  failed: 0,
  total_recipients: 0,
};

export default function AlertsReminders() {
  const [activeTab, setActiveTab] = useState<TabKey>('queue');
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [alerts, setAlerts] = useState<AlertReminderDraft[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesData, alertsData, metricsData] = await Promise.all([
        fetchAlertRules(),
        fetchAlerts(),
        fetchDashboardMetrics().catch(() => EMPTY_METRICS),
      ]);
      setRules(rulesData);
      setAlerts(alertsData);
      setMetrics(metricsData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load alerts and threshold rules.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingDrafts = alerts.filter(
    (a) => a.status === 'pending' || a.status === 'scheduled'
  );
  const historyAlerts = alerts.filter(
    (a) => a.status !== 'pending' && a.status !== 'scheduled'
  );

  return (
    <div className="rounded-xl border border-line bg-white p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold">Alerts & Reminders</h1>
          <p className="mt-1 text-sm text-gray-500">Owner: Karuna</p>
        </div>

        <div className="flex gap-2 rounded-lg border border-line bg-page p-1">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === 'queue'
                ? 'bg-white text-gray-900 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Approval Queue
            {pendingDrafts.length > 0 && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {pendingDrafts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === 'rules'
                ? 'bg-white text-gray-900 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Threshold Rules
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === 'history'
                ? 'bg-white text-gray-900 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Sent & History
          </button>
        </div>
      </div>

      {/* Dashboard Summary Cards */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Alerts', value: metrics.total },
          { label: 'Drafts', value: metrics.drafts },
          { label: 'Scheduled', value: metrics.scheduled },
          { label: 'Sent', value: metrics.sent },
          { label: 'Failed', value: metrics.failed },
          { label: 'Recipients', value: metrics.total_recipients },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-line bg-page p-3"
          >
            <p className="text-xs text-gray-500">{card.label}</p>
            <p className="mt-1 text-xl font-semibold text-gray-900">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6">
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-red-700"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-lg border border-dashed border-line bg-page p-6 text-sm text-gray-500">
            Loading alerts and threshold rules...
          </div>
        ) : (
          <>
            {activeTab === 'queue' && (
              <DraftApprovalQueue
                drafts={pendingDrafts}
                rules={rules}
                onRefresh={loadData}
              />
            )}
            {activeTab === 'rules' && (
              <RulesConfigPanel rules={rules} onRefresh={loadData} />
            )}
            {activeTab === 'history' && (
              <AlertHistoryTable items={historyAlerts} />
            )}
          </>
        )}
      </div>
    </div>
  );
}