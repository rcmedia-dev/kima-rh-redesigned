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
} from './portalUi';
import { periodLabel } from './portalUtils';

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
        <PageHead eyebrow="Folha de pagamento" title="Recibos" />
        <p className="rounded-ds-lg border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
          Ainda não existem recibos disponíveis.
        </p>
      </div>
    );
  }

  const net = payrollNet(current);

  return (
    <div>
      <PageHead eyebrow="Folha de pagamento" title="Recibos" />

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div>
            <span className="text-ds-micro uppercase text-ds-subtle">
              Mais recente · {periodLabel(current.period)}
            </span>
            <strong className="mt-1 block text-[28px] font-bold leading-none tracking-[-0.01em] tabular-nums text-ds-ink">
              {formatMoney(net)}{' '}
              <small className="text-[15px] font-medium tracking-normal text-ds-muted">AOA</small>
            </strong>
            <p className="mt-1 text-[11.5px] text-ds-muted">valor líquido recebido</p>
          </div>
          <PayrollStatusBadge status={current.status} />
        </div>

        <PayslipBreakdown entry={current} />

        <div className="mt-4 flex gap-2">
          <PortalButton
            variant="secondary"
            className="flex-1"
            onClick={() => onDownload(current.period)}
          >
            <MdIcon name="fa-download" className="text-[16px]" />
            Descarregar
          </PortalButton>
          <PortalButton
            variant="primary"
            className="flex-[1.4]"
            onClick={() => onOpenPayslip(current.period)}
          >
            Ver detalhe
          </PortalButton>
        </div>
      </div>

      {history.length > 0 && (
        <div className="mt-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
          <h3 className="mb-1 text-ds-heading text-ds-ink">Histórico</h3>
          {history.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onOpenPayslip(entry.period)}
              className="flex w-full items-center gap-3 border-b border-ds-line-soft py-3 text-left last:border-b-0"
            >
              <IconTile tone="success">
                <MdIcon name="fa-wallet" className="text-[17px]" />
              </IconTile>
              <div className="min-w-0 flex-1">
                <p className="text-ds-body font-semibold text-ds-ink">
                  {periodLabel(entry.period)}
                </p>
                <p className="mt-0.5 text-ds-xs text-ds-muted">Recibo de vencimento</p>
              </div>
              <span className="text-ds-label font-bold tabular-nums text-ds-ink">
                {formatMoney(payrollNet(entry))} AOA
              </span>
              <MdIcon name="fa-chevron-right" className="text-[13px] text-ds-subtle" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
