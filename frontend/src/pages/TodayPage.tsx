import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { meApi, sessionsApi } from '../api/endpoints';
import {
  useInvalidatePlanner,
  useMeetings,
  useOnboarding,
  useSessions,
  useWeekReport,
} from '../api/queries';
import type { ClassMeeting, StudySession } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { ClassMeetingModal } from '../components/ClassMeetingModal';
import { useShell } from '../components/shellContext';
import { useToast } from '../components/Toast';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton } from '../components/ui/Skeleton';
import { WeeklyGoalPopover } from '../components/WeeklyGoalPopover';
import {
  DAY_END_MINUTES,
  DAY_START_MINUTES,
  formatDayMonth,
  formatLongDateUpper,
  formatRelativeDateLabel,
  greetingForHour,
  isSameDay,
  minutesToTime,
  parseISODate,
  startOfWeek,
  timeToMinutes,
  toISODate,
  WEEKDAYS_INITIAL_MON,
  weekdayIndexMon,
} from '../utils/dates';
import { formatDuration, formatMinutes, formatPercent, percentOf } from '../utils/format';
import { subjectCssVars } from '../utils/subjectColors';
import { cx } from '../utils/cx';

const HOUR_PX = 44;
const TIMELINE_HEIGHT = ((DAY_END_MINUTES - DAY_START_MINUTES) / 60) * HOUR_PX;

function statusTone(status: string): 'done' | 'pending' | 'overdue' {
  if (status === 'Concluída') return 'done';
  if (status === 'Atrasada') return 'overdue';
  return 'pending';
}

function statusLabel(status: string): string {
  if (status === 'Concluída') return 'Concluída';
  if (status === 'Atrasada') return 'Atrasada';
  return 'Pendente';
}

const STEP_ACTION_LABEL: Record<string, string> = {
  period: 'Criar período',
  subject: 'Adicionar disciplina',
  class: 'Adicionar aula',
  topic: 'Adicionar conteúdo',
  session: 'Planejar sessão',
  complete: 'Planejar sessão',
};

export function TodayPage() {
  const { user, setUser } = useAuth();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { openSessionDrawer, openPeriodModal } = useShell();
  const navigate = useNavigate();
  const invalidate = useInvalidatePlanner();
  const queryClient = useQueryClient();

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const todayISO = toISODate(now);
  const weekStartISO = toISODate(startOfWeek(now));
  const todayWeekday = weekdayIndexMon(now);

  const sessionsQuery = useSessions();
  const weekReportQuery = useWeekReport(weekStartISO);
  const meetingsQuery = useMeetings();
  const onboardingQuery = useOnboarding();

  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const meetings = meetingsQuery.data ?? [];
  const onboarding = onboardingQuery.data;
  const weekReport = weekReportQuery.data;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const heroMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);
  const [guidePending, setGuidePending] = useState(false);
  const [goalPopoverOpen, setGoalPopoverOpen] = useState(false);
  const [meetingModal, setMeetingModal] = useState<{
    open: boolean;
    meeting?: ClassMeeting | null;
  } | null>(null);

  useEffect(() => {
    if (!heroMenuOpen) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setHeroMenuOpen(false);
      setConfirmDeleteId(null);
      heroMenuTriggerRef.current?.focus();
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [heroMenuOpen]);

  const todaySessions = sessions.filter((session) => session.study_date === todayISO);
  const plannedMinutesToday = todaySessions.reduce((total, session) => total + session.duration, 0);
  const todayActive = todaySessions
    .filter((session) => session.status !== 'Concluída')
    .sort((a, b) => a.study_time.localeCompare(b.study_time));
  const completedToday = todaySessions
    .filter((session) => session.status === 'Concluída')
    .sort((a, b) => a.study_time.localeCompare(b.study_time));
  const overdueSessions = sessions
    .filter(
      (session) =>
        session.status !== 'Concluída' &&
        (session.effective_status === 'Atrasada' || session.study_date < todayISO)
    )
    .sort(
      (a, b) =>
        a.study_date.localeCompare(b.study_date) || a.study_time.localeCompare(b.study_time)
    );
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nextToday =
    todayActive.find((session) => timeToMinutes(session.study_time) >= nowMinutes) ??
    todayActive[0] ??
    null;
  const heroSession: StudySession | null = nextToday ?? overdueSessions[0] ?? null;
  const alsoToday = [
    ...todayActive.filter((session) => session.id !== heroSession?.id),
    ...overdueSessions.filter((session) => session.id !== heroSession?.id),
  ];
  const alsoTodaySorted = [...alsoToday].sort((a, b) => {
    const aDate = a.study_date === todayISO ? todayISO : a.study_date;
    const bDate = b.study_date === todayISO ? todayISO : b.study_date;
    return aDate.localeCompare(bDate) || a.study_time.localeCompare(b.study_time);
  });

  async function completeSession(session: StudySession) {
    setBusyId(session.id);
    try {
      await sessionsApi.complete(session.id);
      await invalidate();
      showToast({
        message: 'Sessão concluída',
        actionLabel: 'Desfazer',
        onAction: async () => {
          try {
            await sessionsApi.reopen(session.id);
            await invalidate();
            showToast({ message: 'Sessão reaberta' });
          } catch (reopenError) {
            throw new Error(errorMessage(reopenError), { cause: reopenError });
          }
        },
      });
    } catch (completeError) {
      showToast({ message: errorMessage(completeError) });
    } finally {
      setBusyId(null);
    }
  }

  async function reopenSession(session: StudySession) {
    setBusyId(session.id);
    try {
      await sessionsApi.reopen(session.id);
      await invalidate();
      showToast({ message: 'Sessão reaberta' });
    } catch (reopenError) {
      showToast({ message: errorMessage(reopenError) });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteSession(session: StudySession) {
    setBusyId(session.id);
    try {
      await sessionsApi.remove(session.id);
      await invalidate();
      setHeroMenuOpen(false);
      setConfirmDeleteId(null);
      showToast({ message: 'Sessão excluída' });
    } catch (deleteError) {
      showToast({ message: errorMessage(deleteError) });
    } finally {
      setBusyId(null);
    }
  }

  async function finishGuide() {
    setGuidePending(true);
    try {
      const updated = await meApi.completeOnboarding();
      setUser(updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['me', 'onboarding'] }),
        invalidate(),
      ]);
      showToast({ message: 'Guia concluído' });
    } catch (guideError) {
      showToast({ message: errorMessage(guideError) });
    } finally {
      setGuidePending(false);
    }
  }

  function handleStepAction(key: string) {
    if (key === 'period') {
      openPeriodModal();
    } else if (key === 'subject') {
      navigate('/disciplinas?novo=1');
    } else if (key === 'class') {
      navigate('/semana?novaAula=1');
    } else if (key === 'topic') {
      navigate('/disciplinas');
    } else {
      openSessionDrawer();
    }
  }

  const todayMeetings = meetings.filter((meeting) => meeting.weekday === todayWeekday);

  const minutesDoneWeek = weekReport?.days.reduce((total, day) => total + day.concluídos, 0) ?? 0;
  const goalMinutesWeek = weekReport?.goal_minutes ?? user?.weekly_goal_minutes ?? 300;
  const weekRatio = percentOf(minutesDoneWeek, goalMinutesWeek);
  const maxDayDone = Math.max(
    1,
    ...(weekReport?.days.map((day) => day.concluídos) ?? [1])
  );

  function blockPosition(startTime: string, endTime?: string, duration?: number) {
    const rawStart = timeToMinutes(startTime);
    const start = Math.max(DAY_START_MINUTES, rawStart);
    const rawEnd = endTime ? timeToMinutes(endTime) : rawStart + (duration ?? 60);
    const end = Math.min(DAY_END_MINUTES, rawEnd);
    if (end <= start) return null;
    return {
      top: ((start - DAY_START_MINUTES) / 60) * HOUR_PX,
      height: Math.max(20, ((end - start) / 60) * HOUR_PX),
    };
  }

  const queryError = sessionsQuery.error ?? meetingsQuery.error;
  const nowInWindow = nowMinutes >= DAY_START_MINUTES && nowMinutes <= DAY_END_MINUTES;

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{formatLongDateUpper(now)}</p>
          <h1 className="mt-1 font-display text-[30px] leading-tight font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-[34px]">
            {greetingForHour(now.getHours())}
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              {todaySessions.length} {todaySessions.length === 1 ? 'sessão' : 'sessões'} hoje
            </span>{' '}
            · <span className="mono">{formatMinutes(plannedMinutesToday)}</span> planejadas
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_376px]">
        <div className="min-w-0 space-y-6">
          {onboarding && !onboarding.completed ? (
            <section
              className="surface-card px-4 py-3.5 sm:px-5"
              aria-labelledby="primeiros-passos-titulo"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-2 text-left"
                  aria-expanded={guideOpen}
                  aria-controls="primeiros-passos-lista"
                  onClick={() => setGuideOpen((open) => !open)}
                >
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={cx(
                      'flex-none text-[var(--text-tertiary)] transition-transform',
                      !guideOpen && '-rotate-90'
                    )}
                  />
                  <span
                    id="primeiros-passos-titulo"
                    className="font-display text-[15px] font-semibold text-[var(--text-primary)]"
                  >
                    Primeiros passos
                  </span>
                  <span className="mono text-[12px] text-[var(--text-tertiary)]">
                    {onboarding.completed_count} de {onboarding.total_count}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void finishGuide()}
                  disabled={guidePending}
                >
                  {guidePending ? 'Concluindo…' : 'Concluir guia'}
                </Button>
              </div>

              {guideOpen ? (
                <div id="primeiros-passos-lista" className="mt-3">
                  <div
                    className="track track-sm mb-3"
                    role="progressbar"
                    aria-label="Progresso dos primeiros passos"
                    aria-valuemin={0}
                    aria-valuemax={onboarding.total_count}
                    aria-valuenow={onboarding.completed_count}
                  >
                    <div
                      className="track-fill"
                      style={{
                        width: `${percentOf(onboarding.completed_count, onboarding.total_count) * 100}%`,
                      }}
                    />
                  </div>
                  <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {onboarding.steps.map((step) => (
                      <li
                        key={step.key}
                        className="flex items-center justify-between gap-2 text-[13px]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {step.done ? (
                            <span
                              className="flex h-4 w-4 flex-none items-center justify-center rounded-full"
                              style={{
                                background: 'var(--done-bg)',
                                color: 'var(--done-fg)',
                                border: '1px solid var(--done-border)',
                              }}
                              aria-label="Concluído"
                            >
                              <Check size={11} aria-hidden="true" />
                            </span>
                          ) : (
                            <span
                              className="h-4 w-4 flex-none rounded-full border border-[var(--border-strong)]"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={cx(
                              'truncate',
                              step.done
                                ? 'text-[var(--text-tertiary)] line-through'
                                : 'font-medium text-[var(--text-primary)]'
                            )}
                          >
                            {step.label}
                          </span>
                        </span>
                        {!step.done ? (
                          <button
                            type="button"
                            className="flex-none text-[12px] font-semibold text-[var(--action-primary-pressed)] underline-offset-2 hover:underline"
                            onClick={() => handleStepAction(step.key)}
                          >
                            {STEP_ACTION_LABEL[step.key] ?? 'Abrir'}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {queryError ? (
            <div className="callout callout-danger" role="alert">
              <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
              <div className="min-w-0 space-y-2">
                <p className="font-medium">{errorMessage(queryError)}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void sessionsQuery.refetch();
                    void meetingsQuery.refetch();
                  }}
                >
                  Tentar novamente
                </Button>
              </div>
            </div>
          ) : null}

          <section aria-labelledby="proximo-passo-titulo">
            <div className="mb-3 flex items-center justify-between">
              <h2
                id="proximo-passo-titulo"
                className="font-display text-[17px] font-bold text-[var(--text-primary)]"
              >
                Próximo passo
              </h2>
              {heroSession ? (
                <span className="text-[12px] text-[var(--text-tertiary)]">
                  {heroSession.effective_status === 'Atrasada'
                    ? 'Sessão atrasada em aberto'
                    : 'Sessão em aberto'}
                </span>
              ) : null}
            </div>

            {sessionsQuery.isLoading ? (
              <div className="surface-card space-y-3 p-5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-9 w-44" />
              </div>
            ) : heroSession ? (
              <div
                className="surface-card relative p-5 pl-6"
                style={subjectCssVars(heroSession.subject_color, isDark)}
              >
                <span
                  className="absolute top-0 bottom-0 left-0 w-[3px] rounded-l-[16px]"
                  style={{ background: 'var(--subject-base)' }}
                  aria-hidden="true"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="subject-tag">
                    <span className="subject-swatch" aria-hidden="true" />
                    {heroSession.subject_name ?? 'Sem disciplina'}
                  </span>
                  <Badge tone={statusTone(heroSession.effective_status)}>
                    {statusLabel(heroSession.effective_status)}
                  </Badge>
                  <div className="relative ml-auto">
                    <button
                      ref={heroMenuTriggerRef}
                      type="button"
                      className="btn btn-ghost btn-icon"
                      aria-label="Mais ações da sessão"
                      aria-haspopup="menu"
                      aria-expanded={heroMenuOpen}
                      onClick={() => {
                        setHeroMenuOpen((open) => !open);
                        setConfirmDeleteId(null);
                      }}
                    >
                      <MoreHorizontal size={18} aria-hidden="true" />
                    </button>
                    {heroMenuOpen ? (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          aria-hidden="true"
                          onClick={() => {
                            setHeroMenuOpen(false);
                            setConfirmDeleteId(null);
                          }}
                        />
                        <div
                          className="menu-panel absolute top-full right-0 z-30 mt-1 w-[220px] p-1.5"
                          role="menu"
                          aria-label="Ações da sessão"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            className="menu-item"
                            onClick={() => {
                              setHeroMenuOpen(false);
                              openSessionDrawer(undefined, heroSession);
                            }}
                          >
                            <Pencil size={14} aria-hidden="true" />
                            Editar
                          </button>
                          {confirmDeleteId === heroSession.id ? (
                            <div className="mt-1 space-y-2 rounded-lg border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-2.5">
                              <p className="text-[12.5px] font-semibold text-[var(--overdue-fg)]">
                                Excluir esta sessão?
                              </p>
                              <div className="flex gap-2">
                                <Button
                                  variant="danger"
                                  size="sm"
                                  onClick={() => void deleteSession(heroSession)}
                                  disabled={busyId === heroSession.id}
                                >
                                  Confirmar exclusão
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancelar
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              className="menu-item text-[var(--overdue-fg)]"
                              onClick={() => setConfirmDeleteId(heroSession.id)}
                            >
                              Excluir
                            </button>
                          )}
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>

                <h3 className="mt-3 font-display text-[21px] leading-snug font-bold text-[var(--text-primary)]">
                  {heroSession.topic}
                </h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  {heroSession.goal || 'Sem objetivo definido para esta sessão.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={14} aria-hidden="true" />
                    <span className="mono">
                      {heroSession.study_date === todayISO
                        ? 'Hoje'
                        : `${formatRelativeDateLabel(heroSession.study_date, now)} · ${formatDayMonth(heroSession.study_date)}`}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={14} aria-hidden="true" />
                    <span className="mono font-semibold text-[var(--text-primary)]">
                      {heroSession.study_time}
                    </span>
                    · {formatDuration(heroSession.duration)}
                  </span>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    onClick={() => void completeSession(heroSession)}
                    disabled={busyId === heroSession.id}
                  >
                    <Check size={16} aria-hidden="true" />
                    {busyId === heroSession.id ? 'Concluindo…' : 'Concluir sessão'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => openSessionDrawer(undefined, heroSession)}
                  >
                    Reagendar
                  </Button>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<CalendarDays size={19} />}
                title={
                  completedToday.length > 0
                    ? 'Tudo concluído por hoje.'
                    : 'Nada planejado para hoje.'
                }
                description={
                  completedToday.length > 0
                    ? 'Você concluiu todas as sessões de hoje. Quer adiantar algum estudo ou descansar?'
                    : 'Escolha uma disciplina e crie sua próxima sessão de estudo.'
                }
                action={
                  <>
                    <Button variant="primary" onClick={() => openSessionDrawer()}>
                      <Plus size={16} aria-hidden="true" />
                      Nova sessão
                    </Button>
                    {user?.current_academic_period_id ? null : (
                      <Button variant="secondary" onClick={openPeriodModal}>
                        Criar período
                      </Button>
                    )}
                  </>
                }
              />
            )}
          </section>

          <section aria-labelledby="tambem-hoje-titulo">
            <div className="mb-3 flex items-center justify-between">
              <h2
                id="tambem-hoje-titulo"
                className="font-display text-[17px] font-bold text-[var(--text-primary)]"
              >
                Também hoje
              </h2>
              <span className="mono text-[12px] text-[var(--text-tertiary)]">
                {alsoTodaySorted.length}
              </span>
            </div>
            {sessionsQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : alsoTodaySorted.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-field)] px-4 py-3.5 text-[13px] text-[var(--text-secondary)]">
                Nenhuma outra sessão pendente ou atrasada.
              </p>
            ) : (
              <ul className="space-y-2">
                {alsoTodaySorted.map((session) => (
                  <li key={session.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      onClick={() => openSessionDrawer(undefined, session)}
                      aria-label={`Abrir sessão ${session.topic} de ${session.subject_name ?? 'disciplina'}`}
                    >
                      <span
                        className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px]"
                        style={subjectCssVars(session.subject_color, isDark)}
                      >
                        <span className="subject-swatch" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {session.topic}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-[var(--text-secondary)]">
                          {session.subject_name ?? 'Sem disciplina'} ·{' '}
                          {session.study_date === todayISO
                            ? 'Hoje'
                            : `${formatDayMonth(session.study_date)} `}
                          <span className="mono">{session.study_time}</span> ·{' '}
                          {formatDuration(session.duration)}
                        </span>
                      </span>
                      <Badge tone={statusTone(session.effective_status)}>
                        {statusLabel(session.effective_status)}
                      </Badge>
                      <ChevronRight
                        size={16}
                        className="hidden flex-none text-[var(--text-tertiary)] sm:block"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="concluidas-hoje-titulo">
            <div className="mb-3 flex items-center justify-between">
              <h2
                id="concluidas-hoje-titulo"
                className="font-display text-[17px] font-bold text-[var(--text-primary)]"
              >
                Concluídas hoje
              </h2>
              <span className="mono text-[12px] text-[var(--text-tertiary)]">
                {completedToday.length}
              </span>
            </div>
            {sessionsQuery.isLoading ? (
              <Skeleton className="h-14 w-full" />
            ) : completedToday.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-field)] px-4 py-3.5 text-[13px] text-[var(--text-secondary)]">
                Nenhuma sessão concluída hoje ainda.
              </p>
            ) : (
              <ul className="space-y-2">
                {completedToday.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                  >
                    <span
                      className="flex h-8 w-8 flex-none items-center justify-center rounded-lg"
                      style={subjectCssVars(session.subject_color, isDark)}
                    >
                      <Check size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {session.topic}
                      </p>
                      <p className="truncate text-[12px] text-[var(--text-secondary)]">
                        {session.subject_name ?? 'Sem disciplina'} ·{' '}
                        <span className="mono">{session.study_time}</span> ·{' '}
                        {formatDuration(session.duration)}
                      </p>
                    </div>
                    <Badge tone="done">Concluída</Badge>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void reopenSession(session)}
                      disabled={busyId === session.id}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      Reabrir
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section className="surface-card relative p-5" aria-labelledby="minha-semana-titulo">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2
                  id="minha-semana-titulo"
                  className="font-display text-[17px] font-bold text-[var(--text-primary)]"
                >
                  Minha semana
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                  Segunda a domingo
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Editar meta semanal"
                aria-expanded={goalPopoverOpen}
                onClick={() => setGoalPopoverOpen((open) => !open)}
              >
                <Pencil size={15} aria-hidden="true" />
              </button>
            </div>

            {goalPopoverOpen ? (
              <WeeklyGoalPopover
                currentMinutes={goalMinutesWeek}
                onClose={() => setGoalPopoverOpen(false)}
              />
            ) : null}

            {weekReportQuery.isLoading ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-7 w-36" />
                <Skeleton className="h-2 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : weekReportQuery.isError || !weekReport ? (
              <div className="mt-3 space-y-2">
                <p className="text-[13px] text-[var(--overdue-fg)]">
                  Não foi possível carregar o resumo da semana.
                </p>
                <Button variant="secondary" size="sm" onClick={() => void weekReportQuery.refetch()}>
                  Tentar novamente
                </Button>
              </div>
            ) : (
              <>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="mono font-display text-[26px] leading-none font-bold text-[var(--text-primary)]">
                    {formatMinutes(minutesDoneWeek)}
                  </span>
                  <span className="text-[13px] text-[var(--text-secondary)]">
                    de{' '}
                    <span className="mono font-semibold text-[var(--text-primary)]">
                      {formatMinutes(goalMinutesWeek)}
                    </span>{' '}
                    · <span className="mono font-semibold text-[var(--text-primary)]">{formatPercent(weekRatio)}</span>
                  </span>
                </p>
                <div
                  className="track mt-3"
                  role="progressbar"
                  aria-label="Progresso da meta semanal"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round(weekRatio * 100))}
                >
                  <div
                    className="track-fill"
                    style={{ width: `${Math.min(100, weekRatio * 100)}%`, background: 'var(--chart-done)' }}
                  />
                </div>

                <div className="mt-4 flex items-end gap-1">
                  {weekReport.days.map((day) => {
                    const dayDate = parseISODate(day.data);
                    const isToday = isSameDay(dayDate, now);
                    const initial = WEEKDAYS_INITIAL_MON[weekdayIndexMon(dayDate)];
                    const heightPercent =
                      day.concluídos > 0 ? Math.max(8, (day.concluídos / maxDayDone) * 100) : 0;
                    return (
                      <div
                        key={day.data}
                        className={cx(
                          'flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-0.5 py-1',
                          isToday && 'bg-[var(--bg-active)]'
                        )}
                        role="img"
                        aria-label={`${day.dia}: ${formatMinutes(day.concluídos)} concluídas de ${formatMinutes(day.planejados)} planejadas`}
                      >
                        <div className="flex h-14 w-full max-w-[22px] items-end overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--bg-field)]">
                          <div
                            className="w-full rounded-t-sm"
                            style={{
                              height: `${heightPercent}%`,
                              background: isToday ? 'var(--chart-done)' : 'var(--chart-planned)',
                            }}
                          />
                        </div>
                        <span
                          className={cx(
                            'mono text-[11px] font-semibold',
                            isToday
                              ? 'text-[var(--action-primary-pressed)]'
                              : 'text-[var(--text-tertiary)]'
                          )}
                        >
                          {initial}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
                  Barras por dia concluído · dia atual destacado
                </p>
              </>
            )}
          </section>

          <section className="surface-card p-5" aria-labelledby="seu-dia-titulo">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2
                  id="seu-dia-titulo"
                  className="font-display text-[17px] font-bold text-[var(--text-primary)]"
                >
                  Seu dia
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                  07:00–22:00 · aulas fixas e sessões
                </p>
              </div>
              <span className="mono rounded-md border border-[var(--border-default)] bg-[var(--bg-field)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
                07–22h
              </span>
            </div>

            {meetingsQuery.isLoading || sessionsQuery.isLoading ? (
              <div className="mt-4">
                <Skeleton className="h-[420px] w-full" />
              </div>
            ) : (
              <>
                {todayMeetings.length === 0 && todaySessions.length === 0 ? (
                  <p className="mt-3 text-[12.5px] text-[var(--text-secondary)]">
                    Sem aulas ou sessões para hoje.
                  </p>
                ) : null}
                <div className="mt-4 flex gap-2">
                  <div
                    className="relative w-11 flex-none"
                    style={{ height: `${TIMELINE_HEIGHT}px` }}
                    aria-hidden="true"
                  >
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
                          className="mono absolute right-1 text-[10.5px] leading-none text-[var(--text-tertiary)]"
                          style={{ top: `${offset}px`, transform }}
                        >
                          {String(hour).padStart(2, '0')}:00
                        </span>
                      );
                    })}
                  </div>

                  <div
                    className="relative min-w-0 flex-1 rounded-md border-l border-[var(--border-subtle)]"
                    style={{ height: `${TIMELINE_HEIGHT}px` }}
                    aria-label="Linha do tempo do dia"
                  >
                    {Array.from({ length: 16 }, (_, index) => index).map((index) => (
                      <div
                        key={index}
                        className="pointer-events-none absolute right-0 left-0"
                        style={{
                          top: `${index * HOUR_PX}px`,
                          borderTop: '1px solid var(--grid-line)',
                          opacity: index === 0 || index === 15 ? 0.75 : 0.45,
                        }}
                        aria-hidden="true"
                      />
                    ))}

                    {todayMeetings.map((meeting) => {
                      const position = blockPosition(meeting.start_time, meeting.end_time);
                      if (!position) return null;
                      const subjectName = meeting.subject_name ?? 'Aula';
                      return (
                        <button
                          key={meeting.id}
                          type="button"
                          className="absolute right-1.5 left-1.5 overflow-hidden rounded-lg border border-dashed px-2 py-1 text-left"
                          style={{
                            ...subjectCssVars(meeting.subject_color, isDark),
                            top: `${position.top}px`,
                            height: `${position.height}px`,
                            borderColor: 'var(--subject-base)',
                            background: 'var(--subject-soft)',
                            color: 'var(--subject-text)',
                            zIndex: 5,
                          }}
                          aria-label={`Aula: ${subjectName}, ${meeting.start_time} às ${meeting.end_time}`}
                          onClick={() => setMeetingModal({ open: true, meeting })}
                        >
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="badge-aula">AULA</span>
                            <span className="truncate text-[12px] font-semibold">{subjectName}</span>
                          </span>
                          {position.height >= 38 ? (
                            <span className="mono mt-0.5 block truncate text-[10.5px] opacity-90">
                              {meeting.start_time}–{meeting.end_time}
                              {meeting.location ? ` · ${meeting.location}` : ''}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}

                    {todaySessions.map((session) => {
                      const position = blockPosition(
                        session.study_time,
                        undefined,
                        session.duration
                      );
                      if (!position) return null;
                      const status = session.effective_status;
                      const isDone = status === 'Concluída';
                      const isOverdue = status === 'Atrasada';
                      const blockStyle = isDone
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
                          key={session.id}
                          type="button"
                          className="absolute right-1.5 left-1.5 overflow-hidden rounded-lg border border-l-[3px] px-2 py-1 text-left"
                          style={{
                            ...blockStyle,
                            top: `${position.top}px`,
                            height: `${position.height}px`,
                            zIndex: 10,
                          }}
                          aria-label={`Sessão: ${session.topic}, ${session.study_time}, ${formatDuration(session.duration)}`}
                          onClick={() => openSessionDrawer(undefined, session)}
                        >
                          <span className="block truncate text-[12px] font-semibold">
                            {session.topic}
                          </span>
                          {position.height >= 34 ? (
                            <span className="mono mt-0.5 block truncate text-[10.5px] opacity-90">
                              {session.study_time} · {formatDuration(session.duration)} ·{' '}
                              {session.subject_name ?? 'Sem disciplina'}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}

                    {nowInWindow ? (
                      <div
                        className="pointer-events-none absolute right-0 left-0"
                        style={{
                          top: `${((nowMinutes - DAY_START_MINUTES) / 60) * HOUR_PX}px`,
                          zIndex: 20,
                        }}
                        aria-hidden="true"
                      >
                        <div
                          className="h-[2px] w-full"
                          style={{ background: 'var(--action-primary)' }}
                        />
                        <span
                          className="mono absolute -top-2.5 right-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            background: 'var(--action-primary)',
                            color: 'var(--action-primary-fg)',
                          }}
                        >
                          agora {minutesToTime(nowMinutes)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {meetingModal?.open ? (
        <ClassMeetingModal
          meeting={meetingModal.meeting ?? null}
          onClose={() => setMeetingModal(null)}
        />
      ) : null}
    </div>
  );
}
