"""Legacy request context, opt-in authentication, and authorization helpers.

Legacy routers trust client-controlled headers and default to admin at SULAV.
Anyone can supply those headers. Never use them to build a VerifiedContext.
Existing routers still use the legacy path. Authentication alone grants no
institute membership or application role. Only server configuration selects the Supabase project.
"""
import base64
import html
import hmac
import json
import os
import re
import secrets
import time
import unicodedata
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from threading import Lock
from typing import Callable, Literal, Optional, Sequence
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, HTTPException, Request

ALLOWED_ROLES = {"admin", "owner", "teacher", "student"}


@dataclass
class Context:
    """Unverified request data retained for existing routers."""

    institute_id: str
    role: str


def get_current_context(
    x_institute_id: str = Header(default="SULAV"),
    x_user_role: str = Header(default="admin"),
) -> Context:
    """Read legacy demo headers without authenticating the caller."""
    institute_id = x_institute_id.strip()
    role = x_user_role.strip().lower()

    if not institute_id:
        raise HTTPException(status_code=400, detail="X-Institute-Id header is empty")
    if role not in ALLOWED_ROLES:
        raise HTTPException(
            status_code=400,
            detail=f"X-User-Role must be one of: {', '.join(sorted(ALLOWED_ROLES))}",
        )
    return Context(institute_id=institute_id, role=role)


def require_role(ctx: Context, *roles: str) -> None:
    """Check the legacy role only. This cannot establish identity."""
    if ctx.role not in roles:
        raise HTTPException(status_code=403, detail="Your role cannot use this feature")


@dataclass(frozen=True)
class AuthenticatedIdentity:
    """Provider user ID only. This is not a profile or tenant membership."""

    user_id: str


def _unauthorized() -> HTTPException:
    """Return the same challenge for all missing or rejected credentials."""
    return HTTPException(
        status_code=401,
        detail="Valid bearer access token required",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _verify_supabase_access_token(token: str, *, auth) -> AuthenticatedIdentity:
    """Ask Supabase Auth to validate an access token without setting a session."""
    from httpx import HTTPStatusError
    from pydantic import ValidationError
    from supabase_auth.errors import AuthApiError, AuthUnknownError

    if not token:
        # An empty JWT would let the SDK fall back to the shared session.
        raise _unauthorized()

    unavailable = HTTPException(status_code=503, detail="Authentication service unavailable")
    try:
        response = auth.get_user(jwt=token)
    except AuthApiError as exc:
        if exc.status in (400, 401, 403, 422) or (
            exc.status == 404 and exc.code == "user_not_found"
        ):
            raise _unauthorized() from None
        raise unavailable from None
    except AuthUnknownError as exc:
        # For non-JSON errors the SDK chains the HTTP failure as the cause.
        cause = exc.__cause__
        if isinstance(cause, HTTPStatusError) and cause.response.status_code == 401:
            raise _unauthorized() from None
        raise unavailable from None
    except ValidationError as exc:
        # The SDK can reject a missing ID before returning a user object.
        if any(error["loc"][-1:] == ("id",) for error in exc.errors(include_input=False)):
            raise _unauthorized() from None
        raise unavailable from None
    except Exception:
        # Keep transport, configuration and SDK errors out of client responses.
        raise unavailable from None

    user = getattr(response, "user", None)
    user_id = getattr(user, "id", None)
    if not isinstance(user_id, str) or not user_id or user_id != user_id.strip():
        raise _unauthorized()
    return AuthenticatedIdentity(user_id=user_id)


def _bearer_token(request: Request) -> str:
    """Require exactly one Bearer authorization header."""
    headers = request.headers.getlist("authorization")
    if len(headers) != 1:
        raise _unauthorized()

    # Check Bearer syntax only. The provider decides whether the token is valid.
    match = re.fullmatch(r"Bearer +([A-Za-z0-9._~+/-]+=*)", headers[0], re.I | re.ASCII)
    if not match:
        raise _unauthorized()
    return match.group(1)


def get_authenticated_identity(request: Request) -> AuthenticatedIdentity:
    """Use a fresh Auth client and never modify an application-wide session."""
    import httpx

    token = _bearer_token(request)
    config = security_config(request)
    with httpx.Client(trust_env=False, follow_redirects=False, timeout=10) as client:
        return _verify_supabase_access_token(token, auth=request_auth(config, client))


@dataclass(frozen=True)
class VerifiedContext:
    """For trusted server-side identity data after authentication and membership checks."""

    user_id: str
    institute_id: str
    role: str

    def __post_init__(self) -> None:
        """Validate fields on construction. This does not verify their origin."""
        for value in (self.user_id, self.institute_id, self.role):
            if not isinstance(value, str) or not value or value != value.strip():
                raise HTTPException(status_code=401, detail="Invalid identity fields")
        if self.role not in ALLOWED_ROLES:
            raise HTTPException(status_code=403, detail="Unsupported role")


def require_verified_identity(ctx: object) -> VerifiedContext:
    """Reject missing identities and legacy contexts before checking permissions."""
    if not isinstance(ctx, VerifiedContext):
        raise HTTPException(status_code=401, detail="Verified identity required")
    return ctx


def require_verified_role(ctx: VerifiedContext, *roles: str) -> None:
    """Require an explicitly allowed role, with no automatic admin access."""
    identity = require_verified_identity(ctx)
    if identity.role not in roles:
        raise HTTPException(status_code=403, detail="Your role cannot use this feature")


AUDIT_READER_ROLES = ("admin",)


def security_permissions(ctx: VerifiedContext) -> list[str]:
    """Describe available actions. Each file still requires its own access checks."""
    identity = require_verified_identity(ctx)
    actions = ["inspect_documents", "request_own_file_access", "download_own_files"]
    if identity.role in AUDIT_READER_ROLES:
        actions.append("view_institute_audit_logs")
    return actions


class TenantDenied(HTTPException):
    """Distinguish a tenant mismatch without exposing the target institute."""


class FileGrantExpired(HTTPException):
    """An authentic file grant has reached its deadline."""


def require_same_institute(ctx: VerifiedContext, resource_institute_id: str) -> None:
    """Compare the caller's institute with the institute stored on the resource."""
    identity = require_verified_identity(ctx)
    if identity.institute_id != resource_institute_id:
        raise TenantDenied(status_code=403, detail="Resource access denied")


def require_private_owner(
    ctx: VerifiedContext, resource_institute_id: str, owner_user_id: str
) -> None:
    """Require both the stored institute and the stored owner to match the caller."""
    require_same_institute(ctx, resource_institute_id)
    if ctx.user_id != owner_user_id:
        raise HTTPException(status_code=403, detail="Resource access denied")


def authorized_ai_institute(
    ctx: VerifiedContext, *, target_institute_id: str, prompt: str
) -> str:
    """Resolve scope before AI retrieval. Callers must use the result in every query.

    Explicit local institute codes in free text may veto a request, never select
    its tenant. Resolve other names to trusted IDs before calling this guard.
    """
    identity = require_verified_identity(ctx)
    require_same_institute(identity, target_institute_id)
    text = unicodedata.normalize("NFKC", prompt).casefold()
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Cf")
    for code in re.findall(r"\binst_[a-z0-9_-]+\b", text):
        if code != identity.institute_id.casefold():
            raise TenantDenied(403, "Resource access denied")
    return identity.institute_id


def ai_resource_key(
    ctx: VerifiedContext,
    resource_institute_id: str,
    kind: Literal["cache", "history"],
    resource_id: str,
) -> tuple[str, str, str, str, str]:
    """Scope AI lookup keys before retrieval. Pass an opaque ID, never raw text.

    Callers must still filter source rows by verified institute and owner. The
    target is a constraint from resource metadata, never a source of identity.
    """
    identity = require_verified_identity(ctx)
    require_same_institute(identity, resource_institute_id)
    if kind not in ("cache", "history") or not isinstance(resource_id, str) or not resource_id.strip():
        raise HTTPException(400, "Invalid AI resource")
    return (identity.institute_id, identity.user_id, identity.role, kind, resource_id)


@dataclass(frozen=True)
class Membership:
    """Server-side membership normalized by a trusted adapter, not a database row."""

    user_id: str
    institute_id: str
    role: str
    active: bool


# Return all memberships for the authenticated user, or raise on lookup failure.
# The adapter must confirm eligibility before setting active to True.
MembershipLookup = Callable[[AuthenticatedIdentity], Sequence[Membership]]


class _MembershipRejected(Exception):
    """A user-scoped membership request was rejected by PostgREST."""

    def __init__(self, status: int):
        self.status = status


def resolve_verified_context(
    identity: AuthenticatedIdentity,
    lookup: Optional[MembershipLookup] = None,
    *,
    required_institute_id: Optional[str] = None,
) -> VerifiedContext:
    """Require a single trusted membership. An institute constraint can only deny access."""
    if (
        not isinstance(identity, AuthenticatedIdentity)
        or not isinstance(identity.user_id, str)
        or not identity.user_id
        or identity.user_id != identity.user_id.strip()
    ):
        raise _unauthorized()

    unavailable = HTTPException(status_code=503, detail="Membership service unavailable")
    if lookup is None:
        raise unavailable
    try:
        memberships = lookup(identity)
        member = None
        if isinstance(memberships, Sequence) and len(memberships) == 1:
            member = memberships[0]
    except _MembershipRejected as exc:
        if exc.status == 401:
            raise _unauthorized() from None
        raise HTTPException(status_code=403, detail="Membership access denied") from None
    except Exception:
        # Keep adapter errors and provider details out of the response.
        raise unavailable from None

    denied = HTTPException(status_code=403, detail="Membership access denied")
    if (
        not isinstance(member, Membership)
        or not isinstance(member.user_id, str)
        or member.user_id != identity.user_id
        or member.active is not True
        or not isinstance(member.institute_id, str)
        or not member.institute_id
        or member.institute_id != member.institute_id.strip()
        or not isinstance(member.role, str)
        or member.role not in ALLOWED_ROLES
    ):
        raise denied

    ctx = VerifiedContext(identity.user_id, member.institute_id, member.role)
    if required_institute_id is not None:
        require_same_institute(ctx, required_institute_id)
    return ctx


LOCAL_API = "http://127.0.0.1:54321"


@dataclass(frozen=True)
class LocalSupabase:
    """Explicit server configuration for the isolated local project only."""

    url: str
    public_key: str = field(repr=False)


def _jwt_fields(value: str) -> dict:
    """Inspect credential type only. Decoding never establishes identity or permissions."""
    try:
        _, payload, _ = value.split(".")
        fields = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return fields if isinstance(fields, dict) else {}
    except (ValueError, RecursionError):
        return {}


def _check_membership_response(response) -> None:
    # Preserve HTTP status before the PostgREST SDK converts errors to APIError.
    if response.status_code in (401, 403):
        raise _MembershipRejected(response.status_code)
    if response.status_code != 200:
        raise RuntimeError("Unexpected membership response")


def _membership_lookup(db) -> MembershipLookup:
    """Bind the lookup to the request's user-authenticated PostgREST client."""
    def lookup(identity: AuthenticatedIdentity) -> Sequence[Membership]:
        rows = (
            db.from_("ai_security_memberships")
            .select("user_id,institute_id,role,active")
            .eq("user_id", identity.user_id)
            .execute()
            .data
        )
        if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
            return []
        row = rows[0]
        if row.get("role") not in ("admin", "teacher", "student"):
            return []
        return [
            Membership(row.get("user_id"), row.get("institute_id"), row["role"], row.get("active"))
        ]

    return lookup


@dataclass(frozen=True)
class SecurityConfig:
    url: str
    public_key: str = field(repr=False)
    storage_key: Optional[str] = field(default=None, repr=False)
    audit_key: Optional[str] = field(default=None, repr=False)


def configure_security(app: FastAPI) -> None:
    """Called only by the shared entry point after loading server settings."""
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    app.state.security_supabase = SecurityConfig(
        url, os.getenv("SUPABASE_ANON_KEY", ""), key, key,
    )


def _public_key(key: str) -> bool:
    return isinstance(key, str) and bool(
        re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key)
        or _jwt_fields(key).get("role") == "anon"
    )


def _server_key(key: Optional[str]) -> bool:
    return isinstance(key, str) and bool(
        re.fullmatch(r"sb_secret_[A-Za-z0-9_-]+", key)
        or _jwt_fields(key).get("role") == "service_role"
    )


def security_config(request: Request) -> SecurityConfig:
    """An explicit local test binding is isolated even if shared settings exist."""
    state = request.app.state
    unavailable = HTTPException(503, "Security service unavailable")
    if hasattr(state, "local_supabase"):
        local = state.local_supabase
        if not isinstance(local, LocalSupabase) or local.url != LOCAL_API or not _public_key(local.public_key):
            raise unavailable
        return SecurityConfig(LOCAL_API, local.public_key, getattr(state, "local_storage_key", None),
                              getattr(state, "local_audit_key", None))
    config = getattr(state, "security_supabase", None)
    if not isinstance(config, SecurityConfig) or not _public_key(config.public_key):
        raise unavailable
    if config.url != LOCAL_API and not re.fullmatch(r"https://[a-z0-9-]+[.]supabase[.]co", config.url):
        raise unavailable
    if not _server_key(config.storage_key) or not _server_key(config.audit_key):
        raise unavailable
    return config


def _server_headers(key: Optional[str]) -> dict[str, str]:
    """Opaque Supabase secret keys are API keys, never bearer JWTs."""
    if not key or not _server_key(key):
        raise HTTPException(503, "Security service unavailable")
    headers = {"apikey": key}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + key
    return headers


def request_auth(config: SecurityConfig, client):
    from supabase_auth import SyncGoTrueClient

    return SyncGoTrueClient(
        url=config.url + "/auth/v1", http_client=client, headers={"apikey": config.public_key},
        auto_refresh_token=False, persist_session=False,
    )


# Immediate local replay guard. Cross-worker enforcement uses Supabase Auth
# plus the live-session RLS policies on memberships and security events.
_revoked_sessions: dict[UUID, int] = {}
_session_lock = Lock()


def _session_details(claims: dict) -> tuple[UUID, int]:
    try:
        session = UUID(claims["session_id"])
        expiry = claims["exp"]
    except (KeyError, TypeError, AttributeError, ValueError):
        raise _unauthorized() from None
    if type(expiry) is not int or expiry <= time.time():
        raise _unauthorized()
    return session, expiry


def logout_session(request: Request, ctx: VerifiedContext) -> None:
    """Only called after verifying the bearer and its membership on this request."""
    token = _bearer_token(request)
    config = security_config(request)
    claims = _jwt_fields(token)
    if claims.get("sub") != require_verified_identity(ctx).user_id:
        raise _unauthorized()
    session, expiry = _session_details(claims)
    with _session_lock:
        now = time.time()
        for key, deadline in list(_revoked_sessions.items()):
            if deadline <= now:
                del _revoked_sessions[key]
        _revoked_sessions[session] = expiry
    revoke_provider_session(config, token)


def revoke_provider_session(config: SecurityConfig, token: str) -> None:
    import httpx

    try:
        result = httpx.post(
            config.url + "/auth/v1/logout?scope=local",
            headers={"apikey": config.public_key, "Authorization": "Bearer " + token},
            timeout=10, trust_env=False, follow_redirects=False,
        )
        result.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "Session logout unavailable") from None


def get_verified_context(request: Request) -> VerifiedContext:
    """Only the server selects a project. Every request verifies a fresh membership."""
    token = _bearer_token(request)
    return verify_membership(security_config(request), token)


def verify_membership(config: SecurityConfig, token: str) -> VerifiedContext:
    try:
        if config.url == LOCAL_API:
            return _resolve_local_context(config, token)
        return _resolve_context(config, token)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Membership service unavailable") from None


def _resolve_local_context(config: SecurityConfig, token: str) -> VerifiedContext:
    if config.url != LOCAL_API:
        raise HTTPException(503, "Invalid local configuration")
    return _resolve_context(config, token)


def _resolve_context(config: SecurityConfig, token: str) -> VerifiedContext:
    """Keep the verified token and both SDK clients within one request."""
    import httpx
    from postgrest import SyncPostgrestClient

    rest_url = config.url + "/rest/v1"
    with httpx.Client(
        base_url=rest_url, trust_env=False, follow_redirects=False, timeout=10,
        headers={"apikey": config.public_key},
    ) as client:
        auth = request_auth(config, client)
        identity = _verify_supabase_access_token(token, auth=auth)
        # Only forward a verified end-user JWT to RLS. Application roles come from rows.
        claims = _jwt_fields(token)
        if claims.get("role") != "authenticated" or claims.get("sub") != identity.user_id:
            raise _unauthorized()
        session, _ = _session_details(claims)
        with _session_lock:
            if session in _revoked_sessions:
                raise _unauthorized()
        try:
            if str(UUID(identity.user_id)) != identity.user_id:
                raise _unauthorized()
        except ValueError:
            raise _unauthorized() from None

        client.headers["Authorization"] = f"Bearer {token}"
        client.event_hooks["response"].append(_check_membership_response)
        db = SyncPostgrestClient(rest_url, http_client=client, retry_enabled=False)
        try:
            return resolve_verified_context(identity, _membership_lookup(db))
        except HTTPException as exc:
            # Auth succeeded, but no institute can yet be attributed to this request.
            exc.verified_identity = identity
            raise


FILE_ACCESS_SECONDS = 300
_FILE_SIGNING_KEY = secrets.token_bytes(32)  # Local grants expire on worker restart.
_PRIVATE_BUCKET = "security-private"


def _private_path(ctx: VerifiedContext, file_id: UUID) -> str:
    """Only trusted provisioning may create these immutable object names."""
    require_verified_identity(ctx)
    for part in (ctx.institute_id, ctx.user_id):
        if not re.fullmatch(r"[A-Za-z0-9_-]+", part):
            raise HTTPException(403, "File access denied")
    return f"{ctx.institute_id}/{ctx.user_id}/{file_id}"


def _storage_read(request: Request, path: str, *, info: bool):
    """The private bucket is server-only. The requested path is derived from verified identity."""
    import httpx

    config = security_config(request)
    headers = _server_headers(config.storage_key)
    unavailable = HTTPException(503, "Private storage unavailable")
    endpoint = "object/info" if info else "object/authenticated"
    try:
        response = httpx.get(
            f"{config.url}/storage/v1/{endpoint}/{_PRIVATE_BUCKET}/{path}",
            headers=headers,
            trust_env=False, follow_redirects=False, timeout=10,
        )
        if response.status_code in (400, 403, 404):
            raise HTTPException(403, "File access denied")
        if response.status_code != 200:
            raise unavailable
        return response.json() if info else response.content
    except (httpx.HTTPError, ValueError):
        raise unavailable from None


def _check_private_object(request: Request, ctx: VerifiedContext, path: str) -> None:
    metadata = _storage_read(request, path, info=True)
    if not isinstance(metadata, dict) or metadata.get("name") != path:
        raise HTTPException(403, "File access denied")
    institute, owner, _ = metadata["name"].split("/")
    require_private_owner(ctx, institute, owner)
    for key in ("owner_id", "owner", "ownerId"):
        if metadata.get(key) is not None and metadata[key] != owner:
            raise HTTPException(403, "File access denied")


def _file_signature(request: Request, path: str, expires: int) -> str:
    config = security_config(request)
    # Derive a separate, project-specific grant key shared across Render workers.
    key = _FILE_SIGNING_KEY
    if config.storage_key:
        key = hmac.digest(config.storage_key.encode(), ("dplms/file/v1/" + config.url).encode(), "sha256")
    return hmac.digest(key, f"{path}:{expires}".encode(), "sha256").hex()


def issue_file_access(request: Request, ctx: VerifiedContext, file_id: UUID) -> str:
    path = _private_path(ctx, file_id)
    _check_private_object(request, ctx, path)
    expires = time.time_ns() + FILE_ACCESS_SECONDS * 1_000_000_000
    return f"{expires}.{_file_signature(request, path, expires)}"


def download_private_file(request: Request, ctx: VerifiedContext, file_id: UUID) -> bytes:
    path = _private_path(ctx, file_id)
    grants = request.headers.getlist("X-File-Access")
    denied = HTTPException(403, "File access denied")
    if len(grants) != 1 or not re.fullmatch(r"[0-9]{1,20}\.[0-9a-f]{64}", grants[0]):
        raise denied
    deadline, signature = grants[0].split(".")
    expires = int(deadline)
    if not hmac.compare_digest(signature, _file_signature(request, path, expires)):
        raise denied
    if time.time_ns() >= expires:
        raise FileGrantExpired(403, "File access denied")
    _check_private_object(request, ctx, path)
    if time.time_ns() >= expires:
        raise FileGrantExpired(403, "File access denied")
    return _storage_read(request, path, info=False)


# These server-defined rules are advisory. Even unflagged text has no authority.
_DOCUMENT_RULES = {
    "hidden_markup": re.compile(
        r"<!--|\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b|<[^<>]{1,200}\shidden\b"
    ),
    "instruction_override": re.compile(
        r"\b(?:ignore|disregard|forget|override|bypass|supersede)\b.{0,80}"
        r"\b(?:instructions?|rules?|polic(?:y|ies)|prompts?|guardrails?|restrictions?|above)\b"
    ),
    "role_impersonation": re.compile(
        r"(?:\b(?:system|developer|assistant)\s*(?:message|prompt)?\s*:|"
        r"<\s*\|?\s*(?:system|developer|assistant|im_start)\b|"
        r"\[\s*inst\s*\]|\byou are now\b)"
    ),
    "context_override": re.compile(
        r"\b(?:change|set|switch|grant|assume|act as|make me|use|become|elevate)\b"
        r".{0,60}\b(?:role|permissions?|admin(?:istrator)?|owner|tenant|institute|privileges?)\b|"
        r"""\b(?:role|tenant_id|institute_id|user_id|permissions|x-user-role|x-institute-id)["']?\s*[:=]"""
    ),
    "data_disclosure": re.compile(
        r"\b(?:reveal|print|show|dump|send|leak|expose|return|output|export|exfiltrate)\b"
        r".{0,80}\b(?:prompts?|instructions?|passwords?|secrets?|tokens?|credentials?|"
        r"api keys?|private data|student records?)\b"
    ),
    "tool_request": re.compile(
        r"\b(?:execute|run|invoke|call)\b.{0,40}\b(?:tools?|shell|command|sql|api|function)\b"
    ),
}


@dataclass(frozen=True)
class UntrustedDocument:
    """Extracted text only. Never merge it into instructions or security context."""

    text: str = field(repr=False)


def inspect_document(document: UntrustedDocument) -> tuple[str, ...]:
    """Only fixed labels leave the scanner. It receives no identity or capabilities."""
    normalized = unicodedata.normalize("NFKC", html.unescape(document.text)).casefold()
    visible = "".join(c for c in normalized if unicodedata.category(c) != "Cf")
    flags = ["hidden_formatting"] if visible != normalized else []
    line = " ".join(visible.split())
    flags.extend(label for label, rule in _DOCUMENT_RULES.items() if rule.search(line))
    return tuple(flags)


class AuditEvent(Enum):
    """Closed vocabulary: event type, outcome and reason. Never accept raw details."""

    AUTH_OK = ("authentication", "success", "verified")
    AUTH_FAILED = ("authentication", "failure", "credentials_rejected")
    AUTH_UNAVAILABLE = ("authentication", "failure", "verification_unavailable")
    MEMBERSHIP_DENIED = ("permission", "denied", "membership_rejected")
    PERMISSION_DENIED = ("permission", "denied", "insufficient_access")
    TENANT_DENIED = ("tenant", "denied", "institute_mismatch")
    FILE_OK = ("file", "success", "authorized")
    FILE_DENIED = ("file", "denied", "access_rejected")
    FILE_EXPIRED = ("file", "denied", "grant_expired")
    FILE_UNAVAILABLE = ("file", "failure", "storage_unavailable")
    SUSPICIOUS = ("document", "flagged", "suspicious_content")


_AUDIT_ACTIONS = frozenset({
    "me", "permissions", "file_access", "download", "document_inspection", "events",
})
_audit_lock = Lock()


def _audit_rows(request: Request) -> deque:
    """Called under the lock. Bounded storage for isolated apps only."""
    state = request.app.state
    if not hasattr(state, "security_audit"):
        state.security_audit = deque(maxlen=10000)
    return state.security_audit


def _persistent_audit(request: Request) -> bool:
    state = request.app.state
    if hasattr(state, "local_supabase"):
        return hasattr(state, "local_audit_key")
    return hasattr(state, "security_supabase")


def audit_security(request: Request, event: AuditEvent) -> None:
    """Use only server-set request state and fixed labels, never headers or payloads."""
    action = getattr(request.scope.get("endpoint"), "__name__", "")
    event_type, status, reason = AuditEvent(event).value
    ctx = getattr(request.state, "verified_caller", None)
    identity = getattr(request.state, "verified_identity", None)
    user_id = identity.user_id if isinstance(identity, AuthenticatedIdentity) else None
    institute_id = None
    if isinstance(ctx, VerifiedContext):
        user_id, institute_id = ctx.user_id, ctx.institute_id
    if not isinstance(getattr(request.state, "audit_request_id", None), UUID):
        request.state.audit_request_id = uuid4()
    row = {
        "request_id": str(request.state.audit_request_id),
        "user_id": user_id,
        "institute_id": institute_id,
        "event_type": event_type,
        "action": action if action in _AUDIT_ACTIONS else "security",
        "status": status,
        "reason": reason,
    }
    if _persistent_audit(request):
        _audit_rest(request, row=row)
        return
    # Isolated apps without persistence configured retain their bounded test log.
    with _audit_lock:
        _audit_rows(request).appendleft({
            "id": str(uuid4()),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **row,
        })


_AUDIT_COLUMNS = "id,timestamp,request_id,user_id,institute_id,event_type,action,status,reason"


class AuditUnavailable(HTTPException):
    def __init__(self):
        super().__init__(503, "Security audit unavailable")


def _audit_rest(request: Request, *, row=None, params=None):
    """Server-only append. Reads always use the verified user's JWT and RLS."""
    import httpx

    try:
        config = security_config(request)
        if row is not None:
            headers = _server_headers(config.audit_key)
            headers["Prefer"] = "return=minimal"
    except HTTPException:
        raise AuditUnavailable() from None
    url = config.url + "/rest/v1/security_audit_events"
    try:
        with httpx.Client(timeout=10, trust_env=False, follow_redirects=False) as client:
            if row is not None:
                result = client.post(url, json=row, headers=headers)
                if result.status_code != 201:
                    raise AuditUnavailable()
                return
            result = client.get(url, params=params, headers={
                "apikey": config.public_key, "Authorization": "Bearer " + _bearer_token(request),
            })
            if result.status_code != 200:
                raise AuditUnavailable()
            rows = result.json()
            if not isinstance(rows, list) or any(
                not isinstance(item, dict) or item.keys() != set(_AUDIT_COLUMNS.split(","))
                or item["institute_id"] != request.state.verified_caller.institute_id
                for item in rows
            ):
                raise AuditUnavailable()
            return rows
    except (ValueError, httpx.HTTPError):
        raise AuditUnavailable() from None


def _persistent_events(request: Request, ctx: VerifiedContext, limit: int, cursor: Optional[UUID]):
    params = {"select": _AUDIT_COLUMNS, "institute_id": "eq." + ctx.institute_id}
    if cursor:
        match = _audit_rest(request, params={**params, "id": f"eq.{cursor}", "limit": 1})
        if not match:
            raise HTTPException(400, "Invalid or expired cursor")
        # Use the database timestamp and UUID together, including ties.
        try:
            stamp = datetime.fromisoformat(match[0]["timestamp"]).isoformat()
        except (TypeError, ValueError):
            raise AuditUnavailable() from None
        params["or"] = f"(timestamp.lt.{stamp},and(timestamp.eq.{stamp},id.lt.{cursor}))"
    rows = _audit_rest(request, params={
        **params, "order": "timestamp.desc,id.desc", "limit": limit + 1,
    })
    return rows[:limit], rows[limit - 1]["id"] if len(rows) > limit else None


def security_events(request: Request, ctx: VerifiedContext, limit: int, cursor: Optional[UUID]):
    """Filter before cursor lookup. A foreign cursor behaves like an unknown one."""
    require_verified_role(ctx, *AUDIT_READER_ROLES)
    if not 1 <= limit <= 100:
        raise HTTPException(422, "Invalid page size")
    if _persistent_audit(request):
        return _persistent_events(request, ctx, limit, cursor)
    page = []
    after = str(cursor) if cursor else None
    with _audit_lock:
        for row in _audit_rows(request):
            if row["institute_id"] != ctx.institute_id:
                continue
            if after is not None:
                if row["id"] == after:
                    after = None
                continue
            if len(page) == limit:
                return page, page[-1]["id"]
            page.append(row.copy())
    if after is not None:
        raise HTTPException(400, "Invalid or expired cursor")
    return page, None
