import type {
  DeepPartial,
  PayrollPeriod,
  PayrollRuleOverride,
  PayrollRulesConfig,
  PayrollRulesVersion,
  PayrollRuleValues,
  ResolvedRules,
  RuleValidationIssue,
  RuleValidationResult,
} from './types';

/**
 * PayrollRulesEngine — interpreta as configurações e resolve a regra aplicável
 * a um período, categoria e colaborador.
 *
 * As regras globais são versionadas e imutáveis. Categoria e colaborador
 * aplicam apenas `patch`es (alterações parciais) por cima da versão global,
 * preservando a herança: se a taxa global mudar, o colaborador continua a
 * herdar a nova taxa excepto nos campos que tenha sobreposto.
 */

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = cloneValue(item);
    }
    return result as T;
  }
  return value;
}

export const comparePeriods = (a: PayrollPeriod, b: PayrollPeriod): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** Cópia profunda de valores serializáveis usados nas regras. */
export const deepClone = <T>(value: T): T => cloneValue(value);

export const isPeriodEffective = (effectiveFrom: PayrollPeriod, period: PayrollPeriod): boolean =>
  comparePeriods(effectiveFrom, period) <= 0;

/**
 * Funde um patch parcial numa base. Arrays substituem o valor anterior;
 * objectos são fundidos recursivamente; `undefined` não apaga nada.
 */
export function mergeRuleValues<T>(base: T, patch: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return cloneValue((patch === undefined ? base : patch) as T);
  }

  const result: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (value === undefined) continue;

    const current = result[key];
    if (Array.isArray(value)) {
      result[key] = cloneValue(value);
    } else if (isPlainObject(value) && isPlainObject(current)) {
      result[key] = mergeRuleValues(current, value);
    } else {
      result[key] = cloneValue(value);
    }
  }

  return result as T;
}

const compareVersions = (a: PayrollRulesVersion, b: PayrollRulesVersion): number => {
  const byPeriod = comparePeriods(a.effectiveFrom, b.effectiveFrom);
  return byPeriod !== 0 ? byPeriod : a.version - b.version;
};

const compareOverrides = (a: PayrollRuleOverride, b: PayrollRuleOverride): number => {
  const byPeriod = comparePeriods(a.effectiveFrom, b.effectiveFrom);
  return byPeriod !== 0 ? byPeriod : a.version - b.version;
};

/** Versão global activa para o período (a mais recente e eficaz). */
export function selectRulesVersion(
  config: PayrollRulesConfig,
  period: PayrollPeriod
): PayrollRulesVersion | null {
  const candidates = config.versions
    .filter((version) => version.active && isPeriodEffective(version.effectiveFrom, period))
    .sort(compareVersions);

  return candidates.length > 0 ? candidates[candidates.length - 1] : null;
}

/** Overrides aplicáveis, por âmbito, já ordenados por vigência/versão. */
function applicableOverrides(
  config: PayrollRulesConfig,
  scope: PayrollRuleOverride['scope'],
  target: string | undefined,
  period: PayrollPeriod
): PayrollRuleOverride[] {
  if (!target) return [];

  return config.overrides
    .filter(
      (override) =>
        override.active &&
        override.scope === scope &&
        override.target === target &&
        isPeriodEffective(override.effectiveFrom, period)
    )
    .sort(compareOverrides);
}

export interface ResolveRulesInput {
  config: PayrollRulesConfig;
  period: PayrollPeriod;
  category?: string;
  employeeId?: string;
}

/**
 * Resolve a regra final para o período: versão global + patches de categoria
 * + patches de colaborador. Devolve `null` quando não existe versão global
 * eficaz para o período.
 */
export function resolveRules({ config, period, category, employeeId }: ResolveRulesInput): ResolvedRules | null {
  const globalVersion = selectRulesVersion(config, period);
  if (!globalVersion) return null;

  let rules = cloneValue(globalVersion.rules);
  const appliedOverrides: PayrollRuleOverride[] = [];

  const categoryOverrides = applicableOverrides(config, 'category', category, period);
  for (const override of categoryOverrides) {
    rules = mergeRuleValues(rules, override.patch);
    appliedOverrides.push(override);
  }

  const employeeOverrides = applicableOverrides(config, 'employee', employeeId, period);
  for (const override of employeeOverrides) {
    rules = mergeRuleValues(rules, override.patch);
    appliedOverrides.push(override);
  }

  return {
    rules,
    globalVersion,
    appliedOverrides,
  };
}

const isRate = (value: number): boolean =>
  Number.isFinite(value) && value >= 0 && value <= 100;

const push = (
  list: RuleValidationIssue[],
  path: string,
  message: string
): void => {
  list.push({ path, message });
};

/** Valida uma configuração antes de a tornar activa. */
export function validateRules(rules: PayrollRuleValues): RuleValidationResult {
  const errors: RuleValidationIssue[] = [];
  const warnings: RuleValidationIssue[] = [];

  if (!isRate(rules.inss.employeeRate)) {
    push(errors, 'inss.employeeRate', 'A taxa do trabalhador deve estar entre 0% e 100%.');
  }
  if (!isRate(rules.inss.employerRate)) {
    push(errors, 'inss.employerRate', 'A taxa da entidade empregadora deve estar entre 0% e 100%.');
  }

  if (!Number.isFinite(rules.irt.exemptionLimit) || rules.irt.exemptionLimit < 0) {
    push(errors, 'irt.exemptionLimit', 'O limite de isenção deve ser um valor não negativo.');
  }

  const brackets = rules.irt.brackets;
  if (brackets.length === 0) {
    push(errors, 'irt.brackets', 'A tabela de IRT precisa de pelo menos um escalão.');
  }

  brackets.forEach((bracket, index) => {
    const path = `irt.brackets[${index}]`;
    if (!Number.isFinite(bracket.lowerLimit) || bracket.lowerLimit < 0) {
      push(errors, `${path}.lowerLimit`, 'O limite inferior deve ser um valor não negativo.');
    }
    if (!Number.isFinite(bracket.fixed) || bracket.fixed < 0) {
      push(errors, `${path}.fixed`, 'A parcela fixa deve ser um valor não negativo.');
    }
    if (!isRate(bracket.rate)) {
      push(errors, `${path}.rate`, 'A taxa do escalão deve estar entre 0% e 100%.');
    }
    if (bracket.upTo !== null && (!Number.isFinite(bracket.upTo) || bracket.upTo < 0)) {
      push(errors, `${path}.upTo`, 'O limite superior deve ser um valor não negativo.');
    }

    if (index === 0) return;

    const previous = brackets[index - 1];
    if (previous.upTo === null) {
      push(errors, `${path}`, 'Só o último escalão pode não ter limite superior.');
    } else if (bracket.upTo !== null && bracket.upTo <= previous.upTo) {
      push(errors, `${path}.upTo`, 'Os escalões devem estar ordenados por limite superior crescente.');
    }

    if (previous.upTo !== null && bracket.lowerLimit !== previous.upTo) {
      push(
        warnings,
        `${path}.lowerLimit`,
        'O limite inferior da fórmula não coincide com o limite superior do escalão anterior. Confirmar com o contabilista.'
      );
    }
  });

  if (brackets.length > 0 && brackets[brackets.length - 1].upTo !== null) {
    push(errors, `irt.brackets[${brackets.length - 1}].upTo`, 'O último escalão deve ser aberto (sem limite superior).');
  }

  if (!Number.isFinite(rules.lateness.toleranceMinutes) || rules.lateness.toleranceMinutes < 0) {
    push(errors, 'lateness.toleranceMinutes', 'A tolerância de atraso deve ser um valor não negativo.');
  }

  for (const [code, incidence] of Object.entries(rules.components)) {
    const path = `components.${code}`;
    if (!['subject', 'exempt', 'notSubject'].includes(incidence.inss)) {
      push(errors, `${path}.inss`, 'Tratamento de INSS inválido.');
    }
    if (!['subject', 'exempt', 'notSubject', 'exemptUpTo'].includes(incidence.irt)) {
      push(errors, `${path}.irt`, 'Tratamento de IRT inválido.');
    }

    if (incidence.irt === 'exemptUpTo') {
      const limit = incidence.irtExemptLimit;
      if (!limit || limit.type === 'none') {
        push(errors, `${path}.irtExemptLimit`, 'Indique o limite de isenção para a componente.');
      } else if (limit.type === 'fixed' && (!Number.isFinite(limit.amount) || limit.amount < 0)) {
        push(errors, `${path}.irtExemptLimit.amount`, 'O limite fixo deve ser um valor não negativo.');
      } else if (
        limit.type === 'percentOfBaseSalary' &&
        (!Number.isFinite(limit.percent) || limit.percent < 0 || limit.percent > 100)
      ) {
        push(errors, `${path}.irtExemptLimit.percent`, 'A percentagem deve estar entre 0% e 100%.');
      }
    }
  }

  if (!Number.isInteger(rules.rounding.decimalPlaces) || rules.rounding.decimalPlaces < 0 || rules.rounding.decimalPlaces > 6) {
    push(errors, 'rounding.decimalPlaces', 'As casas decimais devem estar entre 0 e 6.');
  }

  return { ok: errors.length === 0, errors, warnings };
}
