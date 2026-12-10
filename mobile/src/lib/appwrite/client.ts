import { Account, Client, Databases, Functions } from 'appwrite';

/**
 * Cliente Appwrite do app do colaborador.
 *
 * Usa apenas a sessão do próprio colaborador (Appwrite Auth). A API key
 * continua a existir só no script de provisionamento, no lado do servidor.
 */
const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() ?? '';
const project = import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim() ?? '';

/** Verdadeiro quando o Appwrite está configurado neste build. */
export const appwriteConfigured = Boolean(endpoint && project);

if (!appwriteConfigured) {
  console.warn(
    '[Kima RH Colaborador] Appwrite não configurado: faltam VITE_APPWRITE_ENDPOINT / VITE_APPWRITE_PROJECT_ID.'
  );
}

export const appwriteClient = new Client()
  .setEndpoint(appwriteConfigured ? endpoint : 'https://appwrite.invalid/v1')
  .setProject(project || 'unconfigured');

export const account = new Account(appwriteClient);
export const databases = new Databases(appwriteClient);
export const functions = new Functions(appwriteClient);

/** Base de dados partilhada com o desktop. */
export const DATABASE_ID = 'kima_rh';

// O tenant ativo vem da sessão (`account.prefs.tenantId`) — ver tenantContext.

/** Function server-side que valida o convite e cria a conta do colaborador. */
export const ACCEPT_INVITE_FUNCTION_ID =
  import.meta.env.VITE_ACCEPT_INVITE_FUNCTION_ID?.trim() || 'accept-invite';
