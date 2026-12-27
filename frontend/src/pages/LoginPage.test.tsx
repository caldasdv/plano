import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installFetchMock } from '../test/fetchMock';
import {
  HEALTH_GOOGLE,
  HEALTH_LOCAL_AUTH,
  baseApiHandler,
  makeSession,
  makeUser,
} from '../test/fixtures';
import { renderApp } from '../test/renderApp';

describe('LoginPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete (window as unknown as { google?: unknown }).google;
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

  it('descarta token residual no modo local e não envia Authorization nas chamadas seguintes', async () => {
    const localUser = makeUser({ name: 'Estudante Local' });
    const base = baseApiHandler({ health: HEALTH_LOCAL_AUTH, user: localUser, sessions: [] });
    const { calls } = installFetchMock((request) => {
      if (request.path === '/api/v1/me' && request.method === 'GET') {
        if (request.headers.authorization) {
          return { status: 401, body: { detail: 'Token inválido ou expirado.' } };
        }
        return { body: localUser };
      }
      return base(request);
    });

    renderApp('/disciplinas', { token: 'token-residual' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Disciplinas' })
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Banco de Dados' })).toBeInTheDocument();
    await waitFor(() => {
      expect(calls.some((call) => call.path === '/api/v1/sessions')).toBe(true);
      expect(calls.some((call) => call.path === '/api/v1/subjects')).toBe(true);
    });

    expect(sessionStorage.getItem('plano.google.id_token')).toBeNull();
    expect(sessionStorage.getItem('plano.local_logged_out')).toBeNull();

    const meCalls = calls.filter((call) => call.method === 'GET' && call.path === '/api/v1/me');
    expect(meCalls.length).toBeGreaterThanOrEqual(2);
    expect(meCalls[0].headers.authorization).toBe('Bearer token-residual');
    expect(meCalls[1].headers.authorization).toBeUndefined();

    const afterFallback = calls.filter(
      (call) =>
        call.path === '/api/v1/me' && call !== meCalls[0]
          ? true
          : ['/api/v1/sessions', '/api/v1/subjects'].includes(call.path) ||
            call.path.endsWith('/topics')
    );
    expect(afterFallback.length).toBeGreaterThan(0);
    for (const call of afterFallback) {
      expect(call.headers.authorization).toBeUndefined();
    }
  });

  it('em 401 limpa o cache do TanStack Query, redireciona ao login e exibe Reconectar sessão local', async () => {
    const base = baseApiHandler({
      health: HEALTH_LOCAL_AUTH,
      user: makeUser({ name: 'Estudante Local' }),
      sessions: [makeSession({ id: 's1' })],
    });
    installFetchMock((request) => {
      if (request.path === '/api/v1/sessions/s1/complete' && request.method === 'POST') {
        return { status: 401, body: { detail: 'Sessão expirada.' } };
      }
      return base(request);
    });
    const { queryClient } = renderApp('/hoje');

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    expect(await screen.findByText('Estudante Local')).toBeInTheDocument();
    await waitFor(() => {
      expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);
    });

    await userEvent.click(screen.getByRole('button', { name: /Concluir sessão/ }));

    expect(await screen.findByRole('heading', { name: 'Entrar no Plano' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reconectar sessão local' })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    });
    expect(sessionStorage.getItem('plano.local_logged_out')).toBe('1');
    expect(sessionStorage.getItem('plano.google.id_token')).toBeNull();
  });

  it('não grava logout local quando o login Google falha com 401 em modo local_auth', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-teste');
    let googleCallback: ((response: { credential?: string }) => void) | undefined;
    const initialize = vi.fn((config: { callback: (response: { credential?: string }) => void }) => {
      googleCallback = config.callback;
    });
    const prompt = vi.fn(() => {
      googleCallback?.({ credential: 'token-invalido' });
    });
    window.google = {
      accounts: { id: { initialize, prompt } },
    } as unknown as typeof window.google;

    const base = baseApiHandler({
      health: HEALTH_LOCAL_AUTH,
      user: makeUser(),
      sessions: [],
    });
    installFetchMock((request) => {
      if (request.path === '/api/v1/me' && request.method === 'GET') {
        if (request.headers.authorization) {
          return { status: 401, body: { detail: 'Token Google inválido.' } };
        }
        // Mantém a tela de login sem sessão local ativa.
        return { status: 500, body: { detail: 'Falha temporária.' } };
      }
      return base(request);
    });

    renderApp('/login');
    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    expect(sessionStorage.getItem('plano.local_logged_out')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /Continuar com Google/ }));

    expect(await screen.findByText('Token Google inválido.')).toBeInTheDocument();
    expect(sessionStorage.getItem('plano.local_logged_out')).toBeNull();
    expect(sessionStorage.getItem('plano.google.id_token')).toBeNull();
  });

  it('limpa o cache antes de aplicar o novo usuário no login Google', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-teste');
    let googleCallback: ((response: { credential?: string }) => void) | undefined;
    const initialize = vi.fn((config: { callback: (response: { credential?: string }) => void }) => {
      googleCallback = config.callback;
    });
    const prompt = vi.fn(() => {
      googleCallback?.({ credential: 'novo-token' });
    });
    window.google = {
      accounts: { id: { initialize, prompt } },
    } as unknown as typeof window.google;

    const userB = makeUser({ id: 'u2', name: 'Estudante B', email: 'b@exemplo.test' });
    const base = baseApiHandler({ health: HEALTH_GOOGLE, user: userB, sessions: [] });
    const { calls } = installFetchMock((request) => base(request));
    const { queryClient } = renderApp('/login');

    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    queryClient.setQueryData(['stale-user-a'], { id: 'u1' });
    expect(queryClient.getQueryData(['stale-user-a'])).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: /Continuar com Google/ }));

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    expect(screen.getByText('Estudante B')).toBeInTheDocument();
    await waitFor(() => {
      expect(queryClient.getQueryData(['stale-user-a'])).toBeUndefined();
    });
    const meCall = calls.find((call) => call.method === 'GET' && call.path === '/api/v1/me');
    expect(meCall?.headers.authorization).toBe('Bearer novo-token');
  });

  it('sem VITE_GOOGLE_CLIENT_ID exibe aviso inline ao clicar e mantém zero UI demo/mock', async () => {
    installFetchMock(baseApiHandler({ health: HEALTH_GOOGLE, user: makeUser() }));
    renderApp('/login');

    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    await userEvent.click(screen.getByRole('button', { name: /Continuar com Google/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Login com Google indisponível: configure VITE_GOOGLE_CLIENT_ID no frontend.'
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'Continuar com Google',
    ]);
    expect(screen.queryByText('Estudante Teste')).not.toBeInTheDocument();
    expect(screen.queryByText('estudante@exemplo.test')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reconectar sessão local' })).not.toBeInTheDocument();
  });

  it('com VITE_GOOGLE_CLIENT_ID renderiza o botão oficial e autentica a credencial recebida', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-teste');
    let googleCallback: ((response: { credential?: string }) => void) | undefined;
    const initialize = vi.fn((config: { callback: (response: { credential?: string }) => void }) => {
      googleCallback = config.callback;
    });
    const renderButton = vi.fn();
    window.google = {
      accounts: { id: { initialize, prompt: vi.fn(), renderButton } },
    } as unknown as typeof window.google;

    const googleUser = makeUser({ name: 'Estudante Google' });
    const base = baseApiHandler({ health: HEALTH_GOOGLE, user: googleUser, sessions: [] });
    const { calls } = installFetchMock((request) => base(request));
    renderApp('/login');

    await screen.findByRole('heading', { name: 'Entrar no Plano' });
    await waitFor(() => expect(renderButton).toHaveBeenCalled());
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: 'client-teste',
        auto_select: false,
        ux_mode: 'popup',
      })
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Continuar com Google/ })).not.toBeInTheDocument();
    });

    await act(async () => {
      googleCallback?.({ credential: 'token-oficial' });
    });

    expect(
      await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite)\.$/ })
    ).toBeInTheDocument();
    expect(screen.getByText('Estudante Google')).toBeInTheDocument();
    const meCall = calls.find((call) => call.method === 'GET' && call.path === '/api/v1/me');
    expect(meCall?.headers.authorization).toBe('Bearer token-oficial');
  });
});
