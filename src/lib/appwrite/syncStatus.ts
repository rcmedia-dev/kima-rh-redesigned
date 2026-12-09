/**
 * Estado global da sincronização com o Appwrite.
 *
 * É alimentado pelas chamadas reais à base de dados (ver o proxy em
 * `client.ts`), por isso reflete o que está a acontecer mesmo quando a UI não
 * tem um estado próprio de cada coleção.
 */

export interface SyncStatusSnapshot {
  /** Chamadas à base de dados ainda em curso. */
  pending: number;
  /** Momento da última chamada concluída com sucesso. */
  lastSuccessAt: number | null;
  /** Momento do último erro (não recuperável de imediato). */
  lastErrorAt: number | null;
  /** Mensagem do último erro, para diagnóstico. */
  lastError: string | null;
}

const initial: SyncStatusSnapshot = {
  pending: 0,
  lastSuccessAt: null,
  lastErrorAt: null,
  lastError: null,
};

let snapshot: SyncStatusSnapshot = initial;
const listeners = new Set<() => void>();

const emit = (next: Partial<SyncStatusSnapshot>) => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
};

/** Erros esperados e tratados pelo chamador não contam como falha de sync. */
const isExpectedError = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 404 || code === 409;
};

export function syncStarted(): void {
  emit({ pending: snapshot.pending + 1 });
}

export function syncSucceeded(): void {
  emit({
    pending: Math.max(0, snapshot.pending - 1),
    lastSuccessAt: Date.now(),
    lastErrorAt: null,
    lastError: null,
  });
}

export function syncFailed(error: unknown): void {
  if (isExpectedError(error)) {
    syncSucceeded();
    return;
  }

  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'Erro desconhecido.';

  emit({
    pending: Math.max(0, snapshot.pending - 1),
    lastErrorAt: Date.now(),
    lastError: message,
  });
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSyncStatus(): SyncStatusSnapshot {
  return snapshot;
}

/** Verdadeiro quando o endpoint e o projeto Appwrite estão configurados. */
export const syncConfigured = Boolean(
  import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() &&
    import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()
);
