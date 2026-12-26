"""Endpoints de disciplinas."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import (
    AssignPeriodRequest,
    SubjectCreate,
    SubjectResponse,
    SubjectScope,
)
from src.api.serialization import parse_object_id, serialize_subject
from src.domain.exceptions import EntityNotFoundError

router = APIRouter(prefix="/api/v1/subjects", tags=["subjects"])


def _find_subject(subjects: list[dict[str, Any]], subject_id: Any) -> dict[str, Any]:
    subject = next((item for item in subjects if item["_id"] == subject_id), None)
    if subject is None:
        raise EntityNotFoundError("A disciplina não foi encontrada.")
    return subject


@router.get("", response_model=list[SubjectResponse])
def list_subjects(
    user: CurrentUser,
    services: CurrentServices,
    scope: SubjectScope = "current",
) -> list[dict[str, Any]]:
    if scope == "all":
        subjects = services.subjects.list_for_user(user["_id"])
    elif scope == "legacy":
        subjects = services.subjects.list_without_period(user["_id"])
    else:
        subjects = services.subjects.list_for_period(
            user["_id"], user.get("current_academic_period_id")
        )
    return [serialize_subject(subject) for subject in subjects]


@router.post("", status_code=201, response_model=SubjectResponse)
def create_subject(
    payload: SubjectCreate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    current_period_id = user.get("current_academic_period_id")
    subject_id = services.subjects.create(
        user["_id"], current_period_id, payload.name, payload.color
    )
    subjects = services.subjects.list_for_period(user["_id"], current_period_id)
    return serialize_subject(_find_subject(subjects, subject_id))


@router.put("/{subject_id}", response_model=SubjectResponse)
def update_subject(
    subject_id: str,
    payload: SubjectCreate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(subject_id, "subject_id")
    current_period_id = user.get("current_academic_period_id")
    services.subjects.update(
        user["_id"], subject_oid, current_period_id, payload.name, payload.color
    )
    subjects = services.subjects.list_for_period(user["_id"], current_period_id)
    return serialize_subject(_find_subject(subjects, subject_oid))


@router.post("/{subject_id}/assign-period", response_model=SubjectResponse)
def assign_subject_period(
    subject_id: str,
    payload: AssignPeriodRequest,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(subject_id, "subject_id")
    period_oid = parse_object_id(payload.academic_period_id, "academic_period_id")
    services.subjects.assign_legacy_to_period(user["_id"], subject_oid, period_oid)
    subjects = services.subjects.list_for_period(user["_id"], period_oid)
    return serialize_subject(_find_subject(subjects, subject_oid))
