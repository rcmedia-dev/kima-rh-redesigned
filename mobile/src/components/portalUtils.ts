import { weekdayLabel } from '../lib/dates';
import { COMPANY_WIDE_DEPARTMENT } from '../lib/types';
import type { AttendanceRecord, Shift, ShiftAssignment } from '../lib/types';

const MONTHS_LONG = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTHS_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const WEEKDAYS_LONG = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const pad = (value: number) => String(value).padStart(2, '0');

export const formatClock = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

export const localIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const formatLongDate = (date: Date) =>
  `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()} de ${MONTHS_LONG[
    date.getMonth()
  ].toLowerCase()} de ${date.getFullYear()}`;

export const formatShortDate = (iso: string) => {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${Number(day)} ${MONTHS_SHORT[Number(month) - 1]} ${year}`;
};

export const formatWeekdayShortDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
};

export const periodLabel = (period: string) => {
  const [year, month] = period.split('-');
  const name = MONTHS_LONG[Number(month) - 1];
  if (!year || !name) return period;
  return `${name} ${year}`;
};

export const shortMonthName = (date: Date) => MONTHS_SHORT[date.getMonth()];

export const greeting = (date: Date) => {
  if (date.getHours() < 12) return 'Bom dia,';
  if (date.getHours() < 19) return 'Boa tarde,';
  return 'Boa noite,';
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'RH';

export const toMinutes = (time: string) => {
  if (!/^\d{1,2}:\d{2}$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
};

export const minutesToTime = (minutes: number) => {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
};

export const durationBetween = (entry: string, exit: string) => {
  const start = toMinutes(entry);
  const end = toMinutes(exit);
  if (start === null || end === null) return 0;
  return end >= start ? end - start : end + 1440 - start;
};

export const formatDuration = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}h ${pad(minutes % 60)}m`;

export const workedMinutesFor = (
  record: Pick<AttendanceRecord, 'entry' | 'exit'> | undefined,
  now: Date
) => {
  if (!record?.entry) return 0;
  if (record.exit) return durationBetween(record.entry, record.exit);

  const entry = toMinutes(record.entry);
  if (entry === null) return 0;

  const current = now.getHours() * 60 + now.getMinutes();
  return current >= entry ? current - entry : current + 1440 - entry;
};

export const weekDates = (date: Date) => {
  const monday = new Date(date);
  const weekday = date.getDay();
  monday.setDate(date.getDate() + (weekday === 0 ? -6 : 1 - weekday));

  return Array.from({ length: 5 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return localIsoDate(day);
  });
};

export const monthMinutes = (records: AttendanceRecord[], period: string) =>
  records
    .filter((record) => record.date.startsWith(period))
    .reduce((total, record) => total + durationBetween(record.entry, record.exit), 0);

export const assiduity = (records: AttendanceRecord[]) => {
  const considered = records.filter((record) => record.status !== 'Férias');
  if (considered.length === 0) return 0;

  const present = considered.filter(
    (record) => record.status === 'Presente' || record.status === 'Atraso'
  ).length;

  return Math.round((present / considered.length) * 100);
};

/** Turno previsto para uma data: roster explícito, template ou escala da empresa. */
export const resolveShiftForDate = (
  shifts: Shift[],
  assignments: ShiftAssignment[],
  employeeId: string,
  date: string
): Shift | undefined => {
  const assignment = assignments.find(
    (item) => item.employeeId === employeeId && item.date === date
  );
  if (assignment) {
    const explicit = shifts.find((shift) => shift.id === assignment.shiftId);
    if (explicit) return explicit;
  }

  const weekday = weekdayLabel(date);
  const active = shifts.filter((shift) => shift.status === 'Ativa');

  return (
    active.find(
      (shift) =>
        shift.days.includes(weekday) &&
        shift.department !== COMPANY_WIDE_DEPARTMENT &&
        shift.employeeIds.includes(employeeId)
    ) ??
    active.find(
      (shift) => shift.department === COMPANY_WIDE_DEPARTMENT && shift.days.includes(weekday)
    )
  );
};
