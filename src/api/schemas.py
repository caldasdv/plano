"""Schemas Pydantic v2 de entrada e saída da API HTTP."""

from __future__ import annotations

from datetime import date, time
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

TopicStatus = Literal["NOT_STARTED", "IN_PROGRESS", "REVIEWED", "MASTERED"]
TopicDifficulty = Literal["LOW", "MEDIUM", "HIGH"]
EvaluationType = Literal["Prova", "Trabalho", "Exercício"]
SubjectScope = Literal["current", "all", "legacy"]


class WeeklyGoalUpdate(BaseModel):
    hours: float = Field(description="Meta semanal em horas (1 a 80).")


class DarkModeUpdate(BaseModel):
    enabled: bool = Field(description="Preferência de modo escuro.")


class AcademicPeriodCreate(BaseModel):
    name: str = Field(description="Nome do período acadêmico.")
    start_date: date
    end_date: date


class AcademicPeriodResponse(BaseModel):
    id: str
    name: str
    start_date: str
    end_date: str
    status: str
    created_at: str | None = None
    updated_at: str | None = None


class SubjectCreate(BaseModel):
    name: str = Field(description="Nome da disciplina.")
    color: str = Field(default="#5E6AD2", description="Cor hexadecimal #RRGGBB.")


class SubjectResponse(BaseModel):
    id: str
    name: str
    color: str
    academic_period_id: str | None = None


class AssignPeriodRequest(BaseModel):
    academic_period_id: str


class ClassMeetingPayload(BaseModel):
    subject_id: str
    weekday: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    location: str = ""


class ClassMeetingResponse(BaseModel):
    id: str
    academic_period_id: str | None = None
    subject_id: str
    weekday: int
    start_time: str
    end_time: str
    location: str
    subject_name: str | None = None
    subject_color: str | None = None


class TopicCreate(BaseModel):
    title: str = Field(description="Título do tópico ou subtópico.")
    parent_id: str | None = None
    status: TopicStatus = "NOT_STARTED"
    difficulty: TopicDifficulty = "MEDIUM"

    @field_validator("parent_id")
    @classmethod
    def _empty_parent_is_none(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value


class TopicResponse(BaseModel):
    id: str
    academic_period_id: str | None = None
    subject_id: str
    parent_id: str | None = None
    title: str
    status: str
    difficulty: str
    planned_minutes: int = 0
    completed_minutes: int = 0
    session_count: int = 0
    progress: float = 0.0
    created_at: str | None = None
    updated_at: str | None = None


class SessionPayload(BaseModel):
    subject_id: str
    topic_id: str | None = None
    topic: str
    goal: str = ""
    study_date: date
    study_time: time
    duration: int
    priority: str = "Média"

    @field_validator("topic_id")
    @classmethod
    def _empty_topic_is_none(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value


class SessionResponse(BaseModel):
    id: str
    academic_period_id: str | None = None
    subject_id: str
    topic_id: str | None = None
    topic: str
    goal: str
    study_date: str
    study_time: str
    duration: int
    priority: str
    status: str
    effective_status: str
    subject_name: str | None = None
    subject_color: str | None = None


class EvaluationCreate(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    subject_id: str
    title: str
    evaluation_type: EvaluationType = Field(
        validation_alias=AliasChoices("evaluation_type", "type")
    )
    evaluation_date: date
    score: float = 0.0
    max_score: float = 10.0


class EvaluationResponse(BaseModel):
    id: str
    academic_period_id: str | None = None
    subject_id: str
    title: str
    type: str
    evaluation_date: str
    score: float | None = None
    max_score: float | None = None
    subject_name: str | None = None


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    identity: dict[str, str]
    weekly_goal_minutes: int
    current_academic_period_id: str | None = None
    dark_mode: bool = False
    onboarding_completed_at: str | None = None


class OnboardingStepResponse(BaseModel):
    key: str
    label: str
    done: bool


class OnboardingResponse(BaseModel):
    completed: bool
    steps: list[OnboardingStepResponse]
    next_step: OnboardingStepResponse | None = None
    completed_count: int
    total_count: int


class WeekDaySummary(BaseModel):
    dia: str
    data: str
    planejados: int
    concluídos: int
    pendentes: int
    atrasadas: int


class WeekReportResponse(BaseModel):
    week_start: str
    week_end: str
    goal_minutes: int
    days: list[WeekDaySummary]


class SubjectSummaryRow(BaseModel):
    disciplina: str
    planejados: int
    concluídos: int
    pendentes: int
    atrasadas: int


class SubjectReportResponse(BaseModel):
    start_date: str | None = None
    end_date: str | None = None
    subjects: list[SubjectSummaryRow]


class EvaluationSummaryRow(BaseModel):
    disciplina: str
    avaliacoes: int
    media: float
    aproveitamento: float


class AdaptiveGoalRow(BaseModel):
    disciplina: str
    minutos: int
    score: float
    motivo: str


class HealthResponse(BaseModel):
    status: str
    local_mode: bool
    local_auth: bool
