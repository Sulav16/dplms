from datetime import datetime, timezone
import re
from typing import Any, Literal, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, field_validator

from core.supabase import supabase
from core.security import get_current_context
from services.notifications import (
    send_email_notification,
    send_sms_notification,
)

router = APIRouter(prefix="/api/v1/alerts-reminders", tags=["alerts-reminders"])

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
PHONE_RE = re.compile(r"^(\+977)?(9[678]\d{8})$|^\+?[1-9]\d{6,14}$")


def require_staff_or_admin(ctx=Depends(get_current_context)):
    role = str(
        getattr(ctx, "user_role", None)
        or getattr(ctx, "role", None)
        or ""
    ).lower()
    if role and role not in {"admin", "staff", "superadmin", "owner", "teacher"}:
        raise HTTPException(
            status_code=403,
            detail=f"Insufficient permissions for role: {role}",
        )
    return ctx


def validate_email_str(v: str) -> str:
    cleaned = v.strip()
    if not EMAIL_RE.match(cleaned):
        raise ValueError(f"Invalid email address: {v}")
    return cleaned


def validate_phone_str(v: str) -> str:
    cleaned = re.sub(r"[\s()\-]", "", v.strip())
    if not PHONE_RE.match(cleaned):
        raise ValueError(
            f"Invalid phone number: {v}. Use a valid 10-digit mobile number or E.164 format."
        )
    return cleaned


def _dispatch_delivery(
    channels: list[str],
    email: Optional[str],
    phone: Optional[str],
    subject: str,
    body: str,
) -> tuple[str, Optional[str]]:
    errors: list[str] = []
    any_succeeded = False

    if "email" in channels and email:
        ok, err = send_email_notification(email, subject, body)
        if ok:
            any_succeeded = True
        elif err:
            errors.append(f"Email: {err}")

    if "sms" in channels and phone:
        ok, err = send_sms_notification(phone, f"{subject}\n{body}")
        if ok:
            any_succeeded = True
        elif err:
            errors.append(f"SMS: {err}")

    if "in_app" in channels:
        any_succeeded = True

    if any_succeeded and not errors:
        return "sent", None
    if any_succeeded and errors:
        return "sent", " | ".join(errors)
    return "failed", " | ".join(errors) or "No valid delivery channel configured."


# ============================================================================
# Request Models
# ============================================================================

class RecipientTarget(BaseModel):
    recipient_id: str
    recipient_name: str
    recipient_role: Literal["student", "teacher"] = "student"
    recipient_email: str
    recipient_phone: str

    @field_validator("recipient_email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_str(v)

    @field_validator("recipient_phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return validate_phone_str(v)


class BatchAlertCreateRequest(BaseModel):
    subject: str
    draft_body: str
    category: str
    rule_type: Optional[str] = None
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    delivery_method: list[Literal["email", "sms", "in_app"]] = ["email"]
    recipients: list[RecipientTarget]
    send_immediately: bool = False
    scheduled_at: Optional[str] = None
    trigger_context: dict[str, Any] = {}


class NewDraftItem(BaseModel):
    student_id: str
    student_name: str
    category: str
    rule_type: str
    dedup_key: str
    trigger_context: dict[str, Any] = {}
    recipient_email: Optional[str] = None
    recipient_phone: Optional[str] = None
    subject: str
    draft_body: str


class BulkDraftRequest(BaseModel):
    drafts: list[NewDraftItem]


class DraftContentUpdateRequest(BaseModel):
    subject: str
    draft_body: str
    priority: Optional[Literal["low", "medium", "high", "urgent"]] = None
    scheduled_at: Optional[str] = None


class RuleCreateRequest(BaseModel):
    rule_type: str
    label: str
    threshold_value: float
    unit: str = "%"
    description: Optional[str] = None
    is_active: bool = True


class RuleUpdateRequest(BaseModel):
    threshold_value: float
    is_active: bool


class BulkActionIdsRequest(BaseModel):
    alert_ids: list[str]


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
# 1. Existing Recipients Lookup
# ============================================================================

@router.get("/recipients")
def list_existing_recipients(
    role: Literal["all", "student", "teacher"] = Query("all"),
    search: str = Query(""),
    group: str = Query("all"),
    ctx=Depends(require_staff_or_admin),
):
    results: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    search_lower = search.strip().lower()

    try:
        rows = (
            supabase.table("alerts_reminders")
            .select(
                "student_id, student_name, recipient_email, recipient_phone, recipient_role"
            )
            .eq("institute_id", ctx.institute_id)
            .execute()
            .data
            or []
        )
        for r in rows:
            uid = str(r.get("student_id") or "")
            if not uid or uid in seen_ids:
                continue

            rec_role = (r.get("recipient_role") or "student").lower()
            if role != "all" and rec_role != role:
                continue

            name = r.get("student_name") or ""
            email = r.get("recipient_email") or ""
            phone = str(r.get("recipient_phone") or "")

            if search_lower and not (
                search_lower in name.lower()
                or search_lower in email.lower()
                or search_lower in uid.lower()
            ):
                continue

            seen_ids.add(uid)
            results.append({
                "id": uid,
                "role": rec_role if rec_role in ("student", "teacher") else "student",
                "full_name": name,
                "email": email,
                "phone": phone,
                "external_code": uid[:8],
            })
    except Exception as e:
        print(f"Warning: could not query 'alerts_reminders' for recipients: {e}")

    return results


# ============================================================================
# 2. Dashboard Metrics & Alert Listing
# ============================================================================

@router.get("/dashboard")
def get_dashboard_metrics(ctx=Depends(require_staff_or_admin)):
    res = (
        supabase.table("alerts_reminders")
        .select("status,student_id")
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    rows = res.data or []
    return {
        "total": len(rows),
        "drafts": sum(1 for r in rows if r["status"] == "pending"),
        "scheduled": sum(1 for r in rows if r["status"] == "scheduled"),
        "sent": sum(1 for r in rows if r["status"] == "sent"),
        "failed": sum(1 for r in rows if r["status"] == "failed"),
        "total_recipients": len(
            {r["student_id"] for r in rows if r.get("student_id")}
        ),
    }


@router.get("/alerts")
def get_alerts(
    status: str = Query("all"),
    category: str = Query("all"),
    role: str = Query("all"),
    search: str = Query(""),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    ctx=Depends(require_staff_or_admin),
):
    q = (
        supabase.table("alerts_reminders")
        .select("*")
        .eq("institute_id", ctx.institute_id)
        .order("created_at", desc=True)
    )
    if status != "all":
        q = q.eq("status", status)
    if category != "all":
        q = q.eq("category", category)
    if role != "all":
        q = q.eq("recipient_role", role)

    rows = q.execute().data or []
    if search.strip():
        s = search.strip().lower()
        rows = [
            r
            for r in rows
            if s in (r.get("student_name") or "").lower()
            or s in (r.get("recipient_email") or "").lower()
            or s in (r.get("subject") or "").lower()
        ]

    start = (page - 1) * page_size
    end = start + page_size
    return rows[start:end]


# ============================================================================
# 3. Create Batch Alerts & Actually Send Immediately If Requested
# ============================================================================

@router.post("/alerts/batch")
def create_batch_alerts(
    payload: BatchAlertCreateRequest,
    ctx=Depends(require_staff_or_admin),
):
    if not payload.recipients:
        raise HTTPException(
            status_code=400, detail="At least one recipient is required."
        )
    if not payload.delivery_method:
        raise HTTPException(
            status_code=400, detail="Select at least one delivery method."
        )

    now = datetime.now(timezone.utc).isoformat()
    today_bucket = now[:10]
    batch_id = str(uuid.uuid4())
    user_id = getattr(ctx, "user_id", None)

    rows_to_insert: list[dict[str, Any]] = []
    sent_count = 0
    failed_count = 0

    for r in payload.recipients:
        try:
            rec_uuid = str(uuid.UUID(r.recipient_id))
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail=f"Recipient '{r.recipient_name}' is missing a valid database UUID.",
            )

        if payload.send_immediately:
            status, failure_reason = _dispatch_delivery(
                channels=payload.delivery_method,
                email=r.recipient_email,
                phone=r.recipient_phone,
                subject=payload.subject.strip(),
                body=payload.draft_body.strip(),
            )
            if status == "sent":
                sent_count += 1
            else:
                failed_count += 1
        elif payload.scheduled_at:
            status, failure_reason = "scheduled", None
        else:
            status, failure_reason = "pending", None

        subject_slug = re.sub(
            r"[^a-z0-9]+", "-", payload.subject.lower()
        ).strip("-")[:40]
        dedup_key = f"{ctx.institute_id}-{rec_uuid}-{payload.category}-{subject_slug}-{today_bucket}"

        rows_to_insert.append({
            "institute_id": ctx.institute_id,
            "batch_id": batch_id,
            "student_id": rec_uuid,
            "student_name": r.recipient_name,
            "recipient_role": r.recipient_role,
            "recipient_email": r.recipient_email,
            "recipient_phone": r.recipient_phone,
            "category": payload.category,
            "rule_type": payload.rule_type or payload.category,
            "priority": payload.priority,
            "delivery_method": payload.delivery_method,
            "dedup_key": dedup_key,
            "trigger_context": payload.trigger_context
            or {"source": "admin_composer"},
            "subject": payload.subject.strip(),
            "draft_body": payload.draft_body.strip(),
            "status": status,
            "failure_reason": failure_reason,
            "scheduled_at": payload.scheduled_at,
            "created_by": user_id,
            "approved_by": user_id if payload.send_immediately else None,
            "approved_at": now if payload.send_immediately else None,
            "sent_at": now if status == "sent" else None,
            "created_at": now,
            "updated_at": now,
        })

    try:
        res = (
            supabase.table("alerts_reminders")
            .upsert(
                rows_to_insert,
                on_conflict="institute_id,dedup_key",
                ignore_duplicates=True,
            )
            .execute()
        )
    except Exception as db_err:
        print(f"ERROR inserting batch alerts: {db_err}")
        raise HTTPException(status_code=500, detail=str(db_err))

    inserted = len(res.data or [])
    skipped_duplicates = len(rows_to_insert) - inserted

    return {
        "batch_id": batch_id,
        "inserted": inserted,
        "sent": sent_count,
        "failed": failed_count,
        "skipped_duplicates": skipped_duplicates,
    }


@router.post("/alerts/generate")
def generate_deduplicated_drafts(
    payload: BulkDraftRequest,
    ctx=Depends(require_staff_or_admin),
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

    try:
        res = (
            supabase.table("alerts_reminders")
            .upsert(
                rows,
                on_conflict="institute_id,dedup_key",
                ignore_duplicates=True,
            )
            .execute()
        )
    except Exception as db_err:
        print(f"ERROR generating drafts: {db_err}")
        raise HTTPException(status_code=500, detail=str(db_err))

    return {"inserted": len(res.data or [])}


# ============================================================================
# 4. Edit, Delete, Approve, Reject, Retry, and Bulk Send (All Dispatch Real Alerts)
# ============================================================================

@router.patch("/alerts/{alert_id}")
def update_draft(
    alert_id: str,
    payload: DraftContentUpdateRequest,
    ctx=Depends(require_staff_or_admin),
):
    update_data: dict[str, Any] = {
        "subject": payload.subject.strip(),
        "draft_body": payload.draft_body.strip(),
        "edited_by": getattr(ctx, "user_id", None),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if payload.priority:
        update_data["priority"] = payload.priority
    if payload.scheduled_at is not None:
        update_data["scheduled_at"] = payload.scheduled_at
        update_data["status"] = "scheduled" if payload.scheduled_at else "pending"

    res = (
        supabase.table("alerts_reminders")
        .update(update_data)
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .in_("status", ["pending", "scheduled"])
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Editable draft not found.")
    return res.data[0]


@router.delete("/alerts/{alert_id}")
def delete_draft(alert_id: str, ctx=Depends(require_staff_or_admin)):
    res = (
        supabase.table("alerts_reminders")
        .delete()
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .in_("status", ["pending", "scheduled"])
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=404, detail="Draft not found or already sent."
        )
    return {"deleted": True, "id": alert_id}


@router.post("/alerts/{alert_id}/approve")
def approve_and_send_draft(alert_id: str, ctx=Depends(require_staff_or_admin)):
    now = datetime.now(timezone.utc).isoformat()
    existing_res = (
        supabase.table("alerts_reminders")
        .select("*")
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .in_("status", ["pending", "scheduled"])
        .single()
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(
            status_code=400, detail="Draft not found or already processed."
        )

    draft = existing_res.data
    channels = draft.get("delivery_method") or ["email"]
    status, failure_reason = _dispatch_delivery(
        channels=channels,
        email=draft.get("recipient_email"),
        phone=draft.get("recipient_phone"),
        subject=draft.get("subject", ""),
        body=draft.get("draft_body", ""),
    )

    update_data: dict[str, Any] = {
        "status": status,
        "failure_reason": failure_reason,
        "approved_at": now,
        "sent_at": now if status == "sent" else None,
        "updated_at": now,
    }
    if getattr(ctx, "user_id", None):
        update_data["approved_by"] = ctx.user_id

    res = (
        supabase.table("alerts_reminders")
        .update(update_data)
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    return res.data[0]


@router.post("/alerts/{alert_id}/reject")
def reject_draft(alert_id: str, ctx=Depends(require_staff_or_admin)):
    res = (
        supabase.table("alerts_reminders")
        .update({
            "status": "rejected",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .in_("status", ["pending", "scheduled"])
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=400, detail="Draft not found or already processed."
        )
    return res.data[0]


@router.post("/alerts/{alert_id}/retry")
def retry_failed_alert(alert_id: str, ctx=Depends(require_staff_or_admin)):
    now = datetime.now(timezone.utc).isoformat()
    existing_res = (
        supabase.table("alerts_reminders")
        .select("*")
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .single()
        .execute()
    )
    if not existing_res.data or existing_res.data.get("status") != "failed":
        raise HTTPException(
            status_code=400, detail="Only failed alerts can be retried."
        )

    draft = existing_res.data
    channels = draft.get("delivery_method") or ["email"]
    status, failure_reason = _dispatch_delivery(
        channels=channels,
        email=draft.get("recipient_email"),
        phone=draft.get("recipient_phone"),
        subject=draft.get("subject", ""),
        body=draft.get("draft_body", ""),
    )

    res = (
        supabase.table("alerts_reminders")
        .update({
            "status": status,
            "failure_reason": failure_reason,
            "retry_count": int(draft.get("retry_count") or 0) + 1,
            "approved_by": getattr(ctx, "user_id", None),
            "sent_at": now if status == "sent" else None,
            "updated_at": now,
        })
        .eq("id", alert_id)
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    return res.data[0]


@router.post("/alerts/bulk-send")
def bulk_send_drafts(
    payload: BulkActionIdsRequest,
    ctx=Depends(require_staff_or_admin),
):
    if not payload.alert_ids:
        return {"sent": 0, "failed": 0}

    now = datetime.now(timezone.utc).isoformat()
    user_id = getattr(ctx, "user_id", None)

    drafts_res = (
        supabase.table("alerts_reminders")
        .select("*")
        .eq("institute_id", ctx.institute_id)
        .in_("id", payload.alert_ids)
        .in_("status", ["pending", "scheduled"])
        .execute()
    )
    drafts = drafts_res.data or []
    sent_count = 0
    failed_count = 0

    for draft in drafts:
        channels = draft.get("delivery_method") or ["email"]
        status, failure_reason = _dispatch_delivery(
            channels=channels,
            email=draft.get("recipient_email"),
            phone=draft.get("recipient_phone"),
            subject=draft.get("subject", ""),
            body=draft.get("draft_body", ""),
        )
        if status == "sent":
            sent_count += 1
        else:
            failed_count += 1

        update_data: dict[str, Any] = {
            "status": status,
            "failure_reason": failure_reason,
            "approved_at": now,
            "sent_at": now if status == "sent" else None,
            "updated_at": now,
        }
        if user_id:
            update_data["approved_by"] = user_id

        (
            supabase.table("alerts_reminders")
            .update(update_data)
            .eq("id", draft["id"])
            .eq("institute_id", ctx.institute_id)
            .execute()
        )

    return {"sent": sent_count, "failed": failed_count}


# ============================================================================
# 5. Configurable Threshold Rules
# ============================================================================

@router.get("/rules")
def get_alert_rules(ctx=Depends(require_staff_or_admin)):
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
    ctx=Depends(require_staff_or_admin),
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
    ctx=Depends(require_staff_or_admin),
):
    res = (
        supabase.table("alert_rules")
        .update({
            "threshold_value": payload.threshold_value,
            "is_active": payload.is_active,
            "updated_by": getattr(ctx, "user_id", None),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", rule_id)
        .eq("institute_id", ctx.institute_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Alert rule not found")
    return res.data[0]


# ============================================================================
# 6. AI Draft Refinement (Logs to `ai_logs`)
# ============================================================================

@router.post("/ai/refine")
def refine_draft_with_ai(
    payload: AiRefineRequest,
    ctx=Depends(require_staff_or_admin),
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