"""Agenda visual experimental baseada em Custom Component v2."""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import date, timedelta
from typing import Any

import streamlit as st

from src.domain.session_rules import effective_status

_AGENDA = st.components.v2.component(
    "study_agenda",
    html="""<p class="agenda-hint">Deslize para ver a semana completa.</p><div class="agenda-scroll"><div class="agenda" id="agenda-root" role="list" aria-label="Agenda semanal"></div></div>""",
    css="""
    .agenda-hint { display: none; margin: 0 0 .5rem; color: #3f5f8f; font: .8rem var(--st-font); }
    .agenda-scroll { max-width: 100%; overflow-x: auto; padding: .15rem .15rem .75rem; scrollbar-color: #0474c4 #e8eef8; scrollbar-width: thin; }
    .agenda { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .8rem; min-width: 0; }
    .day { padding: .8rem; border: 1px solid #a8c4ec; border-radius: 14px; background: #e8eef8; }
    .day.today { border-color: #0474c4; box-shadow: 0 0 0 3px rgba(4, 116, 196, .12), 0 10px 20px rgba(6, 69, 127, .1); }
    .day h3 { margin: 0 0 .9rem; padding-bottom: .7rem; border-bottom: 1px solid #a8c4ec; color: #06457f; font: 600 .95rem var(--st-heading-font); letter-spacing: .04em; text-transform: uppercase; }
    .day-body { position: relative; min-height: 720px; border-radius: 10px; background: repeating-linear-gradient(to bottom, transparent 0, transparent 29px, #a8c4ec 30px); }
    .empty { margin: 0; padding-top: 2rem; color: #3f5f8f; font: .75rem var(--st-font); text-align: center; }
    .session { position: absolute; top: calc(var(--session-top) * 1px); left: 0; width: 100%; min-height: 2.2rem; height: max(36px, calc(var(--session-height) * 1px)); margin: 0; padding: .4rem .55rem; overflow: hidden; border: 1px solid #a8c4ec; border-left: 4px solid var(--session-color, #0474c4); border-radius: 9px; background: #ffffff; color: #262b40; text-align: left; cursor: pointer; }
    .session:hover, .session:focus-visible { border-color: #0474c4; }
    .session:focus-visible { outline: 3px solid #a8c4ec; outline-offset: 2px; }
    .session strong, .session span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .session strong { color: #06457f; font: 700 .82rem var(--st-font); }
    .session span { margin-top: .15rem; font: .72rem var(--st-font); line-height: 1.2; }
    .class-block { position: absolute; top: calc(var(--session-top) * 1px); left: 0; width: 100%; height: max(36px, calc(var(--session-height) * 1px)); margin: 0; padding: .35rem .55rem; overflow: hidden; border: 1px dashed #5379ae; border-left: 4px solid var(--session-color, #5379ae); border-radius: 9px; background: rgba(168, 196, 236, .35); color: #262b40; box-sizing: border-box; }
    .class-block strong, .class-block span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .class-block strong { color: #06457f; font: 700 .72rem var(--st-font); letter-spacing: .04em; text-transform: uppercase; }
    .class-block span { margin-top: .1rem; font: .75rem var(--st-font); line-height: 1.2; }
    .session { z-index: 1; }
    .agenda.dark .class-block { border-color: #a8c4ec; background: rgba(83, 121, 174, .35); color: #f4f7fb; }
    .agenda.dark .class-block strong { color: #a8c4ec; }
    .agenda.dark .day { border-color: #5379ae; background: #1a243e; }
    .agenda.dark .day h3 { color: #a8c4ec; }
    .agenda.dark .day-body { background: repeating-linear-gradient(to bottom, transparent 0, transparent 29px, #5379ae 30px); }
    .agenda.dark .empty { color: #a8c4ec; }
    .agenda.dark .session { border-color: #5379ae; border-left-color: var(--session-color, #0474c4); background: #06457f; color: #f4f7fb; }
    .agenda.dark .session strong { color: #a8c4ec; }
    @media (max-width: 768px) { .agenda-hint { display: block; } .agenda-scroll { -webkit-overflow-scrolling: touch; } .agenda { grid-template-columns: repeat(7, minmax(155px, 1fr)); min-width: 1140px; } }
    """,
    js="""
    export default function (component) {
      const { data, parentElement, setTriggerValue } = component
      const root = parentElement.querySelector("#agenda-root")
      if (!root) return
      root.classList.toggle("dark", Boolean(data?.dark))
      root.replaceChildren()
      for (const day of (data?.days ?? [])) {
        const section = document.createElement("section")
        section.className = `day${day.is_today ? " today" : ""}`
        section.setAttribute("role", "listitem")
        const heading = document.createElement("h3")
        heading.textContent = day.label
        section.appendChild(heading)
        const body = document.createElement("div")
        body.className = "day-body"
        const latestEnd = Math.max(720, ...[...(day.sessions ?? []), ...(day.classes ?? [])].map((session) => {
          const start = Number(session.start_minute) - 360
          return start + Number(session.duration)
        }))
        body.style.minHeight = `${latestEnd + 24}px`
        for (const meeting of (day.classes ?? [])) {
          const block = document.createElement("div")
          block.className = "class-block"
          if (meeting.color) block.style.setProperty("--session-color", meeting.color)
          block.style.setProperty("--session-top", Math.max(0, meeting.start_minute - 360))
          block.style.setProperty("--session-height", Math.max(36, Number(meeting.duration)))
          block.setAttribute("role", "note")
          block.setAttribute("aria-label", `Aula de ${meeting.subject}, ${meeting.time} a ${meeting.end}`)
          const label = document.createElement("strong")
          label.textContent = `Aula · ${meeting.time}`
          const subject = document.createElement("span")
          subject.textContent = meeting.location ? `${meeting.subject} · ${meeting.location}` : meeting.subject
          block.append(label, subject)
          body.appendChild(block)
        }
        if (!day.sessions.length && !(day.classes ?? []).length) {
          const empty = document.createElement("p")
          empty.className = "empty"
          empty.textContent = "Sem sessões"
          body.appendChild(empty)
        }
        for (const session of day.sessions) {
          const button = document.createElement("button")
          button.className = "session"
          button.type = "button"
          if (session.color) button.style.setProperty("--session-color", session.color)
          button.style.setProperty("--session-top", Math.max(0, session.start_minute - 360))
          button.style.setProperty("--session-height", Math.max(36, Number(session.duration)))
          button.setAttribute("aria-label", `${session.time}, ${session.topic}, ${session.status}`)
          const time = document.createElement("strong")
          time.textContent = session.time
          const topic = document.createElement("span")
          topic.textContent = `${session.topic} · ${session.duration} min`
          button.append(time, topic)
          button.onclick = () => setTriggerValue("selected", session.id)
          body.appendChild(button)
        }
        section.appendChild(body)
        root.appendChild(section)
      }
    }
    """,
)


def _safe_color(value: Any, fallback: str) -> str:
    return value if isinstance(value, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", value) else fallback


def _minutes(value: str) -> int:
    return int(value[:2]) * 60 + int(value[3:5])


def render_study_agenda(
    sessions: Iterable[dict[str, Any]],
    week_start: date,
    *,
    key: str,
    dark_mode: bool = False,
    class_meetings: Iterable[dict[str, Any]] = (),
) -> str | None:
    """Renderiza a agenda e retorna o ID selecionado nesta execução."""
    sessions_by_date: dict[str, list[dict[str, Any]]] = {}
    for session in sessions:
        sessions_by_date.setdefault(session["study_date"], []).append(
            {
                "id": str(session["_id"]),
                "time": str(session["study_time"]),
                "topic": str(session["topic"]),
                "duration": str(session["duration"]),
                "start_minute": int(session["study_time"][:2]) * 60
                + int(session["study_time"][3:]),
                "status": effective_status(session),
                "color": str(session.get("subject_color", "#0474C4"))
                if isinstance(session.get("subject_color"), str)
                and re.fullmatch(r"#[0-9A-Fa-f]{6}", session["subject_color"])
                else "#0474C4",
            }
        )
    classes_by_weekday: dict[int, list[dict[str, Any]]] = {}
    for meeting in class_meetings:
        start = _minutes(str(meeting["start_time"]))
        classes_by_weekday.setdefault(int(meeting["weekday"]), []).append(
            {
                "time": str(meeting["start_time"]),
                "end": str(meeting["end_time"]),
                "subject": str(meeting.get("subject_name", "Aula")),
                "location": str(meeting.get("location") or ""),
                "start_minute": start,
                "duration": max(_minutes(str(meeting["end_time"])) - start, 0),
                "color": _safe_color(meeting.get("subject_color"), "#5379AE"),
            }
        )
    weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
    days = [
        {
            "label": f"{weekday} {(week_start + timedelta(days=offset)):%d/%m/%Y}",
            "date": (week_start + timedelta(days=offset)).isoformat(),
            "is_today": week_start + timedelta(days=offset) == date.today(),
            "sessions": sessions_by_date.get((week_start + timedelta(days=offset)).isoformat(), []),
            "classes": classes_by_weekday.get(offset, []),
        }
        for offset, weekday in enumerate(weekdays)
    ]
    result = _AGENDA(
        key=key, data={"days": days, "dark": dark_mode}, on_selected_change=lambda: None
    )
    return getattr(result, "selected", None)
