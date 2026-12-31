/**
 * Equipa e permissões (papel `rh`).
 *
 * - Membros ativos: linhas em `tenant_memberships` com papel `owner` ou `rh`.
 * - Convites pendentes: linhas em `invites` com `role: 'rh'`.
 * - Alterações de permissões e remoção: RPCs SECURITY DEFINER (só o owner).
 */

import { requireSupabase } from './client';
import { newId } from '../id';
import { listDocuments, updateDocument, upsertDocument } from './db';
import { getSessionUser } from './auth';
import { getRemoteTenant } from './tenantContext';
import { generateInviteToken, hashInviteToken, buildInviteLink } from './invites';
import type { Permissions } from '../permissions';

const INVITES = 'invites';
const INVITE_TTL_DAYS = 7;

export interface TeamMember {
  userId: string;
  role: 'owner' | 'rh';
  permissions: Permissions | null;
  email: string;
  displayName: string;
}

export interface TeamInvite {
  id: string;
  name: string;
  email: string;
  permissions: Permissions;
  expiresAt: string;
  createdAt: string;
}

export interface CreatedTeamInvite {
  invite: TeamInvite;
  token: string;
  link: string;
}

const mapError = (error: unknown): Error => {
  const raw =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : error instanceof Error
        ? error.message
        : '';
  if (/not_allowed/i.test(raw)) return new Error('Só a conta principal pode gerir a equipa.');
  if (/member_not_found/i.test(raw)) return new Error('Este membro já não existe na equipa.');
  if (/permission denied|42501/i.test(raw)) {
    return new Error(
      'Sem permissão para gerir a equipa. Aplique a migração supabase/migrations/20261228000000_team_permissions.sql no SQL Editor do Supabase.'
    );
  }
  return new Error(raw || 'Não foi possível concluir a operação.');
};

export async function listTeamMembers(): Promise<TeamMember[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('tenant_memberships')
    .select('user_id, role, permissions, email, display_name, created_at')
    .in('role', ['owner', 'rh'])
    .order('created_at', { ascending: true });
  if (error) throw mapError(error);
  const rows = (data ?? []) as Array<{
    user_id: string;
    role: string;
    permissions?: unknown;
    email?: string | null;
    display_name?: string | null;
  }>;
  return rows.map((row) => ({
    userId: row.user_id,
    role: row.role === 'owner' ? 'owner' : 'rh',
    permissions:
      row.role === 'rh' && row.permissions && typeof row.permissions === 'object'
        ? (row.permissions as Permissions)
        : null,
    email: row.email ?? '',
    displayName: row.display_name ?? '',
  }));
}

export async function updateMemberPermissions(
  userId: string,
  permissions: Permissions
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('update_member_permissions', {
    p_user_id: userId,
    p_permissions: permissions,
  });
  if (error) throw mapError(error);
}

export async function removeTeamMember(userId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('remove_team_member', { p_user_id: userId });
  if (error) throw mapError(error);
}

export async function listTeamInvites(): Promise<TeamInvite[]> {
  const docs = await listDocuments(INVITES, { orderBy: 'createdAt', ascending: false, limit: 500 });
  const now = Date.now();
  return docs
    .filter((doc) => doc.role === 'rh' && doc.status === 'Pendente')
    .filter((doc) => {
      const expires = Date.parse(String(doc.expiresAt ?? ''));
      return Number.isNaN(expires) || expires > now;
    })
    .map((doc) => ({
      id: doc.$id,
      name: String(doc.name ?? ''),
      email: String(doc.email ?? ''),
      permissions: (doc.permissions ?? {}) as Permissions,
      expiresAt: String(doc.expiresAt ?? ''),
      createdAt: String(doc.createdAt ?? ''),
    }));
}

export async function createTeamInvite(input: {
  name: string;
  email: string;
  permissions: Permissions;
}): Promise<CreatedTeamInvite> {
  const tenantId = getRemoteTenant();
  if (!tenantId) {
    throw new Error('Empresa não resolvida. Volte a iniciar sessão para convidar.');
  }
  const user = await getSessionUser();
  const token = generateInviteToken();
  const tokenHash = await hashInviteToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const docId = newId();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();

  await upsertDocument(INVITES, docId, {
    tenantId,
    employeeId: '',
    role: 'rh',
    name,
    email,
    permissions: input.permissions,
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

  return {
    invite: {
      id: docId,
      name,
      email,
      permissions: input.permissions,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    },
    token,
    link: buildInviteLink(token),
  };
}

export async function revokeTeamInvite(inviteId: string): Promise<void> {
  await updateDocument(INVITES, inviteId, {
    status: 'Revogado',
    clientUpdatedAt: new Date().toISOString(),
    originDevice: 'desktop',
  });
}

/**
 * Ouve alterações de membros e convites da empresa (tempo real).
 * Devolve a função para cancelar a subscrição.
 */
export function subscribeToTeamChanges(tenantId: string, onChange: () => void): () => void {
  if (!tenantId) return () => {};
  let closed = false;
  const supabase = requireSupabase();
  const channel = supabase
    .channel(`kima-team-${tenantId}-${newId()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tenant_memberships', filter: `tenant_id=eq.${tenantId}` },
      () => {
        if (!closed) onChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'invites', filter: `tenant_id=eq.${tenantId}` },
      () => {
        if (!closed) onChange();
      }
    )
    .subscribe();
  return () => {
    closed = true;
    void supabase.removeChannel(channel);
  };
}
