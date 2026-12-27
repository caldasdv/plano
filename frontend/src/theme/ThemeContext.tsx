import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { meApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';

const THEME_STORAGE_KEY = 'plano.theme';

export interface ThemeContextValue {
  isDark: boolean;
  toggleDarkMode: (enabled?: boolean) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredTheme(): boolean {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, setUser } = useAuth();
  const [storedDark, setStoredDark] = useState<boolean>(() => readStoredTheme());
  const [optimisticDark, setOptimisticDark] = useState<boolean | null>(null);

  // A preferência da conta é a fonte de verdade quando há usuário autenticado.
  const isDark = optimisticDark ?? (user ? Boolean(user.dark_mode) : storedDark);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // armazenamento local indisponível: o tema continua aplicado na sessão atual
    }
  }, [isDark]);

  const toggleDarkMode = useCallback(
    async (enabled?: boolean) => {
      const next = enabled ?? !isDark;
      const previousStored = storedDark;
      setOptimisticDark(next);
      setStoredDark(next);
      try {
        const updated = await meApi.updateDarkMode(next);
        setUser(updated);
      } catch (error) {
        setStoredDark(previousStored);
        throw error;
      } finally {
        setOptimisticDark(null);
      }
    },
    [isDark, setUser, storedDark]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ isDark, toggleDarkMode }),
    [isDark, toggleDarkMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme precisa ser usado dentro de ThemeProvider.');
  }
  return context;
}
