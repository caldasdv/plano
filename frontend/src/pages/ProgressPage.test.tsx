import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  EVALUATION_REPORT,
  EVALUATIONS,
  SUBJECTS,
  baseApiHandler,
  makeSession,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import { addDays, startOfWeek, toISODate } from '../utils/dates';
import type { StudySession } from '../api/types';

function setup() {
  const weekStart = startOfWeek(new Date());
  const sessions: StudySession[] = [
    makeSession({
      id: 'prog-1',
      topic: 'Estudar joins',
      study_date: toISODate(weekStart),
      study_time: '18:00',
      duration: 60,
      status: 'Concluída',
      effective_status: 'Concluída',
    }),
    makeSession({
      id: 'prog-2',
      topic: 'Praticar índices',
      study_date: toISODate(addDays(weekStart, 1)),
      study_time: '18:00',
      duration: 45,
      status: 'Pendente',
      effective_status: 'Pendente',
    }),
    makeSession({
      id: 'prog-3',
      topic: 'Lista de limites',
      study_date: toISODate(addDays(weekStart, 2)),
      study_time: '18:00',
      duration: 90,
      subject_id: 's2',
      subject_name: 'Cálculo I',
      subject_color: '#2B7A4B',
      status: 'Pendente',
      effective_status: 'Atrasada',
    }),
  ];

  function planFor(strategy: string) {
    if (strategy === 'Priorizar dificuldade') {
      return [
        {
          disciplina: 'Cálculo I',
          minutos: 220,
          score: 0.81,
          motivo: 'conteúdos difíceis',
        },
        {
          disciplina: 'Banco de Dados',
          minutos: 80,
          score: 0.3,
          motivo: 'notas abaixo do esperado',
        },
      ];
    }
    return [
      {
        disciplina: 'Banco de Dados',
        minutos: 150,
        score: 0.72,
        motivo: 'notas abaixo do esperado',
      },
      { disciplina: 'Cálculo I', minutos: 150, score: 0.5, motivo: 'conteúdos difíceis' },
    ];
  }

  const base = baseApiHandler({
    sessions,
    subjects: SUBJECTS,
    evaluations: EVALUATIONS,
    evaluationReport: EVALUATION_REPORT,
    user: makeUser(),
  });
  const { calls } = installFetchMock((request) => {
    if (request.path === '/api/v1/reports/adaptive-goal-plan' && request.method === 'GET') {
      return { body: planFor(request.search.get('strategy') ?? 'Equilibrada') };
    }
    if (request.path.endsWith('/topics') && request.method === 'GET') {
      return { body: [] };
    }
    if (request.path === '/api/v1/evaluations' && request.method === 'POST') {
      return {
        status: 201,
        body: {
          id: 'eval-new',
          academic_period_id: 'p1',
          subject_id: request.body.subject_id,
          title: request.body.title,
          type: request.body.evaluation_type,
          evaluation_date: request.body.evaluation_date,
          score: request.body.score,
          max_score: request.body.max_score,
          subject_name: 'Banco de Dados',
        },
      };
    }
    return base(request);
  });

  return { calls };
}

describe('ProgressPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('troca a estratégia, explica a alocação, abre o drawer pré-preenchido e o modal de avaliação', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/progresso', { token: 'token-teste' });

    expect(
      await screen.findByRole('heading', { name: 'Por que 150 min em Banco de Dados?' })
    ).toBeInTheDocument();
    expect(screen.getByText('notas abaixo do esperado')).toBeInTheDocument();
    expect(screen.getByText('40% notas · 30% dificuldade · 30% pendências')).toBeInTheDocument();

    const initialPlanCall = calls.find(
      (call) => call.path === '/api/v1/reports/adaptive-goal-plan'
    );
    expect(initialPlanCall?.search.get('strategy')).toBe('Equilibrada');
    expect(initialPlanCall?.search.get('total_minutes')).toBe('300');

    for (const label of [
      'Equilibrada',
      'Priorizar notas',
      'Priorizar dificuldade',
      'Priorizar pendências',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    const kpis = screen.getByRole('region', { name: 'Indicadores da semana' });
    await waitFor(() => {
      expect(within(kpis).getByText('Meta da semana')).toBeInTheDocument();
      expect(within(kpis).getByText('5h')).toBeInTheDocument();
      expect(within(kpis).getByText('1h')).toBeInTheDocument();
      expect(within(kpis).getByText('3')).toBeInTheDocument();
      expect(within(kpis).getByText('1')).toBeInTheDocument();
    });

    expect(screen.getByRole('img', { name: /Ritmo da semana:/ })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Carga por disciplina' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Histórico de notas de Banco de Dados/ })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Priorizar dificuldade' }));

    expect(
      await screen.findByRole('heading', { name: 'Por que 220 min em Cálculo I?' })
    ).toBeInTheDocument();
    expect(screen.getByText('conteúdos difíceis')).toBeInTheDocument();
    expect(screen.getByText('20% notas · 60% dificuldade · 20% pendências')).toBeInTheDocument();

    const strategyCall = calls.find(
      (call) =>
        call.path === '/api/v1/reports/adaptive-goal-plan' &&
        call.search.get('strategy') === 'Priorizar dificuldade'
    );
    expect(strategyCall).toBeDefined();
    expect(strategyCall?.search.get('total_minutes')).toBe('300');

    const planButton = screen.getByRole('button', { name: 'Planejar sessão de 220 min' });
    await waitFor(() => expect(planButton).toBeEnabled());
    await user.click(planButton);
    const drawer = await screen.findByRole('dialog', { name: 'Nova sessão' });
    expect(within(drawer).getByLabelText('Duração em minutos')).toHaveValue(220);
    expect(within(drawer).getByLabelText('Disciplina')).toHaveValue('s2');

    await user.click(within(drawer).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Nova sessão' })).not.toBeInTheDocument();
    });

    const filter = screen.getByLabelText('Disciplina');
    await waitFor(() => {
      expect(within(filter).getByRole('option', { name: 'Cálculo I' })).toBeInTheDocument();
    });
    fireEvent.change(filter, { target: { value: 's2' } });
    const sessionsCard = within(kpis).getByText('Sessões').parentElement as HTMLElement;
    const doneCard = within(kpis).getByText('Concluído').parentElement as HTMLElement;
    await waitFor(() => {
      expect(within(sessionsCard).getByText('1')).toBeInTheDocument();
      expect(within(doneCard).getByText('0h')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Adicionar avaliação' }));
    const evaluationDialog = await screen.findByRole('dialog', {
      name: 'Adicionar avaliação',
    });
    expect(within(evaluationDialog).getByLabelText('Nota')).toBeInTheDocument();
    expect(within(evaluationDialog).getByLabelText('Nota máxima')).toBeInTheDocument();
    expect(within(evaluationDialog).getByLabelText('Tipo')).toBeInTheDocument();
  });
});
