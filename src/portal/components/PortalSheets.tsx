import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { LEAVE_TYPES, payrollNet } from '../lib/types';
import type { CalendarEvent, Circular, PayrollEntry } from '../lib/types';
import { cn } from '../lib/utils';
import type { ActionResultLike, LeaveInput } from './portalTypes';
import { CircularCard } from './PortalCirculars';
import {
  EventRow,
  MdIcon,
  PayrollStatusBadge,
  PayslipBreakdown,
  PortalButton,
  PortalSheet,
} from './portalUi';
import { periodLabel } from './portalUtils';

const FIELD_INPUT =
  'h-12 w-full rounded-ds border border-ds-line-strong bg-ds-surface px-3 text-[14px] text-ds-ink transition-colors focus:border-ds-brand focus:outline-none focus-visible:ring-[3px] focus-visible:ring-ds-ring';

interface LeaveSheetProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: LeaveInput) => ActionResultLike | Promise<ActionResultLike>;
}

export function LeaveSheet({ open, onClose, onSubmit }: LeaveSheetProps) {
  const [type, setType] = useState<LeaveInput['type']>('Férias');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType('Férias');
    setStartDate('');
    setEndDate('');
    setReason('');
    setError(null);
  }, [open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!startDate || !endDate) {
      setError('Selecione as datas de início e fim.');
      return;
    }
    if (endDate < startDate) {
      setError('A data de fim deve ser posterior à de início.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await onSubmit({ type, startDate, endDate, reason: reason.trim() });
      if (!result.ok) {
        setError(result.error ?? 'Não foi possível enviar o pedido.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalSheet open={open} onClose={onClose} labelledBy="leaveSheetTitle">
      <h2 id="leaveSheetTitle" className="text-[20px] font-semibold text-ds-ink">
        Novo pedido
      </h2>
      <p className="mb-4 mt-1 text-[12px] text-ds-muted">
        Indique o tipo de ausência e o período pretendido.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="mb-[13px] flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-ds-body">Tipo de ausência</label>
          <div className="flex flex-wrap gap-1.5">
            {LEAVE_TYPES.map((option) => (
              <label key={option} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="leaveType"
                  value={option}
                  checked={type === option}
                  onChange={() => setType(option)}
                  className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <span className="inline-flex h-9 items-center justify-center rounded-full border border-ds-line-strong bg-ds-surface px-3.5 text-[12px] font-semibold text-ds-muted transition-colors peer-checked:border-ds-brand peer-checked:bg-ds-brand-soft peer-checked:text-ds-brand-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ds-brand">
                  {option}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="mb-[13px] flex flex-col gap-1.5">
            <label htmlFor="leaveStart" className="text-[12px] font-semibold text-ds-body">
              Data de início
            </label>
            <input
              id="leaveStart"
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className={FIELD_INPUT}
            />
          </div>
          <div className="mb-[13px] flex flex-col gap-1.5">
            <label htmlFor="leaveEnd" className="text-[12px] font-semibold text-ds-body">
              Data de fim
            </label>
            <input
              id="leaveEnd"
              type="date"
              required
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className={FIELD_INPUT}
            />
          </div>
        </div>

        <div className="mb-[13px] flex flex-col gap-1.5">
          <label htmlFor="leaveReason" className="text-[12px] font-semibold text-ds-body">
            Motivo <span className="font-medium text-ds-subtle">(opcional)</span>
          </label>
          <textarea
            id="leaveReason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Descreva brevemente o motivo do pedido..."
            className={cn(FIELD_INPUT, 'h-auto min-h-[82px] resize-y py-2.5 leading-normal')}
          />
        </div>

        {error && (
          <p className="mb-3 rounded-ds-sm bg-ds-danger-soft px-3 py-2 text-[11.5px] font-medium text-ds-danger-ink">
            {error}
          </p>
        )}

        <p className="mb-3.5 mt-1 flex items-start gap-[7px] text-[11px] leading-snug text-ds-muted">
          <MdIcon name="fa-circle-info" className="mt-px text-[14px]" />
          O pedido será enviado para aprovação do responsável de RH.
        </p>

        <div className="mt-2 flex gap-2">
          <PortalButton variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </PortalButton>
          <PortalButton type="submit" variant="primary" className="flex-1" disabled={busy}>
            {busy ? 'A enviar…' : 'Enviar pedido'}
          </PortalButton>
        </div>
      </form>
    </PortalSheet>
  );
}

interface PayslipSheetProps {
  open: boolean;
  onClose: () => void;
  entry?: PayrollEntry;
  onDownload: (period: string) => void;
}

export function PayslipSheet({ open, onClose, entry, onDownload }: PayslipSheetProps) {
  if (!entry) return null;

  const net = payrollNet(entry);

  return (
    <PortalSheet open={open} onClose={onClose} labelledBy="payslipSheetTitle">
      <div className="flex items-center justify-between gap-2.5">
        <h2 id="payslipSheetTitle" className="text-[20px] font-semibold text-ds-ink">
          {periodLabel(entry.period)}
        </h2>
        <PayrollStatusBadge status={entry.status} />
      </div>
      <p className="mb-4 mt-1 text-[12px] text-ds-muted">
        Detalhe do processamento salarial.
      </p>

      <div>
        <span className="text-[10.5px] font-bold uppercase tracking-[0.03em] text-ds-muted">
          Valor líquido
        </span>
        <strong className="mt-1 block text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ds-ink">
          {formatMoney(net)}{' '}
          <small className="text-[12px] font-medium tracking-normal text-ds-muted">AOA</small>
        </strong>
      </div>

      <PayslipBreakdown entry={entry} />

      <div className="mt-4 flex gap-2">
        <PortalButton variant="secondary" className="flex-1" onClick={onClose}>
          Fechar
        </PortalButton>
        <PortalButton
          variant="primary"
          className="flex-1"
          onClick={() => onDownload(entry.period)}
        >
          <MdIcon name="fa-download" className="text-[16px]" />
          Descarregar
        </PortalButton>
      </div>
    </PortalSheet>
  );
}

type AgendaTab = 'agenda' | 'circulars';

interface AgendaSheetProps {
  open: boolean;
  onClose: () => void;
  events: CalendarEvent[];
  circulars: Circular[];
  initialTab?: AgendaTab;
  onOpenCircular: (circular: Circular) => void;
}

export function AgendaSheet({
  open,
  onClose,
  events,
  circulars,
  initialTab = 'agenda',
  onOpenCircular,
}: AgendaSheetProps) {
  const [tab, setTab] = useState<AgendaTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const sorted = [...events].sort((a, b) =>
    `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
  );

  return (
    <PortalSheet open={open} onClose={onClose} labelledBy="agendaSheetTitle">
      <h2 id="agendaSheetTitle" className="text-[20px] font-semibold text-ds-ink">
        Agenda
      </h2>
      <p className="mb-3 mt-1 text-[12px] text-ds-muted">
        Compromissos e comunicados da equipa.
      </p>

      <div className="mb-4 inline-flex gap-0.5 rounded-ds-sm border border-ds-line-strong bg-ds-surface-muted p-[3px]">
        {([
          { id: 'agenda', label: 'Eventos' },
          { id: 'circulars', label: 'Comunicados' },
        ] as { id: AgendaTab; label: string }[]).map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setTab(option.id)}
            className={cn(
              'h-[30px] rounded-[7px] border border-transparent px-4 text-ds-sm font-semibold transition-colors',
              tab === option.id
                ? 'border-ds-brand-tint bg-ds-surface text-ds-brand-ink'
                : 'text-ds-muted'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {tab === 'agenda' ? (
          sorted.length === 0 ? (
            <p className="rounded-ds-lg border border-ds-line bg-ds-surface-muted p-4 text-[11.5px] text-ds-muted">
              Sem compromissos agendados.
            </p>
          ) : (
            sorted.map((event) => <EventRow key={event.id} event={event} showDate />)
          )
        ) : circulars.length === 0 ? (
          <p className="rounded-ds-lg border border-ds-line bg-ds-surface-muted p-4 text-[11.5px] text-ds-muted">
            Sem comunicados de momento.
          </p>
        ) : (
          circulars.map((circular) => (
            <CircularCard key={circular.id} circular={circular} onOpen={onOpenCircular} />
          ))
        )}
      </div>

      <div className="mt-4">
        <PortalButton variant="secondary" block onClick={onClose}>
          Fechar
        </PortalButton>
      </div>
    </PortalSheet>
  );
}
