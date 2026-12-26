"""Endpoints de sessões de estudo."""

from __future__ import annotations

from datetime import date
from typing import Any

from fastapi import APIRouter, Response

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import SessionPayload, SessionResponse
from src.api.serialization import parse_object_id, serialize_session
from src.domain.exceptions import EntityNotFoundError
from src.domain.session_rules import effective_status
from src.services.container import ApplicationServices

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])


def _serialize_session_row(row: dict[str, Any]) -> dict[str, Any]:
    enriched = dict(row)
    enriched["effective_status"] = effective_status(row)
    return serialize_session(enriched)


def _find_session(
    services: ApplicationServices,
    user: dict[str, Any],
    session_id: Any,
    *,
    study_date: date | None = None,
) -> dict[str, Any]:
    subjects = services.subjects.list_for_user(user["_id"])
    rows = services.sessions.list_for_user(
        user["_id"], subjects, start_date=study_date, end_date=study_date
    )
    row = next((item for item in rows if item["_id"] == session_id), None)
    if row is None and study_date is not None:
        row = next(
            (item for item in services.sessions.list_for_user(user["_id"], subjects)
             if item["_id"] == session_id),
            None,
        )
    if row is None:
        raise EntityNotFoundError("A sessão não foi encontrada ou não está mais disponível.")
    return row


@router.get("", response_model=list[SessionResponse])
def list_sessions(
    user: CurrentUser,
    services: CurrentServices,
    start_date: date | None = None,
    end_date: date | None = None,
) -> list[dict[str, Any]]:
    subjects = services.subjects.list_for_user(user["_id"])
    rows = services.sessions.list_for_user(
        user["_id"], subjects, start_date=start_date, end_date=end_date
    )
    return [_serialize_session_row(row) for row in rows]


@router.post("", status_code=201, response_model=SessionResponse)
def create_session(
    payload: SessionPayload,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(payload.subject_id, "subject_id")
    topic_oid = parse_object_id(payload.topic_id, "topic_id") if payload.topic_id else None
    session_id = services.sessions.create(
        user_id=user["_id"],
        academic_period_id=user.get("current_academic_period_id"),
        subject_id=subject_oid,
        topic=payload.topic,
        goal=payload.goal,
        study_date=payload.study_date,
        study_time=payload.study_time,
        duration=payload.duration,
        priority=payload.priority,
        topic_id=topic_oid,
    )
    row = _find_session(services, user, session_id, study_date=payload.study_date)
    return _serialize_session_row(row)


@router.put("/{session_id}", response_model=SessionResponse)
def update_session(
    session_id: str,
    payload: SessionPayload,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    session_oid = parse_object_id(session_id, "session_id")
    subject_oid = parse_object_id(payload.subject_id, "subject_id")
    topic_oid = parse_object_id(payload.topic_id, "topic_id") if payload.topic_id else None
    services.sessions.update(
        session_id=session_oid,
        user_id=user["_id"],
        academic_period_id=user.get("current_academic_period_id"),
        subject_id=subject_oid,
        topic=payload.topic,
        goal=payload.goal,
        study_date=payload.study_date,
        study_time=payload.study_time,
        duration=payload.duration,
        priority=payload.priority,
        topic_id=topic_oid,
    )
    row = _find_session(services, user, session_oid, study_date=payload.study_date)
    return _serialize_session_row(row)


@router.post("/{session_id}/complete", response_model=SessionResponse)
def complete_session(
    session_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    session_oid = parse_object_id(session_id, "session_id")
    services.sessions.complete(session_oid, user["_id"])
    return _serialize_session_row(_find_session(services, user, session_oid))


@router.post("/{session_id}/reopen", response_model=SessionResponse)
def reopen_session(
    session_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    session_oid = parse_object_id(session_id, "session_id")
    services.sessions.reopen(session_oid, user["_id"])
    return _serialize_session_row(_find_session(services, user, session_oid))


@router.delete("/{session_id}", status_code=204)
def delete_session(
    session_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> Response:
    session_oid = parse_object_id(session_id, "session_id")
    services.sessions.delete(session_oid, user["_id"])
    return Response(status_code=204)
