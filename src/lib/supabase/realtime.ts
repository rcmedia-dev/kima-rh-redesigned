import { getDeviceId } from '../device';
import { newId } from '../id';
import { requireSupabase, SUPABASE_CONFIGURED } from './client';
import { rowToDocument } from './db';
import { getRemoteTenant } from './tenantContext';

/**
 * Subscrição realtime (postgres_changes) das tabelas Supabase partilhadas com
 * o mobile. O snapshot continua a ser carregado por pull; o realtime serve
 * apenas para disparar mal algo muda, em vez de esperar pelo intervalo.
 */
export const realtimeEnabled = SUPABASE_CONFIGURED;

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

/** O evento foi causado por este próprio desktop (eco do push local). */
export const isOwnOrigin = (payload: Record<string, unknown>) =>
  typeof payload.originDevice === 'string' && payload.originDevice === getDeviceId();

const actionOf = (eventType: string): string => {
  if (eventType === 'INSERT') return 'create';
  if (eventType === 'UPDATE') return 'update';
  if (eventType === 'DELETE') return 'delete';
  return '';
};

export function subscribeToCollection(
  collection: RealtimeCollection,
  handler: (event: CollectionEvent) => void
): () => void {
  if (!realtimeEnabled) return () => {};

  let closed = false;
  const supabase = requireSupabase();
  const tenantId = getRemoteTenant();
  const channelName = `kima-${collection}-${tenantId || 'all'}-${newId()}`;

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: collection,
        ...(tenantId ? { filter: `tenant_id=eq.${tenantId}` } : {}),
      },
      (payload) => {
        if (closed) return;
        const action = actionOf(payload.eventType);
        if (!action) return;
        const row = (payload.new ?? payload.old) as Record<string, unknown> | null;
        if (!row) return;
        let doc: Record<string, unknown>;
        try {
          doc = rowToDocument(row as never) as Record<string, unknown>;
        } catch {
          doc = row;
        }
        const payloadTenant = typeof doc.tenantId === 'string' ? doc.tenantId : '';
        if (payloadTenant && tenantId && payloadTenant !== tenantId) return;
        handler({ action, payload: doc });
      }
    )
    .subscribe((status, err) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('[Kima RH] realtime indisponível; a usar polling.', err);
      }
    });

  return () => {
    closed = true;
    void supabase.removeChannel(channel);
  };
}
