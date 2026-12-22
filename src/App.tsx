import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import Approvals from './components/Approvals';
import Employees from './components/Employees';
import Roles from './components/Roles';
import Departments from './components/Departments';
import Attendance from './components/Attendance';
import Shifts from './components/Shifts';
import Leave from './components/Leave';
import Events from './components/Events';
import Payroll from './components/Payroll';
import Settings from './components/Settings';
import Login from './components/Login';
import SignUp from './components/SignUp';
import ResetPassword from './components/ResetPassword';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CollaboratorPortal } from './portal/components/CollaboratorPortal';
import { ActivateAccount } from './portal/screens/ActivateAccount';
import { acceptInvite, inviteTokenFromLocation } from './portal/lib/supabase/invite';
import { HrProvider } from './store/hr';
import { NotificationProvider } from './lib/notifications';
import { useHashTab } from './lib/router';
import { setRemoteTenant } from './lib/supabase/tenantContext';
import {
  checkForUpdate,
  installUpdate,
  isUpdateSupported,
  relaunchApp,
  shouldAutoCheck,
  updateErrorMessage,
} from './lib/updater';
import {
  requestPasswordReset,
  resetPassword,
  restoreSession,
  signIn,
  signOut,
  signUp,
} from './lib/auth';
import { isRemoteAuth } from './lib/auth';
import type { AuthSession, ResetPasswordInput, SignUpInput } from './lib/auth';

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Visão Geral',
  approvals: 'Aprovações',
  employees: 'Funcionários',
  roles: 'Cargos',
  departments: 'Departamentos',
  attendance: 'Frequência',
  shift: 'Escalas',
  leave: 'Licenças e Férias',
  'events-schedule': 'Eventos e Agenda',
  payroll: 'Folha de Pagamento',
  'add-employee': 'Adicionar Funcionário',
  settings: 'Configurações',
};

type AuthView = 'login' | 'signup' | 'reset' | 'activate';

/** Instala a atualização a partir do aviso, mostrando o progresso. */
async function installUpdateFromToast(version: string) {
  const id = toast.loading(`A transferir a versão ${version}…`);
  try {
    await installUpdate((progress) => {
      toast.loading(
        progress.percent != null
          ? `A transferir a versão ${version}… ${progress.percent}%`
          : `A transferir a versão ${version}…`,
        { id },
      );
    });
    toast.success('Atualização instalada. A aplicação vai reiniciar.', { id });
    await relaunchApp();
  } catch (error) {
    toast.error(updateErrorMessage(error), { id, duration: 10000 });
  }
}

/** Abre diretamente a recuperação quando o URL aponta para `#/reset-password`. */
const readAuthView = (): AuthView => {
  if (typeof window === 'undefined') return 'login';
  if (inviteTokenFromLocation()) return 'activate';
  return window.location.hash.includes('reset-password') ? 'reset' : 'login';
};

function App() {
  const { tab: activeTab, navigate } = useHashTab();
  const [user, setUser] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authView, setAuthView] = useState<AuthView>(readAuthView);
  const [authEmail, setAuthEmail] = useState('');
  const [authNotice, setAuthNotice] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Recupera a sessão ativa (Supabase quando configurado, ou local).
  // Falha de rede não desloga: a sessão guardada é mantida e a app avisa.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const applySession = (session: AuthSession | null) => {
      if (cancelled) return;
      if (session) {
        setRemoteTenant(session.tenantId);
      } else {
        setRemoteTenant(null);
      }
      setUser(session);
    };

    restoreSession()
      .then((session) => applySession(session))
      .catch((error: unknown) => {
        if (cancelled) return;
        setUser(null);
        toast.error(
          error instanceof Error
            ? error.message
            : 'Não foi possível confirmar a sessão. Verifique a ligação e tente outra vez.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    // Mantém a sessão sincronizada com token renovado, login ou logout
    // noutra aba/dispositivo (modo Supabase).
    if (isRemoteAuth()) {
      void import('./lib/supabase/auth')
        .then(async ({ onSupabaseAuthChange }) => {
          if (cancelled) return;
          unsubscribe = await onSupabaseAuthChange(async (supabaseUser) => {
            if (cancelled) return;
            if (!supabaseUser) {
              applySession(null);
              return;
            }
            try {
              const { restoreSession: restore } = await import('./lib/auth');
              void restore().then((session) => applySession(session));
            } catch {
              // Falha transitória: mantém a sessão atual.
            }
          });
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // Verificação automática de atualizações (desktop, no máximo 1×/dia).
  useEffect(() => {
    if (!user || !isUpdateSupported() || !shouldAutoCheck()) return;

    const timer = window.setTimeout(() => {
      checkForUpdate()
        .then((info) => {
          if (!info) return;
          // Atualização automática: instala e reinicia sem exigir clique.
          toast(`A atualizar para a versão ${info.version}…`, {
            description: 'A aplicação vai reiniciar no fim.',
            duration: 10000,
          });
          void installUpdateFromToast(info.version);
        })
        .catch(() => {
          // Falhas de rede na verificação automática não interrompem o utilizador.
        });
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [user]);

  const enterApp = (session: AuthSession) => {
    setRemoteTenant(session.tenantId);
    setUser(session);
    setAuthEmail(session.email);
    setAuthNotice(undefined);
    navigate('dashboard');
  };

  const handleLogin = async (email: string, password: string) => {
    enterApp(await signIn(email, password));
  };

  const handleSignUp = async (input: SignUpInput) => {
    enterApp(await signUp(input));
  };

  const handleResetRequest = (email: string) => requestPasswordReset(email);

  const handleResetPassword = async (input: ResetPasswordInput) => {
    await resetPassword(input);
  };

  const handleActivate = async ({ token, password }: { token: string; password: string }) => {
    const result = await acceptInvite({ token, password });
    enterApp(await signIn(result.email, password));
    setAuthView('login');
  };

  const goToLogin = (options?: { email?: string; notice?: string }) => {
    if (options?.email !== undefined) setAuthEmail(options.email);
    setAuthNotice(options?.notice);
    setAuthView('login');
  };

  const handleLogout = async () => {
    await signOut();
    setRemoteTenant(null);
    setUser(null);
    setAuthView('login');
    setAuthNotice(undefined);
    navigate('dashboard');
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ds-canvas">
        <div className="flex items-center gap-2">
          <div className="h-2 w-2 rounded-full bg-ds-brand animate-bounce" style={{ animationDelay: '0ms' }} />
          <div className="h-2 w-2 rounded-full bg-ds-brand animate-bounce" style={{ animationDelay: '150ms' }} />
          <div className="h-2 w-2 rounded-full bg-ds-brand animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    );
  }

  if (!user) {
    if (authView === 'signup') {
      return (
        <SignUp
          onSignUp={handleSignUp}
          onBackToLogin={() => goToLogin({ email: authEmail })}
          initialEmail={authEmail}
        />
      );
    }

    if (authView === 'reset') {
      return (
        <ResetPassword
          onRequestReset={handleResetRequest}
          onResetPassword={handleResetPassword}
          onBackToLogin={goToLogin}
        />
      );
    }

    if (authView === 'activate') {
      return (
        <ActivateAccount
          onBack={() => goToLogin()}
          onActivate={handleActivate}
        />
      );
    }

    return (
      <Login
        onLogin={handleLogin}
        onForgotPassword={() => setAuthView('reset')}
        onCreateAccount={() => setAuthView('signup')}
        onActivate={() => setAuthView('activate')}
        initialEmail={authEmail}
        initialNotice={authNotice}
      />
    );
  }

  // Colaborador convidado: entra directamente no portal do colaborador.
  if (user.role === 'employee') {
    return (
      <CollaboratorPortal
        session={{
          userId: user.userId ?? '',
          email: user.email,
          name: user.name,
          tenantId: user.tenantId,
        }}
        onLogout={() => void handleLogout()}
        onActivate={() => {
          void handleLogout();
          setAuthView('activate');
        }}
      />
    );
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard onNavigate={navigate} />;
      case 'approvals':
        return <Approvals onNavigate={navigate} />;
      case 'employees':
        return <Employees key={activeTab} />;
      case 'add-employee':
        return <Employees key={activeTab} initialView="choice" />;
      case 'roles':
        return <Roles key={activeTab} />;
      case 'departments':
        return <Departments key={activeTab} />;
      case 'attendance':
        return <Attendance key={activeTab} />;
      case 'shift':
        return <Shifts key={activeTab} />;
      case 'leave':
        return <Leave key={activeTab} />;
      case 'events-schedule':
        return <Events key={activeTab} />;
      case 'payroll':
        return <Payroll key={activeTab} />;
      case 'settings':
        return <Settings key={activeTab} />;
      default:
        return (
          <div className="flex min-h-[60vh] items-center justify-center">
            <div className="max-w-sm rounded-ds border border-ds-line bg-ds-surface px-8 py-10 text-center">
              <h2 className="text-ds-title text-ds-ink">
                {TAB_LABELS[activeTab] ?? activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
              </h2>
              <p className="mt-1 text-ds-body text-ds-muted">Esta página está em desenvolvimento.</p>
            </div>
          </div>
        );
    }
  };

  return (
    <HrProvider
      key={user.tenantId}
      tenantId={user.tenantId}
      company={user.company}
      authorName={user.name}
      authorId={user.email.slice(0, 36)}
    >
      <NotificationProvider key={user.tenantId} tenantId={user.tenantId}>
        <a
          href="#main-content"
          className="sr-only z-[100] rounded-ds-sm bg-ds-surface px-4 py-2 text-ds-label font-semibold text-ds-brand-ink shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Saltar para o conteúdo principal
        </a>
        <div className="flex min-h-screen bg-ds-canvas">
        <Sidebar
          activeTab={activeTab === 'add-employee' ? 'employees' : activeTab}
          setActiveTab={navigate}
          userRole={user.role}
          mobileOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex min-h-screen min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto focus:outline-none lg:overflow-auto"
        >
          <Header
            onNavigate={navigate}
            title={TAB_LABELS[activeTab] ?? activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
            user={user}
            onLogout={handleLogout}
            onMenu={() => setSidebarOpen(true)}
            menuOpen={sidebarOpen}
          />
          <div className="mx-auto w-full min-w-0 max-w-[1420px] p-3 sm:p-4 lg:px-7 lg:py-[26px]">
            <ErrorBoundary key={activeTab}>{renderContent()}</ErrorBoundary>
          </div>
        </main>
        </div>
      </NotificationProvider>
    </HrProvider>
  );
}

export default App;
