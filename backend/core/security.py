"""Tenant context for every request.

Every router should depend on get_current_context and filter its Supabase
queries by ctx.institute_id. That is how one institute never sees another's data.

NOTE: For now the context comes from plain headers so we can build quickly.
Headers can be faked by anyone, so Naran's AI Security task will replace this
with values read from the verified login token. Routers will not need to change
because they only use get_current_context.
"""
from dataclasses import dataclass

from fastapi import Header, HTTPException

ALLOWED_ROLES = {"admin", "owner", "teacher", "student"}


@dataclass
class Context:
    institute_id: str
    role: str


def get_current_context(
    x_institute_id: str = Header(default="SULAV"),
    x_user_role: str = Header(default="admin"),
) -> Context:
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
    """Call inside an endpoint to restrict it, e.g. require_role(ctx, "admin")."""
    if ctx.role not in roles:
        raise HTTPException(status_code=403, detail="Your role cannot use this feature")
