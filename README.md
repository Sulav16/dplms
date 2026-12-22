# dplms
DPLMS platform - Team repository

# DP LMS — AI Intern Week 2 Platform

Unified React + FastAPI + Supabase platform for the DigitalPathshala LMS (DPLMS) Week 2 Build Phase.

## Tech Stack
- **Frontend:** React + Vite + TypeScript + Tailwind CSS (`frontend/`)
- **Backend:** Python FastAPI + Uvicorn (`backend/`)
- **Database:** Centralized Supabase (PostgreSQL)
- **AI Layer:** Groq (`openai/gpt-oss-20b` fast tier, `openai/gpt-oss-120b` smart tier) and Google Gemini (`gemini-3.5-flash-lite` default/fallback, `gemini-3.5-flash`, `gemini-3.6-flash`)


## Local Setup

### 1. Backend (`http://localhost:8000`)
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
```
Copy `backend/.env.example` to `backend/.env` and fill in the shared `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and your `GEMINI_API_KEY`. Then run:
```bash
uvicorn main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 2. Frontend (`http://localhost:5173`)
```bash
cd frontend
npm install
```
Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_URL=http://localhost:8000`). Then run:
```bash
npm run dev
```

## Module Ownership (Zero-Conflict Rules)
Work **only** inside your assigned folders and create a branch named `feature/<your-name>-<module>-<task>`:
- **Sulav (Lead):** `frontend/src/components/`, `pages/`, `services/`, `backend/routers/overview.py`, `copilot.py` (Management Copilot)
- **Naran:** `frontend/src/modules/ai-security/`, `backend/core/security.py`, `backend/routers/security.py` (AI Security & Tenant Isolation)
- **Bijay:** `frontend/src/modules/ai-routing-memory/`, `backend/services/ai_service.py`, `backend/routers/ai_routing.py` (AI Routing, Caching & Memory)
- **Kshitiz:** `frontend/src/modules/teacher-studio/`, `backend/routers/teacher_studio.py` (Teacher Studio)
- **Karuna:** `frontend/src/modules/alerts-reminders/`, `backend/routers/alerts_reminders.py` (Early-Warning Alerts & Fee Reminders)
- **Suraj:** `frontend/src/modules/risk-prediction/`, `backend/routers/risk_prediction.py` (Student Risk Prediction Model)

## Collaboration Rules
- Never push directly to `main` or commit `.env` files.
- Put new table SQL in `docs/sql/<module>.sql` inside your PR; Team Lead runs approved SQL in Supabase.
- Every AI call must log `who asked, feature, tokens, cost, time, result` to `ai_logs`.
- PR flow: **Reviewer approves first -> Team Lead approves and merges**.
