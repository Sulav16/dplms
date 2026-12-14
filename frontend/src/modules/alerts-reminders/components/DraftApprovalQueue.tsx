import { useState } from 'react';
import type { AlertReminderDraft } from '../types';
import {
  approveAndSendDraft,
  rejectDraft,
  updateDraftContent,
} from '../services/alertsService';
import { refineDraftWithAI } from '../services/aiDraftService';

interface DraftApprovalQueueProps {
  drafts: AlertReminderDraft[];
  onRefresh: () => Promise<void>;
}

export default function DraftApprovalQueue({
  drafts,
  onRefresh,
}: DraftApprovalQueueProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectText, setSubjectText] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);

  const startEditing = (draft: AlertReminderDraft) => {
    setEditingId(draft.id);
    setSubjectText(draft.subject);
    setBodyText(draft.draft_body);
  };

  const handleSaveEdit = async (id: string) => {
    setBusyId(id);
    try {
      await updateDraftContent(id, subjectText, bodyText);
      setEditingId(null);
      await onRefresh();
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

  const handleApproveAndSend = async (id: string) => {
    setBusyId(id);
    try {
      await approveAndSendDraft(id);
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

  if (drafts.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
        No pending alert or fee reminder drafts awaiting approval.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {drafts.map((draft) => {
        const isEditing = editingId === draft.id;
        const isBusy = busyId === draft.id;
        const isAiLoading = aiLoadingId === draft.id;

        return (
          <div
            key={draft.id}
            className="rounded-lg border border-line bg-page p-4 transition"
          >
            {/* Top Metadata Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    draft.category === 'fee_reminder'
                      ? 'bg-purple-100 text-purple-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {draft.category === 'fee_reminder'
                    ? 'Fee Reminder'
                    : 'Early Warning'}
                </span>
                <span className="font-medium text-gray-900">
                  {draft.student_name}
                </span>
                <span className="text-xs text-gray-500">
                  ({draft.rule_type.replace('_', ' ')})
                </span>
              </div>

              <div className="text-xs text-gray-500">
                Recipient: {draft.recipient_email || draft.recipient_phone || 'Not set'}
              </div>
            </div>

            {/* Trigger Metrics Pills */}
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(draft.trigger_context).map(([key, val]) => (
                <span
                  key={key}
                  className="rounded border border-line bg-white px-2 py-0.5 text-xs text-gray-600"
                >
                  {key}: <strong className="text-gray-900">{val}</strong>
                </span>
              ))}
            </div>

            {/* Subject & Message Body */}
            <div className="mt-3">
              {isEditing ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={subjectText}
                    onChange={(e) => setSubjectText(e.target.value)}
                    className="w-full rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium text-gray-900 focus:outline-none"
                    placeholder="Subject"
                  />
                  <textarea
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

            {/* Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {isEditing ? (
                  <>
                    <button
                      onClick={() => handleSaveEdit(draft.id)}
                      disabled={isBusy}
                      className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                    >
                      Save Changes
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => startEditing(draft)}
                      className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Edit Draft
                    </button>
                    <button
                      onClick={() => handleAiRefine(draft)}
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
                  onClick={() => handleReject(draft.id)}
                  disabled={isBusy}
                  className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Dismiss
                </button>
                <button
                  onClick={() => handleApproveAndSend(draft.id)}
                  disabled={isBusy || isEditing}
                  className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isBusy ? 'Sending...' : 'Approve & Send'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}