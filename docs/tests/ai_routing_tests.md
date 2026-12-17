# AI Routing, Caching & Conversation Memory — Manual Verification Report

* **Module:** AI Routing, Caching & Memory (`backend/routers/ai_routing.py`, `backend/services/ai_service.py`, `frontend/src/modules/ai-routing-memory/`)
* **Branch:** `feature/bijay-ai-routing-memory-caching`
* **Owner:** Bijay Kandangwa
* **Date:** 2026-12-17
* **Test Method:** End-to-end manual testing via Vite/React UI (`http://localhost:5173`), FastAPI (`http://localhost:8000`), and Supabase Table Editor / SQL Editor
* **Final Result:** **13 / 13 PASSED** (1 initial defect found in TC-04, fixed in PostgreSQL schema, and re-verified PASS)

---

## Test Results

| ID | Category | Test Case | Steps Executed | Expected Behavior | Observed Result (UI + Supabase) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Routing & Memory | Simple tier routing + Turn 1 auto-thread | Clicked **New Chat**, sent `"What is DNS?"` with 24h cache enabled (`SULAV` / `demo-user` / `admin`). | Classified `simple`, routed to `groq:openai/gpt-oss-20b`, auto-created thread, saved 2 messages, cached reply, and logged `success`. | UI displayed `simple` + `groq:openai/gpt-oss-20b` telemetry and sidebar thread. Supabase saved `ai_conversations` row, 2 `ai_messages` rows, `ai_response_cache` row (`75 in / 640 out`), and `ai_routing_logs` row (hash `645eaccb715d6aff48e82920`, `$0.000243`, `2804 ms`, `status = success`). | **PASS** |
| **TC-02** | Routing & UI | Complex tier routing + Markdown table | Clicked **New Chat**, ran `"Compare SQL and NoSQL databases in a short table."` | Classified `complex`, routed to Level 2 model, and rendered a formatted GFM table. | Routed to `gemini:gemini-3.5-flash` (hash `f07b847a7afc12cc2c30e0ef`), logged `tier = complex` in `ai_routing_logs`, and rendered clean Markdown table in UI. | **PASS** |
| **TC-03** | Routing | Hard tier classification | Sent `"Explain distributed system design to prevent deadlock and race condition in 3 bullets."` | Classified `hard`, routed to Level 3 model (`gemini:gemini-3.6-flash`). | UI badge showed `hard` + `gemini:gemini-3.6-flash` (`13357 ms`, `949 in / 986 out`, `$0.0044`); verified matching row in `ai_routing_logs`. | **PASS** |
| **TC-04** | Caching | 24h tenant-scoped cache hit (`$0.00`, no quota charge) | Clicked **New Chat**, resent exact standalone DNS prompt within 24h under same `(institute_id, mode)`. | Serve cached reply at `$0.00` without incrementing daily quota, increment `hit_count`, and log `cache_hit = true` / `status = cache_hit`. | **Initial run: FAIL** — `ai_response_cache.hit_count` incremented (`0 -> 1` on `75 in / 1288 out` row), but `ai_routing_logs` silently dropped the row due to missing `'cache_hit'` in `ai_routing_logs_status_check`. **After SQL constraint fix:** re-test logged `cache_hit = true`, `status = cache_hit`, `$0.00`, and unchanged quota. | **PASS** *(after fix)* |
| **TC-05** | Caching | Dynamic prompt cache bypass | Clicked **New Chat**, ran `"Give me 3 random MCQ quiz questions on DBMS."` twice on separate fresh threads. | `NON_CACHEABLE_HINTS` (`random`, `mcq`, `quiz`) skips cache read/write on both runs. | Neither run showed the **Cached** badge; no row stored in `ai_response_cache`; both `ai_routing_logs` entries showed `cache_hit = false`. | **PASS** |
| **TC-06** | Memory & Caching | Turn 2+ follow-up memory injection & cache bypass | Opened existing `"What is DNS?"` thread and sent follow-up turns. | Inject prior turns via `_load_sliding_window()`, scale `tokens_in`, and bypass response cache (`has_history = True`) to protect conversational context. | Reply retained DNS context, `tokens_in` scaled (up to `1306 in / 526 out`, `$0.000411`, `2287 ms`), `ai_messages` appended turns under the same `conversation_id`, and `cache_hit` stayed `false`. | **PASS** |
| **TC-07** | Memory | 8-message sliding window boundary (>4 turns) | Continued the same thread past 4 turns (5+ turns / 10+ messages). | Keep all turns stored in `ai_messages`, cap LLM context to the latest 8 messages (`<= 2,000` est. input tokens), and display UI boundary divider. | UI rendered amber divider (`Older turns stay saved · Below is the active 8-message AI window`) above the latest 8 messages while all turns remained saved in `ai_messages`. | **PASS** |
| **TC-08** | Memory | Full conversation history reload | Refreshed browser (`F5`) and selected the 5-turn thread from the sidebar. | `GET /ai/conversations/{id}/messages` reloads full chronological history including turns older than the 8-message window. | All stored messages reloaded in chronological order with the sliding-window divider preserved. | **PASS** |
| **TC-09** | Memory & DB | Thread deletion & cascade cleanup | Clicked trash icon on a test thread and confirmed deletion. | Delete row from `ai_conversations` and cascade-delete its `ai_messages` rows while retaining `ai_routing_logs` and `ai_response_cache`. | Thread vanished from sidebar and `ai_conversations`; associated `ai_messages` rows deleted via `ON DELETE CASCADE`; telemetry and cache tables remained intact. | **PASS** |
| **TC-10** | Security & RBAC | Per-user/tenant isolation + admin-only settings (`403`) | Switched header identity from `demo-user` (`admin`) to `user-2` (`student`) and opened **Routing Logs**. | Hide `demo-user` threads from `user-2`, block `GET /ai/settings` with `403`, and restore full access on switching back to `admin`. | Sidebar isolated to `user-2`, **Routing Logs** displayed `403` settings restriction notice for `student`, and switching back to `demo-user` / `admin` restored threads and settings. | **PASS** |
| **TC-11** | Guardrails | Oversized prompt rejection (`400`) | Submitted a prompt exceeding `8,000` chars (`> 2,000` estimated tokens) in **New Chat**. | Reject with HTTP `400`, keep user draft in textarea, and log `status = rejected_input` at `$0.00`. | UI showed `400` validation banner without clearing input; `ai_routing_logs` recorded `status = rejected_input`, `tokens_out = 0`, `cost_usd = 0`. | **PASS** |
| **TC-12** | Quota | Daily quota limit enforcement (`429`) | Temporarily lowered `daily_limit` in `ai_institute_settings` to match current usage, sent a non-cached prompt, then restored `daily_limit = 50`. | Block non-cached call with HTTP `429` and log `status = quota_exceeded`. | UI displayed `429` quota banner and `ai_routing_logs` recorded `status = quota_exceeded`; normal routing resumed after restoring `daily_limit = 50`. | **PASS** |
| **TC-13** | Resilience | Cross-provider automatic fallback | Observed primary provider failure during live routing on `2026-12-17 02:21–02:23 UTC`. | Catch primary error, step to next chain candidate (`gemini:gemini-3.5-flash-lite`), and log `fallback_used = true` + `status = fallback_success`. | Verified in `ai_routing_logs` & `ai_response_cache`: fell back cleanly to `gemini:gemini-3.5-flash-lite` (`6 in / 458 out`, `$0.001147`, `3216 ms`, `fallback_used = true`, `status = fallback_success`). | **PASS** |

---

## Defect Found & Resolved During Testing

* **Issue (TC-04):** Repeating a standalone prompt incremented `hit_count` in `ai_response_cache` and returned a cached reply, but no `cache_hit = true` row appeared in `ai_routing_logs`.
* **Root Cause:** The original `ai_routing_logs` `CHECK` constraint only permitted `'success'`, `'fallback_success'`, `'quota_exceeded'`, `'rejected_input'`, and `'error'`. Inserts with `'cache_hit'` (and `'token_limit_exceeded'`) were rejected by PostgreSQL and caught non-fatally inside `_log_routing_event()`.
* **Fix Applied in Supabase (and SQL migration):**

```sql
ALTER TABLE public.ai_routing_logs
DROP CONSTRAINT IF EXISTS ai_routing_logs_status_check;

ALTER TABLE public.ai_routing_logs
ADD CONSTRAINT ai_routing_logs_status_check
CHECK (status IN (
    'success',
    'fallback_success',
    'cache_hit',
    'quota_exceeded',
    'rejected_input',
    'token_limit_exceeded',
    'error'
));