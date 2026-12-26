export type AlertCategory =
  | 'general_announcement'
  | 'low_attendance'
  | 'consecutive_absence'
  | 'academic_performance'
  | 'low_marks'
  | 'assignment_reminder'
  | 'examination_reminder'
  | 'fee_reminder'
  | 'class_schedule_reminder'
  | 'important_notice'
  | 'custom_alert';

export type RuleType =
  | 'low_attendance'
  | 'consecutive_absence'
  | 'low_marks'
  | 'declining_marks'
  | 'missing_assignments'
  | 'fee_reminder'
  | 'general_announcement'
  | 'examination_reminder'
  | 'class_schedule_reminder'
  | 'important_notice'
  | 'custom_alert';

export type RecipientRole = 'student' | 'teacher';
export type AlertPriority = 'low' | 'medium' | 'high' | 'urgent';
export type DeliveryChannel = 'email' | 'sms' | 'in_app';
export type AlertStatus =
  | 'pending'
  | 'scheduled'
  | 'sent'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export interface RecipientRecord {
  id: string;
  role: RecipientRole;
  full_name: string;
  email: string;
  phone: string;
  external_code?: string;
  attendance_pct?: number;
  consecutive_absences?: number;
  avg_marks?: number;
  pending_assignments?: number;
  outstanding_fee?: number;
  pending_tasks?: number;
}

export interface AlertRule {
  id: string;
  institute_id: string;
  rule_type: string;
  label: string;
  threshold_value: number;
  unit: string;
  description: string | null;
  is_active: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AlertReminderDraft {
  id: string;
  institute_id: string;
  batch_id?: string | null;
  student_id: string;
  student_name: string;
  recipient_role?: RecipientRole;
  recipient_email: string;
  recipient_phone: string;
  category: string;
  rule_type: string;
  priority?: AlertPriority;
  delivery_method?: DeliveryChannel[];
  dedup_key: string;
  trigger_context: Record<string, string | number>;
  subject: string;
  draft_body: string;
  status: AlertStatus;
  scheduled_at?: string | null;
  failure_reason?: string | null;
  retry_count?: number;
  created_by?: string | null;
  edited_by?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewAlertDraftPayload {
  institute_id?: string;
  student_id: string;
  student_name: string;
  category: string;
  rule_type: string;
  dedup_key: string;
  trigger_context: Record<string, string | number>;
  recipient_email: string | null;
  recipient_phone: string | null;
  subject: string;
  draft_body: string;
}

export interface StudentMetricSnapshot {
  student_id: string;
  student_name: string;
  period_key?: string;
  recipient_email?: string | null;
  recipient_phone?: string | null;
  attendance_pct?: number;
  consecutive_absences?: number;
  avg_marks?: number;
  previous_avg_marks?: number;
  latest_marks_pct?: number;
  previous_marks_pct?: number;
  missing_assignments?: number;
  missing_assignments_count?: number;
  fee_overdue_days?: number;
  overdue_fee_days?: number;
  invoice_id?: string;
}

export interface DashboardMetrics {
  total: number;
  drafts: number;
  scheduled: number;
  sent: number;
  failed: number;
  total_recipients: number;
}

export const ALERT_CATEGORY_OPTIONS: { value: AlertCategory; label: string }[] = [
  { value: 'general_announcement', label: 'General Announcement' },
  { value: 'low_attendance', label: 'Low Attendance Alert' },
  { value: 'consecutive_absence', label: 'Consecutive Absence Alert' },
  { value: 'academic_performance', label: 'Academic Performance Alert' },
  { value: 'low_marks', label: 'Low Marks Alert' },
  { value: 'assignment_reminder', label: 'Assignment Reminder' },
  { value: 'examination_reminder', label: 'Examination Reminder' },
  { value: 'fee_reminder', label: 'Fee Payment Reminder' },
  { value: 'class_schedule_reminder', label: 'Class Schedule Reminder' },
  { value: 'important_notice', label: 'Important Notice' },
  { value: 'custom_alert', label: 'Custom Alert' },
];

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_REGEX = /^(\+977[-\s]?)?(9[678]\d{8})$|^\+?[1-9]\d{6,14}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  const cleaned = phone.trim().replace(/[\s()-]/g, '');
  return PHONE_REGEX.test(cleaned);
}