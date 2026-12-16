import type { PunchDay } from './types';

export interface ShiftRule {
  startTime: string;
  toleranceMinutes: number;
}

export interface AttendanceDayResult {
  date: string;
  entry: string | null;
  exit: string | null;
  kind: 'worked' | 'one-mark' | 'absent' | 'justified';
  /** Entrada acima do início previsto + tolerância da escala. */
  late: boolean;
  /** Minutos de atraso além da tolerância (0 quando não há atraso). */
  lateMinutes: number;
  justification: string;
}

export interface AttendanceSummary {
  days: AttendanceDayResult[];
  workedDays: number;
  oneMarkDays: number;
  absentDays: number;
  justifiedAbsentDays: number;
  unjustifiedAbsentDays: number;
  lateDays: number;
  lateMinutes: number;
  totalWorkedMinutes: number;
}

export interface AttendanceInput {
  dates: string[];
  days: Record<string, PunchDay>;
  justifications?: Record<string, string>;
  /** Escala prevista de cada dia; sem escala usa a regra indicada abaixo. */
  shiftForDate?: (date: string) => ShiftRule | null;
  expectedStart?: string;
  toleranceMinutes?: number;
}

export function parseTimeToMinutes(time: string | null | undefined): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Classifica cada dia e soma faltas, atrasos e horas trabalhadas.
 * O atraso usa a escala do dia (início e tolerância). Sem escala, usa a
 * regra indicada em `expectedStart`/`toleranceMinutes`.
 */
export function computeAttendance(input: AttendanceInput): AttendanceSummary {
  const fallbackStart = input.expectedStart ?? '08:00';
  const fallbackTolerance = input.toleranceMinutes ?? 10;
  const justifications = input.justifications ?? {};

  const days: AttendanceDayResult[] = input.dates.map((date) => {
    const punch = input.days[date];
    const entry = punch?.in ?? null;
    const exit = punch?.out ?? null;
    const justification = justifications[date] ?? '';

    if (!entry && !exit) {
      return {
        date,
        entry: null,
        exit: null,
        kind: justification ? 'justified' : 'absent',
        late: false,
        lateMinutes: 0,
        justification,
      };
    }

    const shift = input.shiftForDate?.(date) ?? null;
    const start = parseTimeToMinutes(shift?.startTime ?? fallbackStart) ?? 0;
    const tolerance = shift?.toleranceMinutes ?? fallbackTolerance;
    const entryMinutes = parseTimeToMinutes(entry);
    const lateMinutes =
      entryMinutes === null ? 0 : Math.max(0, entryMinutes - start - tolerance);

    return {
      date,
      entry,
      exit,
      kind: entry && exit ? 'worked' : 'one-mark',
      late: lateMinutes > 0,
      lateMinutes,
      justification: '',
    };
  });

  const workedDays = days.filter((day) => day.kind === 'worked').length;
  const oneMarkDays = days.filter((day) => day.kind === 'one-mark').length;
  const absentDays = days.filter((day) => day.kind === 'absent' || day.kind === 'justified').length;
  const justifiedAbsentDays = days.filter((day) => day.kind === 'justified').length;
  const lateDays = days.filter((day) => day.late).length;
  const lateMinutes = days.reduce((sum, day) => sum + day.lateMinutes, 0);
  const totalWorkedMinutes = days.reduce((sum, day) => {
    if (!day.entry || !day.exit) return sum;
    const start = parseTimeToMinutes(day.entry);
    const end = parseTimeToMinutes(day.exit);
    return start !== null && end !== null && end > start ? sum + (end - start) : sum;
  }, 0);

  return {
    days,
    workedDays,
    oneMarkDays,
    absentDays,
    justifiedAbsentDays,
    unjustifiedAbsentDays: absentDays - justifiedAbsentDays,
    lateDays,
    lateMinutes,
    totalWorkedMinutes,
  };
}
