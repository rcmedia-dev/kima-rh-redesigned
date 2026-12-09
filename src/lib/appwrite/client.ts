import { Account, Client, Databases, Storage, Teams } from 'appwrite';
import { syncFailed, syncStarted, syncSucceeded } from './syncStatus';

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
const rawDatabases = new Databases(appwriteClient);

/** Operações à base de dados que alimentam o indicador de sincronização. */
const TRACKED_METHODS = new Set([
  'listDocuments',
  'getDocument',
  'createDocument',
  'updateDocument',
  'deleteDocument',
  'upsertDocument',
]);

/**
 * Envolve as chamadas à base de dados para que o cabeçalho consiga mostrar se
 * a app está a sincronizar, sincronizada ou sem ligação ao servidor.
 */
export const databases = new Proxy(rawDatabases, {
  get(target, property) {
    const value = Reflect.get(target, property, target);

    if (typeof value !== 'function' || !TRACKED_METHODS.has(String(property))) {
      return value;
    }

    return (...args: unknown[]) => {
      syncStarted();
      return (value as (...callArgs: unknown[]) => Promise<unknown>)
        .apply(target, args)
        .then((result) => {
          syncSucceeded();
          return result;
        })
        .catch((error: unknown) => {
          syncFailed(error);
          throw error;
        });
    };
  },
});
export const storage = new Storage(appwriteClient);
export const teams = new Teams(appwriteClient);

export const APPWRITE_DATABASE_ID = 'kima_rh';

/** Bucket onde ficam o logótipo da empresa e as fotos dos colaboradores. */
export const APPWRITE_MEDIA_BUCKET_ID = import.meta.env.VITE_APPWRITE_MEDIA_BUCKET_ID || 'media';

/** Tenant ativo (ID da equipa Appwrite). */
export const APPWRITE_TENANT_ID = import.meta.env.VITE_DEFAULT_TENANT_ID || 'kima-demo';
