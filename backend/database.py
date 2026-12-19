"""
Mungkang Stock Billing (MSB) — Database Connection & Session Management (SQLModel)
SQL Databases in FastAPI using SQLModel + PyMySQL (MySQL 8.0)
"""

import os
from pathlib import Path
from typing import Generator
from urllib.parse import quote_plus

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


def create_db_and_tables() -> None:
    """Import all SQLModel table definitions and create tables if missing."""
    try:
        from . import models  # noqa: F401
    except ImportError:
        import models  # noqa: F401

    SQLModel.metadata.create_all(engine)


# Alias for compatibility with init_db convention
init_db = create_db_and_tables
