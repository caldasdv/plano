"""Endpoints de períodos acadêmicos."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import AcademicPeriodCreate, AcademicPeriodResponse
from src.api.serialization import parse_object_id, serialize_academic_period
from src.domain.exceptions import EntityNotFoundError

router = APIRouter(prefix="/api/v1/academic-periods", tags=["academic-periods"])


def _find_period(periods: list[dict[str, Any]], period_id: Any) -> dict[str, Any]:
    period = next((item for item in periods if item["_id"] == period_id), None)
    if period is None:
        raise EntityNotFoundError("O período acadêmico não foi encontrado.")
    return period


@router.get("", response_model=list[AcademicPeriodResponse])
def list_academic_periods(
    user: CurrentUser,
    services: CurrentServices,
) -> list[dict[str, Any]]:
    periods = services.academic_periods.list_for_user(user["_id"])
    return [serialize_academic_period(period) for period in periods]


@router.post("", status_code=201, response_model=AcademicPeriodResponse)
def create_academic_period(
    payload: AcademicPeriodCreate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    period_id = services.academic_periods.create(
        user_id=user["_id"],
        current_period_id=user.get("current_academic_period_id"),
        name=payload.name,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    periods = services.academic_periods.list_for_user(user["_id"])
    return serialize_academic_period(_find_period(periods, period_id))


@router.post("/{period_id}/activate", response_model=AcademicPeriodResponse)
def activate_academic_period(
    period_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    period_oid = parse_object_id(period_id, "period_id")
    services.academic_periods.set_current(user["_id"], period_oid)
    periods = services.academic_periods.list_for_user(user["_id"])
    return serialize_academic_period(_find_period(periods, period_oid))


@router.post("/{period_id}/archive", response_model=AcademicPeriodResponse)
def archive_academic_period(
    period_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    period_oid = parse_object_id(period_id, "period_id")
    services.academic_periods.archive(
        user["_id"], period_oid, user.get("current_academic_period_id")
    )
    periods = services.academic_periods.list_for_user(user["_id"])
    return serialize_academic_period(_find_period(periods, period_oid))
