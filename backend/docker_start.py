"""
Mungkang Stock Billing (MSB) — Docker Container Startup Script
1. Wait until MySQL (db:3306) is ready to accept SQL queries.
2. Run idempotent SQLModel seeder (when AUTO_SEED=true).
3. Launch FastAPI via Uvicorn on 0.0.0.0:8000.
"""

import os
import sys
import time
from sqlalchemy import text
import uvicorn

from .database import engine
from .seed import run_seed


def wait_for_database(max_retries: int = 30, delay_seconds: float = 2.0) -> None:
    for attempt in range(1, max_retries + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            print(f"[MSB Docker] Connected to MySQL on attempt {attempt}.", flush=True)
            return
        except Exception as exc:
            print(f"[MSB Docker] Waiting for MySQL ({attempt}/{max_retries}): {exc}", flush=True)
            time.sleep(delay_seconds)
    print("[MSB Docker] ERROR: Could not connect to MySQL in time.", flush=True)
    sys.exit(1)


def main() -> None:
    wait_for_database()

    if os.getenv("AUTO_SEED", "true").lower() in ("1", "true", "yes"):
        print("[MSB Docker] Running idempotent seed check...", flush=True)
        run_seed()

    reload_enabled = os.getenv("UVICORN_RELOAD", "false").lower() in ("1", "true", "yes")
    app_port = int(os.getenv("APP_PORT", "5173"))
    print(f"[MSB Docker] Starting FastAPI on 0.0.0.0:{app_port} (reload={reload_enabled})...", flush=True)
    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=app_port,
        reload=reload_enabled,
        reload_dirs=["/app/backend"] if reload_enabled else None,
    )


if __name__ == "__main__":
    main()
