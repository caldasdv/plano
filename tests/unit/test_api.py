from __future__ import annotations

import os
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from google.oauth2 import id_token as google_id_token

from src.api.app import create_app
from src.api.routers import health as health_router
from src.database import connection
from src.services import container as container_module

PROJECT_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "true")
    monkeypatch.delenv("PLANO_LOCAL_AUTH", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    connection.get_database.clear()
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
    connection.get_database.clear()


def _headers(profile: str = "empty") -> dict[str, str]:
    return {"X-Local-Profile": profile}


def _create_period_and_subject(client: TestClient, headers: dict[str, str]):
    period_response = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": "2026.2",
            "start_date": "2026-07-01",
            "end_date": "2026-12-31",
        },
    )
    assert period_response.status_code == 201, period_response.text
    subject_response = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "Banco de Dados", "color": "#4b83a6"},
    )
    assert subject_response.status_code == 201, subject_response.text
    return period_response.json(), subject_response.json()


def test_health_and_openapi(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "local_mode": True, "local_auth": True}

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ready"}

    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    paths = openapi.json()["paths"]
    for path in (
        "/health",
        "/health/ready",
        "/api/v1/me",
        "/api/v1/me/weekly-goal",
        "/api/v1/me/dark-mode",
        "/api/v1/me/onboarding",
        "/api/v1/me/onboarding/complete",
        "/api/v1/academic-periods",
        "/api/v1/academic-periods/{period_id}/activate",
        "/api/v1/academic-periods/{period_id}/archive",
        "/api/v1/subjects",
        "/api/v1/subjects/{subject_id}",
        "/api/v1/subjects/{subject_id}/assign-period",
        "/api/v1/subjects/{subject_id}/topics",
        "/api/v1/class-meetings",
        "/api/v1/class-meetings/{meeting_id}",
        "/api/v1/sessions",
        "/api/v1/sessions/{session_id}",
        "/api/v1/sessions/{session_id}/complete",
        "/api/v1/sessions/{session_id}/reopen",
        "/api/v1/evaluations",
        "/api/v1/reports/week",
        "/api/v1/reports/subjects",
        "/api/v1/reports/evaluations",
        "/api/v1/reports/adaptive-goal-plan",
    ):
        assert path in paths


def test_health_ready_returns_503_when_ping_fails(client, monkeypatch):
    def broken_command(_name):
        raise RuntimeError("mongo fora do ar")

    monkeypatch.setattr(
        health_router,
        "get_database",
        lambda: SimpleNamespace(command=broken_command),
    )
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Banco de dados indisponível."}


def test_auth_requires_credentials_when_local_auth_disabled(client, monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "false")
    monkeypatch.setenv("PLANO_LOCAL_AUTH", "false")
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["detail"] == "Autenticação obrigatória."


def test_auth_rejects_malformed_authorization_header(client):
    response = client.get("/api/v1/me", headers={"Authorization": "Token abc"})
    assert response.status_code == 401
    empty_bearer = client.get("/api/v1/me", headers={"Authorization": "Bearer "})
    assert empty_bearer.status_code == 401


def test_bearer_token_returns_503_without_google_client_id(client):
    response = client.get(
        "/api/v1/me", headers={"Authorization": "Bearer token-valido"}
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "Autenticação Google não configurada na API."


def test_bearer_token_is_rejected_when_google_verification_fails(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id-teste")

    def reject(*_args, **_kwargs):
        raise ValueError("token expirado")

    monkeypatch.setattr(google_id_token, "verify_oauth2_token", reject)
    response = client.get(
        "/api/v1/me", headers={"Authorization": "Bearer token-invalido"}
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Token inválido ou expirado."


def test_valid_bearer_token_creates_google_identity(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id-teste")
    calls = {}

    def verify(token, request, audience):
        calls["token"] = token
        calls["audience"] = audience
        calls["request"] = request
        return {"sub": "google-user-1", "name": "Ana Souza", "email": "ana@example.com"}

    monkeypatch.setattr(google_id_token, "verify_oauth2_token", verify)
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer token-ok"})
    assert response.status_code == 200
    payload = response.json()
    assert calls["token"] == "token-ok"
    assert calls["audience"] == "client-id-teste"
    assert payload["identity"] == {"provider": "google", "subject": "google-user-1"}
    assert payload["name"] == "Ana Souza"
    assert payload["email"] == "ana@example.com"


def test_local_profiles_are_isolated_and_invalid_profile_returns_400(client):
    demo = client.get("/api/v1/me", headers=_headers("demo"))
    empty = client.get("/api/v1/me", headers=_headers("empty"))
    assert demo.status_code == 200
    assert empty.status_code == 200
    assert demo.json()["identity"]["subject"] == "local-demo-user"
    assert empty.json()["identity"]["subject"] == "local-empty-user"
    assert demo.json()["id"] != empty.json()["id"]
    assert client.get("/api/v1/subjects", headers=_headers("demo")).json() != []
    assert client.get("/api/v1/subjects", headers=_headers("empty")).json() == []

    invalid = client.get("/api/v1/me", headers=_headers("outro"))
    assert invalid.status_code == 400
    assert invalid.json()["detail"] == "Perfil local inválido. Use 'demo' ou 'empty'."


def test_user_profile_and_onboarding_flow(client):
    headers = _headers()
    me = client.get("/api/v1/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["weekly_goal_minutes"] == 300
    assert me.json()["dark_mode"] is False

    goal = client.patch(
        "/api/v1/me/weekly-goal", headers=headers, json={"hours": 10}
    )
    assert goal.status_code == 200
    assert goal.json()["weekly_goal_minutes"] == 600

    invalid_goal = client.patch(
        "/api/v1/me/weekly-goal", headers=headers, json={"hours": 0}
    )
    assert invalid_goal.status_code == 400

    dark = client.patch(
        "/api/v1/me/dark-mode", headers=headers, json={"enabled": True}
    )
    assert dark.status_code == 200
    assert dark.json()["dark_mode"] is True

    onboarding = client.get("/api/v1/me/onboarding", headers=headers)
    assert onboarding.status_code == 200
    data = onboarding.json()
    assert data["completed"] is False
    assert data["total_count"] == 6
    assert data["completed_count"] == 0
    assert data["next_step"]["key"] == "period"
    assert len(data["steps"]) == 6

    completed = client.post("/api/v1/me/onboarding/complete", headers=headers)
    assert completed.status_code == 200
    assert completed.json()["onboarding_completed_at"] is not None

    onboarding_after = client.get("/api/v1/me/onboarding", headers=headers)
    assert onboarding_after.json()["completed"] is True


def test_academic_periods_flow(client):
    headers = _headers()
    assert client.get("/api/v1/academic-periods", headers=headers).json() == []

    created = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": "2026.2",
            "start_date": "2026-07-01",
            "end_date": "2026-12-31",
        },
    )
    assert created.status_code == 201
    first = created.json()
    assert first["name"] == "2026.2"
    assert first["status"] == "ACTIVE"
    assert first["id"]

    me = client.get("/api/v1/me", headers=headers).json()
    assert me["current_academic_period_id"] == first["id"]

    duplicate = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": " 2026.2 ",
            "start_date": "2026-07-01",
            "end_date": "2026-12-31",
        },
    )
    assert duplicate.status_code == 409

    invalid_dates = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": "Inválido",
            "start_date": "2026-12-31",
            "end_date": "2026-01-01",
        },
    )
    assert invalid_dates.status_code == 400

    second = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": "2027.1",
            "start_date": "2027-01-01",
            "end_date": "2027-06-30",
        },
    )
    assert second.status_code == 201
    assert client.get("/api/v1/me", headers=headers).json()[
        "current_academic_period_id"
    ] == first["id"]

    activated = client.post(
        f"/api/v1/academic-periods/{second.json()['id']}/activate", headers=headers
    )
    assert activated.status_code == 200
    assert activated.json()["id"] == second.json()["id"]
    assert client.get("/api/v1/me", headers=headers).json()[
        "current_academic_period_id"
    ] == second.json()["id"]

    archived = client.post(
        f"/api/v1/academic-periods/{first['id']}/archive", headers=headers
    )
    assert archived.status_code == 200
    assert archived.json()["status"] == "ARCHIVED"

    archive_current = client.post(
        f"/api/v1/academic-periods/{second.json()['id']}/archive", headers=headers
    )
    assert archive_current.status_code == 400

    archive_missing = client.post(
        f"/api/v1/academic-periods/{ObjectId()}/archive", headers=headers
    )
    assert archive_missing.status_code == 404

    listed = client.get("/api/v1/academic-periods", headers=headers).json()
    assert len(listed) == 2


def test_subjects_scope_create_update_and_assign_legacy(client):
    headers = _headers()
    period, subject = _create_period_and_subject(client, headers)
    assert subject["academic_period_id"] == period["id"]

    current = client.get("/api/v1/subjects?scope=current", headers=headers).json()
    assert [item["id"] for item in current] == [subject["id"]]

    duplicate = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "banco de dados", "color": "#112233"},
    )
    assert duplicate.status_code == 409

    invalid_color = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "Nova", "color": "azul"},
    )
    assert invalid_color.status_code == 400

    updated = client.put(
        f"/api/v1/subjects/{subject['id']}",
        headers=headers,
        json={"name": "Bancos de Dados", "color": "#112233"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Bancos de Dados"
    assert updated.json()["color"] == "#112233"

    user_id = client.get("/api/v1/me", headers=headers).json()["id"]
    legacy_id = connection.get_database().subjects.insert_one(
        {
            "user_id": ObjectId(user_id),
            "name": "Disciplina antiga",
            "name_normalized": "disciplina antiga",
            "color": "#445566",
        }
    ).inserted_id
    legacy_id_str = str(legacy_id)

    legacy = client.get("/api/v1/subjects?scope=legacy", headers=headers).json()
    assert [item["id"] for item in legacy] == [legacy_id_str]
    all_subjects = client.get("/api/v1/subjects?scope=all", headers=headers).json()
    assert {item["id"] for item in all_subjects} == {subject["id"], legacy_id_str}

    assigned = client.post(
        f"/api/v1/subjects/{legacy_id_str}/assign-period",
        headers=headers,
        json={"academic_period_id": period["id"]},
    )
    assert assigned.status_code == 200
    assert assigned.json()["academic_period_id"] == period["id"]
    assert client.get("/api/v1/subjects?scope=legacy", headers=headers).json() == []
    current_ids = {
        item["id"]
        for item in client.get("/api/v1/subjects?scope=current", headers=headers).json()
    }
    assert current_ids == {subject["id"], legacy_id_str}

    invalid_scope = client.get("/api/v1/subjects?scope=invalido", headers=headers)
    assert invalid_scope.status_code == 422


def test_class_meetings_flow_and_conflict(client):
    headers = _headers()
    _period, subject = _create_period_and_subject(client, headers)
    subject_id = subject["id"]
    assert client.get("/api/v1/class-meetings", headers=headers).json() == []

    created = client.post(
        "/api/v1/class-meetings",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 0,
            "start_time": "08:00",
            "end_time": "09:30",
            "location": "Sala 101",
        },
    )
    assert created.status_code == 201, created.text
    meeting = created.json()
    assert meeting["start_time"] == "08:00"
    assert meeting["end_time"] == "09:30"
    assert meeting["subject_name"] == "Banco de Dados"
    assert meeting["subject_color"] == "#4b83a6"

    conflict = client.post(
        "/api/v1/class-meetings",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 0,
            "start_time": "09:00",
            "end_time": "10:00",
            "location": "Sala 102",
        },
    )
    assert conflict.status_code == 400

    adjacent = client.post(
        "/api/v1/class-meetings",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 0,
            "start_time": "09:30",
            "end_time": "11:00",
            "location": "",
        },
    )
    assert adjacent.status_code == 201

    invalid_interval = client.post(
        "/api/v1/class-meetings",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 1,
            "start_time": "10:00",
            "end_time": "09:00",
            "location": "",
        },
    )
    assert invalid_interval.status_code == 400

    conflict_update = client.put(
        f"/api/v1/class-meetings/{meeting['id']}",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 0,
            "start_time": "10:00",
            "end_time": "11:30",
            "location": "Sala 101",
        },
    )
    assert conflict_update.status_code == 400

    updated = client.put(
        f"/api/v1/class-meetings/{meeting['id']}",
        headers=headers,
        json={
            "subject_id": subject_id,
            "weekday": 1,
            "start_time": "10:00",
            "end_time": "11:30",
            "location": "Laboratório 2",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["weekday"] == 1
    assert updated.json()["location"] == "Laboratório 2"

    deleted = client.delete(
        f"/api/v1/class-meetings/{meeting['id']}", headers=headers
    )
    assert deleted.status_code == 204
    assert deleted.content == b""

    remaining = client.get("/api/v1/class-meetings", headers=headers).json()
    assert len(remaining) == 1

    delete_missing = client.delete(
        f"/api/v1/class-meetings/{meeting['id']}", headers=headers
    )
    assert delete_missing.status_code == 404


def test_topics_flow_progress_and_validation(client):
    headers = _headers()
    _period, subject = _create_period_and_subject(client, headers)
    subject_id = subject["id"]

    root_response = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={
            "title": "Consultas SQL",
            "status": "NOT_STARTED",
            "difficulty": "MEDIUM",
        },
    )
    assert root_response.status_code == 201, root_response.text
    root = root_response.json()
    assert root["parent_id"] is None
    assert root["planned_minutes"] == 0
    assert root["progress"] == 0.0

    child_response = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={
            "title": "INNER JOIN",
            "parent_id": root["id"],
            "status": "IN_PROGRESS",
            "difficulty": "HIGH",
        },
    )
    assert child_response.status_code == 201
    assert child_response.json()["parent_id"] == root["id"]

    duplicate = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={"title": "consultas sql", "status": "NOT_STARTED", "difficulty": "LOW"},
    )
    assert duplicate.status_code == 400

    invalid_parent = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={"title": "Outro", "parent_id": "nao-e-id"},
    )
    assert invalid_parent.status_code == 422

    missing_parent = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={"title": "Outro", "parent_id": str(ObjectId())},
    )
    assert missing_parent.status_code == 400

    invalid_status = client.post(
        f"/api/v1/subjects/{subject_id}/topics",
        headers=headers,
        json={"title": "Outro", "status": "INVALIDO"},
    )
    assert invalid_status.status_code == 422

    listed = client.get(f"/api/v1/subjects/{subject_id}/topics", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 2

    today = date.today().isoformat()
    session = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic_id": root["id"],
            "topic": "Treinar joins",
            "study_date": today,
            "study_time": "10:00",
            "duration": 45,
            "priority": "Alta",
        },
    )
    assert session.status_code == 201, session.text
    completed = client.post(
        f"/api/v1/sessions/{session.json()['id']}/complete", headers=headers
    )
    assert completed.status_code == 200

    enriched = client.get(
        f"/api/v1/subjects/{subject_id}/topics", headers=headers
    ).json()
    by_id = {item["id"]: item for item in enriched}
    assert by_id[root["id"]]["planned_minutes"] == 45
    assert by_id[root["id"]]["completed_minutes"] == 45
    assert by_id[root["id"]]["session_count"] == 1
    assert by_id[root["id"]]["progress"] == 1.0
    assert by_id[child_response.json()["id"]]["planned_minutes"] == 0


def test_sessions_flow_filters_and_effective_status(client):
    headers = _headers()
    _period, subject = _create_period_and_subject(client, headers)
    subject_id = subject["id"]
    today = date.today()
    today_iso = today.isoformat()
    assert client.get("/api/v1/sessions", headers=headers).json() == []

    created = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Revisar SQL",
            "goal": "Resolver exercícios",
            "study_date": today_iso,
            "study_time": "14:00",
            "duration": 60,
            "priority": "Alta",
        },
    )
    assert created.status_code == 201, created.text
    first = created.json()
    assert first["study_time"] == "14:00"
    assert first["status"] == "Pendente"
    assert first["effective_status"] == "Pendente"
    assert first["subject_name"] == "Banco de Dados"
    assert first["subject_color"] == "#4b83a6"

    overlap = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Sobreposição",
            "study_date": today_iso,
            "study_time": "14:30",
            "duration": 30,
            "priority": "Média",
        },
    )
    assert overlap.status_code == 400

    second = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Revisão rápida",
            "study_date": today_iso,
            "study_time": "15:00",
            "duration": 30,
            "priority": "Baixa",
        },
    )
    assert second.status_code == 201

    past = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Passado",
            "study_date": (today - timedelta(days=1)).isoformat(),
            "study_time": "10:00",
            "duration": 30,
            "priority": "Média",
        },
    )
    assert past.status_code == 400

    invalid_subject = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": "nao-e-id",
            "topic": "X",
            "study_date": today_iso,
            "study_time": "10:00",
            "duration": 30,
        },
    )
    assert invalid_subject.status_code == 422

    missing_topic = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject_id,
            "study_date": today_iso,
            "study_time": "10:00",
            "duration": 30,
        },
    )
    assert missing_topic.status_code == 422

    conflict_update = client.put(
        f"/api/v1/sessions/{first['id']}",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Revisar SQL",
            "goal": "Resolver exercícios",
            "study_date": today_iso,
            "study_time": "15:15",
            "duration": 30,
            "priority": "Alta",
        },
    )
    assert conflict_update.status_code == 400

    updated = client.put(
        f"/api/v1/sessions/{first['id']}",
        headers=headers,
        json={
            "subject_id": subject_id,
            "topic": "Revisar SQL avançado",
            "goal": "Nova meta",
            "study_date": today_iso,
            "study_time": "16:00",
            "duration": 45,
            "priority": "Baixa",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["topic"] == "Revisar SQL avançado"
    assert updated.json()["duration"] == 45
    assert updated.json()["study_time"] == "16:00"
    assert updated.json()["priority"] == "Baixa"

    completed = client.post(
        f"/api/v1/sessions/{first['id']}/complete", headers=headers
    )
    assert completed.status_code == 200
    assert completed.json()["status"] == "Concluída"
    assert completed.json()["effective_status"] == "Concluída"

    reopened = client.post(
        f"/api/v1/sessions/{first['id']}/reopen", headers=headers
    )
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "Pendente"
    assert reopened.json()["effective_status"] == "Pendente"

    filtered = client.get(
        f"/api/v1/sessions?start_date={today_iso}&end_date={today_iso}",
        headers=headers,
    )
    assert filtered.status_code == 200
    assert len(filtered.json()) == 2

    tomorrow = (today + timedelta(days=1)).isoformat()
    empty_range = client.get(
        f"/api/v1/sessions?start_date={tomorrow}&end_date={tomorrow}",
        headers=headers,
    )
    assert empty_range.json() == []

    connection.get_database().study_sessions.update_one(
        {"_id": ObjectId(second.json()["id"])},
        {"$set": {"study_date": (today - timedelta(days=1)).isoformat()}},
    )
    overdue = next(
        row
        for row in client.get("/api/v1/sessions", headers=headers).json()
        if row["id"] == second.json()["id"]
    )
    assert overdue["effective_status"] == "Atrasada"

    deleted = client.delete(f"/api/v1/sessions/{first['id']}", headers=headers)
    assert deleted.status_code == 204
    assert deleted.content == b""

    delete_missing = client.delete(f"/api/v1/sessions/{first['id']}", headers=headers)
    assert delete_missing.status_code == 404

    complete_missing = client.post(
        f"/api/v1/sessions/{ObjectId()}/complete", headers=headers
    )
    assert complete_missing.status_code == 404


def test_evaluations_flow_and_filters(client):
    headers = _headers()
    _period, subject = _create_period_and_subject(client, headers)
    subject_id = subject["id"]
    second_subject = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "Algoritmos", "color": "#7158a6"},
    ).json()
    assert client.get("/api/v1/evaluations", headers=headers).json() == []

    created = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": subject_id,
            "title": "Prova 1",
            "type": "Prova",
            "evaluation_date": "2026-12-20",
            "score": 8.5,
            "max_score": 10.0,
        },
    )
    assert created.status_code == 201, created.text
    evaluation = created.json()
    assert evaluation["type"] == "Prova"
    assert evaluation["score"] == 8.5
    assert evaluation["subject_name"] == "Banco de Dados"

    second = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": second_subject["id"],
            "title": "Trabalho 1",
            "evaluation_type": "Trabalho",
            "evaluation_date": "2026-12-22",
            "score": 7.0,
            "max_score": 10.0,
        },
    )
    assert second.status_code == 201

    invalid_score = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": subject_id,
            "title": "Nota inválida",
            "type": "Prova",
            "evaluation_date": "2026-12-20",
            "score": 11.0,
            "max_score": 10.0,
        },
    )
    assert invalid_score.status_code == 400

    empty_title = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": subject_id,
            "title": "   ",
            "type": "Prova",
            "evaluation_date": "2026-12-20",
            "score": 5.0,
            "max_score": 10.0,
        },
    )
    assert empty_title.status_code == 400

    invalid_type = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": subject_id,
            "title": "Tipo inválido",
            "type": "Seminário",
            "evaluation_date": "2026-12-20",
        },
    )
    assert invalid_type.status_code == 422

    unknown_subject = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": str(ObjectId()),
            "title": "Sem disciplina",
            "type": "Prova",
            "evaluation_date": "2026-12-20",
            "score": 5.0,
            "max_score": 10.0,
        },
    )
    assert unknown_subject.status_code == 400

    all_rows = client.get("/api/v1/evaluations", headers=headers).json()
    assert len(all_rows) == 2

    filtered = client.get(
        f"/api/v1/evaluations?subject_id={subject_id}", headers=headers
    ).json()
    assert [row["id"] for row in filtered] == [evaluation["id"]]

    empty_filter = client.get(
        f"/api/v1/evaluations?subject_id={ObjectId()}", headers=headers
    )
    assert empty_filter.status_code == 200
    assert empty_filter.json() == []

    invalid_filter = client.get(
        "/api/v1/evaluations?subject_id=nao-e-id", headers=headers
    )
    assert invalid_filter.status_code == 422


def test_resources_without_current_period(client):
    headers = _headers()
    valid_id = str(ObjectId())

    assert client.get("/api/v1/subjects", headers=headers).json() == []
    create_subject = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "Sem período", "color": "#112233"},
    )
    assert create_subject.status_code == 400

    assert client.get("/api/v1/class-meetings", headers=headers).json() == []
    create_meeting = client.post(
        "/api/v1/class-meetings",
        headers=headers,
        json={
            "subject_id": valid_id,
            "weekday": 0,
            "start_time": "08:00",
            "end_time": "09:00",
        },
    )
    assert create_meeting.status_code == 400

    assert client.get(
        f"/api/v1/subjects/{valid_id}/topics", headers=headers
    ).json() == []
    create_topic = client.post(
        f"/api/v1/subjects/{valid_id}/topics",
        headers=headers,
        json={"title": "Conteúdo"},
    )
    assert create_topic.status_code == 400

    assert client.get("/api/v1/evaluations", headers=headers).json() == []
    create_evaluation = client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": valid_id,
            "title": "Prova",
            "type": "Prova",
            "evaluation_date": date.today().isoformat(),
            "score": 5.0,
            "max_score": 10.0,
        },
    )
    assert create_evaluation.status_code == 400

    assert client.get("/api/v1/sessions", headers=headers).json() == []
    create_session = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": valid_id,
            "topic": "Estudo",
            "study_date": date.today().isoformat(),
            "study_time": "10:00",
            "duration": 30,
        },
    )
    assert create_session.status_code == 400

    assert client.get("/api/v1/reports/evaluations", headers=headers).json() == []
    assert client.get("/api/v1/reports/adaptive-goal-plan", headers=headers).json() == []
    week = client.get("/api/v1/reports/week", headers=headers)
    assert week.status_code == 200
    assert len(week.json()["days"]) == 7
    subjects_report = client.get("/api/v1/reports/subjects", headers=headers)
    assert subjects_report.status_code == 200
    assert subjects_report.json()["subjects"] == []


def test_reports_with_custom_data(client):
    headers = _headers()
    period, subject = _create_period_and_subject(client, headers)
    client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": "Algoritmos", "color": "#7158a6"},
    )
    today = date.today()
    today_iso = today.isoformat()

    first_session = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject["id"],
            "topic": "Sessão 1",
            "study_date": today_iso,
            "study_time": "08:00",
            "duration": 60,
            "priority": "Alta",
        },
    )
    assert first_session.status_code == 201
    second_session = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "subject_id": subject["id"],
            "topic": "Sessão 2",
            "study_date": today_iso,
            "study_time": "09:30",
            "duration": 30,
            "priority": "Média",
        },
    )
    assert second_session.status_code == 201
    assert client.post(
        f"/api/v1/sessions/{first_session.json()['id']}/complete", headers=headers
    ).status_code == 200

    client.post(
        "/api/v1/evaluations",
        headers=headers,
        json={
            "subject_id": subject["id"],
            "title": "Prova",
            "type": "Prova",
            "evaluation_date": today_iso,
            "score": 8.0,
            "max_score": 10.0,
        },
    )

    week = client.get("/api/v1/reports/week", headers=headers)
    assert week.status_code == 200
    week_data = week.json()
    week_start = date.fromisoformat(week_data["week_start"])
    assert week_start.weekday() == 0
    assert week_data["week_end"] == (week_start + timedelta(days=6)).isoformat()
    assert week_data["goal_minutes"] == 300
    assert len(week_data["days"]) == 7
    today_row = next(row for row in week_data["days"] if row["data"] == today_iso)
    assert today_row["planejados"] == 90
    assert today_row["concluídos"] == 60
    assert today_row["pendentes"] == 1
    assert today_row["atrasadas"] == 0

    specific_week = client.get(
        "/api/v1/reports/week?week_start=2026-01-07", headers=headers
    ).json()
    assert specific_week["week_start"] == "2026-01-05"
    assert specific_week["week_end"] == "2026-01-11"

    subjects_report = client.get(
        f"/api/v1/reports/subjects?start_date={today_iso}&end_date={today_iso}",
        headers=headers,
    )
    assert subjects_report.status_code == 200
    subjects_data = subjects_report.json()
    assert subjects_data["start_date"] == today_iso
    assert subjects_data["end_date"] == today_iso
    rows = {row["disciplina"]: row for row in subjects_data["subjects"]}
    assert rows["Banco de Dados"]["planejados"] == 90
    assert rows["Banco de Dados"]["concluídos"] == 60
    assert rows["Banco de Dados"]["pendentes"] == 1
    assert rows["Algoritmos"]["planejados"] == 0

    evaluations_report = client.get("/api/v1/reports/evaluations", headers=headers)
    assert evaluations_report.status_code == 200
    assert evaluations_report.json() == [
        {
            "disciplina": "Banco de Dados",
            "avaliacoes": 1,
            "media": 8.0,
            "aproveitamento": 0.8,
        }
    ]

    adaptive = client.get(
        "/api/v1/reports/adaptive-goal-plan?total_minutes=120", headers=headers
    )
    assert adaptive.status_code == 200
    adaptive_data = adaptive.json()
    assert {row["disciplina"] for row in adaptive_data} == {
        "Banco de Dados",
        "Algoritmos",
    }
    assert sum(row["minutos"] for row in adaptive_data) == 120

    adaptive_strategy = client.get(
        "/api/v1/reports/adaptive-goal-plan?strategy=Priorizar%20notas&total_minutes=60",
        headers=headers,
    )
    assert adaptive_strategy.status_code == 200
    assert sum(row["minutos"] for row in adaptive_strategy.json()) == 60

    zero_plan = client.get(
        "/api/v1/reports/adaptive-goal-plan?total_minutes=0", headers=headers
    )
    assert zero_plan.status_code == 200
    assert zero_plan.json() == []


def test_error_handling_for_invalid_ids_duplicates_not_found_and_rules(client):
    headers = _headers()
    period, subject = _create_period_and_subject(client, headers)

    invalid_id = client.post(
        "/api/v1/academic-periods/nao-e-id/activate", headers=headers
    )
    assert invalid_id.status_code == 422
    assert invalid_id.json() == {"detail": "period_id inválido."}

    not_found = client.post(
        f"/api/v1/academic-periods/{ObjectId()}/activate", headers=headers
    )
    assert not_found.status_code == 400

    missing_delete = client.delete(
        f"/api/v1/class-meetings/{ObjectId()}", headers=headers
    )
    assert missing_delete.status_code == 404

    missing_session = client.delete(
        f"/api/v1/sessions/{ObjectId()}", headers=headers
    )
    assert missing_session.status_code == 404

    duplicate_subject = client.post(
        "/api/v1/subjects",
        headers=headers,
        json={"name": subject["name"], "color": "#112233"},
    )
    assert duplicate_subject.status_code == 409

    duplicate_period = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": period["name"],
            "start_date": "2026-07-01",
            "end_date": "2026-12-31",
        },
    )
    assert duplicate_period.status_code == 409

    invalid_rule = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={
            "name": "Regra inválida",
            "start_date": "2026-12-31",
            "end_date": "2026-01-01",
        },
    )
    assert invalid_rule.status_code == 400
    assert invalid_rule.json()["detail"]

    invalid_subject_id = client.put(
        "/api/v1/subjects/nao-e-id",
        headers=headers,
        json={"name": "X", "color": "#112233"},
    )
    assert invalid_subject_id.status_code == 422
    assert invalid_subject_id.json() == {"detail": "subject_id inválido."}


@pytest.mark.parametrize("origins", ["*", "*,http://localhost:5173"])
def test_cors_rejects_wildcard_with_credentials(monkeypatch, origins):
    monkeypatch.setenv("CORS_ORIGINS", origins)
    with pytest.raises(ValueError, match="CORS_ORIGINS não pode conter"):
        create_app()


def test_cors_allows_configured_origin_and_rejects_other(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "true")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    connection.get_database.clear()
    app = create_app()
    try:
        with TestClient(app) as test_client:
            allowed = test_client.get(
                "/health", headers={"Origin": "http://localhost:5173"}
            )
            assert allowed.status_code == 200
            assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"
            assert allowed.headers["access-control-allow-credentials"] == "true"

            blocked = test_client.get(
                "/health", headers={"Origin": "https://evil.example"}
            )
            assert blocked.status_code == 200
            assert "access-control-allow-origin" not in blocked.headers
    finally:
        connection.get_database.clear()


@pytest.mark.parametrize(
    "claims",
    [{}, {"sub": ""}, {"sub": None}, {"sub": 123}],
)
def test_google_token_requires_non_empty_string_sub(client, monkeypatch, claims):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id-teste")
    monkeypatch.setattr(
        google_id_token, "verify_oauth2_token", lambda *_args, **_kwargs: claims
    )
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer token"})
    assert response.status_code == 401
    assert response.json() == {"detail": "Token inválido ou expirado."}


def test_google_token_handles_null_name_and_email(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id-teste")
    monkeypatch.setattr(
        google_id_token,
        "verify_oauth2_token",
        lambda *_args, **_kwargs: {"sub": "google-1", "name": None, "email": None},
    )
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer token"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["name"] == "Estudante"
    assert payload["email"] == ""
    assert payload["identity"] == {"provider": "google", "subject": "google-1"}


def test_auth_matrix_real_mode_with_local_auth_accepts_local_profile(monkeypatch):
    monkeypatch.setenv("PLANO_LOCAL_MODE", "false")
    monkeypatch.setenv("PLANO_LOCAL_AUTH", "true")
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    database = mongomock.MongoClient()["plano_estudos_local"]
    monkeypatch.setattr(container_module, "get_database", lambda: database)
    connection.get_database.clear()
    try:
        with TestClient(create_app()) as test_client:
            health = test_client.get("/health").json()
            assert health == {"status": "ok", "local_mode": False, "local_auth": True}

            demo = test_client.get("/api/v1/me", headers=_headers("demo"))
            empty = test_client.get("/api/v1/me", headers=_headers("empty"))
            assert demo.status_code == 200
            assert empty.status_code == 200
            assert demo.json()["identity"]["subject"] == "local-demo-user"
            assert empty.json()["identity"]["subject"] == "local-empty-user"

            default = test_client.get("/api/v1/me")
            assert default.status_code == 200
            assert default.json()["identity"]["subject"] == "local-demo-user"

            invalid = test_client.get("/api/v1/me", headers=_headers("outro"))
            assert invalid.status_code == 400

        monkeypatch.setenv("PLANO_LOCAL_AUTH", "false")
        with TestClient(create_app()) as test_client:
            rejected = test_client.get("/api/v1/me", headers=_headers("demo"))
            assert rejected.status_code == 401
            assert rejected.json()["detail"] == "Autenticação obrigatória."
    finally:
        connection.get_database.clear()


def test_user_isolation_between_demo_and_empty(client):
    demo = _headers("demo")
    empty = _headers("empty")

    demo_periods = client.get("/api/v1/academic-periods", headers=demo).json()
    demo_subjects = client.get("/api/v1/subjects?scope=all", headers=demo).json()
    demo_sessions = client.get("/api/v1/sessions", headers=demo).json()
    demo_meetings = client.get("/api/v1/class-meetings", headers=demo).json()
    demo_evaluations = client.get("/api/v1/evaluations", headers=demo).json()
    assert demo_periods and demo_subjects and demo_sessions
    assert demo_meetings and demo_evaluations

    demo_period_id = demo_periods[0]["id"]
    demo_subject = demo_subjects[0]
    demo_subject_id = demo_subject["id"]
    demo_session = demo_sessions[0]
    demo_session_id = demo_session["id"]
    demo_meeting = demo_meetings[0]
    demo_meeting_id = demo_meeting["id"]

    assert client.get("/api/v1/academic-periods", headers=empty).json() == []
    assert client.get("/api/v1/subjects?scope=all", headers=empty).json() == []
    assert client.get("/api/v1/sessions", headers=empty).json() == []
    assert client.get("/api/v1/class-meetings", headers=empty).json() == []
    assert client.get("/api/v1/evaluations", headers=empty).json() == []

    empty_period = client.post(
        "/api/v1/academic-periods",
        headers=empty,
        json={
            "name": "2027.1",
            "start_date": "2027-01-01",
            "end_date": "2027-06-30",
        },
    )
    assert empty_period.status_code == 201, empty_period.text
    empty_period_id = empty_period.json()["id"]

    empty_subject = client.post(
        "/api/v1/subjects",
        headers=empty,
        json={"name": "Disciplina vazia", "color": "#336699"},
    )
    assert empty_subject.status_code == 201, empty_subject.text
    empty_subject_id = empty_subject.json()["id"]

    empty_topic = client.post(
        f"/api/v1/subjects/{empty_subject_id}/topics",
        headers=empty,
        json={"title": "Tópico vazio"},
    )
    assert empty_topic.status_code == 201, empty_topic.text
    empty_topic_id = empty_topic.json()["id"]

    today = date.today()
    tomorrow_iso = (today + timedelta(days=1)).isoformat()
    empty_meeting = client.post(
        "/api/v1/class-meetings",
        headers=empty,
        json={
            "subject_id": empty_subject_id,
            "weekday": 0,
            "start_time": "08:00",
            "end_time": "09:00",
        },
    )
    assert empty_meeting.status_code == 201, empty_meeting.text
    empty_meeting_id = empty_meeting.json()["id"]

    empty_session = client.post(
        "/api/v1/sessions",
        headers=empty,
        json={
            "subject_id": empty_subject_id,
            "topic_id": empty_topic_id,
            "topic": "Sessão vazia",
            "study_date": today.isoformat(),
            "study_time": "08:00",
            "duration": 30,
        },
    )
    assert empty_session.status_code == 201, empty_session.text
    empty_session_id = empty_session.json()["id"]

    empty_evaluation = client.post(
        "/api/v1/evaluations",
        headers=empty,
        json={
            "subject_id": empty_subject_id,
            "title": "Prova vazia",
            "type": "Prova",
            "evaluation_date": today.isoformat(),
            "score": 5.0,
            "max_score": 10.0,
        },
    )
    assert empty_evaluation.status_code == 201, empty_evaluation.text

    demo_topics_before = client.get(
        f"/api/v1/subjects/{demo_subject_id}/topics", headers=demo
    ).json()

    # Leituras filtram pelo usuário, mesmo com IDs do outro usuário.
    assert client.get(
        f"/api/v1/subjects/{demo_subject_id}/topics", headers=empty
    ).json() == []
    assert client.get(
        f"/api/v1/subjects/{empty_subject_id}/topics", headers=demo
    ).json() == []
    assert client.get(
        f"/api/v1/evaluations?subject_id={demo_subject_id}", headers=empty
    ).json() == []
    assert client.get(
        f"/api/v1/evaluations?subject_id={empty_subject_id}", headers=demo
    ).json() == []
    empty_subject_ids = {
        item["id"]
        for item in client.get("/api/v1/subjects?scope=all", headers=empty).json()
    }
    assert empty_subject_ids == {empty_subject_id}
    assert demo_subject_id not in empty_subject_ids
    assert [row["id"] for row in client.get("/api/v1/sessions", headers=empty).json()] == [
        empty_session_id
    ]
    assert [row["id"] for row in client.get("/api/v1/class-meetings", headers=empty).json()] == [
        empty_meeting_id
    ]

    # Sessões de outro usuário: alterar, concluir, reabrir e excluir.
    cross_session_payload = {
        "subject_id": empty_subject_id,
        "topic": "Tentativa intrusa",
        "goal": "Não deve alterar",
        "study_date": tomorrow_iso,
        "study_time": "23:59",
        "duration": 15,
        "priority": "Alta",
    }
    assert client.put(
        f"/api/v1/sessions/{demo_session_id}",
        headers=empty,
        json=cross_session_payload,
    ).status_code == 404
    assert client.post(
        f"/api/v1/sessions/{demo_session_id}/complete", headers=empty
    ).status_code == 404
    assert client.post(
        f"/api/v1/sessions/{demo_session_id}/reopen", headers=empty
    ).status_code == 404
    assert client.delete(
        f"/api/v1/sessions/{demo_session_id}", headers=empty
    ).status_code == 404
    demo_sessions_after = client.get("/api/v1/sessions", headers=demo).json()
    demo_session_after = next(
        row for row in demo_sessions_after if row["id"] == demo_session_id
    )
    assert demo_session_after["topic"] == demo_session["topic"]
    assert demo_session_after["status"] == demo_session["status"]
    assert demo_session_after["duration"] == demo_session["duration"]

    # Aulas de outro usuário: alterar e excluir.
    assert client.put(
        f"/api/v1/class-meetings/{demo_meeting_id}",
        headers=empty,
        json={
            "subject_id": empty_subject_id,
            "weekday": 2,
            "start_time": "10:00",
            "end_time": "11:00",
            "location": "Invasão",
        },
    ).status_code == 404
    assert client.delete(
        f"/api/v1/class-meetings/{demo_meeting_id}", headers=empty
    ).status_code == 404
    demo_meeting_after = next(
        row
        for row in client.get("/api/v1/class-meetings", headers=demo).json()
        if row["id"] == demo_meeting_id
    )
    assert demo_meeting_after["weekday"] == demo_meeting["weekday"]
    assert demo_meeting_after["start_time"] == demo_meeting["start_time"]
    assert demo_meeting_after["location"] == demo_meeting["location"]

    # Disciplina de outro usuário: editar e associar período.
    assert client.put(
        f"/api/v1/subjects/{demo_subject_id}",
        headers=empty,
        json={"name": "Disciplina invadida", "color": "#000000"},
    ).status_code == 400
    demo_subject_after = next(
        item
        for item in client.get("/api/v1/subjects?scope=all", headers=demo).json()
        if item["id"] == demo_subject_id
    )
    assert demo_subject_after["name"] == demo_subject["name"]
    assert demo_subject_after["color"] == demo_subject["color"]

    demo_user_id = client.get("/api/v1/me", headers=demo).json()["id"]
    legacy_id = connection.get_database().subjects.insert_one(
        {
            "user_id": ObjectId(demo_user_id),
            "name": "Legado demo",
            "name_normalized": "legado demo",
            "color": "#445566",
        }
    ).inserted_id
    legacy_id_str = str(legacy_id)
    assert client.post(
        f"/api/v1/subjects/{legacy_id_str}/assign-period",
        headers=empty,
        json={"academic_period_id": empty_period_id},
    ).status_code == 400
    assert "academic_period_id" not in connection.get_database().subjects.find_one(
        {"_id": legacy_id}
    )

    # Período de outro usuário: ativar e arquivar.
    assert client.post(
        f"/api/v1/academic-periods/{demo_period_id}/activate", headers=empty
    ).status_code == 400
    assert client.post(
        f"/api/v1/academic-periods/{demo_period_id}/archive", headers=empty
    ).status_code == 404
    demo_period_after = next(
        item
        for item in client.get("/api/v1/academic-periods", headers=demo).json()
        if item["id"] == demo_period_id
    )
    assert demo_period_after["status"] == "ACTIVE"

    # Criações com IDs de outro usuário não persistem.
    demo_evaluations_before = client.get("/api/v1/evaluations", headers=demo).json()
    demo_meetings_before = client.get("/api/v1/class-meetings", headers=demo).json()
    demo_sessions_before = client.get("/api/v1/sessions", headers=demo).json()
    assert client.post(
        f"/api/v1/subjects/{demo_subject_id}/topics",
        headers=empty,
        json={"title": "Tópico intruso"},
    ).status_code == 400
    assert client.post(
        "/api/v1/class-meetings",
        headers=empty,
        json={
            "subject_id": demo_subject_id,
            "weekday": 6,
            "start_time": "12:00",
            "end_time": "13:00",
        },
    ).status_code == 400
    assert client.post(
        "/api/v1/sessions",
        headers=empty,
        json={
            "subject_id": demo_subject_id,
            "topic": "Sessão intrusa",
            "study_date": tomorrow_iso,
            "study_time": "23:00",
            "duration": 30,
        },
    ).status_code == 400
    assert client.post(
        "/api/v1/evaluations",
        headers=empty,
        json={
            "subject_id": demo_subject_id,
            "title": "Avaliação intrusa",
            "type": "Prova",
            "evaluation_date": tomorrow_iso,
            "score": 5.0,
            "max_score": 10.0,
        },
    ).status_code == 400
    assert client.get(
        f"/api/v1/subjects/{demo_subject_id}/topics", headers=demo
    ).json() == demo_topics_before
    assert client.get("/api/v1/evaluations", headers=demo).json() == demo_evaluations_before
    assert client.get("/api/v1/class-meetings", headers=demo).json() == demo_meetings_before
    assert client.get("/api/v1/sessions", headers=demo).json() == demo_sessions_before

    # Sentido inverso: demo não altera recursos do empty.
    assert client.put(
        f"/api/v1/subjects/{empty_subject_id}",
        headers=demo,
        json={"name": "Disciplina invadida", "color": "#000000"},
    ).status_code == 400
    assert client.post(
        f"/api/v1/sessions/{empty_session_id}/complete", headers=demo
    ).status_code == 404
    assert client.delete(
        f"/api/v1/sessions/{empty_session_id}", headers=demo
    ).status_code == 404
    assert client.delete(
        f"/api/v1/class-meetings/{empty_meeting_id}", headers=demo
    ).status_code == 404
    assert client.post(
        f"/api/v1/academic-periods/{empty_period_id}/archive", headers=demo
    ).status_code == 404
    empty_sessions_after = client.get("/api/v1/sessions", headers=empty).json()
    assert [row["id"] for row in empty_sessions_after] == [empty_session_id]
    assert empty_sessions_after[0]["status"] == "Pendente"
    assert [
        row["id"] for row in client.get("/api/v1/class-meetings", headers=empty).json()
    ] == [empty_meeting_id]
    empty_period_after = next(
        item
        for item in client.get("/api/v1/academic-periods", headers=empty).json()
        if item["id"] == empty_period_id
    )
    assert empty_period_after["status"] == "ACTIVE"
    assert client.get("/api/v1/subjects?scope=all", headers=empty).json()[0][
        "name"
    ] == "Disciplina vazia"


def test_422_contract_for_invalid_id_and_invalid_payload(client):
    headers = _headers()
    invalid_id = client.post(
        "/api/v1/academic-periods/nao-e-id/activate", headers=headers
    )
    assert invalid_id.status_code == 422
    assert invalid_id.json() == {"detail": "period_id inválido."}
    assert isinstance(invalid_id.json()["detail"], str)

    invalid_payload = client.post(
        "/api/v1/academic-periods",
        headers=headers,
        json={"name": "Payload incompleto"},
    )
    assert invalid_payload.status_code == 422
    detail = invalid_payload.json()["detail"]
    assert isinstance(detail, list)
    assert detail
    assert isinstance(detail[0], dict)
    assert {"loc", "msg", "type"} <= set(detail[0])


def test_api_import_does_not_load_streamlit():
    code = (
        "import sys\n"
        "import src.api.app\n"
        "loaded = sorted(name for name in sys.modules if name == 'streamlit' "
        "or name.startswith('streamlit.'))\n"
        "assert not loaded, loaded\n"
    )
    env = dict(os.environ)
    env["PLANO_LOCAL_MODE"] = "true"
    env.pop("GOOGLE_CLIENT_ID", None)
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=PROJECT_ROOT,
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
