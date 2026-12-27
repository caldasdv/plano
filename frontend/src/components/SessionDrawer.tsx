import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Clock, RotateCcw, Trash2, X } from 'lucide-react';
import { errorMessage } from '../api/client';
import { sessionsApi } from '../api/endpoints';
import { useMeetings, useSessions, useSubjects, useTopics } from '../api/queries';
import type { Priority, SessionPayload, StudySession } from '../api/types';
import { useInvalidatePlanner } from '../api/queries';
import { useToast } from './Toast';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { SegmentedControl } from './ui/SegmentedControl';
import { useTheme } from '../theme/ThemeContext';
import { formatDuration, formatMinutes } from '../utils/format';
import {
  formatRelativeDateLabel,
  isValidISODate,
  isValidTime,
  parseISODate,
  toISODate,
  WEEKDAYS_LONG_MON,
  weekdayIndexMon,
} from '../utils/dates';
import { subjectCssVars } from '../utils/subjectColors';
import { findNextFreeSlot } from '../utils/schedule';
import { useDialogFocus } from '../utils/useDialogFocus';
import type { SessionPreset } from './shellContext';

const DURATION_PRESETS = [30, 45, 60, 90];
const PRIORITY_OPTIONS: Array<{ value: Priority; label: string }> = [
  { value: 'Alta', label: 'Alta' },
  { value: 'Média', label: 'Média' },
  { value: 'Baixa', label: 'Baixa' },
];

export interface SessionDrawerProps {
  session?: StudySession | null;
  preset?: SessionPreset;
  onClose: () => void;
}

export function SessionDrawer({ session, preset, onClose }: SessionDrawerProps) {
  const isEditing = Boolean(session);
  const [now] = useState(() => new Date());
  const todayISO = useMemo(() => toISODate(now), [now]);
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const invalidate = useInvalidatePlanner();

  const { data: subjects = [] } = useSubjects('current');
  const { data: meetings = [] } = useMeetings();
  const { data: allSessions = [] } = useSessions();

  const initialPriority = (session?.priority as Priority | undefined) ?? preset?.priority ?? 'Média';

  const [subjectId, setSubjectId] = useState<string>(
    session?.subject_id ?? preset?.subjectId ?? ''
  );
  const [topicId, setTopicId] = useState<string>(
    session?.topic_id ?? preset?.topicId ?? ''
  );
  const [topic, setTopic] = useState<string>(session?.topic ?? preset?.topic ?? '');
  const [goal, setGoal] = useState<string>(session?.goal ?? preset?.goal ?? '');
  const [studyDate, setStudyDate] = useState<string>(
    session?.study_date ?? preset?.study_date ?? todayISO
  );
  const [studyTime, setStudyTime] = useState<string>(
    session?.study_time ?? preset?.study_time ?? '19:00'
  );
  const [duration, setDuration] = useState<number>(
    session?.duration ?? preset?.duration ?? 60
  );
  const [priority, setPriority] = useState<Priority>(initialPriority);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const effectiveSubjectId = subjectId || subjects[0]?.id || '';
  const topicsQuery = useTopics(effectiveSubjectId || null);
  const topics = topicsQuery.data ?? [];
  // Enquanto a lista de conteúdos não foi confirmada pela API (carregando ou em erro),
  // preserva o vínculo original para não descartá-lo silenciosamente ao salvar.
  const topicsConfirmed = topicsQuery.isSuccess && Array.isArray(topicsQuery.data);
  const validTopicId = topicId
    ? topicsConfirmed
      ? topics.some((item) => item.id === topicId)
        ? topicId
        : ''
      : topicId
    : '';
  const topicsLoading =
    Boolean(topicId) && topicsQuery.isPending && topicsQuery.fetchStatus === 'fetching';
  const topicsPending = Boolean(topicId) && !topicsConfirmed;
  const panelRef = useDialogFocus<HTMLElement>(onClose);

  const isOverdue = session?.effective_status === 'Atrasada';

  const freeSlot = useMemo(() => {
    if (!isOverdue || !session) return null;
    return findNextFreeSlot({
      fromDate: todayISO,
      now,
      duration: Math.max(1, Math.round(Number(duration) || 0)),
      meetings,
      sessions: allSessions,
      excludeSessionId: session.id,
    });
  }, [isOverdue, session, todayISO, now, duration, meetings, allSessions]);

  const selectedSubject = subjects.find((item) => item.id === effectiveSubjectId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!effectiveSubjectId) {
      setError('Selecione uma disciplina para a sessão.');
      return;
    }
    if (!topic.trim()) {
      setError('Informe o assunto da sessão.');
      return;
    }
    if (!isValidISODate(studyDate)) {
      setError('Informe uma data válida.');
      return;
    }
    if (!isValidTime(studyTime)) {
      setError('Informe um horário no formato HH:MM.');
      return;
    }
    const minutes = Number(duration);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setError('A duração deve ser maior que zero.');
      return;
    }

    const payload: SessionPayload = {
      subject_id: effectiveSubjectId,
      topic_id: validTopicId || null,
      topic: topic.trim(),
      goal: goal.trim(),
      study_date: studyDate,
      study_time: studyTime,
      duration: Math.round(minutes),
      priority,
    };

    setPending(true);
    try {
      if (session) {
        await sessionsApi.update(session.id, payload);
        await invalidate();
        showToast({ message: 'Sessão atualizada' });
      } else {
        await sessionsApi.create(payload);
        await invalidate();
        showToast({ message: 'Sessão criada' });
      }
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  async function handleToggleStatus() {
    if (!session) return;
    setError(null);
    setPending(true);
    const wasCompleted = session.status === 'Concluída';
    try {
      if (wasCompleted) {
        await sessionsApi.reopen(session.id);
      } else {
        await sessionsApi.complete(session.id);
      }
      await invalidate();
      showToast({ message: wasCompleted ? 'Sessão reaberta' : 'Sessão concluída' });
      onClose();
    } catch (statusError) {
      setError(errorMessage(statusError));
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!session) return;
    setError(null);
    setPending(true);
    try {
      await sessionsApi.remove(session.id);
      await invalidate();
      showToast({ message: 'Sessão excluída' });
      onClose();
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setPending(false);
    }
  }

  const meetingDayNames = WEEKDAYS_LONG_MON;

  return (
    <>
      <div
        className="drawer-scrim"
        aria-hidden="true"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Editar sessão' : 'Nova sessão'}
      >
        <form onSubmit={handleSubmit} className="flex h-full min-h-0 flex-col" noValidate>
          <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
            <div>
              <h2 className="font-display text-[18px] font-bold text-[var(--text-primary)]">
                {isEditing ? 'Editar sessão' : 'Nova sessão'}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                {isEditing
                  ? 'Ajuste horário, duração, disciplina ou reagende.'
                  : 'Planeje quando e o que você vai estudar.'}
              </p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Fechar painel" onClick={onClose}>
              <X size={18} aria-hidden="true" />
            </Button>
          </header>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {isOverdue ? (
              <div className="callout callout-warn" role="status">
                <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
                <div className="min-w-0 space-y-2">
                  <p className="font-semibold">Esta sessão está atrasada.</p>
                  {freeSlot ? (
                    <p>
                      Próximo horário livre sugerido:{' '}
                      <span className="mono font-semibold">
                        {formatRelativeDateLabel(freeSlot.date, now)} às {freeSlot.time}
                      </span>
                    </p>
                  ) : (
                    <p>Sem horário livre nos próximos 14 dias para esta duração.</p>
                  )}
                  {freeSlot ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setStudyDate(freeSlot.date);
                        setStudyTime(freeSlot.time);
                      }}
                    >
                      <Clock size={14} aria-hidden="true" />
                      Usar sugestão
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {error ? (
              <div className="callout callout-danger" role="alert">
                <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
                <p className="min-w-0 font-medium">{error}</p>
              </div>
            ) : null}

            {subjects.length === 0 ? (
              <div className="callout">
                <p>
                  você ainda não tem disciplinas no período atual.{' '}
                  <Link
                    to="/disciplinas"
                    className="font-semibold underline underline-offset-2"
                    onClick={onClose}
                  >
                    Adicionar disciplina
                  </Link>
                </p>
              </div>
            ) : null}

            <Input
              label="Assunto"
              placeholder="Ex.: Revisar exercícios do capítulo 3"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              required
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Disciplina"
                value={effectiveSubjectId}
                onChange={(event) => {
                  setSubjectId(event.target.value);
                  setTopicId('');
                }}
              >
                {subjects.length === 0 ? <option value="">Nenhuma disciplina</option> : null}
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </Select>

              <Select
                label="Conteúdo (opcional)"
                value={validTopicId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setTopicId(nextId);
                  const selected = topics.find((item) => item.id === nextId);
                  if (selected && !topic.trim()) {
                    setTopic(selected.title);
                  }
                }}
              >
                <option value="">Sem conteúdo vinculado</option>
                {topicsPending ? (
                  <option value={topicId}>
                    {topicsLoading
                      ? 'Conteúdo atual (carregando…)'
                      : topicsQuery.isError
                        ? 'Conteúdo atual (lista indisponível)'
                        : 'Conteúdo atual'}
                  </option>
                ) : null}
                {topics.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.parent_id ? '— ' : ''}
                    {item.title}
                  </option>
                ))}
              </Select>
            </div>

            <Input
              label="Objetivo (opcional)"
              placeholder="Ex.: Terminar 10 questões e resumir dúvidas"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
            />

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Data"
                type="date"
                value={studyDate}
                hint={isEditing ? 'Altere a data para reagendar.' : undefined}
                onChange={(event) => setStudyDate(event.target.value)}
              />
              <Input
                label="Início"
                type="time"
                value={studyTime}
                onChange={(event) => setStudyTime(event.target.value)}
              />
            </div>

            <div>
              <span className="field-label">Duração (min)</span>
              <div className="mb-2 flex flex-wrap gap-2">
                {DURATION_PRESETS.map((presetMinutes) => (
                  <button
                    key={presetMinutes}
                    type="button"
                    className="chip-toggle mono"
                    aria-pressed={Number(duration) === presetMinutes}
                    onClick={() => setDuration(presetMinutes)}
                  >
                    {presetMinutes} min
                  </button>
                ))}
              </div>
              <Input
                aria-label="Duração em minutos"
                type="number"
                min={1}
                step={5}
                value={Number.isFinite(duration) ? duration : ''}
                onChange={(event) => setDuration(event.target.valueAsNumber)}
              />
              {Number.isFinite(duration) && duration > 0 ? (
                <p className="field-hint">{formatDuration(duration)} de estudo</p>
              ) : null}
            </div>

            <div>
              <span className="field-label">Prioridade</span>
              <SegmentedControl
                ariaLabel="Prioridade"
                options={PRIORITY_OPTIONS}
                value={priority}
                onChange={setPriority}
              />
            </div>

            {selectedSubject ? (
              <div
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2"
                style={subjectCssVars(selectedSubject.color, isDark)}
              >
                <span className="subject-swatch" aria-hidden="true" />
                <span className="subject-tag">{selectedSubject.name}</span>
                <span className="ml-auto text-[12px] text-[var(--text-tertiary)]">
                  {formatDuration(Number(duration) || 0)} · {formatMinutes(Number(duration) || 0)}
                </span>
              </div>
            ) : null}

            {isEditing && session ? (
              <p className="text-[12px] text-[var(--text-tertiary)]">
                Horário atual: {meetingDayNames[weekdayIndexMon(parseISODate(session.study_date))]},{' '}
                {session.study_date} às {session.study_time}
              </p>
            ) : null}
          </div>

          <footer className="border-t border-[var(--border-subtle)] px-5 py-4">
            {confirmingDelete ? (
              <div className="callout callout-danger mb-3 items-center justify-between">
                <p className="font-semibold">Excluir esta sessão?</p>
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handleDelete}
                    disabled={pending}
                  >
                    Confirmar exclusão
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmingDelete(false)}
                  >
                    Manter
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? 'Salvando…' : isEditing ? 'Salvar alterações' : 'Criar sessão'}
              </Button>
              {isEditing ? (
                <Button
                  variant="secondary"
                  onClick={handleToggleStatus}
                  disabled={pending}
                >
                  {session?.status === 'Concluída' ? (
                    <>
                      <RotateCcw size={15} aria-hidden="true" />
                      Reabrir
                    </>
                  ) : (
                    <>
                      <Check size={15} aria-hidden="true" />
                      Concluir
                    </>
                  )}
                </Button>
              ) : null}
              {isEditing ? (
                <Button
                  variant="ghost"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={pending || confirmingDelete}
                  aria-label="Excluir sessão"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Excluir
                </Button>
              ) : null}
              <Button variant="ghost" className="ml-auto" onClick={onClose} disabled={pending}>
                Cancelar
              </Button>
            </div>
          </footer>
        </form>
      </aside>
    </>
  );
}
