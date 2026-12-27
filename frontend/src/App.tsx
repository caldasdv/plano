import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { BrandLockup } from './components/BrandLogo';
import { Button } from './components/ui/Button';
import { LoginPage } from './pages/LoginPage';
import { ProgressPage } from './pages/ProgressPage';
import { SubjectsPage } from './pages/SubjectsPage';
import { TodayPage } from './pages/TodayPage';
import { WeekPage } from './pages/WeekPage';

function ProtectedRoute() {
  const { user, loading, error, retry } = useAuth();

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

  if (!user) {
    if (error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)] px-6 text-center">
          <BrandLockup size={36} />
          <div className="callout callout-danger max-w-[440px] text-left" role="alert">
            <p className="font-medium">{error}</p>
          </div>
          <Button variant="secondary" onClick={retry}>
            Tentar novamente
          </Button>
        </div>
      );
    }
    return <Navigate to="/login" replace />;
  }

  return <AppShell />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/hoje" element={<TodayPage />} />
        <Route path="/semana" element={<WeekPage />} />
        <Route path="/progresso" element={<ProgressPage />} />
        <Route path="/disciplinas" element={<SubjectsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/hoje" replace />} />
    </Routes>
  );
}

export default function App() {
  return <AppRoutes />;
}
