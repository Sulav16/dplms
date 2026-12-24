import { useState, useMemo, type SubmitEvent } from 'react';
import type { AlertRule, RuleType } from '../types';
import { updateAlertRule } from '../services/alertsService';

interface RulesConfigPanelProps {
  rules: AlertRule[];
  onRefresh: () => Promise<void>;
  showCreateRule?: boolean;
  onCreateRule?: (rule: Partial<AlertRule>) => Promise<void>;
}

const RULE_TYPE_LABELS: Record<RuleType, string> = {
  low_attendance: 'Low Attendance',
  consecutive_absence: 'Consecutive Absence',
  low_marks: 'Low Marks',
  declining_marks: 'Declining Marks',
  missing_assignments: 'Missing Assignments',
  fee_reminder: 'Fee Reminder',
};

const DEFAULT_UNITS: Record<RuleType, string> = {
  low_attendance: '%',
  consecutive_absence: 'days',
  low_marks: '%',
  declining_marks: '%',
  missing_assignments: 'count',
  fee_reminder: 'days',
};

export default function RulesConfigPanel({
  rules,
  onRefresh,
  showCreateRule = true,
  onCreateRule,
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

  // Create Rule Form State
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creatingRule, setCreatingRule] = useState(false);
  const [newRuleType, setNewRuleType] = useState<RuleType>('low_attendance');
  const [newLabel, setNewLabel] = useState('');
  const [newThreshold, setNewThreshold] = useState('75');
  const [newUnit, setNewUnit] = useState('%');
  const [newDescription, setNewDescription] = useState('');
  const [newIsActive, setNewIsActive] = useState(true);

  const { activeRules, inactiveRules } = useMemo(() => {
    return rules.reduce(
      (acc, rule) => {
        if (rule.is_active) {
          acc.activeRules.push(rule);
        } else {
          acc.inactiveRules.push(rule);
        }
        return acc;
      },
      { activeRules: [] as AlertRule[], inactiveRules: [] as AlertRule[] }
    );
  }, [rules]);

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

  const resetCreateForm = () => {
    setNewRuleType('low_attendance');
    setNewLabel('');
    setNewThreshold('75');
    setNewUnit('%');
    setNewDescription('');
    setNewIsActive(true);
  };

  const handleRuleTypeChange = (type: RuleType) => {
    setNewRuleType(type);
    setNewUnit(DEFAULT_UNITS[type]);
    if (!newLabel.trim()) {
      setNewLabel(RULE_TYPE_LABELS[type]);
    }
  };

  const handleCreateRuleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsedThreshold = Number(newThreshold);
    if (Number.isNaN(parsedThreshold) || parsedThreshold < 0) {
      alert('Please enter a valid non-negative threshold value.');
      return;
    }

    const payload: Partial<AlertRule> = {
      rule_type: newRuleType,
      label: newLabel.trim() || RULE_TYPE_LABELS[newRuleType],
      threshold_value: parsedThreshold,
      unit: newUnit.trim() || DEFAULT_UNITS[newRuleType],
      description: newDescription.trim() || null,
      is_active: newIsActive,
    };

    if (!onCreateRule) {
      alert('Rule creation handler (onCreateRule) is not connected yet.');
      return;
    }

    setCreatingRule(true);
    try {
      await onCreateRule(payload);
      resetCreateForm();
      setShowCreateForm(false);
    } catch (err) {
      console.error('Failed to create rule:', err);
      alert('Failed to create rule. Please try again.');
    } finally {
      setCreatingRule(false);
    }
  };

  const RuleCard = ({ rule }: { rule: AlertRule }) => {
    const current = draftValues[rule.id] ?? {
      threshold: String(rule.threshold_value),
      is_active: rule.is_active,
    };

    const hasChanges =
      Number(current.threshold) !== Number(rule.threshold_value) ||
      current.is_active !== rule.is_active;

    return (
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-page p-4 sm:flex-row sm:items-center">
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
          <label
            htmlFor={`rule-active-${rule.id}`}
            className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-600"
          >
            <input
              id={`rule-active-${rule.id}`}
              name={`rule-active-${rule.id}`}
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

          <div className="flex items-center rounded-md border border-line bg-white px-2.5 py-1">
            <input
              id={`rule-threshold-${rule.id}`}
              name={`rule-threshold-${rule.id}`}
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
            <span className="ml-1.5 text-xs text-gray-500">{rule.unit}</span>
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
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Alert Rules</h2>
        {showCreateRule && (
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {showCreateForm ? 'Close Form' : '+ Create Rule'}
          </button>
        )}
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateRuleSubmit}
          className="space-y-4 rounded-lg border border-line bg-page p-4"
        >
          <div className="flex items-center justify-between border-b border-line pb-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Create New Threshold Rule
            </h3>
            <span className="text-xs text-gray-500">
              Used for automatic alerts & draft templates
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="new-rule-type"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Rule Type *
              </label>
              <select
                id="new-rule-type"
                name="ruleType"
                value={newRuleType}
                onChange={(e) => handleRuleTypeChange(e.target.value as RuleType)}
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              >
                {(Object.keys(RULE_TYPE_LABELS) as RuleType[]).map((type) => (
                  <option key={type} value={type}>
                    {RULE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-rule-label"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Rule Label *
              </label>
              <input
                id="new-rule-label"
                name="label"
                type="text"
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Attendance Below 75%"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-rule-threshold"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Threshold Value *
              </label>
              <input
                id="new-rule-threshold"
                name="threshold"
                type="number"
                step="0.5"
                min="0"
                required
                value={newThreshold}
                onChange={(e) => setNewThreshold(e.target.value)}
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-rule-unit"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Unit *
              </label>
              <input
                id="new-rule-unit"
                name="unit"
                type="text"
                required
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="%, days, count"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="new-rule-description"
              className="mb-1 block text-xs font-medium text-gray-700"
            >
              Description (optional)
            </label>
            <input
              id="new-rule-description"
              name="description"
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Briefly describe when this rule should trigger"
              className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
            <label
              htmlFor="new-rule-active"
              className="flex cursor-pointer items-center gap-2 text-sm text-gray-700"
            >
              <input
                id="new-rule-active"
                name="isActive"
                type="checkbox"
                checked={newIsActive}
                onChange={(e) => setNewIsActive(e.target.checked)}
                className="rounded border-line"
              />
              Activate rule immediately
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  resetCreateForm();
                  setShowCreateForm(false);
                }}
                className="rounded-md border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingRule}
                className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {creatingRule ? 'Creating...' : 'Save Rule'}
              </button>
            </div>
          </div>
        </form>
      )}

      {activeRules.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            Active Rules
          </h3>
          <div className="space-y-3">
            {activeRules.map((rule) => (
              <RuleCard key={rule.id} rule={rule} />
            ))}
          </div>
        </div>
      )}

      {inactiveRules.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            Paused Rules
          </h3>
          <div className="space-y-3">
            {inactiveRules.map((rule) => (
              <RuleCard key={rule.id} rule={rule} />
            ))}
          </div>
        </div>
      )}

      {rules.length === 0 && (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          No rules configured yet. Click "+ Create Rule" to add one.
        </div>
      )}
    </div>
  );
}