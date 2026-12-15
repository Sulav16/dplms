from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel, Field

from core.security import Context, get_current_context, require_role
from services.ai_service import (
    AIIdentity,
    fetch_routing_logs,
    get_institute_settings,
    get_user_daily_usage,
    route_and_generate,
)

router = APIRouter(prefix="/ai", tags=["AI Routing"])


def get_ai_identity(
    ctx: Context = Depends(get_current_context),
    x_user_id: str = Header(default="demo-user"),
) -> AIIdentity:
    token_user_id = getattr(ctx, "user_id", None)
    user_id = (token_user_id or x_user_id or "demo-user").strip() or "demo-user"
    return AIIdentity(
        institute_id=ctx.institute_id,
        user_id=user_id,
        role=ctx.role,
    )


class ChatRequest(BaseModel):
    prompt: str = Field(..., description="User prompt to classify and route")
    feature: str = Field(default="ai_routing", description="Feature tag for telemetry")


@router.post("/chat")
def ai_chat(
    body: ChatRequest,
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    return route_and_generate(
        identity=identity,
        prompt=body.prompt,
        feature=body.feature,
    )


@router.get("/logs")
def get_ai_logs(
    limit: int = Query(default=50, ge=1, le=200),
    user_id: str | None = Query(default=None),
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    logs = fetch_routing_logs(
        identity=identity,
        limit=limit,
        filter_user_id=user_id,
    )
    return {
        "institute_id": identity.institute_id,
        "role": identity.role,
        "count": len(logs),
        "logs": logs,
    }


@router.get("/settings")
def get_ai_settings(
    ctx: Context = Depends(get_current_context),
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    require_role(ctx, "admin", "owner")
    settings = get_institute_settings(identity.institute_id)
    used_today = get_user_daily_usage(identity.institute_id, identity.user_id)
    return {
        **settings,
        "user_id": identity.user_id,
        "quota_used_today": used_today,
    }