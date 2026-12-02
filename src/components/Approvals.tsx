import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  X,
} from 'lucide-react';
import { CURRENT_PERIOD, nextPayrollStatus } from '../mockData';
import type { LeaveRequest } from '../mockData';
import { formatDateRange, formatPeriod } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useHr } from '../store/hr';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsDialog,
  DsField,
  DsPageHeader,
  DsStatCard,
  DsTextarea,
} from './ds';

interface ApprovalsProps {
  onNavigate: (tab: string) => void;
}

export default function Approvals({ onNavigate }: ApprovalsProps) {
  const {
    leaveRequests,
    payroll,
    attendance,
    decideLeave,
    setPayrollStatus,
    leaveBalance,
  } = useHr();
  const [decision, setDecision] = useState<{
    request: LeaveRequest;
    status: 'Aprovada' | 'Rejeitada';
  } | null>(null);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const pendingLeave = useMemo(
    () =>
      leaveRequests
        .filter((request) => request.status === 'Pendente')
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [leaveRequests]
  );

  const pendingPayroll = useMemo(
    () =>
      payroll
        .filter(
          (entry) =>
            entry.period === CURRENT_PERIOD &&
            (entry.status === 'Rascunho' || entry.status === 'Em revisão')
        )
        .sort((a, b) => a.employee.localeCompare(b.employee)),
    [payroll]
  );

  const attendanceExceptions = useMemo(
    () =>
      attendance
        .filter(
          (record) =>
            (record.status === 'Atraso' || record.status === 'Ausente') && !record.notes.trim()
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6),
    [attendance]
  );

  const total = pendingLeave.length + pendingPayroll.length + attendanceExceptions.length;

  const openDecision = (request: LeaveRequest, status: 'Aprovada' | 'Rejeitada') => {
    setDecision({ request, status });
    setNote(request.decisionNote ?? '');
  };

  const submitDecision = () => {
    if (!decision) return;
    const result = decideLeave(decision.request.id, decision.status, note);

    if (!result.ok) {
      setToast(result.error ?? 'Não foi possível decidir o pedido.');
      return;
    }

    setToast(
      decision.status === 'Aprovada'
        ? `Pedido de ${decision.request.employee} aprovado.`
        : `Pedido de ${decision.request.employee} rejeitado.`
    );
    setDecision(null);
    setNote('');
  };

  const advancePayroll = (id: string, employee: string) => {
    const entry = payroll.find((item) => item.id === id);
    if (!entry) return;
    const next = nextPayrollStatus(entry.status);
    if (!next) return;

    const result = setPayrollStatus(id, next);
    setToast(
      result.ok
        ? `${employee}: ${entry.status} → ${next}.`
        : result.error ?? 'Não foi possível alterar o estado.'
    );
  };

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Aprovações"
        description="Tudo o que aguarda decisão de RH: pedidos de ausência, folha por aprovar e pontos por justificar."
        actions={
          <DsBadge tone={total > 0 ? 'warning' : 'success'} dot>
            {total} {total === 1 ? 'item pendente' : 'itens pendentes'}
          </DsBadge>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <DsStatCard label="Férias e licenças" value={String(pendingLeave.length)} icon={CalendarDays} tone="warning" hint="a aguardar decisão" />
        <DsStatCard label="Folha do mês" value={String(pendingPayroll.length)} icon={Banknote} tone="brand" hint={formatPeriod(CURRENT_PERIOD)} />
        <DsStatCard label="Pontos por justificar" value={String(attendanceExceptions.length)} icon={ClipboardCheck} tone="info" hint="atrasos/ausências sem nota" />
      </div>

      <DsCard>
        <div className="flex items-center justify-between gap-3 border-b border-ds-line-soft px-5 py-3.5">
          <div>
            <h2 className="text-ds-label font-bold text-ds-ink">Pedidos de ausência</h2>
            <p className="text-ds-xs text-ds-muted">A decisão exige motivo e fica registada.</p>
          </div>
          <DsBadge tone={pendingLeave.length > 0 ? 'warning' : 'success'}>
            {pendingLeave.length}
          </DsBadge>
        </div>

        {pendingLeave.length === 0 ? (
          <div className="flex items-center gap-2 px-5 py-8 text-ds-sm text-ds-muted">
            <CheckCircle2 className="h-4 w-4 text-ds-success-ink" />
            Nenhum pedido pendente.
          </div>
        ) : (
          <ul className="divide-y divide-ds-line-soft">
            {pendingLeave.map((request) => {
              const balance = leaveBalance(
                request.employeeId,
                Number(request.startDate.slice(0, 4))
              );

              return (
                <li key={request.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <DsAvatar name={request.employee} size="md" />
                  <div className="min-w-[220px] flex-1">
                    <p className="text-ds-label font-semibold text-ds-ink">
                      {request.employee} · {request.type}
                    </p>
                    <p className="text-ds-xs text-ds-muted">
                      {formatDateRange(request.startDate, request.endDate)} · {request.workingDays}{' '}
                      dia(s) úteis
                      {request.type === 'Férias'
                        ? ` · saldo ${balance.available}/${balance.entitlement}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <DsButton variant="secondary" size="sm" onClick={() => openDecision(request, 'Rejeitada')}>
                      <X className="h-3.5 w-3.5" />
                      Rejeitar
                    </DsButton>
                    <DsButton variant="primary" size="sm" onClick={() => openDecision(request, 'Aprovada')}>
                      <Check className="h-3.5 w-3.5" />
                      Aprovar
                    </DsButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DsCard>

      <DsCard>
        <div className="flex items-center justify-between gap-3 border-b border-ds-line-soft px-5 py-3.5">
          <div>
            <h2 className="text-ds-label font-bold text-ds-ink">Folha do período</h2>
            <p className="text-ds-xs text-ds-muted">Rascunhos e lançamentos em revisão de {formatPeriod(CURRENT_PERIOD)}.</p>
          </div>
          <DsButton variant="ghost" size="sm" onClick={() => onNavigate('payroll')}>
            Abrir folha
            <ChevronRight className="h-3.5 w-3.5" />
          </DsButton>
        </div>

        {pendingPayroll.length === 0 ? (
          <div className="flex items-center gap-2 px-5 py-8 text-ds-sm text-ds-muted">
            <CheckCircle2 className="h-4 w-4 text-ds-success-ink" />
            Nenhum lançamento à espera de aprovação.
          </div>
        ) : (
          <ul className="divide-y divide-ds-line-soft">
            {pendingPayroll.map((entry) => {
              const next = nextPayrollStatus(entry.status);
              return (
                <li key={entry.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <DsAvatar name={entry.employee} size="md" />
                  <div className="min-w-[220px] flex-1">
                    <p className="text-ds-label font-semibold text-ds-ink">{entry.employee}</p>
                    <p className="text-ds-xs text-ds-muted">
                      {entry.department} · {formatMoney(entry.salary)} AOA
                    </p>
                  </div>
                  <DsBadge tone={entry.status === 'Rascunho' ? 'warning' : 'info'} dot>
                    {entry.status}
                  </DsBadge>
                  {next && (
                    <DsButton variant="secondary" size="sm" onClick={() => advancePayroll(entry.id, entry.employee)}>
                      <Check className="h-3.5 w-3.5" />
                      {next}
                    </DsButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DsCard>

      <DsCard>
        <div className="flex items-center justify-between gap-3 border-b border-ds-line-soft px-5 py-3.5">
          <div>
            <h2 className="text-ds-label font-bold text-ds-ink">Pontos por justificar</h2>
            <p className="text-ds-xs text-ds-muted">Atrasos e ausências sem observações.</p>
          </div>
          <DsButton variant="ghost" size="sm" onClick={() => onNavigate('attendance')}>
            Abrir frequência
            <ChevronRight className="h-3.5 w-3.5" />
          </DsButton>
        </div>

        {attendanceExceptions.length === 0 ? (
          <div className="flex items-center gap-2 px-5 py-8 text-ds-sm text-ds-muted">
            <CheckCircle2 className="h-4 w-4 text-ds-success-ink" />
            Todos os pontos estão justificados.
          </div>
        ) : (
          <ul className="divide-y divide-ds-line-soft">
            {attendanceExceptions.map((record) => (
              <li key={record.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <DsAvatar name={record.employee} size="md" />
                <div className="min-w-[220px] flex-1">
                  <p className="text-ds-label font-semibold text-ds-ink">{record.employee}</p>
                  <p className="text-ds-xs text-ds-muted">
                    {record.date} · {record.department} · {record.status}
                  </p>
                </div>
                <DsBadge tone={record.status === 'Atraso' ? 'warning' : 'danger'} dot>
                  <Clock className="h-3 w-3" />
                  {record.status}
                </DsBadge>
                <DsButton variant="secondary" size="sm" onClick={() => onNavigate('attendance')}>
                  Corrigir
                </DsButton>
              </li>
            ))}
          </ul>
        )}
      </DsCard>

      <DsDialog
        open={decision !== null}
        title={decision?.status === 'Aprovada' ? 'Aprovar pedido' : 'Rejeitar pedido'}
        onClose={() => setDecision(null)}
        description={
          decision ? (
            <>
              <strong className="text-ds-ink">{decision.request.employee}</strong> ·{' '}
              {decision.request.type} ·{' '}
              {formatDateRange(decision.request.startDate, decision.request.endDate)}
              <span className="mt-1 block text-ds-xs">
                Estado atual: {decision.request.status}
              </span>
            </>
          ) : null
        }
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setDecision(null)}>
              Cancelar
            </DsButton>
            <DsButton
              variant={decision?.status === 'Aprovada' ? 'primary' : 'danger'}
              size="md"
              onClick={submitDecision}
              disabled={!note.trim()}
            >
              {decision?.status === 'Aprovada' ? 'Aprovar' : 'Rejeitar'}
            </DsButton>
          </>
        }
      >
        <DsField
          label="Motivo da decisão"
          htmlFor="approval-note"
          required
          hint="Obrigatório. Fica registado na auditoria do pedido."
        >
          <DsTextarea
            id="approval-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            placeholder="Ex.: período aprovado sem conflitos com a equipa."
          />
        </DsField>
      </DsDialog>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[80] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#0f172a] px-4 py-2.5 text-ds-sm font-medium text-white"
        >
          <Check className="h-3.5 w-3.5 text-emerald-300" />
          {toast}
        </div>
      )}
    </div>
  );
}
