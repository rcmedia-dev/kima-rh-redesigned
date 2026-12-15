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
  allowances?: number;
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
    .map((record) => ({
      id: record.id,
      date: record.date,
      hours: dailyHoursForDate(record.date),
      justified: Boolean(record.notes.trim()),
      reason: record.notes,
    }));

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
    ...(input.allowances && input.allowances > 0
      ? [{ code: 'other', amount: input.allowances }]
      : []),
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
