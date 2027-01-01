# DPLMS — API Contracts, AI Flow & Scale Notes

> Shared Team Lead technical document covering the integrated multi-tenant DPLMS platform (`https://github.com/Sulav16/dplms`). **Last updated:** January 1, 2027 | **Lead:** Sulav Sangroula (`Sulav16`)

---

## 1. Live Deployment Architecture

| Layer | Host / Provider | URL / Configuration |
| :--- | :--- | :--- |
| Frontend | Vercel Hobby (`frontend/`, Vite) | `https://dplms.vercel.app/#dashboard` (`VITE_API_URL=https://dplms.onrender.com`) |
| Backend | Render Free (`backend/`, FastAPI) | `https://dplms.onrender.com` (`/health`, `/docs`, `/openapi.json`) |
| Database & Auth | Supabase PostgreSQL + Auth + Storage | RLS enabled on security tables; private bucket `security-private` |
| Keep-Alive | UptimeRobot | 5-minute keyword monitor on `GET /health` checking `"ok"` |

**Environment Variables (Render — never committed to Git):**

* `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`
* `GEMINI_API_KEY` (Management Copilot primary streaming + fallback tier)
* `GROQ_API_KEY` (Copilot threshold filtering/fallback + AI Routing & Logs)
* Optional (Alerts & Reminders): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`

---

## 2. Authentication, Multi-Tenancy & RBAC

* **Primary Dashboard Login (`feat/dashboard-auth-gate`, PR #35):** `#dashboard` is gated behind Supabase Auth via Naran's `/api/v1/security/login`, `/me`, and `/logout` endpoints. Session tokens are stored in `sessionStorage` and re-verified on reload via `GET /api/v1/security/me`.
* **Verified Roles (`public.ai_security_memberships`):** `admin`, `teacher`, `student` scoped per `institute_id` (primary demo tenant: `SULAV`).
* **Demo Evaluation Accounts:** `admin@dplms.demo`, `teacher@dplms.demo`, `student@dplms.demo` (1-click quick-fill buttons on `LoginPage.tsx`).
* **Known Hardening Item:** `/api/v1/security/*` enforces the Supabase Bearer JWT server-side via `get_verified_context`. Non-security routers (`/overview`, `/copilot`, etc.) currently read `X-Institute-Id` and `X-User-Role` supplied from the verified login session; migrating them to `get_verified_context` is the next security hardening step.
* **Planned Login Speed Optimization:** `_password_login()` in `backend/routers/security.py` already runs `verify_membership()` and holds `user_id`, `institute_id`, and `role`. Returning those three fields directly from `POST /api/v1/security/login` eliminates the sequential `GET /api/v1/security/me` round-trip (\~30–40% faster login).

---

## 3. API Endpoint Summary

### Core & Health (`backend/main.py`)

| Method | Path | Notes |
| :--- | :--- | :--- |
| `GET`, `HEAD` | `/` | Service banner |
| `GET`, `HEAD` | `/health` | Returns `{"ok": true, "service": "dplms-api"}` (UptimeRobot target) |

### Overview (`backend/routers/overview.py`) — Sulav

| Method | Path | Access | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/overview` | All roles | Aggregated KPI counts; cached 60s in frontend keyed by role |
| `GET` | `/api/v1/overview/details` | `admin`, `owner` (`403` otherwise) | `metric` (`students`, `instructors`, `courses`), `.ilike()` `search`, `limit` (50), `offset` |

### Management Copilot (`backend/routers/copilot.py`) — Sulav

| Method | Path | Access | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/copilot/ask` | `admin`, `owner` | Standard read-only Q&A with 4-turn `history` |
| `POST` | `/api/v1/copilot/ask-stream` | `admin`, `owner` | SSE token-by-token streaming (`sources`, `chunk`, `error`, `done`) |

### AI Security & Tenant Isolation (`backend/routers/security.py`) — Naran (PR #32)

| Method | Path | Notes |
| :--- | :--- | :--- |
| `POST` | `/api/v1/security/login` | Supabase Auth password login + active membership verification |
| `POST` | `/api/v1/security/logout` | Revokes session (`204 No Content`) |
| `GET` | `/api/v1/security/me` | Verified `user_id`, `institute_id`, `role` |
| `GET` | `/api/v1/security/permissions` | Scoped permissions for caller |
| `POST` | `/api/v1/security/files/{file_id}/access` | Issues short-lived private file grant |
| `GET` | `/api/v1/security/files/{file_id}/download` | Requires `Authorization: Bearer` + `X-File-Access` |
| `POST` | `/api/v1/security/documents/inspect` | Prompt-injection / untrusted document inspection (256 KiB cap) |
| `GET` | `/api/v1/security/events` | Tenant-scoped `security_audit_events` log |

### AI Routing, Caching & Memory (`backend/routers/ai_routing.py`) — Bijay (PR #16, PR #38)

| Method | Path | Notes |
| :--- | :--- | :--- |
| `POST` | `/ai/chat/stream` | End-to-end SSE streaming with `AbortController` stop, partial billing (`status='aborted'`), 24h tenant cache, 8-message sliding-window memory, and daily quota |

### Alerts & Reminders (`backend/routers/alerts_reminders.py`) — Karuna (PR #4, #6, #34)

* Manages alert rules, draft approval queue, alert history, and optional email/SMS delivery via stdlib `backend/services/notifications.py` (fails gracefully when SMTP/Twilio env vars are unset).

### Teacher Studio — Kshitiz (PR #12)

* Generates teacher lesson/quiz materials using the shared backend API URL (`VITE_API_URL`).

### Student Risk Prediction — Suraj

* Deferred; placeholder UI remains on `main`.

---

## 4. Dual-AI Management Copilot Flow

1. **Context Fetch:** FastAPI validates role/institute and queries live Supabase tables (`students`/profiles, `courses`, `fees`, `attendance`, `exam_results`, `alerts`).
2. **Threshold Questions (Numeric Filters):** When `_needs_threshold_filter()` detects a numeric condition (e.g., *"attendance below 70%"* or *"overdue fees over Rs. 10,000"*), **Groq** (`GROQ_FAST` / `openai/gpt-oss-20b`) runs the fast filter extraction in parallel with data collection.
3. **Primary Answer Generation (Streaming):** **Gemini** (`gemini-3.5-flash-lite`, `ThinkingLevel.MINIMAL`) streams tokens directly via `generate_content_stream()` in English, Nepali Devanagari, or Roman Nepali with strict current-turn language locking.
4. **Automatic Fallback:** If Gemini fails before emitting any text (e.g., free-tier `503`/`504`), Copilot falls back to Bijay's shared `ask_ai()` router (Groq).
5. **Async Telemetry:** Every request logs `model`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `response_time_ms`, and `status` to `ai_logs` on a background daemon thread so streaming latency is unaffected.

---

## 5. Live Supabase Telemetry Snapshot (Jan 1, 2027)

### `public.ai_logs` — 430 Total Calls (`394` success · `36` error · `$0.503678` est. total cost)

| Model | Status | Calls | Avg Latency (ms) | Total Est. Cost (USD) |
| :--- | :--- | ---: | ---: | ---: |
| `gemini-3.5-flash-lite` | `success` | 197 | 4,665 | `$0.357190` |
| `groq:openai/gpt-oss-20b` | `success` | 129 | 2,388 | `$0.033020` |
| `gemini:gemini-3.5-flash-lite` | `success` | 61 | 3,570 | `$0.088137` |
| `gemini-3.5-flash-lite` | `error` | 29 | 12,702 | `$0.000000` |
| `groq:openai/gpt-oss-20b` | `error` | 4 | 1,446 | `$0.000480` |
| `groq:openai/gpt-oss-120b` | `success` | 3 | 31,079 | `$0.004626` |
| `gemini:gemini-3.5-flash` | `success` | 2 | 11,996 | `$0.009519` |
| `gemini:gemini-3.6-flash` | `error` | 1 | 2,809 | `$0.000013` |
| `gemini:gemini-3.6-flash` | `success` | 1 | 13,357 | `$0.004409` |
| `invalid-model-for-testing` | `error` | 1 | 672 | `$0.000000` |
| `gemini-3.5-flash` | `success` | 1 | 8,070 | `$0.005585` |
| `groq:openai/gpt-oss-120b` | `error` | 1 | 5,387 | `$0.000699` |

### `public.ai_routing_logs` — 59 Total Calls

| Status | Calls | Avg Latency (ms) |
| :--- | ---: | ---: |
| `success` | 35 | 4,021 |
| `fallback_success` | 9 | 16,613 |
| `cache_hit` | 7 | 1,381 |
| `aborted` | 4 | 3,151 |
| `error` | 2 | 688 |
| `quota_exceeded` | 1 | 1,888 |
| `rejected_input` | 1 | 0 |

### `SULAV` Demo Seed Baseline

| Metric | Value |
| :--- | :--- |
| Students | `1,002` |
| Instructors / Admins | `8` instructors / `1` admin |
| Courses / Enrollments | `10` courses / `1,972` enrollments |
| Fee Records | `20` (`total_due: 300,000`, `total_paid: 125,000`, `total_balance: 175,000`; `7` overdue) |
| Attendance Records | `60` (`80.0%` avg; `12` at `66.7%`) |
| Exam Results | `20` (`Midterm Exam 2026`, `67.6%` avg) |
| Alert Rules / Alerts | `6` rules / `5` alerts |

---

## 6. Scaling & Reliability Notes

* **Frontend Caching:** `Overview.tsx` caches KPI responses in memory for 60 seconds keyed by role (`OVERVIEW_CACHE_TTL_MS = 60_000`), avoiding repeat Supabase hits during tab switching.
* **Topbar Global Search (`feat/topbar-global-search`, PR #36):** Debounced 300ms Admin-only search across `students`, `instructors`, and `courses` (`limit=5` per group); skipped for Teachers/Students to prevent `403` bursts.
* **Provider Resilience:** Cross-provider fallback (Gemini ↔ Groq) plus streaming abort billing (`status='aborted'`) prevents wasted tokens and demo-blocking `503`/`504` errors (`9` `fallback_success` and `4` `aborted` events verified live in `ai_routing_logs`).
* **Free-Tier Considerations:** Render Free sleeps after inactivity (\~50s cold start), mitigated by UptimeRobot 5-minute `/health` pings; moving to an always-on instance removes cold starts completely.
* **Multi-Tenant Proof:** Every query, cache entry, and RLS policy isolates by `institute_id`. Adding a second membership row in `ai_security_memberships` with a different `institute_id` isolates reads and triggers `403 TENANT_DENIED` audit events on cross-tenant access.
* **Verification Baseline:** Copilot `20/20 Pass` (multilingual), AI Routing `13/13 Pass`, `tsc -b && vite build` green, Python `py_compile` clean across all active routers.