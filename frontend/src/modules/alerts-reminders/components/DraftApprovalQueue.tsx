import { useState, useMemo, type SubmitEvent } from 'react';
import type {
  AlertReminderDraft,
  AlertRule,
  RuleType,
  NewAlertDraftPayload,
} from '../types';
import {
  approveAndSendDraft,
  rejectDraft,
  updateDraftContent,
  sendBulkEmails,
  createAlertDraft,
} from '../services/alertsService';
import { refineDraftWithAI } from '../services/aiDraftService';

interface DraftApprovalQueueProps {
  drafts: AlertReminderDraft[];
  rules?: AlertRule[];
  onRefresh: () => Promise<void>;
  selectedItems?: AlertReminderDraft[];
  onSelectChange?: (selected: AlertReminderDraft[]) => void;
  showBulkActions?: boolean;
}

interface RecipientRow {
  rowId: string;
  studentId: string;
  name: string;
  email: string;
  phone: string;
}

const DEFAULT_RULE_TYPES: RuleType[] = [
  'low_attendance',
  'consecutive_absence',
  'low_marks',
  'declining_marks',
  'missing_assignments',
  'fee_reminder',
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeEmptyRecipientRow(): RecipientRow {
  return {
    rowId: crypto.randomUUID(),
    studentId: '__new__',
    name: '',
    email: '',
    phone: '',
  };
}

export default function DraftApprovalQueue({
  drafts,
  rules = [],
  onRefresh,
  selectedItems = [],
  onSelectChange,
  showBulkActions = false,
}: DraftApprovalQueueProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectText, setSubjectText] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [bulkEmailLoading, setBulkEmailLoading] = useState(false);

  const [internalSelectedIds, setInternalSelectedIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | 'academic_warning' | 'fee_reminder'
  >('all');

  // Create Alert Form State
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [targetMode, setTargetMode] = useState<'single' | 'multiple'>('single');

  // Single student fields
  const [selectedStudentId, setSelectedStudentId] = useState('__new__');
  const [studentName, setStudentName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');

  // Multiple students list
  const [multiRecipients, setMultiRecipients] = useState<RecipientRow[]>([
    makeEmptyRecipientRow(),
  ]);

  // Shared alert fields
  const [category, setCategory] = useState<'academic_warning' | 'fee_reminder'>(
    'academic_warning'
  );
  const [ruleType, setRuleType] = useState<RuleType>('low_attendance');
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');
  const [triggerNote, setTriggerNote] = useState('');
  const [sendImmediately, setSendImmediately] = useState(false);

  const visibleDrafts = useMemo(() => {
    if (categoryFilter === 'all') return drafts;
    return drafts.filter((d) => d.category === categoryFilter);
  }, [drafts, categoryFilter]);

  const availableStudents = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; email: string; phone: string }
    >();
    drafts.forEach((d) => {
      if (!map.has(d.student_id)) {
        map.set(d.student_id, {
          id: d.student_id,
          name: d.student_name,
          email: d.recipient_email ?? '',
          phone: d.recipient_phone ? String(d.recipient_phone) : '',
        });
      }
    });
    return Array.from(map.values());
  }, [drafts]);

  const availableRuleTypes = useMemo<RuleType[]>(() => {
    const set = new Set<RuleType>(DEFAULT_RULE_TYPES);
    rules.forEach((r) => {
      if (r.rule_type) set.add(r.rule_type as RuleType);
    });
    return Array.from(set);
  }, [rules]);

  const useExternalSelection = Boolean(showBulkActions && onSelectChange);

  const currentSelected = useMemo(() => {
    if (useExternalSelection) {
      return selectedItems;
    }
    return visibleDrafts.filter((d) => internalSelectedIds.includes(d.id));
  }, [useExternalSelection, selectedItems, visibleDrafts, internalSelectedIds]);

  const formatRuleLabel = (rule: string) => {
    const matched = rules.find((r) => r.rule_type === rule);
    if (matched) {
      return `${matched.label} (${matched.threshold_value} ${matched.unit})`;
    }
    return rule.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const handleRuleTypeSelect = (selectedType: string) => {
    const typedRule = selectedType as RuleType;
    setRuleType(typedRule);
    const matchedRule = rules.find((r) => r.rule_type === typedRule);
    if (!matchedRule) return;

    const targetCategory =
      matchedRule.rule_type === 'fee_reminder'
        ? 'fee_reminder'
        : 'academic_warning';
    setCategory(targetCategory);

    const thresholdLabel = `${matchedRule.threshold_value} ${matchedRule.unit}`.trim();
    const targetName =
      targetMode === 'single' ? studentName.trim() || 'Student' : 'Student';

    setNewSubject(`${matchedRule.label} Alert`);
    setNewBody(
      `Dear ${targetName},\n\nThis is a reminder regarding "${matchedRule.label}" (threshold: ${thresholdLabel}). Please review this at your earliest convenience and reach out if you need any support.`
    );
    setTriggerNote(`Threshold: ${thresholdLabel}`);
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
    } catch (err) {
      console.error('AI refinement failed:', err);
      alert('Could not refine draft with AI. Check AI endpoint configuration.');
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleApproveAndSend = async (draft: AlertReminderDraft) => {
    setBusyId(draft.id);
    try {
      await approveAndSendDraft(draft.id);
      await onRefresh();
    } catch (err) {
      console.error('Send failed:', err);
      alert('Failed to send alert. Please try again.');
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

  const handleBulkEmail = async (draftsToSend: AlertReminderDraft[]) => {
    if (draftsToSend.length === 0) return;

    setBulkEmailLoading(true);
    try {
      await sendBulkEmails(draftsToSend);
      setInternalSelectedIds([]);
      if (useExternalSelection && onSelectChange) {
        onSelectChange([]);
      }
      await onRefresh();
    } catch (err) {
      console.error('Bulk email failed:', err);
      alert('Failed to send bulk emails. Please try again.');
    } finally {
      setBulkEmailLoading(false);
    }
  };

  const toggleSelectOne = (draft: AlertReminderDraft) => {
    if (useExternalSelection && onSelectChange) {
      const exists = selectedItems.some((s) => s.id === draft.id);
      const newSelected = exists
        ? selectedItems.filter((s) => s.id !== draft.id)
        : [...selectedItems, draft];
      onSelectChange(newSelected);
    } else {
      setInternalSelectedIds((prev) =>
        prev.includes(draft.id)
          ? prev.filter((id) => id !== draft.id)
          : [...prev, draft.id]
      );
    }
  };

  const toggleSelectAll = () => {
    const allSelected =
      visibleDrafts.length > 0 &&
      visibleDrafts.every((d) => currentSelected.some((s) => s.id === d.id));

    if (useExternalSelection && onSelectChange) {
      onSelectChange(allSelected ? [] : visibleDrafts);
    } else {
      setInternalSelectedIds(allSelected ? [] : visibleDrafts.map((d) => d.id));
    }
  };

  const handleStudentSelectChange = (value: string) => {
    setSelectedStudentId(value);
    if (value === '__new__') {
      setStudentName('');
      setRecipientEmail('');
      setRecipientPhone('');
    } else {
      const existing = availableStudents.find((s) => s.id === value);
      if (existing) {
        setStudentName(existing.name);
        setRecipientEmail(existing.email);
        setRecipientPhone(existing.phone);
      }
    }
  };

  // Multi-recipient helpers
  const addMultiRecipientRow = () => {
    setMultiRecipients((prev) => [...prev, makeEmptyRecipientRow()]);
  };

  const removeMultiRecipientRow = (rowId: string) => {
    setMultiRecipients((prev) =>
      prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev
    );
  };

  const updateMultiRecipientField = (
    rowId: string,
    field: 'name' | 'email' | 'phone',
    value: string
  ) => {
    setMultiRecipients((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, [field]: value } : row))
    );
  };

  const handleMultiStudentPick = (rowId: string, studentId: string) => {
    if (studentId === '__new__') {
      setMultiRecipients((prev) =>
        prev.map((row) =>
          row.rowId === rowId
            ? { ...row, studentId: '__new__', name: '', email: '', phone: '' }
            : row
        )
      );
      return;
    }

    const existing = availableStudents.find((s) => s.id === studentId);
    if (!existing) return;

    setMultiRecipients((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              studentId: existing.id,
              name: existing.name,
              email: existing.email,
              phone: existing.phone,
            }
          : row
      )
    );
  };

  const resetCreateForm = () => {
    setTargetMode('single');
    setSelectedStudentId('__new__');
    setStudentName('');
    setRecipientEmail('');
    setRecipientPhone('');
    setMultiRecipients([makeEmptyRecipientRow()]);
    setCategory('academic_warning');
    setRuleType('low_attendance');
    setNewSubject('');
    setNewBody('');
    setTriggerNote('');
    setSendImmediately(false);
  };

  const handleCreateAlert = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedSubject = newSubject.trim();
    const trimmedBody = newBody.trim();

    if (!trimmedSubject || !trimmedBody) {
      alert('Subject and message body are required.');
      return;
    }

    const targets: { studentId: string; name: string; email: string; phone: string }[] =
      targetMode === 'single'
        ? [
            {
              studentId: selectedStudentId,
              name: studentName.trim(),
              email: recipientEmail.trim(),
              phone: recipientPhone.trim(),
            },
          ]
        : multiRecipients.map((r) => ({
            studentId: r.studentId,
            name: r.name.trim(),
            email: r.email.trim(),
            phone: r.phone.trim(),
          }));

    if (targets.length === 0) {
      alert('Please add at least one student.');
      return;
    }

    const hasInvalidTarget = targets.some(
      (t) => !t.name || !t.email || !t.phone
    );
    if (hasInvalidTarget) {
      alert('Every student must have a name, email, and phone number.');
      return;
    }

    const dbCategory =
      ruleType === 'fee_reminder' || category === 'fee_reminder'
        ? 'fee_reminder'
        : 'academic_warning';

    const triggerContext: Record<string, string | number> = triggerNote.trim()
      ? { note: triggerNote.trim() }
      : { source: targetMode === 'multiple' ? 'bulk_manual_alert' : 'manual_alert' };

    setBulkEmailLoading(true);
    try {
      const prepared = targets.map((t) => {
        const studentUuid =
          t.studentId !== '__new__' && UUID_REGEX.test(t.studentId)
            ? t.studentId
            : crypto.randomUUID();
        return {
          studentUuid,
          name: t.name,
          email: t.email,
          phone: t.phone,
        };
      });

      if (sendImmediately) {
        const draftsToSend = prepared.map((p, idx) => ({
          id: `local-${Date.now()}-${idx}`,
          institute_id: 'SULAV',
          student_id: p.studentUuid,
          student_name: p.name,
          recipient_email: p.email,
          recipient_phone: p.phone,
          category: dbCategory,
          rule_type: ruleType,
          dedup_key: `SULAV-manual-${crypto.randomUUID()}`,
          subject: trimmedSubject,
          draft_body: trimmedBody,
          trigger_context: triggerContext,
          status: 'pending',
          approved_by: null,
          approved_at: null,
          sent_at: null,
        })) as unknown as AlertReminderDraft[];

        await sendBulkEmails(draftsToSend);
      } else {
        await Promise.all(
          prepared.map((p) =>
            createAlertDraft({
              student_id: p.studentUuid,
              student_name: p.name,
              category: dbCategory,
              rule_type: ruleType,
              dedup_key: `SULAV-draft-${crypto.randomUUID()}`,
              trigger_context: triggerContext,
              recipient_email: p.email,
              recipient_phone: p.phone,
              subject: trimmedSubject,
              draft_body: trimmedBody,
            } as unknown as NewAlertDraftPayload)
          )
        );
      }

      await onRefresh();
      resetCreateForm();
      setShowCreateForm(false);
    } catch (err) {
      console.error('Failed to save/send alert(s):', err);
      alert('Failed to save alert(s) to database. Check console for details.');
    } finally {
      setBulkEmailLoading(false);
    }
  };

  const hasSelected = currentSelected.length > 0;
  const allVisibleSelected =
    visibleDrafts.length > 0 &&
    visibleDrafts.every((d) => currentSelected.some((s) => s.id === d.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-line bg-page p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          {visibleDrafts.length > 0 && (
            <label
              htmlFor="draft-select-all"
              className="flex cursor-pointer items-center gap-2"
            >
              <input
                id="draft-select-all"
                name="draft-select-all"
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAll}
                className="rounded border-line"
              />
              <span className="text-sm text-gray-700">
                {hasSelected
                  ? `Selected (${currentSelected.length})`
                  : 'Select all'}
              </span>
            </label>
          )}

          <select
            id="draft-category-filter"
            name="draft-category-filter"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(
                e.target.value as 'all' | 'academic_warning' | 'fee_reminder'
              )
            }
            aria-label="Filter by alert category"
            className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:outline-none"
          >
            <option value="all">All Categories</option>
            <option value="academic_warning">Academic Warning</option>
            <option value="fee_reminder">Fee Reminder</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="rounded-md border border-brand bg-white px-3.5 py-2 text-sm font-medium text-brand hover:bg-brand-soft"
          >
            {showCreateForm ? 'Close Form' : '+ Create Alert'}
          </button>

          {hasSelected && (
            <button
              type="button"
              onClick={() => void handleBulkEmail(currentSelected)}
              disabled={bulkEmailLoading}
              className="flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {bulkEmailLoading
                ? 'Sending...'
                : `Send Email Bulk (${currentSelected.length})`}
            </button>
          )}
        </div>
      </div>

      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateAlert(e)}
          className="space-y-4 rounded-lg border border-line bg-page p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Create Student Alert / Reminder
            </h3>

            {/* Single vs Multiple Student Toggle */}
            <div className="flex rounded-md border border-line bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTargetMode('single')}
                className={`rounded px-3 py-1 font-medium transition ${
                  targetMode === 'single'
                    ? 'bg-brand text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                One Student
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('multiple')}
                className={`rounded px-3 py-1 font-medium transition ${
                  targetMode === 'multiple'
                    ? 'bg-brand text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Multiple Students ({multiRecipients.length})
              </button>
            </div>
          </div>

          {/* Student Inputs */}
          {targetMode === 'single' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="alert-existing-student"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  Existing Student
                </label>
                <select
                  id="alert-existing-student"
                  name="existingStudent"
                  value={selectedStudentId}
                  onChange={(e) => handleStudentSelectChange(e.target.value)}
                  className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
                >
                  <option value="__new__">+ New Student</option>
                  {availableStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="alert-student-name"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  Student Name *
                </label>
                <input
                  id="alert-student-name"
                  name="studentName"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="alert-recipient-email"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  Recipient Email *
                </label>
                <input
                  id="alert-recipient-email"
                  name="recipientEmail"
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="alert-recipient-phone"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  Recipient Phone *
                </label>
                <input
                  id="alert-recipient-phone"
                  name="recipientPhone"
                  type="tel"
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="e.g. 98XXXXXXXX"
                  className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-md border border-line bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-700">
                  Students to alert (name, email, and phone required for each)
                </span>
                <button
                  type="button"
                  onClick={addMultiRecipientRow}
                  className="rounded border border-brand px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand-soft"
                >
                  + Add Student
                </button>
              </div>

              {multiRecipients.map((row, index) => (
                <div
                  key={row.rowId}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center"
                >
                  <select
                    id={`multi-pick-${row.rowId}`}
                    name={`multi-pick-${row.rowId}`}
                    value={row.studentId}
                    onChange={(e) =>
                      handleMultiStudentPick(row.rowId, e.target.value)
                    }
                    aria-label={`Select existing student ${index + 1}`}
                    className="rounded-md border border-line bg-page px-2 py-1.5 text-xs text-gray-900 focus:outline-none sm:col-span-3"
                  >
                    <option value="__new__">+ New Student</option>
                    {availableStudents.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name}
                      </option>
                    ))}
                  </select>

                  <input
                    id={`multi-name-${row.rowId}`}
                    name={`multi-name-${row.rowId}`}
                    type="text"
                    required
                    value={row.name}
                    onChange={(e) =>
                      updateMultiRecipientField(row.rowId, 'name', e.target.value)
                    }
                    placeholder="Student name *"
                    className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:outline-none sm:col-span-3"
                  />

                  <input
                    id={`multi-email-${row.rowId}`}
                    name={`multi-email-${row.rowId}`}
                    type="email"
                    required
                    value={row.email}
                    onChange={(e) =>
                      updateMultiRecipientField(row.rowId, 'email', e.target.value)
                    }
                    placeholder="Email *"
                    className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:outline-none sm:col-span-3"
                  />

                  <div className="flex items-center gap-1.5 sm:col-span-3">
                    <input
                      id={`multi-phone-${row.rowId}`}
                      name={`multi-phone-${row.rowId}`}
                      type="tel"
                      required
                      value={row.phone}
                      onChange={(e) =>
                        updateMultiRecipientField(
                          row.rowId,
                          'phone',
                          e.target.value
                        )
                      }
                      placeholder="Phone *"
                      className="w-full rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:outline-none"
                    />
                    {multiRecipients.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMultiRecipientRow(row.rowId)}
                        className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                        title="Remove student"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Category & Rule */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="alert-category"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Category *
              </label>
              <select
                id="alert-category"
                name="category"
                value={category}
                onChange={(e) =>
                  setCategory(
                    e.target.value as 'academic_warning' | 'fee_reminder'
                  )
                }
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              >
                <option value="academic_warning">Academic Warning</option>
                <option value="fee_reminder">Fee Reminder</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="alert-rule-type"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Alert Type / Threshold Rule *
              </label>
              <select
                id="alert-rule-type"
                name="ruleType"
                value={ruleType}
                onChange={(e) => handleRuleTypeSelect(e.target.value)}
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              >
                {availableRuleTypes.map((type) => (
                  <option key={type} value={type}>
                    {formatRuleLabel(type)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Subject, Body, Trigger Note */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="alert-subject"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Subject *
              </label>
              <input
                id="alert-subject"
                name="subject"
                type="text"
                required
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g. Attendance Reminder"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium text-gray-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="alert-body"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Message Body *
              </label>
              <textarea
                id="alert-body"
                name="body"
                rows={4}
                required
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="Write the alert or reminder message..."
                className="w-full rounded-md border border-line bg-white p-3 text-sm text-gray-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="alert-trigger-note"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                Trigger Note (optional)
              </label>
              <input
                id="alert-trigger-note"
                name="triggerNote"
                type="text"
                value={triggerNote}
                onChange={(e) => setTriggerNote(e.target.value)}
                placeholder="e.g. Attendance below 75% this month"
                className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm text-gray-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
            <label
              htmlFor="alert-send-immediately"
              className="flex cursor-pointer items-center gap-2 text-sm text-gray-700"
            >
              <input
                id="alert-send-immediately"
                name="sendImmediately"
                type="checkbox"
                checked={sendImmediately}
                onChange={(e) => setSendImmediately(e.target.checked)}
                className="rounded border-line"
              />
              Send immediately after creating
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
                disabled={bulkEmailLoading}
                className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {sendImmediately
                  ? targetMode === 'multiple'
                    ? `Create & Send (${multiRecipients.length})`
                    : 'Create & Send'
                  : targetMode === 'multiple'
                    ? `Add ${multiRecipients.length} to Draft Queue`
                    : 'Add to Draft Queue'}
              </button>
            </div>
          </div>
        </form>
      )}

      {visibleDrafts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          {categoryFilter !== 'all'
            ? 'No drafts found for this category.'
            : 'No pending alert or fee reminder drafts awaiting approval. Click "+ Create Alert" to add one.'}
        </div>
      ) : (
        visibleDrafts.map((draft) => {
          const isEditing = editingId === draft.id;
          const isBusy = busyId === draft.id;
          const isAiLoading = aiLoadingId === draft.id;
          const isSelected = currentSelected.some((s) => s.id === draft.id);

          return (
            <div
              key={draft.id}
              className="rounded-lg border border-line bg-page p-4 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor={`draft-select-${draft.id}`}
                    className="flex cursor-pointer items-center gap-2"
                  >
                    <input
                      id={`draft-select-${draft.id}`}
                      name={`draft-select-${draft.id}`}
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(draft)}
                      className="rounded border-line"
                    />
                  </label>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      draft.category === 'fee_reminder'
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {draft.category === 'fee_reminder'
                      ? 'Fee Reminder'
                      : 'Academic Warning'}
                  </span>
                  <span className="font-medium text-gray-900">
                    {draft.student_name}
                  </span>
                  <span className="text-xs text-gray-500">
                    ({draft.rule_type.replace(/_/g, ' ')})
                  </span>
                </div>

                <div className="text-xs text-gray-500">
                  Recipient:{' '}
                  {[draft.recipient_email, draft.recipient_phone]
                    .filter(Boolean)
                    .join(' · ') || 'Not set'}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(draft.trigger_context || {}).map(([key, val]) => (
                  <span
                    key={key}
                    className="rounded border border-line bg-white px-2 py-0.5 text-xs text-gray-600"
                  >
                    {key}: <strong className="text-gray-900">{val}</strong>
                  </span>
                ))}
              </div>

              <div className="mt-3">
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      id={`draft-subject-${draft.id}`}
                      name={`draft-subject-${draft.id}`}
                      type="text"
                      value={subjectText}
                      onChange={(e) => setSubjectText(e.target.value)}
                      className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium text-gray-900 focus:outline-none"
                      placeholder="Subject"
                    />
                    <textarea
                      id={`draft-body-${draft.id}`}
                      name={`draft-body-${draft.id}`}
                      rows={4}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      className="w-full rounded-md border border-line bg-white p-3 text-sm text-gray-700 focus:outline-none"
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
                        className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                      >
                        Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditing(draft)}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        Edit Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAiRefine(draft)}
                        disabled={isAiLoading}
                        className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                      >
                        {isAiLoading ? 'Refining...' : 'Refine with AI'}
                      </button>
                    </>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReject(draft.id)}
                    disabled={isBusy}
                    className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApproveAndSend(draft)}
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