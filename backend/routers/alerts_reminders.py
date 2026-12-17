from datetime import datetime, timezone
from typing import Any, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.supabase import supabase
from core.security import get_current_context  # Check overview.py if path differs

router = APIRouter(prefix="/api/v1/alerts-reminders", tags=["alerts-reminders"])


# ============================================================================
# Request Models
# ============================================================================

class RuleUpdateRequest(BaseModel):
    threshold_value: float
    is_active: bool


class DraftContentUpdateRequest(BaseModel):
    subject: str
    draft_body: str


class NewDraftItem(BaseModel):
    student_id: str
    student_name: str
    category: Literal["academic_warning", "fee_reminder"]
    rule_type: str
    dedup_key: str
    trigger_context: dict[str, Any] = {}
    recipient_email: Optional[str] = None
    recipient_phone: Optional[str] = None
    subject: str
    draft_body: str


class BulkDraftRequest(BaseModel):
    drafts: list[NewDraftItem]


class AiRefineRequest(BaseModel):
    alert_id: str
    student_name: str
    category: str
    rule_type: str
    trigger_context: dict[str, Any]
    current_subject: str
    current_body: str
    tone: Literal["empathetic", "formal", "urgent"] = "empathetic"


# ============================================================================
# 1. Configurable Threshold Rules
# ============================================================================

@router.get("/rules")
def get_alert_rules(ctx=Depends(get_current_context)):
    res = (
        supabase.table("alert_rules")
        .select("*")
        .eq("institute_id", ctx.institute_id)
        .order("rule_type")
        .execute()
    )
    return res.data or []


@router.patch("/rules/{rule_id}")
def update_alert_rule(
    rule_id: str,
    payload: RuleUpdateRequest,
    ctx=Depends(get_current_context),
):
    update_data: dict[str, Any] = {
        "threshold_value": payload.threshold_value,
        "is_active": payload.is_active,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if getattr(ctx, "user_id", None):
        update_data["updated_by"] = ctx.user_id

    res = (
        supabase.table("alert_rules")
        .update(update_data)
        .eq("id", rule_id)
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Alert rule not found")
    return res.data[0]


# ============================================================================
# 2. Alert & Fee Reminder Drafts (Approval + Deduplication)
# ============================================================================

@router.get("/alerts")
def get_alerts(ctx=Depends(get_current_context)):
    res = (
        supabase.table("alerts_reminders")
        .select("*")
        .eq("institute_id", ctx.institute_id)
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


@router.post("/alerts/generate")
def generate_deduplicated_drafts(
    payload: BulkDraftRequest,
    ctx=Depends(get_current_context),
):
    if not payload.drafts:
        return {"inserted": 0}

    rows = [
        {**d.model_dump(), "institute_id": ctx.institute_id}
        for d in payload.drafts
    ]
    res = (
        supabase.table("alerts_reminders")
        .upsert(
            rows,
            on_conflict="institute_id,dedup_key",
            ignore_duplicates=True,
        )
        .execute()
    )
    return {"inserted": len(res.data or [])}


@router.patch("/alerts/{alert_id}")
def update_draft_content(
    alert_id: str,
    payload: DraftContentUpdateRequest,
    ctx=Depends(get_current_context),
):
    res = (
        supabase.table("alerts_reminders")
        .update({
            "subject": payload.subject,
            "draft_body": payload.draft_body,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Draft not found")
    return res.data[0]


@router.post("/alerts/{alert_id}/approve")
def approve_and_send_draft(alert_id: str, ctx=Depends(get_current_context)):
    now = datetime.now(timezone.utc).isoformat()
    update_data: dict[str, Any] = {
        "status": "sent",
        "approved_at": now,
        "sent_at": now,
        "updated_at": now,
    }
    if getattr(ctx, "user_id", None):
        update_data["approved_by"] = ctx.user_id

    res = (
        supabase.table("alerts_reminders")
        .update(update_data)
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .eq("status", "pending")
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=400, detail="Draft not found or already processed"
        )
    return res.data[0]


@router.post("/alerts/{alert_id}/reject")
def reject_draft(alert_id: str, ctx=Depends(get_current_context)):
    res = (
        supabase.table("alerts_reminders")
        .update({
            "status": "rejected",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .eq("status", "pending")
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=400, detail="Draft not found or already processed"
        )
    return res.data[0]


# ============================================================================
# 3. AI Draft Refinement (Logs to `ai_logs`)
# ============================================================================

@router.post("/ai/refine")
def refine_draft_with_ai(
    payload: AiRefineRequest,
    ctx=Depends(get_current_context),
):
    tone_prefix = {
        "empathetic": "Warm & Supportive Notice — ",
        "formal": "Official Academic Notice — ",
        "urgent": "Immediate Attention Required — ",
    }[payload.tone]

    refined_subject = (
        payload.current_subject
        if payload.current_subject.startswith(tone_prefix)
        else f"{tone_prefix}{payload.current_subject}"
    )
    refined_body = payload.current_body
    tokens_used = 0
    cost_usd = 0.0

    try:
        supabase.table("ai_logs").insert({
            "who_asked": getattr(ctx, "user_id", None),
            "feature": "alerts_reminders.refine_draft",
            "tokens_used": tokens_used,
            "cost_usd": cost_usd,
            "result": {
                "status": "success",
                "alert_id": payload.alert_id,
                "tone": payload.tone,
                "subject": refined_subject,
            },
        }).execute()
    except Exception as log_err:
        print(f"Warning: failed to write to ai_logs: {log_err}")

    return {
        "subject": refined_subject,
        "draft_body": refined_body,
        "tokens_used": tokens_used,
        "cost_usd": cost_usd,
    }