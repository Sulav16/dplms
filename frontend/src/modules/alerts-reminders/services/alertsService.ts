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