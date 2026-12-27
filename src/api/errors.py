"""Mapeamento centralizado de exceções de domínio para respostas HTTP."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from src.domain.exceptions import (
    DuplicateAcademicPeriodError,
    DuplicateSubjectError,
    EntityNotFoundError,
)
from src.domain.session_rules import SessionConflictError


def _detail_response(status_code: int, exc: Exception) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": str(exc)})


def register_exception_handlers(app: FastAPI) -> None:
    """Registra os handlers centralizados na aplicação."""

    @app.exception_handler(EntityNotFoundError)
    async def handle_not_found(_request: Request, exc: EntityNotFoundError) -> JSONResponse:
        return _detail_response(404, exc)

    @app.exception_handler(DuplicateSubjectError)
    async def handle_duplicate_subject(
        _request: Request, exc: DuplicateSubjectError
    ) -> JSONResponse:
        return _detail_response(409, exc)

    @app.exception_handler(DuplicateAcademicPeriodError)
    async def handle_duplicate_period(
        _request: Request, exc: DuplicateAcademicPeriodError
    ) -> JSONResponse:
        return _detail_response(409, exc)

    @app.exception_handler(SessionConflictError)
    async def handle_session_conflict(
        _request: Request, exc: SessionConflictError
    ) -> JSONResponse:
        return _detail_response(409, exc)

    @app.exception_handler(ValueError)
    async def handle_validation(_request: Request, exc: ValueError) -> JSONResponse:
        return _detail_response(400, exc)
