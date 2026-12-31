import { getSessionUser } from './auth';
import { newId } from '../id';
import { getDocument, listDocuments, updateDocument, upsertDocument } from './db';
import { requireSupabase } from './client';
import { getRemoteTenant } from './tenantContext';

const COLLECTION = 'invites';
const INVITE_TTL_DAYS = 7;
const TOKEN_BYTES = 32;
const encoder = new TextEncoder();

export type InviteStatus = 'Pendente' | 'Aceite' | 'Expirado' | 'Revogado';

export interface EmployeeInvite {
  id: string;
  tenantId: string;
  employeeId: string;
  email: string;
  status: InviteStatus;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  acceptedAt?: string;
  acceptedByUserId?: string;
}

export interface CreatedInvite {
  invite: EmployeeInvite;
  token: string;
  link: string;
}

type RemoteDocument = Record<string, unknown> & { $id: string };

const toInvite = (doc: RemoteDocument): EmployeeInvite => ({
  id: doc.$id,
  tenantId: String(doc.tenantId ?? ''),
  employeeId: String(doc.employeeId ?? ''),
  email: String(doc.email ?? ''),
  status:
    doc.status === 'Aceite' || doc.status === 'Expirado' || doc.status === 'Revogado'
      ? doc.status
      : 'Pendente',
  expiresAt: String(doc.expiresAt ?? ''),
  createdBy: String(doc.createdBy ?? ''),
  createdAt: String(doc.createdAt ?? ''),
  acceptedAt: typeof doc.acceptedAt === 'string' ? doc.acceptedAt : undefined,
  acceptedByUserId:
    typeof doc.acceptedByUserId === 'string' ? doc.acceptedByUserId : undefined,
});

export function generateInviteToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Este dispositivo não suporta a geração segura de convites.');
  }
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashInviteToken(token: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Este dispositivo não suporta a validação segura de convites.');
  }
  const digest = await subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function buildInviteLink(token: string): string {
  return `kima-rh://invite?token=${encodeURIComponent(token)}`;
}

export async function createInvite(employee: {
  id: string;
  email: string;
}): Promise<CreatedInvite> {
  const tenantId = getRemoteTenant();
  if (!tenantId) {
    throw new Error('Empresa não resolvida. Volte a iniciar sessão para convidar colaboradores.');
  }
  const user = await getSessionUser();
  const token = generateInviteToken();
  const tokenHash = await hashInviteToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const docId = newId();

  await upsertDocument(COLLECTION, docId, {
    tenantId,
    employeeId: employee.id,
    email: employee.email.trim().toLowerCase(),
    tokenHash,
    status: 'Pendente',
    expiresAt: expiresAt.toISOString(),
    createdBy: user?.id ?? '',
    createdAt: now.toISOString(),
    clientUpdatedAt: now.toISOString(),
    originDevice: 'desktop',
    version: 1,
    deletedAt: null,
  });

  const doc = (await getDocument(COLLECTION, docId)) as RemoteDocument | null;
  return {
    invite: toInvite(
      doc ?? ({ $id: docId, employeeId: employee.id, email: employee.email, status: 'Pendente', expiresAt: expiresAt.toISOString(), createdBy: user?.id ?? '', createdAt: now.toISOString(), tenantId } as RemoteDocument)
    ),
    token,
    link: buildInviteLink(token),
  };
}

export async function listEmployeeInvites(employeeId: string): Promise<EmployeeInvite[]> {
  const docs = await listDocuments(COLLECTION, {
    filters: { employeeId },
    orderBy: 'createdAt',
    ascending: false,
    limit: 20,
  });
  return docs.map(toInvite);
}

export async function listTenantInvites(): Promise<EmployeeInvite[]> {
  const docs = await listDocuments(COLLECTION, {
    orderBy: 'createdAt',
    ascending: false,
    limit: 500,
  });
  return docs.map(toInvite);
}

export async function revokeInvite(inviteId: string): Promise<void> {
  await updateDocument(COLLECTION, inviteId, { status: 'Revogado', clientUpdatedAt: new Date().toISOString(), originDevice: 'desktop' });
}

export async function revokePendingInvites(employeeId: string): Promise<void> {
  const invites = await listEmployeeInvites(employeeId);
  const pending = invites.filter((invite) => invite.status === 'Pendente');
  await Promise.all(pending.map((invite) => revokeInvite(invite.id)));
}

export function activePendingInvite(
  invites: EmployeeInvite[],
  now = Date.now()
): EmployeeInvite | null {
  return (
    invites.find(
      (invite) => invite.status === 'Pendente' && Date.parse(invite.expiresAt) > now
    ) ?? null
  );
}

export function hasAcceptedInvite(invites: EmployeeInvite[]): boolean {
  return invites.some((invite) => invite.status === 'Aceite');
}

export { requireSupabase };
