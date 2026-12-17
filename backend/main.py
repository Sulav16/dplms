import os

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import ai_routing

from routers import copilot, overview, teacher_studio

load_dotenv()

app = FastAPI(title="DP LMS API", version="0.1.0")

# Lets the React app (Vite dev server) call this API from the browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],  # includes X-Institute-Id and X-User-Role
)

# ---------------------------------------------------------------------------
# MOUNT ROUTERS HERE
# Each teammate: create routers/<your_module>.py with
#     router = APIRouter(prefix="/api/v1/<your-module>", tags=["<your-module>"])
# then import it above and add ONE line below. Use Depends(get_current_context)
# and filter every query by ctx.institute_id.
# ---------------------------------------------------------------------------
app.include_router(overview.router)
app.include_router(copilot.router, prefix="/api/v1")  # Sulav: Management Copilot
app.include_router(
    teacher_studio.router,
    prefix="/api/v1"
)
# from routers import teacher_studio       # Kshitiz
# app.include_router(teacher_studio.router)
from routers import alerts_reminders     # Karuna
app.include_router(alerts_reminders.router)
app.include_router(ai_routing.router)
# from routers import risk_prediction      # Suraj
# app.include_router(risk_prediction.router)
# from routers import ai_routing_memory    # Bijay
# app.include_router(ai_routing_memory.router)
# from routers import ai_security          # Naran
# app.include_router(ai_security.router)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=True)
