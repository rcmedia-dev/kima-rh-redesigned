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
import { PersonalAreaPage } from './portal/components/PersonalAreaPage';
import { usePortalMeta } from './portal/lib/usePortalMeta';
import type { PortalTab } from './portal/components/portalTypes';
import TeamActivity from './components/TeamActivity';
import Assistant from './components/Assistant';
import { AssistantProvider } from './components/AssistantContext';
import { preloadPiperBackground } from './lib/voice/piperEngine';
import { loadTtsSettings } from './lib/voice/ttsSettings';
import { AssistantDrawer } from './components/AssistantDrawer';
import { ActivateAccount } from './portal/screens/ActivateAccount';
import { acceptInvite, inviteTokenFromLocation } from './portal/lib/supabase/invite';
import { HrProvider } from './store/hr';
import { NotificationProvider } from './lib/notifications';
import { useCompanionRoute, useHashTab } from './lib/router';
import CompanionMobile from './components/CompanionMobile';
import { clearCompanionSession } from './lib/companion/pairing';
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
import type { AuthSession, ResetPasswordInput, SignUpInput } from './lib/auth';
import { canEdit, canView, firstAllowedTab, moduleForTab } from './lib/permissions';
import { ReadOnlyProvider } from './lib/readOnly';
import { subscribeToTeamChanges } from './lib/supabase/team';

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Visão Geral',
  assistant: 'Assistente Kima',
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
  inicio: 'Início',
  ponto: 'Ponto',
  escalas: 'Escalas',
  ferias: 'Férias',
  recibos: 'Recibos',
  perfil: 'Perfil',
  'team-activity': 'Atividade da equipa',
};

const PERSONAL_TABS: PortalTab[] = ['inicio', 'ponto', 'escalas', 'ferias', 'recibos', 'perfil'];
const isPersonalTab = (tab: string): tab is PortalTab =>
  (PERSONAL_TABS as string[]).includes(tab);

type AuthView = 'login' | 'signup' | 'reset' | 'activate';

/** Ecrã largo (desktop): o colaborador usa o shell único do RH. */
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return isDesktop;
}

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
  const companion = useCompanionRoute();
  const [user, setUser] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authView, setAuthView] = useState<AuthView>(readAuthView);
  const [authEmail, setAuthEmail] = useState('');
  const [authNotice, setAuthNotice] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const portalMeta = usePortalMeta(
    user
      ? {
          userId: user.userId ?? '',
          email: user.email,
          name: user.name,
          tenantId: user.tenantId,
          memberRole: user.memberRole,
        }
      : null
  );

  // Voz Piper: descarrega e aquece o motor em idle ao abrir o site, sem
  // bloquear a UI; respeita "economia de dados"/redes 2G do utilizador.
  useEffect(() => {
    const settings = loadTtsSettings();
    if (settings.engine !== 'piper') return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (connection?.saveData || connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g') {
      return;
    }
    const start = () => preloadPiperBackground(settings.voiceId, settings.speed);
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(start, 1500);
    return () => window.clearTimeout(id);
  }, []);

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
    // noutra aba/dispositivo.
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

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // Papel RH: se a conta principal alterar as permissões, a sessão e o menu
  // atualizam-se em tempo real.
  useEffect(() => {
    if (!user || user.memberRole !== 'rh') return;
    return subscribeToTeamChanges(user.tenantId, () => {
      void restoreSession()
        .then((session) => {
          if (session && session.tenantId === user.tenantId) {
            setRemoteTenant(session.tenantId);
            setUser(session);
          }
        })
        .catch(() => {
          // Falha transitória: mantém as permissões atuais.
        });
    });
  }, [user]);

  // Sem permissão para a aba atual: vai para a primeira aba permitida.
  useEffect(() => {
    if (!user || companion.active) return;

    if (user.role === 'employee') {
      if (!isPersonalTab(activeTab)) navigate('inicio');
      return;
    }

    if (activeTab === 'team-activity') {
      if (user.memberRole !== 'owner') {
        const first = firstAllowedTab(user.permissions);
        if (first && first !== activeTab) navigate(first);
      }
      return;
    }

    if (activeTab === 'assistant') {
      return;
    }

    if (isPersonalTab(activeTab)) {
      const hidePonto =
        !portalMeta.hasEmployee ||
        portalMeta.pointSettings.enabled === false ||
        portalMeta.pointSettings.method === 'Biométrico';
      if (activeTab === 'ponto' && hidePonto && !portalMeta.loading) navigate('inicio');
      return;
    }

    if (!canView(user.permissions, moduleForTab(activeTab))) {
      const first = firstAllowedTab(user.permissions);
      if (first && first !== activeTab) navigate(first);
    }
  }, [
    user,
    activeTab,
    companion.active,
    navigate,
    portalMeta.loading,
    portalMeta.hasEmployee,
    portalMeta.pointSettings.enabled,
    portalMeta.pointSettings.method,
  ]);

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
    // Quem entrou pelo QR do companheiro fica no ecrã do telemóvel.
    if (companion.active) return;
    if (session.role === 'admin') {
      navigate(firstAllowedTab(session.permissions) || 'settings');
    } else {
      navigate('inicio');
    }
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
    clearCompanionSession();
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

  // Companheiro no telemóvel: ecrã próprio, antes do portal/painel.
  if (companion.active) {
    return (
      <CompanionMobile
        token={companion.token}
        userEmail={user.email}
        onExit={() => {
          window.location.hash = user.role === 'employee' ? '/inicio' : '/dashboard';
        }}
      />
    );
  }

  const portalSession = {
    userId: user.userId ?? '',
    email: user.email,
    name: user.name,
    tenantId: user.tenantId,
    memberRole: user.memberRole,
  };
  const handleActivateFromPortal = () => {
    void handleLogout();
    setAuthView('activate');
  };

  // No telemóvel o colaborador mantém o portal atual, sem alterações de UI.
  if (user.role === 'employee' && !isDesktop) {
    return (
      <CollaboratorPortal
        session={portalSession}
        onLogout={() => void handleLogout()}
        onActivate={handleActivateFromPortal}
      />
    );
  }

  const activeModule = moduleForTab(activeTab);
  const isPersonal = isPersonalTab(activeTab);
  const isTeamActivity = activeTab === 'team-activity';
  const isAssistant = activeTab === 'assistant';
  const canSeeTab =
    isPersonal ||
    isAssistant ||
    (isTeamActivity ? user.memberRole === 'owner' : canView(user.permissions, activeModule));
  const readOnlyTab =
    isPersonal || isTeamActivity || isAssistant ? false : !canEdit(user.permissions, activeModule);
  const pointTabVisible =
    portalMeta.hasEmployee &&
    portalMeta.pointSettings.enabled !== false &&
    portalMeta.pointSettings.method !== 'Biométrico';
  const personalTabs = portalMeta.hasEmployee
    ? ['inicio', ...(pointTabVisible ? ['ponto'] : []), 'escalas', 'ferias', 'recibos', 'perfil']
    : [];

  const renderContent = () => {
    if (user.role === 'employee') {
      return (
        <PersonalAreaPage
          session={portalSession}
          tab={isPersonal ? activeTab : 'inicio'}
          onNavigate={(tab) => navigate(tab)}
          onLogout={() => void handleLogout()}
          onActivate={handleActivateFromPortal}
        />
      );
    }

    if (isPersonal) {
      return (
        <PersonalAreaPage
          session={portalSession}
          tab={activeTab}
          onNavigate={(tab) => navigate(tab)}
          onLogout={() => void handleLogout()}
        />
      );
    }

    if (isTeamActivity) {
      return user.memberRole === 'owner' ? <TeamActivity /> : null;
    }

    if (isAssistant) {
      return <Assistant onNavigate={navigate} userName={user.name} />;
    }

    if (!canSeeTab) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="max-w-sm rounded-ds border border-ds-line bg-ds-surface px-8 py-10 text-center">
            <h2 className="text-ds-title text-ds-ink">Sem acesso a nenhum módulo</h2>
            <p className="mt-1 text-ds-body text-ds-muted">
              A sua conta ainda não tem permissões atribuídas. Peça à conta principal para atribuir
              os módulos que precisa.
            </p>
          </div>
        </div>
      );
    }
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard onNavigate={navigate} userName={user.name} />;
      case 'approvals':
        return <Approvals onNavigate={navigate} />;
      case 'employees':
        return <Employees key={activeTab} onNavigate={navigate} />;
      case 'add-employee':
        return <Employees key={activeTab} initialView="choice" onNavigate={navigate} />;
      case 'roles':
        return <Roles key={activeTab} onNavigate={navigate} />;
      case 'departments':
        return <Departments key={activeTab} onNavigate={navigate} />;
      case 'attendance':
        return <Attendance key={activeTab} />;
      case 'shift':
        return <Shifts key={activeTab} onNavigate={navigate} />;
      case 'leave':
        return <Leave key={activeTab} onNavigate={navigate} />;
      case 'events-schedule':
        return <Events key={activeTab} />;
      case 'payroll':
        return <Payroll key={activeTab} />;
      case 'settings':
        return (
          <Settings
            key={activeTab}
            canManageTeam={user.memberRole === 'owner'}
            currentUser={{ userId: user.userId, name: user.name, email: user.email }}
          />
        );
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
      permissions={user.permissions}
      memberRole={user.memberRole}
      userId={user.userId}
    >
      <NotificationProvider key={user.tenantId} tenantId={user.tenantId}>
        <AssistantProvider>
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
          permissions={user.permissions}
          personalTabs={personalTabs}
          canSeeTeamActivity={user.memberRole === 'owner'}
          mobileOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className={`flex min-h-screen min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto focus:outline-none lg:overflow-auto${activeTab === 'dashboard' || activeTab === 'approvals' || activeTab === 'employees' || activeTab === 'add-employee' ? ' dash-main' : ''}`}
        >
          <Header
            onNavigate={navigate}
            title={TAB_LABELS[activeTab] ?? activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
            user={user}
            onLogout={handleLogout}
            onMenu={() => setSidebarOpen(true)}
            menuOpen={sidebarOpen}
            onCanvas={activeTab === 'dashboard' || activeTab === 'approvals' || activeTab === 'employees' || activeTab === 'add-employee'}
            profileTab={user.role === 'employee' || portalMeta.hasEmployee ? 'perfil' : 'settings'}
            showSettings={user.role !== 'employee' && canView(user.permissions, 'settings')}
          />
          <div className="mx-auto w-full min-w-0 max-w-[1420px] p-3 sm:p-4 lg:px-7 lg:py-[26px]">
            <ReadOnlyProvider readOnly={readOnlyTab}>
              {!readOnlyTab ? null : (
                <div
                  role="status"
                  className="mb-4 flex items-start gap-2 rounded-ds border border-ds-info/30 bg-ds-info-soft px-4 py-3 text-ds-sm text-ds-info-ink"
                >
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-current text-[10px] font-bold">
                    i
                  </span>
                  <span>
                    <span className="font-semibold">Apenas leitura.</span> O seu papel não permite
                    alterar neste módulo. Os botões de ação estão desactivados.
                  </span>
                </div>
              )}
              <ErrorBoundary key={activeTab}>{renderContent()}</ErrorBoundary>
            </ReadOnlyProvider>
          </div>
        </main>
        </div>
        {user.role !== 'employee' && (
          <AssistantDrawer activeTab={activeTab} onNavigate={navigate} />
        )}
        </AssistantProvider>
      </NotificationProvider>
    </HrProvider>
  );
}

export default App;
