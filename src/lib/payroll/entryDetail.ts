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
import { parseTimeToMinutes } from './payrollCalculationEngine';
import { resolveRules } from './rulesEngine';
import type { PayrollCalculationResult, PayrollComponentResult, PayrollRulesConfig } from './types';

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

const formatHoursInline = (hours: number) => {
  const clean = Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace('.', ',');
  return `${clean} h`;
};

const pct = (part: number, total: number): number => {
  if (total <= 0 || part <= 0) return 0;
  return Math.min(100, (part / total) * 100);
};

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
 */
export function buildPayrollEntryDetail({
  entry,
  employee,
  attendance,
  shifts,
  shiftAssignments,
  payrollRules,
}: BuildPayrollEntryDetailInput): PayrollEntryDetail {
  const calculation = entry.calculation ?? null;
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

  const inssEmployeeRate = calculation
    ? resolved?.rules.inss.employeeRate ??
      (calculation.inssBase > 0
        ? Number(((calculation.inssEmployee / calculation.inssBase) * 100).toFixed(2))
        : 3)
    : null;
  const inssEmployerRate = calculation
    ? resolved?.rules.inss.employerRate ??
      (calculation.inssBase > 0
        ? Number(((calculation.inssEmployer / calculation.inssBase) * 100).toFixed(2))
        : 8)
    : null;

  const deductions: PayrollDeductionItem[] = [];

  if (calculation) {
    deductions.push({
      id: 'inss',
      label: 'INSS do trabalhador',
      category: 'social',
      amount: calculation.inssEmployee,
      percentOfGross: pct(calculation.inssEmployee, gross),
      percentOfDeductions: pct(calculation.inssEmployee, totalDeductions),
      formulaOrBasis: `${inssEmployeeRate}% sobre base de incidência de ${formatExactMoney(calculation.inssBase)} AOA`,
      meta: `Segurança social · empresa contribui ${inssEmployerRate}% (${formatExactMoney(calculation.inssEmployer)} AOA)`,
      tone: 'info',
    });

    deductions.push({
      id: 'irt',
      label: 'IRT (Imposto sobre o Rendimento)',
      category: 'fiscal',
      amount: calculation.irt,
      percentOfGross: pct(calculation.irt, gross),
      percentOfDeductions: pct(calculation.irt, totalDeductions),
      formulaOrBasis:
        calculation.irt > 0
          ? `Rendimento colectável de ${formatExactMoney(calculation.taxableIncome)} AOA`
          : `Isento · rendimento colectável de ${formatExactMoney(calculation.taxableIncome)} AOA`,
      meta: [
        calculation.irtBracketLabel ? `Escalão: ${calculation.irtBracketLabel}` : undefined,
        calculation.irtExemptTotal > 0
          ? `Isenções: ${formatExactMoney(calculation.irtExemptTotal)} AOA`
          : undefined,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
      tone: 'brand',
    });

    deductions.push({
      id: 'absences',
      label: 'Faltas não justificadas',
      category: 'attendance',
      amount: calculation.absenceDeductions,
      percentOfGross: pct(calculation.absenceDeductions, gross),
      percentOfDeductions: pct(calculation.absenceDeductions, totalDeductions),
      formulaOrBasis:
        calculation.absenceHours > 0
          ? `${formatHoursInline(calculation.absenceHours)} × ${formatExactMoney(calculation.hourlyRate)} AOA/h`
          : 'Sem faltas descontadas neste período',
      meta:
        calculation.absenceHours > 0
          ? `Taxa horária legal: ${formatExactMoney(calculation.hourlyRate)} AOA/h`
          : undefined,
      tone: 'danger',
    });

    deductions.push({
      id: 'lateness',
      label: 'Atrasos',
      category: 'attendance',
      amount: calculation.lateDeductions,
      percentOfGross: pct(calculation.lateDeductions, gross),
      percentOfDeductions: pct(calculation.lateDeductions, totalDeductions),
      formulaOrBasis:
        calculation.lateMinutes > 0
          ? `${calculation.lateMinutes} min efectivos após tolerância`
          : 'Sem atrasos descontados neste período',
      tone: 'warning',
    });

    if (calculation.otherDeductions > 0) {
      deductions.push({
        id: 'other',
        label: 'Outros descontos',
        category: 'other',
        amount: calculation.otherDeductions,
        percentOfGross: pct(calculation.otherDeductions, gross),
        percentOfDeductions: pct(calculation.otherDeductions, totalDeductions),
        formulaOrBasis: 'Ajustes manuais aplicados ao lançamento',
        tone: 'neutral',
      });
    }
  } else {
    deductions.push({
      id: 'grouped',
      label: 'Descontos registados',
      category: 'grouped',
      amount: entry.deductions,
      percentOfGross: pct(entry.deductions, gross),
      percentOfDeductions: pct(entry.deductions, totalDeductions),
      formulaOrBasis:
        entry.deductions > 0
          ? 'Valor global registado no lançamento (impostos, INSS e ajustes)'
          : 'Sem descontos globais registados',
      tone: 'brand',
    });

    deductions.push({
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
    });
  }

  const attendanceEvents = buildAttendanceEvents({
    entry,
    employee,
    attendance,
    shifts,
    shiftAssignments,
    defaultTolerance: resolved?.rules.lateness.toleranceMinutes ?? 10,
  });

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
  };
}
