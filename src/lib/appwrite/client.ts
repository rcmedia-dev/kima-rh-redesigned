import { Account, Client, Databases, Storage, Teams } from 'appwrite';
import { syncFailed, syncStarted, syncSucceeded } from './syncStatus';

/**
 * Cliente Appwrite para a versão web (online-first).
 *
 * Importante: NÃO usa a API key. O acesso é feito com a sessão do utilizador
 * (Appwrite Auth) e permissões por documento/equipa. A API key só existe no
 * script de provisionamento (server-side).
 */
const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() ?? '';
const project = import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim() ?? '';

/** Verdadeiro quando o build trouxe endpoint e projeto do Appwrite. */
export const APPWRITE_CONFIGURED = Boolean(endpoint && project);

if (!APPWRITE_CONFIGURED) {
  console.warn('[Kima RH] Appwrite não configurado: faltam VITE_APPWRITE_ENDPOINT / VITE_APPWRITE_PROJECT_ID.');
}

// O SDK lança uma exceção com endpoint vazio. Como este módulo é importado
// pelo `App`, essa exceção acontecia antes de qualquer render e deixava a
// janela em branco — sem sequer chegar ao ErrorBoundary. Sem configuração
// usamos um domínio reservado (`.invalid`) só para o cliente ser construível;
// nenhuma chamada deve ser feita nesse estado (ver `isAppwriteConfigured`).
const UNCONFIGURED_ENDPOINT = 'https://appwrite.invalid/v1';

export const appwriteClient = new Client()
  .setEndpoint(APPWRITE_CONFIGURED ? endpoint : UNCONFIGURED_ENDPOINT)
  .setProject(project || 'unconfigured');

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

// O tenant ativo vive em `./tenantContext` (resolvido na sessão, não no build).
