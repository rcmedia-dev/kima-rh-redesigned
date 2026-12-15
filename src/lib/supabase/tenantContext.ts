/**
 * Tenant ativo (empresa no Supabase).
 *
 * O tenant vem da sessão: é a linha de `tenant_memberships` do utilizador
 * autenticado, resolvida no início de sessão (ver `provisioning.ts`).
 * Fica num módulo próprio para que os repositórios o leiam **por chamada** —
 * um `const` no topo dos módulos congelaria o valor antes de haver login.
 */
let currentTenantId: string | null = null;

/** Define o tenant ativo; `null` limpa (fim de sessão). */
export function setRemoteTenant(tenantId: string | null): void {
  currentTenantId = tenantId?.trim() || null;
}

/** Tenant ativo, ou '' quando ainda não foi resolvido. */
export function getRemoteTenant(): string {
  return currentTenantId || '';
}

/** Verdadeiro quando existe um tenant resolvido. */
export function hasRemoteTenant(): boolean {
  return Boolean(getRemoteTenant());
}
