import { useState, useEffect, useCallback } from 'react';
import DraftApprovalQueue from './components/DraftApprovalQueue';
import RulesConfigPanel from './components/RulesConfigPanel';
import AlertHistoryTable from './components/AlertHistoryTable';
import { fetchAlertRules, fetchAlerts } from './services/alertsService';
import type { AlertReminderDraft, AlertRule } from './types';

type TabKey = 'queue' | 'rules' | 'history';

export default function AlertsReminders() {
  const [activeTab, setActiveTab] = useState<TabKey>('queue');
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [alerts, setAlerts] = useState<AlertReminderDraft[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesData, alertsData] = await Promise.all([
        fetchAlertRules(),
        fetchAlerts(),
      ]);
      setRules(rulesData);
      setAlerts(alertsData);
    } catch (err) {
      console.error('Failed to load Alerts & Reminders module:', err);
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

  const pendingDrafts = alerts.filter((a) => a.status === 'pending');
  const historyAlerts = alerts.filter((a) => a.status !== 'pending');

  return (
    <div className="rounded-xl border border-line bg-white p-6">
      {/* Header matching Team Lead's scaffold */}
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold">Alerts & Reminders</h1>
          <p className="mt-1 text-sm text-gray-500">Owner: Karuna</p>
        </div>

        {/* Navigation Tabs */}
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

      {/* Content Area */}
      <div className="mt-6">
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-red-700 shadow-xs hover:bg-red-100"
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