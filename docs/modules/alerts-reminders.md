# Alerts & Reminders

**Owner:** Karuna  
**Status:** Implemented as a draft and approval workflow; external delivery is not wired up.

Base path: `/api/v1/alerts-reminders`. Requests use the application context dependency and the frontend currently sends `X-Institute-Id` and `X-User-Role` headers (defaults: `SULAV` and `admin`). Responses below are representative; database-backed endpoints return the stored row or rows.

## API endpoints

### `GET /rules`
Lists threshold rules for the active institute.

Sample response:
```json
[
  {
    "id": "rule-uuid",
    "institute_id": "SULAV",
    "rule_type": "low_attendance",
    "threshold_value": 75,
    "is_active": true
  }
]
```

### `PATCH /rules/{rule_id}`
Updates a rule threshold and active flag.

Sample request:
```json
{"threshold_value": 80, "is_active": true}
```

Sample response:
```json
{"id":"rule-uuid","rule_type":"low_attendance","threshold_value":80,"is_active":true,"institute_id":"SULAV"}
```

### `GET /alerts`
Lists alert and fee reminder drafts for the active institute, newest first.

Sample response:
```json
[
  {
    "id": "alert-uuid",
    "student_id": "student-uuid",
    "student_name": "Asha Rai",
    "category": "academic_warning",
    "rule_type": "low_attendance",
    "dedup_key": "low_attendance:student-uuid:2026-12",
    "subject": "Attendance concern",
    "draft_body": "Please contact the school to discuss attendance.",
    "status": "pending"
  }
]
```

### `POST /alerts/generate`
Creates drafts with duplicate keys ignored. `category` must be `academic_warning` or `fee_reminder`.

Sample request:
```json
{
  "drafts": [
    {
      "student_id": "student-uuid",
      "student_name": "Asha Rai",
      "category": "fee_reminder",
      "rule_type": "fee_reminder",
      "dedup_key": "fee_reminder:student-uuid:invoice-42",
      "trigger_context": {"overdue_fee_days": 14},
      "recipient_email": "parent@example.com",
      "recipient_phone": null,
      "subject": "Fee payment reminder",
      "draft_body": "Please review the overdue fee balance.",
      "institute_id": "SULAV"
    }
  ]
}
```

The backend assigns the institute from the request context. Sample response: `{"inserted":1}`. An empty list returns `{"inserted":0}`.

### `PATCH /alerts/{alert_id}`
Edits a draft's subject and body.

Sample request:
```json
{"subject":"Updated reminder","draft_body":"Please contact the office about this reminder."}
```

Sample response:
```json
{"id":"alert-uuid","subject":"Updated reminder","draft_body":"Please contact the office about this reminder.","status":"pending"}
```

### `POST /alerts/{alert_id}/approve`
Processes a pending draft as approved/sent in the database and records approval/send timestamps and approver when available. No request body.

Sample response:
```json
{"id":"alert-uuid","status":"sent","approved_at":"2026-12-18T08:00:00+00:00","sent_at":"2026-12-18T08:00:00+00:00"}
```

### `POST /alerts/{alert_id}/reject`
Marks a pending draft rejected. No request body.

Sample response:
```json
{"id":"alert-uuid","status":"rejected"}
```

### `POST /ai/refine`
Applies a tone-specific subject prefix. Supported tones: `empathetic`, `formal`, and `urgent`; default is `empathetic`.

Sample request:
```json
{
  "alert_id":"alert-uuid",
  "student_name":"Asha Rai",
  "category":"academic_warning",
  "rule_type":"low_attendance",
  "trigger_context":{"attendance_pct":62},
  "current_subject":"Attendance concern",
  "current_body":"Please contact the school.",
  "tone":"empathetic"
}
```

Sample response:
```json
{"subject":"Warm & Supportive Notice — Attendance concern","draft_body":"Please contact the school.","tokens_used":0,"cost_usd":0.0}
```

## Model and estimated cost

No language model is called by this module today. Refinement is deterministic: it prefixes the subject according to the selected tone and leaves the body unchanged. Estimated model cost is **$0 per request**; the endpoint logs zero tokens and zero cost to `ai_logs` when logging succeeds.

## Known limitations and status

- Draft generation evaluates student metric snapshots in the frontend and submits the resulting rows; there is no backend scheduler or automatic snapshot collection in this router.
- Approval marks a record `sent`, but there is no email, SMS, or other delivery integration here. `sent_at` records the state transition, not confirmed delivery.
- Tone refinement is not generative AI despite the endpoint name; it does not rewrite the message body.
- Rule and draft persistence depends on the configured Supabase tables and institute-scoped request context.
- Implemented endpoints: list/update rules, list/generate/edit drafts, approve/reject drafts, and tone-prefix refinement. No module-specific test count or test results are recorded here.
