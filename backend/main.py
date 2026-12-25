import os

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.security import configure_security
from routers import ai_routing, alerts_reminders, copilot, overview, security, teacher_studio

load_dotenv()

app = FastAPI(title="DP LMS API", version="0.1.0")
configure_security(app)

# Allow local Vite dev server + Vercel deployments (and any custom CORS_ORIGINS env var)
extra_origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=extra_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],  # includes X-Institute-Id, X-User-Id, X-User-Role
)


@app.api_route("/", methods=["GET", "HEAD"])
@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    return {"ok": True, "service": "dplms-api"}


# ---------------------------------------------------------------------------
# MOUNT ROUTERS
# ---------------------------------------------------------------------------
app.include_router(overview.router)
app.include_router(copilot.router, prefix="/api/v1")         # Sulav: Management Copilot
app.include_router(teacher_studio.router, prefix="/api/v1")  # Kshitiz: Teacher Studio
app.include_router(alerts_reminders.router)                  # Karuna: Alerts & Reminders
app.include_router(ai_routing.router)                        # Bijay: AI Routing, Cache & Memory
# from routers import risk_prediction                        # Suraj (pending)
app.include_router(security.router)                          # Naran: AI Security & Tenant Isolation

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=True)
