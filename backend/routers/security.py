"""Verified caller information, private file access and document inspection."""

import json
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.routing import APIRoute

from core.security import (
    AUDIT_READER_ROLES,
    FILE_ACCESS_SECONDS,
    AuditEvent,
    AuditUnavailable,
    AuthenticatedIdentity,
    FileGrantExpired,
    TenantDenied,
    UntrustedDocument,
    VerifiedContext,
    audit_security,
    download_private_file,
    get_verified_context,
    inspect_document,
    issue_file_access,
    logout_session,
    request_auth,
    revoke_provider_session,
    security_config,
    verify_membership,
    require_same_institute,
    require_verified_identity,
    require_verified_role,
    security_events,
    security_permissions,
)


def _audit_error(request: Request, exc: HTTPException) -> None:
    if not hasattr(request.state, "verified_caller"):
        identity = getattr(exc, "verified_identity", None)
        if isinstance(identity, AuthenticatedIdentity):
            request.state.verified_identity = identity
            audit_security(request, AuditEvent.AUTH_OK)
        if exc.status_code == 403:
            audit_security(request, AuditEvent.MEMBERSHIP_DENIED)
        elif exc.status_code == 401:
            audit_security(request, AuditEvent.AUTH_FAILED)
        else:
            audit_security(request, AuditEvent.AUTH_UNAVAILABLE)
    elif isinstance(exc, TenantDenied):
        audit_security(request, AuditEvent.TENANT_DENIED)
    elif isinstance(exc, FileGrantExpired):
        audit_security(request, AuditEvent.FILE_EXPIRED)
    elif request.scope["endpoint"] in (file_access, download):
        audit_security(request, AuditEvent.FILE_UNAVAILABLE if exc.status_code == 503
                       else AuditEvent.FILE_DENIED)
    elif exc.status_code == 403:
        audit_security(request, AuditEvent.PERMISSION_DENIED)


class _AuditedRoute(APIRoute):
    """Capture dependency failures too, without changing HTTP errors or challenges."""

    def get_route_handler(self):
        handle = super().get_route_handler()

        async def audited(request: Request):
            try:
                response = await handle(request)
            except AuditUnavailable:
                # Never retry a failed audit write as another security event.
                raise
            except HTTPException as exc:
                await run_in_threadpool(_audit_error, request, exc)
                exc.headers = {**(exc.headers or {}), "X-Request-ID": str(request.state.audit_request_id)}
                raise
            response.headers["X-Request-ID"] = str(request.state.audit_request_id)
            return response

        return audited


router = APIRouter(prefix="/api/v1/security", tags=["security"], route_class=_AuditedRoute)


def _caller(request: Request, response: Response,
            ctx: VerifiedContext = Depends(get_verified_context)) -> VerifiedContext:
    response.headers["Cache-Control"] = "no-store"
    return _audit_caller(request, ctx)


def _audit_caller(request: Request, ctx: VerifiedContext) -> VerifiedContext:
    request.state.verified_caller = require_verified_identity(ctx)
    audit_security(request, AuditEvent.AUTH_OK)
    # Explicit targets can only narrow the verified scope, even on routes
    # that otherwise ignore query parameters. Check duplicate values too.
    for target in request.query_params.getlist("institute_id"):
        require_same_institute(ctx, target)
    return ctx


def _password_login(request: Request, email: str, password: str) -> dict:
    import httpx
    from supabase_auth.errors import AuthApiError

    config = security_config(request)
    unavailable = HTTPException(503, "Authentication unavailable")
    try:
        with httpx.Client(trust_env=False, follow_redirects=False, timeout=10) as client:
            auth = request_auth(config, client)
            result = auth.sign_in_with_password({"email": email, "password": password})
            session = result.session
    except AuthApiError as exc:
        if exc.status in (400, 401, 403, 422):
            raise HTTPException(401, "Invalid credentials") from None
        if exc.status == 429:
            raise HTTPException(429, "Too many requests") from None
        raise unavailable from None
    except Exception:
        raise unavailable from None
    if not session or not session.access_token:
        raise unavailable

    token = session.access_token
    try:
        ctx = verify_membership(config, token)
        _audit_caller(request, ctx)
    except HTTPException:
        # Do not leave a newly created session active after a denied login.
        try:
            revoke_provider_session(config, token)
        except HTTPException:
            pass
        raise
    return {"access_token": token, "expires_in": session.expires_in}


@router.post("/login")
async def login(request: Request, response: Response):
    """Sign in with email and password. Never return refresh tokens or user metadata."""
    payload = await _read_json(request, 8192)
    if (not isinstance(payload, dict) or payload.keys() != {"email", "password"}
            or not all(isinstance(value, str) and value.strip() for value in payload.values())):
        raise HTTPException(422, "Expected email and password")
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    return await run_in_threadpool(_password_login, request, payload["email"].strip(), payload["password"])


@router.post("/logout", status_code=204)
def logout(request: Request, ctx: VerifiedContext = Depends(_caller)):
    logout_session(request, ctx)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/me")
def me(ctx: VerifiedContext = Depends(_caller)):
    return {
        "data": {"user_id": ctx.user_id, "institute_id": ctx.institute_id, "role": ctx.role},
        "error": None,
        "meta": {"institute_id": ctx.institute_id},
    }


@router.get("/permissions")
def permissions(ctx: VerifiedContext = Depends(_caller)):
    """List the verified caller's security actions within their current institute."""
    return {
        "data": {"role": ctx.role, "permissions": security_permissions(ctx)},
        "error": None,
        "meta": {"institute_id": ctx.institute_id},
    }


@router.post("/files/{file_id}/access")
def file_access(file_id: UUID, request: Request, ctx: VerifiedContext = Depends(_caller)):
    grant = issue_file_access(request, ctx, file_id)
    audit_security(request, AuditEvent.FILE_OK)
    return {
        "data": {"access_token": grant, "expires_in": FILE_ACCESS_SECONDS},
        "error": None,
        "meta": {"institute_id": ctx.institute_id},
    }


@router.get("/files/{file_id}/download", response_class=Response)
def download(file_id: UUID, request: Request, ctx: VerifiedContext = Depends(_caller)):
    """Send both Authorization: Bearer and X-File-Access on every request."""
    content = download_private_file(request, ctx, file_id)
    audit_security(request, AuditEvent.FILE_OK)
    return Response(
        content,
        media_type="application/octet-stream",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": "attachment",
            "X-Content-Type-Options": "nosniff",
        },
    )


_MAX_DOCUMENT_BYTES = 256 * 1024


async def _read_json(request: Request, limit: int):
    # Bound input and prevent validation errors from echoing passwords or document text.
    media_type = request.headers.get("content-type", "").partition(";")[0]
    if media_type.strip().lower() != "application/json":
        raise HTTPException(415, "Expected application/json")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > limit:
            raise HTTPException(413, "Request too large")
        body.extend(chunk)
    try:
        return json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):
        raise HTTPException(422, "Invalid JSON request") from None


async def _read_document(request: Request) -> UntrustedDocument:
    payload = await _read_json(request, _MAX_DOCUMENT_BYTES)
    if not isinstance(payload, dict) or payload.keys() != {"text"}:
        raise HTTPException(422, "Expected only document text")
    text = payload["text"]
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "Expected non-empty document text")
    return UntrustedDocument(text)


@router.post(
    "/documents/inspect",
    openapi_extra={
        "requestBody": {
            "required": True,
            "description": "Extracted text only. Maximum JSON request size is 256 KiB.",
            "content": {"application/json": {"schema": {
                "type": "object",
                "properties": {"text": {"type": "string", "minLength": 1}},
                "required": ["text"],
                "additionalProperties": False,
            }}},
        }
    },
)
async def document_inspection(request: Request, ctx: VerifiedContext = Depends(_caller)):
    """Accept a JSON object with one string field, `text`. Flags never confer trust."""
    document = await _read_document(request)
    flags = inspect_document(document)
    if flags:
        await run_in_threadpool(audit_security, request, AuditEvent.SUSPICIOUS)
    return {
        "data": {"trusted": False, "suspicious": bool(flags), "flags": flags},
        "error": None,
        "meta": {"institute_id": ctx.institute_id},
    }


@router.get("/events")
def events(
    request: Request,
    ctx: VerifiedContext = Depends(_caller),
    limit: int = Query(25, ge=1, le=100),
    cursor: Optional[UUID] = None,
    institute_id: Optional[str] = None,
):
    """Newest first. An optional institute constraint can only narrow access."""
    require_verified_role(ctx, *AUDIT_READER_ROLES)
    rows, next_cursor = security_events(request, ctx, limit, cursor)
    return {
        "data": rows,
        "error": None,
        "meta": {"institute_id": ctx.institute_id, "limit": limit, "next_cursor": next_cursor},
    }
