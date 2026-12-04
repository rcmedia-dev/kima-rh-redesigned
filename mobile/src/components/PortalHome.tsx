import { cn } from '../lib/utils';
import type { Circular } from '../lib/types';
import type { PortalData, PortalTab } from './portalTypes';
import { EventRow, IconTile, MdIcon, PortalBadge, SectionHead } from './portalUi';
import { CircularCard } from './PortalCirculars';
import {
  assiduity,
  formatDuration,
  formatLongDate,
  greeting,
  monthMinutes,
  shortMonthName,
} from './portalUtils';

interface PortalHomeProps {
  data: PortalData;
  now: Date;
  onNavigate: (tab: PortalTab) => void;
  onOpenAgenda: () => void;
  onOpenLeave: () => void;
  onOpenCirculars: () => void;
  onOpenCircular: (circular: Circular) => void;
  onPunch: () => void;
}

export function PortalHome({
  data,
  now,
  onNavigate,
  onOpenAgenda,
  onOpenLeave,
  onOpenCirculars,
  onOpenCircular,
  onPunch,
}: PortalHomeProps) {
  const record = data.todayRecord;
  const hasEntry = Boolean(record?.entry);
  const hasExit = Boolean(record?.exit);
  const statusLabel = hasExit ? 'Ponto concluído' : hasEntry ? 'Trabalhando' : 'Fora de serviço';
  const punchLabel = hasExit ? 'Ponto concluído' : hasEntry ? 'Registar saída' : 'Registar entrada';

  const month = data.today.slice(0, 7);
  const monthlyMinutes = monthMinutes(data.attendance, month);
  const rate = assiduity(data.attendance);

  const payday = new Date(
    now.getFullYear(),
    now.getMonth() + (now.getDate() > 25 ? 1 : 0),
    25
  );
  const paydayLabel = `${payday.getDate()} ${shortMonthName(payday)}`;

  const sortedEvents = [...data.events].sort((a, b) =>
    `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
  );
  const todayEvents = sortedEvents.filter((event) => event.date === data.today);
  const agendaEvents = (
    todayEvents.length > 0 ? todayEvents : sortedEvents.filter((event) => event.date >= data.today)
  ).slice(0, 2);
  const circulars = data.circulars.slice(0, 2);

  const quickStats = [
    { icon: 'fa-calendar-days', tone: 'brand' as const, value: String(data.balance.available), label: 'dias de férias' },
    { icon: 'fa-clock', tone: 'info' as const, value: `${Math.floor(monthlyMinutes / 60)}h`, label: 'horas este mês' },
    { icon: 'fa-wallet', tone: 'success' as const, value: paydayLabel, label: 'próximo pagamento' },
    { icon: 'fa-grip', tone: 'warning' as const, value: `${rate}%`, label: 'assiduidade' },
  ];

  const quickActions = [
    { icon: 'fa-clock', label: 'Marcar ponto', onClick: () => onNavigate('ponto') },
    { icon: 'fa-calendar-days', label: 'Pedir férias', onClick: onOpenLeave },
    { icon: 'fa-wallet', label: 'Ver recibo', onClick: () => onNavigate('recibos') },
    { icon: 'fa-calendar-check', label: 'Ver escala', onClick: () => onNavigate('escalas') },
  ];

  return (
    <div>
      <div className="mb-[18px] mt-2">
        <p className="text-[14px] text-ds-muted">{greeting(now)}</p>
        <h1 className="mt-0.5 text-[28px] font-semibold leading-[1.1] tracking-[-0.5px] text-ds-ink">
          {data.employee.name}
        </h1>
        <p className="mt-1.5 text-[12px] text-ds-muted">{formatLongDate(now)}</p>
      </div>

      <div className="relative overflow-hidden rounded-[24px] bg-ds-brand p-5 text-white">
        <div className="pointer-events-none absolute -right-[52px] -top-[72px] h-[184px] w-[184px] rounded-full bg-white/[0.08]" />
        <div className="pointer-events-none absolute -bottom-[60px] -left-[30px] h-[130px] w-[130px] rounded-full bg-white/[0.06]" />

        <div className="relative z-[1] flex items-center justify-between gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-white/80">
            Ponto de hoje
          </span>
          <PortalBadge tone={hasExit ? 'success' : 'live'} dot>
            {statusLabel}
          </PortalBadge>
        </div>

        <div className="relative z-[1] mt-3.5 flex items-baseline gap-2">
          <span className="text-[38px] font-semibold leading-none tracking-[-0.02em] tabular-nums">
            {formatDuration(data.workedMinutes)}
          </span>
          <small className="text-[11.5px] text-white/70">tempo trabalhado</small>
        </div>

        <div className="relative z-[1] mt-[15px] grid grid-cols-3 gap-2">
          {[
            { label: 'Entrada', value: record?.entry || '—' },
            { label: 'Saída', value: record?.exit || '—' },
            { label: 'Intervalo', value: '01:00' },
          ].map((row) => (
            <div
              key={row.label}
              className="flex flex-col gap-0.5 rounded-[14px] bg-white/[0.14] px-2.5 py-[9px]"
            >
              <span className="text-[10.5px] text-white/75">{row.label}</span>
              <strong className="text-[14px] font-semibold tabular-nums">{row.value}</strong>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onPunch}
          disabled={hasExit}
          className={cn(
            'relative z-[1] mt-[15px] flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-ds-brand-ink transition-colors hover:bg-white/90',
            hasExit && 'cursor-default opacity-85'
          )}
        >
          <MdIcon
            name={hasExit ? 'fa-circle-check' : hasEntry ? 'fa-arrow-right-from-bracket' : 'fa-arrow-right-to-bracket'}
            className="text-[18px]"
          />
          {punchLabel}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {quickStats.map((stat) => (
          <div
            key={stat.label}
            className="flex items-center gap-2.5 rounded-[18px] border border-ds-line bg-ds-surface p-[13px]"
          >
            <IconTile tone={stat.tone}>
              <MdIcon name={stat.icon} className="text-[22px]" />
            </IconTile>
            <div className="min-w-0">
              <strong className="block text-[18px] font-semibold leading-none tabular-nums text-ds-ink">
                {stat.value}
              </strong>
              <small className="mt-0.5 block text-[11px] text-ds-muted">{stat.label}</small>
            </div>
          </div>
        ))}
      </div>

      <SectionHead
        title="Agenda de hoje"
        action={
          <button
            type="button"
            onClick={onOpenAgenda}
            className="text-[13px] font-semibold text-ds-brand"
          >
            Ver tudo
          </button>
        }
      />
      <div className="flex flex-col gap-2">
        {agendaEvents.length === 0 ? (
          <p className="rounded-[18px] border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
            Sem compromissos agendados.
          </p>
        ) : (
          agendaEvents.map((event) => <EventRow key={event.id} event={event} />)
        )}
      </div>

      <SectionHead title="Ações rápidas" />
      <div className="grid grid-cols-4 gap-2">
        {quickActions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            className="flex min-h-[92px] flex-col items-center gap-[7px] rounded-[18px] border border-ds-line bg-ds-surface px-[5px] py-[13px] transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft"
          >
            <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-ds-brand-soft text-ds-brand">
              <MdIcon name={action.icon} className="text-[22px]" />
            </span>
            <span className="text-center text-[11px] font-semibold leading-tight text-ds-body">
              {action.label}
            </span>
          </button>
        ))}
      </div>

      <SectionHead
        title="Comunicados"
        action={
          <button
            type="button"
            onClick={onOpenCirculars}
            className="text-[13px] font-semibold text-ds-brand"
          >
            Ver todos
          </button>
        }
      />
      <div className="flex flex-col gap-2">
        {circulars.length === 0 ? (
          <p className="rounded-[18px] border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
            Sem comunicados de momento.
          </p>
        ) : (
          circulars.map((circular) => (
            <CircularCard key={circular.id} circular={circular} onOpen={onOpenCircular} />
          ))
        )}
      </div>
    </div>
  );
}
