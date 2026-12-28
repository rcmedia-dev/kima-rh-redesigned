import type { ActivityEntry } from '../../mockData';
import { getDeviceId } from '../device';
import { listDocuments, upsertDocument } from './db';
import { getRemoteTenant } from './tenantContext';

const COLLECTION = 'activity';
/** Quantos registos mais recentes são carregados do servidor. */
export const ACTIVITY_LIMIT = 500;

const KINDS: ActivityEntry['kind'][] = [
  'employee',
  'leave',
  'attendance',
  'payroll',
  'org',
  'event',
  'circular',
  'settings',
];

const nowIso = () => new Date().toISOString();

type RemoteDocument = Record<string, unknown> & { $id: string };

const kindOf = (value: unknown): ActivityEntry['kind'] =>
  KINDS.includes(value as ActivityEntry['kind']) ? (value as ActivityEntry['kind']) : 'org';

const toActivity = (doc: RemoteDocument): ActivityEntry => ({
  id: doc.$id,
  at: typeof doc.at === 'string' ? doc.at : '',
  actor: typeof doc.actor === 'string' ? doc.actor : '',
  message: typeof doc.message === 'string' ? doc.message : '',
  kind: kindOf(doc.kind),
  actorId: typeof doc.actorId === 'string' ? doc.actorId : undefined,
  actorRole: typeof doc.actorRole === 'string' ? doc.actorRole : undefined,
  module: typeof doc.module === 'string' ? doc.module : undefined,
});

const activityData = (entry: ActivityEntry) => ({
  tenantId: getRemoteTenant(),
  at: entry.at || nowIso(),
  actor: entry.actor,
  message: entry.message,
  kind: entry.kind,
  actorId: entry.actorId,
  actorRole: entry.actorRole,
  module: entry.module,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

/** Registos mais recentes do servidor. */
export async function loadRemoteActivity(): Promise<ActivityEntry[]> {
  const docs = await listDocuments(COLLECTION, {
    orderBy: 'at',
    ascending: false,
    limit: ACTIVITY_LIMIT,
  });

  return docs.filter((doc) => !doc.deletedAt).map(toActivity);
}

/** Publica um registo (idempotente pelo ID local; registos são imutáveis). */
export async function pushActivity(entry: ActivityEntry): Promise<void> {
  try {
    await upsertDocument(COLLECTION, entry.id, activityData(entry));
  } catch (error) {
    // 23505 = registo ja publicado (idempotente); outros erros propagam.
    const code = (error as { code?: unknown } | null)?.code;
    if (code === '23505') return;
    throw error;
  }
}
