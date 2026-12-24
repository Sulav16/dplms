import type {
  AlertPriority,
  AlertReminderDraft,
  AlertRule,
  DashboardMetrics,
  DeliveryChannel,
  NewAlertDraftPayload,
  RecipientRecord,
  RecipientRole,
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

export async function fetchDashboardMetrics(): Promise<DashboardMetrics> {
  const res = await fetch(`${MODULE_URL}/dashboard`, { headers: getHeaders() });
  if (!res.ok) throw new Error('Failed to load dashboard metrics');
  return res.json();
}

export async function fetchRecipients(params: {
  role?: 'all' | RecipientRole;
  search?: string;
  group?: string;
}): Promise<RecipientRecord[]> {
  const qs = new URLSearchParams({
    role: params.role ?? 'all',
    search: params.search ?? '',
    group: params.group ?? 'all',
  });
  const res = await fetch(`${MODULE_URL}/recipients?${qs.toString()}`, {
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to load registered students/teachers');
  return res.json();
}

export async function fetchAlertRules(): Promise<AlertRule[]> {
  const res = await fetch(`${MODULE_URL}/rules`, { headers: getHeaders() });
  if (!res.ok) throw new Error('Failed to fetch alert rules');
  return res.json();
}

export async function updateAlertRule(
  id: string,
  updates: { threshold_value: number; is_active: boolean }
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/rules/${id}`, {
    method: 'PATCH',
    headers: getHeaders(),
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update alert rule');
}


export async function createAlertRule(payload: {
  rule_type: string;
  label: string;
  threshold_value: number;
  unit: string;
  description?: string;
  is_active: boolean;
}): Promise<AlertRule> {
  const res = await fetch(`${MODULE_URL}/rules`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create alert rule');
  }
  return res.json();
}

export async function fetchAlerts(params?: {
  status?: string;
  category?: string;
  role?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<AlertReminderDraft[]> {
  const qs = new URLSearchParams({
    status: params?.status ?? 'all',
    category: params?.category ?? 'all',
    role: params?.role ?? 'all',
    search: params?.search ?? '',
    page: String(params?.page ?? 1),
    page_size: String(params?.pageSize ?? 200),
  });
  const res = await fetch(`${MODULE_URL}/alerts?${qs.toString()}`, {
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch alerts');
  return res.json();
}

export async function createBatchAlerts(payload: {
  subject: string;
  draft_body: string;
  category: string;
  priority: AlertPriority;
  delivery_method: DeliveryChannel[];
  recipients: {
    recipient_id: string;
    recipient_name: string;
    recipient_role: RecipientRole;
    recipient_email: string;
    recipient_phone: string;
  }[];
  send_immediately: boolean;
  scheduled_at?: string | null;
  trigger_context?: Record<string, string | number>;
}): Promise<{
  batch_id: string;
  status: string;
  inserted: number;
  skipped_duplicates: number;
}> {
  const res = await fetch(`${MODULE_URL}/alerts/batch`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to create alerts');
  }
  return res.json();
}

export async function updateDraftContent(
  id: string,
  subject: string,
  draft_body: string
): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}`, {
    method: 'PATCH',
    headers: getHeaders(),
    body: JSON.stringify({ subject, draft_body }),
  });
  if (!res.ok) throw new Error('Failed to update draft content');
}

export async function deleteDraftAlert(id: string): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete draft');
}

export async function approveAndSendDraft(id: string): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}/approve`, {
    method: 'POST',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to approve and send draft');
}

export async function rejectDraft(id: string): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}/reject`, {
    method: 'POST',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to dismiss draft');
}

export async function retryFailedAlert(id: string): Promise<void> {
  const res = await fetch(`${MODULE_URL}/alerts/${id}/retry`, {
    method: 'POST',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Failed to retry notification');
}

export async function bulkSendDraftIds(alertIds: string[]): Promise<{ sent: number }> {
  const res = await fetch(`${MODULE_URL}/alerts/bulk-send`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ alert_ids: alertIds }),
  });
  if (!res.ok) throw new Error('Failed to send selected drafts');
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

export async function sendBulkEmails(
  drafts: AlertReminderDraft[]
): Promise<{ sent: number }> {
  if (drafts.length === 0) return { sent: 0 };
  const ids = drafts.map((d) => d.id).filter((id) => !id.startsWith('local-'));
  if (ids.length === 0) return { sent: 0 };
  return bulkSendDraftIds(ids);
}