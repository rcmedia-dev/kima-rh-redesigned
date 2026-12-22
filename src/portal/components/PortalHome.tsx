import { cn } from '../lib/utils';
import { formatMoney } from '../lib/money';
import { payrollNet } from '../lib/types';
import type { Circular } from '../lib/types';
import type { PortalData, PortalTab } from './portalTypes';
import { IconTile, MdIcon, PortalBadge } from './portalUi';
import {
  assiduity,
  formatDuration,
  formatLongDate,
  formatShortDate,
  greeting,
  minutesToTime,
  monthMinutes,
  pad,
  resolveShiftForDate,
  shortMonthName,
  toMinutes,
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
  const isBiometric = data.pointSettings.method === 'Biométrico';
  const hasEntry = Boolean(record?.entry);
  const hasExit = Boolean(record?.exit);
  const statusLabel = hasExit ? 'Ponto concluído' : hasEntry ? 'Em turno' : 'Fora de serviço';
  const punchLabel = hasExit ? 'Ponto concluído' : hasEntry ? 'Registar saída' : 'Registar entrada';

  const todayShift = resolveShiftForDate(
    data.shifts,
    data.shiftAssignments,
    data.employee.id,
    data.today
  );
  const entryMinutes = record?.entry ? toMinutes(record.entry) : null;
  const shiftStartMinutes = todayShift ? toMinutes(todayShift.startTime) : null;
  const pauseBase = entryMinutes ?? shiftStartMinutes;
  const pauseStart = pauseBase !== null ? minutesToTime(pauseBase + 270) : '—';
  const pauseEnd = pauseBase !== null ? minutesToTime(pauseBase + 330) : '—';
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const pauseDone = pauseBase !== null && nowMinutes >= pauseBase + 330;
  const expectedMinutes =
    todayShift && toMinutes(todayShift.endTime) !== null && shiftStartMinutes !== null
      ? toMinutes(todayShift.endTime)! - shiftStartMinutes - todayShift.breakMinutes
      : 480;
  const dayProgress =
    expectedMinutes > 0 ? Math.min(100, Math.round((data.workedMinutes / expectedMinutes) * 100)) : 0;

  const month = data.today.slice(0, 7);
  const monthlyMinutes = monthMinutes(data.attendance, month);
  const rate = assiduity(data.attendance);

  const payday = new Date(
    now.getFullYear(),
    now.getMonth() + (now.getDate() > 25 ? 1 : 0),
    25
  );
  const paydayLabel = `${payday.getDate()} ${shortMonthName(payday)}`;
  const paydayPeriod = `${payday.getFullYear()}-${pad(payday.getMonth() + 1)}`;
  const paydayEntry = data.payroll.find((entry) => entry.period === paydayPeriod);
  const paydayHint = paydayEntry
    ? `${formatMoney(payrollNet(paydayEntry))} AOA estimados`
    : 'a processar';

  const sortedEvents = [...data.events].sort((a, b) =>
    `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
  );
  const todayEvents = sortedEvents.filter((event) => event.date === data.today);
  const agendaEvents = (
    todayEvents.length > 0 ? todayEvents : sortedEvents.filter((event) => event.date >= data.today)
  ).slice(0, 2);
  const circulars = data.circulars.slice(0, 2);

  const quickStats = [
    {
      icon: 'fa-calendar-days',
      tone: 'brand' as const,
      label: 'Férias disponíveis',
      value: String(data.balance.available),
      hint: `de ${data.balance.entitlement} no ano`,
    },
    {
      icon: 'fa-clock',
      tone: 'info' as const,
      label: 'Horas este mês',
      value: `${Math.floor(monthlyMinutes / 60)}h`,
      hint: 'meta 176h',
    },
    {
      icon: 'fa-chart-line',
      tone: 'success' as const,
      label: 'Assiduidade',
      value: `${rate}%`,
      hint: 'últimos 3 meses',
    },
    {
      icon: 'fa-wallet',
      tone: 'warning' as const,
      label: 'Próx. pagamento',
      value: paydayLabel,
      hint: paydayHint,
    },
  ];

  const quickActions = isBiometric
    ? [
        { icon: 'fa-calendar-days', tone: 'info' as const, label: 'Pedir férias', onClick: onOpenLeave },
        { icon: 'fa-wallet', tone: 'success' as const, label: 'Ver recibo', onClick: () => onNavigate('recibos') },
        { icon: 'fa-calendar-check', tone: 'warning' as const, label: 'Ver escala', onClick: () => onNavigate('escalas') },
      ]
    : [
        { icon: 'fa-clock', tone: 'brand' as const, label: 'Marcar ponto', onClick: () => onNavigate('ponto') },
        { icon: 'fa-calendar-days', tone: 'info' as const, label: 'Pedir férias', onClick: onOpenLeave },
        { icon: 'fa-wallet', tone: 'success' as const, label: 'Ver recibo', onClick: () => onNavigate('recibos') },
        { icon: 'fa-calendar-check', tone: 'warning' as const, label: 'Ver escala', onClick: () => onNavigate('escalas') },
      ];

  const firstName = data.employee.name.trim().split(/\s+/)[0] ?? data.employee.name;

  const heroRows = [
    {
      icon: hasEntry ? 'fa-check' : 'fa-arrow-right-to-bracket',
      label: `Entrada · ${record?.entry || '—'}`,
      badge: hasEntry
        ? ({ tone: 'success' as const, text: 'Registado' })
        : ({ tone: 'warning' as const, text: 'Pendente' }),
    },
    {
      icon: pauseDone ? 'fa-check' : 'fa-mug-hot',
      label: `Pausa · ${pauseStart}–${pauseEnd}`,
      badge: pauseDone
        ? ({ tone: 'success' as const, text: 'Registado' })
        : ({ tone: 'warning' as const, text: 'Pendente' }),
    },
    {
      icon: hasExit ? 'fa-check' : 'fa-arrow-right-from-bracket',
      label: `Saída · ${record?.exit || todayShift?.endTime || '—'}`,
      badge: hasExit
        ? ({ tone: 'success' as const, text: 'Registado' })
        : ({ tone: 'warning' as const, text: 'Pendente' }),
    },
  ];

  return (
    <div>
      <div className="mb-[18px]">
        <p className="text-ds-micro uppercase text-ds-subtle">
          {formatLongDate(now).replace(/ de \d{4}$/, '')}
        </p>
        <h1 className="mt-0.5 text-ds-display text-ds-ink">
          {greeting(now)} {firstName}
        </h1>
        <p className="mt-0.5 text-ds-body text-ds-muted">
          {data.employee.role} · {data.employee.department}
        </p>
      </div>

      {isBiometric ? (
        <div className="relative mb-3.5 overflow-hidden rounded-ds-lg border border-ds-brand-tint bg-ds-brand-soft p-[18px]">
          <div className="pointer-events-none absolute -right-[42px] -top-[56px] h-[150px] w-[150px] rounded-full bg-ds-brand/[0.07]" />
          <div className="relative z-[1] flex items-start gap-3">
            <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-ds bg-ds-brand-gradient text-white shadow-[0_10px_20px_-10px_rgba(124,58,237,0.6)]">
              <MdIcon name="fa-fingerprint" className="text-[21px]" />
            </span>
            <div>
              <h3 className="text-[16px] font-bold leading-tight text-ds-ink">
                Lembre-se de ser pontual
              </h3>
              <p className="mt-1 text-[12.5px] leading-snug text-ds-body">
                Chegue a tempo e cumpra o seu horário. O seu bem-estar e o da equipa contam.
              </p>
            </div>
          </div>
          {todayShift && (
            <span className="relative z-[1] mt-3 inline-flex items-center gap-1.5 rounded-full border border-ds-brand-tint bg-ds-surface px-2.5 py-1.5 text-[11.5px] font-semibold text-ds-brand-ink">
              <MdIcon name="fa-clock" className="text-[12px]" />
              Turno de hoje · {todayShift.startTime} – {todayShift.endTime}
            </span>
          )}
          <p className="relative z-[1] mt-3 flex items-start gap-2 border-t border-dashed border-ds-brand-tint pt-2.5 text-[11.5px] leading-snug text-ds-muted">
            <MdIcon name="fa-circle-info" className="mt-0.5 text-[13px]" />
            O registo de ponto é feito no leitor biométrico da empresa. Não precisa de marcar no app.
          </p>
        </div>
      ) : (
      <div className="relative mb-3.5 overflow-hidden rounded-ds-lg bg-ds-brand-gradient p-[18px] text-white">
        <div className="pointer-events-none absolute -right-[54px] -top-[74px] h-[184px] w-[184px] rounded-full bg-white/[0.08]" />
        <div className="relative z-[1]">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-white/80">
                Ponto de hoje
              </p>
              <p className="mt-0.5 text-[25px] font-bold leading-tight tabular-nums">
                {formatDuration(data.workedMinutes)}
              </p>
              <p className="mt-0.5 text-[12.5px] text-white/80">
                trabalhados{todayShift ? ` · turno até às ${todayShift.endTime}` : ''}
              </p>
            </div>
            <PortalBadge tone={hasExit ? 'success' : 'live'} dot>
              {statusLabel}
            </PortalBadge>
          </div>

          <div className="mb-3 mt-3.5 h-2 overflow-hidden rounded-full bg-white/[0.22]">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-500"
              style={{ width: `${dayProgress}%` }}
            />
          </div>

          <div className="grid gap-[7px]">
            {heroRows.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-[12.5px]">
                <span className="flex items-center gap-2">
                  <MdIcon name={row.icon} className="text-[14px]" />
                  {row.label}
                </span>
                <PortalBadge tone={row.badge.tone} dot>
                  {row.badge.text}
                </PortalBadge>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onPunch}
            disabled={hasExit}
            className={cn(
              'mt-3.5 flex h-12 w-full items-center justify-center gap-2 rounded-ds bg-white text-[14px] font-semibold text-ds-brand-ink transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-85'
            )}
          >
            {punchLabel}
            <MdIcon name="fa-chevron-right" className="text-[13px]" />
          </button>
        </div>
      </div>
      )}

      <div className="mb-3.5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quickStats.map((stat) => (
          <div key={stat.label} className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-ds-sm font-medium text-ds-muted">{stat.label}</span>
              <IconTile tone={stat.tone}>
                <MdIcon name={stat.icon} className="text-[16px]" />
              </IconTile>
            </div>
            <p className="mt-1 text-ds-title tabular-nums text-ds-ink">{stat.value}</p>
            <p className="text-ds-xs text-ds-subtle">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="mb-3 flex items-start justify-between gap-2.5">
          <div>
            <h3 className="text-ds-heading text-ds-ink">Agenda de hoje</h3>
            <p className="mt-0.5 text-ds-xs text-ds-muted">
              {todayEvents.length > 0
                ? `${todayEvents.length} compromisso${todayEvents.length > 1 ? 's' : ''}`
                : 'Sem compromissos hoje'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAgenda}
            className="inline-flex items-center gap-1 rounded-ds-sm px-1.5 py-1 text-ds-sm font-semibold text-ds-brand-ink hover:bg-ds-brand-soft"
          >
            Ver tudo
            <MdIcon name="fa-chevron-right" className="text-[11px]" />
          </button>
        </div>
        {agendaEvents.length === 0 ? (
          <p className="py-1 text-ds-xs text-ds-muted">Sem compromissos agendados.</p>
        ) : (
          agendaEvents.map((event) => (
            <div
              key={event.id}
              className="flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0"
            >
              <IconTile tone="brand">
                <MdIcon name="fa-user" className="text-[17px]" />
              </IconTile>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-ds-ink">{event.title}</p>
                <p className="mt-0.5 truncate text-[11.5px] text-ds-muted">
                  {event.startTime} · {event.location}
                </p>
              </div>
              <PortalBadge tone="info">{event.startTime}</PortalBadge>
            </div>
          ))
        )}
      </div>

      <div className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <h3 className="mb-3 text-ds-heading text-ds-ink">Ações rápidas</h3>
        <div className={cn('grid gap-2.5', isBiometric ? 'grid-cols-3' : 'grid-cols-4')}>
          {quickActions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className="flex flex-col items-center gap-[7px] rounded-ds border border-ds-line bg-ds-surface px-1 py-3 text-[11px] font-semibold leading-tight text-ds-body transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft"
            >
              <IconTile tone={action.tone}>
                <MdIcon name={action.icon} className="text-[17px]" />
              </IconTile>
              {action.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="mb-1 flex items-start justify-between gap-2.5">
          <div>
            <h3 className="text-ds-heading text-ds-ink">Comunicados</h3>
            <p className="mt-0.5 text-ds-xs text-ds-muted">Publicados pelo RH</p>
          </div>
          <button
            type="button"
            onClick={onOpenCirculars}
            className="inline-flex items-center gap-1 rounded-ds-sm px-1.5 py-1 text-ds-sm font-semibold text-ds-brand-ink hover:bg-ds-brand-soft"
          >
            Ver todos
            <MdIcon name="fa-chevron-right" className="text-[11px]" />
          </button>
        </div>
        {circulars.length === 0 ? (
          <p className="py-2 text-ds-xs text-ds-muted">Sem comunicados de momento.</p>
        ) : (
          circulars.map((circular) => (
            <button
              key={circular.id}
              type="button"
              onClick={() => onOpenCircular(circular)}
              className="flex w-full items-center gap-3 border-b border-ds-line-soft py-3 text-left last:border-b-0"
            >
              <IconTile tone={circular.category === 'Urgente' ? 'danger' : 'brand'}>
                <MdIcon name="fa-file-lines" className="text-[17px]" />
              </IconTile>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-ds-ink">
                  {circular.title}
                </p>
                <p className="mt-0.5 text-[11.5px] text-ds-muted">
                  {circular.category}
                  {circular.publishedAt
                    ? ` · ${formatShortDate(circular.publishedAt.slice(0, 10))}`
                    : ''}
                </p>
              </div>
              <MdIcon name="fa-chevron-right" className="text-[13px] text-ds-subtle" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
