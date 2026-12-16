import {
  ANGOLA_IRPS_EFFECTIVE_FROM,
  createDefaultPayrollRulesConfig,
  createPayrollRulesVersion2027,
} from './defaults';
import type { PayrollRulesConfig } from './types';

/**
 * Normaliza uma configuração de regras salariais vinda de qualquer fonte
 * (snapshot local ou documento remoto do Supabase):
 * - acrescenta a tabela IRPS às contas criadas antes dela existir;
 * - antecipa a vigência da versão IRPS do sistema para dezembro de 2026,
 *   sem alterar versões publicadas pelo RH.
 * É idempotente: aplicá-la duas vezes produz o mesmo resultado.
 */
export function normalizePayrollRules(value: unknown): PayrollRulesConfig {
  if (
    !value ||
    typeof value !== 'object' ||
    !Array.isArray((value as { versions?: unknown }).versions) ||
    !Array.isArray((value as { overrides?: unknown }).overrides)
  ) {
    return createDefaultPayrollRulesConfig();
  }

  const config = value as unknown as PayrollRulesConfig;
  const builtIn = createPayrollRulesVersion2027();

  if (config.versions.some((version) => version.id === builtIn.id)) {
    config.versions = config.versions.map((version) => {
      if (version.id !== builtIn.id || version.effectiveFrom !== '2027-01') return version;
      return {
        ...version,
        name: builtIn.name,
        effectiveFrom: ANGOLA_IRPS_EFFECTIVE_FROM,
        rules: {
          ...version.rules,
          irt: {
            ...version.rules.irt,
            tableVersion: builtIn.rules.irt.tableVersion,
          },
        },
        justification: builtIn.justification,
      };
    });
    return config;
  }

  const maxVersion = Math.max(0, ...config.versions.map((v) => Number(v.version) || 0));
  if (builtIn.version <= maxVersion) {
    builtIn.version = maxVersion + 1;
  }
  config.versions = [...config.versions, builtIn];
  return config;
}
