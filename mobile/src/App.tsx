import { useEffect, useState } from 'react';
import { CollaboratorPortal } from './components/CollaboratorPortal';
import { restoreSession, signIn, signOut } from './lib/appwrite/auth';
import { acceptInvite, inviteTokenFromLocation } from './lib/appwrite/invite';
import { syncPushIdentity } from './lib/push';
import type { AuthSession } from './lib/session';
import { useKeyboardInset } from './lib/useKeyboardInset';
import { ActivateAccount } from './screens/ActivateAccount';
import { Login } from './screens/Login';

type AuthView = 'login' | 'activate';

function App() {
  useKeyboardInset();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authView, setAuthView] = useState<AuthView>(() =>
    inviteTokenFromLocation() ? 'activate' : 'login'
  );

  // Retoma a sessão guardada pelo Appwrite no dispositivo.
  useEffect(() => {
    let cancelled = false;

    restoreSession()
      .then((current) => {
        if (!cancelled) setSession(current);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Liga/desliga o push no dispositivo conforme a sessão ativa. A OneSignal
  // continua a entregar notificações mesmo com a app fechada.
  useEffect(() => {
    void syncPushIdentity(session?.userId ?? null);
  }, [session?.userId]);

  const handleLogin = async (email: string, password: string) => {
    setSession(await signIn(email, password));
    setAuthView('login');
  };

  const handleActivate = async ({ token, password }: { token: string; password: string }) => {
    const result = await acceptInvite({ token, password });
    setSession(await signIn(result.email, password));
    setAuthView('login');
  };

  const handleLogout = async () => {
    await signOut();
    setSession(null);
    setAuthView('login');
  };

  const handleActivateFromPortal = async () => {
    await signOut();
    setSession(null);
    setAuthView('activate');
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-ds-canvas">
        <div className="grid h-12 w-12 place-items-center rounded-[14px] bg-ds-brand text-[14px] font-semibold text-white">
          RH
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 animate-bounce rounded-full bg-ds-brand" />
          <span
            className="h-2 w-2 animate-bounce rounded-full bg-ds-brand"
            style={{ animationDelay: '150ms' }}
          />
          <span
            className="h-2 w-2 animate-bounce rounded-full bg-ds-brand"
            style={{ animationDelay: '300ms' }}
          />
        </div>
      </div>
    );
  }

  if (!session) {
    if (authView === 'activate') {
      return (
        <ActivateAccount
          onBack={() => setAuthView('login')}
          onActivate={handleActivate}
        />
      );
    }

    return <Login onLogin={handleLogin} onActivate={() => setAuthView('activate')} />;
  }

  return (
    <CollaboratorPortal
      session={session}
      onLogout={() => void handleLogout()}
      onActivate={() => void handleActivateFromPortal()}
    />
  );
}

export default App;
