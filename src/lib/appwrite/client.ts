import { Account, Client, Databases, Storage, Teams } from 'appwrite';

/**
 * Cliente Appwrite para a versão web (online-first).
 *
 * Importante: NÃO usa a API key. O acesso é feito com a sessão do utilizador
 * (Appwrite Auth) e permissões por documento/equipa. A API key só existe no
 * script de provisionamento (server-side).
 */
const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT;
const project = import.meta.env.VITE_APPWRITE_PROJECT_ID;

if (!endpoint || !project) {
  console.warn('[Kima RH] Appwrite não configurado: faltam VITE_APPWRITE_ENDPOINT / VITE_APPWRITE_PROJECT_ID.');
}

export const appwriteClient = new Client()
  .setEndpoint(endpoint ?? '')
  .setProject(project ?? '');

export const account = new Account(appwriteClient);
export const databases = new Databases(appwriteClient);
export const storage = new Storage(appwriteClient);
export const teams = new Teams(appwriteClient);

export const APPWRITE_DATABASE_ID = 'kima_rh';

/** Tenant ativo (ID da equipa Appwrite). */
export const APPWRITE_TENANT_ID = import.meta.env.VITE_DEFAULT_TENANT_ID || 'kima-demo';
