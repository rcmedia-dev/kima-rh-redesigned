import { calculateAngolaTaxes } from './angolaTaxEngine';
import { getComponentDefinition } from './components';
import { Decimal, D, maxZero, roundDecimal, sumDecimals } from './decimal';
import type {
  AbsenceRecord,
  LatenessRecord,
  PayrollBreakdownLine,
  PayrollCalculationInput,
  PayrollCalculationResult,
  PayrollRuleValues,
} from './types';

/**
 * PayrollCalculationEngine — calcula remunerações, faltas, atrasos,
 * descontos e salário líquido.
 *
 * A ordem segue a especificação funcional:
 * 1) salário-base e complementos, 2) subsídios e abonos, 3) faltas,
 * 4) atrasos, 5) base INSS, 6) INSS, 7) rendimento colectável, 8) IRT,
 * 9) outros descontos, 10) líquido.
 */

const DEFAULT_WEEKLY_HOURS = 40;
const DEFAULT_DAILY_HOURS = 8;
const MINUTES_IN_HOUR = 60;

const validHours = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;

export const parseTimeToMinutes = (value: string | undefined): number | null => {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * MINUTES_IN_HOUR + minutes;
};

/**
 * Minutos efectivos de atraso. Quando `minutes` vem preenchido é usado como
 * valor já efectivo; caso contrário calcula-se `entrada real − entrada
 * prevista − tolerância`, sem transformar a tolerância em penalização.
 */
export function calculateLateMinutes(
  records: LatenessRecord[],
  toleranceMinutes: number
): number {
  const tolerance = Number.isFinite(toleranceMinutes) ? Math.max(0, toleranceMinutes) : 0;

  return records.reduce((total, record) => {
    if (typeof record.minutes === 'number' && Number.isFinite(record.minutes)) {
      return total + Math.max(0, Math.round(record.minutes));
    }

    const expected = parseTimeToMinutes(record.expectedStart);
    const actual = parseTimeToMinutes(record.actualEntry);
    if (expected === null || actual === null) return total;

    const rawLate = actual - expected;
    return total + Math.max(0, rawLate - tolerance);
  }, 0);
}

/** Horas de ausência a descontar, respeitando faltas justificadas. */
export function calculateAbsenceHours(
  records: AbsenceRecord[],
  rules: PayrollRuleValues
): { hours: Decimal; count: number } {
  const relevant = rules.absences.ignoreJustified
    ? records.filter((record) => !record.justified)
    : records;

  const hours = sumDecimals(
    relevant.map((record) => maxZero(D(Number.isFinite(record.hours) ? record.hours : 0)))
  );

  return { hours, count: relevant.length };
}

/** Salário/hora legal: `Sm × 12 / (52 × Hs)`. */
export function computeHourlyRate(baseSalary: number, weeklyHours: number): Decimal {
  const hours = validHours(weeklyHours, DEFAULT_WEEKLY_HOURS);
  return D(baseSalary).mul(12).div(D(52).mul(hours));
}

export function computeDailyRate(hourlyRate: Decimal, dailyHours: number): Decimal {
  const hours = validHours(dailyHours, DEFAULT_DAILY_HOURS);
  return hourlyRate.mul(hours);
}

const sumBaseSalary = (input: PayrollCalculationInput): Decimal =>
  sumDecimals(
    input.earnings
      .filter((earning) => earning.code === 'baseSalary')
      .map((earning) => D(Number.isFinite(earning.amount) ? earning.amount : 0))
  );

const buildBreakdown = (
  input: PayrollCalculationInput,
  taxes: ReturnType<typeof calculateAngolaTaxes>,
  values: {
    absenceHours: number;
    absenceDeductions: number;
    lateMinutes: number;
    lateDeductions: number;
    otherDeductions: number;
    net: number;
  }
): PayrollBreakdownLine[] => {
  const lines: PayrollBreakdownLine[] = [];

  for (const component of taxes.components) {
    const definition = getComponentDefinition(component.code);
    lines.push({
      order: component.code === 'baseSalary' ? 1 : 2,
      label: component.label || definition.label,
      kind: 'earning',
      amount: component.amount,
    });
  }

  lines.push({
    order: 3,
    label: 'Desconto de faltas',
    kind: 'deduction',
    amount: values.absenceDeductions,
    detail: `${values.absenceHours.toFixed(2)} h de ausência`,
  });

  lines.push({
    order: 4,
    label: 'Desconto de atrasos',
    kind: 'deduction',
    amount: values.lateDeductions,
    detail: `${values.lateMinutes} min efectivos`,
  });

  lines.push({
    order: 5,
    label: 'Base de INSS',
    kind: 'info',
    amount: taxes.inssBase,
    detail: `${input.rules.inss.employeeRate}% trabalhador · ${input.rules.inss.employerRate}% empresa`,
  });

  lines.push({
    order: 6,
    label: 'INSS do trabalhador',
    kind: 'deduction',
    amount: taxes.inssEmployee,
  });

  lines.push({
    order: 7,
    label: 'Rendimento colectável',
    kind: 'info',
    amount: taxes.taxableIncome,
    detail: `Remuneração tributável ${taxes.irtTaxableBase.toFixed(2)} − INSS ${taxes.inssEmployee.toFixed(2)}`,
  });

  lines.push({
    order: 8,
    label: input.rules.irt.tableVersion.includes('IRPS') ? 'IRPS' : 'IRT',
    kind: 'deduction',
    amount: taxes.irt,
    detail: taxes.irtBracketLabel ?? 'Escalão não aplicável',
  });

  lines.push({
    order: 9,
    label: 'Outros descontos',
    kind: 'deduction',
    amount: values.otherDeductions,
  });

  lines.push({
    order: 10,
    label: 'Salário líquido',
    kind: 'info',
    amount: values.net,
  });

  return lines;
};

export function calculatePayroll(input: PayrollCalculationInput): PayrollCalculationResult {
  const rules = input.rules;
  const rounding = rules.rounding;
  const weeklyHours = validHours(input.weeklyHours, DEFAULT_WEEKLY_HOURS);
  const dailyHours = validHours(input.dailyHours, DEFAULT_DAILY_HOURS);

  const warnings: string[] = [];

  if (!input.weeklyHours || input.weeklyHours <= 0) {
    warnings.push(`Horário semanal inválido; usado ${DEFAULT_WEEKLY_HOURS}h por omissão.`);
  }
  if (!input.dailyHours || input.dailyHours <= 0) {
    warnings.push(`Horário diário inválido; usado ${DEFAULT_DAILY_HOURS}h por omissão.`);
  }

  const taxes = calculateAngolaTaxes(input.earnings, rules);
  warnings.push(...taxes.warnings);

  const baseSalary = sumBaseSalary(input);
  if (baseSalary.lte(0)) {
    warnings.push('Salário-base ausente ou zero; faltas e atrasos não produzem desconto.');
  }

  const hourlyRate = computeHourlyRate(baseSalary.toNumber(), weeklyHours);
  const dailyRate = computeDailyRate(hourlyRate, dailyHours);

  const lateMinutes = calculateLateMinutes(input.lateness ?? [], rules.lateness.toleranceMinutes);
  const lateDeductions = roundDecimal(
    rules.lateness.method === 'daily'
      ? dailyRate.mul(D(lateMinutes)).div(D(dailyHours * MINUTES_IN_HOUR))
      : hourlyRate.mul(D(lateMinutes)).div(MINUTES_IN_HOUR),
    rounding
  );

  const absences = calculateAbsenceHours(input.absences ?? [], rules);
  const absenceDeductions = roundDecimal(hourlyRate.mul(absences.hours), rounding);

  const otherDeductions = roundDecimal(
    sumDecimals(
      (input.otherDeductions ?? []).map((deduction) =>
        maxZero(D(Number.isFinite(deduction.amount) ? deduction.amount : 0))
      )
    ),
    rounding
  );

  const gross = D(taxes.gross);
  const inssEmployee = D(taxes.inssEmployee);
  const inssEmployer = D(taxes.inssEmployer);
  const irt = D(taxes.irt);

  const totalDeductions = inssEmployee
    .plus(irt)
    .plus(absenceDeductions)
    .plus(lateDeductions)
    .plus(otherDeductions);

  const netRaw = gross.minus(totalDeductions);
  if (netRaw.isNegative()) {
    warnings.push('Os descontos excedem a remuneração bruta; líquido limitado a zero.');
  }
  const net = maxZero(roundDecimal(netRaw, rounding));
  const employerCost = gross.plus(inssEmployer);

  const resultValues = {
    absenceHours: absences.hours.toNumber(),
    absenceDeductions: absenceDeductions.toNumber(),
    lateMinutes,
    lateDeductions: lateDeductions.toNumber(),
    otherDeductions: otherDeductions.toNumber(),
    net: net.toNumber(),
  };

  return {
    employeeId: input.employeeId,
    employeeName: input.employeeName ?? input.employeeId,
    period: input.period,
    currency: 'AOA',
    ruleSetId: input.ruleSetId ?? 'default',
    ruleVersion: input.ruleVersion ?? 0,
    components: taxes.components,
    gross: gross.toNumber(),
    hourlyRate: roundDecimal(hourlyRate, { decimalPlaces: 6, mode: 'halfUp' }).toNumber(),
    dailyRate: roundDecimal(dailyRate, { decimalPlaces: 6, mode: 'halfUp' }).toNumber(),
    inssBase: taxes.inssBase,
    inssEmployee: inssEmployee.toNumber(),
    inssEmployer: inssEmployer.toNumber(),
    irtTaxableBase: taxes.irtTaxableBase,
    irtExemptTotal: taxes.irtExemptTotal,
    taxableIncome: taxes.taxableIncome,
    irt: irt.toNumber(),
    irtBracketId: taxes.irtBracketId,
    irtBracketLabel: taxes.irtBracketLabel,
    irtBracketRate: taxes.irtBracketRate,
    absenceHours: resultValues.absenceHours,
    absenceDeductions: resultValues.absenceDeductions,
    lateMinutes: resultValues.lateMinutes,
    lateDeductions: resultValues.lateDeductions,
    otherDeductions: resultValues.otherDeductions,
    totalDeductions: totalDeductions.toNumber(),
    net: resultValues.net,
    employerCost: employerCost.toNumber(),
    breakdown: buildBreakdown(input, taxes, resultValues),
    warnings,
    computedAt: new Date().toISOString(),
  };
}

/** Alias de leitura para o simulador da UI. */
export const simulatePayroll = calculatePayroll;
