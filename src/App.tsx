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
import { HrProvider } from './store/hr';
import { NotificationProvider } from './lib/notifications';
import { useHashTab } from './lib/router';
import { clearActiveTenant, migrateSnapshotTenant, setActiveTenant } from './lib/tenant';
import { setRemoteTenant } from './lib/appwrite/tenantContext';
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

type AuthView = 'login' | 'signup' | 'reset';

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
  return window.location.hash.includes('reset-password') ? 'reset' : 'login';
};

function App() {
  const { tab: activeTab, navigate } = useHashTab();
  const [user, setUser] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authView, setAuthView] = useState<AuthView>(readAuthView);
  const [authEmail, setAuthEmail] = useState('');
  const [authNotice, setAuthNotice] = useState<string | undefined>(undefined);

  // Recupera a sessão ativa (Appwrite quando configurado, ou local).
  useEffect(() => {
    let cancelled = false;

    restoreSession()
      .then((session) => {
        if (cancelled) return;
        if (session) {
          migrateSnapshotTenant(session.email, session.tenantId);
          setRemoteTenant(session.tenantId);
          setActiveTenant(session.tenantId);
        } else {
          setRemoteTenant(null);
          clearActiveTenant();
        }
        setUser(session);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Verificação automática de atualizações (desktop, no máximo 1×/dia).
  useEffect(() => {
    if (!user || !isUpdateSupported() || !shouldAutoCheck()) return;

    const timer = window.setTimeout(() => {
      checkForUpdate()
        .then((info) => {
          if (!info) return;
          toast(`Versão ${info.version} disponível`, {
            description:
              'Instale para obter as melhorias mais recentes. A aplicação vai reiniciar no fim.',
            duration: 20000,
            action: {
              label: 'Instalar',
              onClick: () => {
                void installUpdateFromToast(info.version);
              },
            },
          });
        })
        .catch(() => {
          // Falhas de rede na verificação automática não interrompem o utilizador.
        });
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [user]);

  const enterApp = (session: AuthSession) => {
    migrateSnapshotTenant(session.email, session.tenantId);
    setRemoteTenant(session.tenantId);
    setActiveTenant(session.tenantId);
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

  const goToLogin = (options?: { email?: string; notice?: string }) => {
    if (options?.email !== undefined) setAuthEmail(options.email);
    setAuthNotice(options?.notice);
    setAuthView('login');
  };

  const handleLogout = async () => {
    await signOut();
    setRemoteTenant(null);
    clearActiveTenant();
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

    return (
      <Login
        onLogin={handleLogin}
        onForgotPassword={() => setAuthView('reset')}
        onCreateAccount={() => setAuthView('signup')}
        initialEmail={authEmail}
        initialNotice={authNotice}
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
        return <Employees key={activeTab} initialView="form" />;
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
        <div className="flex min-h-screen bg-ds-canvas">
        <Sidebar
          activeTab={activeTab === 'add-employee' ? 'employees' : activeTab}
          setActiveTab={navigate}
          userRole={user.role}
        />
        <main className="flex min-h-screen min-w-0 flex-1 flex-col overflow-auto">
          <Header
            onNavigate={navigate}
            title={TAB_LABELS[activeTab] ?? activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
            user={user}
            onLogout={handleLogout}
          />
          <div className="mx-auto w-full max-w-[1420px] p-4 lg:px-7 lg:py-[26px]">
            <ErrorBoundary key={activeTab}>{renderContent()}</ErrorBoundary>
          </div>
        </main>
        </div>
      </NotificationProvider>
    </HrProvider>
  );
}

export default App;
