import { useState, useMemo, useEffect, type SubmitEvent } from 'react';
import {
  ALERT_CATEGORY_OPTIONS,
  isValidEmail,
  isValidPhone,
  type AlertCategory,
  type AlertPriority,
  type AlertReminderDraft,
  type AlertRule,
  type DeliveryChannel,
  type RecipientRecord,
} from '../types';
import {
  approveAndSendDraft,
  bulkSendDraftIds,
  createBatchAlerts,
  deleteDraftAlert,
  fetchRecipients,
  rejectDraft,
  updateDraftContent,
} from '../services/alertsService';
import { refineDraftWithAI } from '../services/aiDraftService';

interface DraftApprovalQueueProps {
  drafts: AlertReminderDraft[];
  rules?: AlertRule[];
  onRefresh: () => Promise<void>;
}

type SelectionMode = 'individual' | 'group' | 'everyone';

export default function DraftApprovalQueue({
  drafts,
  rules = [],
  onRefresh,
}: DraftApprovalQueueProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectText, setSubjectText] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);

  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'teacher'>('all');

  // Create New Alert inline composer state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('individual');
  const [everyoneRole, setEveryoneRole] = useState<'all' | 'student' | 'teacher'>('all');
  const [groupFilter, setGroupFilter] = useState<string>('low_attendance');
  const [recipientRoleFilter, setRecipientRoleFilter] = useState<'all' | 'student' | 'teacher'>('all');
  const [recipientSearch, setRecipientSearch] = useState('');

  const [availableRecipients, setAvailableRecipients] = useState<RecipientRecord[]>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<Set<string>>(new Set());
  const [loadingRecipients, setLoadingRecipients] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newCategory, setNewCategory] = useState<AlertCategory>('general_announcement');
  const [newPriority, setNewPriority] = useState<AlertPriority>('medium');
  const [channels, setChannels] = useState<DeliveryChannel[]>(['email']);
  const [sendMode, setSendMode] = useState<'draft' | 'now' | 'schedule'>('draft');
  const [scheduledAt, setScheduledAt] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!showCreateForm) return;
    let active = true;
    const load = async () => {
      setLoadingRecipients(true);
      setFormError(null);
      try {
        const data = await fetchRecipients({
          role: selectionMode === 'everyone' ? everyoneRole : recipientRoleFilter,
          search: selectionMode === 'individual' ? recipientSearch : '',
          group: selectionMode === 'group' ? groupFilter : 'all',
        });
        if (!active) return;
        setAvailableRecipients(data);
        if (selectionMode === 'everyone' || selectionMode === 'group') {
          setSelectedRecipientIds(new Set(data.map((r) => r.id)));
        }
      } catch (err) {
        if (active) {
          setFormError(
            err instanceof Error ? err.message : 'Failed to load recipients'
          );
        }
      } finally {
        if (active) setLoadingRecipients(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    showCreateForm,
    selectionMode,
    everyoneRole,
    groupFilter,
    recipientRoleFilter,
    recipientSearch,
  ]);

  const selectedRecipients = useMemo(
    () => availableRecipients.filter((r) => selectedRecipientIds.has(r.id)),
    [availableRecipients, selectedRecipientIds]
  );

  const invalidRecipients = useMemo(
    () =>
      selectedRecipients.filter(
        (r) => !isValidEmail(r.email) || !isValidPhone(r.phone)
      ),
    [selectedRecipients]
  );

  const visibleDrafts = useMemo(() => {
    return drafts.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (roleFilter !== 'all' && (d.recipient_role ?? 'student') !== roleFilter)
        return false;
      return true;
    });
  }, [drafts, categoryFilter, roleFilter]);

  const toggleChannel = (ch: DeliveryChannel) => {
    setChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
    );
  };

  const toggleRecipientOne = (id: string) => {
    setSelectedRecipientIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRecipientAll = () => {
    if (selectedRecipientIds.size === availableRecipients.length) {
      setSelectedRecipientIds(new Set());
    } else {
      setSelectedRecipientIds(new Set(availableRecipients.map((r) => r.id)));
    }
  };

  const handleCategoryChange = (cat: AlertCategory) => {
    setNewCategory(cat);
    const matched = rules.find((r) => r.rule_type === cat);
    if (matched && !newTitle.trim()) {
      setNewTitle(`${matched.label} Alert`);
      setNewBody(
        `Dear Recipient,\n\nThis is a reminder regarding "${matched.label}" (threshold: ${matched.threshold_value} ${matched.unit}). Please review this at your earliest convenience.`
      );
    }
  };

  const handleCreateSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (!newTitle.trim() || !newBody.trim()) {
      setFormError('Alert title and message body are required.');
      return;
    }
    if (selectedRecipients.length === 0) {
      setFormError('Select at least one registered student or teacher.');
      return;
    }
    if (channels.length === 0) {
      setFormError('Select at least one delivery method.');
      return;
    }
    if (invalidRecipients.length > 0) {
      setFormError(
        `${invalidRecipients.length} selected recipient(s) have invalid/missing email or phone: ${invalidRecipients
          .slice(0, 3)
          .map((r) => r.full_name)
          .join(', ')}.`
      );
      return;
    }
    if (sendMode === 'schedule' && !scheduledAt) {
      setFormError('Please select a scheduled date and time.');
      return;
    }

    if (sendMode === 'now' && selectedRecipients.length > 1) {
      setConfirmOpen(true);
      return;
    }
    void executeCreateBatch();
  };

  const executeCreateBatch = async () => {
    setBulkSending(true);
    setConfirmOpen(false);
    setFormError(null);
    try {
      const res = await createBatchAlerts({
        subject: newTitle.trim(),
        draft_body: newBody.trim(),
        category: newCategory,
        priority: newPriority,
        delivery_method: channels,
        send_immediately: sendMode === 'now',
        scheduled_at:
          sendMode === 'schedule' ? new Date(scheduledAt).toISOString() : null,
        recipients: selectedRecipients.map((r) => ({
          recipient_id: r.id,
          recipient_name: r.full_name,
          recipient_role: r.role,
          recipient_email: r.email.trim(),
          recipient_phone: r.phone.trim(),
        })),
      });

      if (res.skipped_duplicates > 0) {
        alert(
          `Created ${res.inserted} alert(s). Skipped ${res.skipped_duplicates} duplicate(s) already created today.`
        );
      }

      setNewTitle('');
      setNewBody('');
      setScheduledAt('');
      setSelectedRecipientIds(new Set());
      setShowCreateForm(false);
      await onRefresh();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to create alert(s).'
      );
    } finally {
      setBulkSending(false);
    }
  };

  const startEditing = (draft: AlertReminderDraft) => {
    setEditingId(draft.id);
    setSubjectText(draft.subject);
    setBodyText(draft.draft_body);
  };

  const handleSaveEdit = async (id: string) => {
    setBusyId(id);
    try {
      await updateDraftContent(id, subjectText, bodyText);
      await onRefresh();
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleAiRefine = async (draft: AlertReminderDraft) => {
    setAiLoadingId(draft.id);
    try {
      const refined = await refineDraftWithAI(draft, 'empathetic');
      setEditingId(draft.id);
      setSubjectText(refined.subject);
      setBodyText(refined.draft_body);
    } catch {
      alert('Could not refine draft with AI.');
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleApproveAndSend = async (id: string) => {
    setBusyId(id);
    try {
      await approveAndSendDraft(id);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this draft alert permanently?')) return;
    setBusyId(id);
    try {
      await deleteDraftAlert(id);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    try {
      await rejectDraft(id);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkSendSelected = async () => {
    if (selectedDraftIds.length === 0) return;
    if (
      !window.confirm(
        `Send ${selectedDraftIds.length} selected draft alert(s) now?`
      )
    ) {
      return;
    }
    setBulkSending(true);
    try {
      await bulkSendDraftIds(selectedDraftIds);
      setSelectedDraftIds([]);
      await onRefresh();
    } finally {
      setBulkSending(false);
    }
  };

  const toggleDraftOne = (id: string) => {
    setSelectedDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allDraftsSelected =
    visibleDrafts.length > 0 &&
    visibleDrafts.every((d) => selectedDraftIds.includes(d.id));

  const toggleDraftAll = () => {
    setSelectedDraftIds(
      allDraftsSelected ? [] : visibleDrafts.map((d) => d.id)
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-line bg-page p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          {visibleDrafts.length > 0 && (
            <label
              htmlFor="draft-select-all"
              className="flex cursor-pointer items-center gap-2 text-sm text-gray-700"
            >
              <input
                id="draft-select-all"
                type="checkbox"
                checked={allDraftsSelected}
                onChange={toggleDraftAll}
                className="rounded border-line"
              />
              {selectedDraftIds.length > 0
                ? `Selected (${selectedDraftIds.length})`
                : 'Select all'}
            </label>
          )}

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-700"
          >
            <option value="all">All Categories</option>
            {ALERT_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as 'all' | 'student' | 'teacher')
            }
            className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-700"
          >
            <option value="all">All Roles</option>
            <option value="student">Students</option>
            <option value="teacher">Teachers</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateForm((p) => !p)}
            className="rounded-md border border-brand bg-white px-3.5 py-2 text-sm font-medium text-brand hover:bg-brand-soft"
          >
            {showCreateForm ? 'Close Composer' : '+ Create New Alert'}
          </button>

          {selectedDraftIds.length > 0 && (
            <button
              type="button"
              onClick={() => void handleBulkSendSelected()}
              disabled={bulkSending}
              className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {bulkSending
                ? 'Sending...'
                : `Send Selected (${selectedDraftIds.length})`}
            </button>
          )}
        </div>
      </div>

      {/* Inline Create New Alert Composer */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-4 rounded-xl border border-line bg-page p-5"
        >
          <div className="flex items-center justify-between border-b border-line pb-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Create New Alert or Reminder
            </h3>
            <span className="text-xs text-gray-500">
              Valid email & phone required for every recipient
            </span>
          </div>

          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="comp-title"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Alert Title *
              </label>
              <input
                id="comp-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Monthly Attendance Notice"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="comp-cat"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Alert Category *
              </label>
              <select
                id="comp-cat"
                value={newCategory}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as AlertCategory)
                }
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              >
                {ALERT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="comp-priority"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Priority
              </label>
              <select
                id="comp-priority"
                value={newPriority}
                onChange={(e) =>
                  setNewPriority(e.target.value as AlertPriority)
                }
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="comp-body"
              className="mb-1 block text-xs font-medium text-gray-700"
            >
              Message / Description *
            </label>
            <textarea
              id="comp-body"
              rows={4}
              required
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Write the alert or reminder message..."
              className="w-full rounded-md border border-line bg-white p-3 text-sm"
            />
          </div>

          {/* Recipient Selection */}
          <div className="space-y-3 rounded-lg border border-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-gray-900">
                Recipients ({selectedRecipients.length} selected)
              </span>
              <div className="flex rounded-md border border-line bg-page p-0.5 text-xs">
                {(['individual', 'group', 'everyone'] as SelectionMode[]).map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectionMode(m)}
                      className={`rounded px-3 py-1 font-medium transition ${
                        selectionMode === m
                          ? 'bg-brand text-white'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      {m === 'everyone'
                        ? 'Send to Everyone'
                        : m === 'group'
                          ? 'Smart Group'
                          : 'Individual / Multi'}
                    </button>
                  )
                )}
              </div>
            </div>

            {selectionMode === 'everyone' && (
              <select
                aria-label="Everyone role filter"
                value={everyoneRole}
                onChange={(e) =>
                  setEveryoneRole(
                    e.target.value as 'all' | 'student' | 'teacher'
                  )
                }
                className="rounded-md border border-line bg-page px-3 py-1.5 text-sm"
              >
                <option value="all">All Students & Teachers</option>
                <option value="student">All Students Only</option>
                <option value="teacher">All Teachers Only</option>
              </select>
            )}

            {selectionMode === 'group' && (
              <select
                aria-label="Smart group filter"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="rounded-md border border-line bg-page px-3 py-1.5 text-sm"
              >
                <option value="low_attendance">Students with Low Attendance</option>
                <option value="consecutive_absence">Students with Consecutive Absences</option>
                <option value="low_marks">Students with Low Marks</option>
                <option value="missing_assignments">Students with Pending Assignments</option>
                <option value="fee_reminder">Students with Outstanding Fees</option>
                <option value="teacher_pending_tasks">Teachers with Pending Tasks</option>
              </select>
            )}

            {selectionMode === 'individual' && (
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter recipients by role"
                  value={recipientRoleFilter}
                  onChange={(e) =>
                    setRecipientRoleFilter(
                      e.target.value as 'all' | 'student' | 'teacher'
                    )
                  }
                  className="rounded-md border border-line bg-page px-2.5 py-1.5 text-sm"
                >
                  <option value="all">All Roles</option>
                  <option value="student">Students</option>
                  <option value="teacher">Teachers</option>
                </select>
                <input
                  type="text"
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Search name, email, or student/teacher ID..."
                  className="min-w-[220px] flex-1 rounded-md border border-line px-3 py-1.5 text-sm"
                />
              </div>
            )}

            {loadingRecipients ? (
              <p className="text-xs text-gray-500">
                Loading registered students & teachers...
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-md border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-line bg-page text-gray-500">
                    <tr>
                      <th className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={
                            availableRecipients.length > 0 &&
                            selectedRecipientIds.size ===
                              availableRecipients.length
                          }
                          onChange={toggleRecipientAll}
                          aria-label="Select all recipients"
                        />
                      </th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Phone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {availableRecipients.map((r) => {
                      const badEmail = !isValidEmail(r.email);
                      const badPhone = !isValidPhone(r.phone);
                      return (
                        <tr key={r.id} className="hover:bg-page">
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={selectedRecipientIds.has(r.id)}
                              onChange={() => toggleRecipientOne(r.id)}
                              aria-label={`Select ${r.full_name}`}
                            />
                          </td>
                          <td className="px-3 py-2 font-medium text-gray-900">
                            {r.full_name}
                          </td>
                          <td className="px-3 py-2 capitalize text-gray-600">
                            {r.role}
                          </td>
                          <td
                            className={`px-3 py-2 ${
                              badEmail
                                ? 'font-medium text-red-600'
                                : 'text-gray-600'
                            }`}
                          >
                            {r.email || 'Missing'}
                          </td>
                          <td
                            className={`px-3 py-2 ${
                              badPhone
                                ? 'font-medium text-red-600'
                                : 'text-gray-600'
                            }`}
                          >
                            {r.phone || 'Missing'}
                          </td>
                        </tr>
                      );
                    })}
                    {availableRecipients.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-gray-500"
                        >
                          No matching registered users found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Channels & Timing */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-white p-3">
              <span className="mb-1.5 block text-xs font-medium text-gray-700">
                Delivery Method *
              </span>
              <div className="flex flex-wrap gap-3 text-sm">
                {(['email', 'sms', 'in_app'] as DeliveryChannel[]).map((ch) => (
                  <label key={ch} className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={channels.includes(ch)}
                      onChange={() => toggleChannel(ch)}
                    />
                    <span className="uppercase">{ch.replace('_', '-')}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-line bg-white p-3">
              <span className="mb-1.5 block text-xs font-medium text-gray-700">
                Timing
              </span>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={sendMode === 'draft'}
                    onChange={() => setSendMode('draft')}
                  />
                  Draft
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={sendMode === 'now'}
                    onChange={() => setSendMode('now')}
                  />
                  Send Now
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={sendMode === 'schedule'}
                    onChange={() => setSendMode('schedule')}
                  />
                  Schedule
                </label>
              </div>
              {sendMode === 'schedule' && (
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="mt-2 w-full rounded-md border border-line px-3 py-1.5 text-sm"
                />
              )}
            </div>
          </div>

          {showPreview && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm">
              <p className="text-xs font-semibold uppercase text-indigo-700">
                Preview · {selectedRecipients.length} recipient(s) ·{' '}
                {newPriority.toUpperCase()}
              </p>
              <p className="mt-1 font-semibold text-gray-900">
                {newTitle || '(No title)'}
              </p>
              <p className="mt-1 whitespace-pre-line text-gray-700">
                {newBody || '(No message)'}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="rounded-md border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700"
            >
              {showPreview ? 'Hide Preview' : 'Preview Before Sending'}
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-md border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bulkSending}
                className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {bulkSending
                  ? 'Processing...'
                  : sendMode === 'now'
                    ? `Send Now (${selectedRecipients.length})`
                    : sendMode === 'schedule'
                      ? `Schedule (${selectedRecipients.length})`
                      : `Save Draft (${selectedRecipients.length})`}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">
              Confirm Bulk Notification
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              Send <strong>&ldquo;{newTitle}&rdquo;</strong> to{' '}
              <strong>{selectedRecipients.length}</strong> recipient(s) via{' '}
              <strong>{channels.join(', ').toUpperCase()}</strong>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-md border border-line bg-white px-4 py-2 text-xs font-medium text-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeCreateBatch()}
                className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Confirm & Send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pending / Scheduled Draft Cards */}
      {visibleDrafts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          No pending or scheduled alerts found. Click &ldquo;+ Create New Alert&rdquo; to compose one.
        </div>
      ) : (
        visibleDrafts.map((draft) => {
          const isEditing = editingId === draft.id;
          const isBusy = busyId === draft.id;
          const isAiLoading = aiLoadingId === draft.id;
          const isSelected = selectedDraftIds.includes(draft.id);

          return (
            <div
              key={draft.id}
              className="rounded-lg border border-line bg-page p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleDraftOne(draft.id)}
                    aria-label={`Select alert for ${draft.student_name}`}
                    className="rounded border-line"
                  />
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                    {draft.category.replace(/_/g, ' ')}
                  </span>
                  {draft.status === 'scheduled' && (
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
                      Scheduled
                    </span>
                  )}
                  <span className="font-medium text-gray-900">
                    {draft.student_name}
                  </span>
                  <span className="text-xs capitalize text-gray-500">
                    ({draft.recipient_role ?? 'student'})
                  </span>
                </div>

                <div className="text-xs text-gray-500">
                  {[draft.recipient_email, draft.recipient_phone]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>

              <div className="mt-3">
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={subjectText}
                      onChange={(e) => setSubjectText(e.target.value)}
                      className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium"
                    />
                    <textarea
                      rows={4}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      className="w-full rounded-md border border-line bg-white p-3 text-sm"
                    />
                  </div>
                ) : (
                  <div className="rounded-md border border-line bg-white p-3">
                    <p className="text-sm font-medium text-gray-900">
                      {draft.subject}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-sm text-gray-600">
                      {draft.draft_body}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(draft.id)}
                        disabled={isBusy}
                        className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs text-gray-600"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditing(draft)}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAiRefine(draft)}
                        disabled={isAiLoading}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 disabled:opacity-50"
                      >
                        {isAiLoading ? 'Refining...' : 'Refine with AI'}
                      </button>
                    </>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDelete(draft.id)}
                    disabled={isBusy}
                    className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReject(draft.id)}
                    disabled={isBusy}
                    className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-600 disabled:opacity-50"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApproveAndSend(draft.id)}
                    disabled={isBusy || isEditing}
                    className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {isBusy ? 'Sending...' : 'Approve & Send'}
                  </button>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}