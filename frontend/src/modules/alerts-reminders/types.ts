export type RuleType =
  | 'low_attendance'
  | 'consecutive_absence'
  | 'low_marks'
  | 'declining_marks'
  | 'missing_assignments'
  | 'fee_reminder';

export type AlertCategory = 'academic_warning' | 'fee_reminder';

export type AlertStatus = 'pending' | 'approved' | 'sent' | 'rejected';

export interface AlertRule {
  id: string;
  institute_id: string;
  rule_type: RuleType;
  label: string;
  description: string | null;
  threshold_value: number;
  unit: string;
  is_active: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AlertReminderDraft {
  id: string;
  institute_id: string;
  student_id: string;
  student_name: string;
  category: AlertCategory;
  rule_type: RuleType;
  dedup_key: string;
  trigger_context: Record<string, string | number>;
  recipient_email: string | null;
  recipient_phone: string | null;
  subject: string;
  draft_body: string;
  status: AlertStatus;
  approved_by: string | null;
  approved_at: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentMetricSnapshot {
  student_id: string;
  student_name: string;
  recipient_email?: string;
  recipient_phone?: string;
  attendance_pct?: number;
  consecutive_absences?: number;
  latest_marks_pct?: number;
  previous_marks_pct?: number;
  missing_assignments_count?: number;
  overdue_fee_days?: number;
  invoice_id?: string;
  period_key: string;
}

export interface NewAlertDraftPayload {
  institute_id: string;
  student_id: string;
  student_name: string;
  category: AlertCategory;
  rule_type: RuleType;
  dedup_key: string;
  trigger_context: Record<string, string | number>;
  recipient_email: string | null;
  recipient_phone: string | null;
  subject: string;
  draft_body: string;
}