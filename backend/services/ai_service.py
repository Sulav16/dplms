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

import hashlib
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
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

    try:
        response = _get_client().models.generate_content(model=MODEL, contents=prompt)
        text = response.text
        usage = response.usage_metadata
        if usage:
            input_tokens = usage.prompt_token_count or 0
            output_tokens = (usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0)
    except Exception as e:
        error = str(e)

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
            .in_("status", ["success", "fallback_success"])
            .gte("created_at", start_of_day)
            .execute()
        )
        if res.count is not None:
            return int(res.count)
        return len(res.data or [])
    except Exception:
        return 0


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
        "status": "success" if row.get("status") in {"success", "fallback_success"} else "error",
        "error_message": error_message,
    })

    return cost_usd


def _call_gemini(model_id: str, prompt: str) -> tuple[str, int, int, bool]:
    try:
        response = _get_client().models.generate_content(
            model=model_id,
            contents=prompt,
            config=types.GenerateContentConfig(max_output_tokens=MAX_OUTPUT_TOKENS),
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


def _call_groq(model_id: str, prompt: str) -> tuple[str, int, int, bool]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ProviderCallError("GROQ_API_KEY is not set in backend/.env")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model_id,
        "messages": [{"role": "user", "content": prompt}],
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


def _dispatch_provider(spec: str, prompt: str) -> tuple[str, str, int, int, bool]:
    provider, model_id = parse_model_spec(spec)
    if provider == "groq":
        reply, tokens_in, tokens_out, truncated = _call_groq(model_id, prompt)
    elif provider == "gemini":
        reply, tokens_in, tokens_out, truncated = _call_gemini(model_id, prompt)
    else:
        raise ProviderCallError(f"Unsupported provider: {provider}")
    return provider, reply, tokens_in, tokens_out, truncated


def route_and_generate(
    identity: AIIdentity,
    prompt: str,
    feature: str = "ai_routing",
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
                candidate_spec, cleaned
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

            return {
                "reply": reply,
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