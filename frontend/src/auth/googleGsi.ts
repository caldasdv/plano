interface GoogleCredentialResponse {
  credential?: string;
}

interface GooglePromptNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getNotDisplayedReason?: () => string;
}

export interface GoogleButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  width?: number;
  locale?: string;
}

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: 'popup' | 'redirect';
  }): void;
  prompt(momentListener?: (notification: GooglePromptNotification) => void): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GIS_LOAD_TIMEOUT_MS = 8000;
let loaderPromise: Promise<void> | null = null;

function gisLoadError(message = 'Não foi possível carregar o login do Google. Tente novamente.') {
  return new Error(message);
}

export function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Login com Google disponível apenas no navegador.'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (!loaderPromise) {
    loaderPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${GIS_SCRIPT_SRC}"]`
      );
      const script = existing ?? document.createElement('script');
      if (!existing) {
        script.src = GIS_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }

      let settled = false;
      let timeoutId: number | undefined;

      const cleanup = () => {
        if (timeoutId !== undefined) {
          window.clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        script.removeEventListener('load', handleLoad);
        script.removeEventListener('error', handleError);
      };

      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        loaderPromise = null;
        script.remove();
        reject(error);
      };

      function handleLoad() {
        if (settled) return;
        if (!window.google?.accounts?.id) {
          fail(gisLoadError());
          return;
        }
        settled = true;
        cleanup();
        loaderPromise = null;
        resolve();
      }

      function handleError() {
        fail(gisLoadError());
      }

      script.addEventListener('load', handleLoad, { once: true });
      script.addEventListener('error', handleError, { once: true });
      timeoutId = window.setTimeout(() => {
        fail(gisLoadError('Tempo esgotado ao carregar o login do Google. Tente novamente.'));
      }, GIS_LOAD_TIMEOUT_MS);
    });
  }
  return loaderPromise;
}

export async function renderGoogleSignInButton(options: {
  container: HTMLElement;
  clientId: string;
  theme: 'light' | 'dark';
  width?: number;
  onCredential: (credential: string) => void;
  onError: (error: Error) => void;
}): Promise<void> {
  if (!options.clientId) {
    throw new Error('Login com Google não configurado neste ambiente.');
  }
  await loadGoogleIdentityServices();
  const googleId = window.google?.accounts?.id;
  if (!googleId?.renderButton) {
    throw new Error('Não foi possível carregar o botão de login do Google. Tente novamente.');
  }
  googleId.initialize({
    client_id: options.clientId,
    auto_select: false,
    ux_mode: 'popup',
    callback: (response) => {
      if (response.credential) {
        options.onCredential(response.credential);
      } else {
        options.onError(new Error('Não foi possível concluir o login com Google. Tente novamente.'));
      }
    },
  });
  options.container.replaceChildren();
  googleId.renderButton(options.container, {
    type: 'standard',
    theme: options.theme === 'dark' ? 'filled_black' : 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    width: Math.min(Math.max(Math.round(options.width ?? 400), 220), 400),
    locale: 'pt-BR',
  });
}

function notDisplayedErrorMessage(notification: GooglePromptNotification): string {
  const base =
    'Não foi possível abrir a janela de login do Google. Verifique o bloqueador de pop-ups e tente novamente.';
  let reason: string | undefined;
  try {
    reason = notification.getNotDisplayedReason?.();
  } catch {
    reason = undefined;
  }
  if (!reason) return base;
  if (/origin/i.test(reason)) {
    return `${base} Verifique se a origem atual está cadastrada em Origens JavaScript autorizadas no Google Cloud (motivo: ${reason}).`;
  }
  return `${base} (motivo: ${reason})`;
}

export async function requestGoogleCredential(clientId: string): Promise<string> {
  if (!clientId) {
    throw new Error('Login com Google não configurado neste ambiente.');
  }
  await loadGoogleIdentityServices();
  const googleId = window.google?.accounts?.id;
  if (!googleId) {
    throw new Error('Não foi possível carregar o login do Google. Tente novamente.');
  }
  return new Promise<string>((resolve, reject) => {
    try {
      googleId.initialize({
        client_id: clientId,
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: 'popup',
        callback: (response) => {
          if (response.credential) {
            resolve(response.credential);
          } else {
            reject(new Error('Não foi possível concluir o login com Google. Tente novamente.'));
          }
        },
      });
      googleId.prompt((notification) => {
        if (notification?.isNotDisplayed?.()) {
          reject(new Error(notDisplayedErrorMessage(notification)));
          return;
        }
        if (notification?.isSkippedMoment?.() || notification?.isDismissedMoment?.()) {
          reject(
            new Error(
              'Não foi possível abrir a janela de login do Google. Verifique o bloqueador de pop-ups e tente novamente.'
            )
          );
        }
      });
    } catch {
      reject(new Error('Não foi possível abrir o login do Google. Tente novamente.'));
    }
  });
}
