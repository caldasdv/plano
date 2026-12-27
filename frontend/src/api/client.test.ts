import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiRequest,
  clearAuthToken,
  formatApiErrorDetail,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from './client';
import { installFetchMock } from '../test/fetchMock';

describe('apiClient', () => {
  beforeEach(() => {
    sessionStorage.clear();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setUnauthorizedHandler(null);
    sessionStorage.clear();
  });

  it('envia Authorization Bearer e corpo JSON quando há token', async () => {
    setAuthToken('token-123');
    const { calls } = installFetchMock((request) => {
      if (request.path === '/api/v1/sessions' && request.method === 'POST') {
        return { status: 201, body: { id: 'sess-1' } };
      }
      return undefined;
    });

    const result = await apiRequest<{ id: string }>('/api/v1/sessions', {
      method: 'POST',
      body: { topic: 'Estudar joins' },
    });

    expect(result).toEqual({ id: 'sess-1' });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.authorization).toBe('Bearer token-123');
    expect(calls[0].headers['content-type']).toBe('application/json');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toEqual({ topic: 'Estudar joins' });
  });

  it('não envia Authorization quando auth é false', async () => {
    setAuthToken('token-123');
    const { calls } = installFetchMock(() => ({ body: { status: 'ok' } }));
    await apiRequest('/health', { auth: false });
    expect(calls[0].headers.authorization).toBeUndefined();
  });

  it('limpa o token e chama o callback em 401 autenticado', async () => {
    setAuthToken('token-expirado');
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    installFetchMock(() => ({
      status: 401,
      body: { detail: 'Token inválido ou expirado.' },
    }));

    await expect(apiRequest('/api/v1/me')).rejects.toMatchObject({
      status: 401,
      message: 'Token inválido ou expirado.',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(getAuthToken()).toBeNull();
  });

  it('não dispara o callback de 401 quando a chamada não é autenticada', async () => {
    setAuthToken('token-local');
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    installFetchMock(() => ({ status: 401, body: { detail: 'Autenticação obrigatória.' } }));

    await expect(apiRequest('/api/v1/me', { auth: false })).rejects.toMatchObject({
      status: 401,
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getAuthToken()).toBe('token-local');
  });

  it('expõe detail string da API como mensagem amigável', async () => {
    installFetchMock(() => ({
      status: 409,
      body: { detail: 'Esse horário conflita com outra sessão pendente.' },
    }));

    await expect(apiRequest('/api/v1/sessions', { method: 'POST', body: {} })).rejects.toEqual(
      expect.objectContaining({
        name: 'ApiError',
        status: 409,
        message: 'Esse horário conflita com outra sessão pendente.',
      })
    );
  });

  it('converte lista de erros Pydantic em mensagem amigável', async () => {
    installFetchMock(() => ({
      status: 422,
      body: {
        detail: [
          {
            loc: ['body', 'score'],
            msg: 'Input should be greater than or equal to 0',
            type: 'greater_than_equal',
          },
          { loc: ['body', 'title'], msg: 'Field required', type: 'missing' },
        ],
      },
    }));

    let caught: unknown;
    try {
      await apiRequest('/api/v1/evaluations', { method: 'POST', body: {} });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(422);
    expect(apiError.message).toContain('Dados inválidos');
    expect(apiError.message).toContain('score: deve ser maior ou igual a 0');
    expect(apiError.message).toContain('title: é obrigatório');
  });

  it('usa fallback amigável quando a API não informa detail', async () => {
    installFetchMock(() => ({ status: 503, body: {} }));
    await expect(apiRequest('/api/v1/me')).rejects.toMatchObject({
      status: 503,
      message: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
    });
    expect(formatApiErrorDetail(undefined, 404)).toBe(
      'O item não foi encontrado ou não está mais disponível.'
    );
  });

  it('retorna undefined em respostas 204', async () => {
    installFetchMock((request) => {
      if (request.method === 'DELETE') return { status: 204 };
      return undefined;
    });
    await expect(
      apiRequest<void>('/api/v1/sessions/sess-1', { method: 'DELETE' })
    ).resolves.toBeUndefined();
  });

  it('transforma falha de rede em ApiError com status 0', async () => {
    clearAuthToken();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    await expect(apiRequest('/health', { auth: false })).rejects.toMatchObject({
      status: 0,
      message: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
    });
  });
});
