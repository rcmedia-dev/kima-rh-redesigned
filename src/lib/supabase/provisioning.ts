/**
 * Provisionamento da empresa no Supabase.
 *
 * A criação de memberships está fechada na RLS. A função
 * `public.provision_company(...)` (SECURITY DEFINER) resolve ou cria a
 * empresa do utilizador autenticado: `tenant-{uuid}` + membership `owner`
 * + linha em `tenants`. É idempotente.
 */

import { requireSupabase } from './client';

export interface ProvisionInput {
  companyName: string;
  nif: string;
  companyEmail: string;
  responsibleName?: string;
}

/** Membership do utilizador: empresa (tenant) e papel (`owner`, `colaborador`). */
export interface UserMembership {
  tenantId: string;
  role: string;
}

export async function resolveMembershipForUser(userId: string): Promise<UserMembership | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('tenant_memberships')
    .select('tenant_id, role')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const row = data as { tenant_id?: string; role?: string } | null;
  if (!row?.tenant_id) return null;
  return { tenantId: row.tenant_id, role: row.role ?? 'owner' };
}

/** Tenant do utilizador autenticado, a partir das suas memberships. */
export async function resolveTenantForUser(userId: string): Promise<string | null> {
  const membership = await resolveMembershipForUser(userId);
  return membership?.tenantId ?? null;
}

/** Cria (ou recupera) a empresa do utilizador e devolve o `tenantId`. */
export async function provisionCompany(input: ProvisionInput): Promise<string> {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('Não foi possível preparar a empresa: sessão inválida.');

  const { data, error } = await supabase.rpc('provision_company', {
    p_company_name: input.companyName.trim() || 'Kima RH',
    p_nif: input.nif ?? '',
    p_company_email: input.companyEmail ?? '',
    p_responsible_name: input.responsibleName ?? '',
  });
  if (error) throw error;

  const tenantId = typeof data === 'string' ? data.trim() : '';
  if (!tenantId) throw new Error('Não foi possível preparar a empresa.');
  return tenantId;
}
