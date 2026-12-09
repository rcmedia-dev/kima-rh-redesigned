import { useSyncExternalStore } from 'react';
import {
  getSyncStatus,
  subscribeSyncStatus,
  syncConfigured,
} from '../lib/appwrite/syncStatus';

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'synced' | 'error';

export interface SyncStatusView {
  state: SyncState;
  lastSuccessAt: number | null;
  lastError: string | null;
}

/** Estado apresentável do indicador de sincronização do cabeçalho. */
export function useSyncStatus(): SyncStatusView {
  const status = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);

  if (!syncConfigured) {
    return { state: 'disabled', lastSuccessAt: null, lastError: null };
  }

  const failing =
    status.lastErrorAt !== null &&
    (status.lastSuccessAt === null || status.lastErrorAt > status.lastSuccessAt);

  const state: SyncState =
    status.pending > 0
      ? 'syncing'
      : failing
        ? 'error'
        : status.lastSuccessAt !== null
          ? 'synced'
          : 'idle';

  return {
    state,
    lastSuccessAt: status.lastSuccessAt,
    lastError: status.lastError,
  };
}
