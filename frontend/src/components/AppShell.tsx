import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Compass,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { periodsApi } from '../api/endpoints';
import { useInvalidatePlanner, useOnboarding, usePeriods } from '../api/queries';
import type { AcademicPeriod, StudySession } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { formatDateBR } from '../utils/dates';
import { cx } from '../utils/cx';
import { BrandLockup } from './BrandLogo';
import { CommandPalette } from './CommandPalette';
import { PeriodModal } from './PeriodModal';
import { SessionDrawer } from './SessionDrawer';
import { ShellContext, type SessionPreset } from './shellContext';
import { useToast } from './Toast';
import { Button } from './ui/Button';
import { Kbd } from './ui/Kbd';
import { Skeleton } from './ui/Skeleton';

const NAV_ITEMS = [
  { to: '/hoje', label: 'Hoje', icon: Compass },
  { to: '/semana', label: 'Semana', icon: CalendarDays },
  { to: '/progresso', label: 'Progresso', icon: TrendingUp },
  { to: '/disciplinas', label: 'Disciplinas', icon: BookOpen },
];

function pageLabelFor(pathname: string): string {
  if (pathname.startsWith('/semana')) return 'Semana';
  if (pathname.startsWith('/progresso')) return 'Progresso';
  if (pathname.startsWith('/disciplinas')) return 'Disciplinas';
  return 'Hoje';
}

function periodBadge(period: AcademicPeriod, currentId: string | null | undefined) {
  if (period.id === currentId) return { label: 'Em uso', tone: 'badge-accent' };
  if (period.status === 'ARCHIVED') return { label: 'Arquivado', tone: '' };
  return { label: 'Ativo', tone: 'badge-pending' };
}

interface DrawerState {
  key: number;
  preset?: SessionPreset;
  session?: StudySession | null;
  onClose?: () => void;
}

export function AppShell() {
  const { user, logout, refreshUser } = useAuth();
  const { isDark, toggleDarkMode } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const invalidate = useInvalidatePlanner();

  const periodsQuery = usePeriods();
  const onboardingQuery = useOnboarding();
  const periods = useMemo(() => periodsQuery.data ?? [], [periodsQuery.data]);
  const onboarding = onboardingQuery.data;

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [periodPendingId, setPeriodPendingId] = useState<string | null>(null);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const periodTriggerRef = useRef<HTMLButtonElement>(null);

  const currentPeriod = periods.find((period) => period.id === user?.current_academic_period_id);
  const pageLabel = pageLabelFor(location.pathname);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (!periodOpen) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPeriodOpen(false);
      periodTriggerRef.current?.focus();
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [periodOpen]);

  function openSessionDrawer(
    preset?: SessionPreset,
    session?: StudySession | null,
    options?: { onClose?: () => void }
  ) {
    setMobileNavOpen(false);
    setDrawer((previous) => ({
      key: (previous?.key ?? 0) + 1,
      preset,
      session: session ?? null,
      onClose: options?.onClose,
    }));
  }

  function closeSessionDrawer() {
    const callback = drawer?.onClose;
    setDrawer(null);
    callback?.();
  }

  function openPeriodModal() {
    setPeriodOpen(false);
    setMobileNavOpen(false);
    setPeriodModalOpen(true);
  }

  async function handleActivatePeriod(period: AcademicPeriod) {
    setPeriodPendingId(period.id);
    try {
      await periodsApi.activate(period.id);
      await invalidate();
      await refreshUser();
      showToast({ message: `Período ${period.name} ativado` });
      setPeriodOpen(false);
    } catch (activateError) {
      showToast({ message: errorMessage(activateError) });
    } finally {
      setPeriodPendingId(null);
    }
  }

  async function handleArchivePeriod(period: AcademicPeriod) {
    setPeriodPendingId(period.id);
    try {
      await periodsApi.archive(period.id);
      await invalidate();
      showToast({ message: `Período ${period.name} arquivado` });
      setPeriodOpen(false);
    } catch (archiveError) {
      showToast({ message: errorMessage(archiveError) });
    } finally {
      setPeriodPendingId(null);
    }
  }

  async function handleToggleTheme() {
    try {
      await toggleDarkMode();
    } catch (themeError) {
      showToast({ message: errorMessage(themeError) });
    }
  }

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  const displayName = user?.name?.trim() || 'Estudante';
  const initial = displayName.charAt(0).toUpperCase() || 'E';

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <BrandLockup size={32} />
        <button
          type="button"
          className="btn btn-ghost btn-icon lg:hidden"
          aria-label="Fechar navegação"
          onClick={() => setMobileNavOpen(false)}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="relative z-30 px-3">
        <button
          ref={periodTriggerRef}
          type="button"
          className="flex w-full items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-field)] px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
          aria-haspopup="menu"
          aria-expanded={periodOpen}
          aria-label="Selecionar período acadêmico"
          onClick={() => setPeriodOpen((open) => !open)}
        >
          <CalendarDays size={16} className="flex-none text-[var(--text-secondary)]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold tracking-[0.07em] text-[var(--text-tertiary)] uppercase">
              Período acadêmico
            </span>
            {periodsQuery.isLoading ? (
              <Skeleton className="mt-1 h-4 w-24" />
            ) : (
              <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {currentPeriod?.name ?? 'Nenhum período'}
              </span>
            )}
          </span>
          <ChevronDown
            size={15}
            className={cx('flex-none text-[var(--text-tertiary)] transition-transform', periodOpen && 'rotate-180')}
            aria-hidden="true"
          />
        </button>

        {periodOpen ? (
          <>
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setPeriodOpen(false)}
            />
            <div
              className="menu-panel absolute top-full left-3 z-30 mt-1.5 w-[288px] p-2"
              role="menu"
              aria-label="Períodos acadêmicos"
            >
              {periodsQuery.isError ? (
                <p className="px-2 py-3 text-[12.5px] text-[var(--overdue-fg)]">
                  Não foi possível carregar os períodos.
                </p>
              ) : periods.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] text-[var(--text-secondary)]">
                  Nenhum período cadastrado ainda.
                </p>
              ) : (
                <ul className="max-h-[280px] space-y-1 overflow-y-auto">
                  {periods.map((period) => {
                    const badge = periodBadge(period, user?.current_academic_period_id);
                    const isCurrent = period.id === user?.current_academic_period_id;
                    const isArchived = period.status === 'ARCHIVED';
                    const busy = periodPendingId === period.id;
                    return (
                      <li
                        key={period.id}
                        className="rounded-[10px] border border-transparent px-2 py-2 hover:bg-[var(--bg-hover)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                              {period.name}
                            </p>
                            <p className="mono mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                              {formatDateBR(period.start_date)} – {formatDateBR(period.end_date)}
                            </p>
                          </div>
                          <span className={cx('badge', badge.tone)}>{badge.label}</span>
                        </div>
                        {!isCurrent && !isArchived ? (
                          <div className="mt-2 flex gap-1.5">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              aria-label={`Ativar ${period.name}`}
                              disabled={busy}
                              onClick={() => void handleActivatePeriod(period)}
                            >
                              {busy ? '…' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={`Arquivar ${period.name}`}
                              disabled={busy}
                              onClick={() => void handleArchivePeriod(period)}
                            >
                              Arquivar
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                <Button variant="secondary" size="sm" className="w-full" onClick={openPeriodModal}>
                  <Plus size={14} aria-hidden="true" />
                  Novo período
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {onboarding && !onboarding.completed ? (
        <Link
          to="/hoje"
          onClick={() => setMobileNavOpen(false)}
          className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-field)] px-3 py-2 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--action-primary)]" aria-hidden="true" />
            Primeiros passos
          </span>
          <span className="mono text-[11px] text-[var(--text-tertiary)]">
            {onboarding.completed_count}/{onboarding.total_count}
          </span>
        </Link>
      ) : null}

      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className="nav-item"
              onClick={() => setMobileNavOpen(false)}
            >
              <Icon size={17} aria-hidden="true" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-4 border-t border-[var(--border-subtle)] px-3 pt-3 pb-4">
        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          aria-label="Tema escuro"
          onClick={() => void handleToggleTheme()}
          className="flex w-full items-center justify-between gap-2 rounded-[10px] px-2 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            {isDark ? (
              <Moon size={15} aria-hidden="true" />
            ) : (
              <Sun size={15} aria-hidden="true" />
            )}
            {isDark ? 'Tema escuro' : 'Tema claro'}
          </span>
          <span
            className={cx(
              'relative inline-flex h-5 w-9 flex-none items-center rounded-full border transition-colors',
              isDark
                ? 'border-[var(--action-primary-border)] bg-[var(--action-primary)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-field)]'
            )}
            aria-hidden="true"
          >
            <span
              className={cx(
                'absolute h-3.5 w-3.5 rounded-full border transition-transform',
                isDark
                  ? 'translate-x-[17px] border-transparent bg-[var(--action-primary-fg)]'
                  : 'translate-x-[3px] border-[var(--border-strong)] bg-[var(--bg-surface)]'
              )}
            />
          </span>
        </button>

        <div className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-field)] p-2.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--action-primary-soft)] font-display text-[14px] font-bold text-[var(--action-primary-pressed)]"
              aria-hidden="true"
            >
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {displayName}
              </p>
              <p className="truncate text-[11.5px] text-[var(--text-tertiary)]">
                {user?.email || 'Conta Google'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm mt-2 w-full justify-start"
            onClick={handleLogout}
          >
            <LogOut size={14} aria-hidden="true" />
            Sair
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <ShellContext.Provider value={{ openSessionDrawer, openPeriodModal }}>
      <div className="min-h-screen bg-[var(--bg-canvas)]">
        <a
          href="#conteudo-principal"
          className="sr-only-focusable fixed top-3 left-3 z-[100] rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-[13px] font-semibold text-[var(--text-primary)] shadow"
        >
          Pular para o conteúdo
        </a>

        <aside className="fixed top-0 bottom-0 left-0 z-40 hidden w-[232px] border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:block">
          {sidebarContent}
        </aside>

        {mobileNavOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div
              className="absolute inset-0 bg-[var(--scrim)]"
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="absolute top-0 bottom-0 left-0 w-[280px] max-w-[86vw] border-r border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-modal)]">
              {sidebarContent}
            </aside>
          </div>
        ) : null}

        <div className="flex min-h-screen flex-col lg:pl-[232px]">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 sm:gap-3 lg:px-8">
            <button
              type="button"
              className="btn btn-ghost btn-icon lg:hidden"
              aria-label="Abrir navegação"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={19} aria-hidden="true" />
            </button>

            <nav aria-label="Trilha de navegação" className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="hidden text-[var(--text-tertiary)] sm:inline">Plano</span>
              <ChevronRight
                size={14}
                className="hidden text-[var(--text-tertiary)] sm:block"
                aria-hidden="true"
              />
              <span className="truncate font-semibold text-[var(--text-primary)]">{pageLabel}</span>
            </nav>

            <button
              type="button"
              className="ml-auto flex h-10 min-w-0 max-w-[360px] flex-1 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-field)] px-3 text-[13px] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] sm:flex-none sm:w-[320px]"
              aria-label="Buscar ou adicionar"
              onClick={() => setPaletteOpen(true)}
            >
              <Search size={16} className="flex-none" aria-hidden="true" />
              <span className="hidden truncate md:inline">Buscar ou adicionar…</span>
              <Kbd className="ml-auto">⌘K</Kbd>
            </button>

            <Button
              variant="primary"
              className="flex-none"
              aria-label="Nova sessão"
              onClick={() => openSessionDrawer()}
            >
              <Plus size={16} aria-hidden="true" />
              <span className="hidden sm:inline">Nova sessão</span>
            </Button>
          </header>

          <main id="conteudo-principal" className="flex-1 px-4 py-6 lg:px-8 lg:py-7">
            <Outlet />
          </main>
        </div>

        {paletteOpen ? (
          <CommandPalette
            onClose={() => setPaletteOpen(false)}
            onOpenSessionDrawer={(preset, session) => {
              setPaletteOpen(false);
              openSessionDrawer(preset, session);
            }}
            onOpenPeriodModal={() => {
              setPaletteOpen(false);
              openPeriodModal();
            }}
          />
        ) : null}

        {periodModalOpen ? <PeriodModal onClose={() => setPeriodModalOpen(false)} /> : null}

        {drawer ? (
          <SessionDrawer
            key={drawer.key}
            preset={drawer.preset}
            session={drawer.session}
            onClose={closeSessionDrawer}
          />
        ) : null}
      </div>
    </ShellContext.Provider>
  );
}
