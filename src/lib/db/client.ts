import Database from '@tauri-apps/plugin-sql';

/** Verdadeiro quando a UI está a correr dentro da app Tauri (desktop). */
export const isDesktop = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let databasePromise: Promise<Database> | null = null;

/**
 * Devolve a ligação SQLite (uma única instância por processo).
 * Só pode ser chamada no desktop; na web usa-se o adaptador Appwrite.
 */
export function getDatabase(): Promise<Database> {
  if (!isDesktop()) {
    return Promise.reject(new Error('SQLite só está disponível na app desktop (Tauri).'));
  }
  if (!databasePromise) {
    databasePromise = Database.load('sqlite:kima.db');
  }
  return databasePromise;
}
