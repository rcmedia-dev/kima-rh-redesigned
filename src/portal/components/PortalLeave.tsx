import { useState } from 'react';
import { formatDateRange } from '../lib/dates';
import { cn } from '../lib/utils';
import type { LeaveRequest } from '../lib/types';
import type { PortalData } from './portalTypes';
import type { IconTone, PortalBadgeTone } from './portalUi';
import { IconTile, MdIcon, PageHead, PortalBadge, PortalButton } from './portalUi';

type LeaveFilter = 'all' | 'Pendente' | 'Aprovada';

const LEAVE_META: Record<LeaveRequest['type'], { icon: string; tone: IconTone }> = {
  Férias: { icon: 'fa-calendar-days', tone: 'brand' },
  Médica: { icon: 'fa-heart-pulse', tone: 'danger' },
  Maternidade: { icon: 'fa-heart-pulse', tone: 'danger' },
  Pessoal: { icon: 'fa-user', tone: 'info' },
  'Sem vencimento': { icon: 'fa-user', tone: 'info' },
};

const STATUS_TONES: Record<LeaveRequest['status'], PortalBadgeTone> = {
  Pendente: 'warning',
  Aprovada: 'success',
  Rejeitada: 'danger',
};

const STATUS_TILES: Record<LeaveRequest['status'], IconTone> = {
  Pendente: 'warning',
  Aprovada: 'success',
  Rejeitada: 'danger',
};

const FILTERS: { value: LeaveFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'Pendente', label: 'Pendentes' },
  { value: 'Aprovada', label: 'Aprovados' },
];

interface PortalLeaveProps {
  data: PortalData;
  onNewRequest: () => void;
}

export function PortalLeave({ data, onNewRequest }: PortalLeaveProps) {
  const [filter, setFilter] = useState<LeaveFilter>('all');

  const { entitlement, approved, pending, available } = data.balance;
  const used = approved + pending;
  const progress = entitlement > 0 ? Math.min(100, Math.round((used / entitlement) * 100)) : 0;

  const requests = [...data.leaveRequests].sort((a, b) =>
    b.startDate.localeCompare(a.startDate)
  );
  const visible =
    filter === 'all' ? requests : requests.filter((request) => request.status === filter);

  return (
    <div>
      <PageHead eyebrow="Ausências" title="Férias e licenças" />

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div>
            <span className="text-ds-micro uppercase text-ds-subtle">
              Saldo de férias {new Date().getFullYear()}
            </span>
            <p className="mt-1">
              <span className="text-[28px] font-bold leading-none tabular-nums text-ds-ink">
                {available}
              </span>{' '}
              <span className="text-ds-label text-ds-muted">dias disponíveis</span>
            </p>
          </div>
          <IconTile tone="brand">
            <MdIcon name="fa-sun" className="text-[16px]" />
          </IconTile>
        </div>

        <div className="mb-2 mt-3 h-2 overflow-hidden rounded-full bg-ds-line-soft">
          <span
            className="block h-full rounded-full bg-ds-brand-gradient"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-[11.5px] text-ds-muted">
          {used} de {entitlement} dias já gozados este ano
        </p>

        <PortalButton variant="primary" size="lg" block className="mt-3" onClick={onNewRequest}>
          <MdIcon name="fa-calendar-days" className="text-[16px]" />
          Novo pedido
        </PortalButton>
      </div>

      <div className="mb-3.5 mt-3.5 flex gap-0.5 rounded-ds-sm border border-ds-line-strong bg-ds-surface-muted p-[3px]">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={cn(
              'h-[32px] flex-1 rounded-[7px] border border-transparent text-ds-sm font-semibold text-ds-muted transition-colors',
              filter === item.value && 'border-ds-brand-tint bg-ds-surface text-ds-brand-ink'
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-ds-lg border border-ds-line bg-ds-surface p-4 text-ds-xs text-ds-muted">
          Sem pedidos neste filtro.
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visible.map((request) => {
            const meta = LEAVE_META[request.type];
            return (
              <div
                key={request.id}
                className="rounded-ds-lg border border-ds-line bg-ds-surface p-4"
              >
                <div className="flex items-start gap-3">
                  <IconTile tone={STATUS_TILES[request.status]}>
                    <MdIcon name={meta.icon} className="text-[17px]" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ds-ink">{request.type}</p>
                    <p className="mt-0.5 text-ds-xs text-ds-muted">
                      {formatDateRange(request.startDate, request.endDate)} ·{' '}
                      {request.workingDays || request.days} dias úteis
                    </p>
                    {request.reason && (
                      <p className="mt-1 text-[12.5px] text-ds-muted">“{request.reason}”</p>
                    )}
                  </div>
                  <PortalBadge tone={STATUS_TONES[request.status]} dot>
                    {request.status}
                  </PortalBadge>
                </div>
                {request.decisionNote && (
                  <p
                    className={cn(
                      'mt-2.5 rounded-ds-sm px-3 py-2 text-[12px] leading-snug',
                      request.status === 'Rejeitada'
                        ? 'bg-ds-danger-soft text-ds-danger-ink'
                        : 'bg-ds-success-soft text-ds-success-ink'
                    )}
                  >
                    <strong className="font-semibold">
                      {request.status === 'Rejeitada' ? 'Motivo da rejeição: ' : 'Nota do RH: '}
                    </strong>
                    {request.decisionNote}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
