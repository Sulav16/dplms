import type {
  AlertReminderDraft,
  AlertRule,
  NewAlertDraftPayload,
  StudentMetricSnapshot,
} from '../types';
import { evaluateStudentMetrics } from '../utils/ruleEvaluator';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000';

const MODULE_URL = `${API_BASE}/api/v1/alerts-reminders`;

function getHeaders(instituteId = 'SULAV', userRole = 'admin'): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'X-Institute-Id': instituteId,
    'X-User-Role': userRole,
  };
}

export async function fetchAlertRules(
  instituteId = 'SULAV'
): Promise<AlertRule[]> {
  const res = await fetch(`${MODULE_URL}/rules`, {
    headers: getHeaders(instituteId),
  });
  if (!res.ok) throw new Error('Failed to fetch alert rules');
  return res.json();
}

export async function updateAlertRule(
  id: string,
  updates: { threshold_value: number; is_active: boolean },
  instituteId = 'SULAV'
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/rules/${id}`, {
    method: 'PATCH',
    headers: getHeaders(instituteId),
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update alert rule');
}

export async function fetchAlerts(
  instituteId = 'SULAV'
): Promise<AlertReminderDraft[]> {
  const res = await fetch(`${MODULE_URL}/alerts`, {
    headers: getHeaders(instituteId),
  });
  if (!res.ok) throw new Error('Failed to fetch alerts');
  return res.json();
}

export async function createAlertDraft(
  draft: NewAlertDraftPayload,
  instituteId = 'SULAV'
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/generate`, {
    method: 'POST',
    headers: getHeaders(instituteId),
    body: JSON.stringify({ drafts: [draft] }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'Failed to save draft');
  }
}

export async function generateDeduplicatedDrafts(
  snapshots: StudentMetricSnapshot[],
  rules: AlertRule[],
  instituteId = 'SULAV'
): Promise<number> {
  const drafts: NewAlertDraftPayload[] = snapshots.flatMap((snap) =>
    evaluateStudentMetrics(snap, rules, instituteId)
  );

  if (drafts.length === 0) return 0;

  const res = await fetch(`${MODULE_URL}/alerts/generate`, {
    method: 'POST',
    headers: getHeaders(instituteId),
    body: JSON.stringify({ drafts }),
  });
  if (!res.ok) throw new Error('Failed to generate drafts');
  const data = await res.json();
  return data.inserted ?? 0;
}

export async function updateDraftContent(
  id: string,
  subject: string,
  draft_body: string,
  instituteId = 'SULAV'
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}`, {
    method: 'PATCH',
    headers: getHeaders(instituteId),
    body: JSON.stringify({ subject, draft_body }),
  });
  if (!res.ok) throw new Error('Failed to update draft content');
}

export async function approveAndSendDraft(
  id: string,
  instituteId = 'SULAV'
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}/approve`, {
    method: 'POST',
    headers: getHeaders(instituteId),
  });
  if (!res.ok) throw new Error('Failed to approve and send draft');
}

export async function rejectDraft(
  id: string,
  instituteId = 'SULAV'
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}/reject`, {
    method: 'POST',
    headers: getHeaders(instituteId),
  });
  if (!res.ok) throw new Error('Failed to reject draft');
}

export async function sendBulkEmails(
  drafts: AlertReminderDraft[],
  instituteId = 'SULAV'
): Promise<{ sent: number }> {
  if (drafts.length === 0) {
    return { sent: 0 };
  }

  const emailsByRecipient = new Map<string, AlertReminderDraft[]>();

  for (const draft of drafts) {
    const recipientId =
      draft.recipient_email || draft.recipient_phone || 'unknown';
    if (!emailsByRecipient.has(recipientId)) {
      emailsByRecipient.set(recipientId, []);
    }
    emailsByRecipient.get(recipientId)!.push(draft);
  }

  let sentCount = 0;

  for (const [, recipientDrafts] of emailsByRecipient.entries()) {
    const firstDraft = recipientDrafts[0];

    const consolidatedEmail = {
      recipient_email: firstDraft.recipient_email,
      recipient_phone: firstDraft.recipient_phone,
      student_id: firstDraft.student_id,
      student_name: firstDraft.student_name,
      alerts: recipientDrafts.map((d) => ({
        id: d.id,
        rule_type: d.rule_type,
        subject: d.subject,
        draft_body: d.draft_body,
        trigger_context: d.trigger_context,
      })),
      institute_id: firstDraft.institute_id || instituteId,
    };

    const res = await fetch(`${MODULE_URL}/emails/bulk`, {
      method: 'POST',
      headers: getHeaders(instituteId),
      body: JSON.stringify(consolidatedEmail),
    });

    if (res.ok) {
      sentCount += recipientDrafts.length;
    } else {
      const errText = await res.text();
      console.error(
        `Failed to send bulk email for ${firstDraft.student_name}:`,
        errText
      );
      throw new Error(errText || 'Failed to send bulk email');
    }
  }

  return { sent: sentCount };
}