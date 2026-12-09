import { Permission, Role } from 'appwrite';
import { account, APPWRITE_TENANT_ID, teams } from './client';

/**
 * Permissões dos documentos partilhados.
 *
 * Regra do Appwrite: um utilizador só pode conceder permissões que ele próprio
 * tem. Se a conta não for membro da equipa do tenant, qualquer escrita com
 * `read("team:...")` falha com 401 — era a causa de os dados nunca chegarem à
 * base de dados e, por isso, não aparecerem noutro dispositivo.
 *
 * Por isso:
 * - a conta recebe sempre permissões explícitas (lê/escreve os seus dados em
 *   qualquer dispositivo onde inicie sessão);
 * - as permissões da equipa só são incluídas quando a conta é realmente membro
 *   (necessárias para o app do colaborador ler os dados partilhados).
 */

let cachedUserId: string | null | undefined;
let cachedIsTeamMember: boolean | undefined;
let inFlight: Promise<void> | null = null;

async function loadIdentity(): Promise<void> {
  if (cachedUserId !== undefined && cachedIsTeamMember !== undefined) return;

  try {
    const user = await account.get();
    cachedUserId = user.$id;
  } catch {
    cachedUserId = null;
  }

  try {
    const list = await teams.list();
    cachedIsTeamMember = list.teams.some((team) => team.$id === APPWRITE_TENANT_ID);
  } catch {
    cachedIsTeamMember = false;
  }
}

async function ensureIdentity(): Promise<void> {
  if (cachedUserId !== undefined && cachedIsTeamMember !== undefined) return;
  if (!inFlight) {
    inFlight = loadIdentity().finally(() => {
      inFlight = null;
    });
  }
  await inFlight;
}

/** Esquece a identidade em cache (após login/logout). */
export function resetPermissionCache(): void {
  cachedUserId = undefined;
  cachedIsTeamMember = undefined;
  inFlight = null;
}

/** Permissões para ler/escrever os documentos do tenant. */
export async function buildDocumentPermissions(): Promise<string[]> {
  await ensureIdentity();

  const permissions: string[] = [];

  if (cachedUserId) {
    permissions.push(
      Permission.read(Role.user(cachedUserId)),
      Permission.update(Role.user(cachedUserId)),
      Permission.delete(Role.user(cachedUserId))
    );
  }

  if (cachedIsTeamMember) {
    permissions.push(
      Permission.read(Role.team(APPWRITE_TENANT_ID)),
      Permission.update(Role.team(APPWRITE_TENANT_ID)),
      Permission.delete(Role.team(APPWRITE_TENANT_ID))
    );
  }

  return permissions;
}
