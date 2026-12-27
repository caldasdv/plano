import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock, type MockResult } from '../test/fetchMock';
import {
  MEETINGS,
  SUBJECTS,
  TOPICS,
  baseApiHandler,
  makeSession,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import { addDays, startOfWeek, toISODate } from '../utils/dates';
import type { StudySession, Subject } from '../api/types';

interface SetupOptions {
  conflict?: boolean;
  topicId?: string | null;
  topics?: MockResult | (() => Promise<MockResult>);
  subjects?: Subject[];
  sessionSubjectId?: string;
}

function setup(options: SetupOptions = {}) {
  const weekStart = startOfWeek(new Date());
  const sessions: StudySession[] = [
    makeSession({
      id: 'sess-w1',
      subject_id: options.sessionSubjectId ?? 's1',
      topic_id: options.topicId ?? null,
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
  const base = baseApiHandler({
    sessions,
    meetings: MEETINGS,
    subjects: options.subjects ?? SUBJECTS,
  });
  const { calls } = installFetchMock((request) => {
    if (request.path.endsWith('/topics') && request.method === 'GET') {
      if (request.path === '/api/v1/subjects/s1/topics' && options.topics) {
        return typeof options.topics === 'function' ? options.topics() : options.topics;
      }
      return { body: [] };
    }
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

    const gridSession = await screen.findByRole('button', { name: /Sessão: Modelar banco/ });
    await user.click(gridSession);
    expect(gridSession).toHaveAttribute('aria-pressed', 'true');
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
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sessão: Modelar banco/ })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    });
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

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar sessão' })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(sessionButton).toHaveAttribute('aria-pressed', 'false');
    });
  });

  it('preserva topic_id ao salvar enquanto os tópicos ainda carregam', async () => {
    let resolveTopics!: (value: MockResult) => void;
    const topicsPromise = new Promise<MockResult>((resolve) => {
      resolveTopics = resolve;
    });
    const { calls } = setup({ topicId: 't1', topics: () => topicsPromise });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await user.click(await screen.findByRole('button', { name: /Sessão: Modelar banco/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const topicSelect = within(drawer).getByLabelText('Conteúdo (opcional)');
    expect(topicSelect).toHaveValue('t1');
    expect(
      within(drawer).getByText('Conteúdo atual (carregando…)')
    ).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === 'PUT')).toBe(true);
    });
    const putCall = calls.find((call) => call.method === 'PUT')!;
    expect(putCall.body.topic_id).toBe('t1');

    await act(async () => {
      resolveTopics({ body: [] });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar sessão' })).not.toBeInTheDocument();
    });
  });

  it('preserva topic_id quando a lista de tópicos falha ao carregar', async () => {
    const { calls } = setup({
      topicId: 't1',
      topics: { status: 500, body: { detail: 'Falha ao carregar conteúdos.' } },
    });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await user.click(await screen.findByRole('button', { name: /Sessão: Modelar banco/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const topicSelect = within(drawer).getByLabelText('Conteúdo (opcional)');
    expect(
      await within(drawer).findByText('Conteúdo atual (lista indisponível)')
    ).toBeInTheDocument();
    expect(topicSelect).toHaveValue('t1');

    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === 'PUT')).toBe(true);
    });
    expect(calls.find((call) => call.method === 'PUT')!.body.topic_id).toBe('t1');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar sessão' })).not.toBeInTheDocument();
    });
  });

  it('envia topic_id null após resposta bem-sucedida sem o tópico atual', async () => {
    const { calls } = setup({ topicId: 't1', topics: { body: [] } });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await user.click(await screen.findByRole('button', { name: /Sessão: Modelar banco/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const topicSelect = within(drawer).getByLabelText('Conteúdo (opcional)');
    await waitFor(() => {
      expect(topicSelect).toHaveValue('');
    });
    expect(within(drawer).queryByText(/Conteúdo atual/)).not.toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === 'PUT')).toBe(true);
    });
    expect(calls.find((call) => call.method === 'PUT')!.body.topic_id).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar sessão' })).not.toBeInTheDocument();
    });
  });

  it('limpa topic_id ao trocar explicitamente de disciplina', async () => {
    const { calls } = setup({ topicId: 't1', topics: { body: [{ ...TOPICS[0] }] } });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await user.click(await screen.findByRole('button', { name: /Sessão: Modelar banco/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const topicSelect = within(drawer).getByLabelText('Conteúdo (opcional)');
    await waitFor(() => {
      expect(topicSelect).toHaveValue('t1');
    });

    await user.selectOptions(within(drawer).getByLabelText('Disciplina'), 's2');
    expect(within(drawer).getByLabelText('Conteúdo (opcional)')).toHaveValue('');

    await user.click(within(drawer).getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === 'PUT')).toBe(true);
    });
    const putBody = calls.find((call) => call.method === 'PUT')!.body;
    expect(putBody.subject_id).toBe('s2');
    expect(putBody.topic_id).toBeNull();
  });

  it('não exibe carregando no vínculo de conteúdo quando a query de tópicos está desabilitada', async () => {
    setup({ topicId: 't1', subjects: [], sessionSubjectId: '' });
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await user.click(await screen.findByRole('button', { name: /Sessão: Modelar banco/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Editar sessão' });
    const topicSelect = within(drawer).getByLabelText('Conteúdo (opcional)');

    expect(topicSelect).toHaveValue('t1');
    expect(within(drawer).queryByText(/carregando…/)).not.toBeInTheDocument();
    expect(within(drawer).getByText('Conteúdo atual')).toBeInTheDocument();
  });

  it('abre o modal de nova aula pelo botão Nova aula', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/semana', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^Semana · / });
    await user.click(screen.getByRole('button', { name: 'Nova aula' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova aula' });
    expect(screen.getByRole('button', { name: 'Adicionar aula' })).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Disciplina')).toHaveFocus();
    });
  });
});
