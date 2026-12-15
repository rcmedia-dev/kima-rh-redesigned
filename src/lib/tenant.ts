/**
 * Identidade do tenant ativo (empresa).
 *
 * O Kima RH é multitenant: cada conta pertence a uma empresa e os dados dessa
 * empresa ficam guardados sob uma chave própria. Nada é partilhado entre
 * empresas no mesmo dispositivo.
 */

export const DEMO_TENANT_ID = 'demo';

const ACTIVE_TENANT_KEY = 'kima-rh-active-tenant';
export const SNAPSHOT_KEY_PREFIX = 'kima-rh-snapshot';
/** Chave antiga, de quando a app tinha uma única empresa por dispositivo. */
export const LEGACY_SNAPSHOT_KEY = 'kima-rh-snapshot';

/** Chave única do snapshot de uma empresa. */
export function snapshotKeyFor(tenantId: string): string {
  return `${SNAPSHOT_KEY_PREFIX}:${tenantId}`;
}

/**
 * ID estável da empresa, derivado do e-mail da conta.
 * Determinístico para que a mesma conta encontre sempre os mesmos dados,
 * mesmo depois de terminar e voltar a iniciar sessão.
 */
export function tenantIdForEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  let first = 0x811c9dc5;
  let second = 0x01000193;

  for (let index = 0; index < normalized.length; index += 1) {
    const code = normalized.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193) >>> 0;
    second = Math.imul(second ^ (code + index), 0x85ebca6b) >>> 0;
  }

  return `empresa-${first.toString(16).padStart(8, '0')}${second.toString(16).padStart(8, '0')}`;
}

let activeTenant: string | null = null;

/** Define a empresa cujos dados a aplicação deve usar. */
export function setActiveTenant(tenantId: string | null): void {
  activeTenant = tenantId;
  try {
    if (tenantId) {
      window.localStorage.setItem(ACTIVE_TENANT_KEY, tenantId);
    } else {
      window.localStorage.removeItem(ACTIVE_TENANT_KEY);
    }
  } catch {
    // Sem localStorage a sessão ativa fica apenas em memória.
  }
}

/** Remove a empresa ativa (fim de sessão). */
export function clearActiveTenant(): void {
  setActiveTenant(null);
}

/**
 * Copia o snapshot do tenant antigo (derivado do e-mail) para o tenant novo
 * (empresa no Supabase), na primeira sessão após a migração. Não apaga o original.
 */
export function migrateSnapshotTenant(email: string, tenantId: string): void {
  if (typeof window === 'undefined') return;

  try {
    const from = snapshotKeyFor(tenantIdForEmail(email));
    const to = snapshotKeyFor(tenantId);
    if (from === to) return;

    const previous = window.localStorage.getItem(from);
    if (previous && !window.localStorage.getItem(to)) {
      window.localStorage.setItem(to, previous);
    }
  } catch {
    // Sem localStorage não há nada a migrar.
  }
}

/** Empresa ativa; no modo de demonstração usa o tenant `demo`. */
export function getActiveTenant(): string {
  if (activeTenant) return activeTenant;
  if (typeof window === 'undefined') return DEMO_TENANT_ID;

  try {
    return window.localStorage.getItem(ACTIVE_TENANT_KEY) || DEMO_TENANT_ID;
  } catch {
    return DEMO_TENANT_ID;
  }
}
