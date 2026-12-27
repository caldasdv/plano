export interface HealthResponse {
  status: string;
  local_mode: boolean;
  local_auth: boolean;
}

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  identity: { provider: string; subject: string };
  weekly_goal_minutes: number;
  current_academic_period_id: string | null;
  dark_mode: boolean;
  onboarding_completed_at: string | null;
}

export interface OnboardingStep {
  key: string;
  label: string;
  done: boolean;
}

export interface OnboardingResponse {
  completed: boolean;
  steps: OnboardingStep[];
  next_step: OnboardingStep | null;
  completed_count: number;
  total_count: number;
}

export interface AcademicPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  academic_period_id: string | null;
}

export type SubjectScope = 'current' | 'all' | 'legacy';

export interface ClassMeeting {
  id: string;
  academic_period_id: string | null;
  subject_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  location: string;
  subject_name: string | null;
  subject_color: string | null;
}

export interface ClassMeetingPayload {
  subject_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  location: string;
}

export type TopicStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'REVIEWED' | 'MASTERED';
export type TopicDifficulty = 'LOW' | 'MEDIUM' | 'HIGH';

export interface Topic {
  id: string;
  academic_period_id: string | null;
  subject_id: string;
  parent_id: string | null;
  title: string;
  status: TopicStatus;
  difficulty: TopicDifficulty;
  planned_minutes: number;
  completed_minutes: number;
  session_count: number;
  progress: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface TopicPayload {
  title: string;
  parent_id: string | null;
  status: TopicStatus;
  difficulty: TopicDifficulty;
}

export type Priority = 'Alta' | 'Média' | 'Baixa';

export interface StudySession {
  id: string;
  academic_period_id: string | null;
  subject_id: string;
  topic_id: string | null;
  topic: string;
  goal: string;
  study_date: string;
  study_time: string;
  duration: number;
  priority: string;
  status: string;
  effective_status: string;
  subject_name: string | null;
  subject_color: string | null;
}

export interface SessionPayload {
  subject_id: string;
  topic_id: string | null;
  topic: string;
  goal: string;
  study_date: string;
  study_time: string;
  duration: number;
  priority: Priority;
}

export type EvaluationType = 'Prova' | 'Trabalho' | 'Exercício';

export interface Evaluation {
  id: string;
  academic_period_id: string | null;
  subject_id: string;
  title: string;
  type: string;
  evaluation_date: string;
  score: number | null;
  max_score: number | null;
  subject_name: string | null;
}

export interface EvaluationPayload {
  subject_id: string;
  title: string;
  evaluation_type: EvaluationType;
  evaluation_date: string;
  score: number;
  max_score: number;
}

export interface WeekDaySummary {
  dia: string;
  data: string;
  planejados: number;
  concluídos: number;
  pendentes: number;
  atrasadas: number;
}

export interface WeekReport {
  week_start: string;
  week_end: string;
  goal_minutes: number;
  days: WeekDaySummary[];
}

export interface SubjectSummaryRow {
  disciplina: string;
  planejados: number;
  concluídos: number;
  pendentes: number;
  atrasadas: number;
}

export interface SubjectReport {
  start_date: string | null;
  end_date: string | null;
  subjects: SubjectSummaryRow[];
}

export interface EvaluationSummaryRow {
  disciplina: string;
  avaliacoes: number;
  media: number;
  aproveitamento: number;
}

export interface AdaptiveGoalRow {
  disciplina: string;
  minutos: number;
  score: number;
  motivo: string;
}

export type GoalStrategy =
  | 'Equilibrada'
  | 'Priorizar notas'
  | 'Priorizar dificuldade'
  | 'Priorizar pendências';

export type EffectiveStatus = 'Pendente' | 'Concluída' | 'Atrasada';
