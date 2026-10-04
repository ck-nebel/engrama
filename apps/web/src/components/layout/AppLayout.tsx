import {
  BookOpen,
  CalendarDays,
  ChartLine,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Microscope,
  Monitor,
  Moon,
  Play,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PageLoader } from '@/components/ui/feedback';
import { isStudyBlocked } from '@/lib/access';
import { APP_NAME } from '@/lib/constants';
import { cn } from '@/lib/format';
import { useGenerationOptions, useLogout, useMe, useMyTests, useStudySummary } from '@/lib/queries';
import { THEME_OPTIONS, useTheme, type ThemePreference } from '@/lib/theme';
import type { Role, User } from '@/lib/types';

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden>
        <rect width="64" height="64" rx="16" fill="var(--app-primary)" />
        <path
          d="M20 42c0-9 5-14 12-14s12 5 12 14"
          fill="none"
          stroke="var(--app-primary-fg)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="20" r="6" fill="var(--app-primary-fg)" />
        <circle cx="20" cy="42" r="4" fill="var(--app-primary-fg)" opacity="0.7" />
        <circle cx="44" cy="42" r="4" fill="var(--app-primary-fg)" opacity="0.7" />
      </svg>
      <span className="text-lg font-semibold tracking-tight text-fg">{APP_NAME}</span>
    </div>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: number;
}

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-primary-soft text-primary-soft-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
        )
      }
    >
      <span className="h-5 w-5 shrink-0 [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge ? (
        <span className="rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-fg tabular">
          {item.badge}
        </span>
      ) : null}
    </NavLink>
  );
}

const THEME_ICONS: Record<ThemePreference, ReactNode> = {
  light: <Sun className="h-4 w-4" aria-hidden />,
  dark: <Moon className="h-4 w-4" aria-hidden />,
  system: <Monitor className="h-4 w-4" aria-hidden />,
};

function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();
  return (
    <div>
      <div className="px-2 pb-1.5 text-xs font-semibold uppercase tracking-wide text-subtle" id="aparencia-menu">
        Aparência
      </div>
      <div className="flex gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-labelledby="aparencia-menu">
        {THEME_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={preference === o.value}
            title={o.description}
            onClick={() => setPreference(o.value)}
            className={cn(
              'flex flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors',
              preference === o.value ? 'bg-surface text-fg shadow-sm' : 'text-subtle hover:text-fg',
            )}
          >
            {THEME_ICONS[o.value]}
            {o.value === 'system' ? 'Auto' : o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Sidebar({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const summary = useStudySummary();
  const tests = useMyTests();
  const options = useGenerationOptions();
  const logout = useLogout();
  const navigate = useNavigate();
  const due = (summary.data?.dueCount ?? 0) + (summary.data?.newToday ?? 0);
  const pendingTests = tests.data?.filter((t) => t.available).length ?? 0;

  // Grupo de controle: só o que a pesquisa pede (materiais e testes), sem as áreas de estudo.
  const blocked = isStudyBlocked(user);
  const main: NavItem[] = blocked
    ? [
        { to: '/', label: 'Início', icon: <LayoutDashboard />, end: true },
        { to: '/materiais', label: 'Materiais', icon: <BookOpen /> },
      ]
    : [
        { to: '/', label: 'Início', icon: <LayoutDashboard />, end: true },
        { to: '/estudar', label: 'Estudar', icon: <Play />, badge: due || undefined },
        { to: '/materiais', label: 'Materiais', icon: <BookOpen /> },
        { to: '/calendario', label: 'Calendário', icon: <CalendarDays /> },
        { to: '/progresso', label: 'Progresso', icon: <ChartLine /> },
        { to: '/grupos', label: 'Grupos', icon: <Users /> },
      ];
  const research: NavItem[] = [];
  if ((tests.data?.length ?? 0) > 0)
    research.push({ to: '/testes', label: 'Testes', icon: <ClipboardCheck />, badge: pendingTests || undefined });
  if (!blocked) research.push({ to: '/questionario', label: 'Avaliar a plataforma', icon: <ClipboardList /> });
  if (user.role === 'evaluator' || user.role === 'researcher')
    research.push({ to: '/avaliacao', label: 'Avaliar perguntas', icon: <Microscope /> });
  if (user.role === 'researcher') research.push({ to: '/pesquisa', label: 'Painel da pesquisa', icon: <FlaskConical /> });

  return (
    <div className="flex h-full flex-col gap-6 px-3 py-5">
      <div className="px-2">
        <div className="flex items-center justify-between gap-2">
          <Logo />
          {/* No celular o botão fica no cabeçalho; aqui, só no computador. */}
          <ThemeToggle className="hidden lg:inline-flex" />
        </div>
        {options.data?.llm.demo && (
          <div
            className="mt-3 rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs text-warning"
            title="Nenhum provedor de IA configurado: as perguntas são geradas por uma heurística local, com qualidade limitada."
          >
            Modo demonstração (sem IA)
          </div>
        )}
      </div>
      <nav className="flex flex-col gap-1" aria-label="Principal">
        {main.map((i) => (
          <NavItemLink key={i.to} item={i} onNavigate={onNavigate} />
        ))}
      </nav>
      {research.length > 0 && (
        <div>
          <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-subtle">Pesquisa</div>
          <nav className="flex flex-col gap-1" aria-label="Pesquisa">
            {research.map((i) => (
              <NavItemLink key={i.to} item={i} onNavigate={onNavigate} />
            ))}
          </nav>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-1">
        {!blocked && <NavItemLink item={{ to: '/sobre', label: 'Como funciona', icon: <Lightbulb /> }} onNavigate={onNavigate} />}
        <NavItemLink item={{ to: '/configuracoes', label: 'Configurações', icon: <Settings /> }} onNavigate={onNavigate} />
        <div className="px-1 pt-2">
          <ThemeSwitcher />
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-fg">
            {user.name.trim().charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-fg">{user.name}</div>
            <div className="truncate text-xs text-subtle">{user.participantCode}</div>
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-subtle hover:bg-surface-2 hover:text-fg"
            aria-label="Sair"
            title="Sair"
            onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/entrar') })}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppLayout() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  if (me.isLoading) return <PageLoader />;
  if (!me.data) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-screen overflow-y-auto border-r border-line bg-surface lg:block">
        <Sidebar user={me.data} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-lg p-2 text-muted hover:bg-surface-2"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto border-r border-line bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-2 text-muted hover:bg-surface-2"
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar user={me.data} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

/** Rota protegida sem o menu lateral (ex.: sessão de estudo em modo foco). */
export function FocusLayout() {
  const me = useMe();
  const location = useLocation();
  if (me.isLoading) return <PageLoader />;
  if (!me.data) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  return (
    <Suspense fallback={<PageLoader />}>
      <Outlet />
    </Suspense>
  );
}

/** Páginas públicas carregadas sob demanda (ex.: termo de consentimento). */
export function PublicLayout() {
  return (
    <>
      <div className="fixed right-4 top-4 z-20">
        <ThemeToggle className="border border-line bg-surface shadow-card" />
      </div>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const me = useMe();
  if (!me.data) return null;
  if (!roles.includes(me.data.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
