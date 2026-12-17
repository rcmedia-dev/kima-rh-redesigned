import { periodRange, weekdayLabel } from '../dates';
import type {
  AttendanceRecord,
  Employee,
  PayrollEntry,
  Shift,
  ShiftAssignment,
} from '../../mockData';
import { payrollNet } from '../../mockData';
import { findShiftForEmployee, primaryShiftForEmployee, shiftHours } from '../shifts';
import { calculateAngolaTaxes } from './angolaTaxEngine';
import { employeeAllowanceLines } from './calculateEntry';
import { computeDailyRate, computeHourlyRate, parseTimeToMinutes } from './payrollCalculationEngine';
import { resolveRules } from './rulesEngine';
import type {
  PayrollCalculationResult,
  PayrollComponentResult,
  PayrollRuleValues,
  PayrollRulesConfig,
} from './types';

export type DeductionCategory = 'social' | 'fiscal' | 'attendance' | 'other' | 'grouped';
export type DeductionTone = 'brand' | 'info' | 'warning' | 'danger' | 'neutral';

export interface PayrollDeductionItem {
  id: string;
  label: string;
  category: DeductionCategory;
  amount: number;
  percentOfGross: number;
  percentOfDeductions: number;
  formulaOrBasis: string;
  meta?: string;
  tone: DeductionTone;
}

export interface PayrollEarningItem {
  id: string;
  label: string;
  amount: number;
  inssBase?: number;
  irtBase?: number;
  irtExempt?: number;
}

export interface PeriodAttendanceEvent {
  id: string;
  date: string;
  status: 'Ausente' | 'Atraso';
  entryTime: string;
  expectedStart?: string;
  toleranceMinutes?: number;
  effectiveLateMinutes?: number;
  absenceHours?: number;
  justified: boolean;
  notes: string;
}

export interface PayrollEntryDetail {
  hasDetailedCalculation: boolean;
  gross: number;
  totalDeductions: number;
  net: number;
  deductionRate: number;
  netRate: number;
  earnings: PayrollEarningItem[];
  deductions: PayrollDeductionItem[];
  attendanceEvents: PeriodAttendanceEvent[];
  calculation: PayrollCalculationResult | null;
  inssEmployeeRate: number | null;
  inssEmployerRate: number | null;
  /** Taxa marginal (%) do escalão de IRPS/IRT aplicável, ou null. */
  irpsRate: number | null;
}

export interface BuildPayrollEntryDetailInput {
  entry: PayrollEntry;
  employee?: Employee | null;
  attendance: AttendanceRecord[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  payrollRules: PayrollRulesConfig;
}

/**
 * Valores exactos do motor, quando disponíveis. Sem eles a discriminação é
 * reconstruída a partir das regras em vigor e do total registado no lançamento.
 */
export interface DeductionBreakdownPrecision {
  inssEmployee?: number;
  inssEmployer?: number;
  inssBase?: number;
  irt?: number;
  irtTaxableBase?: number;
  taxableIncome?: number;
  irtExemptTotal?: number;
  irtBracketLabel?: string;
  absenceDeductions?: number;
  lateDeductions?: number;
}

export interface DeductionBreakdownInput {
  salary: number;
  allowances?: number;
  /** Linhas da ficha (alimentacao/transporte/outros); sobrepoe o total. */
  allowanceLines?: Array<{ code: 'mealAllowance' | 'transportAllowance' | 'other'; label?: string; amount: number }>;
  overtime?: number;
  /** Total dos descontos registado no lançamento (INSS, IRT, atrasos e outros). */
  deductions?: number;
  /** Desconto por faltas registado no lançamento. */
  absenceDeductions?: number;
  rules: PayrollRuleValues;
  weeklyHours?: number;
  dailyHours?: number;
  absenceHours?: number;
  absenceDays?: number;
  lateMinutes?: number;
  precision?: DeductionBreakdownPrecision;
}

export interface DeductionBreakdownResult {
  items: PayrollDeductionItem[];
  total: number;
  gross: number;
  hourlyRate: number;
  dailyRate: number;
  absenceHours: number;
  absenceDays: number;
  irtBracketRate: number | null;
}

/**
 * Formata um valor monetário preservando cêntimos quando existem (ex.: 480000 → "480.000",
 * 22153.85 → "22.153,85"). Garante leitura exacta nos descontos calculados ao cêntimo.
 */
export const formatExactMoney = (value: number): string => {
  const safe = Number.isFinite(value) ? Math.abs(value) : 0;
  const rounded = Math.round((safe + Number.EPSILON) * 100) / 100;
  const [intPart, decPart] = rounded.toFixed(2).split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart === '00' ? formattedInt : `${formattedInt},${decPart}`;
};

/**
 * Divide o total de subsidios pelas rubricas certas. Se o detalhe da ficha
 * nao bater com o total do lancamento, ajusta a ultima linha generica para
 * o total fechar; sem detalhe, o total entra como rubrica generica.
 */
const splitAllowances = (
  total: number,
  lines: DeductionBreakdownInput['allowanceLines']
): Array<{ code: string; label?: string; amount: number }> => {
  if (!lines || lines.length === 0) {
    return total > 0 ? [{ code: 'other', amount: total }] : [];
  }
  const mapped = lines
    .filter((line) => line.amount > 0)
    .map((line) => ({ code: line.code, ...(line.label ? { label: line.label } : {}), amount: line.amount }));
  const sum = mapped.reduce((acc, line) => acc + line.amount, 0);
  const diff = Math.round((total - sum) * 100) / 100;
  if (diff !== 0) {
    const generic = [...mapped].reverse().find((line) => line.code === 'other');
    if (generic) {
      generic.amount = Math.max(0, Math.round((generic.amount + diff) * 100) / 100);
    } else if (diff > 0) {
      mapped.push({ code: 'other', amount: diff });
    }
  }
  return mapped.filter((line) => line.amount > 0);
};

const formatHoursInline = (hours: number) => {
  const clean = Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace('.', ',');
  return `${clean} h`;
};

const pct = (part: number, total: number): number => {
  if (total <= 0 || part <= 0) return 0;
  return Math.min(100, (part / total) * 100);
};

const safe = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Discrimina os descontos de um lançamento: INSS, IRT, faltas por dia e por
 * hora, atrasos e outros. O total devolvido corresponde sempre ao valor
 * registado no lançamento, mesmo quando os impostos são reconstruídos.
 */
export function buildDeductionBreakdown({
  salary,
  allowances = 0,
  allowanceLines,
  overtime = 0,
  deductions = 0,
  absenceDeductions = 0,
  rules,
  weeklyHours,
  dailyHours,
  absenceHours = 0,
  absenceDays = 0,
  lateMinutes = 0,
  precision,
}: DeductionBreakdownInput): DeductionBreakdownResult {
  const salarySafe = safe(salary);
  const allowancesSafe = safe(allowances);
  const overtimeSafe = safe(overtime);
  const gross = salarySafe + allowancesSafe + overtimeSafe;

  const declared = safe(deductions);
  const absenceDeclared = safe(precision?.absenceDeductions ?? absenceDeductions);
  const totalDeclared = declared + absenceDeclared;

  const earnings = [
    { code: 'baseSalary', amount: salarySafe },
    ...splitAllowances(allowancesSafe, allowanceLines),
    ...(overtimeSafe > 0 ? [{ code: 'overtime', amount: overtimeSafe }] : []),
  ];
  const taxes = calculateAngolaTaxes(earnings, rules);

  const hoursPerDay = dailyHours && dailyHours > 0 ? dailyHours : 8;
  const hoursWeek = weeklyHours && weeklyHours > 0 ? weeklyHours : 40;
  const hourlyRate = computeHourlyRate(salarySafe, hoursWeek).toNumber();
  const dailyRate = computeDailyRate(computeHourlyRate(salarySafe, hoursWeek), hoursPerDay).toNumber();

  const inssBase = precision?.inssBase ?? taxes.inssBase;
  const inssEmployer = safe(precision?.inssEmployer ?? taxes.inssEmployer);
  const irtTaxableBase = precision?.irtTaxableBase ?? taxes.irtTaxableBase;
  const taxableIncome = precision?.taxableIncome ?? taxes.taxableIncome;
  const irtExemptTotal = precision?.irtExemptTotal ?? taxes.irtExemptTotal;
  const irtBracketLabel = precision?.irtBracketLabel ?? taxes.irtBracketLabel;

  const inss = Math.min(declared, safe(precision?.inssEmployee ?? taxes.inssEmployee));
  const irt = Math.min(round2(declared - inss), safe(precision?.irt ?? taxes.irt));

  const hours = safe(absenceHours);
  const days = Math.round(safe(absenceDays));
  const fullDayHours = Math.min(hours, days * hoursPerDay);
  const dayShare = hours > 0 ? fullDayHours / hours : days > 0 ? 1 : 0;
  const dayAmount = round2(absenceDeclared * dayShare);
  const hourAmount = round2(absenceDeclared - dayAmount);

  const lateMinutesSafe = Math.round(safe(lateMinutes));
  const lateEstimate =
    precision?.lateDeductions !== undefined
      ? safe(precision.lateDeductions)
      : rules.lateness.method === 'daily'
        ? (dailyRate * lateMinutesSafe) / (hoursPerDay * 60)
        : (hourlyRate * lateMinutesSafe) / 60;
  const afterTaxes = Math.max(0, round2(declared - inss - irt));
  const lateness = round2(Math.min(afterTaxes, lateEstimate));
  const other = round2(Math.max(0, afterTaxes - lateness));

  const inssRate = rules.inss.employeeRate;
  const employerRate = rules.inss.employerRate;

  const items: PayrollDeductionItem[] = [];
  const push = (
    item: Omit<PayrollDeductionItem, 'percentOfGross' | 'percentOfDeductions'>
  ) => {
    items.push({
      ...item,
      amount: round2(item.amount),
      percentOfGross: pct(item.amount, gross),
      percentOfDeductions: pct(item.amount, totalDeclared),
    });
  };

  push({
    id: 'inss',
    label: 'INSS do trabalhador',
    category: 'social',
    amount: inss,
    formulaOrBasis: `${inssRate}% sobre base de incidência de ${formatExactMoney(inssBase)} AOA`,
    meta: `Segurança social · empresa contribui ${employerRate}% (${formatExactMoney(inssEmployer)} AOA)`,
    tone: 'info',
  });

  push({
    id: 'irt',
    label: rules.irt.tableVersion.includes('IRPS')
      ? 'IRPS (Imposto sobre o Rendimento das Pessoas Singulares)'
      : 'IRT (Imposto sobre o Rendimento)',
    category: 'fiscal',
    amount: irt,
    formulaOrBasis:
      irt > 0
        ? `Rendimento colectável de ${formatExactMoney(taxableIncome)} AOA`
        : `Isento · rendimento colectável de ${formatExactMoney(taxableIncome)} AOA`,
    meta:
      [
        irtBracketLabel ? `Escalão: ${irtBracketLabel}` : undefined,
        irtExemptTotal > 0 ? `Isenções: ${formatExactMoney(irtExemptTotal)} AOA` : undefined,
        irt > 0 ? `Base tributável ${formatExactMoney(irtTaxableBase)} AOA` : undefined,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
    tone: 'brand',
  });

  if (days > 0) {
    push({
      id: 'absences',
      label: 'Faltas por dia',
      category: 'attendance',
      amount: dayAmount,
      formulaOrBasis: `${days} ${days === 1 ? 'dia' : 'dias'} × ${formatExactMoney(dailyRate)} AOA/dia`,
      meta: `${formatHoursInline(hours)} de ausência no período · taxa diária ${formatExactMoney(dailyRate)} AOA`,
      tone: 'danger',
    });
  }

  if ((hours > 0 || days > 0) && (hourAmount > 0 || hours > fullDayHours)) {
    push({
      id: 'absences-hours',
      label: 'Faltas por hora',
      category: 'attendance',
      amount: hourAmount,
      formulaOrBasis: `${formatHoursInline(Math.max(0, hours - fullDayHours))} × ${formatExactMoney(hourlyRate)} AOA/h`,
      meta: `Taxa horária legal: ${formatExactMoney(hourlyRate)} AOA/h`,
      tone: 'danger',
    });
  }

  if (days === 0 && hours === 0) {
    push({
      id: 'absences',
      label: 'Faltas',
      category: 'attendance',
      amount: absenceDeclared,
      formulaOrBasis:
        absenceDeclared > 0
          ? 'Valor registado no lançamento para o período'
          : 'Sem faltas descontadas neste período',
      meta: `Taxa horária ${formatExactMoney(hourlyRate)} AOA/h · taxa diária ${formatExactMoney(dailyRate)} AOA`,
      tone: 'danger',
    });
  }

  if (lateMinutesSafe > 0 || lateness > 0) {
    push({
      id: 'lateness',
      label: 'Atrasos',
      category: 'attendance',
      amount: lateness,
      formulaOrBasis: `${lateMinutesSafe} min efectivos após tolerância`,
      meta: `${formatExactMoney(hourlyRate)} AOA/h · método ${rules.lateness.method === 'daily' ? 'por dia' : 'por hora'}`,
      tone: 'warning',
    });
  }

  if (other > 0) {
    push({
      id: 'other',
      label: 'Outros descontos',
      category: 'other',
      amount: other,
      formulaOrBasis: 'Ajustes manuais aplicados ao lançamento',
      tone: 'neutral',
    });
  }

  return {
    items,
    total: totalDeclared,
    gross,
    hourlyRate,
    dailyRate,
    absenceHours: hours,
    absenceDays: days,
    irtBracketRate: taxes.irtBracketRate ?? null,
  };
}

const buildEarnings = (
  entry: PayrollEntry,
  calculation: PayrollCalculationResult | null
): PayrollEarningItem[] => {
  if (calculation && calculation.components.length > 0) {
    return calculation.components.map((component: PayrollComponentResult) => ({
      id: component.code,
      label: component.label,
      amount: component.amount,
      inssBase: component.inssBase,
      irtBase: component.irtBase,
      irtExempt: component.irtExempt,
    }));
  }

  const items: PayrollEarningItem[] = [
    { id: 'salary', label: 'Salário base', amount: entry.salary },
  ];
  if (entry.allowances > 0) {
    items.push({ id: 'allowances', label: 'Subsídios', amount: entry.allowances });
  }
  if (entry.overtime > 0) {
    items.push({ id: 'overtime', label: 'Horas extra', amount: entry.overtime });
  }
  return items;
};

const buildAttendanceEvents = ({
  entry,
  employee,
  attendance,
  shifts,
  shiftAssignments,
  defaultTolerance,
}: {
  entry: PayrollEntry;
  employee?: Employee | null;
  attendance: AttendanceRecord[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  defaultTolerance: number;
}): PeriodAttendanceEvent[] => {
  const range = periodRange(entry.period);
  if (!range) return [];

  const periodAssignments = shiftAssignments.filter(
    (assignment) =>
      assignment.employeeId === entry.employeeId &&
      assignment.date >= range.start &&
      assignment.date <= range.end
  );
  const primaryShift = primaryShiftForEmployee(
    shifts,
    entry.employeeId,
    periodAssignments.map((assignment) => assignment.shiftId)
  );
  const fallbackDailyHours =
    primaryShift && shiftHours(primaryShift).dailyHours > 0
      ? shiftHours(primaryShift).dailyHours
      : employee?.dailyHours ?? 8;

  return attendance
    .filter(
      (record) =>
        record.employeeId === entry.employeeId &&
        record.date >= range.start &&
        record.date <= range.end &&
        (record.status === 'Ausente' || record.status === 'Atraso')
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((record) => {
      const assignment = shiftAssignments.find(
        (item) => item.employeeId === entry.employeeId && item.date === record.date
      );
      const dayShift = findShiftForEmployee(
        shifts,
        entry.employeeId,
        weekdayLabel(record.date),
        assignment?.shiftId
      );

      if (record.status === 'Ausente') {
        const hours = dayShift ? shiftHours(dayShift).dailyHours : 0;
        return {
          id: record.id,
          date: record.date,
          status: 'Ausente',
          entryTime: record.entry,
          absenceHours: hours > 0 ? hours : fallbackDailyHours,
          justified: Boolean(record.notes.trim()),
          notes: record.notes.trim(),
        };
      }

      const expectedStart = dayShift?.startTime ?? '08:00';
      const toleranceMinutes = dayShift?.toleranceMinutes ?? defaultTolerance;
      const expected = parseTimeToMinutes(expectedStart);
      const actual = parseTimeToMinutes(record.entry);
      const effectiveLateMinutes =
        expected !== null && actual !== null
          ? Math.max(0, actual - expected - toleranceMinutes)
          : 0;

      return {
        id: record.id,
        date: record.date,
        status: 'Atraso',
        entryTime: record.entry,
        expectedStart,
        toleranceMinutes,
        effectiveLateMinutes,
        justified: false,
        notes: record.notes.trim(),
      };
    });
};

/**
 * Constrói o resumo exacto de remunerações, descontos e ocorrências de
 * frequência de um lançamento de folha de pagamento.
 *
 * Os descontos são sempre discriminados (INSS, IRT, faltas por dia/hora,
 * atrasos e outros). Quando o lançamento tem cálculo do motor usam-se os
 * valores exactos; caso contrário reconstroem-se a partir das regras em vigor,
 * mantendo o total registado.
 */
export function buildPayrollEntryDetail({
  entry,
  employee,
  attendance,
  shifts,
  shiftAssignments,
  payrollRules,
}: BuildPayrollEntryDetailInput): PayrollEntryDetail {
  // Cálculo guardado anterior à última alteração de salário/subsídios/horas
  // extra: o bruto do cálculo deixa de corresponder ao lançamento. Ignorar o
  // cálculo antigo e reconstruir o detalhe a partir dos valores atuais.
  const storedCalculation = entry.calculation ?? null;
  const calculation =
    storedCalculation &&
    Math.abs(
      storedCalculation.gross - (entry.salary + entry.allowances + entry.overtime)
    ) <= 1
      ? storedCalculation
      : null;
  const resolved = resolveRules({
    config: payrollRules,
    period: entry.period,
    category: employee?.professionalCategory,
    employeeId: entry.employeeId,
  });

  const gross = calculation
    ? calculation.gross
    : entry.salary + entry.allowances + entry.overtime;
  const totalDeductions = calculation
    ? calculation.totalDeductions
    : entry.deductions + entry.absenceDeductions;
  const net = payrollNet(entry);

  const inssEmployeeRate =
    resolved?.rules.inss.employeeRate ??
    (calculation && calculation.inssBase > 0
      ? Number(((calculation.inssEmployee / calculation.inssBase) * 100).toFixed(2))
      : calculation
        ? 3
        : null);
  const inssEmployerRate = calculation
    ? resolved?.rules.inss.employerRate ??
      (calculation.inssBase > 0
        ? Number(((calculation.inssEmployer / calculation.inssBase) * 100).toFixed(2))
        : 8)
    : null;

  const attendanceEvents = buildAttendanceEvents({
    entry,
    employee,
    attendance,
    shifts,
    shiftAssignments,
    defaultTolerance: resolved?.rules.lateness.toleranceMinutes ?? 10,
  });

  const absenceEvents = attendanceEvents.filter((event) => event.status === 'Ausente');
  const dailyHours = employee?.dailyHours && employee.dailyHours > 0 ? employee.dailyHours : 8;
  const absenceHoursFromEvents = absenceEvents.reduce(
    (sum, event) => sum + (event.absenceHours ?? 0),
    0
  );
  const absenceHours = calculation?.absenceHours
    ? calculation.absenceHours
    : absenceHoursFromEvents;
  const absenceDays = absenceEvents.length > 0
    ? absenceEvents.length
    : absenceHours > 0
      ? Math.round(absenceHours / dailyHours)
      : 0;
  const lateMinutes = calculation?.lateMinutes
    ? calculation.lateMinutes
    : attendanceEvents.reduce((sum, event) => sum + (event.effectiveLateMinutes ?? 0), 0);

  const fallbackRules = resolved?.rules ?? null;

  const breakdown = fallbackRules
    ? buildDeductionBreakdown({
        salary: entry.salary,
        allowances: entry.allowances,
        allowanceLines: employee ? employeeAllowanceLines(employee) : undefined,
        overtime: entry.overtime,
        deductions: calculation ? entry.deductions : entry.deductions,
        absenceDeductions: entry.absenceDeductions,
        rules: fallbackRules,
        weeklyHours: employee?.weeklyHours,
        dailyHours,
        absenceHours,
        absenceDays,
        lateMinutes,
        precision: calculation
          ? {
              inssEmployee: calculation.inssEmployee,
              inssEmployer: calculation.inssEmployer,
              inssBase: calculation.inssBase,
              irt: calculation.irt,
              irtTaxableBase: calculation.irtTaxableBase,
              taxableIncome: calculation.taxableIncome,
              irtExemptTotal: calculation.irtExemptTotal,
              irtBracketLabel: calculation.irtBracketLabel,
              absenceDeductions: calculation.absenceDeductions,
              lateDeductions: calculation.lateDeductions,
            }
          : undefined,
      })
    : null;

  const deductions: PayrollDeductionItem[] = breakdown
    ? breakdown.items
    : [
        {
          id: 'grouped',
          label: 'Total de descontos',
          category: 'grouped',
          amount: entry.deductions,
          percentOfGross: pct(entry.deductions, gross),
          percentOfDeductions: pct(entry.deductions, totalDeductions),
          formulaOrBasis: 'Valor global registado no lançamento',
          tone: 'brand',
        },
        {
          id: 'absences',
          label: 'Desconto por faltas',
          category: 'attendance',
          amount: entry.absenceDeductions,
          percentOfGross: pct(entry.absenceDeductions, gross),
          percentOfDeductions: pct(entry.absenceDeductions, totalDeductions),
          formulaOrBasis:
            entry.absenceDeductions > 0
              ? 'Valor registado por ausências no período'
              : 'Sem descontos por faltas registados',
          tone: 'danger',
        },
      ];

  return {
    hasDetailedCalculation: Boolean(calculation),
    gross,
    totalDeductions,
    net,
    deductionRate: pct(totalDeductions, gross),
    netRate: pct(net, gross),
    earnings: buildEarnings(entry, calculation),
    deductions,
    attendanceEvents,
    calculation,
    inssEmployeeRate,
    inssEmployerRate,
    irpsRate: breakdown?.irtBracketRate ?? calculation?.irtBracketRate ?? null,
  };
}

