"""Aplicação FastAPI que expõe os casos de uso do Plano por HTTP."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.errors import register_exception_handlers
from src.api.routers import (
    academic_periods,
    class_meetings,
    evaluations,
    health,
    reports,
    sessions,
    subjects,
    topics,
    users,
)
from src.database.connection import get_database

PROJECT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    "http://localhost:3000,http://127.0.0.1:3000"
)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    try:
        yield
    finally:
        get_database.clear()


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    if not origins:
        origins = [origin.strip() for origin in DEFAULT_CORS_ORIGINS.split(",")]
    if "*" in origins:
        raise ValueError(
            "CORS_ORIGINS não pode conter '*' quando allow_credentials está habilitado. "
            "Informe origens explícitas."
        )
    return origins


def create_app() -> FastAPI:
    load_dotenv(PROJECT_DIR / ".env")
    application = FastAPI(
        title="Plano API",
        version="0.1.0",
        description="API HTTP REST sobre o núcleo de casos de uso do Plano.",
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(application)
    application.include_router(health.router)
    application.include_router(users.router)
    application.include_router(academic_periods.router)
    application.include_router(subjects.router)
    application.include_router(class_meetings.router)
    application.include_router(topics.router)
    application.include_router(sessions.router)
    application.include_router(evaluations.router)
    application.include_router(reports.router)
    return application


app = create_app()
