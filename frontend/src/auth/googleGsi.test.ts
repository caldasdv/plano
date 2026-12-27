import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadGoogleIdentityServices } from './googleGsi';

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
});
