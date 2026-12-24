from datetime import datetime, timezone
from typing import Any, Literal, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.supabase import supabase
from core.security import get_current_context

router = APIRouter(prefix="/api/v1/alerts-reminders", tags=["alerts-reminders"])


# ============================================================================
# Request Models
# ============================================================================

class RuleUpdateRequest(BaseModel):
    threshold_value: float
    is_active: bool


class RuleCreateRequest(BaseModel):
    rule_type: str
    label: str
    threshold_value: float
    unit: str = "%"
    description: Optional[str] = None
    is_active: bool = True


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


class ConsolidatedAlertItem(BaseModel):
    id: Optional[str] = None
    rule_type: str = "low_attendance"
    subject: str
    draft_body: str
    trigger_context: dict[str, Any] = {}


class BulkEmailRequest(BaseModel):
    recipient_email: Optional[str] = None
    recipient_phone: Optional[str] = None
    student_id: Optional[str] = None
    student_name: str
    alerts: list[ConsolidatedAlertItem]
    institute_id: Optional[str] = None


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


@router.post("/rules")
def create_alert_rule(
    payload: RuleCreateRequest,
    ctx=Depends(get_current_context),
):
    now = datetime.now(timezone.utc).isoformat()
    insert_data: dict[str, Any] = {
        **payload.model_dump(),
        "institute_id": ctx.institute_id,
        "updated_at": now,
    }
    if getattr(ctx, "user_id", None):
        insert_data["updated_by"] = ctx.user_id

    res = supabase.table("alert_rules").insert(insert_data).execute()
    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to create alert rule")
    return res.data[0]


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

    rows = []
    for d in payload.drafts:
        row = d.model_dump()
        row["institute_id"] = ctx.institute_id
        try:
            row["student_id"] = str(uuid.UUID(row["student_id"]))
        except ValueError:
            row["student_id"] = str(uuid.uuid4())
        rows.append(row)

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
# 3. Consolidated Bulk Email Sending (matches alertsService.ts)
# ============================================================================

@router.post("/emails/bulk")
def send_bulk_emails(
    payload: BulkEmailRequest,
    ctx=Depends(get_current_context),
):
    if not payload.alerts:
        raise HTTPException(status_code=400, detail="No alerts provided.")

    now = datetime.now(timezone.utc).isoformat()
    user_id = getattr(ctx, "user_id", None)
    institute_id = ctx.institute_id

    try:
        student_uuid = (
            str(uuid.UUID(payload.student_id))
            if payload.student_id
            else str(uuid.uuid4())
        )
    except ValueError:
        student_uuid = str(uuid.uuid4())

    sent_count = 0

    for alert in payload.alerts:
        if alert.id and not alert.id.startswith("local-"):
            update_data: dict[str, Any] = {
                "status": "sent",
                "approved_at": now,
                "sent_at": now,
                "updated_at": now,
            }
            if user_id:
                update_data["approved_by"] = user_id

            (
                supabase.table("alerts_reminders")
                .update(update_data)
                .eq("id", alert.id)
                .eq("institute_id", institute_id)
                .execute()
            )
        else:
            category = (
                "fee_reminder"
                if alert.rule_type == "fee_reminder"
                else "academic_warning"
            )
            insert_data: dict[str, Any] = {
                "institute_id": institute_id,
                "student_id": student_uuid,
                "student_name": payload.student_name,
                "category": category,
                "rule_type": alert.rule_type or "low_attendance",
                "dedup_key": f"{institute_id}-manual-{uuid.uuid4()}",
                "trigger_context": alert.trigger_context or {"source": "manual_alert"},
                "recipient_email": payload.recipient_email,
                "recipient_phone": payload.recipient_phone,
                "subject": alert.subject,
                "draft_body": alert.draft_body,
                "status": "sent",
                "approved_at": now,
                "sent_at": now,
                "created_at": now,
                "updated_at": now,
            }
            if user_id:
                insert_data["approved_by"] = user_id

            supabase.table("alerts_reminders").insert(insert_data).execute()

        sent_count += 1

    return {
        "status": "ok",
        "sent_count": sent_count,
        "sent_at": now,
    }


# ============================================================================
# 4. AI Draft Refinement (Logs to `ai_logs`)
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