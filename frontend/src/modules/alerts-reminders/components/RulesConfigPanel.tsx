import { useState } from 'react';
import type { AlertRule } from '../types';
import { updateAlertRule } from '../services/alertsService';

interface RulesConfigPanelProps {
  rules: AlertRule[];
  onRefresh: () => Promise<void>;
}

export default function RulesConfigPanel({
  rules,
  onRefresh,
}: RulesConfigPanelProps) {
  const [draftValues, setDraftValues] = useState<
    Record<string, { threshold: string; is_active: boolean }>
  >(() =>
    Object.fromEntries(
      rules.map((r) => [
        r.id,
        { threshold: String(r.threshold_value), is_active: r.is_active },
      ])
    )
  );
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleSave = async (rule: AlertRule) => {
    const entry = draftValues[rule.id];
    if (!entry) return;

    const parsed = Number(entry.threshold);
    if (Number.isNaN(parsed) || parsed < 0) {
      alert('Please enter a valid non-negative threshold value.');
      return;
    }

    setSavingId(rule.id);
    try {
      await updateAlertRule(rule.id, {
        threshold_value: parsed,
        is_active: entry.is_active,
      });
      await onRefresh();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {rules.map((rule) => {
        const current = draftValues[rule.id] ?? {
          threshold: String(rule.threshold_value),
          is_active: rule.is_active,
        };

        const hasChanges =
          Number(current.threshold) !== Number(rule.threshold_value) ||
          current.is_active !== rule.is_active;

        return (
          <div
            key={rule.id}
            className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-page p-4 sm:flex-row sm:items-center"
          >
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-gray-900">
                  {rule.label}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    current.is_active
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-gray-200 text-gray-600'
                  }`}
                >
                  {current.is_active ? 'Active' : 'Paused'}
                </span>
              </div>
              {rule.description && (
                <p className="mt-1 text-xs text-gray-500">{rule.description}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Toggle Active */}
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={current.is_active}
                  onChange={(e) =>
                    setDraftValues((prev) => ({
                      ...prev,
                      [rule.id]: { ...current, is_active: e.target.checked },
                    }))
                  }
                  className="rounded border-line"
                />
                Enabled
              </label>

              {/* Threshold Input */}
              <div className="flex items-center rounded-md border border-line bg-white px-2.5 py-1">
                <input
                  type="number"
                  step="0.5"
                  value={current.threshold}
                  onChange={(e) =>
                    setDraftValues((prev) => ({
                      ...prev,
                      [rule.id]: { ...current, threshold: e.target.value },
                    }))
                  }
                  className="w-16 text-right text-sm font-medium text-gray-900 focus:outline-none"
                />
                <span className="ml-1.5 text-xs text-gray-500">
                  {rule.unit}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleSave(rule)}
                disabled={!hasChanges || savingId === rule.id}
                className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {savingId === rule.id ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}