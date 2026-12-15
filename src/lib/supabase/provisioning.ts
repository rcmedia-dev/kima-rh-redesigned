/**
 * Provisionamento da empresa no Supabase (substitui a antiga Function).
 *
 * Resolve a membership existente do utilizador em `tenant_memberships`;
 * se não existir, cria uma empresa nova: `tenant-{uuid}` + membership
 * `owner` + linha em `tenants` (id = tenantId). Idempotente.
 *
 * A autorização real vem da RLS por membership; nada aqui guarda segredos.
 */

import { requireSupabase } from './client';

export interface ProvisionInput {
  companyName: string;
  nif: string;
  companyEmail: string;
  responsibleName?: string;
}

/** Tenant do utilizador autenticado, a partir das suas memberships. */
export async function resolveTenantForUser(userId: string): Promise<string | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('tenant_memberships')
    .select('tenant_id')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as { tenant_id?: string } | null)?.tenant_id ?? null;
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

  const existing = await resolveTenantForUser(user.id);
  if (existing) return existing;

  const tenantId = `tenant-${crypto.randomUUID()}`;

  const { error: memberError } = await supabase.from('tenant_memberships').insert({
    user_id: user.id,
    tenant_id: tenantId,
    role: 'owner',
  });
  if (memberError) throw memberError;

  const { error: tenantError } = await supabase.from('tenants').upsert(
    {
      id: tenantId,
      tenant_id: tenantId,
      data: {
        name: input.companyName.trim() || 'Kima RH',
        nif: input.nif ?? '',
        email: input.companyEmail ?? '',
        responsibleName: input.responsibleName ?? '',
      },
      client_updated_at: new Date().toISOString(),
      origin_device: 'desktop',
      version: 1,
    },
    { onConflict: 'id' }
  );
  if (tenantError) throw tenantError;

  return tenantId;
}
