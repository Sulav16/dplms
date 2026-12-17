# Module Document: Management Copilot

- **Module Name:** Management Copilot & Overview
- **Owner:** Sulav Sangroula
- **Reviewer:** Project Supervisor / Team Lead
- **Status:** In Review (Core live in `main`; final integration tests pending)

## 1. Problem Today
Institute owners and admins have to manually check multiple dashboards (student counts, course enrollments, teacher class logs, fees, attendance, and exam results) and manually draft fee reminder messages in English or Nepali.

## 2. AI Solution
A **100% read-only** Management Copilot inside the DPLMS admin dashboard that:
- Answers natural-language questions in **English, Nepali (Devanagari), and Roman Nepali**.
- Fetches exact live counts from Supabase first so the LLM never invents numbers.
- Drafts polite fee reminder messages with placeholders when requested.
- Enforces strict **role access (`admin` / `owner` only)**, **read-only safety**, and **tenant isolation (`institute_id`)**.

## 3. Inputs and Outputs
- **Inputs:** `question` string (`1–1,000` characters) + user context (`institute_id`, `role`).
- **Outputs:** Grounded natural-language reply in the same language/script as the question, `meta.sources` listing queried Supabase tables, or a localized refusal for unauthorized roles, write/delete requests, or cross-institute queries.

## 4. Model / Tools Used and Why
- **Backend:** Python FastAPI (`backend/routers/copilot.py`, `routers/overview.py`) + Supabase PostgreSQL (`core/supabase.py`).
- **AI Model:** Google Gemini (`gemini-3.5-flash-lite` / `gemini-2.5-flash`) via `services/ai_service.py` — chosen for strong Nepali/Roman Nepali support, low latency, and low token cost.
- **Frontend:** React + TypeScript + Tailwind (`CopilotDrawer.tsx`, `Overview.tsx`).

## 5. API Endpoints
- **`GET /api/v1/overview`**
  - **Response:** `{"data": {"students": 1002, "instructors": 8, "courses": 10, "enrollments": 1972}, "meta": {"institute_id": "SULAV", "role": "admin"}}`
- **`POST /api/v1/copilot/ask`**
  - **Roles:** `admin`, `owner` only (`403` for `student`/`instructor`).
  - **Request:** `{"question": "Yo mahina kati naya student join bhaye?"}`
  - **Response:** `{"data": {"answer": "...", "sources": ["profiles", "courses", "enrollments", "teacher_class_logs"]}, "meta": {"institute_id": "SULAV", "role": "admin", "read_only": true}}`

## 6. Demo Screens
- **Overview Dashboard (`Overview.tsx`):** Live KPI cards (`Total Students`, `Total Instructors`, `Total Courses`) scoped by `institute_id`.
- **AI Copilot Drawer (`CopilotDrawer.tsx`):** Floating drawer with quick-ask chips, chat history, copy button, and `Sources:` tag under each reply.

## 7. Cost Estimate (500 MAU Baseline)
- Average prompt + live JSON context: ~1,500–2,000 tokens.
- At ~500 MAU (admin/owner queries ~1,000–2,000/month), estimated Gemini Flash-Lite cost is **< \$2/month**, logged per call in `ai_logs` / `ai_routing_logs`.

## 8. Risks and Limitations
- **Read-only by design:** Cannot directly edit records or send emails/SMS.
- **Pending shared tables:** `fees`, `attendance`, and `exam_results` currently return `"Pending shared table from Karuna"` until those tables are finalized in Supabase.
- **Fee reminder drafts:** Use placeholders (`[student name]`, `[amount]`, `[due date]`) until `fees` is connected.
- **Scale cap:** `get_enrollments_per_course` caps reads at `10,000` rows to prevent timeouts on large institutes.

## 9. Blockers
- Waiting on **Karuna's** `fees`, `attendance`, and `exam_results` tables in Supabase to replace the 3 remaining placeholders.
- Waiting on **Naran's** `core/security.py` merge before running the final 20-question test pass.