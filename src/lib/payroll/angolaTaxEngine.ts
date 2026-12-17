import { getComponentDefinition } from './components';
import { Decimal, D, maxZero, percent, roundDecimal, sumDecimals } from './decimal';
import type {
  ComponentIncidenceRule,
  EarningLine,
  ExemptionLimit,
  IrtBracket,
  IrtRule,
  PayrollComponentResult,
  PayrollRuleValues,
  RoundingRule,
} from './types';

/**
 * AngolaTaxEngine — calcula as bases de incidência, o INSS e o IRT.
 *
 * As bases de INSS e IRT são independentes: a matriz de componentes define,
 * para cada rubrica, se entra em cada base e qual o limite de isenção. O IRT
 * usa a tabela publicada sem suavizar as descontinuidades legais.
 */

interface NormalizedEarning {
  code: string;
  label: string;
  amount: Decimal;
}

interface ComponentDecimalResult {
  code: string;
  label: string;
  amount: Decimal;
  inssBase: Decimal;
  irtBase: Decimal;
  irtExempt: Decimal;
  incidence: ComponentIncidenceRule;
}

export interface IrtCalculation {
  amount: Decimal;
  bracket: IrtBracket | null;
}

export interface AngolaTaxResult {
  components: PayrollComponentResult[];
  gross: number;
  inssBase: number;
  inssEmployee: number;
  inssEmployer: number;
  irtTaxableBase: number;
  irtExemptTotal: number;
  taxableIncome: number;
  irt: number;
  irtBracketId?: string;
  irtBracketLabel?: string;
  irtBracketRate?: number;
  warnings: string[];
}

const normalizeEarnings = (earnings: EarningLine[]): NormalizedEarning[] => {
  const grouped = new Map<string, NormalizedEarning>();

  for (const line of earnings) {
    const code = line.code || 'other';
    const amount = D(Number.isFinite(line.amount) ? line.amount : 0);
    const existing = grouped.get(code);

    if (existing) {
      existing.amount = existing.amount.plus(amount);
    } else {
      grouped.set(code, {
        code,
        label: line.label ?? getComponentDefinition(code).label,
        amount,
      });
    }
  }

  return Array.from(grouped.values());
};

const resolveIncidence = (
  rules: PayrollRuleValues,
  code: string
): ComponentIncidenceRule =>
  rules.components[code] ??
  rules.components.other ??
  getComponentDefinition(code).incidence;

const exemptionLimitValue = (limit: ExemptionLimit | undefined, baseSalary: Decimal): Decimal => {
  if (!limit || limit.type === 'none') return D(0);
  if (limit.type === 'fixed') return D(limit.amount);
  return baseSalary.mul(limit.percent).div(100);
};

/** Escalão aplicável: primeiro cujo limite superior publicado cobre o RC. */
export function findIrtBracket(taxableIncome: Decimal, rule: IrtRule): IrtBracket | null {
  if (rule.brackets.length === 0) return null;
  if (taxableIncome.lte(0)) return rule.brackets[0];

  return (
    rule.brackets.find((bracket) => bracket.upTo === null || taxableIncome.lte(bracket.upTo)) ??
    rule.brackets[rule.brackets.length - 1]
  );
}

/**
 * IRT = parcela fixa + (RC − limite inferior) × taxa.
 * O limite de isenção é respeitado antes de seleccionar o escalão.
 */
export function calculateIrt(
  taxableIncome: Decimal,
  rule: IrtRule,
  rounding: RoundingRule
): IrtCalculation {
  if (rule.brackets.length === 0) return { amount: D(0), bracket: null };

  if (taxableIncome.lte(rule.exemptionLimit)) {
    return { amount: D(0), bracket: findIrtBracket(taxableIncome, rule) };
  }

  const bracket = findIrtBracket(taxableIncome, rule);
  if (!bracket || bracket.rate === 0) {
    return { amount: D(0), bracket };
  }

  const excess = maxZero(taxableIncome.minus(bracket.lowerLimit));
  const amount = roundDecimal(
    D(bracket.fixed).plus(excess.mul(bracket.rate).div(100)),
    rounding
  );

  return { amount: maxZero(amount), bracket };
}

function buildComponents(
  earnings: EarningLine[],
  rules: PayrollRuleValues
): ComponentDecimalResult[] {
  const normalized = normalizeEarnings(earnings);
  const baseSalary = sumDecimals(
    normalized.filter((earning) => earning.code === 'baseSalary').map((earning) => earning.amount)
  );
  const rounding = rules.rounding;

  return normalized.map((earning) => {
    const incidence = resolveIncidence(rules, earning.code);
    const amount = roundDecimal(earning.amount, rounding);

    const inssBase =
      incidence.inss === 'subject' ? amount : D(0);

    let irtExempt = D(0);
    if (incidence.irt === 'exempt' || incidence.irt === 'notSubject') {
      irtExempt = amount;
    } else if (incidence.irt === 'exemptUpTo') {
      const limit = exemptionLimitValue(incidence.irtExemptLimit, baseSalary);
      irtExempt = Decimal.min(amount, limit);
    }
    irtExempt = maxZero(irtExempt);

    return {
      code: earning.code,
      label: earning.label,
      amount,
      inssBase: maxZero(inssBase),
      irtBase: maxZero(amount.minus(irtExempt)),
      irtExempt,
      incidence,
    };
  });
}

export function calculateAngolaTaxes(
  earnings: EarningLine[],
  rules: PayrollRuleValues
): AngolaTaxResult {
  const components = buildComponents(earnings, rules);
  const warnings: string[] = [];

  const gross = sumDecimals(components.map((component) => component.amount));
  const inssBase = sumDecimals(components.map((component) => component.inssBase));
  const irtTaxableBase = sumDecimals(components.map((component) => component.irtBase));
  const irtExemptTotal = sumDecimals(components.map((component) => component.irtExempt));

  const inssEmployee = roundDecimal(
    inssBase.mul(percent(rules.inss.employeeRate)),
    rules.rounding
  );
  const inssEmployer = roundDecimal(
    inssBase.mul(percent(rules.inss.employerRate)),
    rules.rounding
  );

  // Matéria colectável = base de IRT menos o INSS do trabalhador.
  const taxableIncome = maxZero(irtTaxableBase.minus(inssEmployee));
  const irt = calculateIrt(taxableIncome, rules.irt, rules.rounding);

  if (components.length === 0) {
    warnings.push('Sem componentes remuneratórias para calcular.');
  }
  if (!components.some((component) => component.code === 'baseSalary')) {
    warnings.push('Não foi indicado o salário-base; isenções percentuais podem ficar a zero.');
  }
  if (inssEmployee.gt(gross)) {
    warnings.push('O INSS do trabalhador é superior à remuneração bruta.');
  }
  if (irtTaxableBase.lt(inssEmployee)) {
    warnings.push('A remuneração tributável é inferior ao INSS do trabalhador; RC limitado a zero.');
  }

  return {
    components: components.map((component) => ({
      code: component.code,
      label: component.label,
      amount: component.amount.toNumber(),
      inssBase: component.inssBase.toNumber(),
      irtBase: component.irtBase.toNumber(),
      irtExempt: component.irtExempt.toNumber(),
      incidence: component.incidence,
    })),
    gross: gross.toNumber(),
    inssBase: inssBase.toNumber(),
    inssEmployee: inssEmployee.toNumber(),
    inssEmployer: inssEmployer.toNumber(),
    irtTaxableBase: irtTaxableBase.toNumber(),
    irtExemptTotal: irtExemptTotal.toNumber(),
    taxableIncome: taxableIncome.toNumber(),
    irt: irt.amount.toNumber(),
    irtBracketId: irt.bracket?.id,
    irtBracketLabel: irt.bracket?.label,
    irtBracketRate: irt.bracket?.rate,
    warnings,
  };
}
