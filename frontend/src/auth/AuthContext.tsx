import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  clearAuthToken,
  errorMessage,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from '../api/client';
import { healthApi, meApi } from '../api/endpoints';
import type { HealthResponse, UserResponse } from '../api/types';

const LOCAL_LOGOUT_KEY = 'plano.local_logged_out';

export function isLocalLoggedOut(): boolean {
  try {
    return sessionStorage.getItem(LOCAL_LOGOUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalLoggedOut(value: boolean): void {
  try {
    if (value) {
      sessionStorage.setItem(LOCAL_LOGOUT_KEY, '1');
    } else {
      sessionStorage.removeItem(LOCAL_LOGOUT_KEY);
    }
  } catch {
    // sessão indisponível: o estado em memória do contexto já cobre o fluxo atual
  }
}

export interface AuthContextValue {
  user: UserResponse | null;
  health: HealthResponse | null;
  loading: boolean;
  error: string | null;
  googleClientId: string;
  canReconnectLocal: boolean;
  loginWithGoogleCredential: (credential: string) => Promise<void>;
  logout: () => void;
  reconnectLocal: () => Promise<void>;
  setUser: (user: UserResponse) => void;
  refreshUser: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_FALLBACK_STATUSES = new Set([401, 403, 503]);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUserState] = useState<UserResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localLoggedOut, setLocalLoggedOutState] = useState<boolean>(() => isLocalLoggedOut());
  const [reloadKey, setReloadKey] = useState(0);
  const healthRef = useRef<HealthResponse | null>(null);
  const inGoogleLoginRef = useRef(false);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

  const setUser = useCallback((next: UserResponse) => {
    setUserState(next);
    setError(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearAuthToken();
      if (!inGoogleLoginRef.current && healthRef.current?.local_auth) {
        setLocalLoggedOut(true);
        setLocalLoggedOutState(true);
      }
      setUserState(null);
      queryClient.clear();
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setLoading(true);
      setError(null);
      try {
        const nextHealth = await healthApi.get();
        if (cancelled) return;
        healthRef.current = nextHealth;
        setHealth(nextHealth);
        const loggedOut = isLocalLoggedOut();

        let resolvedUser: UserResponse | null = null;
        const token = getAuthToken();
        try {
          if (token) {
            // Token Google existente tem prioridade: tenta validar com Bearer primeiro.
            try {
              resolvedUser = await meApi.get();
            } catch (tokenError) {
              if (cancelled) return;
              if (!(tokenError instanceof ApiError)) throw tokenError;
              const canFallbackLocal =
                nextHealth.local_auth &&
                !loggedOut &&
                TOKEN_FALLBACK_STATUSES.has(tokenError.status);
              if (!canFallbackLocal) {
                if (tokenError.status === 401 || tokenError.status === 403) {
                  clearAuthToken();
                  setUserState(null);
                  // Handler global já marcou o estado de logout local, se aplicável.
                  return;
                }
                throw tokenError;
              }
              // Token residual/inválido: limpa e conecta pela sessão local sem Authorization.
              clearAuthToken();
              resolvedUser = await meApi.getLocal();
            }
          } else if (nextHealth.local_auth && !loggedOut) {
            clearAuthToken();
            resolvedUser = await meApi.getLocal();
          }

          if (!cancelled) {
            if (resolvedUser) {
              setLocalLoggedOut(false);
              setLocalLoggedOutState(false);
            } else if (nextHealth.local_auth) {
              const stillLoggedOut = isLocalLoggedOut();
              setLocalLoggedOutState(stillLoggedOut);
            }
            setUserState(resolvedUser);
          }
        } catch (innerError) {
          if (cancelled) return;
          if (
            innerError instanceof ApiError &&
            (innerError.status === 401 || innerError.status === 403)
          ) {
            clearAuthToken();
            setUserState(null);
            if (nextHealth.local_auth) {
              setLocalLoggedOut(true);
              setLocalLoggedOutState(true);
            }
          } else {
            setUserState(null);
            setError(errorMessage(innerError));
          }
        }
      } catch (outerError) {
        if (cancelled) return;
        healthRef.current = null;
        setHealth(null);
        setUserState(null);
        setError(errorMessage(outerError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const loginWithGoogleCredential = useCallback(
    async (credential: string) => {
      inGoogleLoginRef.current = true;
      setAuthToken(credential);
      try {
        const me = await meApi.get();
        queryClient.clear();
        setLocalLoggedOut(false);
        setLocalLoggedOutState(false);
        setUserState(me);
        setError(null);
      } catch (loginError) {
        clearAuthToken();
        queryClient.clear();
        setUserState(null);
        setError(null);
        throw loginError;
      } finally {
        inGoogleLoginRef.current = false;
      }
    },
    [queryClient]
  );

  const logout = useCallback(() => {
    clearAuthToken();
    if (health?.local_auth) {
      setLocalLoggedOut(true);
      setLocalLoggedOutState(true);
    }
    setUserState(null);
    queryClient.clear();
  }, [health, queryClient]);

  const reconnectLocal = useCallback(async () => {
    if (!health?.local_auth) return;
    clearAuthToken();
    setLocalLoggedOut(false);
    setLocalLoggedOutState(false);
    try {
      const me = await meApi.getLocal();
      queryClient.clear();
      setUserState(me);
      setError(null);
    } catch (reconnectError) {
      setError(errorMessage(reconnectError));
      throw reconnectError;
    }
  }, [health, queryClient]);

  const refreshUser = useCallback(async () => {
    try {
      const me = await meApi.get();
      setUserState(me);
    } catch (refreshError) {
      if (!(refreshError instanceof ApiError && refreshError.status === 401)) {
        throw refreshError;
      }
    }
  }, []);

  const retry = useCallback(() => setReloadKey((value) => value + 1), []);

  const canReconnectLocal = Boolean(health?.local_auth) && !googleClientId && localLoggedOut;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      health,
      loading,
      error,
      googleClientId,
      canReconnectLocal,
      loginWithGoogleCredential,
      logout,
      reconnectLocal,
      setUser,
      refreshUser,
      retry,
    }),
    [
      user,
      health,
      loading,
      error,
      googleClientId,
      canReconnectLocal,
      loginWithGoogleCredential,
      logout,
      reconnectLocal,
      setUser,
      refreshUser,
      retry,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth precisa ser usado dentro de AuthProvider.');
  }
  return context;
}
