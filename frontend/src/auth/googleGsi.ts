interface GoogleCredentialResponse {
  credential?: string;
}

interface GooglePromptNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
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
let loaderPromise: Promise<void> | null = null;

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
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            loaderPromise = null;
            reject(new Error('Não foi possível carregar o login do Google. Tente novamente.'));
          },
          { once: true }
        );
        return;
      }
      const script = document.createElement('script');
      script.src = GIS_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loaderPromise = null;
        reject(new Error('Não foi possível carregar o login do Google. Tente novamente.'));
      };
      document.head.appendChild(script);
    });
  }
  return loaderPromise;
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
        if (
          notification?.isNotDisplayed?.() ||
          notification?.isSkippedMoment?.() ||
          notification?.isDismissedMoment?.()
        ) {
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
