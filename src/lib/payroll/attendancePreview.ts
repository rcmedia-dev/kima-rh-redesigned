import type {
  AttendanceRecord,
  Employee,
  PayrollEntry,
  Shift,
  ShiftAssignment,
} from '../../mockData';
import { calculateEntry, employeeAllowanceLines } from './calculateEntry';
import { resolveRules } from './rulesEngine';
import type { PayrollCalculationResult, PayrollRulesConfig } from './types';
import { periodRange } from '../dates';

export interface AttendancePreviewInput {
  employees: Employee[];
  /** Registos de assiduidade do período (já filtrados ou não). */
  attendance: AttendanceRecord[];
  period: string;
  rulesConfig: PayrollRulesConfig;
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  /** Se falso, faltas e atrasos não descontam (INSS/IRT continuam). */
  autoDeductions: boolean;
  /** Lançamentos já existentes na folha do período. */
  existingPayroll?: PayrollEntry[];
}

export interface AttendancePreviewRow {
  employee: Employee;
  calculation: PayrollCalculationResult | null;
  absenceCount: number;
  lateCount: number;
  error?: string;
  /** Lançamento existente na folha do período, se houver. */
  existing?: PayrollEntry;
  /** Diferença entre a simulação e o lançamento existente (AOA). */
  netDifference?: number;
  /** Verdadeiro quando o lançamento existente já bate certo com a simulação. */
  matchesExisting?: boolean;
}

const SAME_VALUE = 0.01;

/**
 * Simula a folha do período a partir dos registos de assiduidade.
 * Usa o mesmo cálculo de `calculateEntry` que a folha gerada, para os valores
 * não divergirem. Não altera nada: só lê e devolve os resultados.
 */
export function previewAttendancePayroll(input: AttendancePreviewInput): AttendancePreviewRow[] {
  const range = periodRange(input.period);
  if (!range) return [];

  const periodAttendance = input.attendance.filter(
    (record) => record.date >= range.start && record.date <= range.end
  );

  return input.employees.map((employee) => {
    const existing = input.existingPayroll?.find(
      (entry) => entry.employeeId === employee.id && entry.period === input.period
    );

    const resolved = resolveRules({
      config: input.rulesConfig,
      period: input.period,
      category: employee.professionalCategory,
      employeeId: employee.id,
    });

    if (!resolved) {
      return {
        employee,
        calculation: null,
        absenceCount: 0,
        lateCount: 0,
        error: `Sem regras eficazes para ${input.period}.`,
        existing,
      };
    }

    const result = calculateEntry({
      employee,
      period: input.period,
      salary: employee.salary,
      allowances: 0,
      allowanceLines: employeeAllowanceLines(employee),
      overtime: 0,
      rules: resolved.rules,
      ruleSetId: resolved.globalVersion.id,
      ruleVersion: resolved.globalVersion.version,
      attendance: periodAttendance,
      shifts: input.shifts,
      shiftAssignments: input.shiftAssignments,
      attendanceAutoDeductions: input.autoDeductions,
    });

    if (!result) {
      return {
        employee,
        calculation: null,
        absenceCount: 0,
        lateCount: 0,
        error: 'Não foi possível calcular a folha desta pessoa.',
        existing,
      };
    }

    const netDifference = existing?.calculation
      ? Math.round((result.calculation.net - existing.calculation.net) * 100) / 100
      : existing
        ? Math.round(
            (result.calculation.net -
              (existing.salary +
                existing.allowances +
                existing.overtime -
                existing.deductions -
                existing.absenceDeductions)) *
              100
          ) / 100
        : undefined;

    const matchesExisting = existing
      ? Math.abs((existing.absenceDeductions ?? 0) - result.absenceDeductions) < SAME_VALUE &&
        Math.abs((existing.calculation?.lateDeductions ?? 0) - result.calculation.lateDeductions) <
          SAME_VALUE &&
        (netDifference === undefined || Math.abs(netDifference) < SAME_VALUE)
      : undefined;

    return {
      employee,
      calculation: result.calculation,
      absenceCount: result.absenceCount,
      lateCount: result.lateCount,
      existing,
      netDifference,
      matchesExisting,
    };
  });
}
