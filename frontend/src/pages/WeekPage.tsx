import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useMeetings, useSessions, useSubjects } from '../api/queries';
import type { ClassMeeting, StudySession } from '../api/types';
import { useTheme } from '../theme/ThemeContext';
import {
  ClassMeetingModal,
  type ClassMeetingPreset,
} from '../components/ClassMeetingModal';
import { useShell } from '../components/shellContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Skeleton } from '../components/ui/Skeleton';
import {
  addDays,
  DAY_END_MINUTES,
  DAY_START_MINUTES,
  formatWeekTitle,
  minutesToTime,
  pad2,
  startOfWeek,
  timeToMinutes,
  toISODate,
  WEEKDAYS_LONG_MON,
  WEEKDAYS_SHORT_MON,
} from '../utils/dates';
import { formatDuration } from '../utils/format';
import { subjectCssVars } from '../utils/subjectColors';
import { cx } from '../utils/cx';

const HOUR_PX = 52;
const GRID_HEIGHT = ((DAY_END_MINUTES - DAY_START_MINUTES) / 60) * HOUR_PX;

function clampRange(startTime: string, endTime?: string, duration?: number) {
  const rawStart = timeToMinutes(startTime);
  const rawEnd = endTime ? timeToMinutes(endTime) : rawStart + (duration ?? 60);
  if (rawEnd <= DAY_START_MINUTES || rawStart >= DAY_END_MINUTES) return null;
  const start = Math.max(DAY_START_MINUTES, rawStart);
  const end = Math.min(DAY_END_MINUTES, rawEnd);
  if (end <= start) return null;
  return {
    top: ((start - DAY_START_MINUTES) / 60) * HOUR_PX,
    height: Math.max(22, ((end - start) / 60) * HOUR_PX),
  };
}

type ViewMode = 'grade' | 'lista';

export function WeekPage() {
  const [now] = useState(() => new Date());
  const todayISO = toISODate(now);
  const { openSessionDrawer } = useShell();
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const [weekOffset, setWeekOffset] = useState(0);
  const [view, setView] = useState<ViewMode>('grade');
  const [showMeetings, setShowMeetings] = useState(true);
  const [showSessions, setShowSessions] = useState(true);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [meetingModal, setMeetingModal] = useState<{
    open: boolean;
    meeting?: ClassMeeting | null;
    preset?: ClassMeetingPreset;
  } | null>(() =>
    searchParams.get('novaAula') === '1' ? { open: true, meeting: null } : null
  );

  const weekStart = addDays(startOfWeek(now), weekOffset * 7);
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const startISO = toISODate(weekStart);
  const endISO = toISODate(days[6]);

  const meetingsQuery = useMeetings();
  const sessionsQuery = useSessions(startISO, endISO);
  const subjectsQuery = useSubjects('current');

  const meetings = meetingsQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const subjects = subjectsQuery.data ?? [];

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const isCurrentWeek = todayISO >= startISO && todayISO <= endISO;
  const nowInWindow = nowMinutes >= DAY_START_MINUTES && nowMinutes <= DAY_END_MINUTES;

  const loading = meetingsQuery.isLoading || sessionsQuery.isLoading;
  const error = meetingsQuery.error ?? sessionsQuery.error;
  const isEmptyWeek = !loading && !error && sessions.length === 0 && meetings.length === 0;

  function openNewMeeting() {
    setMeetingModal({ open: true, meeting: null });
  }

  function openSession(session: StudySession) {
    setSelectedSessionId(session.id);
    openSessionDrawer(undefined, session, {
      onClose: () => setSelectedSessionId(null),
    });
  }

  function renderNowLine() {
    if (!isCurrentWeek || !nowInWindow) return null;
    const top = ((nowMinutes - DAY_START_MINUTES) / 60) * HOUR_PX;
    return (
      <div
        className="pointer-events-none absolute right-0 left-0"
        style={{ top: `${top}px`, zIndex: 25 }}
        aria-hidden="true"
      >
        <div className="h-[2px] w-full" style={{ background: 'var(--action-primary)' }} />
        <span
          className="mono absolute -top-2.5 right-0 rounded px-1 py-0.5 text-[9.5px] font-semibold"
          style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)' }}
        >
          agora {minutesToTime(nowMinutes)}
        </span>
      </div>
    );
  }

  function renderMeetingBlock(meeting: ClassMeeting) {
    const position = clampRange(meeting.start_time, meeting.end_time);
    if (!position) return null;
    const subjectName = meeting.subject_name ?? 'Aula';
    return (
      <button
        key={`meeting-${meeting.id}`}
        type="button"
        className="absolute right-1 left-1 overflow-hidden rounded-lg border-[1.5px] border-dashed px-1.5 py-1 text-left"
        style={{
          ...subjectCssVars(meeting.subject_color, isDark),
          top: `${position.top}px`,
          height: `${position.height}px`,
          borderColor: 'var(--subject-base)',
          background: 'var(--subject-soft)',
          color: 'var(--subject-text)',
          zIndex: 5,
        }}
        aria-label={`Aula: ${subjectName}, ${WEEKDAYS_LONG_MON[meeting.weekday]}, ${meeting.start_time} às ${meeting.end_time}`}
        onClick={() => setMeetingModal({ open: true, meeting })}
      >
        <span className="flex flex-wrap items-center gap-1">
          <span className="badge-aula">AULA</span>
          <span className="truncate text-[11.5px] font-semibold">{subjectName}</span>
        </span>
        {position.height >= 36 ? (
          <span className="mono mt-0.5 block truncate text-[10px] opacity-90">
            {meeting.start_time}–{meeting.end_time}
          </span>
        ) : null}
        {position.height >= 58 && meeting.location ? (
          <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] opacity-90">
            <MapPin size={10} aria-hidden="true" />
            {meeting.location}
          </span>
        ) : null}
      </button>
    );
  }

  function renderSessionBlock(session: StudySession) {
    const position = clampRange(session.study_time, undefined, session.duration);
    if (!position) return null;
    const status = session.effective_status;
    const isDone = status === 'Concluída';
    const isOverdue = status === 'Atrasada';
    const selected = selectedSessionId === session.id;
    const palette = isDone
      ? {
          borderColor: 'var(--done-border)',
          background: 'var(--done-bg)',
          color: 'var(--done-fg)',
        }
      : isOverdue
        ? {
            borderColor: 'var(--overdue-border)',
            background: 'var(--overdue-bg)',
            color: 'var(--overdue-fg)',
          }
        : {
            ...subjectCssVars(session.subject_color, isDark),
            borderColor: 'var(--subject-base)',
            background: 'var(--subject-soft)',
            color: 'var(--subject-text)',
          };
    return (
      <button
        key={`session-${session.id}`}
        type="button"
        className="absolute right-1 left-1 overflow-hidden rounded-lg border border-l-[3px] px-1.5 py-1 text-left transition-shadow"
        style={{
          ...palette,
          top: `${position.top}px`,
          height: `${position.height}px`,
          zIndex: selected ? 15 : 10,
          boxShadow: selected
            ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--action-primary)'
            : undefined,
        }}
        aria-label={`Sessão: ${session.topic}, ${session.subject_name ?? 'Sem disciplina'}, ${session.study_time}, ${formatDuration(session.duration)}, ${status}`}
        aria-pressed={selected}
        onClick={() => openSession(session)}
      >
        <span className="block truncate text-[11.5px] font-semibold">{session.topic}</span>
        {position.height >= 34 ? (
          <span className="mono mt-0.5 block truncate text-[10px] opacity-90">
            {session.study_time} · {formatDuration(session.duration)}
          </span>
        ) : null}
        {position.height >= 56 ? (
          <span className="mt-0.5 block truncate text-[10px] opacity-90">
            {session.subject_name ?? 'Sem disciplina'}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[24px] leading-tight font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-[26px]">
            {formatWeekTitle(weekStart)}
          </h1>
          <div className="flex items-center gap-1" role="group" aria-label="Navegação de semana">
            <Button
              variant="secondary"
              size="icon"
              aria-label="Semana anterior"
              onClick={() => setWeekOffset((offset) => offset - 1)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setWeekOffset(0)}
              disabled={weekOffset === 0}
            >
              Hoje
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Próxima semana"
              onClick={() => setWeekOffset((offset) => offset + 1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Visualização da semana"
            options={[
              { value: 'grade', label: 'Semana' },
              { value: 'lista', label: 'Lista' },
            ]}
            value={view}
            onChange={setView}
          />
          <button
            type="button"
            className="chip-toggle"
            aria-pressed={showMeetings}
            onClick={() => setShowMeetings((value) => !value)}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px] border border-dashed border-[var(--border-strong)]"
              aria-hidden="true"
            />
            Aulas fixas
          </button>
          <button
            type="button"
            className="chip-toggle"
            aria-pressed={showSessions}
            onClick={() => setShowSessions((value) => !value)}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--action-primary)]"
              aria-hidden="true"
            />
            Sessões
          </button>
          <Button variant="secondary" onClick={openNewMeeting}>
            <Plus size={16} aria-hidden="true" />
            Nova aula
          </Button>
        </div>
      </div>

      {!subjectsQuery.isLoading && subjects.length === 0 ? (
        <div className="callout mt-4 items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2">
            <CalendarDays size={16} aria-hidden="true" />
            Cadastre disciplinas para montar sua grade de aulas e sessões.
          </p>
          <Link
            to="/disciplinas"
            className="text-[13px] font-semibold text-[var(--action-primary-pressed)] underline underline-offset-2"
          >
            Ir para Disciplinas
          </Link>
        </div>
      ) : null}

      {error ? (
        <div className="callout callout-danger mt-4" role="alert">
          <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <p className="font-medium">{errorMessage(error)}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void meetingsQuery.refetch();
                void sessionsQuery.refetch();
              }}
            >
              Tentar novamente
            </Button>
          </div>
        </div>
      ) : null}

      {isEmptyWeek ? (
        <div className="callout callout-accent mt-4 items-center justify-between gap-3">
          <p>Nenhuma aula ou sessão nesta semana. Adicione uma aula fixa ou crie uma sessão.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={openNewMeeting}>
              <Plus size={14} aria-hidden="true" />
              Nova aula
            </Button>
            <Button variant="primary" size="sm" onClick={() => openSessionDrawer()}>
              <Plus size={14} aria-hidden="true" />
              Nova sessão
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="surface-card mt-4 space-y-4 p-5">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-[420px] w-full" />
        </div>
      ) : view === 'grade' ? (
        <div className="surface-card mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div
                className="grid border-b border-[var(--border-subtle)]"
                style={{ gridTemplateColumns: '56px repeat(7, minmax(0, 1fr))' }}
              >
                <div aria-hidden="true" />
                {days.map((day, index) => {
                  const iso = toISODate(day);
                  const isToday = iso === todayISO;
                  return (
                    <div
                      key={iso}
                      className={cx('px-1 py-2.5 text-center', isToday && 'bg-[var(--bg-active)]')}
                      aria-current={isToday ? 'date' : undefined}
                    >
                      <span
                        className={cx(
                          'mono text-[10.5px] font-semibold tracking-[0.06em] uppercase',
                          isToday
                            ? 'text-[var(--action-primary-pressed)]'
                            : 'text-[var(--text-tertiary)]'
                        )}
                      >
                        {WEEKDAYS_SHORT_MON[index]}
                      </span>
                      <span
                        className={cx(
                          'mono ml-1.5 text-[12px] font-semibold',
                          isToday ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                        )}
                      >
                        {pad2(day.getDate())}/{pad2(day.getMonth() + 1)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div
                className="grid"
                style={{ gridTemplateColumns: '56px repeat(7, minmax(0, 1fr))' }}
              >
                <div className="relative" style={{ height: `${GRID_HEIGHT}px` }} aria-hidden="true">
                  {Array.from({ length: 16 }, (_, index) => index + 7).map((hour) => {
                    const offset = (hour - 7) * HOUR_PX;
                    const transform =
                      hour === 7
                        ? undefined
                        : hour === 22
                          ? 'translateY(-100%)'
                          : 'translateY(-50%)';
                    return (
                      <span
                        key={hour}
                        className="mono absolute right-2 text-[10px] text-[var(--text-tertiary)]"
                        style={{ top: `${offset}px`, transform }}
                      >
                        {String(hour).padStart(2, '0')}:00
                      </span>
                    );
                  })}
                </div>

                {days.map((day, dayIndex) => {
                  const iso = toISODate(day);
                  const isToday = iso === todayISO;
                  const dayMeetings = showMeetings
                    ? meetings.filter((meeting) => meeting.weekday === dayIndex)
                    : [];
                  const daySessions = showSessions
                    ? sessions.filter((session) => session.study_date === iso)
                    : [];
                  return (
                    <div
                      key={iso}
                      className="relative border-l border-[var(--border-subtle)]"
                      style={{
                        height: `${GRID_HEIGHT}px`,
                        background: isToday
                          ? 'color-mix(in srgb, var(--bg-active) 42%, transparent)'
                          : undefined,
                      }}
                      aria-label={`Coluna de ${WEEKDAYS_LONG_MON[dayIndex]}, ${pad2(day.getDate())}/${pad2(day.getMonth() + 1)}`}
                    >
                      {Array.from({ length: 15 }, (_, index) => index + 1).map((index) => (
                        <div
                          key={index}
                          className="pointer-events-none absolute right-0 left-0"
                          style={{
                            top: `${index * HOUR_PX}px`,
                            borderTop: '1px solid var(--grid-line)',
                            opacity: 0.55,
                          }}
                          aria-hidden="true"
                        />
                      ))}
                      {renderNowLine()}
                      {dayMeetings.map(renderMeetingBlock)}
                      {daySessions.map(renderSessionBlock)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {days.map((day, dayIndex) => {
            const iso = toISODate(day);
            const isToday = iso === todayISO;
            const dayMeetings = showMeetings
              ? meetings
                  .filter((meeting) => meeting.weekday === dayIndex)
                  .sort((a, b) => a.start_time.localeCompare(b.start_time))
              : [];
            const daySessions = showSessions
              ? sessions
                  .filter((session) => session.study_date === iso)
                  .sort((a, b) => a.study_time.localeCompare(b.study_time))
              : [];
            const hasItems = dayMeetings.length > 0 || daySessions.length > 0;
            return (
              <section
                key={iso}
                className={cx('surface-card p-4', isToday && 'border-[var(--action-primary-border)]')}
                aria-label={`${WEEKDAYS_LONG_MON[dayIndex]} ${pad2(day.getDate())}/${pad2(day.getMonth() + 1)}`}
              >
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-[15px] font-bold text-[var(--text-primary)]">
                    {WEEKDAYS_LONG_MON[dayIndex]}
                  </h2>
                  <span className="mono text-[12px] text-[var(--text-secondary)]">
                    {pad2(day.getDate())}/{pad2(day.getMonth() + 1)}
                  </span>
                  {isToday ? <Badge tone="accent">Hoje</Badge> : null}
                </div>

                {!hasItems ? (
                  <p className="mt-2 text-[13px] text-[var(--text-tertiary)]">
                    Sem aulas ou sessões.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {dayMeetings.map((meeting) => (
                      <li key={`list-meeting-${meeting.id}`}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 text-left"
                          style={{
                            ...subjectCssVars(meeting.subject_color, isDark),
                            borderColor: 'var(--subject-base)',
                            background: 'var(--subject-soft)',
                            color: 'var(--subject-text)',
                          }}
                          aria-label={`Aula: ${meeting.subject_name ?? 'Aula'}, ${WEEKDAYS_LONG_MON[meeting.weekday]}, ${meeting.start_time} às ${meeting.end_time}`}
                          onClick={() => setMeetingModal({ open: true, meeting })}
                        >
                          <span className="badge-aula">AULA</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold">
                              {meeting.subject_name ?? 'Aula'}
                            </span>
                            <span className="mono mt-0.5 block truncate text-[11.5px] opacity-90">
                              {meeting.start_time}–{meeting.end_time}
                              {meeting.location ? ` · ${meeting.location}` : ''}
                            </span>
                          </span>
                          <ChevronRight size={15} aria-hidden="true" className="flex-none opacity-70" />
                        </button>
                      </li>
                    ))}
                    {daySessions.map((session) => {
                      const status = session.effective_status;
                      const selected = selectedSessionId === session.id;
                      return (
                        <li key={`list-session-${session.id}`}>
                          <button
                            type="button"
                            className="flex w-full items-center gap-3 rounded-xl border bg-[var(--bg-surface)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                            style={{
                              borderColor: selected
                                ? 'var(--action-primary)'
                                : 'var(--border-subtle)',
                              boxShadow: selected
                                ? '0 0 0 2px var(--action-primary-soft)'
                                : undefined,
                            }}
                            aria-label={`Sessão: ${session.topic}, ${session.subject_name ?? 'Sem disciplina'}, ${session.study_time}, ${formatDuration(session.duration)}, ${status}`}
                            aria-pressed={selected}
                            onClick={() => openSession(session)}
                          >
                            <span
                              className="flex h-8 w-8 flex-none items-center justify-center rounded-lg"
                              style={subjectCssVars(session.subject_color, isDark)}
                            >
                              <Clock size={14} aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                                {session.topic}
                              </span>
                              <span className="mt-0.5 block truncate text-[12px] text-[var(--text-secondary)]">
                                {session.subject_name ?? 'Sem disciplina'} ·{' '}
                                <span className="mono">{session.study_time}</span> ·{' '}
                                {formatDuration(session.duration)}
                              </span>
                            </span>
                            <Badge
                              tone={
                                status === 'Concluída'
                                  ? 'done'
                                  : status === 'Atrasada'
                                    ? 'overdue'
                                    : 'pending'
                              }
                            >
                              {status}
                            </Badge>
                            <ChevronRight
                              size={15}
                              aria-hidden="true"
                              className="hidden flex-none text-[var(--text-tertiary)] sm:block"
                            />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {meetingModal?.open ? (
        <ClassMeetingModal
          meeting={meetingModal.meeting ?? null}
          preset={meetingModal.preset}
          onClose={() => {
            setMeetingModal(null);
            if (searchParams.get('novaAula') === '1') setSearchParams({}, { replace: true });
          }}
        />
      ) : null}
    </div>
  );
}
