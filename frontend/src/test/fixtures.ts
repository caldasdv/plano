import type {
  AcademicPeriod,
  ClassMeeting,
  Evaluation,
  EvaluationSummaryRow,
  HealthResponse,
  OnboardingResponse,
  StudySession,
  Subject,
  Topic,
  UserResponse,
  WeekReport,
} from '../api/types';
import { addDays, pad2, startOfWeek, toISODate, weekdayIndexMon } from '../utils/dates';

export function makeUser(overrides: Partial<UserResponse> = {}): UserResponse {
  return {
    id: 'u1',
    name: 'Estudante Teste',
    email: 'estudante@exemplo.test',
    identity: { provider: 'google', subject: 'sub-1' },
    weekly_goal_minutes: 300,
    current_academic_period_id: 'p1',
    dark_mode: false,
    onboarding_completed_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

export const HEALTH_GOOGLE: HealthResponse = {
  status: 'ok',
  local_mode: false,
  local_auth: false,
};

export const HEALTH_LOCAL_AUTH: HealthResponse = {
  status: 'ok',
  local_mode: false,
  local_auth: true,
};

export const PERIODS: AcademicPeriod[] = [
  {
    id: 'p1',
    name: '2026.2',
    start_date: '2026-08-01',
    end_date: '2026-12-20',
    status: 'ACTIVE',
  },
  {
    id: 'p0',
    name: '2026.1',
    start_date: '2026-02-01',
    end_date: '2026-06-30',
    status: 'ARCHIVED',
  },
];

export const SUBJECTS: Subject[] = [
  { id: 's1', name: 'Banco de Dados', color: '#0474C4', academic_period_id: 'p1' },
  { id: 's2', name: 'Cálculo I', color: '#2B7A4B', academic_period_id: 'p1' },
];

export const LEGACY_SUBJECTS: Subject[] = [
  { id: 's9', name: 'Física Antiga', color: '#94600C', academic_period_id: null },
];

export const MEETINGS: ClassMeeting[] = [
  {
    id: 'm1',
    academic_period_id: 'p1',
    subject_id: 's1',
    weekday: 0,
    start_time: '19:00',
    end_time: '20:40',
    location: 'Sala 204',
    subject_name: 'Banco de Dados',
    subject_color: '#0474C4',
  },
];

export const TOPICS: Topic[] = [
  {
    id: 't1',
    academic_period_id: 'p1',
    subject_id: 's1',
    parent_id: null,
    title: 'Fundamentos',
    status: 'IN_PROGRESS',
    difficulty: 'MEDIUM',
    planned_minutes: 120,
    completed_minutes: 60,
    session_count: 2,
    progress: 0.5,
  },
  {
    id: 't2',
    academic_period_id: 'p1',
    subject_id: 's1',
    parent_id: 't1',
    title: 'Modelagem',
    status: 'MASTERED',
    difficulty: 'HIGH',
    planned_minutes: 60,
    completed_minutes: 60,
    session_count: 1,
    progress: 1,
  },
];

export const EVALUATIONS: Evaluation[] = [
  {
    id: 'e1',
    academic_period_id: 'p1',
    subject_id: 's1',
    title: 'Prova 1',
    type: 'Prova',
    evaluation_date: '2026-10-10',
    score: 8,
    max_score: 10,
    subject_name: 'Banco de Dados',
  },
  {
    id: 'e2',
    academic_period_id: 'p1',
    subject_id: 's1',
    title: 'Trabalho 1',
    type: 'Trabalho',
    evaluation_date: '2026-11-10',
    score: 6,
    max_score: 10,
    subject_name: 'Banco de Dados',
  },
  {
    id: 'e3',
    academic_period_id: 'p1',
    subject_id: 's2',
    title: 'Prova 1',
    type: 'Prova',
    evaluation_date: '2026-10-20',
    score: 7,
    max_score: 10,
    subject_name: 'Cálculo I',
  },
];

export const EVALUATION_REPORT: EvaluationSummaryRow[] = [
  { disciplina: 'Banco de Dados', avaliacoes: 2, media: 7, aproveitamento: 0.7 },
  { disciplina: 'Cálculo I', avaliacoes: 1, media: 7, aproveitamento: 0.7 },
];

export const ONBOARDING_DONE: OnboardingResponse = {
  completed: true,
  steps: [],
  next_step: null,
  completed_count: 6,
  total_count: 6,
};

export function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  const today = toISODate(new Date());
  return {
    id: 'sess-1',
    academic_period_id: 'p1',
    subject_id: 's1',
    topic_id: null,
    topic: 'Estudar joins',
    goal: 'Resolver exercícios do capítulo 4',
    study_date: today,
    study_time: '18:00',
    duration: 60,
    priority: 'Média',
    status: 'Pendente',
    effective_status: 'Pendente',
    subject_name: 'Banco de Dados',
    subject_color: '#0474C4',
    ...overrides,
  };
}

export function makeWeekReport(
  weekStart: Date,
  sessions: StudySession[] = [],
  goalMinutes = 300
): WeekReport {
  const weekdays = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  return {
    week_start: toISODate(weekStart),
    week_end: toISODate(addDays(weekStart, 6)),
    goal_minutes: goalMinutes,
    days: Array.from({ length: 7 }, (_, index) => {
      const day = addDays(weekStart, index);
      const iso = toISODate(day);
      const rows = sessions.filter((session) => session.study_date === iso);
      return {
        dia: `${weekdays[index]} ${pad2(day.getDate())}/${pad2(day.getMonth() + 1)}`,
        data: iso,
        planejados: rows.reduce((total, row) => total + row.duration, 0),
        concluídos: rows
          .filter((row) => row.status === 'Concluída')
          .reduce((total, row) => total + row.duration, 0),
        pendentes: rows.filter((row) => row.effective_status === 'Pendente').length,
        atrasadas: rows.filter((row) => row.effective_status === 'Atrasada').length,
      };
    }),
  };
}

export function currentWeekStart(): Date {
  return startOfWeek(new Date());
}

export function todayWeekdayMon(): number {
  return weekdayIndexMon(new Date());
}

/** Handler padrão dos endpoints auxiliares usados pelo AppShell e pelas páginas. */
export function baseApiHandler(options: {
  user?: UserResponse;
  health?: HealthResponse;
  subjects?: Subject[];
  legacy?: Subject[];
  meetings?: ClassMeeting[];
  sessions?: StudySession[];
  evaluations?: Evaluation[];
  evaluationReport?: EvaluationSummaryRow[];
  onboarding?: OnboardingResponse;
  periods?: AcademicPeriod[];
} = {}) {
  return (request: { path: string; method: string; search: URLSearchParams }) => {
    const {
      user = makeUser(),
      health = HEALTH_GOOGLE,
      subjects = SUBJECTS,
      legacy = [],
      meetings = MEETINGS,
      sessions = [],
      evaluations = EVALUATIONS,
      evaluationReport = EVALUATION_REPORT,
      onboarding = ONBOARDING_DONE,
      periods = PERIODS,
    } = options;
    if (request.path === '/health' && request.method === 'GET') return { body: health };
    if (request.path === '/api/v1/me' && request.method === 'GET') return { body: user };
    if (request.path === '/api/v1/me/onboarding' && request.method === 'GET') {
      return { body: onboarding };
    }
    if (request.path === '/api/v1/academic-periods' && request.method === 'GET') {
      return { body: periods };
    }
    if (request.path === '/api/v1/class-meetings' && request.method === 'GET') {
      return { body: meetings };
    }
    if (request.path === '/api/v1/evaluations' && request.method === 'GET') {
      return { body: evaluations };
    }
    if (request.path === '/api/v1/reports/evaluations' && request.method === 'GET') {
      return { body: evaluationReport };
    }
    if (request.path === '/api/v1/subjects' && request.method === 'GET') {
      const scope = request.search.get('scope') ?? 'current';
      if (scope === 'legacy') return { body: legacy };
      if (scope === 'all') return { body: [...subjects, ...legacy] };
      return { body: subjects };
    }
    if (request.path === '/api/v1/sessions' && request.method === 'GET') {
      const start = request.search.get('start_date');
      const end = request.search.get('end_date');
      const filtered = sessions.filter(
        (session) =>
          (!start || session.study_date >= start) && (!end || session.study_date <= end)
      );
      return { body: filtered };
    }
    if (request.path === '/api/v1/reports/week' && request.method === 'GET') {
      const weekStart = request.search.get('week_start') ?? toISODate(currentWeekStart());
      return {
        body: makeWeekReport(new Date(`${weekStart}T00:00:00`), sessions, user.weekly_goal_minutes),
      };
    }
    if (request.path === '/api/v1/reports/subjects' && request.method === 'GET') {
      return {
        body: {
          start_date: request.search.get('start_date'),
          end_date: request.search.get('end_date'),
          subjects: subjects.map((subject) => {
            const rows = sessions.filter((session) => session.subject_id === subject.id);
            return {
              disciplina: subject.name,
              planejados: rows.reduce((total, row) => total + row.duration, 0),
              concluídos: rows
                .filter((row) => row.status === 'Concluída')
                .reduce((total, row) => total + row.duration, 0),
              pendentes: rows.filter((row) => row.effective_status === 'Pendente').length,
              atrasadas: rows.filter((row) => row.effective_status === 'Atrasada').length,
            };
          }),
        },
      };
    }
    return undefined;
  };
}
