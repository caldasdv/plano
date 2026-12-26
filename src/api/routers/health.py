"""Endpoints de saúde da aplicação e do banco de dados."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from src.api.schemas import HealthResponse
from src.config.runtime import is_local_auth_enabled, is_local_mode
from src.database.connection import get_database

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "local_mode": is_local_mode(),
        "local_auth": is_local_auth_enabled(),
    }


@router.get("/health/ready")
def health_ready() -> dict[str, str]:
    try:
        get_database().command("ping")
    except Exception as error:
        raise HTTPException(status_code=503, detail="Banco de dados indisponível.") from error
    return {"status": "ready"}
