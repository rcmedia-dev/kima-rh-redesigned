import { toast } from 'sonner';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import {
  AlertCircle,
  ArrowLeft,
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
  ShieldCheck,
  Trash2,
  Users,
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
import type {
  Employee,
  PayrollEntry,
  PayrollStatus,
  CompanySettings,
  AttendanceRecord,
  Shift,
  ShiftAssignment,
} from '../mockData';
import { exportExcel } from '../lib/excel';
import { formatPeriod } from '../lib/dates';
import { formatMoney, maskMoneyInput, parseMoney } from '../lib/money';
import { mediaSrc } from '../lib/media';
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
  DsButton,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsSelect,
  DsTextarea,
} from './ds';
import './employees-redesign.css';
import './payroll-redesign.css';

const STATUS_PILL: Record<PayrollStatus, string> = {
  Pago: 'ok',
  Aprovado: 'brand',
  Rascunho: 'warn',
};

const STATUS_COLOR: Record<PayrollStatus, string> = {
  Pago: '#6ee7b7',
  Aprovado: '#a78bfa',
  Rascunho: '#fbbf24',
};

const STATUS_BAR_GRADIENT: Record<PayrollStatus, string> = {
  Pago: 'linear-gradient(90deg, #6ee7b7, #10b981)',
  Aprovado: 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  Rascunho: 'linear-gradient(90deg, #fcd34d, #f59e0b)',
};

const STATUS_ACTION_LABEL: Record<PayrollStatus, string> = {
  Rascunho: 'Aprovar',
  Aprovado: 'Marcar como pago',
  Pago: 'Pago',
};

const AV_TONES = ['t-brand', 't-indigo', 't-mint', 't-info', 't-amber', 't-neutral'];

const avToneFor = (name: string) => {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  return AV_TONES[sum % AV_TONES.length];
};

const initials = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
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

type FormErrors = Partial<
  Record<'employee' | 'period' | 'salary' | 'otherDeduction' | 'otherDeductionReason', string>
>;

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
  const todayLabel = getTodayLabel();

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

  const employeeOk = Boolean(values.employeeId);
  const periodOk = Boolean(values.period);
  const salaryOk = salary > 0;
  const reasonOk = otherDeductionAmount <= 0 || values.otherDeductionReason.trim().length > 0;
  const readyOk = employeeOk && periodOk && salaryOk && reasonOk;

  const checklist = [
    { label: 'Colaborador escolhido', ok: employeeOk },
    { label: 'Período definido', ok: periodOk },
    { label: 'Salário base válido', ok: salaryOk },
    { label: entry ? 'Pronto para guardar' : 'Pronto para criar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'colaborador', ok: employeeOk },
    { label: 'período', ok: periodOk },
    { label: 'salário base', ok: salaryOk },
    ...(otherDeductionAmount > 0 ? [{ label: 'motivo do ajuste', ok: reasonOk }] : []),
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const submitLabel = entry ? 'Guardar alterações' : 'Criar lançamento';
  const currentStatus: PayrollStatus = entry?.status ?? 'Rascunho';
  const photo = mediaSrc(selectedEmployee?.photoUrl);

  return (
    <div className="emp-page payroll-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="payroll-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="payroll-form-title">
                {entry ? 'Editar lançamento' : 'Novo lançamento'}
              </h1>
              <p className="lead">
                {entry
                  ? `Atualize o lançamento de ${entry.employee} (${formatPeriod(entry.period)}).`
                  : 'Indique o colaborador e as variáveis do período. INSS, IRT, faltas e atrasos são calculados automaticamente.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="payroll-form" className="btn-primary">
                  <Check className="ic" />
                  {submitLabel}
                </button>
                <button type="button" className="btn-ghost" onClick={onCancel}>
                  <ArrowLeft className="ic" />
                  Cancelar
                </button>
              </div>
            </div>

            <div className="queue progress" aria-label="Progresso do formulário">
              <div className="queue-head">
                <span className="queue-title">Progresso do lançamento</span>
                <span className="live amber">
                  <i />
                  Em edição
                </span>
              </div>
              <div className="queue-total">
                <b>{progress}%</b>
                <span>campos obrigatórios preenchidos</span>
              </div>
              <div className="queue-bar" aria-hidden="true">
                <i style={{ width: `${progress}%` }} />
              </div>
              <div className="queue-foot">
                <span>{progressNote}</span>
              </div>
            </div>
          </div>
        </section>

        <form id="payroll-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <Banknote className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Lançamento</h2>
                    <p className="sec-sub">Colaborador, período, remuneração e ajustes avulsos</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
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
                        options={employees.map((employee) => ({
                          value: employee.id,
                          label: employee.name,
                        }))}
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
                      <div className="money">
                        <DsInput
                          id="payroll-salary"
                          type="text"
                          inputMode="numeric"
                          value={values.salary}
                          onChange={(event) => update('salary', maskMoneyInput(event.target.value))}
                          invalid={Boolean(errors.salary)}
                          placeholder="Ex.: 480.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Subsídios"
                      htmlFor="payroll-allowances"
                      optional
                      hint="Transporte, alimentação, função, etc."
                    >
                      <div className="money">
                        <DsInput
                          id="payroll-allowances"
                          type="text"
                          inputMode="numeric"
                          value={values.allowances}
                          onChange={(event) =>
                            update('allowances', maskMoneyInput(event.target.value))
                          }
                          placeholder="Ex.: 50.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Horas extra"
                      htmlFor="payroll-overtime"
                      optional
                      hint="Valor das horas extra a pagar neste período."
                    >
                      <div className="money">
                        <DsInput
                          id="payroll-overtime"
                          type="text"
                          inputMode="numeric"
                          value={values.overtime}
                          onChange={(event) =>
                            update('overtime', maskMoneyInput(event.target.value))
                          }
                          placeholder="Ex.: 12.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Ajuste avulso (opcional)"
                      htmlFor="payroll-otherDeduction"
                      optional
                      error={errors.otherDeduction}
                      hint="Só para um desconto extra neste mês (ex.: adiantamento). INSS, IRT, faltas e atrasos são automáticos."
                    >
                      <div className="money">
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
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Motivo do ajuste"
                      htmlFor="payroll-otherDeductionReason"
                      optional={otherDeductionAmount <= 0}
                      required={otherDeductionAmount > 0}
                      error={errors.otherDeductionReason}
                      hint="Obrigatório se houver ajuste avulso. Fica registado na folha."
                      className="span-2"
                    >
                      <DsInput
                        id="payroll-otherDeductionReason"
                        type="text"
                        value={values.otherDeductionReason}
                        onChange={(event) => update('otherDeductionReason', event.target.value)}
                        invalid={Boolean(errors.otherDeductionReason)}
                        placeholder="Ex.: Adiantamento de salário"
                      />
                    </DsField>

                    <DsField
                      label="Observações"
                      htmlFor="payroll-notes"
                      optional
                      hint="Visível apenas para administradores de RH."
                      className="span-2"
                    >
                      <DsTextarea
                        id="payroll-notes"
                        value={values.notes}
                        onChange={(event) => update('notes', event.target.value)}
                        rows={3}
                        placeholder="Horas extra, ajustes, notas internas, etc."
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info" aria-hidden="true">
                    <Receipt className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Resumo e descontos</h2>
                    <p className="sec-sub">
                      Detalhe apurado automaticamente pelas regras e registos de frequência
                    </p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="summary-strip">
                    {summary.map((item) => (
                      <div key={item.label} className="sum-box">
                        <span>{item.label}</span>
                        <strong>{formatMoney(item.value)}</strong>
                      </div>
                    ))}
                    <div className="sum-box net">
                      <span>Líquido a pagar</span>
                      <strong>{formatMoney(net)}</strong>
                    </div>
                  </div>

                  {deductionBreakdown ? (
                    <div className="ded-card">
                      <div className="ded-head">
                        <div>
                          <strong>Descontos (detalhe)</strong>
                          <p>
                            INSS, IRT, faltas por dia e por hora, atrasos e outros descontos.
                          </p>
                        </div>
                        <span className="ded-total-val">
                          − {formatMoney(deductionBreakdown.total)} AOA
                        </span>
                      </div>
                      <ul className="ded-list">
                        {deductionBreakdown.items.map((item) => (
                          <li key={item.id} className="ded-item">
                            <div className="min-w-0">
                              <p className="title">{item.label}</p>
                              <p className="formula">{item.formulaOrBasis}</p>
                              {item.meta && <p className="meta">{item.meta}</p>}
                            </div>
                            <span className={`ded-amt${item.amount > 0 ? '' : ' zero'}`}>
                              {formatMoney(item.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <div className="ded-foot">
                        <span>Total de descontos</span>
                        <span className="ded-total-val">
                          − {formatMoney(deductionBreakdown.total)} AOA
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="summary-strip" style={{ marginTop: 14, gridTemplateColumns: 'repeat(2, 1fr)' }}>
                      <div className="sum-box">
                        <span>Descontos</span>
                        <strong>{formatMoney(deductions)}</strong>
                      </div>
                      <div className="sum-box">
                        <span>Faltas</span>
                        <strong>{formatMoney(absenceDeductions)}</strong>
                      </div>
                    </div>
                  )}

                  <p className="formula-hint">
                    AOA · salário base + subsídios + horas extra − descontos − faltas.
                  </p>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="payroll-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="payroll-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Resumo do lançamento no período</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    {photo ? (
                      <img className="av av-xl av-img" src={photo} alt="" />
                    ) : (
                      <span
                        className={`av av-xl ${avToneFor(values.employee || 'K')}`}
                        aria-hidden="true"
                      >
                        {initials(values.employee)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="side-name">
                        {values.employee || 'Selecionar colaborador'}
                      </p>
                      <p className="side-meta">
                        {selectedEmployee?.role || entry?.role || 'Sem cargo'}
                        {selectedEmployee?.department || entry?.department
                          ? ` · ${selectedEmployee?.department || entry?.department}`
                          : ''}
                      </p>
                      <div className="side-chips">
                        <span className="chip brand">{formatPeriod(values.period)}</span>
                        <span className={`pill ${STATUS_PILL[currentStatus]}`}>
                          <i />
                          {currentStatus}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Salário base</span>
                      <b>{formatMoney(salary)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Subsídios</span>
                      <b>{formatMoney(allowances)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Horas extra</span>
                      <b>{formatMoney(overtime)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Descontos</span>
                      <b>− {formatMoney(deductions)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Faltas</span>
                      <b>− {formatMoney(absenceDeductions)} AOA</b>
                    </div>
                    <div className="mrow total">
                      <span>Líquido a pagar</span>
                      <b className="num">
                        {formatMoney(net)} <small>AOA</small>
                      </b>
                    </div>
                  </div>

                  <div className="checklist">
                    {checklist.map((item) => (
                      <div key={item.label} className={`chk${item.ok ? '' : ' todo'}`}>
                        <span className="ok">
                          {item.ok ? <Check className="ic" /> : <AlertCircle className="ic" />}
                        </span>
                        {item.label}
                      </div>
                    ))}
                  </div>

                  <div className="side-acts">
                    <button type="submit" className="btn-solid">
                      <Check className="ic" />
                      {submitLabel}
                    </button>
                    <button type="button" className="btn-line full" onClick={onCancel}>
                      Cancelar
                    </button>
                  </div>
                  <p className="side-note">
                    Os campos com <span className="req">*</span> são obrigatórios.
                  </p>
                </div>
              </section>

              <div className="decision-note">
                <span className="dn-ico" aria-hidden="true">
                  <ShieldCheck className="ic" />
                </span>
                <div>
                  <strong>
                    Apuramento pelas regras em vigor
                    {resolved ? ` (v${resolved.globalVersion.version})` : ''}
                  </strong>
                  <p>
                    INSS, IRT, faltas e atrasos são recalculados automaticamente sempre que altera
                    os valores ou o colaborador.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </form>
      </div>
    </div>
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
  const [nameSort, setNameSort] = useState<'none' | 'az' | 'za'>('none');
  const [periodFilter, setPeriodFilter] = useState(CURRENT_PERIOD);
  const [deleteTarget, setDeleteTarget] = useState<PayrollEntry | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [advanceTarget, setAdvanceTarget] = useState<{
    entry: PayrollEntry;
    next: PayrollStatus;
  } | null>(null);

  const todayLabel = getTodayLabel();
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

    const filtered = periodEntries.filter((entry) => {
      const matchesQuery =
        !query ||
        entry.employee.toLowerCase().includes(query) ||
        entry.role.toLowerCase().includes(query);
      const matchesStatus = !statusFilter || entry.status === statusFilter;

      return matchesQuery && matchesStatus;
    });

    if (nameSort === 'none') return filtered;
    return [...filtered].sort((a, b) =>
      nameSort === 'az'
        ? a.employee.localeCompare(b.employee, 'pt', { sensitivity: 'base' })
        : b.employee.localeCompare(a.employee, 'pt', { sensitivity: 'base' }),
    );
  }, [periodEntries, search, statusFilter, nameSort]);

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

  const stats = useMemo(() => {
    const byStatus: { status: PayrollStatus; count: number; total: number }[] = [
      'Pago',
      'Aprovado',
      'Rascunho',
    ].map((status) => {
      const group = periodEntries.filter((entry) => entry.status === status);
      return {
        status: status as PayrollStatus,
        count: group.length,
        total: group.reduce((sum, entry) => sum + payrollNet(entry), 0),
      };
    });

    return {
      total: periodEntries.reduce((sum, entry) => sum + payrollNet(entry), 0),
      employees: periodEntries.length,
      settled: periodEntries.filter((entry) => entry.status === 'Pago').length,
      approved: periodEntries.filter((entry) => entry.status === 'Aprovado').length,
      drafts: periodEntries.filter((entry) => entry.status === 'Rascunho').length,
      byStatus,
    };
  }, [periodEntries]);

  const lead =
    stats.employees === 0
      ? `Ainda não há lançamentos em ${formatPeriod(periodFilter)}. Gere a folha do período ou crie um lançamento manual.`
      : `${stats.employees} ${stats.employees === 1 ? 'lançamento' : 'lançamentos'} em ${formatPeriod(periodFilter)}: ${stats.settled} ${
          stats.settled === 1 ? 'pago' : 'pagos'
        }, ${stats.approved} ${stats.approved === 1 ? 'aprovado' : 'aprovados'} e ${stats.drafts} em rascunho. Total líquido de ${formatMoney(stats.total)} AOA.`;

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
    setEditing({
      ...entry,
      status: 'Rascunho',
      approvedAt: undefined,
      paidAt: undefined,
      lockedAt: undefined,
    });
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
      toast(
        'O navegador bloqueou a janela do recibo. Permita janelas emergentes para este site.'
      );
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
    enabled:
      view === 'list' &&
      advanceTarget === null &&
      deleteTarget === null &&
      bulkDeleteOpen === false,
  });

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
  };

  const advanceDialog = (
    <DsDialog
      open={advanceTarget !== null}
      title={advanceTarget?.next === 'Aprovado' ? 'Aprovar lançamento' : 'Marcar como pago'}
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
            {deleteTarget?.employee} (
            {formatMoney(deleteTarget ? payrollNet(deleteTarget) : 0)} AOA)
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

  const maxStatusCount = Math.max(1, ...stats.byStatus.map((item) => item.count));

  return (
    <div className="emp-page payroll-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="payroll-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="payroll-hero-title">Folha de Pagamento</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo lançamento
                </button>
                <button type="button" className="btn-ghost" onClick={runGeneration}>
                  <Wand2 className="ic" />
                  Gerar folha
                </button>
                <button type="button" className="btn-ghost" onClick={openBankDocuments}>
                  <Landmark className="ic" />
                  Carta ao banco
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar
                </button>
                <button type="button" className="btn-ghost" onClick={() => setView('settings')}>
                  <Settings2 className="ic" />
                  Configurações
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Estado do período">
              <div className="queue-head">
                <span className="queue-title">Estado · {formatPeriod(periodFilter)}</span>
                <span className={`live${stats.drafts > 0 ? ' amber' : ''}`}>
                  <i />
                  {stats.drafts > 0 ? `${stats.drafts} rascunho(s)` : 'Em dia'}
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.employees}</b>
                <span>{stats.employees === 1 ? 'lançamento' : 'lançamentos'}</span>
              </div>
              {stats.employees > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {stats.byStatus.map((item) =>
                    item.count > 0 ? (
                      <i
                        key={item.status}
                        style={{
                          width: `${(item.count / stats.employees) * 100}%`,
                          background: STATUS_COLOR[item.status],
                        }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <div className="queue-foot">
                {stats.byStatus.map((item) => (
                  <span key={item.status}>
                    <i style={{ background: STATUS_COLOR[item.status] }} />
                    {item.status} {item.count}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo da folha de pagamento">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Banknote className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Total líquido</p>
              <p className="value sm">
                {formatMoney(stats.total)} <span className="unit">AOA</span>
              </p>
              <p className="hint">{formatPeriod(periodFilter)}</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Colaboradores</p>
              <p className="value">{stats.employees}</p>
              <p className="hint">na folha do período</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <CheckCircle2 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pagos</p>
              <p className="value">{stats.settled}</p>
              <p className="hint">transferências concluídas</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Rascunhos</p>
              <p className="value">{stats.drafts}</p>
              <p className="hint">a aguardar aprovação</p>
            </div>
          </div>
        </section>

        {/* Lançamentos */}
        <section
          className="card"
          id="payroll-catalog"
          aria-labelledby="payroll-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="payroll-cat-title">
                Lançamentos de {formatPeriod(periodFilter)}
              </h2>
              <p className="card-sub">
                Gere a folha por período, aprove e marque como paga. Pagamentos podem ser reabertos
                para correção.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo lançamento
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                id="payroll-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por colaborador ou cargo… ( / )"
                aria-label="Buscar lançamentos"
              />
            </label>
            <input
              type="month"
              className="month-input"
              value={periodFilter}
              onChange={(event) => setPeriodFilter(event.target.value || CURRENT_PERIOD)}
              aria-label="Período da folha"
            />
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos os estados</option>
              {PAYROLL_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={nameSort}
              onChange={(event) => setNameSort(event.target.value as 'none' | 'az' | 'za')}
              aria-label="Ordenar por nome"
            >
              <option value="none">Ordem atual</option>
              <option value="az">Nome (A–Z)</option>
              <option value="za">Nome (Z–A)</option>
            </select>
            <span className="tbl-count">
              {visibleEntries.length}{' '}
              {visibleEntries.length === 1 ? 'lançamento' : 'lançamentos'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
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
            </div>
          )}

          {visibleEntries.length > 0 ? (
            <>
              <div
                className="tbl-wrap"
                tabIndex={0}
                role="region"
                aria-label="Tabela de lançamentos da folha de pagamento"
              >
                <table className="tbl" aria-label="Lançamentos da folha de pagamento">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os lançamentos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Colaborador</th>
                      <th scope="col">Cargo</th>
                      <th scope="col" className="r">
                        Salário base
                      </th>
                      <th scope="col" className="r">
                        Subsídios
                      </th>
                      <th scope="col" className="r">
                        Extra
                      </th>
                      <th scope="col" className="r">
                        Descontos
                      </th>
                      <th scope="col" className="r">
                        Faltas
                      </th>
                      <th scope="col" className="r">
                        Líquido
                      </th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.map((entry) => {
                      const editable = isPayrollEditable(entry.status);
                      const next = nextPayrollStatus(entry.status);
                      const entryEmployee = employeeById.get(entry.employeeId);
                      const photo = mediaSrc(entryEmployee?.photoUrl);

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
                          className="is-clickable"
                        >
                          <td onClick={(event) => event.stopPropagation()}>
                            <DsCheckbox
                              checked={selection.selectedIds.has(entry.id)}
                              onChange={() => selection.toggle(entry.id)}
                              ariaLabel={`Selecionar lançamento de ${entry.employee}`}
                              className="emp-check"
                            />
                          </td>
                          <td>
                            <div className="who">
                              {photo ? (
                                <img className="av av-img" src={photo} alt="" />
                              ) : (
                                <span
                                  className={`av ${avToneFor(entry.employee)}`}
                                  aria-hidden="true"
                                >
                                  {initials(entry.employee)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <strong>{entry.employee}</strong>
                                <span>{entry.department || '—'}</span>
                              </div>
                            </div>
                          </td>
                          <td className="role">{entry.role || '—'}</td>
                          <td className="r num-cell">{formatMoney(entry.salary)}</td>
                          <td className="r num-cell">{formatMoney(entry.allowances)}</td>
                          <td className="r num-cell">{formatMoney(entry.overtime)}</td>
                          <td className="r num-cell">{formatMoney(entry.deductions)}</td>
                          <td className="r num-cell">{formatMoney(entry.absenceDeductions)}</td>
                          <td className="r net-cell">{formatMoney(payrollNet(entry))}</td>
                          <td>
                            <span className={`pill ${STATUS_PILL[entry.status]}`}>
                              <i />
                              {entry.status}
                            </span>
                          </td>
                          <td>
                            <div
                              className="row-actions"
                              onClick={(event) => event.stopPropagation()}
                              onKeyDown={(event) => event.stopPropagation()}
                            >
                              {next && (
                                <button
                                  type="button"
                                  className="ico-act ok"
                                  onClick={() => advance(entry)}
                                  aria-label={`${STATUS_ACTION_LABEL[entry.status]} — ${entry.employee}`}
                                  title={STATUS_ACTION_LABEL[entry.status]}
                                >
                                  {entry.status === 'Aprovado' ? (
                                    <Banknote className="ic" />
                                  ) : (
                                    <Check className="ic" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openReceipt(entry)}
                                aria-label={`Gerar recibo de ${entry.employee}`}
                                title="Recibo"
                              >
                                <Receipt className="ic" />
                              </button>
                              {editable && (
                                <>
                                  <button
                                    type="button"
                                    className="ico-act"
                                    onClick={() => openEdit(entry)}
                                    aria-label={`Editar lançamento de ${entry.employee}`}
                                    title="Editar"
                                  >
                                    <Pencil className="ic" />
                                  </button>
                                  <button
                                    type="button"
                                    className="ico-act danger"
                                    onClick={() => requestDelete(entry)}
                                    aria-label={`Eliminar lançamento de ${entry.employee}`}
                                    title="Eliminar"
                                  >
                                    <Trash2 className="ic" />
                                  </button>
                                </>
                              )}
                              {canReopenPayroll(entry.status) && (
                                <button
                                  type="button"
                                  className="ico-act warn"
                                  onClick={() => reopen(entry)}
                                  aria-label={`Reabrir lançamento de ${entry.employee} para edição`}
                                  title="Reabrir para edição"
                                >
                                  <RotateCcw className="ic" />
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
              <div className="m-cards" aria-label="Lançamentos da folha de pagamento">
                {visibleEntries.map((entry) => {
                  const editable = isPayrollEditable(entry.status);
                  const next = nextPayrollStatus(entry.status);
                  const entryEmployee = employeeById.get(entry.employeeId);
                  const photo = mediaSrc(entryEmployee?.photoUrl);

                  return (
                    <div key={entry.id} className="m-item">
                      <button
                        type="button"
                        onClick={() => openDetail(entry)}
                        className="m-item-btn"
                      >
                        <div className="m-top">
                          {photo ? (
                            <img className="av av-img" src={photo} alt="" />
                          ) : (
                            <span
                              className={`av ${avToneFor(entry.employee)}`}
                              aria-hidden="true"
                            >
                              {initials(entry.employee)}
                            </span>
                          )}
                          <div className="m-id">
                            <div className="m-name">
                              <strong>{entry.employee}</strong>
                              <span className={`pill ${STATUS_PILL[entry.status]}`}>
                                <i />
                                {entry.status}
                              </span>
                            </div>
                            <p className="m-meta">
                              {entry.role}
                              {entry.department ? ` · ${entry.department}` : ''}
                            </p>
                            <p className="m-net">
                              {formatMoney(payrollNet(entry))} AOA <span>líquido</span>
                            </p>
                          </div>
                        </div>
                      </button>
                      <div className="m-acts">
                        {next && (
                          <button
                            type="button"
                            className="btn-line sm"
                            onClick={() => advance(entry)}
                          >
                            {entry.status === 'Aprovado' ? (
                              <Banknote className="ic" />
                            ) : (
                              <Check className="ic" />
                            )}
                            {STATUS_ACTION_LABEL[entry.status]}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openDetail(entry)}
                        >
                          Detalhes
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openReceipt(entry)}
                        >
                          <Receipt className="ic" />
                          Recibo
                        </button>
                        {editable && (
                          <>
                            <button
                              type="button"
                              className="btn-line sm"
                              onClick={() => openEdit(entry)}
                            >
                              <Pencil className="ic" />
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn-line sm"
                              onClick={() => requestDelete(entry)}
                            >
                              <Trash2 className="ic" />
                              Eliminar
                            </button>
                          </>
                        )}
                        {canReopenPayroll(entry.status) && (
                          <button
                            type="button"
                            className="btn-line sm"
                            onClick={() => reopen(entry)}
                          >
                            <RotateCcw className="ic" />
                            Reabrir
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="tbl-foot">
                <span>
                  Mostrando 1–{visibleEntries.length} de {visibleEntries.length}
                </span>
                <div className="pager">
                  <button type="button" className="pg" disabled aria-label="Página anterior">
                    ‹
                  </button>
                  <button type="button" className="pg" aria-current="page">
                    1
                  </button>
                  <button type="button" className="pg" disabled aria-label="Página seguinte">
                    ›
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="emp-empty">
              <span className="emp-empty-ico">
                <Banknote className="ic" />
              </span>
              <h3>Nenhum lançamento encontrado</h3>
              <p>Gere a folha do período ou crie um lançamento manual.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={runGeneration}>
                  <Wand2 className="ic" />
                  Gerar folha de {formatPeriod(periodFilter)}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Resumo por estado + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="payroll-status-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="payroll-status-title">
                  Resumo por estado
                </h2>
                <p className="card-sub">
                  Totais líquidos e volume de lançamentos em {formatPeriod(periodFilter)}
                </p>
              </div>
              <button type="button" className="link-btn" onClick={() => setView('settings')}>
                Configurações
              </button>
            </div>
            <div className="card-body">
              {stats.byStatus.map((item) => (
                <div key={item.status} className="dep">
                  <div className="dep-top">
                    <span className={`pill ${STATUS_PILL[item.status]}`}>
                      <i />
                      {item.status}
                    </span>
                    <span className="dep-count">
                      {item.count} {item.count === 1 ? 'lançamento' : 'lançamentos'}
                    </span>
                    <span className="dep-val num">{formatMoney(item.total)} AOA</span>
                  </div>
                  <div className="dep-bar">
                    <i
                      style={{
                        width: `${stats.employees > 0 ? (item.count / maxStatusCount) * 100 : 0}%`,
                        background: STATUS_BAR_GRADIENT[item.status],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="payroll-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="payroll-actions-title">
                    Ações rápidas
                  </h2>
                  <p className="card-sub">O que costumas fazer nesta área</p>
                </div>
              </div>
              <div className="card-body">
                <div className="actions">
                  <button type="button" className="action" onClick={openCreate}>
                    <span className="action-ico tint-brand">
                      <Plus className="ic" />
                    </span>
                    <span className="action-label">Novo lançamento</span>
                  </button>
                  <button type="button" className="action" onClick={runGeneration}>
                    <span className="action-ico tint-info">
                      <Wand2 className="ic" />
                    </span>
                    <span className="action-label">Gerar folha</span>
                  </button>
                  <button type="button" className="action" onClick={openBankDocuments}>
                    <span className="action-ico tint-mint">
                      <Landmark className="ic" />
                    </span>
                    <span className="action-label">Carta ao banco</span>
                  </button>
                  <button type="button" className="action" onClick={() => setView('settings')}>
                    <span className="action-ico tint-amber">
                      <Settings2 className="ic" />
                    </span>
                    <span className="action-label">Configurações</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Cálculo automático de impostos e frequência</strong>
                <p>
                  INSS, IRT, faltas e atrasos são apurados com base nas regras publicadas e nos
                  registos de frequência do período selecionado.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar rascunhos"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{bulkDeletable.length}</strong> lançamento(s)
            em rascunho? Só rascunhos são eliminados. Esta ação não pode ser desfeita.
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
