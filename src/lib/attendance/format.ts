import { formatMoney } from '../money';

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const WEEKDAYS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

export function weekdayOf(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? '';
}

export function dateLong(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${weekdayOf(date)}, dia ${day} de ${MONTHS[month - 1]}`;
}

export function periodLabel(dates: string[]): string {
  if (dates.length === 0) return 'sem período';
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const first = dates[0].split('-').map(Number);
  const last = dates[dates.length - 1].split('-').map(Number);
  if (first[0] === last[0] && first[1] === last[1]) {
    return `${cap(MONTHS[first[1] - 1])} de ${first[0]}`;
  }
  if (first[0] === last[0]) {
    return `${cap(MONTHS[first[1] - 1])} a ${MONTHS[last[1] - 1]} de ${first[0]}`;
  }
  return `${cap(MONTHS[first[1] - 1])} de ${first[0]} a ${MONTHS[last[1] - 1]} de ${last[0]}`;
}

export function shortDate(date: string): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

export function formatKz(value: number): string {
  return `${formatMoney(value)} Kz`;
}

export function formatHours(hours: number): string {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  return minutes === 0 ? `${whole}h` : `${whole}h${String(minutes).padStart(2, '0')}`;
}
