import { formatMoney } from '../lib/money';
import { payrollNet } from '../lib/types';
import type { PortalData } from './portalTypes';
import {
  IconTile,
  MdIcon,
  PageHead,
  PayrollStatusBadge,
  PayslipBreakdown,
  PortalButton,
  SectionHead,
} from './portalUi';
import { formatShortDate, periodLabel } from './portalUtils';

interface PortalPayslipsProps {
  data: PortalData;
  onOpenPayslip: (period: string) => void;
  onDownload: (period: string) => void;
}

export function PortalPayslips({ data, onOpenPayslip, onDownload }: PortalPayslipsProps) {
  const sorted = [...data.payroll].sort((a, b) => b.period.localeCompare(a.period));
  const current = sorted[0];
  const history = sorted.slice(1);

  if (!current) {
    return (
      <div>
        <PageHead
          title="Recibos"
          description="Consulte e descarregue os seus vencimentos."
        />
        <p className="rounded-[20px] border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
          Ainda não existem recibos disponíveis.
        </p>
      </div>
    );
  }

  const net = payrollNet(current);

  return (
    <div>
      <PageHead
        title="Recibos"
        description="Consulte e descarregue os seus vencimentos."
      />

      <div className="rounded-[20px] border border-ds-line bg-ds-surface p-[18px]">
        <div className="flex items-center justify-between gap-2.5">
          <h3 className="text-[14px] font-semibold text-ds-ink">{periodLabel(current.period)}</h3>
          <PayrollStatusBadge status={current.status} />
        </div>

        <div className="mt-4">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.03em] text-ds-muted">
            Valor líquido
          </span>
          <strong className="mt-1 block text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ds-ink">
            {formatMoney(net)}{' '}
            <small className="text-[12px] font-medium tracking-normal text-ds-muted">AOA</small>
          </strong>
        </div>

        <PayslipBreakdown entry={current} />

        <div className="mt-4 flex gap-2">
          <PortalButton
            variant="secondary"
            className="flex-1"
            onClick={() => onOpenPayslip(current.period)}
          >
            <MdIcon name="fa-eye" className="text-[16px]" />
            Ver detalhe
          </PortalButton>
          <PortalButton
            variant="primary"
            className="flex-1"
            onClick={() => onDownload(current.period)}
          >
            <MdIcon name="fa-download" className="text-[16px]" />
            Descarregar
          </PortalButton>
        </div>
      </div>

      {history.length > 0 && (
        <>
          <SectionHead title="Histórico" hint={current.period.slice(0, 4)} />
          <div className="rounded-[20px] border border-ds-line bg-ds-surface px-4 py-2">
            {history.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onOpenPayslip(entry.period)}
                className="flex w-full items-center gap-3 border-b border-ds-line-soft py-3.5 text-left last:border-b-0"
              >
                <IconTile tone="brand">
                  <MdIcon name="fa-wallet" className="text-[18px]" />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <strong className="block text-[12.5px] font-semibold text-ds-ink">
                    {periodLabel(entry.period)}
                  </strong>
                  <small className="mt-0.5 block text-[11px] text-ds-muted">
                    {entry.paidAt
                      ? `Pago em ${formatShortDate(entry.paidAt.slice(0, 10))}`
                      : entry.status}
                  </small>
                </div>
                <div className="flex flex-col items-end gap-[3px]">
                  <strong className="text-[12.5px] tabular-nums text-ds-ink">
                    {formatMoney(payrollNet(entry))} AOA
                  </strong>
                  <PayrollStatusBadge status={entry.status} />
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
