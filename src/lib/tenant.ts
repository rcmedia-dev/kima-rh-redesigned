/**
 * Identidade do tenant (empresa).
 *
 * Não há snapshot local nem tenant "ativo" guardado no dispositivo: a
 * empresa vem sempre da sessão (membership no Supabase, resolvida no
 * login) e todos os dados são lidos/escritos no Supabase.
 */
export const DEMO_TENANT_ID = 'demo';

/**
 * ID determinístico derivado do e-mail, usado apenas como fallback do
 * modo local/demonstração (sem Supabase configurado). No modo remoto o
 * tenant é sempre o da membership do utilizador.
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
