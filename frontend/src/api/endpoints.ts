import { apiRequest } from './client';
import type {
  AcademicPeriod,
  AdaptiveGoalRow,
  ClassMeeting,
  ClassMeetingPayload,
  Evaluation,
  EvaluationPayload,
  EvaluationSummaryRow,
  GoalStrategy,
  HealthResponse,
  OnboardingResponse,
  SessionPayload,
  StudySession,
  Subject,
  SubjectReport,
  SubjectScope,
  Topic,
  TopicPayload,
  UserResponse,
  WeekReport,
} from './types';

function withQuery(path: string, params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export const healthApi = {
  get: () => apiRequest<HealthResponse>('/health', { auth: false }),
  ready: () => apiRequest<{ status: string }>('/health/ready', { auth: false }),
};

export const meApi = {
  get: () => apiRequest<UserResponse>('/api/v1/me'),
  getLocal: () => apiRequest<UserResponse>('/api/v1/me', { auth: false }),
  updateWeeklyGoal: (hours: number) =>
    apiRequest<UserResponse>('/api/v1/me/weekly-goal', {
      method: 'PATCH',
      body: { hours },
    }),
  updateDarkMode: (enabled: boolean) =>
    apiRequest<UserResponse>('/api/v1/me/dark-mode', {
      method: 'PATCH',
      body: { enabled },
    }),
  onboarding: () => apiRequest<OnboardingResponse>('/api/v1/me/onboarding'),
  completeOnboarding: () =>
    apiRequest<UserResponse>('/api/v1/me/onboarding/complete', { method: 'POST' }),
};

export const periodsApi = {
  list: () => apiRequest<AcademicPeriod[]>('/api/v1/academic-periods'),
  create: (payload: { name: string; start_date: string; end_date: string }) =>
    apiRequest<AcademicPeriod>('/api/v1/academic-periods', { method: 'POST', body: payload }),
  activate: (periodId: string) =>
    apiRequest<AcademicPeriod>(`/api/v1/academic-periods/${periodId}/activate`, {
      method: 'POST',
    }),
  archive: (periodId: string) =>
    apiRequest<AcademicPeriod>(`/api/v1/academic-periods/${periodId}/archive`, {
      method: 'POST',
    }),
};

export const subjectsApi = {
  list: (scope: SubjectScope = 'current') =>
    apiRequest<Subject[]>(withQuery('/api/v1/subjects', { scope })),
  create: (payload: { name: string; color: string }) =>
    apiRequest<Subject>('/api/v1/subjects', { method: 'POST', body: payload }),
  update: (subjectId: string, payload: { name: string; color: string }) =>
    apiRequest<Subject>(`/api/v1/subjects/${subjectId}`, { method: 'PUT', body: payload }),
  assignPeriod: (subjectId: string, academicPeriodId: string) =>
    apiRequest<Subject>(`/api/v1/subjects/${subjectId}/assign-period`, {
      method: 'POST',
      body: { academic_period_id: academicPeriodId },
    }),
};

export const meetingsApi = {
  list: () => apiRequest<ClassMeeting[]>('/api/v1/class-meetings'),
  create: (payload: ClassMeetingPayload) =>
    apiRequest<ClassMeeting>('/api/v1/class-meetings', { method: 'POST', body: payload }),
  update: (meetingId: string, payload: ClassMeetingPayload) =>
    apiRequest<ClassMeeting>(`/api/v1/class-meetings/${meetingId}`, {
      method: 'PUT',
      body: payload,
    }),
  remove: (meetingId: string) =>
    apiRequest<void>(`/api/v1/class-meetings/${meetingId}`, { method: 'DELETE' }),
};

export const topicsApi = {
  list: (subjectId: string) =>
    apiRequest<Topic[]>(`/api/v1/subjects/${subjectId}/topics`),
  create: (subjectId: string, payload: TopicPayload) =>
    apiRequest<Topic>(`/api/v1/subjects/${subjectId}/topics`, { method: 'POST', body: payload }),
};

export const sessionsApi = {
  list: (startDate?: string, endDate?: string) =>
    apiRequest<StudySession[]>(
      withQuery('/api/v1/sessions', { start_date: startDate, end_date: endDate })
    ),
  create: (payload: SessionPayload) =>
    apiRequest<StudySession>('/api/v1/sessions', { method: 'POST', body: payload }),
  update: (sessionId: string, payload: SessionPayload) =>
    apiRequest<StudySession>(`/api/v1/sessions/${sessionId}`, { method: 'PUT', body: payload }),
  complete: (sessionId: string) =>
    apiRequest<StudySession>(`/api/v1/sessions/${sessionId}/complete`, { method: 'POST' }),
  reopen: (sessionId: string) =>
    apiRequest<StudySession>(`/api/v1/sessions/${sessionId}/reopen`, { method: 'POST' }),
  remove: (sessionId: string) =>
    apiRequest<void>(`/api/v1/sessions/${sessionId}`, { method: 'DELETE' }),
};

export const evaluationsApi = {
  list: (subjectId?: string) =>
    apiRequest<Evaluation[]>(withQuery('/api/v1/evaluations', { subject_id: subjectId })),
  create: (payload: EvaluationPayload) =>
    apiRequest<Evaluation>('/api/v1/evaluations', { method: 'POST', body: payload }),
};

export const reportsApi = {
  week: (weekStart: string) =>
    apiRequest<WeekReport>(withQuery('/api/v1/reports/week', { week_start: weekStart })),
  subjects: (startDate: string, endDate: string) =>
    apiRequest<SubjectReport>(
      withQuery('/api/v1/reports/subjects', { start_date: startDate, end_date: endDate })
    ),
  evaluations: () =>
    apiRequest<EvaluationSummaryRow[]>('/api/v1/reports/evaluations'),
  adaptiveGoalPlan: (strategy: GoalStrategy, totalMinutes: number) =>
    apiRequest<AdaptiveGoalRow[]>(
      withQuery('/api/v1/reports/adaptive-goal-plan', {
        strategy,
        total_minutes: totalMinutes,
      })
    ),
};
