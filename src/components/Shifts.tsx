import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CalendarCheck2,
  CalendarOff,
  Check,
  Clock,
  Download,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  COMPANY_WIDE_DEPARTMENT,
  SHIFT_DAYS,
  SHIFT_TIMES,
  shiftDefaults,
} from '../mockData';
import type { Employee, Shift } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateShort, weekdayLabel } from '../lib/dates';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import {
  isCompanyWideShift,
  shiftHours,
  shiftRequiredHeadcount,
  shiftScopeEmployees,
} from '../lib/shifts';
import { DsBulkBar, DsBulkConfirmDialog, useTableSelection } from './tableBulk';
import {
  DsBadge,
  DsButton,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsSelect,
  DsTextarea,
} from './ds';
import './employees-redesign.css';
import './shifts-redesign.css';

const SHIFT_OPTIONS: Shift['shift'][] = ['Manhã', 'Tarde', 'Noite'];

const SHIFT_CHIP: Record<Shift['shift'], string> = {
  Manhã: 'amber',
  Tarde: 'brand',
  Noite: 'info',
};

const SHIFT_ICO: Record<Shift['shift'], string> = {
  Manhã: 'tint-amber',
  Tarde: 'tint-brand',
  Noite: 'tint-info',
};

const SHIFT_BAR_COLOR: Record<Shift['shift'], string> = {
  Manhã: '#fbbf24',
  Tarde: '#a78bfa',
  Noite: '#7dd3fc',
};

const SHIFT_BAR_GRADIENT: Record<Shift['shift'], string> = {
  Manhã: 'linear-gradient(90deg, #fcd34d, #f59e0b)',
  Tarde: 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  Noite: 'linear-gradient(90deg, #7dd3fc, #38bdf8)',
};

const DEPT_TONES: Record<string, string> = {
  Engenharia: 'd-brand',
  Marketing: 'd-mint',
  Vendas: 'd-amber',
  RH: 'd-indigo',
  Design: 'd-any',
};

const deptTone = (department: string) =>
  department === COMPANY_WIDE_DEPARTMENT ? 'd-info' : DEPT_TONES[department] ?? 'd-any';

const today = () => new Date().toISOString().slice(0, 10);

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
  name: string;
  department: string;
  coverage: 'count' | 'company';
  shift: Shift['shift'];
  days: string[];
  employeeIds: string[];
  notes: string;
  active: boolean;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  toleranceMinutes: string;
  requiredHeadcount: string;
}

type FormErrors = Partial<
  Record<'name' | 'department' | 'days' | 'startTime' | 'endTime' | 'requiredHeadcount', string>
>;

const toFormValues = (shift: Shift | null, employees: Employee[]): FormValues => {
  const defaults = shiftDefaults(shift?.shift ?? 'Manhã');
  const activeEmployees = employees.filter((employee) => employee.status === 'Ativo');
  const companyWide = shift ? isCompanyWideShift(shift) : true;

  return {
    name: shift?.name ?? 'Escala Normal',
    department: shift?.department ?? COMPANY_WIDE_DEPARTMENT,
    coverage: companyWide ? 'company' : 'count',
    shift: shift?.shift ?? 'Manhã',
    days: shift?.days ?? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    employeeIds: shift?.employeeIds ?? activeEmployees.map((employee) => employee.id),
    notes: shift?.notes ?? '',
    active: shift ? shift.status === 'Ativa' : true,
    startTime: shift?.startTime ?? defaults.startTime,
    endTime: shift?.endTime ?? defaults.endTime,
    breakMinutes: String(shift?.breakMinutes ?? defaults.breakMinutes),
    toleranceMinutes: String(shift?.toleranceMinutes ?? defaults.toleranceMinutes),
    requiredHeadcount: String(
      shift?.requiredHeadcount ?? Math.max(1, activeEmployees.length)
    ),
  };
};

interface ShiftFormProps {
  shift: Shift | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function ShiftForm({ shift, onSubmit, onCancel }: ShiftFormProps) {
  const { employees, departments } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(shift, employees));
  const [errors, setErrors] = useState<FormErrors>({});
  const todayLabel = getTodayLabel();

  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.status === 'Ativo'),
    [employees]
  );
  const companyWide = values.coverage === 'company';
  const teamCount = activeEmployees.filter(
    (employee) => employee.department === values.department
  ).length;
  const hours = shiftHours({
    startTime: values.startTime,
    endTime: values.endTime,
    breakMinutes: Math.max(0, Number(values.breakMinutes) || 0),
    days: values.days,
  });
  const formatHours = (value: number) => Number(value.toFixed(2)).toString();
  const departmentOptions = [
    { value: COMPANY_WIDE_DEPARTMENT, label: COMPANY_WIDE_DEPARTMENT },
    ...departments
      .filter((department) => department.name !== COMPANY_WIDE_DEPARTMENT)
      .map((department) => ({ value: department.name, label: department.name })),
  ];
  const teamOptions = departmentOptions.filter(
    (option) => option.value !== COMPANY_WIDE_DEPARTMENT
  );

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const changeDepartment = (value: string) => {
    const company = value === COMPANY_WIDE_DEPARTMENT;
    const teamIds = company
      ? activeEmployees.map((employee) => employee.id)
      : activeEmployees
          .filter((employee) => employee.department === value)
          .map((employee) => employee.id);

    setValues((prev) => ({
      ...prev,
      department: value,
      coverage: company ? 'company' : 'count',
      employeeIds: teamIds,
      requiredHeadcount: company
        ? String(Math.max(1, activeEmployees.length))
        : prev.requiredHeadcount,
    }));
  };

  const changeCoverage = (next: 'count' | 'company') => {
    if (next === 'company') {
      setValues((prev) => ({
        ...prev,
        coverage: 'company',
        department: COMPANY_WIDE_DEPARTMENT,
        employeeIds: activeEmployees.map((employee) => employee.id),
        requiredHeadcount: String(Math.max(1, activeEmployees.length)),
      }));
      return;
    }

    setValues((prev) => ({
      ...prev,
      coverage: 'count',
      department: prev.department === COMPANY_WIDE_DEPARTMENT ? '' : prev.department,
      employeeIds:
        prev.department === COMPANY_WIDE_DEPARTMENT ? [] : prev.employeeIds,
    }));
  };

  const changeShift = (next: Shift['shift']) => {
    const defaults = shiftDefaults(next);
    setValues((prev) => ({
      ...prev,
      shift: next,
      startTime: defaults.startTime,
      endTime: defaults.endTime,
    }));
  };

  const toggleDay = (day: string) => {
    setValues((prev) => ({
      ...prev,
      days: prev.days.includes(day)
        ? prev.days.filter((item) => item !== day)
        : [...prev.days, day],
    }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.name.trim().length < 3) next.name = 'Indique o nome da escala.';
    if (!companyWide && !values.department) {
      next.department = 'Selecione um departamento ou escolha «Toda a empresa».';
    }
    if (values.days.length === 0) next.days = 'Selecione pelo menos um dia de trabalho.';
    if (!values.startTime) next.startTime = 'Indique a hora de início.';
    if (!values.endTime) next.endTime = 'Indique a hora de fim.';
    if (values.startTime && values.endTime && hours.dailyMinutes <= 0) {
      next.endTime = 'A duração do turno tem de ser superior à pausa.';
    }
    if (!companyWide && Number(values.requiredHeadcount) < 1) {
      next.requiredHeadcount = 'Indique pelo menos uma pessoa necessária.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`shift-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const overnight = values.startTime && values.endTime && values.endTime < values.startTime;
  const nameOk = values.name.trim().length >= 3;
  const deptOk = companyWide || Boolean(values.department);
  const daysOk = values.days.length > 0;
  const timeOk = Boolean(values.startTime && values.endTime && hours.dailyMinutes > 0);
  const coverageOk = companyWide || Number(values.requiredHeadcount) >= 1;
  const readyOk = nameOk && deptOk && daysOk && timeOk && coverageOk && values.active;

  const checklist = [
    { label: 'Nome definido', ok: nameOk },
    { label: 'Área abrangida', ok: deptOk },
    { label: 'Dias de trabalho', ok: daysOk },
    { label: 'Horário válido', ok: timeOk },
    { label: shift ? 'Pronta para guardar' : 'Pronta para criar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'nome', ok: nameOk },
    ...(!companyWide ? [{ label: 'departamento', ok: deptOk }] : []),
    { label: 'dias', ok: daysOk },
    { label: 'horário', ok: timeOk },
    ...(!companyWide ? [{ label: 'cobertura', ok: coverageOk }] : []),
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const submitLabel = shift ? 'Guardar alterações' : 'Criar escala';
  const orderedDays = SHIFT_DAYS.filter((day) => values.days.includes(day));
  const coverageSummary = companyWide
    ? `Toda a empresa (${activeEmployees.length})`
    : `${Math.max(0, Number(values.requiredHeadcount) || 0)} pessoa(s)`;

  return (
    <div className="emp-page shifts-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="shift-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="shift-form-title">{shift ? 'Editar escala' : 'Nova escala'}</h1>
              <p className="lead">
                {shift
                  ? `Atualize a informação de ${shift.name}. As alterações refletem-se na frequência e na folha.`
                  : 'Defina o turno, os dias, a cobertura necessária e a equipa. Os campos com * são obrigatórios.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="shift-form" className="btn-primary">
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
                <span className="queue-title">Progresso da escala</span>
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

        <form id="shift-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              {/* Identificação */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <Clock className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Identificação e horário</h2>
                    <p className="sec-sub">Designação, turno, pausa, cobertura e dias de trabalho</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Nome da escala"
                      htmlFor="shift-name"
                      required
                      error={errors.name}
                      hint="Como a escala aparece na lista e nos relatórios."
                    >
                      <DsInput
                        id="shift-name"
                        value={values.name}
                        onChange={(event) => update('name', event.target.value)}
                        invalid={Boolean(errors.name)}
                        placeholder="Ex.: Turno da Manhã"
                      />
                    </DsField>

                    <DsField
                      label="Departamento"
                      htmlFor="shift-department"
                      required={!companyWide}
                      error={errors.department}
                      hint="Área abrangida. Escolha «Toda a empresa» para abranger todo o quadro."
                    >
                      <DsSelect
                        id="shift-department"
                        value={values.department}
                        onChange={(event) => changeDepartment(event.target.value)}
                        invalid={Boolean(errors.department)}
                        placeholder="Selecionar departamento"
                        options={departmentOptions}
                      />
                    </DsField>

                    <DsField
                      label="Turno"
                      required
                      hint={`Referência: ${SHIFT_TIMES[values.shift]}.`}
                      className="span-2"
                    >
                      <div className="seg" role="radiogroup" aria-label="Turno">
                        {SHIFT_OPTIONS.map((option) => (
                          <label key={option} className={values.shift === option ? 'on' : ''}>
                            <input
                              type="radio"
                              name="shift-shift"
                              value={option}
                              checked={values.shift === option}
                              onChange={() => changeShift(option)}
                            />
                            {option}
                          </label>
                        ))}
                      </div>
                    </DsField>

                    <DsField
                      label="Hora de início"
                      htmlFor="shift-startTime"
                      required
                      error={errors.startTime}
                    >
                      <DsInput
                        id="shift-startTime"
                        type="time"
                        value={values.startTime}
                        onChange={(event) => update('startTime', event.target.value)}
                        invalid={Boolean(errors.startTime)}
                      />
                    </DsField>

                    <DsField
                      label="Hora de fim"
                      htmlFor="shift-endTime"
                      required
                      error={errors.endTime}
                      hint={
                        overnight
                          ? 'Turno noturno: termina no dia seguinte.'
                          : 'Fim do turno no mesmo dia.'
                      }
                    >
                      <DsInput
                        id="shift-endTime"
                        type="time"
                        value={values.endTime}
                        onChange={(event) => update('endTime', event.target.value)}
                        invalid={Boolean(errors.endTime)}
                      />
                    </DsField>

                    <DsField
                      label="Pausa (minutos)"
                      htmlFor="shift-breakMinutes"
                      hint="Intervalo não pago dentro do turno."
                    >
                      <DsInput
                        id="shift-breakMinutes"
                        type="number"
                        min={0}
                        value={values.breakMinutes}
                        onChange={(event) => update('breakMinutes', event.target.value)}
                      />
                    </DsField>

                    <DsField
                      label="Tolerância de atraso (minutos)"
                      htmlFor="shift-toleranceMinutes"
                      hint="Usada para marcar atrasos automaticamente."
                    >
                      <DsInput
                        id="shift-toleranceMinutes"
                        type="number"
                        min={0}
                        value={values.toleranceMinutes}
                        onChange={(event) => update('toleranceMinutes', event.target.value)}
                      />
                    </DsField>

                    <DsField
                      label="Pessoas necessárias por dia"
                      required
                      error={errors.requiredHeadcount}
                      hint="Base da comparação entre cobertura necessária e alocada."
                      className="span-2"
                    >
                      <div className="coverage-stack">
                        <div className="seg" role="radiogroup" aria-label="Cobertura necessária">
                          <label className={values.coverage === 'count' ? 'on' : ''}>
                            <input
                              type="radio"
                              name="shift-coverage"
                              value="count"
                              checked={values.coverage === 'count'}
                              onChange={() => changeCoverage('count')}
                            />
                            Número de pessoas
                          </label>
                          <label className={values.coverage === 'company' ? 'on' : ''}>
                            <input
                              type="radio"
                              name="shift-coverage"
                              value="company"
                              checked={values.coverage === 'company'}
                              onChange={() => changeCoverage('company')}
                            />
                            Toda a empresa
                          </label>
                        </div>

                        {companyWide ? (
                          <p className="scope-note">
                            <strong>{activeEmployees.length}</strong> colaborador(es) ativo(s). A
                            cobertura acompanha automaticamente o quadro da empresa.
                          </p>
                        ) : (
                          <DsInput
                            id="shift-requiredHeadcount"
                            type="number"
                            min={1}
                            value={values.requiredHeadcount}
                            onChange={(event) => update('requiredHeadcount', event.target.value)}
                            invalid={Boolean(errors.requiredHeadcount)}
                            className="coverage-input"
                          />
                        )}
                      </div>
                    </DsField>

                    <DsField
                      label="Dias de trabalho"
                      required
                      error={errors.days}
                      hint="Selecione pelo menos um dia."
                      className="span-2"
                    >
                      <div
                        id="shift-days"
                        role="group"
                        aria-label="Dias de trabalho"
                        aria-invalid={Boolean(errors.days) || undefined}
                        tabIndex={-1}
                        className="days-group"
                      >
                        {SHIFT_DAYS.map((day) => {
                          const checked = values.days.includes(day);

                          return (
                            <label key={day} className="day-chip">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDay(day)}
                              />
                              <span>{day}</span>
                            </label>
                          );
                        })}
                      </div>
                    </DsField>

                    <DsField
                      label="Equipa"
                      htmlFor={companyWide ? undefined : 'shift-team'}
                      required={!companyWide}
                      optional={companyWide}
                      error={errors.department}
                      hint={
                        companyWide
                          ? 'A escala abrange todos os colaboradores ativos da empresa.'
                          : 'O template inclui os colaboradores ativos desta equipa. O roster por dia continua a ser gerido na lista.'
                      }
                      className="span-2"
                    >
                      {companyWide ? (
                        <p className="scope-note">
                          <strong>Toda a empresa</strong>
                        </p>
                      ) : (
                        <>
                          <DsSelect
                            id="shift-team"
                            value={values.department}
                            onChange={(event) => changeDepartment(event.target.value)}
                            invalid={Boolean(errors.department)}
                            placeholder="Selecionar equipa ou departamento"
                            options={teamOptions}
                          />
                          <p className="text-ds-xs">
                            {employees.length === 0
                              ? 'Ainda não existem colaboradores. Pode criar a escala e alocar a equipa depois.'
                              : `${teamCount} colaborador(es) ativo(s) desta equipa entram no template.`}
                          </p>
                        </>
                      )}
                    </DsField>

                    <DsField
                      label="Observações"
                      htmlFor="shift-notes"
                      optional
                      hint="Visível apenas para administradores de RH."
                      className="span-2"
                    >
                      <DsTextarea
                        id="shift-notes"
                        value={values.notes}
                        onChange={(event) => update('notes', event.target.value)}
                        rows={3}
                        placeholder="Regras de cobertura, rotatividade, prémio noturno, etc."
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Impacto na folha */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info" aria-hidden="true">
                    <Calculator className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Impacto na folha</h2>
                    <p className="sec-sub">
                      Horas efetivas usadas no cálculo do salário/hora e descontos
                    </p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="impact-grid">
                    <div className="impact-box">
                      <p className="i-lbl">Jornada efetiva</p>
                      <p className="i-val">
                        {formatHours(hours.dailyHours)} <span>h/dia</span>
                      </p>
                    </div>
                    <div className="impact-box">
                      <p className="i-lbl">Horário semanal</p>
                      <p className="i-val">
                        {formatHours(hours.weeklyHours)} <span>h/sem</span>
                      </p>
                    </div>
                    <div className="impact-box">
                      <p className="i-lbl">Tolerância</p>
                      <p className="i-val">
                        {Math.max(0, Number(values.toleranceMinutes) || 0)} <span>min</span>
                      </p>
                    </div>
                  </div>
                  <p className="formula-note">
                    Salário/hora = salário mensal × 12 ÷ (52 ×{' '}
                    <strong>{formatHours(hours.weeklyHours) || '0'}</strong>). Faltas e atrasos são
                    descontados ao minuto com esta base na folha.
                  </p>
                </div>
              </section>

              {/* Estado */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint" aria-hidden="true">
                    <Check className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Estado</h2>
                    <p className="sec-sub">Disponibilidade da escala na cobertura diária</p>
                  </div>
                </div>
                <div className="card-body">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={values.active}
                      onChange={(event) => update('active', event.target.checked)}
                      aria-label="Escala ativa"
                    />
                    <span className={`switch ${values.active ? 'on' : ''}`} aria-hidden="true">
                      <i />
                    </span>
                    <span className="switch-txt">
                      <strong>{values.active ? 'Escala ativa' : 'Escala inativa'}</strong>
                      <p>
                        Escalas inativas não entram na cobertura diária, mas mantêm o histórico e o
                        roster registado.
                      </p>
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="shift-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="shift-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Como a escala aparece no catálogo</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    <span className={`role-ico lg ${SHIFT_ICO[values.shift]}`} aria-hidden="true">
                      <Clock className="ic" />
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">{values.name.trim() || 'Nome da escala'}</p>
                      <p className="side-meta">
                        {values.department || 'Sem departamento'} · {values.shift.toLowerCase()}
                      </p>
                      <div className="side-chips">
                        <span className={`chip ${SHIFT_CHIP[values.shift]}`}>{values.shift}</span>
                        <span className={`chip ${values.active ? 'mint' : 'neutral'}`}>
                          {values.active ? 'Ativa' : 'Inativa'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Horário</span>
                      <b>
                        {values.startTime || '—'}–{values.endTime || '—'}
                      </b>
                    </div>
                    <div className="mrow">
                      <span>Dias</span>
                      <b>{orderedDays.length > 0 ? orderedDays.join(' · ') : '—'}</b>
                    </div>
                    <div className="mrow">
                      <span>Pausa</span>
                      <b>{Math.max(0, Number(values.breakMinutes) || 0)} min</b>
                    </div>
                    <div className="mrow">
                      <span>Cobertura</span>
                      <b>{coverageSummary}</b>
                    </div>
                    <div className="mrow total">
                      <span>Horário semanal</span>
                      <b className="num">
                        {formatHours(hours.weeklyHours)}{' '}
                        <small>h/sem</small>
                      </b>
                    </div>
                  </div>

                  <p className="side-desc">
                    {values.notes.trim() || 'Sem observações definidas.'}
                  </p>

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
                  <strong>Ligado à frequência e à folha</strong>
                  <p>
                    As escalas definem quem devia registar ponto em cada dia e o divisor de horas
                    semanais usado no cálculo de atrasos e faltas na folha.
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

interface ShiftsProps {
  onNavigate?: (tab: string) => void;
}

export default function Shifts({ onNavigate }: ShiftsProps) {
  const {
    shifts,
    employees,
    shiftAssignments,
    addShift,
    updateShift,
    deleteShift,
    addShiftAssignment,
    removeShiftAssignment,
  } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Shift | null>(null);
  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Shift | null>(null);
  const [rosterShift, setRosterShift] = useState<Shift | null>(null);
  const [rosterDate, setRosterDate] = useState(today);
  const [assignmentEmployeeId, setAssignmentEmployeeId] = useState('');
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const todayLabel = getTodayLabel();

  const visibleShifts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return shifts.filter((shift) => {
      const matchesQuery =
        !query ||
        shift.name.toLowerCase().includes(query) ||
        shift.department.toLowerCase().includes(query);
      const matchesShift = !shiftFilter || shift.shift === shiftFilter;
      const matchesStatus = !statusFilter || shift.status === statusFilter;

      return matchesQuery && matchesShift && matchesStatus;
    });
  }, [shifts, search, shiftFilter, statusFilter]);

  const selection = useTableSelection(visibleShifts, (shift) => shift.id);

  const bulkSetStatus = (status: Shift['status']) => {
    const targets = selection.selectedItems.filter((shift) => shift.status !== status);
    if (targets.length === 0) {
      toast('As escalas selecionadas já estão nesse estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((shift) => {
      const { id, employees: _employees, ...draft } = shift;
      const result = updateShift(id, { ...draft, status });
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar a escala.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} escala(s) ${status === 'Ativa' ? 'ativada(s)' : 'desativada(s)'}.`
        : `${okCount} de ${targets.length} atualizada(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((shift) => {
      const result = deleteShift(shift.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar a escala.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} escala(s) eliminada(s).`
        : `${okCount} de ${targets.length} eliminada(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(() => {
    const active = shifts.filter((shift) => shift.status === 'Ativa');
    const inactive = shifts.length - active.length;
    const allocated = active.reduce(
      (sum, shift) => sum + shiftScopeEmployees(shift, employees).length,
      0
    );
    const byShift = SHIFT_OPTIONS.map((period) => {
      const group = shifts.filter((shift) => shift.shift === period);
      const people = group
        .filter((shift) => shift.status === 'Ativa')
        .reduce((sum, shift) => sum + shiftScopeEmployees(shift, employees).length, 0);
      return { shift: period, count: group.length, people };
    });

    return {
      total: shifts.length,
      active: active.length,
      inactive,
      employees: allocated,
      byShift,
    };
  }, [shifts, employees]);

  const lead =
    stats.total === 0
      ? 'Ainda não há escalas definidas. Crie a primeira escala para começar.'
      : `${stats.total} ${stats.total === 1 ? 'escala definida' : 'escalas definidas'}: ${stats.active} ${
          stats.active === 1 ? 'ativa' : 'ativas'
        } e ${stats.inactive} ${stats.inactive === 1 ? 'inativa' : 'inativas'}. ${stats.employees} ${
          stats.employees === 1 ? 'colaborador alocado' : 'colaboradores alocados'
        } nas escalas em operação.`;

  const rosterAssignments = useMemo(
    () =>
      rosterShift
        ? shiftAssignments
            .filter(
              (assignment) =>
                assignment.shiftId === rosterShift.id && assignment.date === rosterDate
            )
            .map((assignment) => ({
              ...assignment,
              employee: employees.find((item) => item.id === assignment.employeeId)?.name ?? '—',
            }))
        : [],
    [rosterShift, rosterDate, shiftAssignments, employees]
  );

  const rosterTemplate = useMemo(() => {
    if (!rosterShift || !rosterShift.days.includes(weekdayLabel(rosterDate))) return [];
    return shiftScopeEmployees(rosterShift, employees).map((employee) => employee.id);
  }, [rosterShift, rosterDate, employees]);

  const coveredPeople = useMemo(() => {
    if (!rosterShift) return 0;
    return new Set([...rosterTemplate, ...rosterAssignments.map((item) => item.employeeId)]).size;
  }, [rosterShift, rosterTemplate, rosterAssignments]);

  const rosterRequired = useMemo(
    () => (rosterShift ? shiftRequiredHeadcount(rosterShift, employees) : 0),
    [rosterShift, employees]
  );

  const openCreate = () => {
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (shift: Shift) => {
    setEditing(shift);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openRoster = (shift: Shift) => {
    setRosterShift(shift);
    setRosterDate(today());
    setAssignmentEmployeeId('');
  };

  const closeForm = () => {
    setEditing(null);
    setView('list');
  };

  const saveShift = (values: FormValues) => {
    const activeEmployees = employees.filter((employee) => employee.status === 'Ativo');
    const companyWide = values.coverage === 'company';
    const teamIds = companyWide
      ? activeEmployees.map((employee) => employee.id)
      : activeEmployees
          .filter((employee) => employee.department === values.department)
          .map((employee) => employee.id);

    const data = {
      name: values.name.trim(),
      shift: values.shift,
      days: SHIFT_DAYS.filter((day) => values.days.includes(day)),
      department: companyWide ? COMPANY_WIDE_DEPARTMENT : values.department,
      employeeIds: teamIds,
      startTime: values.startTime,
      endTime: values.endTime,
      breakMinutes: Number(values.breakMinutes) || 0,
      toleranceMinutes: Number(values.toleranceMinutes) || 0,
      requiredHeadcount: companyWide
        ? Math.max(1, activeEmployees.length)
        : Math.max(1, Number(values.requiredHeadcount) || 1),
      notes: values.notes.trim(),
      status: (values.active ? 'Ativa' : 'Inativa') as Shift['status'],
    };

    const result = editing ? updateShift(editing.id, data) : addShift(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar a escala.');
      return;
    }

    toast(editing ? 'Escala atualizada com sucesso.' : 'Escala criada com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteShift(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.name} foi eliminada, incluindo o roster.`
        : result.error ?? 'Não foi possível eliminar a escala.'
    );
    setDeleteTarget(null);
  };

  const assignEmployee = () => {
    if (!rosterShift || !assignmentEmployeeId) return;

    const result = addShiftAssignment(rosterShift.id, assignmentEmployeeId, rosterDate);
    if (!result.ok) {
      toast(result.error ?? 'Não foi possível atribuir o colaborador.');
      return;
    }

    toast('Colaborador atribuído ao roster.');
    setAssignmentEmployeeId('');
  };

  const removeAssignment = (id: string) => {
    const result = removeShiftAssignment(id);
    toast(
      result.ok ? 'Atribuição removida do roster.' : result.error ?? 'Não foi possível remover.'
    );
  };

  const exportVisible = () => {
    if (visibleShifts.length === 0) {
      toast('Não há escalas para exportar.');
      return;
    }

    exportCsv(csvFilename('escalas'), visibleShifts, [
      { header: 'Escala', value: (shift) => shift.name },
      { header: 'Turno', value: (shift) => shift.shift },
      { header: 'Inicio', value: (shift) => shift.startTime },
      { header: 'Fim', value: (shift) => shift.endTime },
      { header: 'Pausa (min)', value: (shift) => shift.breakMinutes },
      { header: 'Tolerancia (min)', value: (shift) => shift.toleranceMinutes },
      { header: 'Necessarios', value: (shift) => shiftRequiredHeadcount(shift, employees) },
      { header: 'Alocados', value: (shift) => shiftScopeEmployees(shift, employees).length },
      { header: 'Dias', value: (shift) => shift.days.join(', ') },
      { header: 'Departamento', value: (shift) => shift.department },
      { header: 'Estado', value: (shift) => shift.status },
    ]);
    toast(`Exportadas ${visibleShifts.length} escala(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setShiftFilter('');
    setStatusFilter('');
  };

  const showInactive = () => {
    setStatusFilter('Inativa');
    document.getElementById('shifts-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (view === 'form') {
    return <ShiftForm shift={editing} onSubmit={saveShift} onCancel={closeForm} />;
  }

  const maxShiftCount = Math.max(1, ...stats.byShift.map((item) => item.count));

  return (
    <div className="emp-page shifts-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="shifts-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="shifts-hero-title">Escalas</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Nova escala
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Mapa de turnos">
              <div className="queue-head">
                <span className="queue-title">Mapa de turnos</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'escala registada' : 'escalas registadas'}</span>
              </div>
              {stats.total > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {stats.byShift.map((item) =>
                    item.count > 0 ? (
                      <i
                        key={item.shift}
                        style={{
                          width: `${(item.count / stats.total) * 100}%`,
                          background: SHIFT_BAR_COLOR[item.shift],
                        }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <div className="queue-foot">
                {stats.byShift.map((item) => (
                  <span key={item.shift}>
                    <i style={{ background: SHIFT_BAR_COLOR[item.shift] }} />
                    {item.shift} {item.count}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo das escalas">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Escalas</p>
              <p className="value">{stats.total}</p>
              <p className="hint">registadas no sistema</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <Check className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Ativas</p>
              <p className="value">{stats.active}</p>
              <p className="hint">em operação diária</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <CalendarOff className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Inativas</p>
              <p className="value">{stats.inactive}</p>
              <p className="hint">fora da cobertura</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Alocados</p>
              <p className="value">{stats.employees}</p>
              <p className="hint">soma das escalas ativas</p>
            </div>
          </div>
        </section>

        {/* Catálogo */}
        <section
          className="card"
          id="shifts-catalog"
          aria-labelledby="shifts-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="shifts-cat-title">
                Catálogo de escalas
              </h2>
              <p className="card-sub">
                Defina turnos, equipas e cobertura por dia. O roster atribui pessoas a dias
                concretos.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Nova escala
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por escala ou departamento…"
                aria-label="Buscar escalas"
              />
            </label>
            <select
              className="select"
              value={shiftFilter}
              onChange={(event) => setShiftFilter(event.target.value)}
              aria-label="Filtrar por turno"
            >
              <option value="">Todos os turnos</option>
              {SHIFT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos os estados</option>
              <option value="Ativa">Ativa</option>
              <option value="Inativa">Inativa</option>
            </select>
            <span className="tbl-count">
              {visibleShifts.length} {visibleShifts.length === 1 ? 'escala' : 'escalas'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
              <DsBulkBar count={selection.count} onClear={selection.clear}>
                <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Ativa')}>
                  <Check className="h-3.5 w-3.5" />
                  Ativar
                </DsButton>
                <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Inativa')}>
                  Desativar
                </DsButton>
                <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </DsButton>
              </DsBulkBar>
            </div>
          )}

          {visibleShifts.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Lista de escalas">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todas as escalas"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Escala</th>
                      <th scope="col">Turno</th>
                      <th scope="col">Dias</th>
                      <th scope="col">Departamento</th>
                      <th scope="col">Cobertura</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleShifts.map((shift) => {
                      const covered = shiftScopeEmployees(shift, employees).length;
                      const required = shiftRequiredHeadcount(shift, employees);
                      const short = covered < required;

                      return (
                        <tr key={shift.id} className={shift.status === 'Inativa' ? 'is-off' : ''}>
                          <td>
                            <DsCheckbox
                              checked={selection.selectedIds.has(shift.id)}
                              onChange={() => selection.toggle(shift.id)}
                              ariaLabel={`Selecionar ${shift.name}`}
                              className="emp-check"
                            />
                          </td>
                          <td>
                            <div className="role-cell">
                              <span
                                className={`role-ico ${SHIFT_ICO[shift.shift]}`}
                                aria-hidden="true"
                              >
                                <Clock className="ic" />
                              </span>
                              <div className="min-w-0">
                                <strong>{shift.name}</strong>
                                <span title={shift.notes || 'Sem observações'}>
                                  {shift.notes || 'Sem observações'}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`chip ${SHIFT_CHIP[shift.shift]}`}>{shift.shift}</span>
                            <span className="shift-meta">
                              {shift.startTime}–{shift.endTime} · pausa {shift.breakMinutes} min
                            </span>
                          </td>
                          <td className="days-cell">{shift.days.join(' · ')}</td>
                          <td>
                            <span className={`dept ${deptTone(shift.department)}`}>
                              {shift.department}
                            </span>
                          </td>
                          <td>
                            <span className={`count${short ? ' warn' : ''}`}>
                              <Users className="ic" aria-hidden="true" />
                              {covered} / {required}
                            </span>
                            {short && (
                              <span className="cov-note">faltam {required - covered}</span>
                            )}
                          </td>
                          <td>
                            <span className={`status${shift.status === 'Ativa' ? '' : ' off'}`}>
                              <i />
                              {shift.status}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openRoster(shift)}
                                aria-label={`Gerir roster de ${shift.name}`}
                                title="Roster"
                              >
                                <Users className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openEdit(shift)}
                                aria-label={`Editar ${shift.name}`}
                                title="Editar"
                              >
                                <Pencil className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act danger"
                                onClick={() => setDeleteTarget(shift)}
                                aria-label={`Eliminar ${shift.name}`}
                                title="Eliminar"
                              >
                                <Trash2 className="ic" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cartões para ecrãs pequenos. */}
              <div className="m-cards" aria-label="Lista de escalas">
                {visibleShifts.map((shift) => {
                  const covered = shiftScopeEmployees(shift, employees).length;
                  const required = shiftRequiredHeadcount(shift, employees);
                  const short = covered < required;

                  return (
                    <div key={shift.id} className="m-item">
                      <div className="m-top">
                        <span
                          className={`role-ico ${SHIFT_ICO[shift.shift]}`}
                          aria-hidden="true"
                        >
                          <Clock className="ic" />
                        </span>
                        <div className="m-id">
                          <div className="m-name">
                            <strong>{shift.name}</strong>
                            <span className={`chip ${SHIFT_CHIP[shift.shift]}`}>{shift.shift}</span>
                          </div>
                          <p className="m-meta">
                            {shift.startTime}–{shift.endTime} · {shift.days.join(' · ')}
                          </p>
                          <p className="m-meta">
                            {shift.department} · {covered}/{required} pessoas
                            {short ? ` (faltam ${required - covered})` : ''}
                          </p>
                        </div>
                        <span className={`status${shift.status === 'Ativa' ? '' : ' off'}`}>
                          <i />
                          {shift.status}
                        </span>
                      </div>
                      <div className="m-acts">
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openRoster(shift)}
                        >
                          <Users className="ic" />
                          Roster
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openEdit(shift)}
                        >
                          <Pencil className="ic" />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => setDeleteTarget(shift)}
                        >
                          <Trash2 className="ic" />
                          Eliminar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="tbl-foot">
                <span>
                  Mostrando 1–{visibleShifts.length} de {visibleShifts.length}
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
                <Clock className="ic" />
              </span>
              <h3>Nenhuma escala encontrada</h3>
              <p>Ajuste os filtros ou crie uma nova escala.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Nova escala
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Distribuição por turno + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="shifts-breakdown-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="shifts-breakdown-title">
                  Escalas por turno
                </h2>
                <p className="card-sub">
                  Distribuição das escalas registadas e cobertura ativa por período
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigate('attendance')}
                >
                  Ver frequência
                </button>
              )}
            </div>
            <div className="card-body">
              {stats.byShift.map((item) => (
                <div key={item.shift} className="dep">
                  <div className="dep-top">
                    <span className={`chip ${SHIFT_CHIP[item.shift]}`}>{item.shift}</span>
                    <span className="dep-count">
                      {item.people} {item.people === 1 ? 'alocado' : 'alocados'}
                    </span>
                    <span className="dep-val num">
                      {item.count} {item.count === 1 ? 'escala' : 'escalas'}
                    </span>
                  </div>
                  <div className="dep-bar">
                    <i
                      style={{
                        width: `${stats.total > 0 ? (item.count / maxShiftCount) * 100 : 0}%`,
                        background: SHIFT_BAR_GRADIENT[item.shift],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="shifts-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="shifts-actions-title">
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
                    <span className="action-label">Nova escala</span>
                  </button>
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      className="action"
                      onClick={() => onNavigate('attendance')}
                    >
                      <span className="action-ico tint-info">
                        <CalendarCheck2 className="ic" />
                      </span>
                      <span className="action-label">Ver frequência</span>
                    </button>
                  )}
                  <button type="button" className="action" onClick={showInactive}>
                    <span className="action-ico tint-amber">
                      <CalendarOff className="ic" />
                    </span>
                    <span className="action-label">Ver inativas</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Ligado à frequência e à folha</strong>
                <p>
                  Cada escala define o horário esperado na frequência e a base semanal usada no
                  cálculo de atrasos e faltas. Escalas inativas ficam fora da cobertura diária.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar escalas"
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{selection.count}</strong> escala(s), incluindo o
            roster associado? Esta ação não pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={rosterShift !== null}
        title={`Roster · ${rosterShift?.name ?? ''}`}
        onClose={() => setRosterShift(null)}
        className="max-w-[600px]"
        description={
          <>
            Atribua pessoas a dias concretos. O template prevê {rosterTemplate.length} pessoa(s) em{' '}
            {formatDateShort(rosterDate)}; o roster tem {rosterAssignments.length}.
          </>
        }
        footer={
          <DsButton variant="secondary" size="md" onClick={() => setRosterShift(null)}>
            Fechar
          </DsButton>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DsField label="Dia" htmlFor="roster-date">
              <DsInput
                id="roster-date"
                type="date"
                value={rosterDate}
                onChange={(event) => setRosterDate(event.target.value)}
              />
            </DsField>

            <DsField label="Adicionar colaborador" htmlFor="roster-employee">
              <div className="flex gap-2">
                <DsSelect
                  id="roster-employee"
                  value={assignmentEmployeeId}
                  onChange={(event) => setAssignmentEmployeeId(event.target.value)}
                  placeholder="Selecionar"
                  options={employees
                    .filter((employee) => employee.status === 'Ativo')
                    .map((employee) => ({ value: employee.id, label: employee.name }))}
                  className="flex-1"
                />
                <DsButton
                  variant="primary"
                  size="md"
                  onClick={assignEmployee}
                  disabled={!assignmentEmployeeId}
                >
                  <UserPlus className="h-4 w-4" />
                </DsButton>
              </div>
            </DsField>
          </div>

          <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2.5 text-ds-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ds-ink">
                Cobertura em {formatDateShort(rosterDate)}
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  coveredPeople >= rosterRequired
                    ? 'text-ds-success-ink'
                    : 'text-ds-warning-ink'
                )}
              >
                {coveredPeople} de {rosterRequired} necessários
              </span>
            </div>
            <p className="mt-0.5 text-ds-xs text-ds-muted">
              {weekdayLabel(rosterDate)} · template {rosterTemplate.length} · roster{' '}
              {rosterAssignments.length}
            </p>
          </div>

          {rosterAssignments.length === 0 ? (
            <p className="py-2 text-center text-ds-sm text-ds-muted">
              Sem atribuições explícitas neste dia.
            </p>
          ) : (
            <ul className="divide-y divide-ds-line-soft rounded-ds-sm border border-ds-line">
              {rosterAssignments.map((assignment) => (
                <li key={assignment.id} className="flex items-center justify-between gap-3 px-3.5 py-2">
                  <span className="text-ds-label text-ds-ink">{assignment.employee}</span>
                  <button
                    type="button"
                    onClick={() => removeAssignment(assignment.id)}
                    aria-label={`Remover ${assignment.employee} do roster`}
                    className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {rosterTemplate.length > 0 && (
            <div>
              <p className="mb-1.5 text-ds-micro font-bold text-ds-muted">
                Previstos pelo template
              </p>
              {rosterShift && isCompanyWideShift(rosterShift) ? (
                <p className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2 text-ds-sm font-semibold text-ds-ink">
                  Toda a empresa · {rosterTemplate.length} colaborador(es) ativo(s)
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {rosterTemplate.map((employeeId) => {
                    const employee = employees.find((item) => item.id === employeeId);
                    return (
                      <DsBadge key={employeeId} tone="neutral">
                        {employee?.name ?? '—'}
                      </DsBadge>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </DsDialog>

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar escala"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{deleteTarget?.name}</strong>? O roster desta escala
            também será removido.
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
    </div>
  );
}
