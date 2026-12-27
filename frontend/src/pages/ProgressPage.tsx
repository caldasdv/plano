import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Plus,
  Target,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import {
  useAdaptivePlan,
  useEvaluationReport,
  useEvaluations,
  useSessions,
  useSubjectReport,
  useSubjects,
  useWeekReport,
} from '../api/queries';
import type { Evaluation, EvaluationSummaryRow, GoalStrategy } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { EvaluationModal } from '../components/EvaluationModal';
import { useShell } from '../components/shellContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Select';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Skeleton } from '../components/ui/Skeleton';
import {
  addDays,
  formatWeekRange,
  pad2,
  startOfWeek,
  toISODate,
  WEEKDAYS_SHORT_MON,
} from '../utils/dates';
import {
  formatDecimal,
  formatMinutes,
  formatPercent,
  formatScore,
  percentOf,
} from '../utils/format';
import { subjectCssVars } from '../utils/subjectColors';

const STRATEGIES: GoalStrategy[] = [
  'Equilibrada',
  'Priorizar notas',
  'Priorizar dificuldade',
  'Priorizar pendências',
];

const STRATEGY_WEIGHTS: Record<GoalStrategy, string> = {
  Equilibrada: '40% notas · 30% dificuldade · 30% pendências',
  'Priorizar notas': '60% notas · 20% dificuldade · 20% pendências',
  'Priorizar dificuldade': '20% notas · 60% dificuldade · 20% pendências',
  'Priorizar pendências': '20% notas · 20% dificuldade · 60% pendências',
};

interface DayChartDatum {
  iso: string;
  label: string;
  planned: number;
  done: number;
  isToday: boolean;
}

function buildDayChartData(weekStart: Date, todayISO: string, sessions: Array<{ study_date: string; duration: number; status: string }>): DayChartDatum[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(weekStart, index);
    const iso = toISODate(day);
    const daySessions = sessions.filter((session) => session.study_date === iso);
    return {
      iso,
      label: `${WEEKDAYS_SHORT_MON[index]} ${pad2(day.getDate())}`,
      planned: daySessions.reduce((total, session) => total + session.duration, 0),
      done: daySessions
        .filter((session) => session.status === 'Concluída')
        .reduce((total, session) => total + session.duration, 0),
      isToday: iso === todayISO,
    };
  });
}

function RhythmChart({ days }: { days: DayChartDatum[] }) {
  const width = 560;
  const height = 248;
  const padding = { top: 18, right: 12, bottom: 42, left: 44 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxRaw = Math.max(60, ...days.flatMap((day) => [day.planned, day.done]));
  const maxValue = Math.ceil(maxRaw / 60) * 60;
  const groupWidth = plotWidth / 7;
  const barWidth = Math.min(16, groupWidth * 0.26);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxValue * ratio));
  const totalPlanned = days.reduce((total, day) => total + day.planned, 0);
  const totalDone = days.reduce((total, day) => total + day.done, 0);
  const summary = `Ritmo da semana: ${days
    .map(
      (day) =>
        `${day.label}, ${formatMinutes(day.planned)} planejadas e ${formatMinutes(day.done)} concluídas`
    )
    .join('; ')}.`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label={summary}
    >
      <title>Ritmo da semana</title>
      {ticks.map((tick) => {
        const y = padding.top + plotHeight - (tick / maxValue) * plotHeight;
        return (
          <g key={tick}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={y}
              y2={y}
              stroke="var(--grid-line)"
              strokeWidth="1"
              opacity="0.55"
            />
            <text
              x={padding.left - 8}
              y={y + 3}
              textAnchor="end"
              fontSize="9.5"
              fill="var(--text-tertiary)"
              className="mono"
            >
              {formatMinutes(tick)}
            </text>
          </g>
        );
      })}

      {days.map((day, index) => {
        const groupX = padding.left + index * groupWidth;
        const centerX = groupX + groupWidth / 2;
        const plannedHeight = (day.planned / maxValue) * plotHeight;
        const doneHeight = (day.done / maxValue) * plotHeight;
        return (
          <g key={day.iso}>
            {day.isToday ? (
              <rect
                x={groupX + 2}
                y={padding.top}
                width={groupWidth - 4}
                height={plotHeight}
                rx="8"
                fill="var(--bg-active)"
                opacity="0.65"
              />
            ) : null}
            <rect
              x={centerX - barWidth - 2}
              y={padding.top + plotHeight - plannedHeight}
              width={barWidth}
              height={plannedHeight}
              rx="3"
              fill="var(--chart-planned)"
            >
              <title>{`${day.label}: ${formatMinutes(day.planned)} planejadas`}</title>
            </rect>
            <rect
              x={centerX + 2}
              y={padding.top + plotHeight - doneHeight}
              width={barWidth}
              height={doneHeight}
              rx="3"
              fill="var(--chart-done)"
            >
              <title>{`${day.label}: ${formatMinutes(day.done)} concluídas`}</title>
            </rect>
            <text
              x={centerX}
              y={height - 16}
              textAnchor="middle"
              fontSize="10"
              fill={day.isToday ? 'var(--text-primary)' : 'var(--text-secondary)'}
              fontWeight={day.isToday ? 700 : 500}
              className="mono"
            >
              {day.label}
            </text>
          </g>
        );
      })}

      {totalPlanned === 0 && totalDone === 0 ? (
        <text
          x={padding.left + plotWidth / 2}
          y={padding.top + plotHeight / 2}
          textAnchor="middle"
          fontSize="12"
          fill="var(--text-tertiary)"
        >
          Sem sessões nesta semana.
        </text>
      ) : null}
    </svg>
  );
}

function EvaluationSparkline({ evaluations, label }: { evaluations: Evaluation[]; label: string }) {
  const points = [...evaluations]
    .filter(
      (evaluation): evaluation is Evaluation & { score: number; max_score: number } =>
        evaluation.score !== null && evaluation.max_score !== null && evaluation.max_score > 0
    )
    .sort((a, b) => a.evaluation_date.localeCompare(b.evaluation_date));
  if (points.length === 0) return null;

  const width = 120;
  const height = 28;
  const coords = points.map((evaluation, index) => {
    const ratio = Math.max(0, Math.min(1, evaluation.score / evaluation.max_score));
    const x = points.length === 1 ? width / 2 : 6 + (index / (points.length - 1)) * (width - 12);
    const y = 23 - ratio * 19;
    return { x, y, ratio };
  });
  const summary = points
    .map(
      (evaluation) =>
        `${evaluation.title}: ${formatDecimal(evaluation.score, 1)}/${formatDecimal(evaluation.max_score, 1)}`
    )
    .join('; ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-full"
      role="img"
      aria-label={`Histórico de notas de ${label}: ${summary}`}
    >
      <line
        x1="2"
        x2={width - 2}
        y1="23"
        y2="23"
        stroke="var(--grid-line)"
        strokeWidth="1"
        opacity="0.6"
      />
      {coords.length > 1 ? (
        <polyline
          fill="none"
          stroke="var(--action-primary)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.map((point) => `${point.x},${point.y}`).join(' ')}
        />
      ) : null}
      {coords.map((point, index) => (
        <circle
          key={index}
          cx={point.x}
          cy={point.y}
          r="2.6"
          fill="var(--action-primary)"
          stroke="var(--bg-surface)"
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}

export function ProgressPage() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { openSessionDrawer } = useShell();
  const navigate = useNavigate();
  const [now] = useState(() => new Date());
  const todayISO = toISODate(now);
  const [weekOffset, setWeekOffset] = useState(0);
  const [strategy, setStrategy] = useState<GoalStrategy>('Equilibrada');
  const [subjectFilterId, setSubjectFilterId] = useState('');
  const [selectedRowName, setSelectedRowName] = useState<string | null>(null);
  const [evaluationModalOpen, setEvaluationModalOpen] = useState(false);

  const weekStart = addDays(startOfWeek(now), weekOffset * 7);
  const startISO = toISODate(weekStart);
  const endISO = toISODate(addDays(weekStart, 6));
  const totalMinutes = user?.weekly_goal_minutes ?? 300;

  const subjectsQuery = useSubjects('current');
  const sessionsQuery = useSessions(startISO, endISO);
  const weekReportQuery = useWeekReport(startISO);
  const subjectReportQuery = useSubjectReport(startISO, endISO);
  const evaluationReportQuery = useEvaluationReport();
  const evaluationsQuery = useEvaluations();
  const adaptiveQuery = useAdaptivePlan(strategy, totalMinutes);

  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const filterSubject = subjects.find((subject) => subject.id === subjectFilterId) ?? null;
  const filterName = filterSubject?.name ?? null;

  const filteredSessions = useMemo(
    () => sessions.filter((session) => !filterName || session.subject_name === filterName),
    [sessions, filterName]
  );

  const goalMinutes = weekReportQuery.data?.goal_minutes ?? totalMinutes;
  const plannedMinutes = filteredSessions.reduce((total, session) => total + session.duration, 0);
  const doneMinutes = filteredSessions
    .filter((session) => session.status === 'Concluída')
    .reduce((total, session) => total + session.duration, 0);
  const completedCount = filteredSessions.filter((session) => session.status === 'Concluída').length;
  const overdueCount = filteredSessions.filter(
    (session) => session.effective_status === 'Atrasada'
  ).length;
  const doneRatio = percentOf(doneMinutes, goalMinutes);

  const dayChartData = useMemo(
    () => buildDayChartData(weekStart, todayISO, filteredSessions),
    [weekStart, todayISO, filteredSessions]
  );

  const plan = adaptiveQuery.data ?? [];
  const selectedRow = plan.find((row) => row.disciplina === selectedRowName) ?? plan[0] ?? null;
  const totalPlanMinutes = plan.reduce((total, row) => total + row.minutos, 0);
  const maxPlanMinutes = Math.max(1, ...plan.map((row) => row.minutos));
  const planSubject = selectedRow
    ? subjects.find((subject) => subject.name === selectedRow.disciplina) ?? null
    : null;

  const subjectLoadRows = (subjectReportQuery.data?.subjects ?? []).filter(
    (row) => !filterName || row.disciplina === filterName
  );
  const maxLoadPlanned = Math.max(1, ...subjectLoadRows.map((row) => row.planejados));

  const evaluationRows = evaluationReportQuery.data ?? [];
  const totalEvaluations = evaluationRows.reduce((total, row) => total + row.avaliacoes, 0);
  const weightedAverage =
    totalEvaluations > 0
      ? evaluationRows.reduce((total, row) => total + row.media * row.avaliacoes, 0) /
        totalEvaluations
      : 0;
  const weightedAproveitamento =
    totalEvaluations > 0
      ? evaluationRows.reduce((total, row) => total + row.aproveitamento * row.avaliacoes, 0) /
        totalEvaluations
      : 0;

  const evaluations = evaluationsQuery.data ?? [];
  const evaluationsBySubject = (discipline: string) =>
    evaluations.filter((evaluation) => evaluation.subject_name === discipline);

  function colorForDiscipline(name: string): string {
    return subjects.find((subject) => subject.name === name)?.color ?? '#0474C4';
  }

  function renderStrategyPlan() {
    if (adaptiveQuery.isLoading) {
      return (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
          <Skeleton className="h-52 w-full" />
        </div>
      );
    }
    if (adaptiveQuery.isError) {
      return (
        <div className="callout callout-danger mt-5" role="alert">
          <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <p className="font-medium">{errorMessage(adaptiveQuery.error)}</p>
            <Button variant="secondary" size="sm" onClick={() => void adaptiveQuery.refetch()}>
              Tentar novamente
            </Button>
          </div>
        </div>
      );
    }
    if (plan.length === 0) {
      return (
        <EmptyState
          className="mt-5"
          icon={<Target size={19} />}
          title="Sem disciplinas para distribuir a meta."
          description="Adicione disciplinas ao período atual para ver como a sua meta semanal seria distribuída entre elas."
          action={
            <Button variant="primary" onClick={() => navigate('/disciplinas')}>
              Ir para Disciplinas
            </Button>
          }
        />
      );
    }

    return (
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div>
          <ul className="space-y-2.5">
            {plan.map((row) => {
              const selected = selectedRow?.disciplina === row.disciplina;
              const color = colorForDiscipline(row.disciplina);
              const widthPercent = Math.max(4, (row.minutos / maxPlanMinutes) * 100);
              return (
                <li key={row.disciplina}>
                  <button
                    type="button"
                    className="w-full rounded-xl border px-3.5 py-3 text-left transition-colors"
                    style={{
                      ...subjectCssVars(color, isDark),
                      borderColor: selected ? 'var(--action-primary)' : 'var(--border-subtle)',
                      background: selected ? 'var(--bg-active)' : 'var(--bg-surface)',
                    }}
                    aria-pressed={selected}
                    onClick={() => setSelectedRowName(row.disciplina)}
                  >
                    <span className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="subject-swatch" aria-hidden="true" />
                        <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {row.disciplina}
                        </span>
                      </span>
                      <span className="mono flex-none text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {row.minutos} min
                      </span>
                    </span>
                    <span className="mt-2.5 block">
                      <span className="track block">
                        <span
                          className="track-fill block"
                          style={{ width: `${widthPercent}%` }}
                        />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {selectedRow ? (
          <div className="flex h-full flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-field)] p-5">
            <p className="eyebrow">Explicação do plano</p>
            <h3 className="mt-1.5 font-display text-[19px] leading-snug font-bold text-[var(--text-primary)]">
              Por que {selectedRow.minutos} min em {selectedRow.disciplina}?
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              A meta de {formatMinutes(goalMinutes)} foi dividida entre as disciplinas do período
              atual. Os sinais abaixo explicam a fatia sugerida para esta disciplina.
            </p>

            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
                <dt className="text-[11px] font-semibold tracking-[0.04em] text-[var(--text-tertiary)] uppercase">
                  Score
                </dt>
                <dd className="mono mt-0.5 text-[17px] font-bold text-[var(--text-primary)]">
                  {formatScore(selectedRow.score)}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
                <dt className="text-[11px] font-semibold tracking-[0.04em] text-[var(--text-tertiary)] uppercase">
                  Participação
                </dt>
                <dd className="mono mt-0.5 text-[17px] font-bold text-[var(--text-primary)]">
                  {formatPercent(percentOf(selectedRow.minutos, totalPlanMinutes))}
                </dd>
              </div>
              <div className="col-span-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
                <dt className="text-[11px] font-semibold tracking-[0.04em] text-[var(--text-tertiary)] uppercase">
                  Motivo principal
                </dt>
                <dd className="mt-1 text-[13px] font-medium text-[var(--text-primary)]">
                  {selectedRow.motivo}
                </dd>
              </div>
            </dl>

            <div className="mt-auto pt-5">
              <Button
                variant="primary"
                className="w-full"
                disabled={!planSubject}
                onClick={() =>
                  openSessionDrawer({
                    subjectId: planSubject?.id,
                    duration: selectedRow.minutos,
                    study_date: todayISO,
                    topic: '',
                    goal: '',
                  })
                }
              >
                <CalendarDays size={16} aria-hidden="true" />
                Planejar sessão de {selectedRow.minutos} min
              </Button>
              {!planSubject ? (
                <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
                  Esta disciplina não está mais no período atual.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Análise</p>
          <h1 className="mt-1 font-display text-[26px] leading-tight font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-[30px]">
            Progresso
          </h1>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span className="field-label mb-0">Semana</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Navegação de semana">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Semana anterior"
                onClick={() => setWeekOffset((offset) => offset - 1)}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setWeekOffset(0)}>
                Semana atual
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

          <div className="w-[220px] max-w-full">
            <Select
              label="Disciplina"
              value={subjectFilterId}
              onChange={(event) => setSubjectFilterId(event.target.value)}
            >
              <option value="">Todas as disciplinas</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </div>

          <p className="mono w-full text-right text-[12px] text-[var(--text-tertiary)] sm:w-auto sm:pb-2.5">
            {formatWeekRange(weekStart)}
          </p>
        </div>
      </div>

      {sessionsQuery.isError ? (
        <div className="callout callout-danger mt-4" role="alert">
          <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <p className="font-medium">{errorMessage(sessionsQuery.error)}</p>
            <Button variant="secondary" size="sm" onClick={() => void sessionsQuery.refetch()}>
              Tentar novamente
            </Button>
          </div>
        </div>
      ) : null}

      <section
        className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
        aria-label="Indicadores da semana"
      >
        <div className="surface-card p-4">
          <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Meta da semana</p>
          <p className="mono mt-1.5 font-display text-[25px] leading-none font-bold text-[var(--text-primary)]">
            {formatMinutes(goalMinutes)}
          </p>
          <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
            {sessionsQuery.isLoading ? 'Carregando…' : `${formatMinutes(doneMinutes)} concluídas`}
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Concluído</p>
          <p className="mono mt-1.5 font-display text-[25px] leading-none font-bold text-[var(--text-primary)]">
            {sessionsQuery.isLoading ? '—' : formatMinutes(doneMinutes)}
          </p>
          <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
            {formatPercent(doneRatio)} da meta · {formatMinutes(plannedMinutes)} planejadas
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Sessões</p>
          <p className="mono mt-1.5 font-display text-[25px] leading-none font-bold text-[var(--text-primary)]">
            {sessionsQuery.isLoading ? '—' : filteredSessions.length}
          </p>
          <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
            {sessionsQuery.isLoading
              ? 'Carregando…'
              : `${completedCount} ${completedCount === 1 ? 'concluída' : 'concluídas'}`}
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Atrasadas</p>
          <p
            className="mono mt-1.5 font-display text-[25px] leading-none font-bold"
            style={{ color: overdueCount > 0 ? 'var(--overdue-fg)' : 'var(--text-primary)' }}
          >
            {sessionsQuery.isLoading ? '—' : overdueCount}
          </p>
          <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
            {overdueCount === 0 ? 'Nenhuma em atraso' : 'Sessões em aberto'}
          </p>
        </div>
      </section>

      <section className="surface-card mt-6 p-5 sm:p-6" aria-labelledby="plano-foco-titulo">
        <div>
          <h2
            id="plano-foco-titulo"
            className="font-display text-[20px] font-bold text-[var(--text-primary)]"
          >
            Plano de foco
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Como distribuir a sua meta semanal entre as disciplinas, com regras explicáveis.
          </p>
        </div>

        <div className="mt-4">
          <SegmentedControl
            ariaLabel="Estratégia do plano de foco"
            options={STRATEGIES.map((item) => ({ value: item, label: item }))}
            value={strategy}
            onChange={setStrategy}
          />
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {STRATEGY_WEIGHTS[strategy]}
          </p>
        </div>

        {renderStrategyPlan()}
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-card p-5 lg:col-span-7" aria-labelledby="ritmo-titulo">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2
                id="ritmo-titulo"
                className="font-display text-[18px] font-bold text-[var(--text-primary)]"
              >
                Ritmo da semana
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                Minutos planejados e concluídos em cada dia
              </p>
            </div>
            <div className="flex items-center gap-3 text-[12px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ background: 'var(--chart-planned)' }}
                  aria-hidden="true"
                />
                Planejado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ background: 'var(--chart-done)' }}
                  aria-hidden="true"
                />
                Concluído
              </span>
            </div>
          </div>

          <div className="mt-3">
            {sessionsQuery.isLoading ? (
              <Skeleton className="h-[248px] w-full" />
            ) : (
              <RhythmChart days={dayChartData} />
            )}
          </div>
        </section>

        <section className="surface-card p-5 lg:col-span-5" aria-labelledby="carga-titulo">
          <div>
            <h2
              id="carga-titulo"
              className="font-display text-[18px] font-bold text-[var(--text-primary)]"
            >
              Carga por disciplina
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
              Concluído comparado ao planejado na semana
            </p>
          </div>

          {subjectReportQuery.isLoading ? (
            <div className="mt-4 space-y-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : subjectReportQuery.isError ? (
            <div className="callout callout-danger mt-4" role="alert">
              <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
              <div className="min-w-0 space-y-2">
                <p className="font-medium">{errorMessage(subjectReportQuery.error)}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void subjectReportQuery.refetch()}
                >
                  Tentar novamente
                </Button>
              </div>
            </div>
          ) : subjectLoadRows.length === 0 ? (
            <EmptyState
              className="mt-4"
              compact
              title="Sem carga registrada nesta semana."
              description="As sessões planejadas e concluídas aparecem aqui por disciplina."
            />
          ) : (
            <ul className="mt-4 space-y-4">
              {subjectLoadRows.map((row) => {
                const color = colorForDiscipline(row.disciplina);
                const plannedWidth = Math.max(
                  row.planejados > 0 ? 4 : 0,
                  (row.planejados / maxLoadPlanned) * 100
                );
                const doneWidth = Math.max(
                  row.concluídos > 0 ? 4 : 0,
                  (row.concluídos / maxLoadPlanned) * 100
                );
                return (
                  <li
                    key={row.disciplina}
                    role="img"
                    aria-label={`${row.disciplina}: ${formatMinutes(row.concluídos)} concluídos de ${formatMinutes(row.planejados)} planejados`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]"
                        style={subjectCssVars(color, isDark)}
                      >
                        <span className="subject-swatch" aria-hidden="true" />
                        <span className="truncate">{row.disciplina}</span>
                      </span>
                      <span className="mono flex-none text-[11.5px] text-[var(--text-secondary)]">
                        {formatMinutes(row.concluídos)} / {formatMinutes(row.planejados)}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1">
                      <div className="track track-sm">
                        <div
                          className="track-fill"
                          style={{ width: `${plannedWidth}%`, background: 'var(--chart-planned)' }}
                        />
                      </div>
                      <div className="track track-sm">
                        <div
                          className="track-fill"
                          style={{ width: `${doneWidth}%`, background: 'var(--chart-done)' }}
                        />
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-[var(--text-tertiary)]">
                      {row.pendentes} {row.pendentes === 1 ? 'pendente' : 'pendentes'} ·{' '}
                      {row.atrasadas} {row.atrasadas === 1 ? 'atrasada' : 'atrasadas'}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="surface-card mt-6 p-5 sm:p-6" aria-labelledby="notas-titulo">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id="notas-titulo"
              className="font-display text-[20px] font-bold text-[var(--text-primary)]"
            >
              Notas
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Média proporcional por disciplina e aproveitamento nas avaliações registradas.
            </p>
          </div>
          <Button variant="secondary" onClick={() => setEvaluationModalOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            Adicionar avaliação
          </Button>
        </div>

        {evaluationReportQuery.isLoading ? (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : evaluationReportQuery.isError ? (
          <div className="callout callout-danger mt-5" role="alert">
            <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
            <div className="min-w-0 space-y-2">
              <p className="font-medium">{errorMessage(evaluationReportQuery.error)}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void evaluationReportQuery.refetch()}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        ) : evaluationRows.length === 0 ? (
          <EmptyState
            className="mt-5"
            icon={<GraduationCap size={19} />}
            title="Nenhuma avaliação registrada ainda."
            description="Adicione sua primeira nota para acompanhar o aproveitamento e orientar o plano de foco."
            action={
              <Button variant="primary" onClick={() => setEvaluationModalOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                Adicionar primeira avaliação
              </Button>
            }
          />
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-field)] px-4 py-4">
              <div>
                <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  Média geral proporcional
                </p>
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className="mono font-display text-[30px] leading-none font-bold text-[var(--text-primary)]">
                    {formatDecimal(weightedAverage, 1)}
                  </span>
                  <span className="text-[13px] text-[var(--text-secondary)]">/ 10</span>
                </p>
              </div>
              <div className="min-w-[180px] flex-1">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                  <span>
                    <span className="mono">{totalEvaluations}</span>{' '}
                    {totalEvaluations === 1 ? 'avaliação' : 'avaliações'} em{' '}
                    {evaluationRows.length}{' '}
                    {evaluationRows.length === 1 ? 'disciplina' : 'disciplinas'}
                  </span>
                  <span className="mono font-semibold text-[var(--text-primary)]">
                    {formatPercent(weightedAproveitamento)}
                  </span>
                </div>
                <div
                  className="track mt-2"
                  role="progressbar"
                  aria-label="Aproveitamento geral"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(weightedAproveitamento * 100)}
                >
                  <div
                    className="track-fill"
                    style={{
                      width: `${Math.min(100, weightedAproveitamento * 100)}%`,
                      background: 'var(--chart-done)',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {evaluationRows.map((row: EvaluationSummaryRow) => {
                const color = colorForDiscipline(row.disciplina);
                const subjectEvaluations = evaluationsBySubject(row.disciplina);
                return (
                  <article
                    key={row.disciplina}
                    className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
                    style={subjectCssVars(color, isDark)}
                    aria-label={`Notas de ${row.disciplina}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="subject-swatch" aria-hidden="true" />
                        <h3 className="truncate font-display text-[15px] font-bold text-[var(--text-primary)]">
                          {row.disciplina}
                        </h3>
                      </div>
                      <Badge>
                        {row.avaliacoes} {row.avaliacoes === 1 ? 'avaliação' : 'avaliações'}
                      </Badge>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-3">
                      <p>
                        <span className="text-[11.5px] text-[var(--text-tertiary)]">Média </span>
                        <span className="mono font-display text-[22px] leading-none font-bold text-[var(--text-primary)]">
                          {formatDecimal(row.media, 1)}
                        </span>
                        <span className="text-[12px] text-[var(--text-secondary)]"> / 10</span>
                      </p>
                      <p className="mono text-[12.5px] font-semibold text-[var(--text-secondary)]">
                        {formatPercent(row.aproveitamento)}
                      </p>
                    </div>

                    <div
                      className="track mt-2.5"
                      role="progressbar"
                      aria-label={`Aproveitamento em ${row.disciplina}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(row.aproveitamento * 100)}
                    >
                      <div
                        className="track-fill"
                        style={{
                          width: `${Math.min(100, row.aproveitamento * 100)}%`,
                          background: 'var(--chart-done)',
                        }}
                      />
                    </div>

                    <div className="mt-3">
                      {evaluationsQuery.isLoading ? (
                        <Skeleton className="h-7 w-full" />
                      ) : subjectEvaluations.length > 0 ? (
                        <EvaluationSparkline
                          evaluations={subjectEvaluations}
                          label={row.disciplina}
                        />
                      ) : (
                        <p className="text-[11.5px] text-[var(--text-tertiary)]">
                          Sem histórico para exibir.
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {evaluationModalOpen ? (
        <EvaluationModal
          subjects={subjects}
          presetSubjectId={subjectFilterId || undefined}
          onClose={() => setEvaluationModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
