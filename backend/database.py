"""
Mungkang Stock Billing (MSB) — Database Connection & Session Management (SQLModel)
SQL Databases in FastAPI using SQLModel + PyMySQL (MySQL 8.0)
"""

import os
from pathlib import Path
from typing import Generator
from urllib.parse import quote_plus

from sqlalchemy import text
from sqlmodel import Session, SQLModel, create_engine

try:
    from dotenv import load_dotenv

    if os.getenv("RUNNING_IN_DOCKER") != "1":
        load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    # python-dotenv is optional; falls back to OS environment variables
    pass


def build_database_url() -> str:
    """Build MySQL (PyMySQL) connection URL from environment variables."""
    direct_url = os.getenv("DATABASE_URL")
    if direct_url:
        return direct_url

    db_user = quote_plus(os.getenv("DB_USER", "root"))
    db_password = quote_plus(os.getenv("DB_PASSWORD", ""))
    db_host = os.getenv("DB_HOST", "127.0.0.1")
    db_port = os.getenv("DB_PORT", "3306")
    db_name = os.getenv("DB_NAME", "msb_db")

    auth = f"{db_user}:{db_password}" if db_password else db_user
    return f"mysql+pymysql://{auth}@{db_host}:{db_port}/{db_name}?charset=utf8mb4"


DATABASE_URL: str = build_database_url()
SQL_ECHO: bool = os.getenv("SQL_ECHO", "false").lower() in ("1", "true", "yes")

engine_kwargs: dict = {
    "echo": SQL_ECHO,
}

if DATABASE_URL.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # MySQL + PyMySQL production-safe pool configuration
    engine_kwargs.update(
        {
            "pool_pre_ping": True,
            "pool_recycle": 3600,
            "pool_size": 10,
            "max_overflow": 20,
        }
    )

engine = create_engine(DATABASE_URL, **engine_kwargs)


def get_session() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a scoped SQLModel Session per request."""
    with Session(engine) as session:
        yield session


# Alias for compatibility with get_db convention
get_db = get_session


def ensure_schema_migrations() -> None:
    """Idempotent non-destructive MySQL schema upgrades for existing volumes."""
    if DATABASE_URL.startswith("sqlite"):
        return
    try:
        with engine.begin() as conn:
            db_name = conn.execute(text("SELECT DATABASE()")).scalar()
            if not db_name:
                return

            # 1. Ensure delivery_orders.status ENUM includes 'partial_delivered'
            status_type = conn.execute(
                text(
                    "SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS "
                    "WHERE TABLE_SCHEMA = :db AND TABLE_NAME = 'delivery_orders' AND COLUMN_NAME = 'status'"
                ),
                {"db": db_name},
            ).scalar()
            if status_type and "partial_delivered" not in str(status_type):
                conn.execute(
                    text(
                        "ALTER TABLE delivery_orders MODIFY COLUMN status "
                        "ENUM('draft','preparing','shipped','partial_delivered','delivered','cancelled') "
                        "NOT NULL DEFAULT 'delivered'"
                    )
                )

            # 2. Ensure delivery_orders.invoice_id exists
            has_inv_id = conn.execute(
                text(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS "
                    "WHERE TABLE_SCHEMA = :db AND TABLE_NAME = 'delivery_orders' AND COLUMN_NAME = 'invoice_id'"
                ),
                {"db": db_name},
            ).scalar()
            if has_inv_id == 0:
                conn.execute(
                    text(
                        "ALTER TABLE delivery_orders "
                        "ADD COLUMN invoice_id BIGINT UNSIGNED NULL AFTER quotation_id, "
                        "ADD KEY idx_delivery_orders_invoice (invoice_id)"
                    )
                )

            # 3. Ensure delivery_order_items.delivered_packs exists & backfill delivered rows
            has_deliv_packs = conn.execute(
                text(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS "
                    "WHERE TABLE_SCHEMA = :db AND TABLE_NAME = 'delivery_order_items' AND COLUMN_NAME = 'delivered_packs'"
                ),
                {"db": db_name},
            ).scalar()
            if has_deliv_packs == 0:
                conn.execute(
                    text(
                        "ALTER TABLE delivery_order_items "
                        "ADD COLUMN delivered_packs INT UNSIGNED NOT NULL DEFAULT 0 AFTER qty_packs"
                    )
                )
                conn.execute(
                    text(
                        "UPDATE delivery_order_items doi "
                        "JOIN delivery_orders d ON d.id = doi.delivery_order_id "
                        "SET doi.delivered_packs = doi.qty_packs "
                        "WHERE d.status IN ('delivered', 'shipped') AND doi.delivered_packs = 0"
                    )
                )
    except Exception as exc:
        print(f"[MSB DB Migration Warning] {exc}", flush=True)


def create_db_and_tables() -> None:
    """Import all SQLModel table definitions, create missing tables, and run safe migrations."""
    try:
        from . import models  # noqa: F401
    except ImportError:
        import models  # noqa: F401

    SQLModel.metadata.create_all(engine)
    ensure_schema_migrations()


# Alias for compatibility with init_db convention
init_db = create_db_and_tables
