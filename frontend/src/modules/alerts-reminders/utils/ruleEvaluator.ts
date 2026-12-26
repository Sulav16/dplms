import type {
  AlertRule,
  NewAlertDraftPayload,
  StudentMetricSnapshot,
} from '../types';

export function evaluateStudentMetrics(
  snapshot: StudentMetricSnapshot,
  rules: AlertRule[],
  instituteId = 'SULAV'
): NewAlertDraftPayload[] {
  const activeRules = new Map<string, AlertRule>();
  for (const rule of rules) {
    if (rule.is_active) {
      activeRules.set(rule.rule_type, rule);
    }
  }

  const period =
    snapshot.period_key ?? new Date().toISOString().slice(0, 10);
  const email = snapshot.recipient_email ?? null;
  const phone = snapshot.recipient_phone ?? null;
  const drafts: NewAlertDraftPayload[] = [];

  const pushDraft = (
    ruleType: string,
    category: string,
    subject: string,
    draftBody: string,
    triggerContext: Record<string, string | number>,
    extraKey?: string
  ) => {
    const dedupSuffix = extraKey ? `${period}-${extraKey}` : period;
    drafts.push({
      institute_id: instituteId,
      student_id: snapshot.student_id,
      student_name: snapshot.student_name,
      category,
      rule_type: ruleType,
      dedup_key: `${instituteId}-${snapshot.student_id}-${ruleType}-${dedupSuffix}`,
      trigger_context: triggerContext,
      recipient_email: email,
      recipient_phone: phone,
      subject,
      draft_body: draftBody,
    });
  };

  // 1. Low Attendance
  const lowAttRule = activeRules.get('low_attendance');
  if (
    lowAttRule &&
    snapshot.attendance_pct !== undefined &&
    snapshot.attendance_pct < lowAttRule.threshold_value
  ) {
    pushDraft(
      'low_attendance',
      'low_attendance',
      `Low Attendance Alert — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYour current attendance is ${snapshot.attendance_pct}%, which is below our required threshold of ${lowAttRule.threshold_value}%. Please attend upcoming classes regularly.`,
      {
        attendance_pct: snapshot.attendance_pct,
        threshold: lowAttRule.threshold_value,
      }
    );
  }

  // 2. Consecutive Absences
  const absRule = activeRules.get('consecutive_absence');
  if (
    absRule &&
    snapshot.consecutive_absences !== undefined &&
    snapshot.consecutive_absences >= absRule.threshold_value
  ) {
    pushDraft(
      'consecutive_absence',
      'consecutive_absence',
      `Consecutive Absence Notice — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYou have been absent for ${snapshot.consecutive_absences} consecutive days (threshold: ${absRule.threshold_value} days). Please contact your instructor if you need support.`,
      {
        consecutive_absences: snapshot.consecutive_absences,
        threshold: absRule.threshold_value,
      }
    );
  }

  // 3. Low Marks
  const latestMarks = snapshot.latest_marks_pct ?? snapshot.avg_marks;
  const lowMarksRule = activeRules.get('low_marks');
  if (
    lowMarksRule &&
    latestMarks !== undefined &&
    latestMarks < lowMarksRule.threshold_value
  ) {
    pushDraft(
      'low_marks',
      'low_marks',
      `Low Marks Alert — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYour recent score of ${latestMarks}% is below the threshold of ${lowMarksRule.threshold_value}%. Let's schedule a quick review to help you improve.`,
      {
        latest_marks_pct: latestMarks,
        threshold: lowMarksRule.threshold_value,
      }
    );
  }

  // 4. Declining Marks
  const prevMarks = snapshot.previous_marks_pct ?? snapshot.previous_avg_marks;
  const decliningRule = activeRules.get('declining_marks');
  if (
    decliningRule &&
    latestMarks !== undefined &&
    prevMarks !== undefined &&
    prevMarks - latestMarks >= decliningRule.threshold_value
  ) {
    const drop = Number((prevMarks - latestMarks).toFixed(2));
    pushDraft(
      'declining_marks',
      'academic_performance',
      `Academic Performance Drop Notice — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYour score dropped by ${drop}% (from ${prevMarks}% to ${latestMarks}%), exceeding our ${decliningRule.threshold_value}% alert threshold. Please reach out if you need extra assistance.`,
      {
        previous_marks_pct: prevMarks,
        latest_marks_pct: latestMarks,
        drop_pct: drop,
        threshold: decliningRule.threshold_value,
      }
    );
  }

  // 5. Missing Assignments
  const missingCount =
    snapshot.missing_assignments_count ?? snapshot.missing_assignments;
  const missingRule = activeRules.get('missing_assignments');
  if (
    missingRule &&
    missingCount !== undefined &&
    missingCount >= missingRule.threshold_value
  ) {
    pushDraft(
      'missing_assignments',
      'assignment_reminder',
      `Pending Assignments Reminder — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYou currently have ${missingCount} missing assignment(s) (threshold: ${missingRule.threshold_value}). Please submit them as soon as possible.`,
      {
        missing_assignments_count: missingCount,
        threshold: missingRule.threshold_value,
      }
    );
  }

  // 6. Overdue Fee Reminder
  const overdueDays =
    snapshot.overdue_fee_days ?? snapshot.fee_overdue_days;
  const feeRule = activeRules.get('fee_reminder');
  if (
    feeRule &&
    overdueDays !== undefined &&
    overdueDays >= feeRule.threshold_value
  ) {
    const invoiceLabel = snapshot.invoice_id
      ? ` (Invoice: ${snapshot.invoice_id})`
      : '';
    pushDraft(
      'fee_reminder',
      'fee_reminder',
      `Fee Payment Reminder — ${snapshot.student_name}`,
      `Dear ${snapshot.student_name},\n\nYour fee payment${invoiceLabel} is overdue by ${overdueDays} day(s) (threshold: ${feeRule.threshold_value} days). Please clear the balance at your earliest convenience.`,
      {
        overdue_fee_days: overdueDays,
        threshold: feeRule.threshold_value,
        ...(snapshot.invoice_id ? { invoice_id: snapshot.invoice_id } : {}),
      },
      snapshot.invoice_id
    );
  }

  return drafts;
}