import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  SUBJECTS,
  baseApiHandler,
  makeSession,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import { addDays, formatDayMonth, toISODate } from '../utils/dates';
import type { StudySession } from '../api/types';

function setup() {
  const todayISO = toISODate(new Date());
  const sessions: StudySession[] = [
    makeSession({
      id: 'cp-1',
      topic: 'Estudar joins',
      study_date: todayISO,
      study_time: '18:00',
      duration: 60,
    }),
  ];
  const base = baseApiHandler({ sessions, subjects: SUBJECTS, user: makeUser() });
  const { calls } = installFetchMock((request) => {
    if (request.path === '/api/v1/sessions' && request.method === 'POST') {
      const created: StudySession = makeSession({
        id: 'cp-new',
        subject_id: request.body.subject_id,
        topic_id: request.body.topic_id,
        topic: request.body.topic,
        goal: request.body.goal,
        study_date: request.body.study_date,
        study_time: request.body.study_time,
        duration: request.body.duration,
        priority: request.body.priority,
      });
      sessions.push(created);
      return { status: 201, body: created };
    }
    if (request.path.endsWith('/topics') && request.method === 'GET') {
      return { body: [] };
    }
    return base(request);
  });
  return { calls, sessions };
}

describe('CommandPalette', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('abre com ⌘K/Ctrl+K, mostra grupos, fecha com Esc e cria sessão direto pela prévia', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    await screen.findByRole('heading', { name: 'Próximo passo' });

    await user.keyboard('{Control>}k{/Control}');
    let dialog = await screen.findByRole('dialog', { name: 'Busca global' });
    expect(await within(dialog).findByRole('button', { name: /^Banco de Dados/ })).toBeInTheDocument();
    expect(
      await within(dialog).findByRole('button', { name: /Estudar joins/ })
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Ações')).toBeInTheDocument();
    expect(within(dialog).getByText('Disciplinas')).toBeInTheDocument();
    expect(within(dialog).getByText('Sessões')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Nova sessão/ })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();
    });

    await user.keyboard('{Meta>}k{/Meta}');
    dialog = await screen.findByRole('dialog', { name: 'Busca global' });
    const input = within(dialog).getByLabelText('Buscar ou adicionar');
    await user.type(input, 'Banco de Dados 45 min amanhã 18h');

    expect(within(dialog).getByText('Prévia da sessão')).toBeInTheDocument();
    expect(within(dialog).getByText('Banco de Dados')).toBeInTheDocument();
    expect(within(dialog).getByText('45 min')).toBeInTheDocument();
    expect(within(dialog).getByText('18:00')).toBeInTheDocument();
    const tomorrowISO = toISODate(addDays(new Date(), 1));
    expect(
      within(dialog).getByText(`Amanhã · ${formatDayMonth(tomorrowISO)}`)
    ).toBeInTheDocument();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(
        calls.some((call) => call.method === 'POST' && call.path === '/api/v1/sessions')
      ).toBe(true);
    });
    const post = calls.find(
      (call) => call.method === 'POST' && call.path === '/api/v1/sessions'
    )!;
    expect(post.body).toEqual({
      subject_id: 's1',
      topic_id: null,
      topic: 'Banco de Dados',
      goal: '',
      study_date: tomorrowISO,
      study_time: '18:00',
      duration: 45,
      priority: 'Média',
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Sessão criada')).toBeInTheDocument();
  });

  it('abre o SessionDrawer pré-preenchido ao escolher Abrir no editor com o teclado', async () => {
    setup();
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    await screen.findByRole('heading', { name: 'Próximo passo' });

    await user.keyboard('{Meta>}k{/Meta}');
    const dialog = await screen.findByRole('dialog', { name: 'Busca global' });
    await user.type(within(dialog).getByLabelText('Buscar ou adicionar'), 'Cálculo I 90 min 20h');
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Abrir no editor' })).toBeEnabled();
    });

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    const drawer = await screen.findByRole('dialog', { name: 'Nova sessão' });
    expect(within(drawer).getByLabelText('Duração em minutos')).toHaveValue(90);
    expect(within(drawer).getByLabelText('Disciplina')).toHaveValue('s2');
    expect(within(drawer).getByLabelText('Início')).toHaveValue('20:00');
    expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Nova sessão' })).not.toBeInTheDocument();
    });
  });
});
