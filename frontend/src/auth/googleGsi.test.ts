import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadGoogleIdentityServices,
  renderGoogleSignInButton,
  requestGoogleCredential,
} from './googleGsi';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

function findScript(): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
}

describe('googleGsi', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll(`script[src="${GIS_SCRIPT_SRC}"]`).forEach((node) => node.remove());
    delete (window as unknown as { google?: unknown }).google;
  });

  it('remove o script que falhou e permite tentar novamente', async () => {
    const firstPromise = loadGoogleIdentityServices();
    const firstExpectation = expect(firstPromise).rejects.toThrow(
      'Não foi possível carregar o login do Google. Tente novamente.'
    );
    const firstScript = findScript();
    expect(firstScript).not.toBeNull();

    firstScript!.dispatchEvent(new Event('error'));
    await firstExpectation;
    expect(findScript()).toBeNull();

    const secondPromise = loadGoogleIdentityServices();
    const retryScript = findScript();
    expect(retryScript).not.toBeNull();
    expect(retryScript).not.toBe(firstScript);

    window.google = {
      accounts: {
        id: {
          initialize: () => {},
          prompt: () => {},
        },
      },
    } as unknown as typeof window.google;
    retryScript!.dispatchEvent(new Event('load'));
    await expect(secondPromise).resolves.toBeUndefined();
  });

  it('desiste após timeout curto e remove o script pendente', async () => {
    vi.useFakeTimers();
    const pending = loadGoogleIdentityServices();
    const expectation = expect(pending).rejects.toThrow(
      'Tempo esgotado ao carregar o login do Google. Tente novamente.'
    );
    expect(findScript()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(8000);
    await expectation;
    expect(findScript()).toBeNull();
  });

  it('renderiza o botão oficial no tema claro e dispara a credencial', async () => {
    let callback: ((response: { credential?: string }) => void) | undefined;
    const initialize = vi.fn(
      (config: { callback: (response: { credential?: string }) => void }) => {
        callback = config.callback;
      }
    );
    const renderButton = vi.fn();
    window.google = {
      accounts: { id: { initialize, prompt: vi.fn(), renderButton } },
    } as unknown as typeof window.google;

    const container = document.createElement('div');
    const previousChild = document.createElement('span');
    container.appendChild(previousChild);
    const onCredential = vi.fn();
    const onError = vi.fn();

    await renderGoogleSignInButton({
      container,
      clientId: 'client-teste',
      theme: 'light',
      width: 320,
      onCredential,
      onError,
    });

    expect(container.contains(previousChild)).toBe(false);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: 'client-teste',
        auto_select: false,
        ux_mode: 'popup',
      })
    );
    expect(renderButton).toHaveBeenCalledWith(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: 320,
      locale: 'pt-BR',
    });

    callback?.({ credential: 'credencial-google' });
    expect(onCredential).toHaveBeenCalledWith('credencial-google');
    expect(onError).not.toHaveBeenCalled();
  });

  it('renderiza o botão oficial no tema escuro com largura limitada a 220..400', async () => {
    const initialize = vi.fn();
    const renderButton = vi.fn();
    window.google = {
      accounts: { id: { initialize, prompt: vi.fn(), renderButton } },
    } as unknown as typeof window.google;

    const container = document.createElement('div');
    const baseOptions = {
      container,
      clientId: 'client-teste',
      theme: 'dark' as const,
      onCredential: vi.fn(),
      onError: vi.fn(),
    };

    await renderGoogleSignInButton({ ...baseOptions, width: 120 });
    expect(renderButton).toHaveBeenLastCalledWith(
      container,
      expect.objectContaining({ theme: 'filled_black', width: 220 })
    );

    await renderGoogleSignInButton({ ...baseOptions, width: 900 });
    expect(renderButton).toHaveBeenLastCalledWith(
      container,
      expect.objectContaining({ theme: 'filled_black', width: 400 })
    );
  });

  it('informa erro amigável quando a credencial vem vazia', async () => {
    let callback: ((response: { credential?: string }) => void) | undefined;
    const initialize = vi.fn(
      (config: { callback: (response: { credential?: string }) => void }) => {
        callback = config.callback;
      }
    );
    const renderButton = vi.fn();
    window.google = {
      accounts: { id: { initialize, prompt: vi.fn(), renderButton } },
    } as unknown as typeof window.google;

    const onCredential = vi.fn();
    const onError = vi.fn();
    await renderGoogleSignInButton({
      container: document.createElement('div'),
      clientId: 'client-teste',
      theme: 'light',
      onCredential,
      onError,
    });

    callback?.({});

    expect(onCredential).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      new Error('Não foi possível concluir o login com Google. Tente novamente.')
    );
  });

  it('informa erro amigável quando renderButton não existe', async () => {
    window.google = {
      accounts: { id: { initialize: vi.fn(), prompt: vi.fn() } },
    } as unknown as typeof window.google;

    await expect(
      renderGoogleSignInButton({
        container: document.createElement('div'),
        clientId: 'client-teste',
        theme: 'light',
        onCredential: vi.fn(),
        onError: vi.fn(),
      })
    ).rejects.toThrow('Não foi possível carregar o botão de login do Google. Tente novamente.');
  });

  it('inclui o motivo de origem não registrada quando o One Tap não é exibido', async () => {
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          prompt: vi.fn((listener?: (notification: unknown) => void) => {
            listener?.({
              isNotDisplayed: () => true,
              getNotDisplayedReason: () => 'unregistered_origin',
            });
          }),
          renderButton: vi.fn(),
        },
      },
    } as unknown as typeof window.google;

    await expect(requestGoogleCredential('client-teste')).rejects.toThrow(
      /Origens JavaScript autorizadas/
    );
  });
});
