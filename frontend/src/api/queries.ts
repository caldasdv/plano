import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EvaluationPayload,
  GoalStrategy,
  SubjectScope,
  TopicPayload,
} from './types';
import {
  evaluationsApi,
  meetingsApi,
  meApi,
  periodsApi,
  reportsApi,
  sessionsApi,
  subjectsApi,
  topicsApi,
} from './endpoints';
import { errorMessage } from './client';

export const queryKeys = {
  onboarding: ['me', 'onboarding'] as const,
  periods: ['academic-periods'] as const,
  subjects: (scope: SubjectScope) => ['subjects', scope] as const,
  meetings: ['class-meetings'] as const,
  topics: (subjectId: string) => ['topics', subjectId] as const,
  sessions: (startDate?: string, endDate?: string) =>
    ['sessions', startDate ?? '*', endDate ?? '*'] as const,
  evaluations: (subjectId?: string) => ['evaluations', subjectId ?? '*'] as const,
  weekReport: (weekStart: string) => ['reports', 'week', weekStart] as const,
  subjectReport: (startDate: string, endDate: string) =>
    ['reports', 'subjects', startDate, endDate] as const,
  evaluationReport: ['reports', 'evaluations'] as const,
  adaptivePlan: (strategy: GoalStrategy, totalMinutes: number) =>
    ['reports', 'adaptive-goal-plan', strategy, totalMinutes] as const,
};

/**
 * Invalida todos os dados derivados do planejador após uma mutação.
 * É intencionalmente amplo: sessões alimentam progresso, tópicos, relatórios e onboarding.
 */
export function useInvalidatePlanner() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sessions'] }),
      queryClient.invalidateQueries({ queryKey: ['topics'] }),
      queryClient.invalidateQueries({ queryKey: ['reports'] }),
      queryClient.invalidateQueries({ queryKey: ['me', 'onboarding'] }),
      queryClient.invalidateQueries({ queryKey: ['class-meetings'] }),
      queryClient.invalidateQueries({ queryKey: ['evaluations'] }),
      queryClient.invalidateQueries({ queryKey: ['subjects'] }),
      queryClient.invalidateQueries({ queryKey: ['academic-periods'] }),
    ]);
}

export function useOnboarding() {
  return useQuery({ queryKey: queryKeys.onboarding, queryFn: meApi.onboarding });
}

export function usePeriods() {
  return useQuery({ queryKey: queryKeys.periods, queryFn: periodsApi.list });
}

export function useSubjects(scope: SubjectScope = 'current') {
  return useQuery({ queryKey: queryKeys.subjects(scope), queryFn: () => subjectsApi.list(scope) });
}

export function useMeetings() {
  return useQuery({ queryKey: queryKeys.meetings, queryFn: meetingsApi.list });
}

export function useTopics(subjectId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.topics(subjectId ?? ''),
    queryFn: () => topicsApi.list(subjectId as string),
    enabled: Boolean(subjectId),
  });
}

export function useSessions(startDate?: string, endDate?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.sessions(startDate, endDate),
    queryFn: () => sessionsApi.list(startDate, endDate),
    enabled,
  });
}

export function useEvaluations(subjectId?: string) {
  return useQuery({
    queryKey: queryKeys.evaluations(subjectId),
    queryFn: () => evaluationsApi.list(subjectId),
  });
}

export function useWeekReport(weekStart: string) {
  return useQuery({
    queryKey: queryKeys.weekReport(weekStart),
    queryFn: () => reportsApi.week(weekStart),
  });
}

export function useSubjectReport(startDate: string, endDate: string) {
  return useQuery({
    queryKey: queryKeys.subjectReport(startDate, endDate),
    queryFn: () => reportsApi.subjects(startDate, endDate),
  });
}

export function useEvaluationReport() {
  return useQuery({
    queryKey: queryKeys.evaluationReport,
    queryFn: reportsApi.evaluations,
  });
}

export function useAdaptivePlan(strategy: GoalStrategy, totalMinutes: number) {
  return useQuery({
    queryKey: queryKeys.adaptivePlan(strategy, totalMinutes),
    queryFn: () => reportsApi.adaptiveGoalPlan(strategy, totalMinutes),
    placeholderData: (previous) => previous,
  });
}

export function useCreateTopic(subjectId: string) {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (payload: TopicPayload) => topicsApi.create(subjectId, payload),
    onSuccess: invalidate,
  });
}

export function useCreateEvaluation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (payload: EvaluationPayload) => evaluationsApi.create(payload),
    onSuccess: invalidate,
  });
}

export function useCompleteOnboarding() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: meApi.completeOnboarding,
    onSuccess: invalidate,
  });
}

export { errorMessage };
