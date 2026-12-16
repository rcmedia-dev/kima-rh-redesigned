import {
  AlertCircle,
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
import { cn } from '../lib/utils';
import {
  canReopenPayroll,
  isPayrollEditable,
  nextPayrollStatus,
  type Employee,
  type PayrollEntry,
  type PayrollStatus,
} from '../mockData';
import { useHr } from '../store/hr';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardDescription,
  DsCardFooter,
  DsCardHeader,
  DsCardTitle,
  DsPageHeader,
  DsStatCard,
  type DsBadgeTone,
} from './ds';

const STATUS_TONE: Record<PayrollStatus, DsBadgeTone> = {
  Pago: 'success',
  Aprovado: 'brand',
  Rascunho: 'warning',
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

const DOT_CLASS: Record<DeductionTone, string> = {
  brand: 'bg-ds-brand',
  info: 'bg-ds-info',
  warning: 'bg-ds-warning',
  danger: 'bg-ds-danger',
  neutral: 'bg-ds-subtle',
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

  return (
    <div className="space-y-5">
      <DsPageHeader
        title={entry.employee}
        onBack={onBack}
        breadcrumbs={
          <div className="flex items-center gap-1.5 text-ds-xs text-ds-muted">
            <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Folha de Pagamento</span>
            <span aria-hidden="true">/</span>
            <span>{formatPeriod(entry.period)}</span>
            <span aria-hidden="true">/</span>
            <span className="text-ds-body">Detalhe de descontos</span>
          </div>
        }
        actions={
          <>
            {next && (
              <DsButton variant="primary" size="md" onClick={onAdvance}>
                {entry.status === 'Aprovado' ? (
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                {STATUS_ACTION_LABEL[entry.status]}
              </DsButton>
            )}
            {reopenable && (
              <DsButton variant="secondary" size="md" onClick={onReopen}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reabrir para edição
              </DsButton>
            )}
            {editable && (
              <>
                <DsButton variant="secondary" size="md" onClick={onEdit}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Editar
                </DsButton>
                <DsButton variant="danger" size="md" onClick={onDelete}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Eliminar
                </DsButton>
              </>
            )}
          </>
        }
      />

      <DsCard className="overflow-hidden">
        <div className="bg-ds-brand-gradient px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex min-w-0 items-center gap-4">
              <DsAvatar
                name={entry.employee}
                src={mediaSrc(employee?.photoUrl)}
                size="lg"
                className="bg-white/15 text-white"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-ds-title font-bold tracking-tight text-white">
                    {entry.employee}
                  </h2>
                  <DsBadge tone={STATUS_TONE[entry.status]} dot>
                    {entry.status}
                  </DsBadge>
                </div>
                <p className="mt-0.5 text-ds-body text-white/85">
                  {entry.role} · {entry.department}
                </p>
                <p className="mt-0.5 text-ds-xs text-white/70">
                  Período: {formatPeriod(entry.period)}
                  {employee?.employeeNumber ? ` · ${employee.employeeNumber}` : ''}
                  {employee?.nif ? ` · NIF ${employee.nif}` : ''}
                </p>
              </div>
            </div>

            <div className="rounded-ds bg-white/12 px-4 py-3 text-right backdrop-blur-sm">
              <span className="block text-ds-micro uppercase text-white/75">Líquido a receber</span>
              <strong className="mt-0.5 block text-ds-display text-white tabular-nums">
                {formatExactMoney(detail.net)}{' '}
                <span className="text-ds-sm font-semibold text-white/80">AOA</span>
              </strong>
            </div>
          </div>
        </div>
      </DsCard>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard
          label="Total bruto"
          value={`${formatExactMoney(detail.gross)} AOA`}
          icon={Banknote}
          tone="info"
          hint="salário + subsídios + extra"
        />
        <DsStatCard
          label="Total de descontos"
          value={`${formatExactMoney(detail.totalDeductions)} AOA`}
          icon={TrendingDown}
          tone="warning"
          hint={
            detail.totalDeductions > 0
              ? `${formatPct(detail.deductionRate)} da remuneração bruta`
              : 'sem descontos no período'
          }
        />
        <DsStatCard
          label="Líquido a pagar"
          value={`${formatExactMoney(detail.net)} AOA`}
          icon={CheckCircle2}
          tone="success"
          hint={`${formatPct(detail.netRate)} mantido pelo colaborador`}
        />
        {detail.calculation ? (
          <DsStatCard
            label="Custo empresa"
            value={`${formatExactMoney(detail.calculation.employerCost)} AOA`}
            icon={Building2}
            tone="brand"
            hint={`inclui INSS empresa (${formatExactMoney(detail.calculation.inssEmployer)} AOA)`}
          />
        ) : (
          <DsStatCard
            label="Desconto por faltas"
            value={`${formatExactMoney(entry.absenceDeductions)} AOA`}
            icon={Clock}
            tone="brand"
            hint={entry.absenceDeductions > 0 ? 'registado no lançamento' : 'sem faltas registadas'}
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Detalhamento dos descontos</DsCardTitle>
                <DsCardDescription>
                  {detail.hasDetailedCalculation
                    ? 'Parcelas exatas apuradas pelo motor salarial e registos de frequência.'
                    : 'Parcelas reconstruídas a partir das regras em vigor e do total registado no lançamento.'}
                </DsCardDescription>
              </div>
              <DsBadge tone={detail.totalDeductions > 0 ? 'warning' : 'neutral'}>
                {detail.totalDeductions > 0
                  ? `− ${formatExactMoney(detail.totalDeductions)} AOA`
                  : '0 AOA'}
              </DsBadge>
            </DsCardHeader>

            {detail.gross > 0 && (
              <div className="border-b border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
                <div className="mb-2 flex items-center justify-between text-ds-xs text-ds-muted">
                  <span>Distribuição da remuneração bruta</span>
                  <span className="font-semibold text-ds-ink tabular-nums">
                    Líquido {formatPct(detail.netRate)} · Descontos {formatPct(detail.deductionRate)}
                  </span>
                </div>
                <div
                  className="flex h-2.5 w-full overflow-hidden rounded-full bg-ds-line"
                  role="img"
                  aria-label={`Distribuição do bruto: ${formatPct(detail.netRate)} líquido e ${formatPct(detail.deductionRate)} em descontos`}
                >
                  {detail.netRate > 0 && (
                    <div
                      className="h-full bg-ds-success transition-all"
                      style={{ width: `${detail.netRate}%` }}
                      title={`Líquido: ${formatExactMoney(detail.net)} AOA (${formatPct(detail.netRate)})`}
                    />
                  )}
                  {activeDeductions.map((item) => (
                    <div
                      key={item.id}
                      className={cn('h-full transition-all', DOT_CLASS[item.tone])}
                      style={{ width: `${item.percentOfGross}%` }}
                      title={`${item.label}: ${formatExactMoney(item.amount)} AOA (${formatPct(item.percentOfGross)})`}
                    />
                  ))}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-ds-xs text-ds-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-ds-success" aria-hidden="true" />
                    Líquido ({formatPct(detail.netRate)})
                  </span>
                  {activeDeductions.map((item) => (
                    <span key={item.id} className="inline-flex items-center gap-1.5">
                      <span
                        className={cn('h-2 w-2 rounded-full', DOT_CLASS[item.tone])}
                        aria-hidden="true"
                      />
                      {item.label} ({formatPct(item.percentOfGross)})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-ds-line-soft">
              {detail.deductions.map((item) => {
                const isZero = item.amount <= 0;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex min-w-[220px] flex-1 items-start gap-3">
                      <span
                        className={cn(
                          'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                          isZero ? 'bg-ds-line-strong' : DOT_CLASS[item.tone]
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'text-ds-label font-semibold',
                              isZero ? 'text-ds-muted' : 'text-ds-ink'
                            )}
                          >
                            {item.label}
                          </span>
                          <span className="rounded-full border border-ds-line bg-ds-surface-muted px-2 py-0.5 text-[10.5px] font-medium text-ds-muted">
                            {CATEGORY_LABEL[item.category]}
                          </span>
                        </div>
                        <p className="mt-0.5 text-ds-xs text-ds-muted">{item.formulaOrBasis}</p>
                        {item.meta && (
                          <p className="mt-0.5 text-ds-xs text-ds-subtle">{item.meta}</p>
                        )}
                      </div>
                    </div>

                    <div className="text-right">
                      <p
                        className={cn(
                          'text-ds-label font-bold tabular-nums',
                          isZero ? 'text-ds-subtle' : 'text-ds-danger-ink'
                        )}
                      >
                        {isZero ? '0 AOA' : `− ${formatExactMoney(item.amount)} AOA`}
                      </p>
                      {!isZero && detail.totalDeductions > 0 && (
                        <p className="mt-0.5 text-ds-xs text-ds-subtle tabular-nums">
                          {formatPct(item.percentOfGross)} do bruto ·{' '}
                          {formatPct(item.percentOfDeductions)} dos descontos
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ds-line-strong bg-ds-surface-muted px-5 py-3.5">
              <span className="text-ds-label font-bold text-ds-ink">Total de descontos</span>
              <span className="text-ds-heading font-bold text-ds-danger-ink tabular-nums">
                − {formatExactMoney(detail.totalDeductions)} AOA
              </span>
            </div>

            <DsCardFooter className="flex flex-wrap items-center justify-between gap-2 bg-ds-surface-muted">
              <span className="text-ds-xs text-ds-muted tabular-nums">
                Bruto {formatExactMoney(detail.gross)} − Descontos{' '}
                {formatExactMoney(detail.totalDeductions)} ={' '}
                <strong className="text-ds-ink">{formatExactMoney(detail.net)} AOA</strong>
              </span>
              {!detail.hasDetailedCalculation && (
                <span className="text-ds-xs text-ds-subtle">
                  INSS, IRT e faltas descritos a partir das regras em vigor; o total mantém o valor registado.
                </span>
              )}
            </DsCardFooter>
          </DsCard>

          {showAttendanceSection && (
            <DsCard>
              <DsCardHeader className="border-b border-ds-line-soft">
                <div>
                  <DsCardTitle>Ocorrências de frequência no período</DsCardTitle>
                  <DsCardDescription>
                    Registos de faltas e atrasos em {formatPeriod(entry.period)} que justificam os descontos de jornada.
                  </DsCardDescription>
                </div>
                <DsBadge tone={detail.attendanceEvents.length > 0 ? 'warning' : 'neutral'}>
                  {detail.attendanceEvents.length}{' '}
                  {detail.attendanceEvents.length === 1 ? 'ocorrência' : 'ocorrências'}
                </DsBadge>
              </DsCardHeader>

              {detail.attendanceEvents.length === 0 ? (
                <DsCardBody className="py-6 text-ds-sm text-ds-muted">
                  Sem ocorrências individuais na Frequência para este período — os descontos de
                  faltas/atrasos foram registados diretamente no lançamento.
                </DsCardBody>
              ) : (
                <ul className="divide-y divide-ds-line-soft">
                  {detail.attendanceEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="flex min-w-[220px] items-start gap-3">
                        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-ds-sm bg-ds-surface-muted text-ds-muted">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-ds-label font-semibold text-ds-ink tabular-nums">
                              {formatDateShort(ev.date)}
                            </span>
                            <DsBadge
                              tone={
                                ev.status === 'Ausente'
                                  ? ev.justified
                                    ? 'info'
                                    : 'danger'
                                  : 'warning'
                              }
                              dot
                            >
                              {ev.status === 'Ausente'
                                ? ev.justified
                                  ? 'Falta justificada'
                                  : 'Falta não justificada'
                                : 'Atraso'}
                            </DsBadge>
                          </div>
                          <p className="mt-0.5 text-ds-xs text-ds-muted">
                            {ev.status === 'Ausente' ? (
                              <>
                                {ev.absenceHours} h de ausência
                                {ev.notes ? ` · Motivo: ${ev.notes}` : ' · Sem justificação registada'}
                              </>
                            ) : (
                              <>
                                Entrada às {ev.entryTime || '—'} (previsto {ev.expectedStart},
                                tolerância {ev.toleranceMinutes} min →{' '}
                                <strong className="text-ds-body">
                                  {ev.effectiveLateMinutes} min efectivos
                                </strong>
                                ){ev.notes ? ` · ${ev.notes}` : ''}
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </DsCard>
          )}

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Composição da remuneração bruta</DsCardTitle>
                <DsCardDescription>
                  Parcelas que integram o valor bruto antes dos descontos.
                </DsCardDescription>
              </div>
              <span className="text-ds-label font-bold text-ds-ink tabular-nums">
                {formatExactMoney(detail.gross)} AOA
              </span>
            </DsCardHeader>
            <div className="divide-y divide-ds-line-soft">
              {detail.earnings.map((earning) => (
                <div
                  key={earning.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div>
                    <p className="text-ds-label font-medium text-ds-ink">{earning.label}</p>
                    {detail.hasDetailedCalculation && earning.inssBase !== undefined && (
                      <p className="mt-0.5 text-ds-xs text-ds-subtle tabular-nums">
                        Base INSS: {formatExactMoney(earning.inssBase)} AOA · Base IRT:{' '}
                        {formatExactMoney(earning.irtBase ?? 0)} AOA
                        {earning.irtExempt && earning.irtExempt > 0
                          ? ` (isento ${formatExactMoney(earning.irtExempt)} AOA)`
                          : ''}
                      </p>
                    )}
                  </div>
                  <span className="text-ds-label font-semibold text-ds-ink tabular-nums">
                    + {formatExactMoney(earning.amount)} AOA
                  </span>
                </div>
              ))}
            </div>
          </DsCard>
        </div>

        <div className="space-y-4">
          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>
                  {detail.calculation ? 'Bases fiscais e taxas' : 'Resumo financeiro'}
                </DsCardTitle>
                <DsCardDescription>
                  {detail.calculation
                    ? `Apuramento pela regra v${detail.calculation.ruleVersion || 1}.`
                    : 'Totais registados neste período.'}
                </DsCardDescription>
              </div>
              <Receipt className="h-4 w-4 text-ds-muted" aria-hidden="true" />
            </DsCardHeader>
            <DsCardBody className="space-y-2.5 pt-4">
              {detail.calculation ? (
                <>
                  <SummaryRow label="Base de INSS" value={`${formatExactMoney(detail.calculation.inssBase)} AOA`} />
                  <SummaryRow
                    label={`INSS trabalhador (${detail.inssEmployeeRate}%)`}
                    value={`− ${formatExactMoney(detail.calculation.inssEmployee)} AOA`}
                    negative
                  />
                  <SummaryRow
                    label={`INSS empresa (${detail.inssEmployerRate}%)`}
                    value={`${formatExactMoney(detail.calculation.inssEmployer)} AOA`}
                  />
                  <div className="border-t border-ds-line-soft pt-2.5" />
                  <SummaryRow
                    label="Base tributável IRT"
                    value={`${formatExactMoney(detail.calculation.irtTaxableBase)} AOA`}
                  />
                  <SummaryRow
                    label="Rendimento colectável"
                    value={`${formatExactMoney(detail.calculation.taxableIncome)} AOA`}
                  />
                  <SummaryRow
                    label="Escalão IRT"
                    value={detail.calculation.irtBracketLabel ?? 'Isento'}
                  />
                  <div className="border-t border-ds-line-soft pt-2.5" />
                  <SummaryRow
                    label="Taxa horária"
                    value={`${formatExactMoney(detail.calculation.hourlyRate)} AOA/h`}
                  />
                  <SummaryRow
                    label="Taxa diária"
                    value={`${formatExactMoney(detail.calculation.dailyRate)} AOA/dia`}
                  />
                </>
              ) : (
                <>
                  <SummaryRow label="Salário base" value={`${formatExactMoney(entry.salary)} AOA`} />
                  <SummaryRow label="Subsídios" value={`${formatExactMoney(entry.allowances)} AOA`} />
                  <SummaryRow label="Horas extra" value={`${formatExactMoney(entry.overtime)} AOA`} />
                  <SummaryRow
                    label="Descontos"
                    value={`− ${formatExactMoney(entry.deductions)} AOA`}
                    negative={entry.deductions > 0}
                  />
                  <SummaryRow
                    label="Faltas"
                    value={`− ${formatExactMoney(entry.absenceDeductions)} AOA`}
                    negative={entry.absenceDeductions > 0}
                  />
                  <div className="border-t border-ds-line-soft pt-2.5">
                    <SummaryRow
                      label="Líquido a pagar"
                      value={`${formatExactMoney(detail.net)} AOA`}
                      strong
                    />
                  </div>
                </>
              )}
            </DsCardBody>
          </DsCard>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Dados do lançamento</DsCardTitle>
                <DsCardDescription>Estado de aprovação e identificação de pagamento.</DsCardDescription>
              </div>
              <CreditCard className="h-4 w-4 text-ds-muted" aria-hidden="true" />
            </DsCardHeader>
            <DsCardBody className="space-y-3 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Estado</span>
                <DsBadge tone={STATUS_TONE[entry.status]} dot>
                  {entry.status}
                </DsBadge>
              </div>
              <SummaryRow label="Período" value={formatPeriod(entry.period)} />
              <SummaryRow label="IBAN" value={employee?.iban || 'Não indicado'} />
              <SummaryRow label="NIF" value={employee?.nif || 'Não indicado'} />
              <SummaryRow label="NISS" value={employee?.niss || 'Não indicado'} />
              {(approvedDate || paidDate) && (
                <div className="space-y-1.5 border-t border-ds-line-soft pt-3 text-ds-xs text-ds-muted">
                  {approvedDate && <p>Aprovado em {approvedDate}</p>}
                  {paidDate && <p>Pago em {paidDate}</p>}
                </div>
              )}
              {entry.status === 'Pago' && (
                <p className="border-t border-ds-line-soft pt-3 text-ds-xs text-ds-muted">
                  Precisa corrigir? Reabra para edição; o lançamento volta a Rascunho.
                </p>
              )}
            </DsCardBody>
          </DsCard>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Observações</DsCardTitle>
                <DsCardDescription>Notas do lançamento e alertas do motor.</DsCardDescription>
              </div>
              <FileText className="h-4 w-4 text-ds-muted" aria-hidden="true" />
            </DsCardHeader>
            <DsCardBody className="space-y-3 pt-4">
              <p className={cn('text-ds-label', entry.notes ? 'text-ds-body' : 'text-ds-subtle')}>
                {entry.notes || 'Sem observações registadas.'}
              </p>
              {detail.calculation && detail.calculation.warnings.length > 0 && (
                <ul className="space-y-1.5 border-t border-ds-line-soft pt-3">
                  {detail.calculation.warnings.map((warning) => (
                    <li
                      key={warning}
                      className="flex items-start gap-2 text-ds-xs text-ds-warning-ink"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              )}
            </DsCardBody>
          </DsCard>
        </div>
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  negative = false,
  strong = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={cn('text-ds-label', strong ? 'font-bold text-ds-ink' : 'text-ds-muted')}>
        {label}
      </span>
      <span
        className={cn(
          'text-right tabular-nums',
          strong
            ? 'text-ds-heading font-bold text-ds-brand-ink'
            : negative
              ? 'text-ds-label font-semibold text-ds-danger-ink'
              : 'text-ds-label font-medium text-ds-ink'
        )}
      >
        {value}
      </span>
    </div>
  );
}
