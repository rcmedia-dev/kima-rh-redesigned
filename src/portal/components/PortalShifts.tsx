import { cn } from '../lib/utils';
import type { PortalData } from './portalTypes';
import { MdIcon, PageHead, PortalBadge } from './portalUi';
import {
  formatWeekdayShortDate,
  localIsoDate,
  resolveShiftForDate,
  shortMonthName,
  toMinutes,
} from './portalUtils';

interface PortalShiftsProps {
  data: PortalData;
}

const nextDates = (today: string, count: number) => {
  const start = new Date(`${today}T00:00:00`);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return localIsoDate(date);
  });
};

export function PortalShifts({ data }: PortalShiftsProps) {
  const dates = nextDates(data.today, 7);
  const resolved = dates.map((date) => ({
    date,
    shift: resolveShiftForDate(data.shifts, data.shiftAssignments, data.employee.id, date),
  }));
  const todayShift = resolved[0]?.shift;

  const dayTitle = (date: string) => {
    const d = new Date(`${date}T00:00:00`);
    if (date === data.today) return `Hoje · ${d.getDate()} ${shortMonthName(d)}`;
    const weekday = d.toLocaleDateString('pt-PT', { weekday: 'long' });
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · ${d.getDate()} ${shortMonthName(d)}`;
  };

  const spanHours = (() => {
    if (!todayShift) return null;
    const start = toMinutes(todayShift.startTime);
    const end = toMinutes(todayShift.endTime);
    if (start === null || end === null) return null;
    const hours = (end - start) / 60;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1).replace('.', ',')}h`;
  })();

  return (
    <div>
      <PageHead
        eyebrow="Planeamento"
        title="Escalas"
        description="Definidas pelo RH · só leitura"
      />

      {todayShift ? (
        <div className="mb-3.5 rounded-ds-lg border border-ds-brand-tint bg-ds-surface p-4">
          <div className="flex items-center justify-between gap-2.5">
            <span className="text-ds-micro uppercase text-ds-brand-ink">
              Hoje · {todayShift.name}
            </span>
            <PortalBadge tone="success" dot>
              {todayShift.status}
            </PortalBadge>
          </div>
          <p className="mt-1 text-[25px] font-bold leading-tight tabular-nums text-ds-ink">
            {todayShift.startTime} – {todayShift.endTime}
          </p>
          <p className="mt-0.5 text-ds-sm text-ds-muted">
            {todayShift.days.join(' · ')} · tolerância de {todayShift.toleranceMinutes} minutos
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <PortalBadge tone="brand">
              <MdIcon name="fa-mug-hot" className="text-[12px]" />
              Pausa {todayShift.breakMinutes} min
            </PortalBadge>
            <PortalBadge tone="neutral">
              <MdIcon name="fa-briefcase" className="text-[12px]" />
              {todayShift.department || 'Sem departamento'}
            </PortalBadge>
            {spanHours && (
              <PortalBadge tone="neutral">
                <MdIcon name="fa-clock" className="text-[12px]" />
                {spanHours} / dia
              </PortalBadge>
            )}
          </div>
          {todayShift.notes && (
            <p className="mt-3 border-t border-dashed border-ds-line pt-3 text-[11px] text-ds-muted">
              {todayShift.notes}
            </p>
          )}
        </div>
      ) : (
        <div className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
          <div className="flex items-center justify-between gap-2.5">
            <span className="text-ds-micro uppercase text-ds-subtle">Hoje</span>
            <PortalBadge tone="neutral" dot>
              Livre
            </PortalBadge>
          </div>
          <p className="mt-2 text-ds-heading text-ds-ink">Sem turno atribuído</p>
          <p className="mt-0.5 text-ds-sm text-ds-muted">
            {formatWeekdayShortDate(data.today)} · Não tem nenhum turno previsto para hoje.
          </p>
        </div>
      )}

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <h3 className="mb-1 text-ds-heading text-ds-ink">Próximos dias</h3>
        {resolved.map(({ date, shift }) => {
          const isToday = date === data.today;
          return (
            <div
              key={date}
              className={cn(
                'flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0',
                isToday &&
                  'mb-1 mt-1 rounded-ds border border-ds-brand-tint bg-ds-brand-soft px-2.5 last:mb-0'
              )}
            >
              <span
                className={cn(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm',
                  shift
                    ? 'bg-ds-brand-soft text-ds-brand'
                    : 'bg-ds-surface-muted text-ds-subtle'
                )}
              >
                <MdIcon name="fa-calendar-check" className="text-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ds-body font-semibold text-ds-ink">{dayTitle(date)}</p>
                <p className="mt-0.5 truncate text-ds-xs text-ds-muted">
                  {shift ? `${shift.name} · ${shift.startTime}–${shift.endTime}` : 'Folga'}
                </p>
              </div>
              {shift ? (
                <PortalBadge tone="brand">Turno</PortalBadge>
              ) : (
                <PortalBadge tone="neutral" dot>
                  Livre
                </PortalBadge>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
