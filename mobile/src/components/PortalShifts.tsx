import { weekdayLabel } from '../lib/dates';
import type { PortalData } from './portalTypes';
import { IconTile, MdIcon, PageHead, PortalBadge, SectionHead } from './portalUi';
import {
  formatWeekdayShortDate,
  localIsoDate,
  resolveShiftForDate,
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
  const todayShift = resolveShiftForDate(
    data.shifts,
    data.shiftAssignments,
    data.employee.id,
    data.today
  );
  const upcoming = dates.slice(1).map((date) => ({
    date,
    shift: resolveShiftForDate(
      data.shifts,
      data.shiftAssignments,
      data.employee.id,
      date
    ),
  }));

  return (
    <div>
      <PageHead
        title="Escalas"
        description="Consulte o seu turno de hoje e os próximos dias."
      />

      <div className="relative overflow-hidden rounded-[24px] border border-ds-line bg-ds-surface p-[18px]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <IconTile tone="brand" className="h-[42px] w-[42px] rounded-[14px]">
              <MdIcon name="fa-clock" className="text-[20px]" />
            </IconTile>
            <div className="min-w-0">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.03em] text-ds-muted">
                Turno de hoje
              </span>
              <strong className="mt-1 block truncate text-[16px] font-semibold text-ds-ink">
                {todayShift?.name ?? 'Sem turno atribuído'}
              </strong>
              <small className="mt-0.5 block text-[11.5px] text-ds-muted">
                {formatWeekdayShortDate(data.today)}
              </small>
            </div>
          </div>
          <PortalBadge tone={todayShift ? 'success' : 'neutral'} dot>
            {todayShift?.shift ?? 'Livre'}
          </PortalBadge>
        </div>

        {todayShift ? (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-[14px] bg-ds-surface-muted px-2.5 py-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.03em] text-ds-muted">
                  Horário
                </span>
                <strong className="mt-1 block text-[12.5px] tabular-nums text-ds-ink">
                  {todayShift.startTime} – {todayShift.endTime}
                </strong>
              </div>
              <div className="rounded-[14px] bg-ds-surface-muted px-2.5 py-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.03em] text-ds-muted">
                  Pausa
                </span>
                <strong className="mt-1 block text-[12.5px] tabular-nums text-ds-ink">
                  {todayShift.breakMinutes} min
                </strong>
              </div>
              <div className="rounded-[14px] bg-ds-surface-muted px-2.5 py-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.03em] text-ds-muted">
                  Tolerância
                </span>
                <strong className="mt-1 block text-[12.5px] tabular-nums text-ds-ink">
                  {todayShift.toleranceMinutes} min
                </strong>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-dashed border-ds-line pt-3 text-[11px] text-ds-muted">
              <span className="inline-flex items-center gap-1.5">
                <MdIcon name="fa-location-dot" className="text-[12px]" />
                {todayShift.department || 'Sem departamento'}
              </span>
              {todayShift.notes && (
                <>
                  <span className="text-ds-line-strong">·</span>
                  <span>{todayShift.notes}</span>
                </>
              )}
            </div>
          </>
        ) : (
          <p className="mt-3 rounded-[14px] bg-ds-surface-muted px-3 py-2.5 text-[11.5px] text-ds-muted">
            Não tem nenhum turno previsto para hoje.
          </p>
        )}
      </div>

      <SectionHead title="Próximos dias" hint="7 dias" />
      <div className="rounded-[20px] border border-ds-line bg-ds-surface px-4 py-1">
        {upcoming.map(({ date, shift }) => (
          <div
            key={date}
            className="flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0"
          >
            <div className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[13px] bg-ds-brand-soft text-[10px] font-bold uppercase text-ds-brand-ink">
              {weekdayLabel(date)}
            </div>
            <div className="min-w-0 flex-1">
              <strong className="block text-[12.5px] font-semibold text-ds-ink">
                {formatWeekdayShortDate(date)}
              </strong>
              <small className="mt-0.5 block truncate text-[11px] text-ds-muted">
                {shift ? `${shift.name} · ${shift.startTime}–${shift.endTime}` : 'Sem turno'}
              </small>
            </div>
            {shift ? (
              <PortalBadge tone="brand">{shift.shift}</PortalBadge>
            ) : (
              <PortalBadge tone="neutral">Livre</PortalBadge>
            )}
          </div>
        ))}
      </div>

      <p className="mt-3 flex items-start gap-[7px] text-[11px] leading-snug text-ds-muted">
        <MdIcon name="fa-circle-info" className="mt-px text-[14px]" />
        As escalas são definidas pelo RH. Alterações aparecem aqui automaticamente.
      </p>
    </div>
  );
}
