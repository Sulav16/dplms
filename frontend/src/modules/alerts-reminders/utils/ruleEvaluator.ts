import type {
  AlertRule,
  NewAlertDraftPayload,
  RuleType,
  StudentMetricSnapshot,
} from '../types';

export function evaluateStudentMetrics(
  snapshot: StudentMetricSnapshot,
  rules: AlertRule[],
  instituteId = 'SULAV'
): NewAlertDraftPayload[] {
  const activeRules = new Map<RuleType, AlertRule>(
    rules.filter((r) => r.is_active).map((r) => [r.rule_type, r])
  );

  const drafts: NewAlertDraftPayload[] = [];

  // 1. Low Attendance
  const lowAttRule = activeRules.get('low_attendance');
  if (
    lowAttRule &&
    snapshot.attendance_pct !== undefined &&
    snapshot.attendance_pct < lowAttRule.threshold_value
  ) {
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category: 'academic_warning',
      rule_type: 'low_attendance',
      dedup_key: `low_attendance:${snapshot.student_id}:${snapshot.period_key}`,
      trigger_context: {
        attendance_pct: snapshot.attendance_pct,
        threshold: lowAttRule.threshold_value,
      },
      recipient_email: snapshot.recipient_email ?? null,
      recipient_phone: snapshot.recipient_phone ?? null,
      subject: `Attendance Warning: ${snapshot.student_name}`,
      draft_body: `Dear Parent/Guardian,\n\nThis is an early-warning notice that ${snapshot.student_name}'s attendance has dropped to ${snapshot.attendance_pct}% (minimum required: ${lowAttRule.threshold_value}%). Please ensure regular attendance moving forward.`,
    });
  }

  // 2. Consecutive Absences
  const consecRule = activeRules.get('consecutive_absence');
  if (
    consecRule &&
    snapshot.consecutive_absences !== undefined &&
    snapshot.consecutive_absences >= consecRule.threshold_value
  ) {
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category: 'academic_warning',
      rule_type: 'consecutive_absence',
      dedup_key: `consecutive_absence:${snapshot.student_id}:${snapshot.period_key}`,
      trigger_context: {
        consecutive_absences: snapshot.consecutive_absences,
        threshold: consecRule.threshold_value,
      },
      recipient_email: snapshot.recipient_email ?? null,
      recipient_phone: snapshot.recipient_phone ?? null,
      subject: `Consecutive Absence Notice: ${snapshot.student_name}`,
      draft_body: `Dear Parent/Guardian,\n\n${snapshot.student_name} has been absent for ${snapshot.consecutive_absences} consecutive days. Kindly inform the administration if there is a valid reason or medical emergency.`,
    });
  }

  // 3. Low Marks
  const lowMarksRule = activeRules.get('low_marks');
  if (
    lowMarksRule &&
    snapshot.latest_marks_pct !== undefined &&
    snapshot.latest_marks_pct < lowMarksRule.threshold_value
  ) {
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category: 'academic_warning',
      rule_type: 'low_marks',
      dedup_key: `low_marks:${snapshot.student_id}:${snapshot.period_key}`,
      trigger_context: {
        marks_pct: snapshot.latest_marks_pct,
        threshold: lowMarksRule.threshold_value,
      },
      recipient_email: snapshot.recipient_email ?? null,
      recipient_phone: snapshot.recipient_phone ?? null,
      subject: `Academic Performance Alert: ${snapshot.student_name}`,
      draft_body: `Dear Parent/Guardian,\n\n${snapshot.student_name} scored ${snapshot.latest_marks_pct}% in the recent assessment, which is below the ${lowMarksRule.threshold_value}% passing benchmark. We recommend scheduling extra support sessions.`,
    });
  }

  // 4. Declining Marks
  const decliningRule = activeRules.get('declining_marks');
  if (
    decliningRule &&
    snapshot.latest_marks_pct !== undefined &&
    snapshot.previous_marks_pct !== undefined
  ) {
    const drop = Number(
      (snapshot.previous_marks_pct - snapshot.latest_marks_pct).toFixed(2)
    );
    if (drop >= decliningRule.threshold_value) {
      drafts.push({
        institute_id: instituteId,
        student_id: snapshot.student_id,
        student_name: snapshot.student_name,
        category: 'academic_warning',
        rule_type: 'declining_marks',
        dedup_key: `declining_marks:${snapshot.student_id}:${snapshot.period_key}`,
        trigger_context: {
          previous_marks: snapshot.previous_marks_pct,
          latest_marks: snapshot.latest_marks_pct,
          drop_pct: drop,
          threshold: decliningRule.threshold_value,
        },
        recipient_email: snapshot.recipient_email ?? null,
        recipient_phone: snapshot.recipient_phone ?? null,
        subject: `Declining Marks Notice: ${snapshot.student_name}`,
        draft_body: `Dear Parent/Guardian,\n\nWe noticed a ${drop}% decline in ${snapshot.student_name}'s recent assessment score (from ${snapshot.previous_marks_pct}% to ${snapshot.latest_marks_pct}%). Please connect with their faculty advisor to review progress.`,
      });
    }
  }

  // 5. Missing Assignments
  const missingRule = activeRules.get('missing_assignments');
  if (
    missingRule &&
    snapshot.missing_assignments_count !== undefined &&
    snapshot.missing_assignments_count >= missingRule.threshold_value
  ) {
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category: 'academic_warning',
      rule_type: 'missing_assignments',
      dedup_key: `missing_assignments:${snapshot.student_id}:${snapshot.period_key}`,
      trigger_context: {
        missing_count: snapshot.missing_assignments_count,
        threshold: missingRule.threshold_value,
      },
      recipient_email: snapshot.recipient_email ?? null,
      recipient_phone: snapshot.recipient_phone ?? null,
      subject: `Missing Assignments Alert: ${snapshot.student_name}`,
      draft_body: `Dear Parent/Guardian,\n\n${snapshot.student_name} currently has ${snapshot.missing_assignments_count} unsubmitted assignments. Kindly encourage timely completion to avoid grade penalties.`,
    });
  }

  // 6. Overdue Fee Reminder
  const feeRule = activeRules.get('fee_reminder');
  if (
    feeRule &&
    snapshot.overdue_fee_days !== undefined &&
    snapshot.overdue_fee_days >= feeRule.threshold_value
  ) {
    const invoiceKey = snapshot.invoice_id ?? snapshot.period_key;
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category: 'fee_reminder',
      rule_type: 'fee_reminder',
      dedup_key: `fee_reminder:${snapshot.student_id}:${invoiceKey}`,
      trigger_context: {
        overdue_days: snapshot.overdue_fee_days,
        threshold: feeRule.threshold_value,
      },
      recipient_email: snapshot.recipient_email ?? null,
      recipient_phone: snapshot.recipient_phone ?? null,
      subject: `Fee Payment Reminder: ${snapshot.student_name}`,
      draft_body: `Dear Parent/Guardian,\n\nThis is a friendly reminder that tuition/fee payment for ${snapshot.student_name} is overdue by ${snapshot.overdue_fee_days} days. Please settle the balance at your earliest convenience.`,
    });
  }

  return drafts;
}