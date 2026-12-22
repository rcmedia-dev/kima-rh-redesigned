import { toast } from 'sonner';
import {useEffect, useMemo, useState} from 'react';
import type { FormEvent } from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import {
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Landmark,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { CURRENT_PERIOD } from '../mockData';
import {
  PAYROLL_STATUSES,
  canReopenPayroll,
  isPayrollEditable,
  nextPayrollStatus,
  payrollNet,
} from '../mockData';
import type { Employee, PayrollEntry, PayrollStatus, CompanySettings, AttendanceRecord, Shift, ShiftAssignment } from '../mockData';
import { exportExcel } from '../lib/excel';
import { formatPeriod } from '../lib/dates';
import { formatMoney, maskMoneyInput, parseMoney } from '../lib/money';
import { mediaSrc } from '../lib/media';
import { cn } from '../lib/utils';
import { buildDeductionBreakdown } from '../lib/payroll/entryDetail';
import { calculateEntry, employeeAllowanceLines } from '../lib/payroll/calculateEntry';
import type { PayrollCalculationResult } from '../lib/payroll/types';
import { resolveRules } from '../lib/payroll/rulesEngine';
import {
    bankAmountOf,
  exportBankPayrollExcel,
  openBankLetter,
  openPayrollReceipt,
  type BankLetterRow,
} from '../lib/payroll/documents';
import type { PayrollRulesConfig } from '../lib/payroll/types';
import { useHr } from '../store/hr';
import type { PayrollDraft } from '../store/hr';
import PayrollDetail from './PayrollDetail';
import PayrollSettings from './PayrollSettings';
import { DsBulkBar, DsBulkConfirmDialog, useTableSelection } from './tableBulk';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardFooter,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsPageHeader,
  DsSelect,
  DsStatCard,
  DsTextarea,
} from './ds';

const STATUS_TONE: Record<PayrollStatus, 'success' | 'warning' | 'info' | 'neutral' | 'brand'> = {
  Pago: 'success',
  Aprovado: 'brand',
  Rascunho: 'warning',
};

const STATUS_ACTION_LABEL: Record<PayrollStatus, string> = {
  Rascunho: 'Aprovar',
  Aprovado: 'Marcar como pago',
  Pago: 'Pago',
};

interface FormValues {
  employeeId: string;
  employee: string;
  period: string;
  salary: string;
  allowances: string;
  /** Ajuste avulso, com motivo. INSS, IRT, faltas e atrasos são automáticos. */
  otherDeduction: string;
  otherDeductionReason: string;
  overtime: string;
  notes: string;
}

/** Valores automáticos que o formulário mostra e envia no lugar dos campos manuais. */
interface AutoDeductions {
  deductions: number;
  absenceDeductions: number;
  calculation?: PayrollCalculationResult;
  absenceCount: number;
  lateCount: number;
}

type FormErrors = Partial<Record<'employee' | 'period' | 'salary' | 'otherDeduction' | 'otherDeductionReason', string>>;

const toFormValues = (entry: PayrollEntry | null, defaultPeriod: string): FormValues => ({
  employeeId: entry?.employeeId ?? '',
  employee: entry?.employee ?? '',
  period: entry?.period ?? defaultPeriod,
  salary: entry ? formatMoney(entry.salary) : '',
  allowances: entry ? formatMoney(entry.allowances) : '',
  otherDeduction: entry?.calculation ? formatMoney(entry.calculation.otherDeductions) : '',
  otherDeductionReason: '',
  overtime: entry ? formatMoney(entry.overtime) : '',
  notes: entry?.notes ?? '',
});

interface PayrollFormProps {
  entry: PayrollEntry | null;
  employees: Employee[];
  defaultPeriod: string;
  payrollRules: PayrollRulesConfig;
  attendance: AttendanceRecord[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  settings: CompanySettings;
  onSubmit: (values: FormValues, auto: AutoDeductions) => void;
  onCancel: () => void;
}

function PayrollForm({
  entry,
  employees,
  defaultPeriod,
  payrollRules,
  attendance,
  shifts,
  shiftAssignments,
  settings,
  onSubmit,
  onCancel,
}: PayrollFormProps) {
  const [values, setValues] = useState<FormValues>(() => toFormValues(entry, defaultPeriod));
  const [errors, setErrors] = useState<FormErrors>({});

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const selectEmployee = (employeeId: string) => {
    const employee = employees.find((item) => item.id === employeeId);
    setValues((prev) => ({
      ...prev,
      employeeId,
      employee: employee?.name ?? '',
      // Ao escolher um colaborador, o salário base vem sempre da ficha.
      salary: employee ? formatMoney(employee.salary) : prev.salary,
    }));
  };

  const selectedEmployee = employees.find((item) => item.id === values.employeeId) ?? null;

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (!values.employeeId) next.employee = 'Selecione um colaborador.';
    if (!values.period) next.period = 'Indique o período da folha.';
    if (parseMoney(values.salary) <= 0) next.salary = 'Indique um salário base válido.';
    if (parseMoney(values.otherDeduction) > 0 && !values.otherDeductionReason.trim()) {
      next.otherDeductionReason = 'Escreva o motivo do ajuste avulso.';
    }

    return next;
  };

  const salary = parseMoney(values.salary);
  const allowances = parseMoney(values.allowances);
  const overtime = parseMoney(values.overtime);
  const otherDeductionAmount = parseMoney(values.otherDeduction);

  const resolved = resolveRules({
    config: payrollRules,
    period: values.period,
    category: selectedEmployee?.professionalCategory,
    employeeId: values.employeeId,
  });

  // Descontos automáticos: INSS e IRT pelas regras; faltas e atrasos pela Frequência.
  const auto = useMemo<AutoDeductions>(() => {
    if (!selectedEmployee || !resolved) {
      return { deductions: 0, absenceDeductions: 0, absenceCount: 0, lateCount: 0 };
    }
    const result = calculateEntry({
      employee: selectedEmployee,
      period: values.period,
      salary,
      allowances,
      allowanceLines: selectedEmployee ? employeeAllowanceLines(selectedEmployee) : undefined,
      overtime,
      otherDeductionAmount,
      otherDeductionReason: values.otherDeductionReason,
      rules: resolved.rules,
      ruleSetId: resolved.globalVersion.id,
      ruleVersion: resolved.globalVersion.version,
      attendance,
      shifts,
      shiftAssignments,
      attendanceAutoDeductions: settings.attendanceAutoDeductions !== false,
    });
    if (!result) {
      return { deductions: 0, absenceDeductions: 0, absenceCount: 0, lateCount: 0 };
    }
    return {
      deductions: result.deductions,
      absenceDeductions: result.absenceDeductions,
      calculation: result.calculation,
      absenceCount: result.absenceCount,
      lateCount: result.lateCount,
    };
  }, [
    selectedEmployee,
    resolved,
    values.period,
    values.otherDeductionReason,
    salary,
    allowances,
    overtime,
    otherDeductionAmount,
    attendance,
    shifts,
    shiftAssignments,
    settings.attendanceAutoDeductions,
  ]);

  const deductions = auto.deductions;
  const absenceDeductions = auto.absenceDeductions;
  const net = auto.calculation
    ? auto.calculation.net
    : Math.max(salary + allowances + overtime - deductions - absenceDeductions, 0);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`payroll-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values, auto);
  };

  const weeklyHours =
    selectedEmployee?.weeklyHours && selectedEmployee.weeklyHours > 0
      ? selectedEmployee.weeklyHours
      : 40;
  const dailyHours =
    selectedEmployee?.dailyHours && selectedEmployee.dailyHours > 0
      ? selectedEmployee.dailyHours
      : 8;
  const absenceHours = auto.calculation?.absenceHours ?? 0;
  const absenceDays = auto.absenceCount;
  const deductionBreakdown = resolved
    ? buildDeductionBreakdown({
        salary,
        allowances,
        allowanceLines: selectedEmployee ? employeeAllowanceLines(selectedEmployee) : undefined,
        overtime,
        deductions,
        absenceDeductions,
        rules: resolved.rules,
        weeklyHours,
        dailyHours,
        absenceHours,
        absenceDays,
        lateMinutes: auto.calculation?.lateMinutes ?? 0,
        precision: auto.calculation
          ? {
              inssEmployee: auto.calculation.inssEmployee,
              inssEmployer: auto.calculation.inssEmployer,
              inssBase: auto.calculation.inssBase,
              irt: auto.calculation.irt,
              irtTaxableBase: auto.calculation.irtTaxableBase,
              taxableIncome: auto.calculation.taxableIncome,
              irtExemptTotal: auto.calculation.irtExemptTotal,
              irtBracketLabel: auto.calculation.irtBracketLabel,
              absenceDeductions: auto.calculation.absenceDeductions,
              lateDeductions: auto.calculation.lateDeductions,
            }
          : undefined,
      })
    : null;

  const summary = [
    { label: 'Salário base', value: salary },
    { label: 'Subsídios', value: allowances },
    { label: 'Horas extra', value: overtime },
  ];

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Lançamento</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField
                label="Colaborador"
                htmlFor="payroll-employee"
                required
                error={errors.employee}
                hint="O cargo, o departamento e o salário base vêm da ficha do funcionário."
              >
                <DsSelect
                  id="payroll-employee"
                  value={values.employeeId}
                  onChange={(event) => selectEmployee(event.target.value)}
                  invalid={Boolean(errors.employee)}
                  placeholder="Selecionar colaborador"
                  options={employees.map((employee) => ({ value: employee.id, label: employee.name }))}
                />
              </DsField>

              <DsField
                label="Período"
                htmlFor="payroll-period"
                required
                error={errors.period}
                hint="Um lançamento por funcionário e por mês. O estado é gerido pelo fluxo de aprovação."
              >
                <DsInput
                  id="payroll-period"
                  type="month"
                  value={values.period}
                  onChange={(event) => update('period', event.target.value)}
                  invalid={Boolean(errors.period)}
                  disabled={Boolean(entry)}
                />
              </DsField>

              <DsField
                label="Salário base"
                htmlFor="payroll-salary"
                required
                error={errors.salary}
                hint={
                  selectedEmployee
                    ? `Na ficha: ${formatMoney(selectedEmployee.salary)} AOA. Valor bruto mensal em kwanzas.`
                    : 'Valor bruto mensal em kwanzas (AOA).'
                }
              >
                <DsInput
                  id="payroll-salary"
                  type="text"
                  inputMode="numeric"
                  value={values.salary}
                  onChange={(event) => update('salary', maskMoneyInput(event.target.value))}
                  invalid={Boolean(errors.salary)}
                  placeholder="Ex.: 480.000"
                />
              </DsField>

              <DsField label="Subsídios" htmlFor="payroll-allowances" optional hint="Transporte, alimentação, função, etc.">
                <DsInput
                  id="payroll-allowances"
                  type="text"
                  inputMode="numeric"
                  value={values.allowances}
                  onChange={(event) => update('allowances', maskMoneyInput(event.target.value))}
                  placeholder="Ex.: 50.000"
                />
              </DsField>

              <DsField label="Horas extra" htmlFor="payroll-overtime" optional hint="Valor das horas extra a pagar neste período.">
                <DsInput
                  id="payroll-overtime"
                  type="text"
                  inputMode="numeric"
                  value={values.overtime}
                  onChange={(event) => update('overtime', maskMoneyInput(event.target.value))}
                  placeholder="Ex.: 12.000"
                />
              </DsField>

              <DsField
                label="Ajuste avulso (opcional)"
                htmlFor="payroll-otherDeduction"
                optional
                error={errors.otherDeduction}
                hint="Só para um desconto extra neste mês (ex.: adiantamento). INSS, IRT, faltas e atrasos são automáticos."
              >
                <DsInput
                  id="payroll-otherDeduction"
                  type="text"
                  inputMode="numeric"
                  value={values.otherDeduction}
                  onChange={(event) =>
                    update('otherDeduction', maskMoneyInput(event.target.value))
                  }
                  placeholder="Ex.: 20.000"
                />
              </DsField>

              <DsField
                label="Motivo do ajuste"
                htmlFor="payroll-otherDeductionReason"
                optional
                error={errors.otherDeductionReason}
                hint="Obrigatório se houver ajuste avulso. Fica registado na folha."
              >
                <DsInput
                  id="payroll-otherDeductionReason"
                  type="text"
                  value={values.otherDeductionReason}
                  onChange={(event) => update('otherDeductionReason', event.target.value)}
                  placeholder="Ex.: Adiantamento de salário"
                />
              </DsField>

              <DsField label="Observações" htmlFor="payroll-notes" optional hint="Visível apenas para administradores de RH." className="md:col-span-2">
                <DsTextarea
                  id="payroll-notes"
                  value={values.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  rows={3}
                  placeholder="Horas extra, ajustes, notas internas, etc."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Resumo</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {summary.map((item) => (
                <div key={item.label} className="flex flex-col gap-1 rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
                  <span className="text-ds-micro font-bold text-ds-muted">{item.label}</span>
                  <strong className="text-ds-heading text-ds-ink tabular-nums">{formatMoney(item.value)}</strong>
                </div>
              ))}
              <div className="flex flex-col gap-1 rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-3.5 py-3">
                <span className="text-ds-micro font-bold text-ds-brand">Líquido a pagar</span>
                <strong className="text-ds-heading text-ds-brand-ink tabular-nums">{formatMoney(net)}</strong>
              </div>
            </div>

            {deductionBreakdown ? (
              <div className="mt-4 overflow-hidden rounded-ds-sm border border-ds-line">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ds-line-soft bg-ds-surface-muted px-4 py-2.5">
                  <div>
                    <p className="text-ds-label font-bold text-ds-ink">Descontos (detalhe)</p>
                    <p className="text-ds-xs text-ds-subtle">
                      INSS, IRT, faltas por dia e por hora, atrasos e outros descontos.
                    </p>
                  </div>
                  <span className="text-ds-label font-bold text-ds-danger-ink tabular-nums">
                    − {formatMoney(deductionBreakdown.total)}
                  </span>
                </div>
                <ul className="divide-y divide-ds-line-soft">
                  {deductionBreakdown.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="text-ds-label font-medium text-ds-ink">{item.label}</p>
                        <p className="mt-0.5 text-ds-xs text-ds-muted">{item.formulaOrBasis}</p>
                        {item.meta && (
                          <p className="mt-0.5 text-ds-xs text-ds-subtle">{item.meta}</p>
                        )}
                      </div>
                      <span
                        className={cn(
                          'shrink-0 text-ds-label font-semibold tabular-nums',
                          item.amount > 0 ? 'text-ds-danger-ink' : 'text-ds-subtle'
                        )}
                      >
                        {formatMoney(item.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between gap-3 border-t border-ds-line-strong bg-ds-surface-muted px-4 py-2.5">
                  <span className="text-ds-label font-bold text-ds-ink">Total de descontos</span>
                  <span className="text-ds-heading font-bold text-ds-danger-ink tabular-nums">
                    − {formatMoney(deductionBreakdown.total)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1 rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
                  <span className="text-ds-micro font-bold text-ds-muted">Descontos</span>
                  <strong className="text-ds-heading text-ds-ink tabular-nums">{formatMoney(deductions)}</strong>
                </div>
                <div className="flex flex-col gap-1 rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
                  <span className="text-ds-micro font-bold text-ds-muted">Faltas</span>
                  <strong className="text-ds-heading text-ds-ink tabular-nums">{formatMoney(absenceDeductions)}</strong>
                </div>
              </div>
            )}
            <p className="mt-2 text-ds-xs text-ds-subtle">AOA · salário base + subsídios + horas extra − descontos − faltas.</p>
          </section>
        </DsCardBody>

        <DsCardFooter className="flex flex-wrap items-center justify-end gap-2.5 bg-ds-surface-muted">
          <span className="mr-auto text-ds-xs text-ds-subtle">
            Os campos com <span className="text-ds-brand">*</span> são obrigatórios.
          </span>
          <DsButton variant="secondary" size="md" type="button" onClick={onCancel}>
            Cancelar
          </DsButton>
          <DsButton variant="primary" size="md" type="submit">
            <Check className="h-4 w-4" />
            {entry ? 'Guardar alterações' : 'Criar lançamento'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

export default function Payroll() {
  const {
    employees,
    payroll: entries,
    addPayrollEntry,
    updatePayrollEntry,
    deletePayrollEntry,
    generatePayroll,
    setPayrollStatus,
    payrollRules,
    attendance,
    shifts,
    shiftAssignments,
    settings,
  } = useHr();
  const [view, setView] = useState<'list' | 'form' | 'settings' | 'detail'>('list');
  const [origin, setOrigin] = useState<'list' | 'detail'>('list');
  const [editing, setEditing] = useState<PayrollEntry | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [periodFilter, setPeriodFilter] = useState(CURRENT_PERIOD);
  const [deleteTarget, setDeleteTarget] = useState<PayrollEntry | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [advanceTarget, setAdvanceTarget] = useState<{ entry: PayrollEntry; next: PayrollStatus } | null>(null);

  const selected = entries.find((entry) => entry.id === selectedId) ?? null;
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees]
  );
  const selectedEmployee = selected ? employeeById.get(selected.employeeId) ?? null : null;


  const periodEntries = useMemo(
    () => entries.filter((entry) => entry.period === periodFilter),
    [entries, periodFilter]
  );

  const visibleEntries = useMemo(() => {
    const query = search.trim().toLowerCase();

    return periodEntries.filter((entry) => {
      const matchesQuery =
        !query || entry.employee.toLowerCase().includes(query) || entry.role.toLowerCase().includes(query);
      const matchesStatus = !statusFilter || entry.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [periodEntries, search, statusFilter]);

  const selection = useTableSelection(visibleEntries, (entry) => entry.id);
  const bulkApprovable = selection.selectedItems.filter((entry) => entry.status === 'Rascunho');
  const bulkPayable = selection.selectedItems.filter((entry) => entry.status === 'Aprovado');
  const bulkDeletable = selection.selectedItems.filter((entry) => isPayrollEditable(entry.status));

  const bulkSetStatus = (targets: PayrollEntry[], status: PayrollStatus) => {
    if (targets.length === 0) {
      toast('Nenhum lançamento selecionado neste estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((entry) => {
      const result = setPayrollStatus(entry.id, status);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível alterar o estado.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} lançamento(s) ${status === 'Aprovado' ? 'aprovado(s)' : 'marcado(s) como pago'} (${formatPeriod(periodFilter)}).`
        : `${okCount} de ${targets.length} atualizado(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    const editable = targets.filter((entry) => isPayrollEditable(entry.status));
    let okCount = 0;
    let firstError = '';
    editable.forEach((entry) => {
      const result = deletePayrollEntry(entry.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o lançamento.';
    });
    const skipped = targets.length - editable.length;
    toast(
      skipped > 0 && okCount === 0
        ? 'Só lançamentos em rascunho podem ser eliminados.'
        : okCount === targets.length
          ? `${okCount} lançamento(s) eliminado(s).`
          : `${okCount} eliminado(s)${skipped > 0 ? `; ${skipped} ignorado(s) por não estar em rascunho` : ''}.${firstError ? ` ${firstError}` : ''}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(
    () => ({
      total: periodEntries.reduce((sum, entry) => sum + payrollNet(entry), 0),
      employees: periodEntries.length,
      settled: periodEntries.filter((entry) => entry.status === 'Pago').length,
      drafts: periodEntries.filter((entry) => entry.status === 'Rascunho').length,
    }),
    [periodEntries]
  );

  const openCreate = () => {
    setOrigin('list');
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (entry: PayrollEntry) => {
    if (!isPayrollEditable(entry.status)) {
      toast('Reabra o lançamento para edição antes de alterar.');
      return;
    }
    setOrigin(view === 'detail' ? 'detail' : 'list');
    setEditing(entry);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openDetail = (entry: PayrollEntry) => {
    setSelectedId(entry.id);
    setView('detail');
    window.scrollTo({ top: 0 });
  };

  const requestDelete = (entry: PayrollEntry) => {
    if (!isPayrollEditable(entry.status)) {
      toast('Reabra o lançamento para edição antes de eliminar.');
      return;
    }
    setDeleteTarget(entry);
  };

  const closeForm = () => {
    setEditing(null);
    setView(origin === 'detail' && selectedId !== null ? 'detail' : 'list');
  };

  const closeDetail = () => {
    setSelectedId(null);
    setView('list');
    window.scrollTo({ top: 0 });
  };

  const saveEntry = (values: FormValues, auto: AutoDeductions) => {
    const employee = employees.find((item) => item.id === values.employeeId);

    const draft: PayrollDraft = {
      employeeId: values.employeeId,
      period: values.period,
      employee: values.employee,
      role: employee?.role ?? editing?.role ?? '',
      department: employee?.department ?? editing?.department ?? '',
      salary: parseMoney(values.salary),
      allowances: parseMoney(values.allowances),
      // INSS, IRT, atrasos e ajuste avulso — sempre calculados pelas regras.
      deductions: auto.deductions,
      overtime: parseMoney(values.overtime),
      absenceDeductions: auto.absenceDeductions,
      status: editing?.status ?? 'Rascunho',
      notes: values.notes.trim(),
      calculation: auto.calculation,
    };

    const result = editing ? updatePayrollEntry(editing.id, draft) : addPayrollEntry(draft);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o lançamento.');
      return;
    }

    toast(editing ? 'Lançamento atualizado com sucesso.' : 'Lançamento criado com sucesso.');
    closeForm();
  };

  const runGeneration = () => {
    const result = generatePayroll(periodFilter);
    if (!result.ok) {
      toast(result.error ?? 'Não foi possível gerar a folha.');
      return;
    }

    toast(
      result.created > 0
        ? `${result.created} rascunho(s) gerados para ${formatPeriod(periodFilter)}.`
        : result.error ?? 'Nada a gerar neste período.'
    );
  };

  const advance = (entry: PayrollEntry) => {
    const next = nextPayrollStatus(entry.status);
    if (!next) return;
    setAdvanceTarget({ entry, next });
  };

  const confirmAdvance = () => {
    if (!advanceTarget) return;
    const { entry, next } = advanceTarget;
    const result = setPayrollStatus(entry.id, next);
    setAdvanceTarget(null);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível alterar o estado.');
      return;
    }

    const message =
      next === 'Aprovado'
        ? `${entry.employee} aprovado. ${formatMoney(payrollNet(entry))} AOA líquidos em ${formatPeriod(entry.period)}.`
        : `${entry.employee} marcado como pago (${formatMoney(payrollNet(entry))} AOA).`;

    toast(message, {
      description: `Estado: ${entry.status} → ${next}.`,
      action: canReopenPayroll(next)
        ? {
            label: 'Desfazer',
            onClick: () => {
              const undo = setPayrollStatus(entry.id, 'Rascunho');
              toast(
                undo.ok
                  ? `${entry.employee} voltou para Rascunho.`
                  : undo.error ?? 'Não foi possível desfazer.'
              );
            },
          }
        : undefined,
    });
  };

  const reopen = (entry: PayrollEntry) => {
    const result = setPayrollStatus(entry.id, 'Rascunho');
    if (!result.ok) {
      toast(result.error ?? 'Não foi possível reabrir o lançamento.');
      return;
    }
    toast(`${entry.employee} reaberto para edição.`);
    setOrigin(view === 'detail' ? 'detail' : 'list');
    setEditing({ ...entry, status: 'Rascunho', approvedAt: undefined, paidAt: undefined, lockedAt: undefined });
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const exportVisible = async () => {
    if (visibleEntries.length === 0) {
      toast('Não há lançamentos para exportar.');
      return;
    }

    try {
      const saved = await exportExcel({
        filename: `kima-folha-${periodFilter}-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: `Folha ${formatPeriod(periodFilter)}`,
        rows: visibleEntries,
        columns: [
          { header: 'Colaborador', width: 28, value: (entry) => entry.employee },
          { header: 'Cargo', width: 24, value: (entry) => entry.role },
          { header: 'Departamento', width: 22, value: (entry) => entry.department },
          { header: 'Período', width: 12, value: (entry) => entry.period },
          { header: 'Salário base (AOA)', width: 20, value: (entry) => entry.salary },
          { header: 'Subsídios (AOA)', width: 18, value: (entry) => entry.allowances },
          { header: 'Horas extra (AOA)', width: 18, value: (entry) => entry.overtime },
          { header: 'Descontos (AOA)', width: 18, value: (entry) => entry.deductions },
          { header: 'Faltas (AOA)', width: 16, value: (entry) => entry.absenceDeductions },
          { header: 'Líquido (AOA)', width: 18, value: (entry) => payrollNet(entry) },
          { header: 'Estado', width: 14, value: (entry) => entry.status },
        ],
      });

      if (saved) {
        toast(`Exportados ${visibleEntries.length} lançamento(s) para Excel.`);
      }
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : 'Não foi possível exportar a folha para Excel.'
      );
    }
  };

  const openReceipt = (entry: PayrollEntry) => {
    const opened = openPayrollReceipt(entry, {
      company: settings,
      logoUrl: mediaSrc(settings.logoUrl) ?? undefined,
      employee: employeeById.get(entry.employeeId) ?? null,
      attendance,
      shifts,
      shiftAssignments,
      payrollRules,
    });
    if (!opened) {
      toast('O navegador bloqueou a janela do recibo. Permita janelas emergentes para este site.');
    }
  };

  const openBankDocuments = async () => {
    const rows: BankLetterRow[] = periodEntries.map((entry) => ({
      name: entry.employee,
      iban: employeeById.get(entry.employeeId)?.iban ?? '',
      amount: bankAmountOf(entry),
    }));
    if (rows.length === 0) {
      toast('Não há pagamentos neste período para a carta ao banco.');
      return;
    }
    const missing = rows.filter((row) => !row.iban.trim()).length;
    const input = {
      period: periodFilter,
      valueDate: new Date().toISOString().slice(0, 10),
      rows,
    };
    const opened = openBankLetter(input, {
      company: settings,
      logoUrl: mediaSrc(settings.logoUrl) ?? undefined,
      payrollRules,
    });
    if (!opened) {
      toast('O navegador bloqueou a janela da carta. Permita janelas emergentes para este site.');
    }
    try {
      const saved = await exportBankPayrollExcel(input);
      if (saved) {
        toast(
          missing > 0
            ? `Carta aberta e Excel guardado. Atenção: ${missing} funcionário(s) sem IBAN na ficha.`
            : 'Carta ao banco aberta e Excel dos pagamentos guardado.'
        );
      }
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : 'A carta abriu, mas o Excel dos pagamentos não foi guardado.'
      );
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deletePayrollEntry(deleteTarget.id);
    toast(
      result.ok
        ? `Lançamento de ${deleteTarget.employee} eliminado.`
        : result.error ?? 'Não foi possível eliminar o lançamento.'
    );
    if (result.ok && deleteTarget.id === selectedId) {
      setSelectedId(null);
      setView('list');
    }
    setDeleteTarget(null);
  };

  const advanceLabel = (status: PayrollStatus) => STATUS_ACTION_LABEL[status];

  // Deep link: uma notificação abre diretamente o lançamento indicado.
  useEffect(() => {
    const id = consumeFocus('payroll');
    if (!id) return;
    if (entries.some((entry) => entry.id === id)) {
      setSelectedId(id);
      setView('detail');
    }
    // Só corre ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useListShortcuts({
    searchId: 'payroll-search',
    onNew: openCreate,
    enabled: view === 'list' && advanceTarget === null && deleteTarget === null && bulkDeleteOpen === false,
  });

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
  };

  const advanceDialog = (
    <DsDialog
      open={advanceTarget !== null}
      title={
        advanceTarget?.next === 'Aprovado' ? 'Aprovar lançamento' : 'Marcar como pago'
      }
      onClose={() => setAdvanceTarget(null)}
      description={
        advanceTarget ? (
          <>
            <strong className="text-ds-ink">{advanceTarget.entry.employee}</strong> ·{' '}
            {formatPeriod(advanceTarget.entry.period)}. O estado muda de{' '}
            <strong className="text-ds-ink">{advanceTarget.entry.status}</strong> para{' '}
            <strong className="text-ds-ink">{advanceTarget.next}</strong>.
          </>
        ) : null
      }
      footer={
        <>
          <DsButton variant="secondary" size="md" onClick={() => setAdvanceTarget(null)}>
            Cancelar
          </DsButton>
          <DsButton variant="primary" size="md" onClick={confirmAdvance}>
            {advanceTarget ? advanceLabel(advanceTarget.next) : 'Confirmar'}
          </DsButton>
        </>
      }
    >
      {advanceTarget && (
        <dl className="grid grid-cols-2 gap-3 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-3">
          <div>
            <dt className="text-ds-xs font-bold text-ds-muted">Valor líquido</dt>
            <dd className="mt-0.5 text-ds-label font-semibold text-ds-ink tabular-nums">
              {formatMoney(payrollNet(advanceTarget.entry))} AOA
            </dd>
          </div>
          <div>
            <dt className="text-ds-xs font-bold text-ds-muted">Departamento</dt>
            <dd className="mt-0.5 text-ds-label text-ds-ink">
              {advanceTarget.entry.department || '—'}
            </dd>
          </div>
          <p className="col-span-2 text-ds-xs text-ds-subtle">
            {advanceTarget.next === 'Aprovado'
              ? 'Ao aprovar, o recibo fica disponível para o colaborador.'
              : 'Ao marcar como pago, o lançamento fica fechado para edição direta.'}
          </p>
        </dl>
      )}
    </DsDialog>
  );

  const deleteDialog = (
    <DsDialog
      open={deleteTarget !== null}
      title="Eliminar lançamento"
      onClose={() => setDeleteTarget(null)}
      description={
        <>
          Tem a certeza de que quer eliminar o lançamento de{' '}
          <strong className="text-ds-ink">
            {deleteTarget?.employee} ({formatMoney(deleteTarget ? payrollNet(deleteTarget) : 0)} AOA)
          </strong>
          ? Esta ação não pode ser desfeita.
        </>
      }
      footer={
        <>
          <DsButton variant="secondary" size="md" onClick={() => setDeleteTarget(null)}>
            Cancelar
          </DsButton>
          <DsButton variant="danger" size="md" onClick={confirmDelete}>
            Eliminar
          </DsButton>
        </>
      }
    />
  );

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar lançamento' : 'Novo lançamento'}
          description={
            editing
              ? `Atualize o lançamento de ${editing.employee}.`
              : 'Indique o colaborador e as variáveis do período.'
          }
          onBack={closeForm}
        />
        <PayrollForm
          entry={editing}
          employees={employees}
          defaultPeriod={periodFilter}
          payrollRules={payrollRules}
          attendance={attendance}
          shifts={shifts}
          shiftAssignments={shiftAssignments}
          settings={settings}
          onSubmit={saveEntry}
          onCancel={closeForm}
        />
      </div>
    );
  }

  if (view === 'settings') {
    return <PayrollSettings onBack={() => setView('list')} />;
  }

  if (view === 'detail' && selected) {
    return (
      <>
        <PayrollDetail
          entry={selected}
          employee={selectedEmployee}
          onBack={closeDetail}
          onAdvance={() => advance(selected)}
          onReopen={() => reopen(selected)}
          onEdit={() => openEdit(selected)}
          onDelete={() => requestDelete(selected)}
        />
        {deleteDialog}
        {advanceDialog}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Folha de Pagamento"
        description="Gere a folha por período, aprove e marque como paga. Pagamentos podem ser reabertos para correção."
        actions={
          <>
            <DsButton variant="ghost" size="md" onClick={() => setView('settings')}>
              <Settings2 className="h-4 w-4" />
              Configurações
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={runGeneration}>
              <Wand2 className="h-4 w-4" />
              Gerar folha
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={openBankDocuments}>
              <Landmark className="h-4 w-4" />
              Carta ao banco
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo lançamento
            </DsButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Total líquido" value={formatMoney(stats.total)} icon={Banknote} tone="brand" hint="AOA · período selecionado" />
        <DsStatCard label="Colaboradores" value={String(stats.employees)} icon={CheckCircle2} tone="info" hint="na folha do período" />
        <DsStatCard label="Pagos" value={String(stats.settled)} icon={CheckCircle2} tone="success" hint="transferências concluídas" />
        <DsStatCard label="Rascunhos" value={String(stats.drafts)} icon={Clock} tone="warning" hint="a aguardar aprovação" />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              id="payroll-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por colaborador ou cargo… ( / )"
              aria-label="Buscar lançamentos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsInput
            type="month"
            value={periodFilter}
            onChange={(event) => setPeriodFilter(event.target.value || CURRENT_PERIOD)}
            aria-label="Período da folha"
            className="h-[34px] w-auto text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={PAYROLL_STATUSES.map((status) => ({ value: status, label: status }))}
            className="h-[34px] w-auto min-w-[170px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {periodEntries.length} {periodEntries.length === 1 ? 'lançamento' : 'lançamentos'}
          </span>
        </div>

        {visibleEntries.length > 0 ? (
          <>
            <DsBulkBar count={selection.count} onClear={selection.clear}>
              <DsButton
                variant="secondary"
                size="sm"
                disabled={bulkApprovable.length === 0}
                onClick={() => bulkSetStatus(bulkApprovable, 'Aprovado')}
              >
                <Check className="h-3.5 w-3.5" />
                Aprovar rascunhos
              </DsButton>
              <DsButton
                variant="secondary"
                size="sm"
                disabled={bulkPayable.length === 0}
                onClick={() => bulkSetStatus(bulkPayable, 'Pago')}
              >
                <Banknote className="h-3.5 w-3.5" />
                Marcar como pago
              </DsButton>
              <DsButton
                variant="danger"
                size="sm"
                disabled={bulkDeletable.length === 0}
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar rascunhos
              </DsButton>
            </DsBulkBar>

            <div
              className="hidden overflow-x-auto md:block"
              tabIndex={0}
              role="region"
              aria-label="Tabela de lançamentos da folha de pagamento"
            >
              <table className="w-full text-left" aria-label="Lançamentos da folha de pagamento">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todos os lançamentos"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Colaborador</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cargo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Salário base</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Subsídios</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Extra</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Descontos</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Faltas</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Líquido</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEntries.map((entry) => {
                    const editable = isPayrollEditable(entry.status);
                    const next = nextPayrollStatus(entry.status);
                    const entryEmployee = employeeById.get(entry.employeeId);

                    return (
                      <tr
                        key={entry.id}
                        onClick={() => openDetail(entry)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openDetail(entry);
                          }
                        }}
                        tabIndex={0}
                        aria-label={`Ver detalhes da folha de ${entry.employee}`}
                        className="cursor-pointer border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft focus-visible:bg-ds-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ds-brand"
                      >
                        <td className="w-10 px-3 py-2.5" onClick={(event) => event.stopPropagation()}>
                          <DsCheckbox
                            checked={selection.selectedIds.has(entry.id)}
                            onChange={() => selection.toggle(entry.id)}
                            ariaLabel={`Selecionar lançamento de ${entry.employee}`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="flex min-w-[200px] items-center gap-2.5">
                            <DsAvatar
                              name={entry.employee}
                              src={mediaSrc(entryEmployee?.photoUrl)}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-ds-label font-semibold text-ds-ink">{entry.employee}</p>
                              <p className="truncate text-ds-xs text-ds-muted">{entry.department}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-2.5 text-ds-label">{entry.role}</td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                          {formatMoney(entry.salary)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                          {formatMoney(entry.allowances)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                          {formatMoney(entry.overtime)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                          {formatMoney(entry.deductions)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                          {formatMoney(entry.absenceDeductions)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-label font-bold text-ds-ink tabular-nums">
                          {formatMoney(payrollNet(entry))}
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge tone={STATUS_TONE[entry.status]} dot>
                            {entry.status}
                          </DsBadge>
                        </td>
                        <td className="px-5 py-2.5">
                          <div
                            className="flex items-center justify-end gap-1"
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                          >
                            {next && (
                              <button
                                type="button"
                                onClick={() => advance(entry)}
                                aria-label={`${STATUS_ACTION_LABEL[entry.status]} — ${entry.employee}`}
                                title={STATUS_ACTION_LABEL[entry.status]}
                                className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-success-soft hover:text-ds-success-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                              >
                                {entry.status === 'Aprovado' ? (
                                  <Banknote className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openReceipt(entry)}
                              aria-label={`Gerar recibo de ${entry.employee}`}
                              title="Recibo"
                              className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                            </button>
                            {editable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(entry)}
                                  aria-label={`Editar lançamento de ${entry.employee}`}
                                  title="Editar"
                                  className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDelete(entry)}
                                  aria-label={`Eliminar lançamento de ${entry.employee}`}
                                  title="Eliminar"
                                  className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            {canReopenPayroll(entry.status) && (
                              <button
                                type="button"
                                onClick={() => reopen(entry)}
                                aria-label={`Reabrir lançamento de ${entry.employee} para edição`}
                                title="Reabrir para edição"
                                className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-warning-soft hover:text-ds-warning-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cartões para ecrãs pequenos. */}
            <div className="divide-y divide-ds-line-soft md:hidden">
              {visibleEntries.map((entry) => {
                const editable = isPayrollEditable(entry.status);
                const next = nextPayrollStatus(entry.status);
                const entryEmployee = employeeById.get(entry.employeeId);
                return (
                  <div key={entry.id} className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openDetail(entry)}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <DsAvatar name={entry.employee} src={mediaSrc(entryEmployee?.photoUrl)} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">{entry.employee}</p>
                          <DsBadge tone={STATUS_TONE[entry.status]} dot>
                            {entry.status}
                          </DsBadge>
                        </div>
                        <p className="mt-0.5 truncate text-ds-xs text-ds-muted">
                          {entry.role}
                          {entry.department ? ` · ${entry.department}` : ''}
                        </p>
                        <p className="mt-1 text-ds-label font-semibold text-ds-ink tabular-nums">
                          {formatMoney(payrollNet(entry))} AOA
                          <span className="ml-1 text-ds-xs font-normal text-ds-muted">líquido</span>
                        </p>
                      </div>
                    </button>
                    <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                      {next && (
                        <DsButton variant="primary" size="sm" onClick={() => advance(entry)}>
                          {entry.status === 'Aprovado' ? (
                            <Banknote className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          {STATUS_ACTION_LABEL[entry.status]}
                        </DsButton>
                      )}
                      <DsButton variant="secondary" size="sm" onClick={() => openDetail(entry)}>
                        Detalhes
                      </DsButton>
                      <DsButton variant="secondary" size="sm" onClick={() => openReceipt(entry)}>
                        <Receipt className="h-3.5 w-3.5" />
                        Recibo
                      </DsButton>
                      {editable && (
                        <>
                          <DsButton variant="secondary" size="sm" onClick={() => openEdit(entry)}>
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </DsButton>
                          <DsButton variant="danger" size="sm" onClick={() => requestDelete(entry)}>
                            <Trash2 className="h-3.5 w-3.5" />
                            Eliminar
                          </DsButton>
                        </>
                      )}
                      {canReopenPayroll(entry.status) && (
                        <DsButton variant="secondary" size="sm" onClick={() => reopen(entry)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reabrir
                        </DsButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleEntries.length} de {visibleEntries.length}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled
                  aria-label="Página anterior"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-line bg-ds-surface px-2 text-ds-sm font-semibold text-ds-body disabled:opacity-45"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-current="page"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-2 text-ds-sm font-semibold text-ds-brand-ink"
                >
                  1
                </button>
                <button
                  type="button"
                  disabled
                  aria-label="Página seguinte"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-line bg-ds-surface px-2 text-ds-sm font-semibold text-ds-body disabled:opacity-45"
                >
                  ›
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
              <Banknote className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum lançamento encontrado</h3>
            <p className="text-ds-label text-ds-muted">
              Gere a folha do período ou crie um lançamento manual.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <DsButton variant="secondary" onClick={clearFilters}>
                Limpar filtros
              </DsButton>
              <DsButton variant="primary" onClick={runGeneration}>
                <Wand2 className="h-4 w-4" />
                Gerar folha de {formatPeriod(periodFilter)}
              </DsButton>
            </div>
          </div>
        )}
      </DsCard>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar rascunhos"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{bulkDeletable.length}</strong> lançamento(s) em rascunho? Só
            rascunhos são eliminados. Esta ação não pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      {deleteDialog}
      {advanceDialog}
    </div>
  );
}
