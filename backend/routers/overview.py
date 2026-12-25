from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from core.security import Context, get_current_context
from core.supabase import supabase

router = APIRouter(prefix="/api/v1", tags=["overview"])

# Role names as stored in profiles.role. Change here if your table uses other words.
STUDENT_ROLE = "student"
INSTRUCTOR_ROLE = "teacher"
DETAIL_ALLOWED_ROLES = {"admin", "owner"}


def envelope(data, error=None, meta=None) -> dict:
    """Every API answer uses this same shape."""
    return {"data": data, "error": error, "meta": meta or {}}


def count_rows(table: str, institute_id: str, role: str | None = None) -> int:
    query = supabase.table(table).select("id", count="exact").eq("institute_id", institute_id)
    if role:
        query = query.eq("role", role)
    return query.limit(1).execute().count or 0


@router.get("/health")
def health():
    return envelope({"status": "ok"})


@router.get("/overview")
def overview(ctx: Context = Depends(get_current_context)):
    try:
        data = {
            "total_students": count_rows("profiles", ctx.institute_id, STUDENT_ROLE),
            "total_instructors": count_rows("profiles", ctx.institute_id, INSTRUCTOR_ROLE),
            "total_courses": count_rows("courses", ctx.institute_id),
        }
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content=envelope(None, error=f"Could not load overview: {e}",
                             meta={"institute_id": ctx.institute_id}),
        )
    return envelope(data, meta={"institute_id": ctx.institute_id})


@router.get("/overview/details")
def overview_details(
    metric: str = Query(..., description="students | instructors | courses"),
    search: str = Query("", description="Optional name/title filter"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    ctx: Context = Depends(get_current_context),
):
    meta = {"institute_id": ctx.institute_id, "metric": metric}
    if ctx.role not in DETAIL_ALLOWED_ROLES:
        return JSONResponse(
            status_code=403,
            content=envelope(None, error="Only admins and owners can view detailed records.", meta=meta),
        )

    q = search.strip()

    try:
        if metric in ("students", "instructors"):
            role = STUDENT_ROLE if metric == "students" else INSTRUCTOR_ROLE
            query = (
                supabase.table("profiles")
                .select("id, full_name, role", count="exact")
                .eq("institute_id", ctx.institute_id)
                .eq("role", role)
            )
            if q:
                query = query.ilike("full_name", f"%{q}%")
            res = query.order("full_name").range(offset, offset + limit - 1).execute()
            items = [
                {"id": r.get("id"), "name": r.get("full_name") or "Unknown", "detail": role.title()}
                for r in (res.data or [])
            ]
            total = res.count or len(items)
        elif metric == "courses":
            query = (
                supabase.table("courses")
                .select("id, title", count="exact")
                .eq("institute_id", ctx.institute_id)
            )
            if q:
                query = query.ilike("title", f"%{q}%")
            res = query.order("title").range(offset, offset + limit - 1).execute()
            items = [
                {"id": r.get("id"), "name": r.get("title") or "Untitled", "detail": "Course"}
                for r in (res.data or [])
            ]
            total = res.count or len(items)
        else:
            return JSONResponse(
                status_code=400,
                content=envelope(None, error="Invalid metric. Use students, instructors, or courses.", meta=meta),
            )
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content=envelope(None, error=f"Could not load details: {e}", meta=meta),
        )

    return envelope(
        {"metric": metric, "items": items, "total": total, "limit": limit, "offset": offset},
        meta=meta,
    )
