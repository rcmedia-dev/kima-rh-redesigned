import { Permission, Role } from 'appwrite';
import { account, teams } from './client';
import { getRemoteTenant } from './tenantContext';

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
 *
 * O cache é por tenant: ao mudar de empresa (login/logout) é recarregado.
 */

let cachedUserId: string | null | undefined;
let cachedIsTeamMember: boolean | undefined;
let cachedTenantId: string | null = null;
let inFlight: Promise<void> | null = null;

async function loadIdentity(): Promise<void> {
  const tenantId = getRemoteTenant();
  cachedTenantId = tenantId;
  cachedIsTeamMember = undefined;

  try {
    const user = await account.get();
    cachedUserId = user.$id;
  } catch {
    cachedUserId = null;
  }

  try {
    const list = await teams.list();
    cachedIsTeamMember = Boolean(tenantId) && list.teams.some((team) => team.$id === tenantId);
  } catch {
    cachedIsTeamMember = false;
  }
}

const isFresh = () =>
  cachedTenantId === getRemoteTenant() &&
  cachedUserId !== undefined &&
  cachedIsTeamMember !== undefined;

async function ensureIdentity(): Promise<void> {
  if (isFresh()) return;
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
  cachedTenantId = null;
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

  const tenantId = getRemoteTenant();
  if (cachedIsTeamMember && tenantId) {
    permissions.push(
      Permission.read(Role.team(tenantId)),
      Permission.update(Role.team(tenantId)),
      Permission.delete(Role.team(tenantId))
    );
  }

  return permissions;
}
