const MONTHS = [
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

/** ISO (AAAA-MM-DD) → "25 de Maio de 2026". */
export const formatDateHuman = (iso: string) => {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  const monthName = MONTHS[Number(month) - 1];
  if (!year || !monthName || !day) return iso;
  return `${Number(day)} de ${monthName} de ${year}`;
};

/** Intervalo em formato legível: "1 a 12 de Dezembro de 2026" quando faz sentido. */
export const formatDateRange = (start: string, end: string) => {
  if (!start) return '—';
  if (!end || end === start) return formatDateHuman(start);

  const [startYear, startMonth, startDay] = start.split('-');
  const [endYear, endMonth, endDay] = end.split('-');

  if (startYear === endYear && startMonth === endMonth) {
    return `${Number(startDay)} a ${Number(endDay)} de ${MONTHS[Number(startMonth) - 1]} de ${startYear}`;
  }

  if (startYear === endYear) {
    return `${Number(startDay)} de ${MONTHS[Number(startMonth) - 1]} a ${Number(endDay)} de ${
      MONTHS[Number(endMonth) - 1]
    } de ${startYear}`;
  }

  return `${formatDateHuman(start)} a ${formatDateHuman(end)}`;
};

/** Tempo de casa desde uma data ISO: "2 anos e 3 meses". */
export const formatTenure = (iso: string) => {
  if (!iso) return '—';
  const start = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(start.getTime())) return '—';

  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;

  if (months < 0) return '—';
  if (months === 0) return 'Menos de 1 mês';

  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts: string[] = [];

  if (years > 0) parts.push(`${years} ${years === 1 ? 'ano' : 'anos'}`);
  if (rest > 0) parts.push(`${rest} ${rest === 1 ? 'mês' : 'meses'}`);

  return parts.join(' e ');
};

/** Número de dias inclusivo entre duas datas ISO, ou null se inválido. */
export const countDays = (start: string, end: string) => {
  if (!start || !end) return null;
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime < startTime) return null;
  return Math.round((endTime - startTime) / 86400000) + 1;
};

/** Datas ISO (AAAA-MM-DD) entre start e end, inclusive. Limite: 366 dias. */
export const eachDateInclusive = (start: string, end: string): string[] => {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);

  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return dates;

  while (cursor <= last && dates.length < 366) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
};

/** Dias úteis (segunda a sexta) entre duas datas ISO, inclusive. */
export const workingDaysBetween = (start: string, end: string) => {
  if (!start || !end) return 0;

  return eachDateInclusive(start, end).reduce((total, iso) => {
    const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    return total + (weekday === 0 || weekday === 6 ? 0 : 1);
  }, 0);
};

/** Etiqueta do dia da semana (Dom..Sáb) para uma data ISO. */
export const weekdayLabel = (iso: string) => {
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][weekday] ?? '';
};
