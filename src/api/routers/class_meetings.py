"""Endpoints da grade semanal de aulas."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import ClassMeetingPayload, ClassMeetingResponse
from src.api.serialization import parse_object_id, serialize_class_meeting
from src.domain.exceptions import EntityNotFoundError
from src.services.container import ApplicationServices

router = APIRouter(prefix="/api/v1/class-meetings", tags=["class-meetings"])


def _list_meetings(
    services: ApplicationServices, user: dict[str, Any]
) -> list[dict[str, Any]]:
    period_id = user.get("current_academic_period_id")
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    return services.class_meetings.list_for_period(user["_id"], period_id, subjects)


def _find_meeting(meetings: list[dict[str, Any]], meeting_id: Any) -> dict[str, Any]:
    meeting = next((item for item in meetings if item["_id"] == meeting_id), None)
    if meeting is None:
        raise EntityNotFoundError("A aula não foi encontrada ou não está mais disponível.")
    return meeting


@router.get("", response_model=list[ClassMeetingResponse])
def list_class_meetings(
    user: CurrentUser,
    services: CurrentServices,
) -> list[dict[str, Any]]:
    return [serialize_class_meeting(item) for item in _list_meetings(services, user)]


@router.post("", status_code=201, response_model=ClassMeetingResponse)
def create_class_meeting(
    payload: ClassMeetingPayload,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(payload.subject_id, "subject_id")
    meeting_id = services.class_meetings.create(
        user_id=user["_id"],
        academic_period_id=user.get("current_academic_period_id"),
        subject_id=subject_oid,
        weekday=payload.weekday,
        start_time=payload.start_time,
        end_time=payload.end_time,
        location=payload.location,
    )
    return serialize_class_meeting(_find_meeting(_list_meetings(services, user), meeting_id))


@router.put("/{meeting_id}", response_model=ClassMeetingResponse)
def update_class_meeting(
    meeting_id: str,
    payload: ClassMeetingPayload,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    meeting_oid = parse_object_id(meeting_id, "meeting_id")
    subject_oid = parse_object_id(payload.subject_id, "subject_id")
    services.class_meetings.update(
        user_id=user["_id"],
        academic_period_id=user.get("current_academic_period_id"),
        meeting_id=meeting_oid,
        subject_id=subject_oid,
        weekday=payload.weekday,
        start_time=payload.start_time,
        end_time=payload.end_time,
        location=payload.location,
    )
    return serialize_class_meeting(
        _find_meeting(_list_meetings(services, user), meeting_oid)
    )


@router.delete("/{meeting_id}", status_code=204)
def delete_class_meeting(
    meeting_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> Response:
    meeting_oid = parse_object_id(meeting_id, "meeting_id")
    services.class_meetings.delete(
        user["_id"], user.get("current_academic_period_id"), meeting_oid
    )
    return Response(status_code=204)
