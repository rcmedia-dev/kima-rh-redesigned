import { toast } from 'sonner';
import {useMemo, useState} from 'react';
import type { FormEvent } from 'react';
import { Check, Clock, Download, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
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
  DsCard,
  DsCardBody,
  DsCardFooter,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsPageHeader,
  DsSegmented,
  DsSelect,
  DsStatCard,
  DsSwitch,
  DsTextarea,
} from './ds';

const SHIFT_OPTIONS: Shift['shift'][] = ['Manhã', 'Tarde', 'Noite'];

const today = () => new Date().toISOString().slice(0, 10);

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
      days: prev.days.includes(day) ? prev.days.filter((item) => item !== day) : [...prev.days, day],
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

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Identificação</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome da escala" htmlFor="shift-name" required error={errors.name} hint="Como a escala aparece na lista e nos relatórios.">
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

              <DsField label="Turno" required hint={`Referência: ${SHIFT_TIMES[values.shift]}.`} className="md:col-span-2">
                <DsSegmented
                  name="shift-shift"
                  value={values.shift}
                  onChange={(value) => changeShift(value as Shift['shift'])}
                  options={SHIFT_OPTIONS.map((option) => ({ value: option, label: option }))}
                  ariaLabel="Turno"
                />
              </DsField>

              <DsField label="Hora de início" htmlFor="shift-startTime" required error={errors.startTime}>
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
                hint={overnight ? 'Turno noturno: termina no dia seguinte.' : 'Fim do turno no mesmo dia.'}
              >
                <DsInput
                  id="shift-endTime"
                  type="time"
                  value={values.endTime}
                  onChange={(event) => update('endTime', event.target.value)}
                  invalid={Boolean(errors.endTime)}
                />
              </DsField>

              <DsField label="Pausa (minutos)" htmlFor="shift-breakMinutes" hint="Intervalo não pago dentro do turno.">
                <DsInput
                  id="shift-breakMinutes"
                  type="number"
                  min={0}
                  value={values.breakMinutes}
                  onChange={(event) => update('breakMinutes', event.target.value)}
                />
              </DsField>

              <DsField label="Tolerância de atraso (minutos)" htmlFor="shift-toleranceMinutes" hint="Usada para marcar atrasos automaticamente.">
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
                className="md:col-span-2"
              >
                <div className="space-y-3">
                  <DsSegmented
                    name="shift-coverage"
                    value={values.coverage}
                    onChange={(value) => changeCoverage(value as FormValues['coverage'])}
                    options={[
                      { value: 'count', label: 'Número de pessoas' },
                      { value: 'company', label: 'Toda a empresa' },
                    ]}
                    ariaLabel="Cobertura necessária"
                  />

                  {companyWide ? (
                    <p className="text-ds-sm text-ds-body">
                      <strong className="text-ds-ink">{activeEmployees.length}</strong>{' '}
                      colaborador(es) ativo(s). A cobertura acompanha automaticamente o quadro da
                      empresa.
                    </p>
                  ) : (
                    <DsInput
                      id="shift-requiredHeadcount"
                      type="number"
                      min={1}
                      value={values.requiredHeadcount}
                      onChange={(event) => update('requiredHeadcount', event.target.value)}
                      invalid={Boolean(errors.requiredHeadcount)}
                      className="max-w-[180px]"
                    />
                  )}
                </div>
              </DsField>

              <DsField label="Dias de trabalho" required error={errors.days} hint="Selecione pelo menos um dia." className="md:col-span-2">
                <div
                  id="shift-days"
                  role="group"
                  aria-label="Dias de trabalho"
                  aria-invalid={Boolean(errors.days) || undefined}
                  tabIndex={-1}
                  className="flex flex-wrap gap-1.5 outline-none"
                >
                  {SHIFT_DAYS.map((day) => {
                    const checked = values.days.includes(day);

                    return (
                      <label key={day} className="relative cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDay(day)}
                          className="peer sr-only"
                        />
                        <span
                          className={cn(
                            'inline-flex h-[30px] min-w-[46px] items-center justify-center rounded-ds-sm border px-2.5 text-ds-sm font-semibold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ds-ring',
                            checked
                              ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
                              : 'border-ds-line-strong bg-ds-surface text-ds-muted'
                          )}
                        >
                          {day}
                        </span>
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
                className="md:col-span-2"
              >
                {companyWide ? (
                  <p className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2.5 text-ds-label font-semibold text-ds-ink">
                    Toda a empresa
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
                    <p className="mt-1.5 text-ds-xs text-ds-muted">
                      {employees.length === 0
                        ? 'Ainda não existem colaboradores. Pode criar a escala e alocar a equipa depois.'
                        : `${teamCount} colaborador(es) ativo(s) desta equipa entram no template.`}
                    </p>
                  </>
                )}
              </DsField>

              <DsField label="Observações" htmlFor="shift-notes" optional hint="Visível apenas para administradores de RH." className="md:col-span-2">
                <DsTextarea
                  id="shift-notes"
                  value={values.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  rows={3}
                  placeholder="Regras de cobertura, rotatividade, prémio noturno, etc."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Impacto na folha</h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2.5">
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Jornada efetiva</p>
                <p className="mt-0.5 text-ds-label font-semibold text-ds-ink tabular-nums">
                  {formatHours(hours.dailyHours)} h/dia
                </p>
              </div>
              <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2.5">
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Horário semanal</p>
                <p className="mt-0.5 text-ds-label font-semibold text-ds-ink tabular-nums">
                  {formatHours(hours.weeklyHours)} h/semana
                </p>
              </div>
              <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-2.5">
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Tolerância</p>
                <p className="mt-0.5 text-ds-label font-semibold text-ds-ink tabular-nums">
                  {Math.max(0, Number(values.toleranceMinutes) || 0)} min
                </p>
              </div>
            </div>

            <p className="mt-3 text-ds-sm text-ds-body">
              Salário/hora = salário mensal × 12 ÷ (52 ×{' '}
              <strong className="text-ds-ink">{formatHours(hours.weeklyHours) || '0'}</strong>).
              Faltas e atrasos são descontados ao minuto com esta base na folha.
            </p>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Estado</h2>
            <DsSwitch
              checked={values.active}
              onChange={(checked) => update('active', checked)}
              label={values.active ? 'Escala ativa' : 'Escala inativa'}
              ariaLabel="Escala ativa"
            />
            <p className="mt-1.5 text-ds-xs text-ds-subtle">Escalas inativas não entram na cobertura diária.</p>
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
            {shift ? 'Guardar alterações' : 'Criar escala'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

export default function Shifts() {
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
    return {
      total: shifts.length,
      active: active.length,
      employees: active.reduce(
        (sum, shift) => sum + shiftScopeEmployees(shift, employees).length,
        0
      ),
    };
  }, [shifts, employees]);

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

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar escala' : 'Nova escala'}
          description={
            editing
              ? `Atualize a informação de ${editing.name}.`
              : 'Defina o turno, os dias, a cobertura necessária e a equipa.'
          }
        />
        <ShiftForm shift={editing} onSubmit={saveShift} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Escalas"
        description="Defina turnos, equipas e cobertura por dia. O roster atribui pessoas a dias concretos."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nova escala
            </DsButton>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <DsStatCard label="Escalas" value={String(stats.total)} icon={Clock} tone="brand" hint="registadas" />
        <DsStatCard label="Ativas" value={String(stats.active)} icon={Check} tone="success" hint="em operação" />
        <DsStatCard
          label="Colaboradores alocados"
          value={String(stats.employees)}
          icon={Users}
          tone="info"
          hint="soma das escalas ativas"
        />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por escala ou departamento…"
              aria-label="Buscar escalas"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={shiftFilter}
            onChange={(event) => setShiftFilter(event.target.value)}
            aria-label="Filtrar por turno"
            placeholder="Todos os turnos"
            options={SHIFT_OPTIONS.map((option) => ({ value: option, label: option }))}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={[
              { value: 'Ativa', label: 'Ativa' },
              { value: 'Inativa', label: 'Inativa' },
            ]}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {shifts.length} {shifts.length === 1 ? 'escala' : 'escalas'}
          </span>
        </div>

        {visibleShifts.length > 0 ? (
          <>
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

            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de escalas">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todas as escalas"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Escala</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Turno</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Dias</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Departamento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cobertura</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleShifts.map((shift) => {
                    const covered = shiftScopeEmployees(shift, employees).length;
                    const required = shiftRequiredHeadcount(shift, employees);
                    const short = covered < required;

                    return (
                      <tr
                        key={shift.id}
                        className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                      >
                        <td className="w-10 px-3 py-2.5">
                          <DsCheckbox
                            checked={selection.selectedIds.has(shift.id)}
                            onChange={() => selection.toggle(shift.id)}
                            ariaLabel={`Selecionar ${shift.name}`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="min-w-[210px]">
                            <p className="truncate text-ds-label font-semibold text-ds-ink">{shift.name}</p>
                            <p className="truncate text-ds-xs text-ds-muted">{shift.notes || 'Sem observações'}</p>
                          </div>
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge tone="brand">{shift.shift}</DsBadge>
                          <span className="mt-0.5 block text-ds-xs text-ds-muted tabular-nums">
                            {shift.startTime}–{shift.endTime} · pausa {shift.breakMinutes} min
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-body">
                          {shift.days.join(' · ')}
                        </td>
                        <td className="px-5 py-2.5 text-ds-label">{shift.department}</td>
                        <td className="px-5 py-2.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-ds-sm tabular-nums',
                              short ? 'font-semibold text-ds-warning-ink' : 'text-ds-muted'
                            )}
                          >
                            <Users aria-hidden="true" className="h-3.5 w-3.5" />
                            {covered} / {required}
                          </span>
                          {short && (
                            <span className="mt-0.5 block text-ds-xs text-ds-warning-ink">
                              faltam {required - covered}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge tone={shift.status === 'Ativa' ? 'success' : 'neutral'} dot>
                            {shift.status}
                          </DsBadge>
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openRoster(shift)}
                              aria-label={`Gerir roster de ${shift.name}`}
                              title="Roster"
                              className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-info-soft hover:text-ds-info-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                            >
                              <Users className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(shift)}
                              aria-label={`Editar ${shift.name}`}
                              title="Editar"
                              className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(shift)}
                              aria-label={`Eliminar ${shift.name}`}
                              title="Eliminar"
                              className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleShifts.length} de {visibleShifts.length}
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
              <Clock className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhuma escala encontrada</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie uma nova escala.</p>
            <DsButton variant="secondary" className="mt-2" onClick={clearFilters}>
              Limpar filtros
            </DsButton>
          </div>
        )}
      </DsCard>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar escalas"
        description={
          <>
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{selection.count}</strong> escala(s),
            incluindo o roster associado? Esta ação não pode ser desfeita.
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
              <span className="font-semibold text-ds-ink">Cobertura em {formatDateShort(rosterDate)}</span>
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
              {weekdayLabel(rosterDate)} · template {rosterTemplate.length} · roster {rosterAssignments.length}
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
                    className="grid h-[28px] w-[28px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {rosterTemplate.length > 0 && (
            <div>
              <p className="mb-1.5 text-ds-micro font-bold uppercase text-ds-muted">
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
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{deleteTarget?.name}</strong>? O
            roster desta escala também será removido.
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
