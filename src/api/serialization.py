"""Conversão entre documentos MongoDB e dicionários compatíveis com os schemas."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import date, datetime
from typing import Any

from bson import ObjectId
from fastapi import HTTPException


def parse_object_id(raw: str, field_name: str = "id") -> ObjectId:
    """Converte uma string em ObjectId ou responde 422."""
    if not isinstance(raw, str) or not ObjectId.is_valid(raw):
        raise HTTPException(status_code=422, detail=f"{field_name} inválido.")
    return ObjectId(raw)


def serialize_value(value: Any) -> Any:
    """Serializa recursivamente ObjectId, datas e estruturas aninhadas."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Mapping):
        return {key: serialize_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [serialize_value(item) for item in value]
    return value


def _optional_id(value: Any) -> str | None:
    if value is None:
        return None
    return str(value)


def _optional_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def serialize_user(document: Mapping[str, Any]) -> dict[str, Any]:
    identity = document.get("identity") or {}
    return {
        "id": str(document["_id"]),
        "name": str(document.get("name", "")),
        "email": str(document.get("email", "")),
        "identity": {
            "provider": str(identity.get("provider", "")),
            "subject": str(identity.get("subject", "")),
        },
        "weekly_goal_minutes": int(document.get("weekly_goal_minutes", 300)),
        "current_academic_period_id": _optional_id(document.get("current_academic_period_id")),
        "dark_mode": bool(document.get("dark_mode", False)),
        "onboarding_completed_at": _optional_iso(document.get("onboarding_completed_at")),
    }


def serialize_academic_period(document: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": str(document["_id"]),
        "name": str(document.get("name", "")),
        "start_date": str(document.get("start_date", "")),
        "end_date": str(document.get("end_date", "")),
        "status": str(document.get("status", "")),
        "created_at": _optional_iso(document.get("created_at")),
        "updated_at": _optional_iso(document.get("updated_at")),
    }


def serialize_subject(document: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": str(document["_id"]),
        "name": str(document.get("name", "")),
        "color": str(document.get("color", "#787774")),
        "academic_period_id": _optional_id(document.get("academic_period_id")),
    }


def serialize_class_meeting(document: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": str(document["_id"]),
        "academic_period_id": _optional_id(document.get("academic_period_id")),
        "subject_id": _optional_id(document.get("subject_id")) or "",
        "weekday": int(document.get("weekday", 0)),
        "start_time": str(document.get("start_time", "")),
        "end_time": str(document.get("end_time", "")),
        "location": str(document.get("location", "")),
        "subject_name": (
            str(document["subject_name"]) if document.get("subject_name") is not None else None
        ),
        "subject_color": (
            str(document["subject_color"]) if document.get("subject_color") is not None else None
        ),
    }


def serialize_topic(
    document: Mapping[str, Any], progress: Mapping[str, Any] | None = None
) -> dict[str, Any]:
    progress = progress or {}
    return {
        "id": str(document["_id"]),
        "academic_period_id": _optional_id(document.get("academic_period_id")),
        "subject_id": _optional_id(document.get("subject_id")) or "",
        "parent_id": _optional_id(document.get("parent_id")),
        "title": str(document.get("title", "")),
        "status": str(document.get("status", "")),
        "difficulty": str(document.get("difficulty", "")),
        "planned_minutes": int(progress.get("planned_minutes", 0)),
        "completed_minutes": int(progress.get("completed_minutes", 0)),
        "session_count": int(progress.get("session_count", 0)),
        "progress": float(progress.get("progress", 0.0)),
        "created_at": _optional_iso(document.get("created_at")),
        "updated_at": _optional_iso(document.get("updated_at")),
    }


def serialize_session(document: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": str(document["_id"]),
        "academic_period_id": _optional_id(document.get("academic_period_id")),
        "subject_id": _optional_id(document.get("subject_id")) or "",
        "topic_id": _optional_id(document.get("topic_id")),
        "topic": str(document.get("topic", "")),
        "goal": str(document.get("goal", "")),
        "study_date": str(document.get("study_date", "")),
        "study_time": str(document.get("study_time", "")),
        "duration": int(document.get("duration", 0)),
        "priority": str(document.get("priority", "")),
        "status": str(document.get("status", "")),
        "effective_status": str(document.get("effective_status", document.get("status", ""))),
        "subject_name": (
            str(document["subject_name"]) if document.get("subject_name") is not None else None
        ),
        "subject_color": (
            str(document["subject_color"]) if document.get("subject_color") is not None else None
        ),
    }


def serialize_evaluation(document: Mapping[str, Any]) -> dict[str, Any]:
    score = document.get("score")
    max_score = document.get("max_score")
    return {
        "id": str(document["_id"]),
        "academic_period_id": _optional_id(document.get("academic_period_id")),
        "subject_id": _optional_id(document.get("subject_id")) or "",
        "title": str(document.get("title", "")),
        "type": str(document.get("type", "")),
        "evaluation_date": str(document.get("evaluation_date", "")),
        "score": float(score) if score is not None else None,
        "max_score": float(max_score) if max_score is not None else None,
        "subject_name": (
            str(document["subject_name"]) if document.get("subject_name") is not None else None
        ),
    }
