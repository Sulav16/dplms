from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel, Field
import json
from fastapi import Request
from fastapi.responses import StreamingResponse

from core.security import Context, get_current_context, require_role
from services.ai_service import (
    AIIdentity,
    create_conversation,
    delete_conversation,
    fetch_routing_logs,
    get_conversation_messages,
    get_institute_settings,
    get_user_daily_usage,
    list_conversations,
    route_and_generate,
    prepare_chat_stream,
    stream_prepared_chat,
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
    use_cache: bool = Field(default=True, description="Use tenant-scoped response cache")
    conversation_id: int | None = Field(
        default=None,
        description="Existing conversation ID; omit, pass 0/null, or pass an unmatched ID to start a new thread",
    )


@router.post("/chat")
def ai_chat(
    body: ChatRequest,
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    return route_and_generate(
        identity=identity,
        prompt=body.prompt,
        feature=body.feature,
        use_cache=body.use_cache,
        conversation_id=body.conversation_id,
    )
    
@router.post("/chat/stream")
async def ai_chat_stream(
    req: ChatRequest,
    request: Request,
    identity: AIIdentity = Depends(get_ai_identity),
):
    ctx = prepare_chat_stream(
        identity=identity,
        prompt=req.prompt,
        feature=req.feature,
        use_cache=req.use_cache,
        conversation_id=req.conversation_id,
    )

    async def sse_events():
        gen = stream_prepared_chat(ctx, request.is_disconnected)
        try:
            async for event in gen:
                yield f"data: {json.dumps(event)}\n\n"
        finally:
            # Forces stream_prepared_chat's finally block to run immediately on Stop
            await gen.aclose()

    return StreamingResponse(
        sse_events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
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


class CreateConversationRequest(BaseModel):
    title: str | None = Field(default=None, max_length=100)
    feature: str = Field(default="ai_routing", max_length=100)


@router.post("/conversations")
def post_ai_conversation(
    body: CreateConversationRequest | None = None,
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    conv = create_conversation(
        identity,
        title=body.title if body else None,
        feature=body.feature if body else "ai_routing",
    )
    return {"conversation": conv}


@router.get("/conversations")
def get_ai_conversations(
    limit: int = Query(default=30, ge=1, le=100),
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    conversations = list_conversations(identity, limit=limit)
    return {
        "institute_id": identity.institute_id,
        "user_id": identity.user_id,
        "count": len(conversations),
        "conversations": conversations,
    }


@router.get("/conversations/{conversation_id}/messages")
def get_ai_conversation_history(
    conversation_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    messages = get_conversation_messages(identity, conversation_id, limit=limit)
    return {
        "conversation_id": conversation_id,
        "count": len(messages),
        "messages": messages,
    }


@router.delete("/conversations/{conversation_id}")
def remove_ai_conversation(
    conversation_id: int,
    identity: AIIdentity = Depends(get_ai_identity),
) -> dict[str, Any]:
    delete_conversation(identity, conversation_id)
    return {"ok": True, "conversation_id": conversation_id}