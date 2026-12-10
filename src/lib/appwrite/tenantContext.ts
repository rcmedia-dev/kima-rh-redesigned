/**
 * Tenant ativo (equipa Appwrite da empresa).
 *
 * O tenant já não é uma constante de build: vem do `account.prefs.tenantId`
 * resolvido no início de sessão. Fica num módulo próprio para que os
 * repositórios o leiam **por chamada** — um `const` no topo dos módulos
 * congelaria o valor antes de haver login.
 *
 * `VITE_DEFAULT_TENANT_ID` é apenas o fallback de desenvolvimento e de contas
 * antigas (criadas antes do provisionamento por empresa).
 */
let currentTenantId: string | null = null;

/** Define o tenant ativo; `null` limpa (fim de sessão). */
export function setRemoteTenant(tenantId: string | null): void {
  currentTenantId = tenantId?.trim() || null;
}

/** Tenant ativo, com fallback para o valor por omissão do build. */
export function getRemoteTenant(): string {
  return currentTenantId || import.meta.env.VITE_DEFAULT_TENANT_ID?.trim() || '';
}

/** Verdadeiro quando existe um tenant resolvido. */
export function hasRemoteTenant(): boolean {
  return Boolean(getRemoteTenant());
}
