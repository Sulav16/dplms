import type { AlertReminderDraft } from '../types';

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

export async function refineDraftWithAI(
  draft: AlertReminderDraft,
  tone: 'empathetic' | 'formal' | 'urgent' = 'empathetic'
): Promise<{ subject: string; draft_body: string }> {
  const res = await fetch(`${MODULE_URL}/ai/refine`, {
    method: 'POST',
    headers: getHeaders(draft.institute_id || 'SULAV'),
    body: JSON.stringify({
      alert_id: draft.id,
      student_name: draft.student_name,
      category: draft.category,
      rule_type: draft.rule_type,
      trigger_context: draft.trigger_context,
      current_subject: draft.subject,
      current_body: draft.draft_body,
      tone,
    }),
  });

  if (!res.ok) {
    throw new Error(`AI refinement failed (${res.status})`);
  }

  const data = await res.json();
  return {
    subject: data.subject,
    draft_body: data.draft_body,
  };
}