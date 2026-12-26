"""Endpoints de tópicos e subtópicos por disciplina."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from src.api.dependencies import CurrentServices, CurrentUser
from src.api.schemas import TopicCreate, TopicResponse
from src.api.serialization import parse_object_id, serialize_topic
from src.domain.exceptions import EntityNotFoundError
from src.services.container import ApplicationServices
from src.services.report_service import build_topic_summary

router = APIRouter(prefix="/api/v1/subjects", tags=["topics"])


def _topic_progress_by_id(
    services: ApplicationServices,
    user: dict[str, Any],
    period_id: Any,
    topics: list[dict[str, Any]],
) -> dict[Any, dict[str, Any]]:
    subjects = services.subjects.list_for_period(user["_id"], period_id)
    sessions = services.sessions.list_for_user(user["_id"], subjects)
    summary = build_topic_summary(sessions, topics)
    return {row["topic_id"]: row for row in summary}


@router.get("/{subject_id}/topics", response_model=list[TopicResponse])
def list_topics(
    subject_id: str,
    user: CurrentUser,
    services: CurrentServices,
) -> list[dict[str, Any]]:
    subject_oid = parse_object_id(subject_id, "subject_id")
    period_id = user.get("current_academic_period_id")
    if period_id is None:
        return []
    topics = services.topics.list_for_subject(user["_id"], period_id, subject_oid)
    if not topics:
        return []
    progress_by_id = _topic_progress_by_id(services, user, period_id, topics)
    return [
        serialize_topic(topic, progress_by_id.get(topic["_id"])) for topic in topics
    ]


@router.post("/{subject_id}/topics", status_code=201, response_model=TopicResponse)
def create_topic(
    subject_id: str,
    payload: TopicCreate,
    user: CurrentUser,
    services: CurrentServices,
) -> dict[str, Any]:
    subject_oid = parse_object_id(subject_id, "subject_id")
    parent_oid = (
        parse_object_id(payload.parent_id, "parent_id") if payload.parent_id else None
    )
    period_id = user.get("current_academic_period_id")
    topic_id = services.topics.create(
        user_id=user["_id"],
        academic_period_id=period_id,
        subject_id=subject_oid,
        parent_id=parent_oid,
        title=payload.title,
        status=payload.status,
        difficulty=payload.difficulty,
    )
    topics = services.topics.list_for_subject(user["_id"], period_id, subject_oid)
    topic = next((item for item in topics if item["_id"] == topic_id), None)
    if topic is None:
        raise EntityNotFoundError("O tópico não foi encontrado.")
    progress_by_id = _topic_progress_by_id(services, user, period_id, [topic])
    return serialize_topic(topic, progress_by_id.get(topic["_id"]))
