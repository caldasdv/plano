"""Endpoints de avaliações acadêmicas."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import EvaluationCreate, EvaluationResponse
from src.api.serialization import parse_object_id, serialize_evaluation
from src.domain.exceptions import EntityNotFoundError

router = APIRouter(prefix="/api/v1/evaluations", tags=["evaluations"])


@router.get("", response_model=list[EvaluationResponse])
def list_evaluations(
    user: CurrentUser,
    services: CurrentServices,
    subject_id: str | None = None,
) -> list[dict[str, Any]]:
    period_id = user.get("current_academic_period_id")
    if period_id is None:
        return []
    subject_filter = parse_object_id(subject_id, "subject_id") if subject_id else None
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    rows = services.evaluations.list_for_period(user["_id"], period_id, subjects)
    if subject_filter is not None:
        rows = [row for row in rows if row.get("subject_id") == subject_filter]
    return [serialize_evaluation(row) for row in rows]


@router.post("", status_code=201, response_model=EvaluationResponse)
def create_evaluation(
    payload: EvaluationCreate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(payload.subject_id, "subject_id")
    period_id = user.get("current_academic_period_id")
    evaluation_id = services.evaluations.create(
        user_id=user["_id"],
        academic_period_id=period_id,
        subject_id=subject_oid,
        title=payload.title,
        evaluation_type=payload.evaluation_type,
        evaluation_date=payload.evaluation_date,
        score=payload.score,
        max_score=payload.max_score,
    )
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    rows = services.evaluations.list_for_period(user["_id"], period_id, subjects)
    evaluation = next((row for row in rows if row["_id"] == evaluation_id), None)
    if evaluation is None:
        raise EntityNotFoundError("A avaliação não foi encontrada.")
    return serialize_evaluation(evaluation)
