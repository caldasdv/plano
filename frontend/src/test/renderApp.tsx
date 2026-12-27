import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';
import { AUTH_TOKEN_STORAGE_KEY } from '../api/client';
import { AuthProvider } from '../auth/AuthContext';
import { ToastProvider } from '../components/Toast';
import { ThemeProvider } from '../theme/ThemeContext';

export interface RenderAppOptions {
  token?: string | null;
  localLoggedOut?: boolean;
}

export function renderApp(initialPath = '/hoje', options: RenderAppOptions = {}) {
  sessionStorage.clear();
  localStorage.clear();
  if (options.token) {
    sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, options.token);
  }
  if (options.localLoggedOut) {
    sessionStorage.setItem('plano.local_logged_out', '1');
  }
  document.documentElement.dataset.theme = 'light';
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <AuthProvider>
            <ThemeProvider>
              <AppRoutes />
            </ThemeProvider>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
  return { ...utils, queryClient };
}
