import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  Compass,
  GraduationCap,
  Layers,
  Plus,
  Search,
  TrendingUp,
  CalendarPlus,
} from 'lucide-react';
import { ApiError, errorMessage } from '../api/client';
import { sessionsApi } from '../api/endpoints';
import { useInvalidatePlanner, useSessions, useSubjects } from '../api/queries';
import type { StudySession, Subject } from '../api/types';
import type { SessionPreset } from './shellContext';
import {
  formatDayMonth,
  formatRelativeDateLabel,
  toISODate,
} from '../utils/dates';
import { formatDuration } from '../utils/format';
import { normalizeSearchText, parseQuickSession } from '../utils/quickSessionParser';
import { subjectCssVars } from '../utils/subjectColors';
import { useTheme } from '../theme/ThemeContext';
import { useToast } from './Toast';
import { Kbd } from './ui/Kbd';
import { cx } from '../utils/cx';

export interface CommandPaletteProps {
  onClose: () => void;
  onOpenSessionDrawer: (preset?: SessionPreset, session?: StudySession | null) => void;
  onOpenPeriodModal: () => void;
}

interface ActionEntry {
  key: string;
  label: string;
  hint: string;
  icon: typeof Plus;
  run: () => void;
}

const NAV_ACTIONS: Array<{ to: string; label: string; icon: typeof Plus }> = [
  { to: '/hoje', label: 'Ir para Hoje', icon: Compass },
  { to: '/semana', label: 'Ir para Semana', icon: CalendarDays },
  { to: '/progresso', label: 'Ir para Progresso', icon: TrendingUp },
  { to: '/disciplinas', label: 'Ir para Disciplinas', icon: BookOpen },
];

const STATUS_DOT: Record<string, string> = {
  Concluída: 'var(--done-border)',
  Atrasada: 'var(--overdue-border)',
  Pendente: 'var(--pending-border)',
};

export function CommandPalette({
  onClose,
  onOpenSessionDrawer,
  onOpenPeriodModal,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const invalidate = useInvalidatePlanner();
  const { showToast } = useToast();
  const { isDark } = useTheme();
  const { data: subjects = [] } = useSubjects('current');
  const { data: sessions = [] } = useSessions();

  const [now] = useState(() => new Date());
  const todayISO = useMemo(() => toISODate(now), [now]);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const normalizedQuery = normalizeSearchText(query.trim());
  const parsed = useMemo(
    () => parseQuickSession(query, subjects, now),
    [query, subjects, now]
  );

  const resolved = {
    subjectId: parsed.subjectId,
    subjectName: parsed.subjectName,
    duration: parsed.durationMinutes ?? 60,
    date: parsed.date ?? todayISO,
    time: parsed.time ?? '19:00',
    goal: parsed.goal,
  };
  const canCreateDirect = Boolean(parsed.subjectId && parsed.durationMinutes !== null);
  const canOpenEditor = Boolean(parsed.subjectId);

  const previewPreset: SessionPreset = {
    subjectId: parsed.subjectId ?? undefined,
    topic: parsed.goal || parsed.subjectName || '',
    goal: parsed.goal,
    study_date: resolved.date,
    study_time: resolved.time,
    duration: resolved.duration,
  };

  async function handleCreateDirect() {
    if (!canCreateDirect || !parsed.subjectId || !parsed.subjectName) return;
    setError(null);
    setCreating(true);
    try {
      await sessionsApi.create({
        subject_id: parsed.subjectId,
        topic_id: null,
        topic: parsed.goal || parsed.subjectName,
        goal: parsed.goal,
        study_date: resolved.date,
        study_time: resolved.time,
        duration: resolved.duration,
        priority: 'Média',
      });
      await invalidate();
      showToast({ message: 'Sessão criada' });
      onClose();
    } catch (createError) {
      if (createError instanceof ApiError) {
        setError(createError.message);
      } else {
        setError(errorMessage(createError));
      }
    } finally {
      setCreating(false);
    }
  }

  const actionEntries: ActionEntry[] = useMemo(() => {
    const actions: ActionEntry[] = [
      {
        key: 'new-session',
        label: 'Nova sessão',
        hint: 'Abrir formulário completo',
        icon: CalendarPlus,
        run: () => onOpenSessionDrawer(undefined, null),
      },
      {
        key: 'new-period',
        label: 'Novo período acadêmico',
        hint: 'Criar período',
        icon: CalendarDays,
        run: () => onOpenPeriodModal(),
      },
      ...NAV_ACTIONS.map((item) => ({
        key: `nav-${item.to}`,
        label: item.label,
        hint: 'Navegar',
        icon: item.icon,
        run: () => {
          onClose();
          navigate(item.to);
        },
      })),
    ];
    if (!normalizedQuery) return actions;
    return actions.filter((action) =>
      normalizeSearchText(action.label).includes(normalizedQuery)
    );
  }, [normalizedQuery, navigate, onClose, onOpenPeriodModal, onOpenSessionDrawer]);

  const subjectResults = useMemo(() => {
    if (!normalizedQuery) return subjects;
    return subjects.filter((subject) =>
      normalizeSearchText(subject.name).includes(normalizedQuery)
    );
  }, [normalizedQuery, subjects]);

  const sessionResults = useMemo(() => {
    const matches = sessions.filter((session) => {
      if (!normalizedQuery) return true;
      return (
        normalizeSearchText(session.topic).includes(normalizedQuery) ||
        normalizeSearchText(session.subject_name ?? '').includes(normalizedQuery)
      );
    });
    return [...matches]
      .sort((a, b) =>
        `${b.study_date}T${b.study_time}`.localeCompare(`${a.study_date}T${a.study_time}`)
      )
      .slice(0, 6);
  }, [normalizedQuery, sessions]);

  const handlers: Array<() => void | Promise<void>> = [];
  const previewCreateIndex = canCreateDirect
    ? handlers.push(() => handleCreateDirect()) - 1
    : -1;
  const previewEditIndex = canOpenEditor
    ? handlers.push(() => onOpenSessionDrawer(previewPreset, null)) - 1
    : -1;

  const actionEntriesWithIndex = actionEntries.map((action) => ({
    ...action,
    index: handlers.push(action.run) - 1,
  }));

  const subjectEntriesWithIndex = subjectResults.map((subject) => ({
    subject,
    index:
      handlers.push(() =>
        onOpenSessionDrawer(
          {
            subjectId: subject.id,
            topic: parsed.goal || subject.name,
            goal: parsed.goal,
            study_date: resolved.date,
            study_time: resolved.time,
            duration: resolved.duration,
          },
          null
        )
      ) - 1,
  }));

  const sessionEntriesWithIndex = sessionResults.map((session) => ({
    session,
    index: handlers.push(() => onOpenSessionDrawer(undefined, session)) - 1,
  }));

  const totalSelectable = handlers.length;
  const safeIndex = totalSelectable > 0 ? Math.min(activeIndex, totalSelectable - 1) : 0;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (totalSelectable > 0) setActiveIndex((safeIndex + 1) % totalSelectable);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (totalSelectable > 0) setActiveIndex((safeIndex - 1 + totalSelectable) % totalSelectable);
      return;
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      if (creating || totalSelectable === 0) return;
      const action = handlers[safeIndex];
      if (action) void action();
    }
  }

  function openSubjectDrawer(subject: Subject) {
    onOpenSessionDrawer(
      {
        subjectId: subject.id,
        topic: parsed.goal || subject.name,
        goal: parsed.goal,
        study_date: resolved.date,
        study_time: resolved.time,
        duration: resolved.duration,
      },
      null
    );
  }

  const hasResults =
    actionEntriesWithIndex.length > 0 ||
    subjectEntriesWithIndex.length > 0 ||
    sessionEntriesWithIndex.length > 0;

  return (
    <div
      className="modal-scrim items-start pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel flex max-h-[min(640px,80vh)] flex-col overflow-hidden"
        style={{ maxWidth: '600px' }}
        role="dialog"
        aria-modal="true"
        aria-label="Busca global"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search size={18} className="flex-none text-[var(--text-tertiary)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]"
            placeholder="Buscar ou adicionar… ex.: Banco de Dados 45 min amanhã 18h"
            aria-label="Buscar ou adicionar"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setError(null);
            }}
            autoComplete="off"
            spellCheck={false}
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          {parsed.hasAnyField ? (
            <section className="mb-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-field)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="eyebrow">Prévia da sessão</p>
                <span className="text-[11.5px] text-[var(--text-tertiary)]">
                  ajuste pelo editor se precisar
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-label="Prévia interpretada">
                <span className="soft-pill">
                  <span className="text-[var(--text-tertiary)]">Disciplina</span>
                  <strong className="font-semibold">
                    {parsed.subjectName ?? 'não identificada'}
                  </strong>
                </span>
                <span className="soft-pill">
                  <span className="text-[var(--text-tertiary)]">Data</span>
                  <strong className="mono font-semibold">
                    {formatRelativeDateLabel(resolved.date, now)} · {formatDayMonth(resolved.date)}
                  </strong>
                </span>
                <span className="soft-pill">
                  <span className="text-[var(--text-tertiary)]">Horário</span>
                  <strong className="mono font-semibold">{resolved.time}</strong>
                </span>
                <span className="soft-pill">
                  <span className="text-[var(--text-tertiary)]">Duração</span>
                  <strong className="mono font-semibold">{resolved.duration} min</strong>
                </span>
              </div>

              {error ? (
                <div className="callout callout-danger mt-3" role="alert">
                  <p className="min-w-0 font-medium">{error}</p>
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={cx('btn btn-primary btn-sm')}
                  style={
                    safeIndex === previewCreateIndex && previewCreateIndex >= 0
                      ? { outline: '2px solid var(--kbd-selected-border)', outlineOffset: 2 }
                      : undefined
                  }
                  disabled={!canCreateDirect || creating}
                  onMouseEnter={() => {
                    if (previewCreateIndex >= 0) setActiveIndex(previewCreateIndex);
                  }}
                  onClick={() => void handleCreateDirect()}
                >
                  <Plus size={14} aria-hidden="true" />
                  {creating ? 'Criando…' : 'Criar sessão'}
                </button>
                <button
                  type="button"
                  className={cx('btn btn-secondary btn-sm')}
                  style={
                    safeIndex === previewEditIndex && previewEditIndex >= 0
                      ? { outline: '2px solid var(--kbd-selected-border)', outlineOffset: 2 }
                      : undefined
                  }
                  disabled={!canOpenEditor}
                  onMouseEnter={() => {
                    if (previewEditIndex >= 0) setActiveIndex(previewEditIndex);
                  }}
                  onClick={() => onOpenSessionDrawer(previewPreset, null)}
                >
                  Abrir no editor
                </button>
                {!canOpenEditor ? (
                  <span className="text-[12px] text-[var(--text-tertiary)]">
                    Inclua o nome de uma disciplina para continuar.
                  </span>
                ) : !canCreateDirect ? (
                  <span className="text-[12px] text-[var(--text-tertiary)]">
                    Informe a duração (ex.: 45 min) para criar direto.
                  </span>
                ) : null}
              </div>
            </section>
          ) : null}

          {actionEntriesWithIndex.length > 0 ? (
            <section className="mb-3" aria-label="Ações">
              <p className="eyebrow px-2 pb-1">Ações</p>
              <div className="space-y-0.5">
                {actionEntriesWithIndex.map((entry) => {
                  const Icon = entry.icon;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className="cmd-item"
                      data-active={safeIndex === entry.index}
                      onMouseEnter={() => setActiveIndex(entry.index)}
                      onClick={() => entry.run()}
                    >
                      <Icon
                        size={16}
                        className="flex-none text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium">{entry.label}</span>
                      <span className="hidden text-[12px] text-[var(--text-tertiary)] sm:inline">
                        {entry.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {subjectEntriesWithIndex.length > 0 ? (
            <section className="mb-3" aria-label="Disciplinas">
              <p className="eyebrow px-2 pb-1">Disciplinas</p>
              <div className="space-y-0.5">
                {subjectEntriesWithIndex.map(({ subject, index }) => (
                  <button
                    key={subject.id}
                    type="button"
                    className="cmd-item"
                    data-active={safeIndex === index}
                    style={subjectCssVars(subject.color, isDark)}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => openSubjectDrawer(subject)}
                  >
                    <span className="subject-swatch" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">{subject.name}</span>
                    <span className="hidden items-center gap-1 text-[12px] text-[var(--text-tertiary)] sm:inline-flex">
                      <GraduationCap size={13} aria-hidden="true" />
                      Abrir nova sessão
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {sessionEntriesWithIndex.length > 0 ? (
            <section className="mb-1" aria-label="Sessões">
              <p className="eyebrow px-2 pb-1">Sessões</p>
              <div className="space-y-0.5">
                {sessionEntriesWithIndex.map(({ session, index }) => (
                  <button
                    key={session.id}
                    type="button"
                    className="cmd-item"
                    data-active={safeIndex === index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => onOpenSessionDrawer(undefined, session)}
                  >
                    <span
                      className="flex h-6 w-6 flex-none items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)]"
                      aria-hidden="true"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          background:
                            STATUS_DOT[session.effective_status] ?? 'var(--pending-border)',
                        }}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{session.topic}</span>
                      <span className="block truncate text-[12px] text-[var(--text-tertiary)]">
                        {session.subject_name ?? 'Sem disciplina'} · {formatDayMonth(session.study_date)}{' '}
                        <span className="mono">{session.study_time}</span> ·{' '}
                        {formatDuration(session.duration)}
                      </span>
                    </span>
                    <Layers size={14} className="hidden text-[var(--text-tertiary)] sm:block" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {!hasResults && !parsed.hasAnyField ? (
            <div className="px-3 py-8 text-center">
              <p className="font-display text-[14px] font-semibold text-[var(--text-primary)]">
                Nenhum resultado para “{query.trim()}”.
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                Tente o nome de uma disciplina, da sessão, ou escreva um atalho como “Cálculo 45 min
                amanhã 18h”.
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[11.5px] text-[var(--text-tertiary)]">
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            navegar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            executar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            fechar
          </span>
          <span className="ml-auto hidden sm:inline">
            {subjects.length === 0
              ? 'Cadastre uma disciplina para planejar sessões.'
              : `${subjects.length} disciplina${subjects.length === 1 ? '' : 's'} no período atual`}
          </span>
        </div>
      </div>
    </div>
  );
}
