# Alerts & Reminders Module

## Overview

The Alerts & Reminders module provides a comprehensive system for managing academic warnings, fee reminders, and other notifications to students and their guardians. The module is organized into three main tabs:

- **Approval Queue** - Pending drafts awaiting review
- **Threshold Rules** - Configuration for alert triggers
- **Sent & History** - View historical alerts and send bulk emails

## Components

### AlertHistoryTable.tsx

Displays historical sent and dismissed alerts with search and bulk email capabilities.

**Features:**
- Search by student name, email, or phone number
- Bulk email sending for filtered results
- Per-row email button for individual student alerts
- Shows student count summary when search is active

**Props:**
- `items: AlertReminderDraft[]` - Array of historical alerts to display
- `onSendBulkEmail?: (items: AlertReminderDraft[]) => void` - Callback for sending bulk emails
- `isSendingBulk?: boolean` - Loading state for bulk email button
- `onBulkEmailComplete?: () => void` - Callback after bulk email completes

### DraftApprovalQueue.tsx

Shows pending alert drafts awaiting approval with selection and bulk operations.

**Features:**
- Individual draft editing with AI refinement
- Select/deselect individual drafts
- Select all functionality
- Bulk email sending for selected drafts
- Approve & send or Dismiss actions per draft

**Props:**
- `drafts: AlertReminderDraft[]` - Array of pending drafts
- `onRefresh: () => Promise<void>` - Refresh callback
- `selectedItems?: AlertReminderDraft[]` - Currently selected drafts (controlled mode)
- `onSelectChange?: (selected: AlertReminderDraft[]) => void` - Selection change callback
- `showBulkActions?: boolean` - Show bulk action bar

### RulesConfigPanel.tsx

Configures alert threshold rules and can create new rules.

**Features:**
- Organized into Active and Paused sections
- Toggle rule active/paused status
- Adjust threshold values
- Optional create rule button

**Props:**
- `rules: AlertRule[]` - Array of rules to configure
- `onRefresh: () => Promise<void>` - Refresh callback
- `showCreateRule?: boolean` - Show create rule button
- `onCreateRule?: (rule: Partial<AlertRule>) => Promise<void>` - Create rule callback

## Services

### alertsService.ts

**Functions:**
- `fetchAlertRules(instituteId?)` - Fetch all alert rules
- `updateAlertRule(id, updates, instituteId?)` - Update a rule's threshold or active status
- `fetchAlerts(instituteId?)` - Fetch all alerts and drafts
- `generateDeduplicatedDrafts(snapshots, rules, instituteId?)` - Generate unique drafts from student metrics
- `updateDraftContent(id, subject, draft_body, instituteId?)` - Edit draft content
- `approveAndSendDraft(id, instituteId?)` - Approve and send a draft
- `rejectDraft(id, instituteId?)` - Reject/dismiss a draft
- `sendBulkEmails(drafts, instituteId?)` - Send consolidated emails for multiple drafts

## API Endpoints

The module communicates with the backend at `/api/v1/alerts-reminders/`:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/rules` | GET | Fetch all alert rules |
| `/rules/{id}` | PATCH | Update rule threshold or status |
| `/alerts` | GET | Fetch all alerts |
| `/alerts/generate` | POST | Generate drafts from student metrics |
| `/alerts/{id}` | PATCH | Update draft content |
| `/alerts/{id}/approve` | POST | Approve and send draft |
| `/alerts/{id}/reject` | POST | Reject/dismiss draft |
| `/emails/bulk` | POST | Send consolidated bulk emails |

## Types

### RuleType
- `low_attendance` - Attendance below threshold
- `consecutive_absence` - Multiple consecutive absences
- `low_marks` - Assessment scores below threshold
- `declining_marks` - Significant drop in marks
- `missing_assignments` - Unsubmitted assignments count
- `fee_reminder` - Overdue fee payments

### AlertCategory
- `academic_warning` - Academic-related alerts
- `fee_reminder` - Fee/payment related alerts

### AlertStatus
- `pending` - Awaiting approval
- `approved` - Approved but not yet sent
- `sent` - Successfully sent
- `rejected` - Dismissed by user

## Usage Example

```tsx
import AlertsReminders from './modules/alerts-reminders';

// In your page
<AlertsReminders />
```

## Styling

The module uses Tailwind CSS with custom design tokens defined in `index.css`:
- `--color-page`: #F8FAFC (background)
- `--color-line`: #E5E7EB (borders)
- `--color-brand`: #0E6B47 (accent color)
- `--color-brand-dark`: #0A5538 (dark accent)
- `--color-brand-soft`: #E7F3EC (soft accent)

## Owner

Karuna