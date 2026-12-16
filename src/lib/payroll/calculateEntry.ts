import { periodRange, weekdayLabel } from '../dates';
import type { AttendanceRecord, Employee, Shift, ShiftAssignment } from '../../mockData';
import { findShiftForEmployee, primaryShiftForEmployee, shiftHours } from '../shifts';
import { calculatePayroll, parseTimeToMinutes } from './payrollCalculationEngine';
import type {
  AbsenceRecord,
  LatenessRecord,
  OtherDeduction,
  PayrollCalculationResult,
  PayrollRuleValues,
} from './types';

export interface CalculateEntryInput {
  employee: Pick<Employee, 'id' | 'name' | 'professionalCategory' | 'weeklyHours' | 'dailyHours'>;
  period: string;
  salary: number;
  /** Total de subsídios (campo editável da folha). Entra como rubrica genérica. */
  allowances?: number;
  /**
   * Detalhe dos subsídios por natureza, quando vem da ficha do funcionário.
   * Alimentação e transporte têm isenção de IRT até 30.000 Kz/mês cada
   * (só o excedente entra na base de IRT); sobrepõe-se ao total `allowances`.
   */
  allowanceLines?: Array<{
    code: 'mealAllowance' | 'transportAllowance' | 'other';
    label?: string;
    amount: number;
  }>;
  overtime?: number;
  /** Ajuste avulso. Exigir junto o motivo em `otherDeductionReason`. */
  otherDeductionAmount?: number;
  otherDeductionReason?: string;
  rules: PayrollRuleValues;
  ruleSetId?: string;
  ruleVersion?: number;
  attendance?: AttendanceRecord[];
  shifts?: Shift[];
  shiftAssignments?: ShiftAssignment[];
  /** Se falso, faltas e atrasos não são descontados (INSS/IRT continuam). */
  attendanceAutoDeductions?: boolean;
}

export interface CalculateEntryResult {
  calculation: PayrollCalculationResult;
  /** INSS + IRT + atrasos + ajuste avulso. É o campo `deductions` do lançamento. */
  deductions: number;
  absenceDeductions: number;
  otherDeduction: number;
  absenceCount: number;
  lateCount: number;
}

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** Normaliza um rotulo de subsidio para comparar sem acentos nem maiusculas. */
export const normalizeAllowanceLabel = (label: string): string =>
  label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Converte os subsidios nomeados da ficha em linhas de calculo:
 * alimentacao e transporte usam os codigos proprios (isencao de IRT ate
 * 30.000 Kz/mes e fora do INSS); os restantes entram como rubrica generica.
 */
export function employeeAllowanceLines(
  employee: Pick<Employee, 'allowance' | 'bonus' | 'extraAllowances'>
): NonNullable<CalculateEntryInput['allowanceLines']> {
  const lines: NonNullable<CalculateEntryInput['allowanceLines']> = [];
  if ((employee.allowance ?? 0) > 0) {
    lines.push({ code: 'other', label: 'Subsídio', amount: employee.allowance ?? 0 });
  }
  if ((employee.bonus ?? 0) > 0) {
    lines.push({ code: 'other', label: 'Bónus', amount: employee.bonus ?? 0 });
  }
  for (const item of employee.extraAllowances ?? []) {
    const amount = Number.isFinite(item.amount) ? item.amount : 0;
    const label = item.label?.trim() ?? '';
    if (amount <= 0 || !label) continue;
    const normalized = normalizeAllowanceLabel(label);
    const code = normalized.includes('transporte')
      ? 'transportAllowance'
      : normalized.includes('aliment')
        ? 'mealAllowance'
        : 'other';
    lines.push({ code, label, amount });
  }
  return lines;
}

/**
 * Calcula um lançamento a partir do salário base, dos subsídios e das horas
 * extra. INSS e IRT vêm das regras (escalões incluídos). Faltas e atrasos
 * vêm da Frequência do funcionário no período, com o turno previsto de cada
 * dia. Só o ajuste avulso é manual e exige motivo.
 */
export function calculateEntry(input: CalculateEntryInput): CalculateEntryResult | null {
  const range = periodRange(input.period);
  if (!range) return null;

  const employee = input.employee;
  const attendance = input.attendance ?? [];
  const shifts = input.shifts ?? [];
  const assignments = input.shiftAssignments ?? [];
  const autoDeductions = input.attendanceAutoDeductions !== false;

  const expectedShiftFor = (date: string) => {
    const assignment = assignments.find(
      (item) => item.employeeId === employee.id && item.date === date
    );
    return findShiftForEmployee(shifts, employee.id, weekdayLabel(date), assignment?.shiftId);
  };

  const scheduleShift = primaryShiftForEmployee(
    shifts,
    employee.id,
    assignments
      .filter(
        (item) =>
          item.employeeId === employee.id && item.date >= range.start && item.date <= range.end
      )
      .map((item) => item.shiftId)
  );
  const scheduleHours = scheduleShift ? shiftHours(scheduleShift) : null;
  const dailyHours =
    scheduleHours && scheduleHours.dailyHours > 0
      ? scheduleHours.dailyHours
      : employee.dailyHours && employee.dailyHours > 0
        ? employee.dailyHours
        : 8;
  const weeklyHours =
    scheduleHours && scheduleHours.weeklyHours > 0
      ? scheduleHours.weeklyHours
      : employee.weeklyHours && employee.weeklyHours > 0
        ? employee.weeklyHours
        : 40;

  const dailyHoursForDate = (date: string) => {
    const dayShift = expectedShiftFor(date);
    const hoursForDay = dayShift ? shiftHours(dayShift).dailyHours : 0;
    return hoursForDay > 0 ? hoursForDay : dailyHours;
  };

  const periodRecords = attendance.filter(
    (record) =>
      record.employeeId === employee.id &&
      record.date >= range.start &&
      record.date <= range.end
  );

  const absences: AbsenceRecord[] = periodRecords
    .filter((record) => record.status === 'Ausente')
    .map((record) => {
      const reason = record.justification?.trim() || record.notes.trim();
      return {
        id: record.id,
        date: record.date,
        hours: dailyHoursForDate(record.date),
        justified: Boolean(reason),
        reason,
      };
    });

  const lateness: LatenessRecord[] = periodRecords
    .filter((record) => record.status === 'Atraso' && record.entry)
    .map((record) => {
      const shift = expectedShiftFor(record.date);
      const expectedStart = shift?.startTime ?? '08:00';
      const tolerance = shift?.toleranceMinutes ?? input.rules.lateness.toleranceMinutes;
      const expected = parseTimeToMinutes(expectedStart);
      const actual = parseTimeToMinutes(record.entry);
      const minutes =
        expected !== null && actual !== null
          ? Math.max(0, actual - expected - tolerance)
          : 0;
      return {
        id: record.id,
        date: record.date,
        expectedStart,
        actualEntry: record.entry,
        minutes,
      };
    })
    .filter((record) => (record.minutes ?? 0) > 0);

  const otherAmount = Math.max(
    0,
    Number.isFinite(input.otherDeductionAmount) ? (input.otherDeductionAmount as number) : 0
  );
  const otherDeductions: OtherDeduction[] =
    otherAmount > 0
      ? [
          {
            label: 'Ajuste avulso',
            amount: otherAmount,
            reason: input.otherDeductionReason?.trim() || 'Ajuste manual no lançamento',
          },
        ]
      : [];

  const earnings = [
    { code: 'baseSalary', amount: Math.max(0, input.salary) },
    ...((input.allowanceLines && input.allowanceLines.length > 0
      ? input.allowanceLines.map((line) => ({
          code: line.code,
          amount: Math.max(0, line.amount),
          ...(line.label ? { label: line.label } : {}),
        }))
      : input.allowances && input.allowances > 0
        ? [{ code: 'other', amount: input.allowances }]
        : []
    ).filter((line) => line.amount > 0)),
    ...(input.overtime && input.overtime > 0
      ? [{ code: 'overtime', amount: input.overtime }]
      : []),
  ];

  const calculation = calculatePayroll({
    employeeId: employee.id,
    employeeName: employee.name,
    period: input.period,
    weeklyHours,
    dailyHours,
    earnings,
    lateness: autoDeductions ? lateness : [],
    absences: autoDeductions ? absences : [],
    otherDeductions,
    rules: input.rules,
    ruleSetId: input.ruleSetId,
    ruleVersion: input.ruleVersion,
  });

  return {
    calculation,
    deductions: round2(
      calculation.inssEmployee +
        calculation.irt +
        calculation.lateDeductions +
        calculation.otherDeductions
    ),
    absenceDeductions: round2(calculation.absenceDeductions),
    otherDeduction: round2(calculation.otherDeductions),
    absenceCount: absences.length,
    lateCount: lateness.length,
  };
}
