import { createDefaultPayrollRulesConfig } from './defaults';
import type { PayrollRulesConfig } from './types';

/**
 * Normaliza uma configuração de regras salariais vinda de qualquer fonte
 * (snapshot local ou documento remoto do Supabase): acrescenta a tabela
 * de 2027 às contas criadas antes dela existir, sem alterar versões já
 * guardadas/publicadas pelo RH.
 * É idempotente: aplicá-la duas vezes produz o mesmo resultado.
 */
export function normalizePayrollRules(value: unknown): PayrollRulesConfig {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { versions?: unknown }).versions) || !Array.isArray((value as { overrides?: unknown }).overrides)) {
    return createDefaultPayrollRulesConfig();
  }
  const config = value as unknown as PayrollRulesConfig;
  const has2027 = config.versions.some(
    (version) => version.effectiveFrom >= '2027-01' && version.id.includes('2027')
  );
  if (!has2027) {
    const defaults = createDefaultPayrollRulesConfig();
    const version2027 = defaults.versions.find((version) => version.effectiveFrom === '2027-01');
    if (version2027) {
      const maxVersion = Math.max(0, ...config.versions.map((v) => Number(v.version) || 0));
      if (version2027.version <= maxVersion) {
        version2027.version = maxVersion + 1;
      }
      config.versions = [...config.versions, version2027];
    }
  }
  return config;
}
