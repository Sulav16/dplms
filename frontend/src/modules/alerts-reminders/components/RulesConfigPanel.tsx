import { useState, type FormEvent } from 'react';
import type { AlertRule } from '../types';
import { createAlertRule, updateAlertRule } from '../services/alertsService';

interface RulesConfigPanelProps {
  rules: AlertRule[];
  onRefresh: () => Promise<void>;
}

export default function RulesConfigPanel({
  rules,
  onRefresh,
}: RulesConfigPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editThreshold, setEditThreshold] = useState<string>('');
  const [editActive, setEditActive] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create custom rule form state (purely user-typed, no fetched presets)
  const [showCreate, setShowCreate] = useState(false);
  const [customRuleType, setCustomRuleType] = useState('');
  const [label, setLabel] = useState('');
  const [thresholdValue, setThresholdValue] = useState('');
  const [unit, setUnit] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const normalizedType = customRuleType
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!normalizedType) {
      setError('Rule Type is required (letters, numbers, or underscores).');
      return;
    }
    if (!label.trim()) {
      setError('Label is required.');
      return;
    }
    const numericThreshold = Number(thresholdValue);
    if (thresholdValue === '' || Number.isNaN(numericThreshold)) {
      setError('Enter a valid numeric threshold value.');
      return;
    }
    if (!unit.trim()) {
      setError('Unit is required (e.g. %, days, count).');
      return;
    }

    setCreating(true);
    try {
      await createAlertRule({
        rule_type: normalizedType,
        label: label.trim(),
        threshold_value: numericThreshold,
        unit: unit.trim(),
        description: description.trim() || undefined,
        is_active: isActive,
      });

      setCustomRuleType('');
      setLabel('');
      setThresholdValue('');
      setUnit('');
      setDescription('');
      setIsActive(true);
      setShowCreate(false);
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create threshold rule.'
      );
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (rule: AlertRule) => {
    setEditingId(rule.id);
    setEditThreshold(String(rule.threshold_value));
    setEditActive(rule.is_active);
  };

  const handleSaveEdit = async (ruleId: string) => {
    const val = Number(editThreshold);
    if (editThreshold === '' || Number.isNaN(val)) return;
    setBusyId(ruleId);
    try {
      await updateAlertRule(ruleId, {
        threshold_value: val,
        is_active: editActive,
      });
      setEditingId(null);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">
            Threshold Rules
          </h2>
          <p className="text-xs text-gray-500">
            Create your own custom rule types and manage thresholds.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreate((prev) => !prev);
            setError(null);
          }}
          className="rounded-md border border-brand bg-white px-3.5 py-2 text-sm font-medium text-brand hover:bg-brand-soft"
        >
          {showCreate ? 'Close Form' : '+ Create New Rule'}
        </button>
      </div>

      {/* Create Custom Rule Form */}
      {showCreate && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="space-y-4 rounded-xl border border-line bg-page p-5"
        >
          <div className="border-b border-line pb-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Create New Threshold Rule
            </h3>
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="rule-type-input"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Rule Type *
              </label>
              <input
                id="rule-type-input"
                name="rule_type"
                type="text"
                required
                value={customRuleType}
                onChange={(e) => setCustomRuleType(e.target.value)}
                placeholder="e.g. late_submission"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="rule-label-input"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Display Label *
              </label>
              <input
                id="rule-label-input"
                name="label"
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Late Submission"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="rule-threshold-input"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Threshold Value *
              </label>
              <input
                id="rule-threshold-input"
                name="threshold_value"
                type="number"
                step="any"
                required
                value={thresholdValue}
                onChange={(e) => setThresholdValue(e.target.value)}
                placeholder="e.g. 3"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="rule-unit-input"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Unit *
              </label>
              <input
                id="rule-unit-input"
                name="unit"
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="e.g. %, days, count"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rule-desc-input"
              className="mb-1 block text-xs font-medium text-gray-700"
            >
              Description
            </label>
            <textarea
              id="rule-desc-input"
              name="description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe when this custom rule should trigger..."
              className="w-full rounded-md border border-line bg-white p-2.5 text-sm"
            />
          </div>

          <label
            htmlFor="rule-active-checkbox"
            className="flex w-fit cursor-pointer items-center gap-2 text-sm text-gray-700"
          >
            <input
              id="rule-active-checkbox"
              name="is_active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-line"
            />
            Active
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {creating ? 'Saving...' : 'Save Rule'}
            </button>
          </div>
        </form>
      )}

      {/* Existing Rules Table */}
      {rules.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          No threshold rules configured yet. Click &ldquo;+ Create New Rule&rdquo; to add your own.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-page text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Rule Type</th>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3">Threshold</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-white">
              {rules.map((rule) => {
                const isEditing = editingId === rule.id;
                const isBusy = busyId === rule.id;
                return (
                  <tr key={rule.id}>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {rule.rule_type}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{rule.label}</p>
                      {rule.description && (
                        <p className="text-xs text-gray-500">
                          {rule.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            aria-label={`Threshold value for ${rule.label}`}
                            type="number"
                            step="any"
                            value={editThreshold}
                            onChange={(e) => setEditThreshold(e.target.value)}
                            className="w-24 rounded-md border border-line px-2 py-1 text-xs"
                          />
                          <span className="text-xs text-gray-500">
                            {rule.unit}
                          </span>
                        </div>
                      ) : (
                        <span className="text-gray-800">
                          {rule.threshold_value} {rule.unit}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <label className="flex items-center gap-1.5 text-xs text-gray-700">
                          <input
                            type="checkbox"
                            checked={editActive}
                            onChange={(e) => setEditActive(e.target.checked)}
                          />
                          Active
                        </label>
                      ) : (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            rule.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {rule.is_active ? 'Active' : 'Inactive'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveEdit(rule.id)}
                            className="rounded bg-gray-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-line px-2.5 py-1 text-xs text-gray-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEdit(rule)}
                          className="rounded border border-line bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-page"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}