import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUserState] = useState<UserResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localLoggedOut, setLocalLoggedOutState] = useState<boolean>(() => isLocalLoggedOut());
  const [reloadKey, setReloadKey] = useState(0);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

  const setUser = useCallback((next: UserResponse) => {
    setUserState(next);
    setError(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUserState(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setLoading(true);
      setError(null);
      try {
        const nextHealth = await healthApi.get();
        if (cancelled) return;
        setHealth(nextHealth);
        const loggedOut = isLocalLoggedOut();
        setLocalLoggedOutState(loggedOut);
        try {
          if (nextHealth.local_auth && !loggedOut) {
            const me = await meApi.getLocal();
            if (!cancelled) setUserState(me);
          } else if (getAuthToken()) {
            const me = await meApi.get();
            if (!cancelled) setUserState(me);
          } else {
            setUserState(null);
          }
        } catch (innerError) {
          if (cancelled) return;
          if (innerError instanceof ApiError && (innerError.status === 401 || innerError.status === 403)) {
            clearAuthToken();
            setUserState(null);
          } else {
            setUserState(null);
            setError(errorMessage(innerError));
          }
        }
      } catch (outerError) {
        if (cancelled) return;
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
      setAuthToken(credential);
      setLocalLoggedOut(false);
      setLocalLoggedOutState(false);
      try {
        const me = await meApi.get();
        setUserState(me);
        setError(null);
      } catch (loginError) {
        clearAuthToken();
        setUserState(null);
        throw loginError;
      }
    },
    []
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
    setLocalLoggedOut(false);
    setLocalLoggedOutState(false);
    try {
      const me = await meApi.getLocal();
      setUserState(me);
      setError(null);
    } catch (reconnectError) {
      setError(errorMessage(reconnectError));
      throw reconnectError;
    }
  }, [health]);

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
