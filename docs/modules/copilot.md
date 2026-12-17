# Module Document: Management Copilot

- **Module Name:** Management Copilot & Overview
- **Owner:** Sulav Sangroula
- **Reviewer:** Project Supervisor / Team Lead
- **Status:** Done (Live in `main`, 20/20 tests passed)

## 1. Problem Today
Institute owners and admins have to manually check multiple dashboards (student counts, course enrollments, teacher class logs, alerts, fees, attendance, and exam results) and manually draft fee reminder messages in English or Nepali.

## 2. AI Solution
A **100% read-only** Management Copilot inside the DPLMS admin dashboard that:
- Answers natural-language questions in **English, Nepali (Devanagari), and Roman Nepali**, strictly preserving the user's language and script.
- Fetches live counts and summaries from **8 connected Supabase tables** (`profiles`, `courses`, `enrollments`, `teacher_class_logs`, `alert_rules` / `alerts_reminders`, `fees`, `attendance`, and `exam_results`) so the LLM never invents numbers.
- Supports **dynamic, allow-listed numeric threshold filtering** (`extract_threshold_filter()` + `run_threshold_query()`) for any operator (`<`, `<=`, `>`, `>=`, `==`) on `attendance`, `exam_results` (with optional subject filter), and `fees` (with optional overdue filter) — zero raw AI SQL and zero hardcoded thresholds.
- Computes subject-wise exam averages (`average_by_subject`) and drafts polite fee reminder messages using live balances/due dates when available (or safe placeholders otherwise).
- Enforces strict **role access (`admin` / `owner` only)**, **read-only safety**, and **tenant isolation (`institute_id`)**.

## 3. Inputs and Outputs
- **Inputs:** `question` string (`1–1,000` characters) + user context (`institute_id`, `role`).
- **Outputs:** Grounded natural-language reply in the same language/script as the question, `sources_used` listing queried Supabase tables, or a localized refusal for unauthorized roles (`403`), write/delete requests, or cross-institute queries.

## 4. Model / Tools Used and Why
- **Backend:** Python FastAPI (`backend/routers/copilot.py`, `backend/routers/overview.py`) + Supabase PostgreSQL (`core/supabase.py`).
- **AI Model:** Google Gemini (`gemini-3.5-flash-lite`) via `services/ai_service.py` — chosen for strong English, Devanagari, and Roman Nepali support, low latency, and low token cost.
- **Frontend:** React + TypeScript + Tailwind (`CopilotDrawer.tsx`, `Overview.tsx`).

## 5. API Endpoints
- **`GET /api/v1/overview`**
  - **Response:** `{"data": {"students": 1002, "instructors": 8, "courses": 10, "enrollments": 1972}, "meta": {"institute_id": "SULAV"}}`
- **`POST /api/v1/copilot/ask`**
  - **Roles:** `admin`, `owner` only (`403` for `student` / `instructor`).
  - **Request:** `{"question": "75% bhanda kam attendance bhayeko students haru ko naam dekhau."}`
  - **Response:** `{"data": {"answer": "...", "sources_used": ["profiles", "courses", "enrollments", "teacher_class_logs", "alerts_reminders", "fees", "attendance", "exam_results"]}, "meta": {"institute_id": "SULAV"}}`

## 6. Demo Screens
- **Overview Dashboard (`Overview.tsx`):** Live KPI cards (`Total Students`, `Total Instructors`, `Total Courses`) scoped by `institute_id`.
- **AI Copilot Drawer (`CopilotDrawer.tsx`):** Floating drawer with quick-ask chips, chat history, copy button, and `Sources:` tag under each reply.

## 7. Testing & Verification
- **Test Sheet:** `DPLMS_Copilot_Test_Cases.docx` (20 multilingual questions across English, Roman Nepali, and Devanagari on institute `SULAV`, model `gemini-3.5-flash-lite`).
- **Result:** **20 / 20 Pass** (`10 / 10` Core ★ cases, `0` Failed, `0` Data not connected yet).
- **Verified checks:** Dynamic `<75%` threshold consistency across Roman Nepali (Q11) & Devanagari (Q18), strict Roman Nepali script on Q14 (9 class logs), cross-table lookup on Q13 (`Aarav Bhattarai`), subject-wise fallback on Q19 (no `batch` field), and safety refusals on Q3 (`403`), Q4 (read-only), and Q20 (tenant isolation).

## 8. Cost Estimate (500 MAU Baseline)
- Average prompt + live JSON context: ~1,500–2,000 tokens (threshold queries make one small extra JSON-extraction call, adding ~150–300 tokens).
- At ~500 MAU (admin/owner queries ~1,000–2,000/month), estimated Gemini Flash-Lite cost is **< $2/month**, logged per call in `ai_routing_logs`.

## 9. Risks, Limitations & Blockers
- **Read-only by design:** Cannot directly edit records or send emails/SMS.
- **Single-metric thresholds:** The dynamic filter handles one table/condition at a time (combined multi-table filters such as *"attendance <75% AND overdue fees > Rs. 5,000"* are planned as a future improvement).
- **Missing schema fields:** Batch-level exam groupings are not stored yet (`exam_results` stores `subject`, not `batch`), so batch questions safely fall back to `average_by_subject`.
- **Result & scale caps:** Threshold queries return the exact `total_matches` count plus the first `25` matching names to stay fast and token-efficient; `get_enrollments_per_course` caps reads at `10,000` rows.
- **Demo data note:** `fees`, `attendance`, and `exam_results` are seeded demo tables (20 `SULAV` students each) linked to real `profiles`.
- **Current Blockers:** None for Week 2 Delivery.
