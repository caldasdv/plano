import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import { baseApiHandler, makeUser } from '../test/fixtures';
import { renderApp } from '../test/renderApp';

describe('AppShell', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('alterna o tema escuro com PATCH /api/v1/me/dark-mode e atualiza data-theme', async () => {
    const user = makeUser({ dark_mode: false });
    const base = baseApiHandler({ user });
    const { calls } = installFetchMock((request) => {
      if (request.path === '/api/v1/me/dark-mode' && request.method === 'PATCH') {
        user.dark_mode = Boolean(request.body.enabled);
        return { body: { ...user } };
      }
      return base(request);
    });

    renderApp('/hoje', { token: 'token-teste' });
    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });

    expect(screen.getByRole('link', { name: 'Hoje' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Semana' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Progresso' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Disciplinas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar ou adicionar' })).toBeInTheDocument();

    const themeSwitch = screen.getByRole('switch', { name: 'Tema escuro' });
    expect(themeSwitch).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.dataset.theme).toBe('light');

    await userEvent.click(themeSwitch);

    await waitFor(() => {
      expect(
        calls.some(
          (call) => call.method === 'PATCH' && call.path === '/api/v1/me/dark-mode'
        )
      ).toBe(true);
    });
    const patchCall = calls.find(
      (call) => call.method === 'PATCH' && call.path === '/api/v1/me/dark-mode'
    )!;
    expect(patchCall.body).toEqual({ enabled: true });

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(screen.getByRole('switch', { name: 'Tema escuro' })).toHaveAttribute(
        'aria-checked',
        'true'
      );
    });
  });

  it('fecha o menu de período com Escape e devolve o foco ao botão gatilho', async () => {
    installFetchMock(baseApiHandler({ user: makeUser() }));
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    const trigger = screen.getByRole('button', { name: 'Selecionar período acadêmico' });

    await userEvent.click(trigger);
    expect(screen.getByRole('menu', { name: 'Períodos acadêmicos' })).toBeInTheDocument();

    screen.getByRole('button', { name: 'Novo período' }).focus();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('menu', { name: 'Períodos acadêmicos' })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('fecha apenas o CommandPalette com Escape quando aberto sobre o SessionDrawer', async () => {
    installFetchMock(baseApiHandler({ user: makeUser() }));
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    await user.click(screen.getAllByRole('button', { name: 'Nova sessão' })[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Nova sessão' });
    expect(drawer).toBeInTheDocument();

    const subjectInput = screen.getByLabelText('Assunto');
    await user.type(subjectInput, 'Revisar cálculo');
    expect(subjectInput).toHaveFocus();

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Busca global' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Nova sessão' })).toBeInTheDocument();
    expect(screen.getByLabelText('Assunto')).toHaveValue('Revisar cálculo');
    expect(screen.getByLabelText('Assunto')).toHaveFocus();
  });

  it('mantém o menu de período aberto quando Escape fecha apenas o CommandPalette', async () => {
    installFetchMock(baseApiHandler({ user: makeUser() }));
    const user = userEvent.setup();
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    const trigger = screen.getByRole('button', { name: 'Selecionar período acadêmico' });
    await user.click(trigger);
    expect(screen.getByRole('menu', { name: 'Períodos acadêmicos' })).toBeInTheDocument();

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Busca global' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Busca global' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('menu', { name: 'Períodos acadêmicos' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'Períodos acadêmicos' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('faz logout limpando o token e volta para o login', async () => {
    installFetchMock(baseApiHandler({ user: makeUser() }));
    renderApp('/hoje', { token: 'token-teste' });

    await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ });
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { name: 'Entrar no Plano' })).toBeInTheDocument();
    expect(sessionStorage.getItem('plano.google.id_token')).toBeNull();
  });
});
