import { AppwriteException, Query } from 'appwrite';
import type { ActivityEntry } from '../../mockData';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, databases } from './client';
import { getRemoteTenant } from './tenantContext';
import { buildDocumentPermissions } from './permissions';

const DB = APPWRITE_DATABASE_ID;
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
});

const activityData = (entry: ActivityEntry) => ({
  tenantId: getRemoteTenant(),
  at: entry.at || nowIso(),
  actor: entry.actor,
  message: entry.message,
  kind: entry.kind,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

/** Registos mais recentes do servidor. */
export async function loadRemoteActivity(): Promise<ActivityEntry[]> {
  const response = await databases.listDocuments(DB, COLLECTION, [
    Query.equal('tenantId', getRemoteTenant()),
    Query.orderDesc('at'),
    Query.limit(ACTIVITY_LIMIT),
  ]);

  return (response.documents as unknown as RemoteDocument[])
    .filter((doc) => !doc.deletedAt)
    .map(toActivity);
}

/** Publica um registo (idempotente pelo ID local; registos são imutáveis). */
export async function pushActivity(entry: ActivityEntry): Promise<void> {
  try {
    await databases.createDocument(
      DB,
      COLLECTION,
      entry.id,
      activityData(entry),
      await buildDocumentPermissions()
    );
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 409) return;
    throw error;
  }
}
