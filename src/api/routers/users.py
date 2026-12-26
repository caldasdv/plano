"""Endpoints do usuário autenticado e onboarding."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import (
    DarkModeUpdate,
    OnboardingResponse,
    UserResponse,
    WeeklyGoalUpdate,
)
from src.api.serialization import serialize_user
from src.domain.onboarding_rules import build_onboarding_steps, next_step
from src.services.container import ApplicationServices

router = APIRouter(prefix="/api/v1/me", tags=["users"])


def _refresh_user(services: ApplicationServices, user: dict[str, Any]) -> dict[str, Any]:
    identity = {
        **user["identity"],
        "name": str(user.get("name", "")),
        "email": str(user.get("email", "")),
    }
    return services.users.get_or_create_authenticated_user(identity)


@router.get("", response_model=UserResponse)
def get_me(user: CurrentUser) -> dict[str, Any]:
    return serialize_user(user)


@router.patch("/weekly-goal", response_model=UserResponse)
def update_weekly_goal(
    payload: WeeklyGoalUpdate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    services.users.update_weekly_goal(user["_id"], payload.hours)
    return serialize_user(_refresh_user(services, user))


@router.patch("/dark-mode", response_model=UserResponse)
def update_dark_mode(
    payload: DarkModeUpdate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    services.users.update_dark_mode(user["_id"], payload.enabled)
    return serialize_user(_refresh_user(services, user))


@router.post("/onboarding/complete", response_model=UserResponse)
def complete_onboarding(
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    services.users.complete_onboarding(user["_id"])
    return serialize_user(_refresh_user(services, user))


def _build_steps(services: ApplicationServices, user: dict[str, Any]):
    period_id = user.get("current_academic_period_id")
    if period_id is None:
        return build_onboarding_steps(
            has_period=False,
            subject_count=0,
            class_meeting_count=0,
            topic_count=0,
            session_count=0,
            completed_session_count=0,
        )
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    meetings = services.class_meetings.list_for_period(user["_id"], period_id, subjects)
    topic_count = 0
    for subject in subjects:
        if services.topics.list_for_subject(user["_id"], period_id, subject["_id"]):
            topic_count += 1
            break
    sessions = services.sessions.list_for_user(user["_id"], subjects)
    return build_onboarding_steps(
        has_period=True,
        subject_count=len(subjects),
        class_meeting_count=len(meetings),
        topic_count=topic_count,
        session_count=len(sessions),
        completed_session_count=sum(
            1 for session in sessions if session.get("status") == "Concluída"
        ),
    )


@router.get("/onboarding", response_model=OnboardingResponse)
def get_onboarding(
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    steps = _build_steps(services, user)
    upcoming = next_step(steps)
    serialized_steps = [
        {"key": step.key, "label": step.label, "done": step.done} for step in steps
    ]
    return {
        "completed": bool(user.get("onboarding_completed_at")),
        "steps": serialized_steps,
        "next_step": (
            {"key": upcoming.key, "label": upcoming.label, "done": upcoming.done}
            if upcoming is not None
            else None
        ),
        "completed_count": sum(1 for step in steps if step.done),
        "total_count": len(steps),
    }
