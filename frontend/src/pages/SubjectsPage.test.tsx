import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  EVALUATIONS,
  LEGACY_SUBJECTS,
  MEETINGS,
  SUBJECTS,
  TOPICS,
  baseApiHandler,
  makeSession,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import { toISODate } from '../utils/dates';
import type { ClassMeeting, Evaluation, StudySession, Subject, Topic } from '../api/types';

function setup() {
  const subjects: Subject[] = SUBJECTS.map((subject) => ({ ...subject }));
  const legacy: Subject[] = LEGACY_SUBJECTS.map((subject) => ({ ...subject }));
  const topics: Topic[] = TOPICS.map((topic) => ({ ...topic }));
  const meetings: ClassMeeting[] = MEETINGS.map((meeting) => ({ ...meeting }));
  const evaluations: Evaluation[] = EVALUATIONS.map((evaluation) => ({ ...evaluation }));
  const sessions: StudySession[] = [
    makeSession({
      id: 'subj-sess-1',
      topic: 'Revisar índices',
      study_date: toISODate(new Date()),
      study_time: '18:00',
      duration: 45,
      status: 'Pendente',
      effective_status: 'Pendente',
    }),
  ];

  const base = baseApiHandler({
    subjects,
    legacy,
    meetings,
    evaluations,
    sessions,
    user: makeUser(),
  });

  const { calls } = installFetchMock((request) => {
    if (request.path === '/api/v1/subjects/s1/topics' && request.method === 'GET') {
      return { body: topics };
    }
    if (request.path === '/api/v1/subjects/s1/topics' && request.method === 'POST') {
      const created: Topic = {
        id: `t-new-${topics.length + 1}`,
        academic_period_id: 'p1',
        subject_id: 's1',
        parent_id: request.body.parent_id,
        title: request.body.title,
        status: request.body.status,
        difficulty: request.body.difficulty,
        planned_minutes: 0,
        completed_minutes: 0,
        session_count: 0,
        progress: 0,
      };
      return { status: 201, body: created };
    }
    if (request.path.endsWith('/topics') && request.method === 'GET') {
      return { body: [] };
    }
    if (request.path === '/api/v1/subjects/s1' && request.method === 'PUT') {
      Object.assign(subjects[0], request.body);
      return { body: subjects[0] };
    }
    if (
      request.path === '/api/v1/subjects/s9/assign-period' &&
      request.method === 'POST'
    ) {
      const index = legacy.findIndex((subject) => subject.id === 's9');
      const removed = index >= 0 ? legacy.splice(index, 1)[0] : null;
      return {
        body: { ...(removed ?? LEGACY_SUBJECTS[0]), academic_period_id: request.body.academic_period_id },
      };
    }
    if (
      request.path === '/api/v1/sessions/subj-sess-1/complete' &&
      request.method === 'POST'
    ) {
      sessions[0].status = 'Concluída';
      sessions[0].effective_status = 'Concluída';
      return { body: sessions[0] };
    }
    return base(request);
  });

  return { calls, subjects, legacy, topics, meetings, evaluations, sessions };
}

describe('SubjectsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra a árvore de conteúdos somente leitura, cria conteúdos e troca de abas', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/disciplinas', { token: 'token-teste' });

    expect(await screen.findByRole('heading', { name: 'Disciplinas' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Banco de Dados' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          /2 disciplinas no período atual/.test(element.textContent ?? '')
      )
    ).toBeInTheDocument();
    let panel = await screen.findByRole('tabpanel');
    await waitFor(() => {
      expect(within(panel).getByText('Fundamentos')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Conteúdos\s+2/ })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Horários\s+1/ })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Avaliações\s+2/ })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Sessões\s+1/ })).toBeInTheDocument();
    });
    expect(within(panel).getByText('Modelagem')).toBeInTheDocument();
    expect(within(panel).getByText('Em andamento')).toBeInTheDocument();
    expect(within(panel).getByText('Masterizado')).toBeInTheDocument();
    expect(within(panel).getByText('Dificuldade Média')).toBeInTheDocument();
    expect(within(panel).getByText('Dificuldade Alta')).toBeInTheDocument();
    expect(
      within(panel).getByText('Edição e exclusão de conteúdos serão disponibilizadas em breve.')
    ).toBeInTheDocument();

    expect(
      within(panel).queryByRole('button', { name: /Editar|Excluir|Arrastar|Duplicar/i })
    ).not.toBeInTheDocument();
    expect(within(panel).queryByRole('combobox')).not.toBeInTheDocument();

    // Cria um subtópico vinculado a Fundamentos.
    await user.click(within(panel).getByRole('button', { name: 'Adicionar conteúdo' }));
    let dialog = await screen.findByRole('dialog', { name: 'Adicionar conteúdo' });
    await user.type(within(dialog).getByLabelText('Título'), 'Transações');
    await user.selectOptions(within(dialog).getByLabelText('Tópico pai (opcional)'), 't1');
    await user.selectOptions(within(dialog).getByLabelText('Status'), 'IN_PROGRESS');
    await user.selectOptions(within(dialog).getByLabelText('Dificuldade'), 'HIGH');
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar conteúdo' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Adicionar conteúdo' })).not.toBeInTheDocument();
    });
    const topicPosts = calls.filter(
      (call) => call.method === 'POST' && call.path === '/api/v1/subjects/s1/topics'
    );
    expect(topicPosts).toHaveLength(1);
    expect(topicPosts[0].body).toEqual({
      title: 'Transações',
      parent_id: 't1',
      status: 'IN_PROGRESS',
      difficulty: 'HIGH',
    });

    // Cria um tópico raiz: parent_id deve ser null, não string vazia.
    panel = screen.getByRole('tabpanel');
    await user.click(within(panel).getByRole('button', { name: 'Adicionar conteúdo' }));
    dialog = await screen.findByRole('dialog', { name: 'Adicionar conteúdo' });
    await user.type(within(dialog).getByLabelText('Título'), 'Nova raiz');
    await user.click(within(dialog).getByRole('button', { name: 'Adicionar conteúdo' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Adicionar conteúdo' })).not.toBeInTheDocument();
    });
    const rootPost = calls.filter(
      (call) => call.method === 'POST' && call.path === '/api/v1/subjects/s1/topics'
    )[1];
    expect(rootPost.body).toEqual({
      title: 'Nova raiz',
      parent_id: null,
      status: 'NOT_STARTED',
      difficulty: 'MEDIUM',
    });

    // Aba Horários.
    await user.click(screen.getByRole('tab', { name: /Horários\s+1/ }));
    panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Segunda-feira')).toBeInTheDocument();
    expect(within(panel).getByText('19:00–20:40')).toBeInTheDocument();
    expect(within(panel).getByText('Sala 204')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Editar' }));
    const meetingDialog = await screen.findByRole('dialog', { name: 'Editar aula' });
    expect(within(meetingDialog).getByLabelText('Início')).toHaveValue('19:00');
    await user.click(within(meetingDialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar aula' })).not.toBeInTheDocument();
    });

    // Aba Avaliações: somente leitura.
    await user.click(screen.getByRole('tab', { name: /Avaliações\s+2/ }));
    panel = screen.getByRole('tabpanel');
    await waitFor(() => {
      expect(within(panel).getByText('Prova 1')).toBeInTheDocument();
    });
    expect(within(panel).getByText('Trabalho 1')).toBeInTheDocument();
    expect(within(panel).getByText('8,0 / 10,0')).toBeInTheDocument();
    expect(within(panel).getByText('6,0 / 10,0')).toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: /Editar|Excluir|Remover/i })
    ).not.toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Adicionar avaliação' }));
    const evaluationDialog = await screen.findByRole('dialog', {
      name: 'Adicionar avaliação',
    });
    expect(within(evaluationDialog).getByLabelText('Disciplina')).toHaveValue('s1');
    await user.click(within(evaluationDialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Adicionar avaliação' })).not.toBeInTheDocument();
    });

    // Aba Sessões.
    await user.click(screen.getByRole('tab', { name: /Sessões\s+1/ }));
    panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Revisar índices')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.method === 'POST' &&
            call.path === '/api/v1/sessions/subj-sess-1/complete'
        )
      ).toBe(true);
    });
  });

  it('edita a disciplina sem oferecer exclusão ou arquivamento', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/disciplinas', { token: 'token-teste' });

    await screen.findByRole('heading', { level: 2, name: 'Banco de Dados' });
    const countGets = (path: string) =>
      calls.filter((call) => call.method === 'GET' && call.path === path).length;
    const getCountsBefore = {
      sessions: countGets('/api/v1/sessions'),
      meetings: countGets('/api/v1/class-meetings'),
      evaluations: countGets('/api/v1/evaluations'),
      topics: countGets('/api/v1/subjects/s1/topics'),
    };
    await user.click(screen.getByRole('button', { name: 'Editar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Editar disciplina' });
    const nameInput = within(dialog).getByLabelText('Nome da disciplina');
    expect(nameInput).toHaveValue('Banco de Dados');
    expect(
      within(dialog).queryByRole('button', { name: /Excluir|Remover|Arquivar/i })
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Excluir|Arquivar/i)).not.toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, 'Banco de Dados II');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Editar disciplina' })).not.toBeInTheDocument();
    });
    const putCall = calls.find(
      (call) => call.method === 'PUT' && call.path === '/api/v1/subjects/s1'
    );
    expect(putCall).toBeDefined();
    expect(putCall?.body).toEqual({ name: 'Banco de Dados II', color: '#0474C4' });
    expect(await screen.findByText('Disciplina atualizada')).toBeInTheDocument();

    await waitFor(() => {
      expect(countGets('/api/v1/sessions')).toBeGreaterThan(getCountsBefore.sessions);
      expect(countGets('/api/v1/class-meetings')).toBeGreaterThan(getCountsBefore.meetings);
      expect(countGets('/api/v1/evaluations')).toBeGreaterThan(getCountsBefore.evaluations);
      expect(countGets('/api/v1/subjects/s1/topics')).toBeGreaterThan(getCountsBefore.topics);
    });
  });

  it('vincula disciplina legada ao período atual', async () => {
    const { calls } = setup();
    const user = userEvent.setup();
    renderApp('/disciplinas', { token: 'token-teste' });

    await screen.findByText('1 disciplina sem período acadêmico');
    expect(screen.getByText('Física Antiga')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Vincular Física Antiga ao período atual' })
    );

    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.method === 'POST' && call.path === '/api/v1/subjects/s9/assign-period'
        )
      ).toBe(true);
    });
    const assignCall = calls.find(
      (call) => call.method === 'POST' && call.path === '/api/v1/subjects/s9/assign-period'
    );
    expect(assignCall?.body).toEqual({ academic_period_id: 'p1' });
    await waitFor(() => {
      expect(
        screen.queryByText('1 disciplina sem período acadêmico')
      ).not.toBeInTheDocument();
    });
  });
});
