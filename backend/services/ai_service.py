"""One place for every AI call, so every call is logged the same way.

Usage (existing simple helper):
    from services.ai_service import ask_ai
    result = ask_ai("Draft a fee reminder", user_id="u1", institute_id="SULAV", feature="fee_reminder")
    if result["ok"]:
        print(result["text"])

Usage (multi-tenant multi-provider router):
    from services.ai_service import AIIdentity, route_and_generate
    result = route_and_generate(identity, prompt="...", feature="ai_routing")
"""
from __future__ import annotations
from datetime import datetime, timedelta, timezone

import asyncio
from collections.abc import AsyncGenerator, Awaitable, Callable
from dataclasses import dataclass
import hashlib
import json
import os
import random
import re
import time
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException
from google import genai
from google.genai import types

from core.supabase import supabase

load_dotenv()

# ---------------------------------------------------------------------------
# Existing shared defaults (kept intact for other modules calling ask_ai)
# ---------------------------------------------------------------------------
MODEL = "gemini-3.5-flash-lite"

# Estimated price in USD per 1 million tokens. Check Google's pricing page and
# update these if the price changes. The logged cost is an ESTIMATE.
INPUT_PRICE_PER_M = 0.30
OUTPUT_PRICE_PER_M = 2.50

_client: genai.Client | None = None
CACHE_TTL_HOURS = 24


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        key = os.getenv("GEMINI_API_KEY", "").strip()
        if not key or key.startswith("paste_"):
            raise RuntimeError("GEMINI_API_KEY is not set in backend/.env")
        # 25s timeout prevents hung requests so fallback triggers promptly
        _client = genai.Client(
            api_key=key,
            http_options=types.HttpOptions(timeout=25000),
        )
    return _client


def _log_call(row: dict) -> None:
    """Save one row in ai_logs. Never crash the request if logging fails."""
    try:
        supabase.table("ai_logs").insert(row).execute()
    except Exception as e:
        print(f"[ai_logs] could not save log, printing instead: {row} ({e})")


def ask_ai(prompt: str, user_id: str, institute_id: str, feature: str) -> dict:
    start = time.perf_counter()
    input_tokens = 0
    output_tokens = 0
    text = None
    error = None

    for attempt in range(3):
        try:
            response = _get_client().models.generate_content(
                model=MODEL,
                contents=prompt
            )

            text = response.text
            usage = response.usage_metadata

            if usage:
                input_tokens = usage.prompt_token_count or 0
                output_tokens = (
                    (usage.candidates_token_count or 0)
                    + (usage.thoughts_token_count or 0)
                )

            error = None
            break

        except Exception as e:
            error = str(e)

            if "503" not in error or attempt == 2:
                break

            delay = (2 ** attempt) + random.uniform(0, 1)
            print(f"Gemini temporarily unavailable. Retrying in {delay:.1f} seconds...")
            time.sleep(delay)

    elapsed_ms = int((time.perf_counter() - start) * 1000)
    cost = (input_tokens * INPUT_PRICE_PER_M + output_tokens * OUTPUT_PRICE_PER_M) / 1_000_000

    _log_call({
        "institute_id": institute_id,
        "user_id": user_id,
        "feature": feature,
        "model": MODEL,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "estimated_cost_usd": round(cost, 6),
        "response_time_ms": elapsed_ms,
        "status": "error" if error else "success",
        "error_message": error,
    })

    return {
        "ok": error is None,
        "text": text,
        "error": error,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "estimated_cost_usd": round(cost, 6),
        "response_time_ms": elapsed_ms,
    }


# ---------------------------------------------------------------------------
# Multi-Provider Routing (Groq + Google Gemini), Fallback & Token-Limit Guard
# ---------------------------------------------------------------------------
MAX_PROMPT_CHARS = 8000
MAX_ESTIMATED_INPUT_TOKENS = 2000  # ~4 chars/token guard before hitting provider TPM caps
MAX_OUTPUT_TOKENS = 2048           # Caps per-request output budget (Groq counts prompt+max_tokens)
DEFAULT_DAILY_LIMIT = 50
DEFAULT_MODE = "balanced"
MAX_HISTORY_MESSAGES = 8           # Sliding window: last 8 messages (4 user/assistant turns)
MAX_CACHEABLE_PROMPT_CHARS = 300   # Skip long one-off pastes/homework
NON_CACHEABLE_HINTS = (
    "quiz",
    "mcq",
    "random",
    "practice question",
    "generate a new",
    "brainstorm",
    "today",
    "latest",
    "current",
    "news",
    "my code",
    "my answer",
    "review this",
)

GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GROQ_FAST = f"groq:{os.getenv('GROQ_FAST_MODEL', 'openai/gpt-oss-20b')}"
GROQ_SMART = f"groq:{os.getenv('GROQ_SMART_MODEL', 'openai/gpt-oss-120b')}"

GEMINI_L1 = f"gemini:{os.getenv('GEMINI_LEVEL1_MODEL', 'gemini-3.5-flash-lite')}"
GEMINI_L2 = f"gemini:{os.getenv('GEMINI_LEVEL2_MODEL', 'gemini-3.5-flash')}"
GEMINI_L3 = f"gemini:{os.getenv('GEMINI_LEVEL3_MODEL', 'gemini-3.6-flash')}"

# Reference rates per 1M tokens (input_usd, output_usd)
MODEL_RATES_PER_1M: dict[str, tuple[float, float]] = {
    GEMINI_L1:  (0.30, 2.50),
    GEMINI_L2:  (0.75, 3.75),
    GEMINI_L3:  (0.75, 3.75),
    GROQ_FAST:  (0.17, 0.36),
    GROQ_SMART: (0.33, 0.71),
}

# Ordered fallback chains per institute mode and prompt complexity tier.
# If candidate[0] fails (rate limit, token limit, timeout, missing key),
# the router automatically steps through candidate[1], candidate[2], etc.
ROUTING_TABLE: dict[str, dict[str, list[str]]] = {
    "cost_saver": {
        "simple":  [GROQ_FAST, GEMINI_L1],
        "complex": [GROQ_FAST, GROQ_SMART, GEMINI_L1],
        "hard":    [GROQ_SMART, GEMINI_L2, GEMINI_L1],
    },
    "balanced": {
        "simple":  [GROQ_FAST, GEMINI_L1],
        "complex": [GEMINI_L2, GROQ_SMART, GEMINI_L1],
        "hard":    [GEMINI_L3, GROQ_SMART, GEMINI_L2],
    },
    "quality": {
        "simple":  [GEMINI_L2, GEMINI_L1, GROQ_SMART],
        "complex": [GEMINI_L3, GEMINI_L2, GROQ_SMART],
        "hard":    [GEMINI_L3, GEMINI_L2, GROQ_SMART],
    },
}

HARD_KEYWORDS = (
    "architecture",
    "system design",
    "distributed",
    "security audit",
    "vulnerability",
    "race condition",
    "deadlock",
    "time complexity",
    "proof",
    "optimize",
    "benchmark",
    "refactor entire",
)

COMPLEX_KEYWORDS = (
    "code",
    "python",
    "sql",
    "query",
    "fastapi",
    "react",
    "debug",
    "error",
    "function",
    "api",
    "compare",
    "difference between",
    "step by step",
    "explain how",
    "write a",
    "implement",
)


class ProviderCallError(RuntimeError):
    """Raised when a model call fails, tagging whether it was a token/rate limit."""

    def __init__(self, message: str, *, is_token_or_rate_limit: bool = False) -> None:
        super().__init__(message)
        self.is_token_or_rate_limit = is_token_or_rate_limit


@dataclass
class AIIdentity:
    institute_id: str
    user_id: str
    role: str


def normalize_prompt(prompt: str) -> str:
    return " ".join(prompt.strip().split())


def hash_prompt(prompt: str) -> str:
    normalized = normalize_prompt(prompt).lower()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:24]


def estimate_input_tokens(text: str) -> int:
    return max(1, (len(text) + 3) // 4)


def parse_model_spec(spec: str) -> tuple[str, str]:
    if ":" in spec:
        provider, model_name = spec.split(":", 1)
        return provider.strip().lower(), model_name.strip()
    return "gemini", spec.strip()


def estimate_cost_usd(spec: str | None, tokens_in: int, tokens_out: int) -> float:
    if not spec:
        return 0.0
    in_rate, out_rate = MODEL_RATES_PER_1M.get(
        spec, (INPUT_PRICE_PER_M, OUTPUT_PRICE_PER_M)
    )
    return round((tokens_in * in_rate + tokens_out * out_rate) / 1_000_000, 6)


def _has_keyword(text: str, keywords: tuple[str, ...]) -> bool:
    return any(re.search(rf"\b{re.escape(kw)}\b", text) for kw in keywords)


def classify_prompt(prompt: str) -> tuple[str, str]:
    text = normalize_prompt(prompt)
    lower = text.lower()
    length = len(text)

    if length >= 600 or _has_keyword(lower, HARD_KEYWORDS) or text.count("?") >= 3:
        return "hard", "Level 3: multi-step reasoning, architecture, or long technical prompt"

    if length < 80 and lower.startswith(("what is ", "what are ", "define ", "who is ")):
        return "simple", "Level 1: short factual definition query"

    if length >= 180 or "```" in text or _has_keyword(lower, COMPLEX_KEYWORDS):
        return "complex", "Level 2: code, structured analysis, or multi-part explanation"

    return "simple", "Level 1: short factual or conversational query"


def _is_token_or_rate_limit_error(err_text: str) -> bool:
    lower = err_text.lower()
    markers = (
        "429",
        "413",
        "rate_limit",
        "rate limit",
        "resource_exhausted",
        "quota",
        "tokens per minute",
        "tokens per day",
        "request too large",
        "context_length_exceeded",
        "maximum context length",
        "max_tokens",
        "token limit",
    )
    return any(m in lower for m in markers)


def get_institute_settings(institute_id: str) -> dict[str, Any]:
    try:
        res = (
            supabase.table("ai_institute_settings")
            .select("institute_id, daily_limit, mode")
            .eq("institute_id", institute_id)
            .limit(1)
            .execute()
        )
        if res.data:
            row = res.data[0]
            mode = row.get("mode") if row.get("mode") in ROUTING_TABLE else DEFAULT_MODE
            limit = int(row.get("daily_limit") or DEFAULT_DAILY_LIMIT)
            return {"institute_id": institute_id, "daily_limit": limit, "mode": mode}
    except Exception:
        pass

    return {
        "institute_id": institute_id,
        "daily_limit": DEFAULT_DAILY_LIMIT,
        "mode": DEFAULT_MODE,
    }


def get_user_daily_usage(institute_id: str, user_id: str) -> int:
    start_of_day = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    ).isoformat()

    try:
        res = (
            supabase.table("ai_routing_logs")
            .select("id", count="exact")
            .eq("institute_id", institute_id)
            .eq("user_id", user_id)
            .eq("cache_hit", False)
            .in_("status", ["success", "fallback_success", "aborted"])
            .gte("created_at", start_of_day)
            .execute()
        )
        if res.count is not None:
            return int(res.count)
        return len(res.data or [])
    except Exception:
        return 0


def get_cached_response(
    institute_id: str,
    mode: str,
    prompt_hash: str,
) -> dict[str, Any] | None:
    """Return a non-expired tenant-scoped cached reply and increment hit_count."""
    try:
        now_iso = datetime.now(timezone.utc).isoformat()
        res = (
            supabase.table("ai_response_cache")
            .select("id, tier, model, reply, tokens_in, tokens_out, hit_count")
            .eq("institute_id", institute_id)
            .eq("mode", mode)
            .eq("prompt_hash", prompt_hash)
            .gt("expires_at", now_iso)
            .limit(1)
            .execute()
        )
        rows = res.data or []
        if not rows:
            return None

        row = rows[0]
        supabase.table("ai_response_cache").update(
            {"hit_count": int(row.get("hit_count") or 0) + 1}
        ).eq("id", row["id"]).execute()
        return row
    except Exception:
        return None


def save_cached_response(
    *,
    institute_id: str,
    mode: str,
    prompt_hash: str,
    tier: str,
    model: str,
    reply: str,
    tokens_in: int,
    tokens_out: int,
) -> None:
    """Insert or refresh a tenant-scoped cached response (24h TTL)."""
    try:
        expires_at = (
            datetime.now(timezone.utc) + timedelta(hours=CACHE_TTL_HOURS)
        ).isoformat()
        supabase.table("ai_response_cache").upsert(
            {
                "institute_id": institute_id,
                "mode": mode,
                "prompt_hash": prompt_hash,
                "tier": tier,
                "model": model,
                "reply": reply,
                "tokens_in": tokens_in,
                "tokens_out": tokens_out,
                "hit_count": 0,
                "expires_at": expires_at,
            },
            on_conflict="institute_id,mode,prompt_hash",
        ).execute()
    except Exception:
        pass


def should_use_cache(
    cleaned_prompt: str,
    requested_use_cache: bool = True,
    has_history: bool = False,
) -> bool:
    """Decide automatically whether a prompt is safe and reusable to cache."""
    if not requested_use_cache or has_history:
        return False
    if len(cleaned_prompt) > MAX_CACHEABLE_PROMPT_CHARS:
        return False

    lowered = cleaned_prompt.lower()
    if any(hint in lowered for hint in NON_CACHEABLE_HINTS):
        return False

    return True


def create_conversation(
    identity: AIIdentity,
    title: str | None = None,
    feature: str = "ai_routing",
) -> dict[str, Any]:
    clean_title = (title or "").strip()[:100] or None
    clean_feature = (feature or "").strip()[:100] or "ai_routing"
    res = (
        supabase.table("ai_conversations")
        .insert(
            {
                "institute_id": identity.institute_id,
                "user_id": identity.user_id,
                "feature": clean_feature,
                "title": clean_title,
            }
        )
        .execute()
    )
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=500, detail="Could not create conversation")
    return rows[0]


def list_conversations(identity: AIIdentity, limit: int = 30) -> list[dict[str, Any]]:
    safe_limit = max(1, min(limit, 100))
    res = (
        supabase.table("ai_conversations")
        .select("id, institute_id, user_id, feature, title, created_at, updated_at")
        .eq("institute_id", identity.institute_id)
        .eq("user_id", identity.user_id)
        .order("updated_at", desc=True)
        .limit(safe_limit)
        .execute()
    )
    return res.data or []


def _assert_conversation_owner(identity: AIIdentity, conversation_id: int) -> dict[str, Any]:
    if conversation_id < 1:
        raise HTTPException(status_code=400, detail="conversation_id must be a positive integer")

    res = (
        supabase.table("ai_conversations")
        .select("id, title, feature")
        .eq("id", conversation_id)
        .eq("institute_id", identity.institute_id)
        .eq("user_id", identity.user_id)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return rows[0]


def _find_conversation(
    identity: AIIdentity,
    conversation_id: int | None,
) -> dict[str, Any] | None:
    """Return the conversation row if it exists for this tenant+user, else None."""
    if conversation_id is None or conversation_id < 1:
        return None

    res = (
        supabase.table("ai_conversations")
        .select("id, title, feature")
        .eq("id", conversation_id)
        .eq("institute_id", identity.institute_id)
        .eq("user_id", identity.user_id)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    return rows[0] if rows else None


def get_conversation_messages(
    identity: AIIdentity,
    conversation_id: int,
    limit: int = 50,
) -> list[dict[str, Any]]:
    _assert_conversation_owner(identity, conversation_id)
    safe_limit = max(1, min(limit, 200))
    res = (
        supabase.table("ai_messages")
        .select(
            "id, conversation_id, role, content, tier, model, "
            "tokens_in, tokens_out, cost_usd, created_at"
        )
        .eq("conversation_id", conversation_id)
        .eq("institute_id", identity.institute_id)
        .order("id", desc=True)
        .limit(safe_limit)
        .execute()
    )
    return list(reversed(res.data or []))


def delete_conversation(identity: AIIdentity, conversation_id: int) -> None:
    _assert_conversation_owner(identity, conversation_id)
    supabase.table("ai_conversations").delete().eq("id", conversation_id).eq(
        "institute_id", identity.institute_id
    ).eq("user_id", identity.user_id).execute()


def _load_sliding_window(
    identity: AIIdentity,
    conversation_id: int,
    current_prompt_tokens: int,
) -> list[dict[str, str]]:
    rows = get_conversation_messages(
        identity, conversation_id, limit=MAX_HISTORY_MESSAGES
    )

    budget = max(0, MAX_ESTIMATED_INPUT_TOKENS - current_prompt_tokens)
    selected: list[dict[str, str]] = []
    used_tokens = 0
    for row in reversed(rows):
        room = budget - used_tokens
        if room <= 0:
            break
        content = row["content"][-room * 4:]  # keeps the tail if too long
        selected.append({"role": row["role"], "content": content})
        used_tokens += estimate_input_tokens(content)

    selected.reverse()
    return selected


def _save_conversation_turn(
    *,
    identity: AIIdentity,
    conversation: dict[str, Any],
    user_prompt: str,
    assistant_reply: str,
    tier: str,
    model: str,
    tokens_in: int,
    tokens_out: int,
    cost_usd: float,
) -> None:
    try:
        conv_id = int(conversation["id"])
        supabase.table("ai_messages").insert(
            [
                {
                    "conversation_id": conv_id,
                    "institute_id": identity.institute_id,
                    "user_id": identity.user_id,
                    "role": "user",
                    "content": user_prompt,
                    "tier": tier,
                    "model": None,
                    "tokens_in": 0,
                    "tokens_out": 0,
                    "cost_usd": 0,
                },
                {
                    "conversation_id": conv_id,
                    "institute_id": identity.institute_id,
                    "user_id": identity.user_id,
                    "role": "assistant",
                    "content": assistant_reply,
                    "tier": tier,
                    "model": model,
                    "tokens_in": tokens_in,
                    "tokens_out": tokens_out,
                    "cost_usd": cost_usd,
                },
            ]
        ).execute()

        updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc).isoformat()}
        if not conversation.get("title"):
            updates["title"] = normalize_prompt(user_prompt)[:60] or None

        supabase.table("ai_conversations").update(updates).eq("id", conv_id).execute()
    except Exception as e:
        print(f"[ai_messages] could not save conversation turn: {e}")


def _log_routing_event(
    identity: AIIdentity,
    feature: str,
    *,
    error_message: str | None = None,
    **row: Any,
) -> float:
    tokens_in = int(row.get("tokens_in", 0) or 0)
    tokens_out = int(row.get("tokens_out", 0) or 0)
    model = row.get("model")
    cost_usd = 0.0 if row.get("cache_hit") else estimate_cost_usd(model, tokens_in, tokens_out)

    try:
        supabase.table("ai_routing_logs").insert(
            {
                "institute_id": identity.institute_id,
                "user_id": identity.user_id,
                "feature": feature or "ai_routing",
                "cost_usd": cost_usd,
                **row,
            }
        ).execute()
    except Exception as e:
        print(f"[ai_routing_logs] could not save log: {e}")

    _log_call({
        "institute_id": identity.institute_id,
        "user_id": identity.user_id,
        "feature": feature or "ai_routing",
        "model": model or MODEL,
        "input_tokens": tokens_in,
        "output_tokens": tokens_out,
        "estimated_cost_usd": cost_usd,
        "response_time_ms": int(row.get("latency_ms", 0) or 0),
        "status": "success" if row.get("status") in {"success", "fallback_success", "cache_hit"} else "error",
        "error_message": error_message,
    })

    return cost_usd


def _call_gemini(
    model_id: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, int, int, bool]:
    system_parts = [msg["content"] for msg in (history or []) if msg["role"] == "system"]
    chat_turns = [msg for msg in (history or []) if msg["role"] in {"user", "assistant"}]

    if chat_turns:
        contents: Any = [
            types.Content(
                role="model" if msg["role"] == "assistant" else "user",
                parts=[types.Part.from_text(text=msg["content"])],
            )
            for msg in chat_turns
        ]
        contents.append(
            types.Content(role="user", parts=[types.Part.from_text(text=prompt)])
        )
    else:
        contents = prompt

    config = types.GenerateContentConfig(
        max_output_tokens=MAX_OUTPUT_TOKENS,
        system_instruction="\n\n".join(system_parts) if system_parts else None,
    )

    try:
        response = _get_client().models.generate_content(
            model=model_id,
            contents=contents,
            config=config,
        )
    except Exception as exc:
        msg = str(exc)
        raise ProviderCallError(
            msg,
            is_token_or_rate_limit=_is_token_or_rate_limit_error(msg),
        ) from exc

    candidates = getattr(response, "candidates", None) or []
    finish_reason = str(getattr(candidates[0], "finish_reason", "")) if candidates else ""
    truncated = "MAX_TOKENS" in finish_reason.upper()

    reply = (response.text or "").strip()
    if not reply:
        # Happens when MAX_TOKENS is exhausted before output text is emitted
        raise ProviderCallError(
            f"Empty response from gemini:{model_id} (finish_reason={finish_reason or 'unknown'})",
            is_token_or_rate_limit=truncated,
        )

    usage = response.usage_metadata
    tokens_in = int(usage.prompt_token_count or 0) if usage else 0
    tokens_out = (
        int((usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0))
        if usage
        else 0
    )
    return reply, tokens_in, tokens_out, truncated


def _call_groq(
    model_id: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, int, int, bool]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ProviderCallError("GROQ_API_KEY is not set in backend/.env")

    messages = [
        {"role": msg["role"], "content": msg["content"]} for msg in (history or [])
    ]
    messages.append({"role": "user", "content": prompt})

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model_id,
        "messages": messages,
        "max_tokens": MAX_OUTPUT_TOKENS,
    }
    timeout = httpx.Timeout(connect=5.0, read=25.0, write=10.0, pool=5.0)

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(f"{GROQ_BASE_URL}/chat/completions", headers=headers, json=payload)
    except Exception as exc:
        raise ProviderCallError(f"Groq network error: {exc}") from exc

    if resp.status_code >= 400:
        detail = resp.text[:300]
        is_limit = resp.status_code in {413, 429} or _is_token_or_rate_limit_error(detail)
        raise ProviderCallError(
            f"HTTP {resp.status_code} from groq:{model_id}: {detail}",
            is_token_or_rate_limit=is_limit,
        )

    data = resp.json()
    choices = data.get("choices") or []
    first = choices[0] if choices else {}
    finish_reason = str(first.get("finish_reason") or "")
    truncated = finish_reason.lower() == "length"

    reply = ((first.get("message") or {}).get("content") or "").strip()
    if not reply:
        raise ProviderCallError(
            f"Empty response from groq:{model_id} (finish_reason={finish_reason or 'unknown'})",
            is_token_or_rate_limit=truncated,
        )

    usage = data.get("usage") or {}
    tokens_in = int(usage.get("prompt_tokens") or 0)
    tokens_out = int(usage.get("completion_tokens") or 0)
    return reply, tokens_in, tokens_out, truncated


def _dispatch_provider(
    spec: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, str, int, int, bool]:
    provider, model_id = parse_model_spec(spec)
    if provider == "groq":
        reply, tokens_in, tokens_out, truncated = _call_groq(model_id, prompt, history)
    elif provider == "gemini":
        reply, tokens_in, tokens_out, truncated = _call_gemini(model_id, prompt, history)
    else:
        raise ProviderCallError(f"Unsupported provider: {provider}")
    return provider, reply, tokens_in, tokens_out, truncated


def route_and_generate(
    identity: AIIdentity,
    prompt: str,
    feature: str = "ai_routing",
    use_cache: bool = True,
    conversation_id: int | None = None,
) -> dict[str, Any]:
    started = time.perf_counter()
    cleaned = prompt.strip() if prompt else ""
    p_hash = hash_prompt(cleaned or "empty")
    est_tokens = estimate_input_tokens(cleaned) if cleaned else 0

    # 1. Input & prompt token-budget validation
    if not cleaned or len(cleaned) > MAX_PROMPT_CHARS or est_tokens > MAX_ESTIMATED_INPUT_TOKENS:
        latency_ms = int((time.perf_counter() - started) * 1000)
        if not cleaned:
            reason = "Prompt cannot be empty"
        elif len(cleaned) > MAX_PROMPT_CHARS:
            reason = f"Prompt exceeds {MAX_PROMPT_CHARS} characters (~{est_tokens} tokens)"
        else:
            reason = (
                f"Input token limit exceeded (~{est_tokens} > {MAX_ESTIMATED_INPUT_TOKENS} tokens). "
                "Shorten your prompt and retry."
            )

        _log_routing_event(
            identity,
            feature,
            error_message=reason,
            prompt_hash=p_hash,
            tier=None,
            model=None,
            reason=reason,
            cache_hit=False,
            fallback_used=False,
            status="rejected_input",
            tokens_in=est_tokens,
            tokens_out=0,
            latency_ms=latency_ms,
        )
        raise HTTPException(status_code=400, detail=reason)

    # 2. Load institute mode/quota & enforce daily per-user request cap
    settings = get_institute_settings(identity.institute_id)
    daily_limit: int = settings["daily_limit"]
    mode: str = settings["mode"]
    used_today = get_user_daily_usage(identity.institute_id, identity.user_id)

    tier, reason = classify_prompt(cleaned)

    conversation_row = _find_conversation(identity, conversation_id)
    history: list[dict[str, str]] = []
    if conversation_row is not None:
        history = _load_sliding_window(
            identity, int(conversation_row["id"]), est_tokens
        )

    effective_use_cache = should_use_cache(
        cleaned_prompt=cleaned,
        requested_use_cache=use_cache,
        has_history=bool(history),
    )

    if effective_use_cache:
        cached = get_cached_response(identity.institute_id, mode, p_hash)
        if cached:
            latency_ms = int((time.perf_counter() - started) * 1000)
            cached_model = cached["model"]
            cached_provider, _ = parse_model_spec(cached_model)
            cached_tier = cached.get("tier") or tier
            cache_reason = f"{reason} [mode={mode}, cache_hit]"

            _log_routing_event(
                identity,
                feature,
                prompt_hash=p_hash,
                tier=cached_tier,
                model=cached_model,
                reason=cache_reason,
                cache_hit=True,
                fallback_used=False,
                status="cache_hit",
                tokens_in=0,
                tokens_out=0,
                latency_ms=latency_ms,
            )

            if conversation_row is None:
                conversation_row = create_conversation(
                    identity,
                    title=normalize_prompt(cleaned)[:60] or None,
                    feature=feature,
                )

            _save_conversation_turn(
                identity=identity,
                conversation=conversation_row,
                user_prompt=cleaned,
                assistant_reply=cached["reply"],
                tier=cached_tier,
                model=cached_model,
                tokens_in=0,
                tokens_out=0,
                cost_usd=0.0,
            )

            return {
                "reply": cached["reply"],
                "conversation_id": int(conversation_row["id"]),
                "institute_id": identity.institute_id,
                "user_id": identity.user_id,
                "role": identity.role,
                "mode": mode,
                "tier": cached_tier,
                "provider": cached_provider,
                "model": cached_model,
                "reason": cache_reason,
                "cache_hit": True,
                "fallback_used": False,
                "truncated": False,
                "tokens_in": 0,
                "tokens_out": 0,
                "cost_usd": 0.0,
                "latency_ms": latency_ms,
                "quota_used": used_today,
                "quota_limit": daily_limit,
            }

    if used_today >= daily_limit:
        latency_ms = int((time.perf_counter() - started) * 1000)
        quota_reason = f"Daily quota reached ({used_today}/{daily_limit}) for {identity.institute_id}"
        _log_routing_event(
            identity,
            feature,
            error_message=quota_reason,
            prompt_hash=p_hash,
            tier=tier,
            model=None,
            reason=quota_reason,
            cache_hit=False,
            fallback_used=False,
            status="quota_exceeded",
            tokens_in=0,
            tokens_out=0,
            latency_ms=latency_ms,
        )
        raise HTTPException(status_code=429, detail=quota_reason)

    # 3. Call primary provider:model with automatic cross-provider fallback
    candidates = ROUTING_TABLE[mode][tier]
    errors: list[str] = []
    limit_failures = 0

    for idx, candidate_spec in enumerate(candidates):
        try:
            provider, reply, tokens_in, tokens_out, truncated = _dispatch_provider(
                candidate_spec, cleaned, history
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            fallback_used = idx > 0
            status = "fallback_success" if fallback_used else "success"

            notes = [f"mode={mode}"]
            if fallback_used:
                notes.append(f"fallback from {candidates[0]}")
            if truncated:
                notes.append(f"output capped at {MAX_OUTPUT_TOKENS} tokens")
            full_reason = f"{reason} [{', '.join(notes)}]"

            cost_usd = _log_routing_event(
                identity,
                feature,
                prompt_hash=p_hash,
                tier=tier,
                model=candidate_spec,
                reason=full_reason,
                cache_hit=False,
                fallback_used=fallback_used,
                status=status,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                latency_ms=latency_ms,
            )
            if effective_use_cache and not truncated:
                save_cached_response(
                    institute_id=identity.institute_id,
                    mode=mode,
                    prompt_hash=p_hash,
                    tier=tier,
                    model=candidate_spec,
                    reply=reply,
                    tokens_in=tokens_in,
                    tokens_out=tokens_out,
                )

            if conversation_row is None:
                conversation_row = create_conversation(
                    identity,
                    title=normalize_prompt(cleaned)[:60] or None,
                    feature=feature,
                )

            _save_conversation_turn(
                identity=identity,
                conversation=conversation_row,
                user_prompt=cleaned,
                assistant_reply=reply,
                tier=tier,
                model=candidate_spec,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                cost_usd=cost_usd,
            )

            return {
                "reply": reply,
                "conversation_id": int(conversation_row["id"]),
                "institute_id": identity.institute_id,
                "user_id": identity.user_id,
                "role": identity.role,
                "mode": mode,
                "tier": tier,
                "provider": provider,
                "model": candidate_spec,
                "reason": full_reason,
                "cache_hit": False,
                "fallback_used": fallback_used,
                "truncated": truncated,
                "tokens_in": tokens_in,
                "tokens_out": tokens_out,
                "cost_usd": cost_usd,
                "latency_ms": latency_ms,
                "quota_used": used_today + 1,
                "quota_limit": daily_limit,
            }
        except ProviderCallError as exc:
            if exc.is_token_or_rate_limit:
                limit_failures += 1
            errors.append(f"{candidate_spec}: {exc}")
        except Exception as exc:
            errors.append(f"{candidate_spec}: {exc}")

    # 4. All candidate models failed
    latency_ms = int((time.perf_counter() - started) * 1000)
    err_summary = "; ".join(errors)[:500]
    all_token_or_rate_limited = limit_failures == len(candidates)
    fail_status = "token_limit_exceeded" if all_token_or_rate_limited else "error"

    _log_routing_event(
        identity,
        feature,
        error_message=err_summary,
        prompt_hash=p_hash,
        tier=tier,
        model=candidates[0],
        reason=f"All candidate models failed ({fail_status}): {err_summary}",
        cache_hit=False,
        fallback_used=len(candidates) > 1,
        status=fail_status,
        tokens_in=est_tokens,
        tokens_out=0,
        latency_ms=latency_ms,
    )

    if all_token_or_rate_limited:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Provider token or rate limit reached across all fallback models for tier '{tier}'. "
                f"Shorten your prompt or retry shortly. ({err_summary})"
            ),
        )

    raise HTTPException(
        status_code=502,
        detail=f"Multi-provider routing failed for tier '{tier}'. Check API keys/quotas. ({err_summary})",
    )


def fetch_routing_logs(
    identity: AIIdentity,
    limit: int = 50,
    filter_user_id: str | None = None,
) -> list[dict[str, Any]]:
    safe_limit = max(1, min(limit, 200))
    query = (
        supabase.table("ai_routing_logs")
        .select("*")
        .eq("institute_id", identity.institute_id)
        .order("created_at", desc=True)
        .limit(safe_limit)
    )

    if identity.role in {"admin", "owner"}:
        if filter_user_id:
            query = query.eq("user_id", filter_user_id.strip())
    else:
        query = query.eq("user_id", identity.user_id)

    res = query.execute()
    return res.data or []


# ---------------------------------------------------------------------------
# Streaming + Mid-Stream Abort & Partial Cost Calculation
# ---------------------------------------------------------------------------

async def _stream_gemini(
    model_id: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> AsyncGenerator[tuple[str, int, int, bool], None]:
    """Yields (delta_text, tokens_in, tokens_out, truncated) from Gemini."""
    system_parts = [msg["content"] for msg in (history or []) if msg["role"] == "system"]
    chat_turns = [msg for msg in (history or []) if msg["role"] in {"user", "assistant"}]

    if chat_turns:
        contents: Any = [
            types.Content(
                role="model" if msg["role"] == "assistant" else "user",
                parts=[types.Part.from_text(text=msg["content"])],
            )
            for msg in chat_turns
        ]
        contents.append(
            types.Content(role="user", parts=[types.Part.from_text(text=prompt)])
        )
    else:
        contents = prompt

    config = types.GenerateContentConfig(
        max_output_tokens=MAX_OUTPUT_TOKENS,
        system_instruction="\n\n".join(system_parts) if system_parts else None,
    )

    try:
        stream = await _get_client().aio.models.generate_content_stream(
            model=model_id,
            contents=contents,
            config=config,
        )
        emitted_any = False
        last_finish = ""

        async for chunk in stream:
            delta = getattr(chunk, "text", None) or ""
            candidates = getattr(chunk, "candidates", None) or []
            if candidates and getattr(candidates[0], "finish_reason", None):
                last_finish = str(candidates[0].finish_reason)
            truncated = "MAX_TOKENS" in last_finish.upper()

            usage = getattr(chunk, "usage_metadata", None)
            tokens_in = int(usage.prompt_token_count or 0) if usage else 0
            tokens_out = (
                int((usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0))
                if usage
                else 0
            )

            if delta:
                emitted_any = True
            if delta or tokens_in or tokens_out:
                yield delta, tokens_in, tokens_out, truncated

        if not emitted_any:
            raise ProviderCallError(
                f"Empty stream from gemini:{model_id} (finish_reason={last_finish or 'unknown'})",
                is_token_or_rate_limit="MAX_TOKENS" in last_finish.upper(),
            )
    except ProviderCallError:
        raise
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        msg = str(exc)
        raise ProviderCallError(
            msg,
            is_token_or_rate_limit=_is_token_or_rate_limit_error(msg),
        ) from exc


async def _stream_groq(
    model_id: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> AsyncGenerator[tuple[str, int, int, bool], None]:
    """Yields (delta_text, tokens_in, tokens_out, truncated) from Groq SSE."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ProviderCallError("GROQ_API_KEY is not set in backend/.env")

    messages = [{"role": msg["role"], "content": msg["content"]} for msg in (history or [])]
    messages.append({"role": "user", "content": prompt})

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model_id,
        "messages": messages,
        "max_tokens": MAX_OUTPUT_TOKENS,
        "stream": True,
    }
    timeout = httpx.Timeout(connect=5.0, read=25.0, write=10.0, pool=5.0)

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream(
                "POST",
                f"{GROQ_BASE_URL}/chat/completions",
                headers=headers,
                json=payload,
            ) as resp:
                if resp.status_code >= 400:
                    detail = (await resp.aread()).decode("utf-8", errors="ignore")[:300]
                    is_limit = resp.status_code in {413, 429} or _is_token_or_rate_limit_error(detail)
                    raise ProviderCallError(
                        f"HTTP {resp.status_code} from groq:{model_id}: {detail}",
                        is_token_or_rate_limit=is_limit,
                    )

                emitted_any = False
                last_finish = ""

                async for raw_line in resp.aiter_lines():
                    if not raw_line or not raw_line.startswith("data: "):
                        continue
                    data_str = raw_line[6:].strip()
                    if data_str == "[DONE]":
                        break

                    chunk = json.loads(data_str)
                    choices = chunk.get("choices") or []
                    first = choices[0] if choices else {}
                    if first.get("finish_reason"):
                        last_finish = str(first["finish_reason"])
                    truncated = last_finish.lower() == "length"

                    delta = ((first.get("delta") or {}).get("content")) or ""
                    usage = chunk.get("usage") or (chunk.get("x_groq") or {}).get("usage") or {}
                    tokens_in = int(usage.get("prompt_tokens") or 0)
                    tokens_out = int(usage.get("completion_tokens") or 0)

                    if delta:
                        emitted_any = True
                    if delta or tokens_in or tokens_out:
                        yield delta, tokens_in, tokens_out, truncated

                if not emitted_any:
                    raise ProviderCallError(
                        f"Empty stream from groq:{model_id} (finish_reason={last_finish or 'unknown'})",
                        is_token_or_rate_limit=last_finish.lower() == "length",
                    )
    except ProviderCallError:
        raise
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        raise ProviderCallError(f"Groq stream error: {exc}") from exc


def _dispatch_provider_stream(
    spec: str,
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, AsyncGenerator[tuple[str, int, int, bool], None]]:
    provider, model_id = parse_model_spec(spec)
    if provider == "groq":
        return provider, _stream_groq(model_id, prompt, history)
    if provider == "gemini":
        return provider, _stream_gemini(model_id, prompt, history)
    raise ProviderCallError(f"Unsupported provider: {provider}")


def prepare_chat_stream(
    identity: AIIdentity,
    prompt: str,
    feature: str = "ai_routing",
    use_cache: bool = True,
    conversation_id: int | None = None,
) -> dict[str, Any]:
    """Runs validation, cache lookup, and quota checks BEFORE StreamingResponse starts.
    Raises HTTPException(400/429) cleanly just like route_and_generate().
    """
    started = time.perf_counter()
    cleaned = prompt.strip() if prompt else ""
    p_hash = hash_prompt(cleaned or "empty")
    est_tokens = estimate_input_tokens(cleaned) if cleaned else 0

    if not cleaned or len(cleaned) > MAX_PROMPT_CHARS or est_tokens > MAX_ESTIMATED_INPUT_TOKENS:
        latency_ms = int((time.perf_counter() - started) * 1000)
        if not cleaned:
            reason = "Prompt cannot be empty"
        elif len(cleaned) > MAX_PROMPT_CHARS:
            reason = f"Prompt exceeds {MAX_PROMPT_CHARS} characters (~{est_tokens} tokens)"
        else:
            reason = (
                f"Input token limit exceeded (~{est_tokens} > {MAX_ESTIMATED_INPUT_TOKENS} tokens). "
                "Shorten your prompt and retry."
            )

        _log_routing_event(
            identity,
            feature,
            error_message=reason,
            prompt_hash=p_hash,
            tier=None,
            model=None,
            reason=reason,
            cache_hit=False,
            fallback_used=False,
            status="rejected_input",
            tokens_in=est_tokens,
            tokens_out=0,
            latency_ms=latency_ms,
        )
        raise HTTPException(status_code=400, detail=reason)

    settings = get_institute_settings(identity.institute_id)
    daily_limit: int = settings["daily_limit"]
    mode: str = settings["mode"]
    used_today = get_user_daily_usage(identity.institute_id, identity.user_id)
    tier, reason = classify_prompt(cleaned)

    conversation_row = _find_conversation(identity, conversation_id)
    history: list[dict[str, str]] = []
    if conversation_row is not None:
        history = _load_sliding_window(identity, int(conversation_row["id"]), est_tokens)

    effective_use_cache = should_use_cache(
        cleaned_prompt=cleaned,
        requested_use_cache=use_cache,
        has_history=bool(history),
    )

    # Fast path: cache hit (returns $0.00, does not consume quota)
    if effective_use_cache:
        cached = get_cached_response(identity.institute_id, mode, p_hash)
        if cached:
            latency_ms = int((time.perf_counter() - started) * 1000)
            cached_model = cached["model"]
            cached_provider, _ = parse_model_spec(cached_model)
            cached_tier = cached.get("tier") or tier
            cache_reason = f"{reason} [mode={mode}, cache_hit]"

            _log_routing_event(
                identity,
                feature,
                prompt_hash=p_hash,
                tier=cached_tier,
                model=cached_model,
                reason=cache_reason,
                cache_hit=True,
                fallback_used=False,
                status="cache_hit",
                tokens_in=0,
                tokens_out=0,
                latency_ms=latency_ms,
            )

            if conversation_row is None:
                conversation_row = create_conversation(
                    identity,
                    title=normalize_prompt(cleaned)[:60] or None,
                    feature=feature,
                )

            _save_conversation_turn(
                identity=identity,
                conversation=conversation_row,
                user_prompt=cleaned,
                assistant_reply=cached["reply"],
                tier=cached_tier,
                model=cached_model,
                tokens_in=0,
                tokens_out=0,
                cost_usd=0.0,
            )

            return {
                "cached_payload": {
                    "type": "done",
                    "reply": cached["reply"],
                    "conversation_id": int(conversation_row["id"]),
                    "institute_id": identity.institute_id,
                    "user_id": identity.user_id,
                    "role": identity.role,
                    "mode": mode,
                    "tier": cached_tier,
                    "provider": cached_provider,
                    "model": cached_model,
                    "reason": cache_reason,
                    "cache_hit": True,
                    "fallback_used": False,
                    "truncated": False,
                    "aborted": False,
                    "tokens_in": 0,
                    "tokens_out": 0,
                    "cost_usd": 0.0,
                    "latency_ms": latency_ms,
                    "quota_used": used_today,
                    "quota_limit": daily_limit,
                }
            }

    if used_today >= daily_limit:
        latency_ms = int((time.perf_counter() - started) * 1000)
        quota_reason = f"Daily quota reached ({used_today}/{daily_limit}) for {identity.institute_id}"
        _log_routing_event(
            identity,
            feature,
            error_message=quota_reason,
            prompt_hash=p_hash,
            tier=tier,
            model=None,
            reason=quota_reason,
            cache_hit=False,
            fallback_used=False,
            status="quota_exceeded",
            tokens_in=0,
            tokens_out=0,
            latency_ms=latency_ms,
        )
        raise HTTPException(status_code=429, detail=quota_reason)

    est_total_input_tokens = est_tokens + sum(
        estimate_input_tokens(m["content"]) for m in history
    )

    return {
        "cached_payload": None,
        "started": started,
        "identity": identity,
        "feature": feature,
        "cleaned": cleaned,
        "p_hash": p_hash,
        "est_total_input_tokens": est_total_input_tokens,
        "mode": mode,
        "tier": tier,
        "reason": reason,
        "daily_limit": daily_limit,
        "used_today": used_today,
        "conversation_row": conversation_row,
        "history": history,
        "effective_use_cache": effective_use_cache,
    }


async def stream_prepared_chat(
    ctx: dict[str, Any],
    is_disconnected: Callable[[], Awaitable[bool]],
) -> AsyncGenerator[dict[str, Any], None]:
    """Streams SSE payloads, supports cross-provider fallback before chunk 1,
    and bills partial tokens in `finally:` if the user clicks Stop.
    """
    if ctx.get("cached_payload") is not None:
        yield ctx["cached_payload"]
        return

    started: float = ctx["started"]
    identity: AIIdentity = ctx["identity"]
    feature: str = ctx["feature"]
    cleaned: str = ctx["cleaned"]
    p_hash: str = ctx["p_hash"]
    est_total_in: int = ctx["est_total_input_tokens"]
    mode: str = ctx["mode"]
    tier: str = ctx["tier"]
    reason: str = ctx["reason"]
    daily_limit: int = ctx["daily_limit"]
    used_today: int = ctx["used_today"]
    conversation_row: dict[str, Any] | None = ctx["conversation_row"]
    history: list[dict[str, str]] = ctx["history"]
    effective_use_cache: bool = ctx["effective_use_cache"]

    candidates = ROUTING_TABLE[mode][tier]
    errors: list[str] = []
    limit_failures = 0

    active_spec: str | None = None
    active_provider: str | None = None
    active_fallback = False
    chunks: list[str] = []
    provider_tokens_in = 0
    provider_tokens_out = 0
    truncated = False
    completed = False
    aborted = False
    interrupted: str | None = None

    try:
        for idx, candidate_spec in enumerate(candidates):
            active_spec = candidate_spec
            active_fallback = idx > 0
            chunks = []
            provider_tokens_in = 0
            provider_tokens_out = 0
            truncated = False

            try:
                active_provider, gen = _dispatch_provider_stream(
                    candidate_spec, cleaned, history
                )
                async for delta, t_in, t_out, is_trunc in gen:
                    if await is_disconnected():
                        aborted = True
                        return

                    if t_in > 0:
                        provider_tokens_in = t_in
                    if t_out > 0:
                        provider_tokens_out = t_out
                    truncated = truncated or is_trunc

                    if delta:
                        # Create thread on first real chunk so failed providers don't create empty threads
                        if conversation_row is None:
                            conversation_row = create_conversation(
                                identity,
                                title=normalize_prompt(cleaned)[:60] or None,
                                feature=feature,
                            )

                        chunks.append(delta)
                        partial_text = "".join(chunks)
                        run_in = provider_tokens_in or est_total_in
                        run_out = provider_tokens_out or estimate_input_tokens(partial_text)
                        run_cost = estimate_cost_usd(candidate_spec, run_in, run_out)

                        yield {
                            "type": "delta",
                            "delta": delta,
                            "conversation_id": int(conversation_row["id"]),
                            "tier": tier,
                            "provider": active_provider,
                            "model": candidate_spec,
                            "tokens_in": run_in,
                            "tokens_out": run_out,
                            "cost_usd": run_cost,
                            "quota_used": used_today + 1,
                            "quota_limit": daily_limit,
                        }

                # Stream finished normally
                completed = True
                reply = "".join(chunks).strip()
                latency_ms = int((time.perf_counter() - started) * 1000)
                tokens_in = provider_tokens_in or est_total_in
                tokens_out = provider_tokens_out or (estimate_input_tokens(reply) if reply else 0)
                status = "fallback_success" if active_fallback else "success"

                notes = [f"mode={mode}"]
                if active_fallback:
                    notes.append(f"fallback from {candidates[0]}")
                if truncated:
                    notes.append(f"output capped at {MAX_OUTPUT_TOKENS} tokens")
                full_reason = f"{reason} [{', '.join(notes)}]"

                cost_usd = _log_routing_event(
                    identity,
                    feature,
                    prompt_hash=p_hash,
                    tier=tier,
                    model=candidate_spec,
                    reason=full_reason,
                    cache_hit=False,
                    fallback_used=active_fallback,
                    status=status,
                    tokens_in=tokens_in,
                    tokens_out=tokens_out,
                    latency_ms=latency_ms,
                )

                if effective_use_cache and not truncated and reply:
                    save_cached_response(
                        institute_id=identity.institute_id,
                        mode=mode,
                        prompt_hash=p_hash,
                        tier=tier,
                        model=candidate_spec,
                        reply=reply,
                        tokens_in=tokens_in,
                        tokens_out=tokens_out,
                    )

                if conversation_row is None:
                    conversation_row = create_conversation(
                        identity,
                        title=normalize_prompt(cleaned)[:60] or None,
                        feature=feature,
                    )

                _save_conversation_turn(
                    identity=identity,
                    conversation=conversation_row,
                    user_prompt=cleaned,
                    assistant_reply=reply,
                    tier=tier,
                    model=candidate_spec,
                    tokens_in=tokens_in,
                    tokens_out=tokens_out,
                    cost_usd=cost_usd,
                )

                yield {
                    "type": "done",
                    "reply": reply,
                    "conversation_id": int(conversation_row["id"]),
                    "institute_id": identity.institute_id,
                    "user_id": identity.user_id,
                    "role": identity.role,
                    "mode": mode,
                    "tier": tier,
                    "provider": active_provider,
                    "model": candidate_spec,
                    "reason": full_reason,
                    "cache_hit": False,
                    "fallback_used": active_fallback,
                    "truncated": truncated,
                    "aborted": False,
                    "tokens_in": tokens_in,
                    "tokens_out": tokens_out,
                    "cost_usd": cost_usd,
                    "latency_ms": latency_ms,
                    "quota_used": used_today + 1,
                    "quota_limit": daily_limit,
                }
                return

            except (asyncio.CancelledError, GeneratorExit):
                aborted = True
                raise
            except ProviderCallError as exc:
                # Only fall back if nothing has been streamed to the user yet
                if chunks:
                    interrupted = str(exc)
                    yield {"type": "error", "detail": f"Stream interrupted: {exc}"}
                    return
                if exc.is_token_or_rate_limit:
                    limit_failures += 1
                errors.append(f"{candidate_spec}: {exc}")
            except Exception as exc:
                if chunks:
                    interrupted = str(exc)
                    yield {"type": "error", "detail": f"Stream interrupted: {exc}"}
                    return
                errors.append(f"{candidate_spec}: {exc}")

        # All candidates failed before emitting any tokens
        latency_ms = int((time.perf_counter() - started) * 1000)
        err_summary = "; ".join(errors)[:500]
        all_limited = limit_failures == len(candidates)
        fail_status = "token_limit_exceeded" if all_limited else "error"

        _log_routing_event(
            identity,
            feature,
            error_message=err_summary,
            prompt_hash=p_hash,
            tier=tier,
            model=candidates[0],
            reason=f"All candidate models failed ({fail_status}): {err_summary}",
            cache_hit=False,
            fallback_used=len(candidates) > 1,
            status=fail_status,
            tokens_in=est_total_in,
            tokens_out=0,
            latency_ms=latency_ms,
        )
        yield {"type": "error", "detail": f"All fallback models failed: {err_summary}"}

    finally:
        # Runs on user Stop or on a provider failure after text was sent
        if (aborted or interrupted) and not completed and active_spec:
            partial_reply = "".join(chunks).strip()
            latency_ms = int((time.perf_counter() - started) * 1000)
            tokens_in = provider_tokens_in or est_total_in
            tokens_out = provider_tokens_out or (
                estimate_input_tokens(partial_reply) if partial_reply else 0
            )

            notes = [f"mode={mode}", "stream_interrupted" if interrupted else "aborted_by_user"]
            if active_fallback:
                notes.append(f"fallback from {candidates[0]}")

            # Logs partial cost to ai_routing_logs; NEVER caches partial text
            cost_usd = _log_routing_event(
                identity,
                feature,
                error_message=interrupted[:500] if interrupted else "Stopped by user",
                prompt_hash=p_hash,
                tier=tier,
                model=active_spec,
                reason=f"{reason} [{', '.join(notes)}]",
                cache_hit=False,
                fallback_used=active_fallback,
                status="error" if interrupted else "aborted",
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                latency_ms=latency_ms,
            )

            if conversation_row is None:
                conversation_row = create_conversation(
                    identity,
                    title=normalize_prompt(cleaned)[:60] or None,
                    feature=feature,
                )

            marker = "*(Response interrupted)*" if interrupted else "*(Stopped by user)*"
            _save_conversation_turn(
                identity=identity,
                conversation=conversation_row,
                user_prompt=cleaned,
                assistant_reply=f"{partial_reply}\n\n{marker}".strip(),
                tier=tier,
                model=active_spec,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                cost_usd=cost_usd,
            )