"""Shared Supabase client.

Usage in any file:
    from core.supabase import supabase
    supabase.table("profiles").select("*").execute()

We use the SERVICE ROLE key, which bypasses Supabase row-level security.
That is why every query MUST filter by institute_id (see core/security.py).
Never send this key to the frontend.
"""
import os

from dotenv import load_dotenv
from supabase import Client, create_client

load_dotenv()  # reads backend/.env

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL.startswith("paste_"):
    raise RuntimeError(
        "Supabase is not configured. Copy backend/.env.example to backend/.env "
        "and fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    )

supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
