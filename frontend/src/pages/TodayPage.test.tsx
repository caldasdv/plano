import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  MEETINGS,
  baseApiHandler,
  makeSession,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import {
  addDays,
  startOfWeek,
  toISODate,
  weekdayIndexMon,
} from '../utils/dates';

function setup(options: { reopenError?: boolean } = {}) {
  const now = new Date();
  const todayISO = toISODate(now);
  const sessions = [
    makeSession({
      id: 's1',
      topic: 'Estudar joins',
      goal: 'Resolver exercícios do capítulo 4',
      study_date: todayISO,
      study_time: '18:00',
      duration: 60,
    }),
    makeSession({
      id: 's2',
      topic: 'Praticar índices',
      goal: '',
      study_date: todayISO,
      study_time: '20:00',
      duration: 45,
    }),
    makeSession({
      id: 's3',
      topic: 'Revisar normalização',
      study_date: todayISO,
      study_time: '08:00',
      duration: 30,
      status: 'Concluída',
      effective_status: 'Concluída',
    }),
    makeSession({
      id: 's4',
      topic: 'Sessão atrasada antiga',
      study_date: toISODate(addDays(now, -2)),
      study_time: '19:00',
      duration: 30,
      status: 'Pendente',
      effective_status: 'Atrasada',
      subject_id: 's2',
      subject_name: 'Cálculo I',
      subject_color: '#2B7A4B',
    }),
  ];
  const meetings = [
    {
      ...MEETINGS[0],
      id: 'm-today',
      weekday: weekdayIndexMon(now),
    },
  ];
  const base = baseApiHandler({ sessions, meetings });
  const { calls } = installFetchMock((request) => {
    if (request.path === '/api/v1/sessions/s1/complete' && request.method === 'POST') {
      const session = sessions.find((item) => item.id === 's1')!;
      session.status = 'Concluída';
      session.effective_status = 'Concluída';
      return { body: { ...session } };
    }
    if (request.path === '/api/v1/sessions/s1/reopen' && request.method === 'POST') {
      if (options.reopenError) {
        return { status: 500, body: { detail: 'Não foi possível reabrir a sessão.' } };
      }
      const session = sessions.find((item) => item.id === 's1')!;
      session.status = 'Pendente';
      session.effective_status = 'Pendente';
      return { body: { ...session } };
    }
    return base(request);
  });
  return { calls, sessions };
}

describe('TodayPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renderiza o próximo passo, conclui a sessão e desfaz pelo toast', async () => {
    const { calls } = setup();
    renderApp('/hoje', { token: 'token-teste' });

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Próximo passo' })).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: 'Estudar joins' })
    ).toBeInTheDocument();
    expect(screen.getByText('Resolver exercícios do capítulo 4')).toBeInTheDocument();
    expect(screen.getAllByText('Praticar índices').length).toBeGreaterThan(0);
    expect(screen.getByText('Sessão atrasada antiga')).toBeInTheDocument();
    expect(screen.getAllByText('Revisar normalização').length).toBeGreaterThan(0);

    expect(screen.getByRole('heading', { name: 'Minha semana' })).toBeInTheDocument();
    expect(
      await screen.findByRole('progressbar', { name: 'Progresso da meta semanal' })
    ).toHaveAttribute('aria-valuenow', '10');

    expect(screen.getByRole('heading', { name: 'Seu dia' })).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /Aula: Banco de Dados/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sessão: Estudar joins/ })
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Concluir sessão/ }));

    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.method === 'POST' && call.path === '/api/v1/sessions/s1/complete'
        )
      ).toBe(true);
    });

    const toastMessage = await screen.findByText('Sessão concluída');
    const toast = toastMessage.closest('.toast') as HTMLElement;
    expect(toast).not.toBeNull();
    const undoButton = within(toast).getByRole('button', { name: 'Desfazer' });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Praticar índices' })).toBeInTheDocument();
    });

    await user.click(undoButton);

    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.method === 'POST' && call.path === '/api/v1/sessions/s1/reopen'
        )
      ).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Estudar joins' })).toBeInTheDocument();
    });
    expect(await screen.findByText('Sessão reaberta')).toBeInTheDocument();
  });

  it('mostra toast de erro amigável quando Desfazer falha ao reabrir', async () => {
    const { calls } = setup({ reopenError: true });
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    expect(await screen.findByRole('heading', { name: 'Próximo passo' })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Concluir sessão/ }));
    const toastMessage = await screen.findByText('Sessão concluída');
    const toast = toastMessage.closest('.toast') as HTMLElement;
    await user.click(within(toast).getByRole('button', { name: 'Desfazer' }));

    expect(await screen.findByText('Não foi possível reabrir a sessão.')).toBeInTheDocument();
    expect(
      calls.some(
        (call) => call.method === 'POST' && call.path === '/api/v1/sessions/s1/reopen'
      )
    ).toBe(true);
    await waitFor(() => {
      expect(screen.queryByText('Sessão concluída')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Sessão reaberta')).not.toBeInTheDocument();
  });

  it('fecha o menu Mais ações com Escape e devolve o foco ao botão gatilho', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: 'Estudar joins' });
    const trigger = screen.getByRole('button', { name: 'Mais ações da sessão' });

    await user.click(trigger);
    expect(screen.getByRole('menu', { name: 'Ações da sessão' })).toBeInTheDocument();

    screen.getByRole('menuitem', { name: 'Editar' }).focus();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu', { name: 'Ações da sessão' })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('mantém o popover de meta aberto quando Escape fecha apenas o CommandPalette', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: 'Minha semana' });
    await user.click(screen.getByRole('button', { name: 'Editar meta semanal' }));
    expect(screen.getByRole('dialog', { name: 'Editar meta semanal' })).toBeInTheDocument();

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Busca global' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Editar meta semanal' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: 'Editar meta semanal' })
    ).not.toBeInTheDocument();
  });

  it('exibe estado vazio honesto quando não há sessões hoje', async () => {
    const now = new Date();
    const base = baseApiHandler({
      sessions: [],
      user: makeUser(),
      meetings: [],
    });
    installFetchMock((request) => {
      if (request.path === '/api/v1/reports/week') {
        return {
          body: {
            week_start: toISODate(startOfWeek(now)),
            week_end: toISODate(addDays(startOfWeek(now), 6)),
            goal_minutes: 300,
            days: Array.from({ length: 7 }, (_, index) => ({
              dia: `dia ${index}`,
              data: toISODate(addDays(startOfWeek(now), index)),
              planejados: 0,
              concluídos: 0,
              pendentes: 0,
              atrasadas: 0,
            })),
          },
        };
      }
      return base(request);
    });
    renderApp('/hoje', { token: 'token-teste' });

    expect(await screen.findByText('Nada planejado para hoje.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma outra sessão pendente ou atrasada.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma sessão concluída hoje ainda.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Nova sessão/ }).length).toBeGreaterThan(0);
  });
});
