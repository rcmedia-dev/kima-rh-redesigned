import { CURRENT_PERIOD } from '../../mockData';
import type {
  AttendanceRecord,
  Employee,
  PayrollEntry,
  PunchImport,
  Shift,
  ShiftAssignment,
} from '../../mockData';
import { weekdayLabel } from '../dates';
import { previewAttendancePayroll, type AttendancePreviewRow } from '../payroll/attendancePreview';
import { resolveRules } from '../payroll/rulesEngine';
import type { PayrollRulesConfig } from '../payroll/types';
import { findShiftForEmployee } from '../shifts';
import { computeAttendance, type AttendanceSummary } from './computeAttendance';
import type { PunchDay } from './types';

export interface AttendanceRowInput {
  employee: Employee;
  punchImport: PunchImport;
  attendance: AttendanceRecord[];
  payrollRules: PayrollRulesConfig;
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  autoDeductions: boolean;
  existingPayroll?: PayrollEntry[];
}

export interface AttendanceRow {
  employee: Employee;
  summary: AttendanceSummary;
  preview: AttendancePreviewRow;
  period: string;
}

export function periodOfImport(punchImport: PunchImport): string {
  return punchImport.dates[0]?.slice(0, 7) ?? CURRENT_PERIOD;
}

/** Junta a grelha do dia, o resumo e a simulação da folha de uma pessoa. */
export function buildAttendanceRow(input: AttendanceRowInput): AttendanceRow {
  const { employee, punchImport } = input;
  const period = periodOfImport(punchImport);
  const dates = punchImport.dates;

  const recordByDate = new Map<string, AttendanceRecord>();
  for (const record of input.attendance) {
    if (
      record.employeeId === employee.id &&
      record.date >= dates[0] &&
      record.date <= dates[dates.length - 1]
    ) {
      recordByDate.set(record.date, record);
    }
  }

  const days: Record<string, PunchDay> = {};
  const justifications: Record<string, string> = {};
  for (const date of dates) {
    const record = recordByDate.get(date);
    if (!record) continue;
    if (record.entry || record.exit) {
      days[date] = { in: record.entry || null, out: record.exit || null };
    }
    const reason =
      record.status === 'Ausente'
        ? record.justification?.trim() || record.notes.trim()
        : record.justification?.trim() || '';
    if (reason) justifications[date] = reason;
  }

  const resolved = resolveRules({
    config: input.payrollRules,
    period,
    category: employee.professionalCategory,
    employeeId: employee.id,
  });

  const summary = computeAttendance({
    dates,
    days,
    justifications,
    toleranceMinutes: resolved?.rules.lateness.toleranceMinutes ?? 10,
    shiftForDate: (date) => {
      const assignment = input.shiftAssignments.find(
        (item) => item.employeeId === employee.id && item.date === date
      );
      const shift = findShiftForEmployee(
        input.shifts,
        employee.id,
        weekdayLabel(date),
        assignment?.shiftId
      );
      return shift
        ? { startTime: shift.startTime, toleranceMinutes: shift.toleranceMinutes }
        : null;
    },
  });

  const preview = previewAttendancePayroll({
    employees: [employee],
    attendance: input.attendance,
    period,
    rulesConfig: input.payrollRules,
    shifts: input.shifts,
    shiftAssignments: input.shiftAssignments,
    autoDeductions: input.autoDeductions,
    existingPayroll: input.existingPayroll,
  })[0];

  return { employee, summary, preview, period };
}

export function buildAttendanceRows(
  input: Omit<AttendanceRowInput, 'employee' | 'punchImport'> & {
    employees: Employee[];
    importRecord: PunchImport;
  }
): AttendanceRow[] {
  const { importRecord, employees, ...rest } = input;
  return importRecord.employeeIds
    .map((employeeId) => employees.find((item) => item.id === employeeId))
    .filter((employee): employee is Employee => Boolean(employee))
    .map((employee) => buildAttendanceRow({ ...rest, employee, punchImport: importRecord }));
}
