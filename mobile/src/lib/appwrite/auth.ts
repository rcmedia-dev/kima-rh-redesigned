import { AppwriteException } from 'appwrite';
import type { AuthSession } from '../session';
import { account, appwriteConfigured } from './client';
import { setTenantId } from './tenantContext';

type AppwriteUser = {
  $id: string;
  email: string;
  name: string;
  prefs?: Record<string, unknown>;
};

const toSession = (user: AppwriteUser): AuthSession => {
  const prefs = user.prefs ?? {};
  const prefTenant = typeof prefs.tenantId === 'string' ? prefs.tenantId.trim() : '';
  const tenantId = prefTenant || import.meta.env.VITE_DEFAULT_TENANT_ID?.trim() || '';

  // Os repositórios leem o tenant deste módulo em cada chamada.
  setTenantId(tenantId);

  return {
    userId: user.$id,
    email: user.email,
    name: user.name,
    tenantId,
  };
};

/** Sessão Appwrite ativa, ou null. */
export async function restoreSession(): Promise<AuthSession | null> {
  if (!appwriteConfigured) return null;

  try {
    return toSession(await account.get());
  } catch {
    return null;
  }
}

/** Cria a sessão do colaborador com e-mail/palavra-passe. */
export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (!appwriteConfigured) {
    throw new Error('O acesso online não está configurado nesta instalação.');
  }

  try {
    await account.deleteSession({ sessionId: 'current' });
  } catch {
    // Não havia sessão ativa — ignorar.
  }

  await account.createEmailPasswordSession({ email: email.trim().toLowerCase(), password });
  return toSession(await account.get());
}

/** Termina a sessão do colaborador. */
export async function signOut(): Promise<void> {
  if (!appwriteConfigured) return;

  try {
    await account.deleteSession({ sessionId: 'current' });
  } catch {
    // Sessão já inexistente — ignorar.
  }

  setTenantId(null);
}

/** Mensagem amigável para erros de início de sessão. */
export function describeAuthError(error: unknown): string {
  if (error instanceof AppwriteException) {
    if (error.code === 401) return 'E-mail ou palavra-passe inválidos.';
    if (error.code === 403) return 'Conta sem acesso a esta empresa. Contacte o RH.';
    if (error.code === 429) return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
    return error.message || 'Não foi possível iniciar sessão.';
  }

  if (error instanceof TypeError) {
    return 'Sem ligação ao servidor. Verifique os dados móveis ou o Wi-Fi.';
  }

  return error instanceof Error ? error.message : 'Não foi possível iniciar sessão.';
}
