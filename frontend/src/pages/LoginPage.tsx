import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Compass, Lock, TrendingUp } from 'lucide-react';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { renderGoogleSignInButton, requestGoogleCredential } from '../auth/googleGsi';
import { BrandLockup } from '../components/BrandLogo';
import { Button } from '../components/ui/Button';
import { useTheme } from '../theme/ThemeContext';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="flex-none">
      <path
        d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.35 0-4.34-1.59-5.05-3.72H.96v2.33A9 9 0 0 0 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.16.28-1.7V4.97H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.03l2.99-2.33Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.97l2.99 2.33C4.66 5.17 6.65 3.58 9 3.58Z"
        fill="#EA4335"
      />
    </svg>
  );
}

const SIGNALS = [
  {
    icon: Compass,
    title: 'Próximo passo claro',
    description: 'Saiba qual sessão de estudo fazer agora, sem abrir várias abas.',
  },
  {
    icon: CalendarDays,
    title: 'Semana sem conflito',
    description: 'Aulas e sessões lado a lado, com aviso antes de sobrepor horários.',
  },
  {
    icon: TrendingUp,
    title: 'Progresso explicável',
    description: 'Metas que mostram o motivo de cada minuto sugerido para cada disciplina.',
  },
];

export function LoginPage() {
  const {
    user,
    health,
    loading,
    error,
    googleClientId,
    canReconnectLocal,
    loginWithGoogleCredential,
    reconnectLocal,
    retry,
  } = useAuth();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [renderAttempt, setRenderAttempt] = useState(0);
  const [renderedKey, setRenderedKey] = useState<string | null>(null);

  const googleTheme = isDark ? 'dark' : 'light';
  const renderKey = `${googleClientId}:${googleTheme}:${renderAttempt}`;
  const googleButtonReady = Boolean(googleClientId) && renderedKey === renderKey;

  useEffect(() => {
    if (user) {
      navigate('/hoje', { replace: true });
    }
  }, [user, navigate]);

  const completeGoogleLogin = useCallback(
    async (credential: string) => {
      setAuthError(null);
      setConnecting(true);
      try {
        await loginWithGoogleCredential(credential);
        navigate('/hoje', { replace: true });
      } catch (loginError) {
        setAuthError(errorMessage(loginError));
      } finally {
        setConnecting(false);
      }
    },
    [loginWithGoogleCredential, navigate]
  );

  useEffect(() => {
    if (!googleClientId || loading) return;
    const container = googleBtnRef.current;
    if (!container) return;
    let cancelled = false;
    void renderGoogleSignInButton({
      container,
      clientId: googleClientId,
      theme: googleTheme,
      width: container.clientWidth || 400,
      onCredential: (credential) => {
        if (!cancelled) {
          void completeGoogleLogin(credential);
        }
      },
      onError: (renderError) => {
        if (!cancelled) {
          setAuthError(errorMessage(renderError));
        }
      },
    })
      .then(() => {
        if (!cancelled) {
          setRenderedKey(renderKey);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderedKey(null);
        }
      });
    return () => {
      cancelled = true;
      container.replaceChildren();
    };
  }, [googleClientId, loading, googleTheme, renderKey, completeGoogleLogin]);

  async function handleGoogleClick() {
    setAuthError(null);
    if (!googleClientId) {
      setAuthError('Login com Google indisponível: configure VITE_GOOGLE_CLIENT_ID no frontend.');
      return;
    }
    if (typeof window.google?.accounts?.id?.renderButton === 'function') {
      setRenderAttempt((attempt) => attempt + 1);
      return;
    }
    setConnecting(true);
    try {
      const credential = await requestGoogleCredential(googleClientId);
      await loginWithGoogleCredential(credential);
      navigate('/hoje', { replace: true });
    } catch (loginError) {
      setAuthError(errorMessage(loginError));
    } finally {
      setConnecting(false);
    }
  }

  async function handleReconnectLocal() {
    setAuthError(null);
    try {
      await reconnectLocal();
      navigate('/hoje', { replace: true });
    } catch (reconnectError) {
      setAuthError(errorMessage(reconnectError));
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)]">
        <BrandLockup size={36} />
        <p className="text-[13px] text-[var(--text-secondary)]" role="status">
          Carregando seu plano…
        </p>
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <p className="text-[13px] text-[var(--text-secondary)]" role="status">
          Abrindo seu plano…
        </p>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[var(--bg-canvas)] lg:grid-cols-[835fr_605fr]">
      <section className="relative flex flex-col justify-between overflow-hidden bg-[var(--bg-canvas)] px-6 py-8 sm:px-10 lg:px-16 lg:py-12">
        <svg
          className="pointer-events-none absolute -right-24 -bottom-28 h-[500px] w-[500px] opacity-60 lg:h-[560px] lg:w-[560px]"
          viewBox="0 0 520 520"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="360" cy="320" r="150" stroke="var(--action-primary-border)" strokeWidth="1.5" />
          <circle cx="360" cy="320" r="236" stroke="var(--action-primary-border)" strokeWidth="1" opacity="0.55" />
          <path
            d="M110 420V190h92c56 0 92 28 92 77s-36 77-92 77h-47"
            stroke="var(--action-primary-border)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="305" cy="420" r="10" stroke="var(--action-primary-border)" strokeWidth="1.5" />
          <path
            d="M305 420c40-35 55-75 40-120"
            stroke="var(--action-primary-border)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10">
          <BrandLockup size={36} />
        </div>

        <div className="relative z-10 max-w-[560px] py-10">
          <h1 className="font-display text-[38px] leading-[1.08] font-bold tracking-[-0.035em] text-[var(--text-primary)] sm:text-[48px] lg:text-[56px]">
            Seu semestre,
            <br />
            <span className="text-[var(--action-primary)]">no seu ritmo.</span>
          </h1>
          <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-[16px]">
            Organize aulas, conteúdos e sessões de estudo em um só lugar — com um próximo passo
            claro para cada dia do seu plano.
          </p>

          <ul className="mt-9 space-y-5">
            {SIGNALS.map((signal) => {
              const Icon = signal.icon;
              return (
                <li key={signal.title} className="flex items-start gap-3.5">
                  <span
                    className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    aria-hidden="true"
                  >
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {signal.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {signal.description}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative z-10 text-[12px] text-[var(--text-tertiary)]">
          Planeje, estude, registre o progresso e replaneje quando precisar.
        </p>
      </section>

      <section className="flex items-center justify-center border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 lg:border-t-0 lg:border-l lg:px-16">
        <div className="w-full max-w-[400px]">
          <h2 className="font-display text-[28px] leading-tight font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-[32px]">
            Entrar no Plano
          </h2>
          <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Use sua conta Google para acessar seu espaço de estudos.
          </p>

          {authError ? (
            <div className="callout callout-danger mt-5" role="alert">
              <p className="min-w-0 font-medium">{authError}</p>
            </div>
          ) : null}

          {googleClientId ? (
            <>
              <div ref={googleBtnRef} className="mt-6 flex min-h-12 w-full justify-center" />
              {!googleButtonReady ? (
                <button
                  type="button"
                  onClick={() => void handleGoogleClick()}
                  disabled={connecting}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-3 rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[15px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleIcon />
                  {connecting ? 'Conectando…' : 'Continuar com Google'}
                </button>
              ) : null}
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleGoogleClick()}
              disabled={connecting}
              className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[15px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <GoogleIcon />
              {connecting ? 'Conectando…' : 'Continuar com Google'}
            </button>
          )}

          <p className="mt-4 flex items-center justify-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
            <Lock size={14} aria-hidden="true" className="flex-none" />
            Autenticação segura via Google OIDC.
          </p>

          {error ? (
            <div className="callout callout-danger mt-5 flex-col" role="alert">
              <p className="font-medium">{error}</p>
              <div>
                <Button variant="secondary" size="sm" onClick={retry}>
                  Tentar novamente
                </Button>
              </div>
            </div>
          ) : null}

          {health?.local_auth && canReconnectLocal ? (
            <button
              type="button"
              onClick={() => void handleReconnectLocal()}
              className="mt-5 block w-full text-center text-[12px] font-medium text-[var(--text-secondary)] underline underline-offset-4 transition-colors hover:text-[var(--text-primary)]"
            >
              Reconectar sessão local
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
