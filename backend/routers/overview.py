from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from core.security import Context, get_current_context
from core.supabase import supabase

router = APIRouter(prefix="/api/v1", tags=["overview"])

# Role names as stored in profiles.role. Change here if your table uses other words.
STUDENT_ROLE = "student"
INSTRUCTOR_ROLE = "teacher"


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
