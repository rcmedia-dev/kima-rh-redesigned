import { Realtime } from 'appwrite';
import type { RealtimeResponseEvent, RealtimeSubscription } from 'appwrite';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, appwriteClient } from './client';
import { getRemoteTenant } from './tenantContext';

/**
 * Subscrição realtime (WebSocket) das coleções Appwrite partilhadas com o
 * mobile. O snapshot continua a ser carregado por pull; o realtime serve
 * apenas para o disparar mal algo muda, em vez de esperar pelo intervalo.
 */
export const realtimeEnabled = Boolean(
  import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() &&
    import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()
);

export type RealtimeCollection =
  | 'employees'
  | 'payroll_entries'
  | 'departments'
  | 'roles'
  | 'payroll_rules'
  | 'company_settings'
  | 'activity'
  | 'attendance_records'
  | 'leave_requests'
  | 'shifts'
  | 'shift_assignments'
  | 'events'
  | 'circulars';

export interface CollectionEvent {
  /** `create`, `update` ou `delete`. */
  action: string;
  /** Documento remoto (inclui `originDevice` e `deletedAt`). */
  payload: Record<string, unknown>;
}

let realtime: Realtime | null = null;

const getRealtime = () => {
  if (!realtime) realtime = new Realtime(appwriteClient);
  return realtime;
};

const actionOf = (events: string[]) => {
  const name = events[0]?.split('.').pop() ?? '';
  return name === 'create' || name === 'update' || name === 'delete' ? name : '';
};

/** O evento foi causado por este próprio desktop (eco do push local). */
export const isOwnOrigin = (payload: Record<string, unknown>) =>
  typeof payload.originDevice === 'string' && payload.originDevice === getDeviceId();

/**
 * Escuta as alterações de uma coleção. Devolve a função de limpeza; sem
 * endpoint/projeto configurado devolve um no-op e a app fica only-polling.
 */
export function subscribeToCollection(
  collection: RealtimeCollection,
  handler: (event: CollectionEvent) => void
): () => void {
  if (!realtimeEnabled) return () => {};

  let closed = false;
  let subscription: RealtimeSubscription | null = null;

  const channel = `databases.${APPWRITE_DATABASE_ID}.collections.${collection}.documents`;

  void getRealtime()
    .subscribe(channel, (response: RealtimeResponseEvent<Record<string, unknown>>) => {
      const action = actionOf(response.events ?? []);
      if (!action) return;
      if (closed) return;

      const payload = response.payload ?? {};
      // O canal é por coleção; cada empresa só reage aos seus documentos.
      const payloadTenant = typeof payload.tenantId === 'string' ? payload.tenantId : '';
      if (payloadTenant && payloadTenant !== getRemoteTenant()) return;

      handler({ action, payload });
    })
    .then((created) => {
      if (closed) {
        void created.unsubscribe();
        return;
      }
      subscription = created;
    })
    .catch((error) => {
      // Sem sessão ou realtime desativado no projeto: o poll continua a cobrir.
      console.warn('[Kima RH] realtime indisponível; a usar polling.', error);
    });

  return () => {
    closed = true;
    void subscription?.unsubscribe();
  };
}
