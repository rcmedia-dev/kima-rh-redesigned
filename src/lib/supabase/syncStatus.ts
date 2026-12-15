/**
 * Estado global da sincronização com o Supabase.
 *
 * É alimentado pelas chamadas reais à base de dados (ver o helper em
 * `db.ts`), por isso reflete o que está a acontecer mesmo quando a UI não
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

const errorCode = (error: unknown): string | undefined => {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
};

/**
 * Erros esperados e tratados pelo chamador não contam como falha de sync:
 * `23505` (unique_violation — registo já publicado) e `PGRST116`
 * (nenhuma linha — documento ainda não criado).
 */
const isExpectedError = (error: unknown) => {
  const code = errorCode(error);
  return code === '23505' || code === 'PGRST116';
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
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : typeof error === 'string'
          ? error
          : 'Erro desconhecido.';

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

/** Verdadeiro quando a URL e a chave publicável do Supabase estão configuradas. */
export const syncConfigured =
  Boolean(
    import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
      import.meta.env.VITE_SUPABASE_URL?.trim()
  ) &&
  Boolean(
    import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  );
