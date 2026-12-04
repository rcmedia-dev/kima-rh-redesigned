import { ID, Permission, Query, Role } from 'appwrite';
import {
  APPWRITE_DATABASE_ID,
  APPWRITE_TENANT_ID,
  account,
  databases,
} from './client';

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

const documentPermissions = [
  Permission.read(Role.team(APPWRITE_TENANT_ID)),
  Permission.update(Role.team(APPWRITE_TENANT_ID)),
  Permission.delete(Role.team(APPWRITE_TENANT_ID)),
];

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

/** Token opaco de 32 bytes, codificado em base64url. */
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

/** SHA-256 do token em hexadecimal (é o único valor guardado na BD). */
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

/** Cria um novo convite pendente para o colaborador. */
export async function createInvite(employee: {
  id: string;
  email: string;
}): Promise<CreatedInvite> {
  const user = await account.get();
  const token = generateInviteToken();
  const tokenHash = await hashInviteToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

  const doc = await databases.createDocument({
    databaseId: APPWRITE_DATABASE_ID,
    collectionId: COLLECTION,
    documentId: ID.unique(),
    data: {
      tenantId: APPWRITE_TENANT_ID,
      employeeId: employee.id,
      email: employee.email.trim().toLowerCase(),
      tokenHash,
      status: 'Pendente',
      expiresAt: expiresAt.toISOString(),
      createdBy: user.$id,
      createdAt: now.toISOString(),
    },
    permissions: documentPermissions,
  });

  return {
    invite: toInvite(doc as unknown as RemoteDocument),
    token,
    link: buildInviteLink(token),
  };
}

/** Convites de um colaborador (mais recentes primeiro). */
export async function listEmployeeInvites(employeeId: string): Promise<EmployeeInvite[]> {
  const response = await databases.listDocuments({
    databaseId: APPWRITE_DATABASE_ID,
    collectionId: COLLECTION,
    queries: [
      Query.equal('tenantId', APPWRITE_TENANT_ID),
      Query.equal('employeeId', employeeId),
      Query.orderDesc('createdAt'),
      Query.limit(20),
    ],
  });

  return (response.documents as unknown as RemoteDocument[]).map(toInvite);
}

/** Todos os convites do tenant (usado para indicadores na lista). */
export async function listTenantInvites(): Promise<EmployeeInvite[]> {
  const response = await databases.listDocuments({
    databaseId: APPWRITE_DATABASE_ID,
    collectionId: COLLECTION,
    queries: [
      Query.equal('tenantId', APPWRITE_TENANT_ID),
      Query.orderDesc('createdAt'),
      Query.limit(500),
    ],
  });

  return (response.documents as unknown as RemoteDocument[]).map(toInvite);
}

/** Revoga um convite pendente. */
export async function revokeInvite(inviteId: string): Promise<void> {
  await databases.updateDocument({
    databaseId: APPWRITE_DATABASE_ID,
    collectionId: COLLECTION,
    documentId: inviteId,
    data: { status: 'Revogado' },
  });
}

/** Revoga todos os convites pendentes do colaborador. */
export async function revokePendingInvites(employeeId: string): Promise<void> {
  const invites = await listEmployeeInvites(employeeId);
  const pending = invites.filter((invite) => invite.status === 'Pendente');

  await Promise.all(pending.map((invite) => revokeInvite(invite.id)));
}

/** Convite pendente e ainda dentro da validade, se existir. */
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

/** Verdadeiro quando o colaborador já ativou o portal. */
export function hasAcceptedInvite(invites: EmployeeInvite[]): boolean {
  return invites.some((invite) => invite.status === 'Aceite');
}
