import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  MEETINGS,
  SUBJECTS,
  baseApiHandler,
  makeSession,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import { addDays, startOfWeek, toISODate } from '../utils/dates';
import type { StudySession } from '../api/types';

function setup(options: { conflict?: boolean } = {}) {
  const weekStart = startOfWeek(new Date());
  const sessions: StudySession[] = [
    makeSession({
      id: 'sess-w1',
      topic: 'Modelar banco',
      goal: 'Desenhar o modelo lógico',
      study_date: toISODate(weekStart),
      study_time: '14:00',
      duration: 60,
      status: 'Pendente',
      effective_status: 'Pendente',
    }),
    makeSession({
      id: 'sess-w2',
      topic: 'Resolver listas',
      goal: '',
      study_date: toISODate(addDays(weekStart, 1)),
      study_time: '16:00',
      duration: 90,
      subject_id: 's2',
      subject_name: 'Cálculo I',
      subject_color: '#2B7A4B',
      status: 'Pendente',
      effective_status: 'Pendente',
    }),
  ];
  const base = baseApiHandler({ sessions, meetings: MEETINGS, subjects: SUBJECTS });
  const { calls } = installFetchMock((request) => {
    if (
      request.path === '/api/v1/sessions/sess-w1' &&
      request.method === 'PUT'
    ) {
      if (options.conflict) {
        return {
          status: 409,
          body: { detail: 'Esse horário conflita com outra sessão pendente.' },
        };
      }
      const current = sessions.find((item) => item.id === 'sess-w1')!;
      Object.assign(current, request.body);
      return { body: current };
    }
    return base(request);
  });
  return { calls, sessions, weekStart };
}

describe('WeekPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renderiza a grade Seg–Dom, alterna para lista e edita/reagenda uma sessão', async () => {
    const { calls, weekStart } = setup();
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    expect(
      await screen.findByRole('heading', { name: /^Semana · / })
    ).toBeInTheDocument();

    await screen.findByRole('button', {
      name: /Sessão: Modelar banco/,
    });
    for (const label of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /Sessão: Resolver listas/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Aula: Banco de Dados, Segunda-feira/ })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lista' }));
    expect(screen.getByRole('heading', { name: 'Segunda-feira' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Domingo' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Semana' }));

    await user.click(
      await screen.findByRole('button', { name: /Sessão: Modelar banco/ })
    );
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const timeInput = within(drawer).getByLabelText('Início');
    const dateInput = within(drawer).getByLabelText('Data');
    expect(timeInput).toHaveValue('14:00');

    const newDate = toISODate(addDays(weekStart, 2));
    fireEvent.change(timeInput, { target: { value: '15:30' } });
    fireEvent.change(dateInput, { target: { value: newDate } });
    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === 'PUT')).toBe(true);
    });
    const putCall = calls.find((call) => call.method === 'PUT')!;
    expect(putCall.path).toBe('/api/v1/sessions/sess-w1');
    expect(putCall.body).toEqual({
      subject_id: 's1',
      topic_id: null,
      topic: 'Modelar banco',
      goal: 'Desenhar o modelo lógico',
      study_date: newDate,
      study_time: '15:30',
      duration: 60,
      priority: 'Média',
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar sessão' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Sessão atualizada')).toBeInTheDocument();
  });

  it('exibe erro inline no drawer quando a API responde 409 e mantém o drawer aberto', async () => {
    const { calls } = setup({ conflict: true });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    const sessionButton = await screen.findByRole('button', {
      name: /Sessão: Modelar banco/,
    });
    await user.click(sessionButton);

    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    fireEvent.change(within(drawer).getByLabelText('Início'), { target: { value: '15:00' } });
    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));

    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent('Esse horário conflita com outra sessão pendente.');
    expect(screen.getByRole('dialog', { name: 'Editar sessão' })).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'PUT')).toBe(true);
  });

  it('abre o modal de nova aula pelo botão Nova aula', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^Semana · / });
    await user.click(screen.getByRole('button', { name: 'Nova aula' }));
    expect(await screen.findByRole('dialog', { name: 'Nova aula' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar aula' })).toBeInTheDocument();
  });
});
