import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  CreditCard,
  ClipboardCheck,
  Paperclip,
  ShieldCheck,
  X,
} from 'lucide-react';
import { requestFocus } from '../lib/focusTarget';
import { CURRENT_PERIOD, nextPayrollStatus } from '../mockData';
import type { LeaveRequest } from '../mockData';
import { formatDateHuman, formatDateRange, formatPeriod } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useReadOnly } from '../lib/readOnly';
import { useHr } from '../store/hr';
import {
  DsButton,
  DsDialog,
  DsField,
  DsTextarea,
} from './ds';
import './approvals-redesign.css';

const QUICK_DECISION_NOTES = [
  'Período sem conflitos com a equipa.',
  'Equipa sem cobertura neste período.',
  'Documento de justificação em falta.',
  'Saldo de férias insuficiente.',
  'Pedido aprovado conforme política interna.',
];

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const LEAVE_AVATAR_TONES = ['t-indigo', 't-amber', 't-mint', 't-brand'];
const PAY_AVATAR_TONES = ['t-amber', 't-neutral', 't-indigo', 't-brand'];
const POINT_AVATAR_TONES = ['t-mint', 't-amber', 't-indigo', 't-brand'];

const DEPT_TONES: Record<string, string> = {
  Engenharia: 'd-brand',
  Vendas: 'd-amber',
  Design: 'd-indigo',
  RH: 'd-indigo',
  Marketing: 'd-mint',
  Financeiro: 'd-mint',
};

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

// Os meses em português ficam em minúsculas no texto corrido (ex.: "5 a 16 de janeiro de 2027").
const lowerMonths = (text: string) =>
  text.replace(
    /\b(Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)\b/g,
    (month) => month.toLowerCase()
  );

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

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
  const readOnly = useReadOnly();
  const [decision, setDecision] = useState<{
    request: LeaveRequest;
    status: 'Aprovada' | 'Rejeitada';
  } | null>(null);
  const [note, setNote] = useState('');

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
          (entry) => entry.period === CURRENT_PERIOD && entry.status === 'Rascunho'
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

  const now = new Date();
  const todayLabel = capitalize(
    `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`
  );

  const leadParts = [
    plural(pendingLeave.length, 'pedido de ausência', 'pedidos de ausência'),
    `${plural(pendingPayroll.length, 'lançamento', 'lançamentos')} de folha por aprovar`,
    `${plural(attendanceExceptions.length, 'ponto', 'pontos')} por justificar`,
  ];
  const lead =
    total === 0
      ? 'Nada à espera de decisão. Tudo em ordem.'
      : `Tudo o que aguarda a tua decisão: ${leadParts.slice(0, -1).join(', ')} e ${leadParts[leadParts.length - 1]}.`;

  const queueSegments = [
    { key: 'amber', className: 'qb-amber', count: pendingLeave.length },
    { key: 'violet', className: 'qb-violet', count: pendingPayroll.length },
    { key: 'sky', className: 'qb-sky', count: attendanceExceptions.length },
  ].filter((segment) => segment.count > 0);

  const pointsHint =
    attendanceExceptions.length === 0
      ? 'sem pontos em falta'
      : attendanceExceptions.every((record) => record.status === 'Atraso')
        ? 'atraso sem observações'
        : 'falta sem observações';

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openDecision = (request: LeaveRequest, status: 'Aprovada' | 'Rejeitada') => {
    setDecision({ request, status });
    setNote(request.decisionNote ?? '');
  };

  const submitDecision = () => {
    if (!decision) return;
    const result = decideLeave(decision.request.id, decision.status, note);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível decidir o pedido.');
      return;
    }

    toast(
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
    toast(
      result.ok ? `${employee} aprovado.` : result.error ?? 'Não foi possível alterar o estado.'
    );
  };

  return (
    <div className="appr-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="appr-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="appr-hero-title">Aprovações</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={() => scrollTo('ausencias')}>
                  <CalendarDays className="ic" />
                  Ver pedidos de ausência
                </button>
                <button type="button" className="btn-ghost" onClick={() => scrollTo('folha')}>
                  <CreditCard className="ic" />
                  Abrir folha do mês
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Fila de decisões">
              <div className="queue-head">
                <span className="queue-title">Fila de decisões</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{total}</b>
                <span>itens à espera de decisão</span>
              </div>
              <div className="queue-bar" aria-hidden="true">
                {queueSegments.map((segment) => (
                  <i
                    key={segment.key}
                    className={segment.className}
                    style={{ width: `${(segment.count / total) * 100}%` }}
                  />
                ))}
              </div>
              <div className="queue-foot">
                <span>
                  <i className="k-amber" />
                  Licenças {pendingLeave.length}
                </span>
                <span>
                  <i className="k-violet" />
                  Folha {pendingPayroll.length}
                </span>
                <span>
                  <i className="k-sky" />
                  Pontos {attendanceExceptions.length}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary three" aria-label="Itens pendentes">
          <div className="stat">
            <div className="stat-ico tint-amber">
              <CalendarDays className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Férias e licenças</p>
              <p className="value">{pendingLeave.length}</p>
              <p className="hint">a aguardar decisão</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-brand">
              <CreditCard className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Folha do mês</p>
              <p className="value">{pendingPayroll.length}</p>
              <p className="hint">rascunhos em {MONTHS_LONG[now.getMonth()]}</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <ClipboardCheck className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pontos por justificar</p>
              <p className="value">{attendanceExceptions.length}</p>
              <p className="hint">{pointsHint}</p>
            </div>
          </div>
        </section>

        {/* Pedidos de ausência */}
        <section
          className="card"
          id="ausencias"
          aria-labelledby="aus-title"
          style={{ animation: 'appr-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="aus-title">Pedidos de ausência</h2>
              <p className="card-sub">A decisão exige motivo e fica registada na auditoria.</p>
            </div>
            <span
              className="count-chip amber"
              aria-label={`${pendingLeave.length} pedidos pendentes`}
            >
              {pendingLeave.length}
            </span>
          </div>
          <div className="card-body">
            {pendingLeave.length === 0 ? (
              <div className="appr-empty">
                <CheckCircle2 className="ic" />
                Nenhum pedido pendente.
              </div>
            ) : (
              pendingLeave.map((request, index) => {
                const balance = leaveBalance(
                  request.employeeId,
                  Number(request.startDate.slice(0, 4))
                );
                const count = request.workingDays > 0 ? request.workingDays : request.days;
                const daysText =
                  request.type === 'Férias' || request.workingDays > 1
                    ? `${count} ${count === 1 ? 'dia útil' : 'dias úteis'}`
                    : `${count} ${count === 1 ? 'dia' : 'dias'}`;

                return (
                  <div className="appr" key={request.id}>
                    <span
                      className={`av ${LEAVE_AVATAR_TONES[index % LEAVE_AVATAR_TONES.length]}`}
                      aria-hidden="true"
                    >
                      {initials(request.employee)}
                    </span>
                    <div className="appr-info">
                      <div className="appr-top">
                        <span className="appr-name">{request.employee}</span>
                        <span className="chip brand">{request.type}</span>
                        <span
                          className={`dept ${DEPT_TONES[request.department.trim()] ?? 'd-mint'}`}
                        >
                          {request.department}
                        </span>
                      </div>
                      <p className="appr-meta">
                        {lowerMonths(formatDateRange(request.startDate, request.endDate))} ·{' '}
                        {daysText}
                        {request.type === 'Férias' ? (
                          <>
                            {' '}
                            ·{' '}
                            <span style={{ whiteSpace: 'nowrap' }}>
                              saldo {balance.available}/{balance.entitlement}
                            </span>
                          </>
                        ) : null}
                      </p>
                      <p className={`appr-reason${request.reason ? '' : ' empty'}`}>
                        <b>Motivo do colaborador</b>
                        {request.reason ? request.reason : 'Sem motivo indicado.'}
                      </p>
                      {request.attachmentName ? (
                        <p className="appr-attach">
                          <Paperclip className="ic" />
                          {request.attachmentName}
                        </p>
                      ) : null}
                    </div>
                    <div className="appr-actions">
                      <button
                        type="button"
                        className="btn-approve"
                        disabled={readOnly}
                        title={readOnly ? 'Apenas leitura: não tem permissão para aprovar.' : undefined}
                        onClick={() => openDecision(request, 'Aprovada')}
                      >
                        <Check className="ic" />
                        Aprovar
                      </button>
                      <button
                        type="button"
                        className="btn-deny"
                        disabled={readOnly}
                        title={readOnly ? 'Apenas leitura: não tem permissão para rejeitar.' : undefined}
                        onClick={() => openDecision(request, 'Rejeitada')}
                      >
                        <X className="ic" />
                        Rejeitar
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Folha + pontos */}
        <div className="row-2 start sections-rise">
          <section className="card" id="folha" aria-labelledby="folha-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="folha-title">Folha do período</h2>
                <p className="card-sub">
                  Lançamentos em rascunho de {formatPeriod(CURRENT_PERIOD)}
                </p>
              </div>
              <button type="button" className="link-btn" onClick={() => onNavigate('payroll')}>
                Abrir folha
              </button>
            </div>
            <div className="card-body">
              {pendingPayroll.length === 0 ? (
                <div className="appr-empty">
                  <CheckCircle2 className="ic" />
                  Nenhum lançamento à espera de aprovação.
                </div>
              ) : (
                pendingPayroll.map((entry, index) => {
                  const next = nextPayrollStatus(entry.status);
                  return (
                    <div className="pay" key={entry.id}>
                      <div className="pay-id">
                        <span
                          className={`av ${PAY_AVATAR_TONES[index % PAY_AVATAR_TONES.length]}`}
                          aria-hidden="true"
                        >
                          {initials(entry.employee)}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <strong>{entry.employee}</strong>
                          <span>
                            {entry.department} · {formatMoney(entry.salary)} AOA
                          </span>
                        </div>
                      </div>
                      <span className="chip amber">
                        <i className="dot" />
                        {entry.status}
                      </span>
                      {next ? (
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={readOnly}
                          onClick={() => advancePayroll(entry.id, entry.employee)}
                        >
                          <Check className="ic" />
                          Aprovar
                        </button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <div className="stack">
            <section className="card" id="pontos" aria-labelledby="pontos-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pontos-title">Pontos por justificar</h2>
                  <p className="card-sub">Atrasos e ausências sem observações</p>
                </div>
                <span
                  className="count-chip info"
                  aria-label={`${attendanceExceptions.length} pontos por justificar`}
                >
                  {attendanceExceptions.length}
                </span>
              </div>
              <div className="card-body">
                {attendanceExceptions.length === 0 ? (
                  <div className="appr-empty">
                    <CheckCircle2 className="ic" />
                    Todos os pontos estão justificados.
                  </div>
                ) : (
                  attendanceExceptions.map((record, index) => (
                    <div className="point" key={record.id}>
                      <span
                        className={`av ${POINT_AVATAR_TONES[index % POINT_AVATAR_TONES.length]}`}
                        aria-hidden="true"
                      >
                        {initials(record.employee)}
                      </span>
                      <div className="point-info">
                        <div className="appr-top">
                          <span className="appr-name">{record.employee}</span>
                          <span className="chip amber">
                            <i className="dot" />
                            {record.status}
                          </span>
                        </div>
                        <p className="appr-meta">
                          {lowerMonths(formatDateHuman(record.date))} · {record.department}
                          {record.entry ? ` · entrada ${record.entry}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn-outline"
                        onClick={() => {
                          requestFocus('attendance', record.id);
                          onNavigate('attendance');
                        }}
                      >
                        Corrigir
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Decisão com registo</strong>
                <p>
                  Ao aprovar ou rejeitar, o motivo fica guardado na auditoria do pedido e o
                  colaborador é notificado.
                </p>
                <div className="note-chips">
                  {QUICK_DECISION_NOTES.slice(0, 4).map((item) => (
                    <span className="note-chip" key={item}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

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
              <span className="mt-2 block rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2 text-ds-sm text-ds-body">
                <span className="block text-ds-xs font-bold text-ds-muted">Motivo do colaborador</span>
                {decision.request.reason ? decision.request.reason : 'Sem motivo indicado.'}
                {decision.request.attachmentName && (
                  <span className="mt-1 flex items-center gap-1 text-ds-xs text-ds-subtle">
                    <Paperclip className="h-3 w-3" />
                    {decision.request.attachmentName}
                  </span>
                )}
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
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_DECISION_NOTES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setNote(item)}
                className="rounded-full border border-ds-line bg-ds-surface px-2.5 py-1 text-ds-xs font-medium text-ds-muted transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft hover:text-ds-brand-ink"
              >
                {item}
              </button>
            ))}
          </div>
        </DsField>
      </DsDialog>
    </div>
  );
}
