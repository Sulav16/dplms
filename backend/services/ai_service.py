"""One place for every AI call, so every call is logged the same way.

Usage:
    from services.ai_service import ask_ai
    result = ask_ai("Draft a fee reminder", user_id="u1", institute_id="SULAV", feature="fee_reminder")
    if result["ok"]:
        print(result["text"])
"""
import os
import time
import random

from dotenv import load_dotenv
from google import genai

from core.supabase import supabase

load_dotenv()

MODEL = "gemini-3.5-flash-lite"

# Estimated price in USD per 1 million tokens. Check Google's pricing page and
# update these if the price changes. The logged cost is an ESTIMATE.
INPUT_PRICE_PER_M = 0.30
OUTPUT_PRICE_PER_M = 2.50

_client = None


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        key = os.getenv("GEMINI_API_KEY", "")
        if not key or key.startswith("paste_"):
            raise RuntimeError("GEMINI_API_KEY is not set in backend/.env")
        _client = genai.Client(api_key=key)
    return _client


def _log_call(row: dict) -> None:
    """Save one row in ai_logs. Never crash the request if logging fails."""
    try:
        supabase.table("ai_logs").insert(row).execute()
    except Exception as e:
        # Most likely the ai_logs table does not exist yet (see sql/ai_logs.sql).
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
