"""Endpoints de relatórios e plano adaptativo de metas."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import (
    AdaptiveGoalRow,
    EvaluationSummaryRow,
    SubjectReportResponse,
    WeekReportResponse,
)
from src.services.report_service import (
    build_adaptive_goal_plan,
    build_evaluation_summary,
    build_subject_summary,
    build_week_summary,
)

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])


def _current_week_start() -> date:
    today = date.today()
    return today - timedelta(days=today.weekday())


@router.get("/week", response_model=WeekReportResponse)
def report_week(
    user: CurrentUser,
    services: CurrentServices,
    week_start: date | None = None,
) -> dict[str, Any]:
    base = week_start or _current_week_start()
    start = base - timedelta(days=base.weekday())
    end = start + timedelta(days=6)
    subjects = services.subjects.list_for_user(user["_id"])
    sessions = services.sessions.list_for_user(
        user["_id"], subjects, start_date=start, end_date=end
    )
    return {
        "week_start": start.isoformat(),
        "week_end": end.isoformat(),
        "goal_minutes": int(user.get("weekly_goal_minutes", 300)),
        "days": build_week_summary(sessions, start),
    }


@router.get("/subjects", response_model=SubjectReportResponse)
def report_subjects(
    user: CurrentUser,
    services: CurrentServices,
    start_date: date | None = None,
    end_date: date | None = None,
) -> dict[str, Any]:
    subjects = services.subjects.list_for_user(user["_id"])
    sessions = services.sessions.list_for_user(
        user["_id"], subjects, start_date=start_date, end_date=end_date
    )
    return {
        "start_date": start_date.isoformat() if start_date else None,
        "end_date": end_date.isoformat() if end_date else None,
        "subjects": build_subject_summary(sessions, subjects),
    }


@router.get("/evaluations", response_model=list[EvaluationSummaryRow])
def report_evaluations(
    user: CurrentUser,
    services: CurrentServices,
) -> list[dict[str, Any]]:
    period_id = user.get("current_academic_period_id")
    if period_id is None:
        return []
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    evaluations = services.evaluations.list_for_period(user["_id"], period_id, subjects)
    return build_evaluation_summary(evaluations, subjects)


@router.get("/adaptive-goal-plan", response_model=list[AdaptiveGoalRow])
def report_adaptive_goal_plan(
    user: CurrentUser,
    services: CurrentServices,
    strategy: str = "Equilibrada",
    total_minutes: int | None = None,
) -> list[dict[str, Any]]:
    period_id = user.get("current_academic_period_id")
    if period_id is None:
        return []
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    if not subjects:
        return []
    topics_by_subject = {
        subject["_id"]: services.topics.list_for_subject(
            user["_id"], period_id, subject["_id"]
        )
        for subject in subjects
    }
    evaluations = services.evaluations.list_for_period(user["_id"], period_id, subjects)
    week_start = _current_week_start()
    week_end = week_start + timedelta(days=6)
    sessions = services.sessions.list_for_user(
        user["_id"], subjects, start_date=week_start, end_date=week_end
    )
    minutes = (
        int(user.get("weekly_goal_minutes", 300))
        if total_minutes is None
        else int(total_minutes)
    )
    return build_adaptive_goal_plan(
        subjects, topics_by_subject, evaluations, sessions, minutes, strategy
    )
