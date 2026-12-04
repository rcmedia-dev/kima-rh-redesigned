import { AppwriteException, Permission, Query, Role } from 'appwrite';
import type {
  Circular,
  CircularAudienceType,
  CircularCategory,
  CircularStatus,
} from '../../mockData';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, APPWRITE_TENANT_ID, databases } from './client';

const DB = APPWRITE_DATABASE_ID;
const TENANT = APPWRITE_TENANT_ID;
const COLLECTION = 'circulars';

const documentPermissions = [
  Permission.read(Role.team(TENANT)),
  Permission.update(Role.team(TENANT)),
  Permission.delete(Role.team(TENANT)),
];

type RemoteDocument = Record<string, unknown> & {
  $id: string;
  $createdAt?: string;
  $updatedAt?: string;
  deletedAt?: string | null;
};

const nowIso = () => new Date().toISOString();
const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const toCategory = (value: unknown): CircularCategory => {
  switch (value) {
    case 'Salários':
    case 'Manutenção':
    case 'RH':
    case 'Urgente':
      return value;
    default:
      return 'Geral';
  }
};

const toAudience = (value: unknown): CircularAudienceType => {
  switch (value) {
    case 'Departamentos':
    case 'Colaboradores':
      return value;
    default:
      return 'Todos';
  }
};

const toStatus = (value: unknown): CircularStatus => {
  switch (value) {
    case 'Publicado':
    case 'Arquivado':
      return value;
    default:
      return 'Rascunho';
  }
};

export const toCircular = (doc: RemoteDocument): Circular => ({
  id: doc.$id,
  title: str(doc.title),
  category: toCategory(doc.category),
  summary: str(doc.summary),
  bodyHtml: str(doc.bodyHtml, '<p></p>'),
  bodyText: str(doc.bodyText),
  audienceType: toAudience(doc.audienceType),
  audienceDepartments: stringArray(doc.audienceDepartments),
  audienceEmployeeIds: stringArray(doc.audienceEmployeeIds),
  status: toStatus(doc.status),
  pinned: Boolean(doc.pinned),
  publishedAt: str(doc.publishedAt) || undefined,
  expiresAt: str(doc.expiresAt) || undefined,
  authorId: str(doc.authorId),
  authorName: str(doc.authorName),
  createdAt: str(doc.$createdAt) || nowIso(),
});

const toData = (circular: Circular) => ({
  tenantId: TENANT,
  title: circular.title,
  category: circular.category,
  summary: circular.summary,
  bodyHtml: circular.bodyHtml,
  bodyText: circular.bodyText,
  audienceType: circular.audienceType,
  audienceDepartments: circular.audienceDepartments,
  audienceEmployeeIds: circular.audienceEmployeeIds,
  status: circular.status,
  pinned: circular.pinned,
  publishedAt: circular.publishedAt ?? null,
  expiresAt: circular.expiresAt ?? null,
  authorId: circular.authorId,
  authorName: circular.authorName,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

const isNotFound = (error: unknown) =>
  error instanceof AppwriteException && error.code === 404;

export async function loadCirculars(): Promise<Circular[]> {
  try {
    const response = await databases.listDocuments(DB, COLLECTION, [
      Query.equal('tenantId', TENANT),
      Query.limit(200),
    ]);

    return (response.documents as unknown as RemoteDocument[])
      .filter((doc) => !doc.deletedAt)
      .map(toCircular)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        const dateA = a.publishedAt ?? a.createdAt;
        const dateB = b.publishedAt ?? b.createdAt;
        return dateB.localeCompare(dateA);
      });
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

export async function pushCircular(circular: Circular): Promise<void> {
  const data = toData(circular);

  try {
    await databases.updateDocument(DB, COLLECTION, circular.id, data, documentPermissions);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await databases.createDocument(DB, COLLECTION, circular.id, data, documentPermissions);
  }
}

export async function softDeleteCircular(id: string): Promise<void> {
  try {
    await databases.updateDocument(
      DB,
      COLLECTION,
      id,
      { deletedAt: nowIso(), clientUpdatedAt: nowIso(), originDevice: getDeviceId() },
      documentPermissions
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}
