import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  HEALTH_GOOGLE,
  HEALTH_LOCAL_AUTH,
  baseApiHandler,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';

describe('LoginPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra apenas login com Google, sem campos de senha ou dados fixos', async () => {
    installFetchMock(baseApiHandler({ health: HEALTH_GOOGLE, user: makeUser() }));
    const { container } = renderApp('/login');

    await screen.findByRole('heading', { name: 'Entrar no Plano' });

    expect(
      screen.getByRole('heading', { level: 1, name: /Seu semestre,\s*no seu ritmo\./ })
    ).toBeInTheDocument();
    expect(screen.getByText('Próximo passo claro')).toBeInTheDocument();
    expect(screen.getByText('Semana sem conflito')).toBeInTheDocument();
    expect(screen.getByText('Progresso explicável')).toBeInTheDocument();
    expect(screen.getByText('Autenticação segura via Google OIDC.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continuar com Google/ })).toBeInTheDocument();

    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(screen.getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'Continuar com Google',
    ]);
    expect(screen.queryByText('Estudante Teste')).not.toBeInTheDocument();
    expect(screen.queryByText('estudante@exemplo.test')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reconectar sessão local' })).not.toBeInTheDocument();
  });

  it('conecta automaticamente quando local_auth é true e não houve logout explícito', async () => {
    const { calls } = installFetchMock(
      baseApiHandler({ health: HEALTH_LOCAL_AUTH, user: makeUser({ name: 'Estudante Local' }) })
    );
    renderApp('/login');

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    expect(screen.getByText('Estudante Local')).toBeInTheDocument();

    const meCalls = calls.filter((call) => call.path === '/api/v1/me' && call.method === 'GET');
    expect(meCalls.length).toBeGreaterThanOrEqual(1);
    expect(meCalls[0].headers.authorization).toBeUndefined();
  });

  it('após Sair no modo local, exibe login Google e permite reconectar a sessão local', async () => {
    const { calls } = installFetchMock(
      baseApiHandler({ health: HEALTH_LOCAL_AUTH, user: makeUser({ name: 'Estudante Local' }) })
    );
    renderApp('/login', { localLoggedOut: true });

    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    expect(screen.queryByText('Estudante Local')).not.toBeInTheDocument();
    expect(
      calls.filter((call) => call.path === '/api/v1/me' && call.method === 'GET')
    ).toHaveLength(0);

    const reconnect = screen.getByRole('button', { name: 'Reconectar sessão local' });
    await userEvent.click(reconnect);

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    const meCalls = calls.filter((call) => call.path === '/api/v1/me' && call.method === 'GET');
    expect(meCalls).toHaveLength(1);
    expect(meCalls[0].headers.authorization).toBeUndefined();
    expect(sessionStorage.getItem('plano.local_logged_out')).toBeNull();
  });

  it('não exibe reconectar sessão local quando local_auth é false', async () => {
    const { calls } = installFetchMock(baseApiHandler({ health: HEALTH_GOOGLE }));
    renderApp('/login', { localLoggedOut: true });

    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    await waitFor(() => expect(calls.some((call) => call.path === '/health')).toBe(true));
    expect(screen.queryByRole('button', { name: 'Reconectar sessão local' })).not.toBeInTheDocument();
    expect(calls.some((call) => call.path === '/api/v1/me')).toBe(false);
  });
});
