/**
 * Tenant ativo do colaborador (equipa Appwrite da empresa).
 *
 * Vem de `account.prefs.tenantId`, resolvido no início de sessão — não é uma
 * constante de build, senão todas as empresas partilhariam o mesmo tenant.
 */

let currentTenantId: string | null = null;

export function setTenantId(tenantId: string | null): void {
  currentTenantId = tenantId?.trim() || null;
}

export function getTenantId(): string {
  return currentTenantId || import.meta.env.VITE_DEFAULT_TENANT_ID?.trim() || '';
}
