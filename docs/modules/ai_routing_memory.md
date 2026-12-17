# Section 9: AI Routing, Caching & Conversation Memory Module

- **Module Path (Backend):** `backend/routers/ai_routing.py`, `backend/services/ai_service.py`
- **Module Path (Frontend):** `frontend/src/modules/ai-routing-memory/`
- **Database Schema:** `docs/sql/ai_routing.sql`
- **Verification Report:** `docs/tests/ai_routing_tests.md`
- **Branch:** `feature/bijay-ai-routing-memory-caching`
- **Base API Prefix:** `/ai`

---

## 1. Overview & Architecture

The **AI Routing, Caching & Conversation Memory** module provides a multi-tenant AI chat layer for DPLMS built on FastAPI, Supabase (PostgreSQL), and React. It optimizes inference cost and reliability through three core mechanisms:

1. **Tiered Multi-Provider Routing:** Classifies incoming prompts into `simple`, `complex`, and `hard` complexity tiers and dispatches them across **Groq** and **Gemini** models using institute-level routing modes (`cost_saver`, `balanced`, `quality`) with automatic cross-provider fallback.
2. **24-Hour Tenant-Scoped Response Cache:** Caches standalone Turn 1 queries (`<= 300` characters) keyed by `(institute_id, mode, prompt_hash)` in `ai_response_cache` so repeated questions return in `$0.00` without consuming user quota.
3. **Persistent Conversation Memory (8-Message Sliding Window):** Stores complete conversation threads in `ai_conversations` and `ai_messages` (`ON DELETE CASCADE`) while injecting only the **latest 8 messages** into the LLM prompt context to bound input token growth.

### Backward Compatibility
All legacy utilities in `backend/services/ai_service.py` (`ask_ai()`, `_get_client()`, `_log_call()`, and existing model constants) are preserved untouched so other DPLMS modules continue operating without breaking changes.

---

## 2. API Endpoints

### Common Request Headers (Demo Identity Mode)
All `/ai/*` endpoints accept the following request headers:

| Header | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `x-institute-id` | `string` | No | `SULAV` | Tenant / institute identifier for scoping settings, cache, logs, and threads. |
| `x-user-id` | `string` | No | `demo-user` | User identifier for thread ownership and per-user daily quota enforcement. |
| `x-user-role` | `string` | No | `admin` | Caller role (e.g., `admin`, `owner`, `student`). Admin routes reject non-admin roles with `HTTP 403`. |

### Endpoint Summary

| Method | Path | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/ai/chat` | Authenticated user | Send a prompt with routing, caching, quota checks, and optional thread memory. |
| `GET` | `/ai/logs` | Admin / Owner | Retrieve tenant-scoped routing telemetry and cost logs. |
| `GET` | `/ai/settings` | Admin / Owner | Fetch institute daily quota limit, routing mode, and current user daily usage. |
| `POST` | `/ai/conversations` | Authenticated user | Create a new conversation thread. |
| `GET` | `/ai/conversations` | Authenticated user | List the caller's conversation threads within the institute. |
| `GET` | `/ai/conversations/{conversation_id}/messages` | Thread owner | Fetch persisted message history for a specific conversation thread. |
| `DELETE` | `/ai/conversations/{conversation_id}` | Thread owner | Delete a conversation thread and cascade-delete all associated messages. |

---

### 2.1 `POST /ai/chat`
Routes a user prompt through guardrails, quota checks, cache lookup, tiered model execution (with fallback), message persistence, and telemetry logging.

**Request Body (`application/json`):**
```json
{
  "prompt": "What is an API?",
  "feature": "ai_routing",
  "use_cache": true,
  "conversation_id": null
}
```

| Field | Type | Required | Default | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `prompt` | `string` | Yes | — | User prompt text. Max `8,000` characters (`~2,000` tokens); oversized input returns `HTTP 400`. |
| `feature` | `string` | No | `"ai_routing"` | Feature tag recorded in `ai_routing_logs` and `ai_conversations`. |
| `use_cache` | `boolean` | No | `true` | Enables 24h cache lookup on eligible Turn 1 prompts. |
| `conversation_id` | `integer \| null` | No | `null` | Pass `null` (or omit) to start a new thread; pass an existing ID to continue a conversation. |

**Response (`200 OK`):**
```json
{
  "reply": "It looks like your message got cut off! ...",
  "conversation_id": 15,
  "institute_id": "SULAV",
  "user_id": "demo-user",
  "role": "admin",
  "mode": "balanced",
  "tier": "simple",
  "provider": "gemini",
  "model": "gemini:gemini-3.5-flash-lite",
  "reason": "Level 1: short factual or conversational query [mode=balanced, cache_hit]",
  "cache_hit": true,
  "fallback_used": false,
  "truncated": false,
  "tokens_in": 0,
  "tokens_out": 0,
  "cost_usd": 0,
  "latency_ms": 2456,
  "quota_used": 20,
  "quota_limit": 50
}
```

**Error Responses:**
- `400 Bad Request` — Empty prompt or prompt exceeds `8,000` characters (`~2,000` tokens).
- `404 Not Found` — Supplied `conversation_id` does not exist or belongs to another `(institute_id, user_id)`.
- `429 Too Many Requests` — User has reached the institute's `daily_limit` for live requests.
- `500 / 502` — All primary and fallback providers failed.

---

### 2.2 `GET /ai/logs`
Returns recent routing, cost, latency, fallback, and cache-hit events for the institute.

**Query Parameters:**

| Parameter | Type | Default | Constraints | Description |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `integer` | `50` | `1 <= limit <= 200` | Maximum number of log entries to return. |
| `user_id` | `string \| null` | `null` | Optional | Filter logs to a specific `user_id`. |

**Response (`200 OK`):**
```json
{
  "institute_id": "SULAV",
  "role": "admin",
  "count": 34,
  "logs": [
    {
      "id": 37,
      "institute_id": "SULAV",
      "user_id": "demo-user",
      "feature": "ai_routing",
      "prompt_hash": "473287f8298dba7163a89790",
      "tier": "simple",
      "model": "gemini:gemini-3.5-flash-lite",
      "reason": "Level 1: short factual or conversational query [mode=balanced, cache_hit]",
      "cache_hit": true,
      "fallback_used": false,
      "status": "cache_hit",
      "tokens_in": 0,
      "tokens_out": 0,
      "cost_usd": 0,
      "latency_ms": 2456,
      "created_at": "2026-12-17T08:14:31.908784+00:00"
    }
  ]
}
```

---

### 2.3 `GET /ai/settings`
Returns the institute's routing mode, daily request quota, and the caller's live quota usage for the current day. Requires `admin` or `owner` role (`HTTP 403` otherwise).

**Query Parameters:** None.

**Response (`200 OK`):**
```json
{
  "institute_id": "SULAV",
  "daily_limit": 50,
  "mode": "balanced",
  "user_id": "demo-user",
  "quota_used_today": 20
}
```

---

### 2.4 `POST /ai/conversations`
Creates an empty conversation thread scoped to `(institute_id, user_id)`.

**Request Body (`application/json`):**
```json
{
  "title": "Exam Prep Notes",
  "feature": "ai_routing"
}
```

**Response (`200 OK`):**
```json
{
  "conversation": {
    "id": 16,
    "institute_id": "SULAV",
    "user_id": "demo-user",
    "feature": "ai_routing",
    "title": "Exam Prep Notes",
    "created_at": "2026-12-17T08:23:57.725593+00:00",
    "updated_at": "2026-12-17T08:23:57.725593+00:00"
  }
}
```

---

### 2.5 `GET /ai/conversations`
Lists conversation threads owned by the caller within the current institute, ordered by most recently updated.

**Query Parameters:**

| Parameter | Type | Default | Constraints | Description |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `integer` | `30` | `1 <= limit <= 100` | Maximum number of threads to return. |

**Response (`200 OK`):**
```json
{
  "institute_id": "SULAV",
  "user_id": "demo-user",
  "count": 10,
  "conversations": [
    {
      "id": 16,
      "institute_id": "SULAV",
      "user_id": "demo-user",
      "feature": "ai_routing",
      "title": "string",
      "created_at": "2026-12-17T08:23:57.725593+00:00",
      "updated_at": "2026-12-17T08:23:57.725593+00:00"
    }
  ]
}
```

---

### 2.6 `GET /ai/conversations/{conversation_id}/messages`
Retrieves persisted user and assistant messages for a thread owned by the caller.

**Path & Query Parameters:**

| Parameter | Location | Type | Default | Constraints | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `conversation_id` | Path | `integer` | — | Required | Target conversation ID. |
| `limit` | Query | `integer` | `50` | `1 <= limit <= 200` | Maximum number of messages to return. |

**Response (`200 OK`):**
```json
{
  "conversation_id": 4,
  "count": 2,
  "messages": [
    {
      "id": 9,
      "conversation_id": 4,
      "role": "user",
      "content": "What is an API?",
      "tier": "simple",
      "model": null,
      "tokens_in": 0,
      "tokens_out": 0,
      "cost_usd": 0,
      "created_at": "2026-12-17T02:23:03.365732+00:00"
    },
    {
      "id": 10,
      "conversation_id": 4,
      "role": "assistant",
      "content": "**API** stands for **Application Programming Interface**...",
      "tier": "simple",
      "model": "gemini:gemini-3.5-flash-lite",
      "tokens_in": 6,
      "tokens_out": 458,
      "cost_usd": 0.001147,
      "created_at": "2026-12-17T02:23:03.365732+00:00"
    }
  ]
}
```

---

### 2.7 `DELETE /ai/conversations/{conversation_id}`
Deletes a conversation thread owned by the caller. PostgreSQL `ON DELETE CASCADE` automatically removes all child rows in `ai_messages`.

**Path Parameters:**
- `conversation_id` (`integer`, required)

**Response (`200 OK`):**
```json
{
  "ok": true,
  "conversation_id": 4
}
```

---

## 3. Cost

### 3.1 Model Rate Card (`MODEL_RATES_PER_1M`)
All request costs are calculated in USD per 1 million tokens using `MODEL_RATES_PER_1M` in `backend/services/ai_service.py`:

| Provider | Model ID | Routing Role | Input (\$ / 1M tokens) | Output (\$ / 1M tokens) |
| :--- | :--- | :--- | ---: | ---: |
| Groq | `groq:openai/gpt-oss-20b` | Fast (`FAST`) | \$0.17 | \$0.36 |
| Groq | `groq:openai/gpt-oss-120b` | Smart (`SMART`) | \$0.33 | \$0.71 |
| Gemini | `gemini:gemini-3.5-flash-lite` | Level 1 (`L1`) | \$0.30 | \$2.50 |
| Gemini | `gemini:gemini-3.5-flash` | Level 2 (`L2`) | \$0.75 | \$3.75 |
| Gemini | `gemini:gemini-3.6-flash` | Level 3 (`L3`) | \$0.75 | \$3.75 |

> **Operational Pricing Note:** Introductory pricing for `gemini:gemini-3.6-flash` (\$0.75 input / \$3.75 output per 1M tokens) is scheduled to adjust to standard rates (\$1.50 input / \$7.50 output per 1M tokens) on January 1, 2027. Update `MODEL_RATES_PER_1M` if `gemini-3.6-flash` remains active after that date.

### 3.2 Per-Request Cost Formula
Every live (non-cached) completion computes `cost_usd` from provider-reported token counts and stores it in `ai_routing_logs` and `ai_messages`:

```text
cost_usd = (tokens_in * input_rate + tokens_out * output_rate) / 1,000,000
```

- **Verified Live Request (Uncached Turn 1):** `"What is an API?"` routed to `gemini:gemini-3.5-flash-lite` (`tokens_in = 6`, `tokens_out = 458`):
  - `(6 * 0.30 + 458 * 2.50) / 1,000,000 = \$0.001147`
- **Verified Cache Hit (Repeat Turn 1):** Served directly from `ai_response_cache`:
  - `tokens_in = 0`, `tokens_out = 0`, `cost_usd = \$0.00`, and `quota_used` is not incremented.

### 3.3 Cost Comparison by Model (Illustrative: 500 Input / 400 Output Tokens)

| Model ID | Estimated Cost / Request | Relative Cost vs. `gemini-3.6-flash` |
| :--- | ---: | ---: |
| `ai_response_cache` (Cache Hit) | $0.000000 | -100.0% |
| `groq:openai/gpt-oss-20b` | $0.000229 | -87.8% |
| `groq:openai/gpt-oss-120b` | $0.000449 | -76.1% |
| `gemini:gemini-3.5-flash-lite` | $0.001150 | -38.7% |
| `gemini:gemini-3.5-flash` / `gemini:gemini-3.6-flash` | $0.001875 | Baseline (100%) |

### 3.4 Estimated Per-User Spend Envelope
Assuming an active user reaches the default `50` live requests/day limit (~500 input / 400 output tokens per request):
- **Worst-case ceiling (100% hard-tier `gemini-3.6-flash`, 0% cache hits):** `~\$0.094/day` (`~\$2.81/month` per active user).
- **Typical blended workload (~30% cache hits, ~50% simple tier, ~20% complex/hard):** `~\$0.017–\$0.040/day` (`~\$0.52–\$1.21/month` per active user).

---

## 4. Cost Control

Six layered guardrails in `backend/services/ai_service.py` and `backend/routers/ai_routing.py` keep institute AI spend bounded and auditable:

| Control Layer | Mechanism | Configured Limit / Behavior | Cost Impact |
| :--- | :--- | :--- | :--- |
| **1. Tiered Routing & Modes** | Classifies prompts into `simple`, `complex`, and `hard` tiers and resolves primary + fallback chains via `ROUTING_TABLE` based on institute mode (`cost_saver`, `balanced`, `quality`). | Sends short/factual prompts to low-cost models (`gpt-oss-20b`, `gemini-3.5-flash-lite`) instead of top-tier models. | Reduces per-request spend by up to **87.8%** on simple queries. |
| **2. 24h Tenant-Scoped Cache** | Normalizes and hashes Turn 1 prompts (`<= 300` chars) keyed by `(institute_id, mode, prompt_hash)` in `ai_response_cache` with a 24-hour TTL. | Serves repeated questions at `\$0.00` without calling LLMs or deducting quota. Bypasses cache for dynamic prompts (`random`, `mcq`, `quiz`, etc.) and multi-turn threads (`has_history=True`). | Eliminates duplicate token spend on recurring curriculum/FAQ prompts across an institute. |
| **3. Sliding-Window Memory** | Persists complete history in `ai_messages`, but injects only the **latest 8 messages** into the prompt context. | Caps context-history size regardless of thread length. | Prevents linear/quadratic input-token growth in long chats. |
| **4. Input Token Guardrail** | Validates prompt length before dispatching to any LLM provider. | Rejects prompts over `8,000` characters (`~2,000` tokens) with `HTTP 400` and logs `rejected_input` / `token_limit_exceeded`. | Blocks oversized copy-pasted payloads from causing single-request cost spikes. |
| **5. Per-User Daily Quota** | Enforces per-institute `daily_limit` from `ai_institute_settings` (default `50` live requests/user/day). | Blocks excess live requests with `HTTP 429` and logs `quota_exceeded`; cache hits do not consume quota. | Hard-caps daily and monthly maximum spend per user. |
| **6. Telemetry & Auditability** | Logs `tier`, `model`, `tokens_in`, `tokens_out`, `cost_usd`, `cache_hit`, `fallback_used`, `latency_ms`, and `status` in `ai_routing_logs`. | Exposed via `GET /ai/logs` (admin/owner) and inline frontend telemetry badges. | Enables tracking of cache hit ratio, fallback frequency, and heavy users. |

---

## 5. Database Schema (`docs/sql/ai_routing.sql`)

| Table | Purpose | Key Constraints & Behavior |
| :--- | :--- | :--- |
| `ai_institute_settings` | Stores per-institute `daily_limit` and routing `mode`. | Keyed by `institute_id`; defaults to `50` requests/day and `balanced` mode when no row exists. |
| `ai_routing_logs` | Audit log of every request, cache hit, fallback, guardrail rejection, and quota block. | `ai_routing_logs_status_check` permits: `'success'`, `'fallback_success'`, `'cache_hit'`, `'quota_exceeded'`, `'rejected_input'`, `'token_limit_exceeded'`, `'error'`. |
| `ai_response_cache` | 24-hour response cache for eligible Turn 1 queries. | Unique constraint on `(institute_id, mode, prompt_hash)`; tracks `hit_count` and `expires_at`. |
| `ai_conversations` | Metadata for user chat threads (`title`, `feature`, timestamps). | Tenant- and user-scoped via `(institute_id, user_id)`. |
| `ai_messages` | Individual user and assistant messages with per-message telemetry (`tier`, `model`, `tokens_in`, `tokens_out`, `cost_usd`). | Foreign key to `ai_conversations(id)` with `ON DELETE CASCADE`. |

---

## 6. Frontend Integration & Verification

- **Frontend Module (`frontend/src/modules/ai-routing-memory/`):** Implements the chat workspace (`Index.tsx`, `components/`, `services/`, `types.ts`) with Markdown/GFM table rendering, per-message telemetry badges (tier, model, latency, tokens, USD cost, cache hit), thread sidebar with create/reload/delete actions, an 8-message sliding-window divider, inline error banners (`400`/`403`/`429`), demo identity switcher, and admin **Routing Logs** view.
- **Verification Summary (`docs/tests/ai_routing_tests.md`):** **13 / 13 manual E2E scenarios passed** across UI, FastAPI, and Supabase—covering tier classification, cross-provider fallback (`fallback_success`), `\$0.00` cache hits and bypass rules, 8-message sliding-window persistence, `ON DELETE CASCADE` thread deletion, tenant/user isolation, `403` RBAC checks, `400` input cap, and `429` quota limits. Manual testing also caught and resolved a PostgreSQL `CHECK` constraint defect where `ai_routing_logs_status_check` previously rejected `'cache_hit'` inserts.

---

## 7. Known Limitations & Pre-Production Requirements

1. **Demo Header-Based Identity (No Auth / Membership Verification):**
   - Caller identity (`x-institute-id`, `x-user-id`, `x-user-role`) is currently read directly from HTTP headers with demo defaults (`SULAV`, `demo-user`, `admin`). Data isolation is enforced strictly for whichever identity is provided, but authentication and role verification are not yet wired to the core DPLMS auth layer.
2. **Unregistered Institute Fallback:**
   - Requests carrying an `institute_id` not present in `ai_institute_settings` automatically fall back to default settings (`daily_limit = 50`, `mode = balanced`) instead of being rejected.
3. **Read-Only Settings Endpoint:**
   - The live API exposes `GET /ai/settings` only; updating an institute's `daily_limit` or `mode` currently requires updating `ai_institute_settings` directly in Supabase (no `PUT`/`PATCH /ai/settings` endpoint is implemented yet).
4. **Exact-Match Hash Caching Only:**
   - `ai_response_cache` relies on normalized prompt hashing rather than semantic/embedding similarity, so rephrased versions of the same question result in cache misses.
5. **Non-Streaming Responses:**
   - `POST /ai/chat` returns a single JSON payload after full generation completes rather than streaming tokens via SSE/WebSockets.
6. **Hardcoded Provider Rate Card:**
   - `MODEL_RATES_PER_1M` is maintained in Python code; provider pricing changes require a code update to keep logged `cost_usd` accurate.

### Recommended Checklist Before Production Deployment
- [ ] Replace header-based identity with verified JWT authentication (e.g., Supabase Auth JWT) and derive `user_id`, `institute_id`, and `role` server-side.
- [ ] Validate caller membership against an `institute_members` table and return `HTTP 403` for unregistered institutes instead of falling back to defaults.
- [ ] Gate demo header overrides behind an explicit environment flag (`ALLOW_DEMO_HEADERS=false` in production).
- [ ] Add an admin-only `PUT /ai/settings` endpoint if institute admins need UI-driven quota/mode updates.
- [ ] Add a scheduled cleanup job (or `pg_cron` task) to purge expired rows from `ai_response_cache`.