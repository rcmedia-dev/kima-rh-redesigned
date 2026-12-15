import type {
  Circular,
  CircularAudienceType,
  CircularCategory,
  CircularStatus,
} from '../../mockData';
import { getDeviceId } from '../device';
import { listDocuments, softDeleteDocument, upsertDocument } from './db';
import { getRemoteTenant } from './tenantContext';

const COLLECTION = 'circulars';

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
  tenantId: getRemoteTenant(),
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

export async function loadCirculars(): Promise<Circular[]> {
  const docs = await listDocuments(COLLECTION, { limit: 200 });

  return docs
    .filter((doc) => !doc.deletedAt)
    .map(toCircular)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const dateA = a.publishedAt ?? a.createdAt;
      const dateB = b.publishedAt ?? b.createdAt;
      return dateB.localeCompare(dateA);
    });
}

export async function pushCircular(circular: Circular): Promise<void> {
  await upsertDocument(COLLECTION, circular.id, toData(circular));
}

export async function softDeleteCircular(id: string): Promise<void> {
  await softDeleteDocument(COLLECTION, id);
}
