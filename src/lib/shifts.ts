import { COMPANY_WIDE_DEPARTMENT } from '../mockData';
import type { Employee, Shift } from '../mockData';
import { parseTimeToMinutes } from './payroll/payrollCalculationEngine';

/**
 * Utilitários de jornada partilhados pelo formulário de escalas, pela
 * assiduidade e pela geração da folha. A jornada efectiva desconta a pausa
 * não paga e é a base das horas usadas no salário-hora legal.
 */

export interface ShiftHours {
  /** Minutos efectivamente trabalhados por dia (duração − pausa). */
  dailyMinutes: number;
  dailyHours: number;
  /** Horas por semana = horas/dia × dias de trabalho da escala. */
  weeklyHours: number;
}

export function shiftHours(
  shift: Pick<Shift, 'startTime' | 'endTime' | 'breakMinutes' | 'days'>
): ShiftHours {
  const start = parseTimeToMinutes(shift.startTime);
  const end = parseTimeToMinutes(shift.endTime);

  if (start === null || end === null) {
    return { dailyMinutes: 0, dailyHours: 0, weeklyHours: 0 };
  }

  const span = end >= start ? end - start : end + 24 * 60 - start;
  const dailyMinutes = Math.max(0, span - Math.max(0, shift.breakMinutes));
  const dailyHours = dailyMinutes / 60;
  const workingDays = Math.max(0, shift.days.length);

  return { dailyMinutes, dailyHours, weeklyHours: dailyHours * workingDays };
}

export const isCompanyWideShift = (shift: Pick<Shift, 'department'>): boolean =>
  shift.department === COMPANY_WIDE_DEPARTMENT;

/** Colaboradores ativos abrangidos pela escala (toda a empresa ou template). */
export function shiftScopeEmployees(
  shift: Pick<Shift, 'department' | 'employeeIds'>,
  employees: Employee[]
): Employee[] {
  const active = employees.filter((employee) => employee.status === 'Ativo');

  if (isCompanyWideShift(shift)) return active;

  const ids = new Set(shift.employeeIds);
  return active.filter((employee) => ids.has(employee.id));
}

/**
 * Cobertura necessária: nas escalas de toda a empresa acompanha o quadro
 * ativo; nas restantes usa o número indicado no formulário.
 */
export function shiftRequiredHeadcount(
  shift: Pick<Shift, 'department' | 'employeeIds' | 'requiredHeadcount'>,
  employees: Employee[]
): number {
  if (isCompanyWideShift(shift)) {
    return Math.max(1, shiftScopeEmployees(shift, employees).length);
  }

  return Math.max(1, shift.requiredHeadcount);
}

/**
 * Turno principal de um colaborador, usado como base das horas efectivas na
 * folha. O template explícito prevalece sobre a escala de toda a empresa.
 */
export function primaryShiftForEmployee(
  shifts: Shift[],
  employeeId: string,
  assignedShiftIds: string[] = []
): Shift | null {
  const active = shifts.filter((shift) => shift.status === 'Ativa');
  const assigned = new Set(assignedShiftIds);

  return (
    active.find((shift) => assigned.has(shift.id)) ??
    active.find(
      (shift) => !isCompanyWideShift(shift) && shift.employeeIds.includes(employeeId)
    ) ??
    active.find((shift) => isCompanyWideShift(shift)) ??
    null
  );
}

/**
 * Turno previsto para uma pessoa num dia: roster explícito, template da
 * escala e, por último, a escala de toda a empresa.
 */
export function findShiftForEmployee(
  shifts: Shift[],
  employeeId: string,
  weekday: string,
  assignedShiftId?: string
): Shift | null {
  const active = shifts.filter((shift) => shift.status === 'Ativa');

  if (assignedShiftId) {
    const assigned = active.find((shift) => shift.id === assignedShiftId);
    if (assigned) return assigned;
  }

  return (
    active.find(
      (shift) =>
        shift.days.includes(weekday) &&
        !isCompanyWideShift(shift) &&
        shift.employeeIds.includes(employeeId)
    ) ??
    active.find((shift) => isCompanyWideShift(shift) && shift.days.includes(weekday)) ??
    null
  );
}
