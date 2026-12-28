import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Pencil,
  Receipt,
  RotateCcw,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { formatDateShort, formatPeriod } from '../lib/dates';
import { mediaSrc } from '../lib/media';
import {
  buildPayrollEntryDetail,
  formatExactMoney,
  type DeductionTone,
} from '../lib/payroll/entryDetail';
import {
  canReopenPayroll,
  isPayrollEditable,
  nextPayrollStatus,
  type Employee,
  type PayrollEntry,
  type PayrollStatus,
} from '../mockData';
import { useHr } from '../store/hr';
import './employees-redesign.css';
import './payroll-redesign.css';

const STATUS_PILL: Record<PayrollStatus, string> = {
  Pago: 'ok',
  Aprovado: 'brand',
  Rascunho: 'warn',
};

const STATUS_ACTION_LABEL: Record<PayrollStatus, string> = {
  Rascunho: 'Aprovar',
  Aprovado: 'Marcar como pago',
  Pago: 'Pago',
};

const CATEGORY_LABEL: Record<string, string> = {
  social: 'Segurança social',
  fiscal: 'Imposto',
  attendance: 'Frequência',
  other: 'Ajuste',
  grouped: 'Valor global',
};

const DOT_COLOR: Record<DeductionTone, string> = {
  brand: '#7c3aed',
  info: '#3b82f6',
  warning: '#f59e0b',
  danger: '#f43f5e',
  neutral: '#94a3b8',
};

const initials = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

const formatPct = (value: number) => {
  if (value <= 0) return '0%';
  if (value < 0.1) return '< 0,1%';
  return `${value.toFixed(1).replace('.', ',')}%`;
};

const formatIsoDateTime = (iso?: string) => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

interface PayrollDetailProps {
  entry: PayrollEntry;
  employee: Employee | null;
  onBack: () => void;
  onAdvance: () => void;
  onReopen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function PayrollDetail({
  entry,
  employee,
  onBack,
  onAdvance,
  onReopen,
  onEdit,
  onDelete,
}: PayrollDetailProps) {
  const { attendance, shifts, shiftAssignments, payrollRules } = useHr();

  const detail = buildPayrollEntryDetail({
    entry,
    employee,
    attendance,
    shifts,
    shiftAssignments,
    payrollRules,
  });

  const editable = isPayrollEditable(entry.status);
  const next = nextPayrollStatus(entry.status);
  const activeDeductions = detail.deductions.filter((item) => item.amount > 0);
  const showAttendanceSection =
    detail.attendanceEvents.length > 0 ||
    entry.absenceDeductions > 0 ||
    (detail.calculation?.lateDeductions ?? 0) > 0;

  const approvedDate = formatIsoDateTime(entry.approvedAt);
  const paidDate = formatIsoDateTime(entry.paidAt);
  const reopenable = canReopenPayroll(entry.status);
  const photo = mediaSrc(employee?.photoUrl);

  return (
    <div className="emp-page payroll-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="payroll-detail-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="hero-crumbs">
                <Banknote className="ic" aria-hidden="true" />
                <span>Folha de Pagamento</span>
                <span aria-hidden="true">/</span>
                <span>{formatPeriod(entry.period)}</span>
                <span aria-hidden="true">/</span>
                <span>Detalhe de descontos</span>
              </p>

              <div className="hero-id">
                {photo ? (
                  <img className="av av-xl av-img" src={photo} alt="" />
                ) : (
                  <span className="av av-xl" aria-hidden="true">
                    {initials(entry.employee)}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="hero-title-row">
                    <h1 id="payroll-detail-title">{entry.employee}</h1>
                    <span className={`pill ${STATUS_PILL[entry.status]}`}>
                      <i />
                      {entry.status}
                    </span>
                  </div>
                  <p className="hero-sub">
                    {entry.role}
                    {entry.department ? ` · ${entry.department}` : ''}
                  </p>
                  <p className="hero-meta">
                    Período: {formatPeriod(entry.period)}
                    {employee?.employeeNumber ? ` · ${employee.employeeNumber}` : ''}
                    {employee?.nif ? ` · NIF ${employee.nif}` : ''}
                  </p>
                </div>
              </div>

              <div className="hero-actions">
                {next && (
                  <button type="button" className="btn-primary" onClick={onAdvance}>
                    {entry.status === 'Aprovado' ? (
                      <Banknote className="ic" aria-hidden="true" />
                    ) : (
                      <Check className="ic" aria-hidden="true" />
                    )}
                    {STATUS_ACTION_LABEL[entry.status]}
                  </button>
                )}
                <button type="button" className="btn-ghost" onClick={onBack}>
                  <ArrowLeft className="ic" aria-hidden="true" />
                  Voltar
                </button>
                {reopenable && (
                  <button type="button" className="btn-ghost" onClick={onReopen}>
                    <RotateCcw className="ic" aria-hidden="true" />
                    Reabrir para edição
                  </button>
                )}
                {editable && (
                  <>
                    <button type="button" className="btn-ghost" onClick={onEdit}>
                      <Pencil className="ic" aria-hidden="true" />
                      Editar
                    </button>
                    <button type="button" className="btn-ghost" onClick={onDelete}>
                      <Trash2 className="ic" aria-hidden="true" />
                      Eliminar
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="queue" aria-label="Líquido a receber">
              <div className="queue-head">
                <span className="queue-title">Líquido a receber</span>
                <span className={`live${entry.status === 'Rascunho' ? ' amber' : ''}`}>
                  <i />
                  {entry.status}
                </span>
              </div>
              <div className="queue-total">
                <b className="sm">{formatExactMoney(detail.net)}</b>
                <span>AOA</span>
              </div>
              {detail.gross > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {detail.netRate > 0 && (
                    <i style={{ width: `${detail.netRate}%`, background: '#6ee7b7' }} />
                  )}
                  {detail.deductionRate > 0 && (
                    <i style={{ width: `${detail.deductionRate}%`, background: '#fb7185' }} />
                  )}
                </div>
              )}
              <div className="queue-foot">
                <span>
                  <i style={{ background: '#6ee7b7' }} />
                  Líquido {formatPct(detail.netRate)}
                </span>
                <span>
                  <i style={{ background: '#fb7185' }} />
                  Descontos {formatPct(detail.deductionRate)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo financeiro do pagamento">
          <div className="stat">
            <div className="stat-ico tint-info">
              <Banknote className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Total bruto</p>
              <p className="value sm">
                {formatExactMoney(detail.gross)} <span className="unit">AOA</span>
              </p>
              <p className="hint">salário + subsídios + extra</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <TrendingDown className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Total de descontos</p>
              <p className="value sm">
                {formatExactMoney(detail.totalDeductions)} <span className="unit">AOA</span>
              </p>
              <p className="hint">
                {detail.totalDeductions > 0
                  ? `${formatPct(detail.deductionRate)} da remuneração bruta`
                  : 'sem descontos no período'}
              </p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <CheckCircle2 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Líquido a pagar</p>
              <p className="value sm">
                {formatExactMoney(detail.net)} <span className="unit">AOA</span>
              </p>
              <p className="hint">{formatPct(detail.netRate)} mantido pelo colaborador</p>
            </div>
          </div>
          {detail.calculation ? (
            <div className="stat">
              <div className="stat-ico tint-brand">
                <Building2 className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Custo empresa</p>
                <p className="value sm">
                  {formatExactMoney(detail.calculation.employerCost)}{' '}
                  <span className="unit">AOA</span>
                </p>
                <p className="hint">
                  INSS empresa ({formatExactMoney(detail.calculation.inssEmployer)} AOA)
                </p>
              </div>
            </div>
          ) : (
            <div className="stat">
              <div className="stat-ico tint-brand">
                <Clock className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Desconto por faltas</p>
                <p className="value sm">
                  {formatExactMoney(entry.absenceDeductions)} <span className="unit">AOA</span>
                </p>
                <p className="hint">
                  {entry.absenceDeductions > 0
                    ? 'registado no lançamento'
                    : 'sem faltas registadas'}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Detalhe */}
        <div className="row-2 start sections-rise">
          <div className="form-col">
            <section className="card" aria-labelledby="pd-ded-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pd-ded-title">
                    Detalhamento dos descontos
                  </h2>
                  <p className="card-sub">
                    {detail.hasDetailedCalculation
                      ? 'Parcelas exatas apuradas pelo motor salarial e registos de frequência.'
                      : 'Parcelas reconstruídas a partir das regras em vigor e do total registado no lançamento.'}
                  </p>
                </div>
                <span className={`chip ${detail.totalDeductions > 0 ? 'amber' : 'neutral'}`}>
                  {detail.totalDeductions > 0
                    ? `− ${formatExactMoney(detail.totalDeductions)} AOA`
                    : '0 AOA'}
                </span>
              </div>

              {detail.gross > 0 && (
                <div className="dist-box" style={{ marginTop: 14 }}>
                  <div className="dist-top">
                    <span>Distribuição da remuneração bruta</span>
                    <strong>
                      Líquido {formatPct(detail.netRate)} · Descontos{' '}
                      {formatPct(detail.deductionRate)}
                    </strong>
                  </div>
                  <div
                    className="dist-bar"
                    role="img"
                    aria-label={`Distribuição do bruto: ${formatPct(detail.netRate)} líquido e ${formatPct(detail.deductionRate)} em descontos`}
                  >
                    {detail.netRate > 0 && (
                      <div
                        className="dist-seg"
                        style={{ width: `${detail.netRate}%`, background: '#10b981' }}
                        title={`Líquido: ${formatExactMoney(detail.net)} AOA (${formatPct(detail.netRate)})`}
                      />
                    )}
                    {activeDeductions.map((item) => (
                      <div
                        key={item.id}
                        className="dist-seg"
                        style={{
                          width: `${item.percentOfGross}%`,
                          background: DOT_COLOR[item.tone],
                        }}
                        title={`${item.label}: ${formatExactMoney(item.amount)} AOA (${formatPct(item.percentOfGross)})`}
                      />
                    ))}
                  </div>
                  <div className="dist-legend">
                    <span>
                      <i className="dist-dot" style={{ background: '#10b981' }} aria-hidden="true" />
                      Líquido ({formatPct(detail.netRate)})
                    </span>
                    {activeDeductions.map((item) => (
                      <span key={item.id}>
                        <i
                          className="dist-dot"
                          style={{ background: DOT_COLOR[item.tone] }}
                          aria-hidden="true"
                        />
                        {item.label} ({formatPct(item.percentOfGross)})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                {detail.deductions.map((item) => {
                  const isZero = item.amount <= 0;
                  return (
                    <div key={item.id} className="d-row">
                      <div className="d-left">
                        <span
                          className="dist-dot"
                          style={{
                            background: isZero ? 'var(--line)' : DOT_COLOR[item.tone],
                          }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="d-title-line">
                            <span className={`d-title${isZero ? ' zero' : ''}`}>{item.label}</span>
                            <span className="cat-pill">{CATEGORY_LABEL[item.category]}</span>
                          </div>
                          <p className="d-sub">{item.formulaOrBasis}</p>
                          {item.meta && <p className="d-meta">{item.meta}</p>}
                        </div>
                      </div>
                      <div className="d-right">
                        <p className={`d-amt${isZero ? ' zero' : ''}`}>
                          {isZero ? '0 AOA' : `− ${formatExactMoney(item.amount)} AOA`}
                        </p>
                        {!isZero && detail.totalDeductions > 0 && (
                          <p className="d-pct">
                            {formatPct(item.percentOfGross)} do bruto ·{' '}
                            {formatPct(item.percentOfDeductions)} dos descontos
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="card-total-bar">
                <strong>Total de descontos</strong>
                <span className="val">− {formatExactMoney(detail.totalDeductions)} AOA</span>
              </div>
              <div className="card-eq-foot">
                <span>
                  Bruto {formatExactMoney(detail.gross)} − Descontos{' '}
                  {formatExactMoney(detail.totalDeductions)} ={' '}
                  <strong>{formatExactMoney(detail.net)} AOA</strong>
                </span>
                {!detail.hasDetailedCalculation && (
                  <span>
                    INSS, IRT e faltas descritos a partir das regras em vigor; o total mantém o
                    valor registado.
                  </span>
                )}
              </div>
            </section>

            {showAttendanceSection && (
              <section className="card" aria-labelledby="pd-att-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="pd-att-title">
                      Ocorrências de frequência no período
                    </h2>
                    <p className="card-sub">
                      Registos de faltas e atrasos em {formatPeriod(entry.period)} que justificam os
                      descontos de jornada.
                    </p>
                  </div>
                  <span className={`chip ${detail.attendanceEvents.length > 0 ? 'amber' : 'neutral'}`}>
                    {detail.attendanceEvents.length}{' '}
                    {detail.attendanceEvents.length === 1 ? 'ocorrência' : 'ocorrências'}
                  </span>
                </div>
                {detail.attendanceEvents.length === 0 ? (
                  <div className="card-body">
                    <p className="card-sub">
                      Sem ocorrências individuais na Frequência para este período — os descontos de
                      faltas/atrasos foram registados diretamente no lançamento.
                    </p>
                  </div>
                ) : (
                  <div style={{ marginTop: 14 }}>
                    {detail.attendanceEvents.map((ev) => (
                      <div key={ev.id} className="d-row">
                        <div className="d-left">
                          <span className="att-ico-box" aria-hidden="true">
                            <CalendarDays className="ic" />
                          </span>
                          <div className="min-w-0">
                            <div className="d-title-line">
                              <span className="d-title num">{formatDateShort(ev.date)}</span>
                              <span
                                className={`pill ${
                                  ev.status === 'Ausente'
                                    ? ev.justified
                                      ? 'info'
                                      : 'bad'
                                    : 'warn'
                                }`}
                              >
                                <i />
                                {ev.status === 'Ausente'
                                  ? ev.justified
                                    ? 'Falta justificada'
                                    : 'Falta não justificada'
                                  : 'Atraso'}
                              </span>
                            </div>
                            <p className="d-sub">
                              {ev.status === 'Ausente' ? (
                                <>
                                  {ev.absenceHours} h de ausência
                                  {ev.notes
                                    ? ` · Motivo: ${ev.notes}`
                                    : ' · Sem justificação registada'}
                                </>
                              ) : (
                                <>
                                  Entrada às {ev.entryTime || '—'} (previsto {ev.expectedStart},
                                  tolerância {ev.toleranceMinutes} min →{' '}
                                  <strong>{ev.effectiveLateMinutes} min efectivos</strong>)
                                  {ev.notes ? ` · ${ev.notes}` : ''}
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="card" aria-labelledby="pd-earn-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pd-earn-title">
                    Composição da remuneração bruta
                  </h2>
                  <p className="card-sub">
                    Parcelas que integram o valor bruto antes dos descontos.
                  </p>
                </div>
                <span className="chip brand num">{formatExactMoney(detail.gross)} AOA</span>
              </div>
              <div style={{ marginTop: 14 }}>
                {detail.earnings.map((earning) => (
                  <div key={earning.id} className="d-row">
                    <div className="min-w-0">
                      <p className="d-title">{earning.label}</p>
                      {detail.hasDetailedCalculation && earning.inssBase !== undefined && (
                        <p className="d-meta num">
                          Base INSS: {formatExactMoney(earning.inssBase)} AOA · Base IRT:{' '}
                          {formatExactMoney(earning.irtBase ?? 0)} AOA
                          {earning.irtExempt && earning.irtExempt > 0
                            ? ` (isento ${formatExactMoney(earning.irtExempt)} AOA)`
                            : ''}
                        </p>
                      )}
                    </div>
                    <span className="d-amt pos">+ {formatExactMoney(earning.amount)} AOA</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="side-col">
            <section className="card" aria-labelledby="pd-tax-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pd-tax-title">
                    {detail.calculation ? 'Bases fiscais e taxas' : 'Resumo financeiro'}
                  </h2>
                  <p className="card-sub">
                    {detail.calculation
                      ? `Apuramento pela regra v${detail.calculation.ruleVersion || 1}.`
                      : 'Totais registados neste período.'}
                  </p>
                </div>
                <Receipt className="ic" style={{ color: 'var(--muted)' }} aria-hidden="true" />
              </div>
              <div className="card-body">
                <div className="kv-list">
                  {detail.calculation ? (
                    <>
                      <div className="kv-row">
                        <span>Base de INSS</span>
                        <b>{formatExactMoney(detail.calculation.inssBase)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>INSS trabalhador ({detail.inssEmployeeRate}%)</span>
                        <b className="neg">
                          − {formatExactMoney(detail.calculation.inssEmployee)} AOA
                        </b>
                      </div>
                      <div className="kv-row">
                        <span>INSS empresa ({detail.inssEmployerRate}%)</span>
                        <b>{formatExactMoney(detail.calculation.inssEmployer)} AOA</b>
                      </div>
                      <div className="kv-sep" />
                      <div className="kv-row">
                        <span>Base tributável IRT</span>
                        <b>{formatExactMoney(detail.calculation.irtTaxableBase)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>Rendimento colectável</span>
                        <b>{formatExactMoney(detail.calculation.taxableIncome)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>Escalão IRT</span>
                        <b>{detail.calculation.irtBracketLabel ?? 'Isento'}</b>
                      </div>
                      <div className="kv-sep" />
                      <div className="kv-row">
                        <span>Taxa horária</span>
                        <b>{formatExactMoney(detail.calculation.hourlyRate)} AOA/h</b>
                      </div>
                      <div className="kv-row">
                        <span>Taxa diária</span>
                        <b>{formatExactMoney(detail.calculation.dailyRate)} AOA/dia</b>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="kv-row">
                        <span>Salário base</span>
                        <b>{formatExactMoney(entry.salary)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>Subsídios</span>
                        <b>{formatExactMoney(entry.allowances)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>Horas extra</span>
                        <b>{formatExactMoney(entry.overtime)} AOA</b>
                      </div>
                      <div className="kv-row">
                        <span>Descontos</span>
                        <b className={entry.deductions > 0 ? 'neg' : ''}>
                          − {formatExactMoney(entry.deductions)} AOA
                        </b>
                      </div>
                      <div className="kv-row">
                        <span>Faltas</span>
                        <b className={entry.absenceDeductions > 0 ? 'neg' : ''}>
                          − {formatExactMoney(entry.absenceDeductions)} AOA
                        </b>
                      </div>
                      <div className="kv-row total">
                        <span>Líquido a pagar</span>
                        <b>{formatExactMoney(detail.net)} AOA</b>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>

            <section className="card" aria-labelledby="pd-meta-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pd-meta-title">
                    Dados do lançamento
                  </h2>
                  <p className="card-sub">Estado de aprovação e identificação de pagamento.</p>
                </div>
                <CreditCard className="ic" style={{ color: 'var(--muted)' }} aria-hidden="true" />
              </div>
              <div className="card-body">
                <div className="kv-list">
                  <div className="kv-row">
                    <span>Estado</span>
                    <span className={`pill ${STATUS_PILL[entry.status]}`}>
                      <i />
                      {entry.status}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span>Período</span>
                    <b>{formatPeriod(entry.period)}</b>
                  </div>
                  <div className="kv-row">
                    <span>IBAN</span>
                    <b>{employee?.iban || 'Não indicado'}</b>
                  </div>
                  <div className="kv-row">
                    <span>NIF</span>
                    <b>{employee?.nif || 'Não indicado'}</b>
                  </div>
                  <div className="kv-row">
                    <span>NISS</span>
                    <b>{employee?.niss || 'Não indicado'}</b>
                  </div>
                  {(approvedDate || paidDate) && (
                    <>
                      <div className="kv-sep" />
                      {approvedDate && (
                        <div className="kv-row">
                          <span>Aprovado em</span>
                          <b>{approvedDate}</b>
                        </div>
                      )}
                      {paidDate && (
                        <div className="kv-row">
                          <span>Pago em</span>
                          <b>{paidDate}</b>
                        </div>
                      )}
                    </>
                  )}
                </div>
                {entry.status === 'Pago' && (
                  <p className="d-sub" style={{ marginTop: 12 }}>
                    Precisa corrigir? Reabra para edição; o lançamento volta a Rascunho.
                  </p>
                )}
              </div>
            </section>

            <section className="card" aria-labelledby="pd-notes-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="pd-notes-title">
                    Observações
                  </h2>
                  <p className="card-sub">Notas do lançamento e alertas do motor.</p>
                </div>
                <FileText className="ic" style={{ color: 'var(--muted)' }} aria-hidden="true" />
              </div>
              <div className="card-body">
                <p className={entry.notes ? 'd-sub' : 'd-meta'} style={{ fontSize: 12.5 }}>
                  {entry.notes || 'Sem observações registadas.'}
                </p>
                {detail.calculation && detail.calculation.warnings.length > 0 && (
                  <ul className="warn-list">
                    {detail.calculation.warnings.map((warning) => (
                      <li key={warning}>
                        <AlertCircle className="ic" aria-hidden="true" />
                        <span>{warning}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
