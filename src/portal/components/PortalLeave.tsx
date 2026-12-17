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
      <PageHead
        title="Férias e licenças"
        description="Consulte o seu saldo e faça os pedidos de ausência."
      />

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div>
            <span className="text-[10.5px] font-bold uppercase tracking-[0.03em] text-ds-muted">
              Saldo de férias
            </span>
            <strong className="mt-1 block text-[27px] font-semibold leading-none tracking-[-0.02em] text-ds-ink">
              {available}{' '}
              <small className="text-[12px] font-medium tracking-normal text-ds-muted">
                de {entitlement} dias
              </small>
            </strong>
          </div>
          <PortalBadge tone="brand">{new Date().getFullYear()}</PortalBadge>
        </div>

        <div className="mt-[15px] h-2 overflow-hidden rounded-full bg-ds-line-soft">
          <span
            className="block h-full rounded-full bg-ds-brand-gradient"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-ds-muted">
          <span>{used} dias usados</span>
          <span>{available} disponíveis</span>
        </div>
      </div>

      <div className="mb-3 mt-4 flex gap-0.5 rounded-ds-sm border border-ds-line-strong bg-ds-surface-muted p-[3px]">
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
        <p className="rounded-ds-lg border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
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
                  <IconTile tone={meta.tone}>
                    <MdIcon name={meta.icon} className="text-[18px]" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <strong className="block text-[13px] font-semibold text-ds-ink">
                      {request.type}
                    </strong>
                    <small className="mt-0.5 block text-[11px] text-ds-muted">
                      {formatDateRange(request.startDate, request.endDate)}
                    </small>
                  </div>
                  <PortalBadge tone={STATUS_TONES[request.status]} dot>
                    {request.status}
                  </PortalBadge>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-dashed border-ds-line pt-2.5 text-[11px] text-ds-muted">
                  <span>
                    {request.days} {request.days === 1 ? 'dia' : 'dias'}
                  </span>
                  {request.reason && (
                    <>
                      <span className="text-ds-line-strong">·</span>
                      <span>{request.reason}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PortalButton
        variant="primary"
        size="lg"
        block
        className="mt-4"
        onClick={onNewRequest}
      >
        <MdIcon name="fa-plus" className="text-[16px]" />
        Novo pedido
      </PortalButton>
    </div>
  );
}
