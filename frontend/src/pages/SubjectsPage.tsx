import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  CornerDownRight,
  GraduationCap,
  Layers,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { meetingsApi, sessionsApi, subjectsApi } from '../api/endpoints';
import {
  useEvaluations,
  useInvalidatePlanner,
  useMeetings,
  useSessions,
  useSubjects,
  useTopics,
} from '../api/queries';
import type {
  ClassMeeting,
  Evaluation,
  StudySession,
  Subject,
  Topic,
  TopicDifficulty,
  TopicStatus,
} from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import {
  ClassMeetingModal,
  type ClassMeetingPreset,
} from '../components/ClassMeetingModal';
import { EvaluationModal } from '../components/EvaluationModal';
import { SubjectModal } from '../components/SubjectModal';
import { useShell } from '../components/shellContext';
import { TopicModal } from '../components/TopicModal';
import { useToast } from '../components/Toast';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Skeleton } from '../components/ui/Skeleton';
import {
  formatDateBR,
  formatDayMonth,
  WEEKDAYS_LONG_MON,
} from '../utils/dates';
import {
  formatDecimal,
  formatDuration,
  formatMinutes,
  formatPercent,
} from '../utils/format';
import { normalizeSearchText } from '../utils/quickSessionParser';
import { subjectCssVars } from '../utils/subjectColors';
import { cx } from '../utils/cx';

type TabKey = 'conteudos' | 'horarios' | 'avaliacoes' | 'sessoes';

const STATUS_LABEL: Record<TopicStatus, string> = {
  NOT_STARTED: 'Não iniciado',
  IN_PROGRESS: 'Em andamento',
  REVIEWED: 'Revisado',
  MASTERED: 'Masterizado',
};

const STATUS_TONE: Record<TopicStatus, 'pending' | 'warn' | 'accent' | 'done'> = {
  NOT_STARTED: 'pending',
  IN_PROGRESS: 'warn',
  REVIEWED: 'accent',
  MASTERED: 'done',
};

const DIFFICULTY_LABEL: Record<TopicDifficulty, string> = {
  LOW: 'Baixa',
  MEDIUM: 'Média',
  HIGH: 'Alta',
};

function formatGradeValue(value: number | null): string {
  return value === null ? '—' : formatDecimal(value, 1);
}

function TopicTree({ topics }: { topics: Topic[] }) {
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Topic[]>();
    const ids = new Set(topics.map((topic) => topic.id));
    for (const topic of topics) {
      const parentKey =
        topic.parent_id && ids.has(topic.parent_id) ? topic.parent_id : null;
      const bucket = map.get(parentKey) ?? [];
      bucket.push(topic);
      map.set(parentKey, bucket);
    }
    return map;
  }, [topics]);

  function renderNode(topic: Topic, depth: number) {
    const children = childrenByParent.get(topic.id) ?? [];
    const progressPercent = Math.min(100, Math.max(0, topic.progress * 100));
    return (
      <li key={topic.id}>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-field)] px-3.5 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-1.5">
              {depth > 0 ? (
                <CornerDownRight
                  size={13}
                  className="mt-1 flex-none text-[var(--text-tertiary)]"
                  aria-hidden="true"
                />
              ) : null}
              <p className="text-[13.5px] leading-snug font-semibold text-[var(--text-primary)]">
                {topic.title}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={STATUS_TONE[topic.status] ?? 'pending'}>
                {STATUS_LABEL[topic.status] ?? topic.status}
              </Badge>
              <span className="soft-pill">
                Dificuldade {DIFFICULTY_LABEL[topic.difficulty] ?? topic.difficulty}
              </span>
            </div>
          </div>

          <div className="mt-2.5">
            {topic.planned_minutes > 0 ? (
              <div className="flex items-center gap-3">
                <div
                  className="track track-sm flex-1"
                  role="progressbar"
                  aria-label={`Progresso de ${topic.title}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progressPercent)}
                >
                  <div
                    className="track-fill"
                    style={{ width: `${progressPercent}%`, background: 'var(--chart-done)' }}
                  />
                </div>
                <span className="mono flex-none text-[11.5px] text-[var(--text-secondary)]">
                  {formatMinutes(topic.completed_minutes)} / {formatMinutes(topic.planned_minutes)}
                </span>
              </div>
            ) : (
              <p className="text-[11.5px] text-[var(--text-tertiary)]">
                Sem sessões planejadas para este conteúdo.
              </p>
            )}
          </div>
        </div>

        {children.length > 0 ? (
          <ul className="mt-2 ml-3 space-y-2 border-l border-[var(--border-default)] pl-4">
            {children.map((child) => renderNode(child, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  }

  const roots = childrenByParent.get(null) ?? [];

  return <ul className="space-y-2">{roots.map((topic) => renderNode(topic, 0))}</ul>;
}

export function SubjectsPage() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { openSessionDrawer, openPeriodModal } = useShell();
  const invalidate = useInvalidatePlanner();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('conteudos');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectModal, setSubjectModal] = useState<{
    open: boolean;
    subject?: Subject | null;
  } | null>(() => (searchParams.get('novo') === '1' ? { open: true, subject: null } : null));
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [meetingModal, setMeetingModal] = useState<{
    open: boolean;
    meeting?: ClassMeeting | null;
    preset?: ClassMeetingPreset;
  } | null>(null);
  const [evaluationModalOpen, setEvaluationModalOpen] = useState(false);
  const [confirmDeleteMeetingId, setConfirmDeleteMeetingId] = useState<string | null>(null);
  const [busyMeetingId, setBusyMeetingId] = useState<string | null>(null);
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [legacyError, setLegacyError] = useState<string | null>(null);

  const subjectsQuery = useSubjects('current');
  const legacyQuery = useSubjects('legacy');
  const meetingsQuery = useMeetings();
  const evaluationsQuery = useEvaluations();
  const sessionsQuery = useSessions();

  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const legacySubjects = legacyQuery.data ?? [];
  const meetings = useMemo(() => meetingsQuery.data ?? [], [meetingsQuery.data]);
  const evaluations = useMemo(() => evaluationsQuery.data ?? [], [evaluationsQuery.data]);
  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);

  const selectedSubject =
    subjects.find((subject) => subject.id === selectedSubjectId) ?? subjects[0] ?? null;
  const activeSubjectId = selectedSubject?.id ?? null;
  const topicsQuery = useTopics(activeSubjectId);
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data]);

  const currentPeriodId = user?.current_academic_period_id ?? null;

  const activeTopics = topics;
  const activeMeetings = useMemo(
    () =>
      meetings
        .filter((meeting) => meeting.subject_id === activeSubjectId)
        .sort(
          (a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time)
        ),
    [meetings, activeSubjectId]
  );
  const activeEvaluations = useMemo(
    () =>
      evaluations
        .filter((evaluation) => evaluation.subject_id === activeSubjectId)
        .sort((a, b) => b.evaluation_date.localeCompare(a.evaluation_date)),
    [evaluations, activeSubjectId]
  );
  const activeSessions = useMemo(
    () =>
      sessions
        .filter((session) => session.subject_id === activeSubjectId)
        .sort(
          (a, b) =>
            b.study_date.localeCompare(a.study_date) ||
            b.study_time.localeCompare(a.study_time)
        ),
    [sessions, activeSubjectId]
  );

  const filteredSubjects = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery.trim());
    if (!normalizedQuery) return subjects;
    return subjects.filter((subject) =>
      normalizeSearchText(subject.name).includes(normalizedQuery)
    );
  }, [searchQuery, subjects]);

  const TABS: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'conteudos', label: 'Conteúdos', count: activeTopics.length },
    { key: 'horarios', label: 'Horários', count: activeMeetings.length },
    { key: 'avaliacoes', label: 'Avaliações', count: activeEvaluations.length },
    { key: 'sessoes', label: 'Sessões', count: activeSessions.length },
  ];

  async function assignLegacy(subject: Subject) {
    if (!currentPeriodId) return;
    setLegacyError(null);
    setAssigningId(subject.id);
    try {
      await subjectsApi.assignPeriod(subject.id, currentPeriodId);
      await invalidate();
      showToast({ message: `${subject.name} vinculada ao período atual` });
    } catch (assignError) {
      setLegacyError(errorMessage(assignError));
    } finally {
      setAssigningId(null);
    }
  }

  async function deleteMeeting(meetingId: string) {
    setBusyMeetingId(meetingId);
    try {
      await meetingsApi.remove(meetingId);
      await invalidate();
      setConfirmDeleteMeetingId(null);
      showToast({ message: 'Aula removida da grade' });
    } catch (deleteError) {
      showToast({ message: errorMessage(deleteError) });
    } finally {
      setBusyMeetingId(null);
    }
  }

  async function toggleSessionStatus(session: StudySession) {
    setSessionBusyId(session.id);
    const wasCompleted = session.status === 'Concluída';
    try {
      if (wasCompleted) {
        await sessionsApi.reopen(session.id);
      } else {
        await sessionsApi.complete(session.id);
      }
      await invalidate();
      showToast({ message: wasCompleted ? 'Sessão reaberta' : 'Sessão concluída' });
    } catch (statusError) {
      showToast({ message: errorMessage(statusError) });
    } finally {
      setSessionBusyId(null);
    }
  }

  function openNewMeeting() {
    if (!selectedSubject) return;
    setMeetingModal({
      open: true,
      meeting: null,
      preset: { subjectId: selectedSubject.id },
    });
  }

  function renderTopicsTab() {
    if (topicsQuery.isLoading) {
      return (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-16 w-4/5" />
        </div>
      );
    }
    if (topicsQuery.isError) {
      return (
        <div className="callout callout-danger" role="alert">
          <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <p className="font-medium">{errorMessage(topicsQuery.error)}</p>
            <Button variant="secondary" size="sm" onClick={() => void topicsQuery.refetch()}>
              Tentar novamente
            </Button>
          </div>
        </div>
      );
    }
    if (activeTopics.length === 0) {
      return (
        <EmptyState
          compact
          icon={<Layers size={18} />}
          title="Nenhum conteúdo cadastrado."
          description="Adicione tópicos e subtópicos para organizar o que será estudado e vincular às sessões."
          action={
            <Button variant="primary" size="sm" onClick={() => setTopicModalOpen(true)}>
              <Plus size={14} aria-hidden="true" />
              Adicionar conteúdo
            </Button>
          }
        />
      );
    }
    return <TopicTree topics={activeTopics} />;
  }

  function renderTabContent() {
    if (!selectedSubject) return null;
    if (tab === 'conteudos') {
      return (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Tópicos e subtópicos do que será estudado nesta disciplina.
            </p>
            <Button variant="secondary" size="sm" onClick={() => setTopicModalOpen(true)}>
              <Plus size={14} aria-hidden="true" />
              Adicionar conteúdo
            </Button>
          </div>
          {renderTopicsTab()}
          <p className="mt-4 text-[12px] text-[var(--text-tertiary)]">
            Edição e exclusão de conteúdos serão disponibilizadas em breve.
          </p>
        </div>
      );
    }

    if (tab === 'horarios') {
      return (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Aulas fixas da semana para esta disciplina.
            </p>
            <Button variant="secondary" size="sm" onClick={openNewMeeting}>
              <Plus size={14} aria-hidden="true" />
              Nova aula
            </Button>
          </div>
          {meetingsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : meetingsQuery.isError ? (
            <div className="callout callout-danger" role="alert">
              <p className="font-medium">{errorMessage(meetingsQuery.error)}</p>
            </div>
          ) : activeMeetings.length === 0 ? (
            <EmptyState
              compact
              icon={<CalendarDays size={18} />}
              title="Nenhuma aula fixa cadastrada."
              description="Adicione o dia e o horário da aula para vê-la na sua semana e no seu dia."
              action={
                <Button variant="primary" size="sm" onClick={openNewMeeting}>
                  <Plus size={14} aria-hidden="true" />
                  Nova aula
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2">
              {activeMeetings.map((meeting) => (
                <li
                  key={meeting.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-field)] px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge-aula">AULA</span>
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {WEEKDAYS_LONG_MON[meeting.weekday] ?? 'Dia'}
                      </span>
                      <span className="mono text-[12px] text-[var(--text-secondary)]">
                        {meeting.start_time}–{meeting.end_time}
                      </span>
                    </div>
                    {meeting.location ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-[12px] text-[var(--text-tertiary)]">
                        <MapPin size={12} aria-hidden="true" />
                        {meeting.location}
                      </p>
                    ) : null}
                  </div>

                  {confirmDeleteMeetingId === meeting.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-semibold text-[var(--overdue-fg)]">
                        Excluir esta aula?
                      </span>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => void deleteMeeting(meeting.id)}
                        disabled={busyMeetingId === meeting.id}
                      >
                        Confirmar exclusão
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmDeleteMeetingId(null)}
                      >
                        Manter
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setMeetingModal({ open: true, meeting })}
                      >
                        <Pencil size={13} aria-hidden="true" />
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteMeetingId(meeting.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Excluir
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }

    if (tab === 'avaliacoes') {
      return (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Avaliações registradas para consulta.
            </p>
            <Button variant="secondary" size="sm" onClick={() => setEvaluationModalOpen(true)}>
              <Plus size={14} aria-hidden="true" />
              Adicionar avaliação
            </Button>
          </div>
          {evaluationsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : evaluationsQuery.isError ? (
            <div className="callout callout-danger" role="alert">
              <p className="font-medium">{errorMessage(evaluationsQuery.error)}</p>
            </div>
          ) : activeEvaluations.length === 0 ? (
            <EmptyState
              compact
              icon={<GraduationCap size={18} />}
              title="Nenhuma avaliação registrada."
              description="Registre provas, trabalhos e exercícios para acompanhar o aproveitamento."
              action={
                <Button variant="primary" size="sm" onClick={() => setEvaluationModalOpen(true)}>
                  <Plus size={14} aria-hidden="true" />
                  Adicionar avaliação
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2">
              {activeEvaluations.map((evaluation: Evaluation) => {
                const ratio =
                  evaluation.score !== null &&
                  evaluation.max_score !== null &&
                  evaluation.max_score > 0
                    ? evaluation.score / evaluation.max_score
                    : null;
                return (
                  <li
                    key={evaluation.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-field)] px-3.5 py-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {evaluation.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge>{evaluation.type}</Badge>
                          <span className="mono text-[11.5px] text-[var(--text-tertiary)]">
                            {formatDateBR(evaluation.evaluation_date)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="mono text-[14px] font-bold text-[var(--text-primary)]">
                          {formatGradeValue(evaluation.score)} /{' '}
                          {formatGradeValue(evaluation.max_score)}
                        </p>
                        <p className="text-[11.5px] text-[var(--text-tertiary)]">
                          Aproveitamento {ratio !== null ? formatPercent(ratio) : '—'}
                        </p>
                      </div>
                    </div>
                    {ratio !== null ? (
                      <div
                        className="track track-sm mt-2.5"
                        role="progressbar"
                        aria-label={`Aproveitamento em ${evaluation.title}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(Math.min(1, ratio) * 100)}
                      >
                        <div
                          className="track-fill"
                          style={{
                            width: `${Math.min(100, Math.max(0, ratio * 100))}%`,
                            background: 'var(--chart-done)',
                          }}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );
    }

    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-[var(--text-secondary)]">
            Sessões de estudo desta disciplina.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openSessionDrawer({ subjectId: selectedSubject.id })}
          >
            <Plus size={14} aria-hidden="true" />
            Nova sessão
          </Button>
        </div>
        {sessionsQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : sessionsQuery.isError ? (
          <div className="callout callout-danger" role="alert">
            <p className="font-medium">{errorMessage(sessionsQuery.error)}</p>
          </div>
        ) : activeSessions.length === 0 ? (
          <EmptyState
            compact
            icon={<Clock size={18} />}
            title="Nenhuma sessão para esta disciplina."
            description="Planeje a primeira sessão de estudo para começar a acompanhar o progresso."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => openSessionDrawer({ subjectId: selectedSubject.id })}
              >
                <Plus size={14} aria-hidden="true" />
                Nova sessão
              </Button>
            }
          />
        ) : (
          <ul className="space-y-2">
            {activeSessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-field)] px-3.5 py-3"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-label={`Abrir sessão ${session.topic}`}
                  onClick={() => openSessionDrawer(undefined, session)}
                >
                  <span className="block truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {session.topic}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-[var(--text-secondary)]">
                    <span className="mono">{formatDayMonth(session.study_date)}</span> ·{' '}
                    <span className="mono">{session.study_time}</span> ·{' '}
                    {formatDuration(session.duration)}
                    {session.goal ? ` · ${session.goal}` : ''}
                  </span>
                </button>
                <Badge
                  tone={
                    session.effective_status === 'Concluída'
                      ? 'done'
                      : session.effective_status === 'Atrasada'
                        ? 'overdue'
                        : 'pending'
                  }
                >
                  {session.effective_status}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void toggleSessionStatus(session)}
                  disabled={sessionBusyId === session.id}
                >
                  {session.status === 'Concluída' ? (
                    <>
                      <RotateCcw size={13} aria-hidden="true" />
                      Reabrir
                    </>
                  ) : (
                    <>
                      <Check size={13} aria-hidden="true" />
                      Concluir
                    </>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Organização</p>
          <h1 className="mt-1 font-display text-[26px] leading-tight font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-[30px]">
            Disciplinas
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
            <span className="mono font-semibold text-[var(--text-primary)]">{subjects.length}</span>{' '}
            {subjects.length === 1 ? 'disciplina no período atual' : 'disciplinas no período atual'}
          </p>
        </div>
        <Button variant="primary" onClick={() => setSubjectModal({ open: true, subject: null })}>
          <Plus size={16} aria-hidden="true" />
          Adicionar disciplina
        </Button>
      </div>

      {legacySubjects.length > 0 ? (
        <div className="callout callout-warn mt-4" role="status">
          <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="font-semibold">
                {legacySubjects.length}{' '}
                {legacySubjects.length === 1
                  ? 'disciplina sem período acadêmico'
                  : 'disciplinas sem período acadêmico'}
              </p>
              <p className="text-[12.5px]">
                {currentPeriodId
                  ? 'Vincule-as ao período atual para vê-las na grade, nas sessões e nos relatórios.'
                  : 'Crie um período acadêmico para vincular estas disciplinas.'}
              </p>
              {!currentPeriodId ? (
                <div className="mt-2">
                  <Button variant="secondary" size="sm" onClick={openPeriodModal}>
                    Criar período
                  </Button>
                </div>
              ) : null}
            </div>

            {legacyError ? (
              <p className="text-[12.5px] font-semibold" role="alert">
                {legacyError}
              </p>
            ) : null}

            <ul className="space-y-1.5">
              {legacySubjects.map((subject) => (
                <li
                  key={subject.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--warning-border)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <span
                    className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"
                    style={subjectCssVars(subject.color, isDark)}
                  >
                    <span className="subject-swatch" aria-hidden="true" />
                    <span className="truncate">{subject.name}</span>
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void assignLegacy(subject)}
                    disabled={!currentPeriodId || assigningId === subject.id}
                    aria-label={`Vincular ${subject.name} ao período atual`}
                  >
                    {assigningId === subject.id ? 'Vinculando…' : 'Vincular ao período atual'}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[344px_minmax(0,1fr)]">
        <section className="surface-card h-fit min-w-0 p-4" aria-label="Lista de disciplinas">
          <div className="relative mb-3">
            <Search
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-[var(--text-tertiary)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Buscar disciplina"
              placeholder="Buscar disciplina…"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="pl-9"
            />
          </div>

          {subjectsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : subjectsQuery.isError ? (
            <div className="callout callout-danger" role="alert">
              <AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden="true" />
              <div className="min-w-0 space-y-2">
                <p className="font-medium">{errorMessage(subjectsQuery.error)}</p>
                <Button variant="secondary" size="sm" onClick={() => void subjectsQuery.refetch()}>
                  Tentar novamente
                </Button>
              </div>
            </div>
          ) : subjects.length === 0 ? (
            <EmptyState
              compact
              icon={<BookOpen size={18} />}
              title="Nenhuma disciplina neste período."
              description="Adicione sua primeira disciplina para organizar conteúdos, aulas e avaliações."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setSubjectModal({ open: true, subject: null })}
                >
                  <Plus size={14} aria-hidden="true" />
                  Adicionar disciplina
                </Button>
              }
            />
          ) : filteredSubjects.length === 0 ? (
            <p className="px-1 py-4 text-[13px] text-[var(--text-secondary)]">
              Nenhuma disciplina encontrada para “{searchQuery.trim()}”.
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredSubjects.map((subject) => {
                const selected = subject.id === activeSubjectId;
                return (
                  <li key={subject.id}>
                    <button
                      type="button"
                      className={cx(
                        'relative flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] transition-colors',
                        selected
                          ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      )}
                      style={subjectCssVars(subject.color, isDark)}
                      aria-pressed={selected}
                      onClick={() => setSelectedSubjectId(subject.id)}
                    >
                      {selected ? (
                        <span
                          className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-[var(--action-primary)]"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="subject-swatch" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{subject.name}</span>
                      <ChevronRight
                        size={15}
                        className="flex-none text-[var(--text-tertiary)]"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selectedSubject ? (
          <section
            className="surface-card min-w-0"
            style={subjectCssVars(selectedSubject.color, isDark)}
            aria-label={`Detalhes de ${selectedSubject.name}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 p-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="subject-swatch h-4 w-4" aria-hidden="true" />
                  <h2 className="truncate font-display text-[22px] leading-tight font-bold text-[var(--text-primary)]">
                    {selectedSubject.name}
                  </h2>
                </div>
                <p className="mt-1.5 text-[12.5px] text-[var(--text-secondary)]">
                  <span className="mono">{activeTopics.length}</span>{' '}
                  {activeTopics.length === 1 ? 'conteúdo' : 'conteúdos'} ·{' '}
                  <span className="mono">{activeMeetings.length}</span> aulas/sem ·{' '}
                  <span className="mono">{activeEvaluations.length}</span>{' '}
                  {activeEvaluations.length === 1 ? 'avaliação' : 'avaliações'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openSessionDrawer({ subjectId: selectedSubject.id })}
                >
                  <CalendarDays size={14} aria-hidden="true" />
                  Planejar sessão
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSubjectModal({ open: true, subject: selectedSubject })}
                >
                  <Pencil size={14} aria-hidden="true" />
                  Editar
                </Button>
              </div>
            </div>

            <div className="border-b border-[var(--border-subtle)] px-4">
              <div
                role="tablist"
                aria-label="Detalhes da disciplina"
                className="flex gap-1 overflow-x-auto"
              >
                {TABS.map((item) => {
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      id={`tab-${item.key}`}
                      aria-selected={active}
                      aria-controls={`tabpanel-${item.key}`}
                      className={cx(
                        'relative shrink-0 px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors',
                        active
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                      )}
                      onClick={() => setTab(item.key)}
                    >
                      {item.label}{' '}
                      <span className="mono ml-0.5 text-[11.5px] font-medium opacity-75">
                        {item.count}
                      </span>
                      {active ? (
                        <span
                          className="absolute right-2 bottom-0 left-2 h-[2px] rounded-t bg-[var(--action-primary)]"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="p-5"
              role="tabpanel"
              id={`tabpanel-${tab}`}
              aria-labelledby={`tab-${tab}`}
            >
              {renderTabContent()}
            </div>
          </section>
        ) : subjectsQuery.isLoading ? (
          <div className="surface-card space-y-3 p-5">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <div className="surface-card p-6">
            <EmptyState
              icon={<BookOpen size={19} />}
              title="Selecione ou crie uma disciplina."
              description="Conteúdos, horários de aula, avaliações e sessões ficam organizados aqui."
              action={
                <Button
                  variant="primary"
                  onClick={() => setSubjectModal({ open: true, subject: null })}
                >
                  <Plus size={16} aria-hidden="true" />
                  Adicionar disciplina
                </Button>
              }
            />
          </div>
        )}
      </div>

      {subjectModal?.open ? (
        <SubjectModal
          subject={subjectModal.subject ?? null}
          onClose={() => {
            setSubjectModal(null);
            if (searchParams.get('novo') === '1') setSearchParams({}, { replace: true });
          }}
        />
      ) : null}

      {selectedSubject && topicModalOpen ? (
        <TopicModal
          subjectId={selectedSubject.id}
          subjectName={selectedSubject.name}
          topics={topics}
          onClose={() => setTopicModalOpen(false)}
        />
      ) : null}

      {meetingModal?.open ? (
        <ClassMeetingModal
          meeting={meetingModal.meeting ?? null}
          preset={meetingModal.preset}
          onClose={() => setMeetingModal(null)}
        />
      ) : null}

      {evaluationModalOpen ? (
        <EvaluationModal
          subjects={subjects}
          presetSubjectId={selectedSubject?.id}
          onClose={() => setEvaluationModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
