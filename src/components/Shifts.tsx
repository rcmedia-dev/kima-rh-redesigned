import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Clock, Download, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { SHIFT_DAYS, SHIFT_TIMES, shiftDefaults } from '../mockData';
import type { Shift } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateShort, weekdayLabel } from '../lib/dates';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import {
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardFooter,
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

const toFormValues = (shift: Shift | null): FormValues => {
  const defaults = shiftDefaults(shift?.shift ?? 'Manhã');

  return {
    name: shift?.name ?? '',
    department: shift?.department ?? '',
    shift: shift?.shift ?? 'Manhã',
    days: shift?.days ?? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    employeeIds: shift?.employeeIds ?? [],
    notes: shift?.notes ?? '',
    active: shift ? shift.status === 'Ativa' : true,
    startTime: shift?.startTime ?? defaults.startTime,
    endTime: shift?.endTime ?? defaults.endTime,
    breakMinutes: String(shift?.breakMinutes ?? defaults.breakMinutes),
    toleranceMinutes: String(shift?.toleranceMinutes ?? defaults.toleranceMinutes),
    requiredHeadcount: String(shift?.requiredHeadcount ?? 1),
  };
};

interface ShiftFormProps {
  shift: Shift | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function ShiftForm({ shift, onSubmit, onCancel }: ShiftFormProps) {
  const { employees, departments } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(shift));
  const [errors, setErrors] = useState<FormErrors>({});

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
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

  const toggleEmployee = (employeeId: string) => {
    setValues((prev) => ({
      ...prev,
      employeeIds: prev.employeeIds.includes(employeeId)
        ? prev.employeeIds.filter((item) => item !== employeeId)
        : [...prev.employeeIds, employeeId],
    }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.name.trim().length < 3) next.name = 'Indique o nome da escala.';
    if (!values.department) next.department = 'Selecione um departamento.';
    if (values.days.length === 0) next.days = 'Selecione pelo menos um dia de trabalho.';
    if (!values.startTime) next.startTime = 'Indique a hora de início.';
    if (!values.endTime) next.endTime = 'Indique a hora de fim.';
    if (Number(values.requiredHeadcount) < 1) {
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

              <DsField label="Departamento" htmlFor="shift-department" required error={errors.department} hint="Área abrangida pela escala.">
                <DsSelect
                  id="shift-department"
                  value={values.department}
                  onChange={(event) => update('department', event.target.value)}
                  invalid={Boolean(errors.department)}
                  placeholder="Selecionar departamento"
                  options={departments.map((department) => ({ value: department.name, label: department.name }))}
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
                htmlFor="shift-requiredHeadcount"
                required
                error={errors.requiredHeadcount}
                hint="Base da comparação entre cobertura necessária e alocada."
                className="md:col-span-2"
              >
                <DsInput
                  id="shift-requiredHeadcount"
                  type="number"
                  min={1}
                  value={values.requiredHeadcount}
                  onChange={(event) => update('requiredHeadcount', event.target.value)}
                  invalid={Boolean(errors.requiredHeadcount)}
                />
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
                label="Equipa do template"
                optional
                hint="Pessoas previstas em todos os dias de trabalho. O roster por dia é gerido na lista."
                className="md:col-span-2"
              >
                {employees.length === 0 ? (
                  <p className="text-ds-sm text-ds-muted">Ainda não existem colaboradores.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {employees.map((employee) => {
                      const checked = values.employeeIds.includes(employee.id);

                      return (
                        <label key={employee.id} className="relative cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEmployee(employee.id)}
                            className="peer sr-only"
                          />
                          <span
                            className={cn(
                              'inline-flex h-[30px] items-center justify-center rounded-ds-sm border px-2.5 text-ds-sm font-semibold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ds-ring',
                              checked
                                ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
                                : 'border-ds-line-strong bg-ds-surface text-ds-muted'
                            )}
                          >
                            {employee.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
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
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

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

  const stats = useMemo(() => {
    const active = shifts.filter((shift) => shift.status === 'Ativa');
    return {
      total: shifts.length,
      active: active.length,
      employees: active.reduce((sum, shift) => sum + shift.employees, 0),
    };
  }, [shifts]);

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
    if (!rosterShift) return [];
    return rosterShift.days.includes(weekdayLabel(rosterDate)) ? rosterShift.employeeIds : [];
  }, [rosterShift, rosterDate]);

  const coveredPeople = useMemo(() => {
    if (!rosterShift) return 0;
    return new Set([...rosterTemplate, ...rosterAssignments.map((item) => item.employeeId)]).size;
  }, [rosterShift, rosterTemplate, rosterAssignments]);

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
    const data = {
      name: values.name.trim(),
      shift: values.shift,
      days: SHIFT_DAYS.filter((day) => values.days.includes(day)),
      department: values.department,
      employeeIds: values.employeeIds,
      startTime: values.startTime,
      endTime: values.endTime,
      breakMinutes: Number(values.breakMinutes) || 0,
      toleranceMinutes: Number(values.toleranceMinutes) || 0,
      requiredHeadcount: Math.max(1, Number(values.requiredHeadcount) || 1),
      notes: values.notes.trim(),
      status: (values.active ? 'Ativa' : 'Inativa') as Shift['status'],
    };

    const result = editing ? updateShift(editing.id, data) : addShift(data);

    if (!result.ok) {
      setToast(result.error ?? 'Não foi possível guardar a escala.');
      return;
    }

    setToast(editing ? 'Escala atualizada com sucesso.' : 'Escala criada com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteShift(deleteTarget.id);
    setToast(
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
      setToast(result.error ?? 'Não foi possível atribuir o colaborador.');
      return;
    }

    setToast('Colaborador atribuído ao roster.');
    setAssignmentEmployeeId('');
  };

  const removeAssignment = (id: string) => {
    const result = removeShiftAssignment(id);
    setToast(
      result.ok ? 'Atribuição removida do roster.' : result.error ?? 'Não foi possível remover.'
    );
  };

  const exportVisible = () => {
    if (visibleShifts.length === 0) {
      setToast('Não há escalas para exportar.');
      return;
    }

    exportCsv(csvFilename('escalas'), visibleShifts, [
      { header: 'Escala', value: (shift) => shift.name },
      { header: 'Turno', value: (shift) => shift.shift },
      { header: 'Inicio', value: (shift) => shift.startTime },
      { header: 'Fim', value: (shift) => shift.endTime },
      { header: 'Pausa (min)', value: (shift) => shift.breakMinutes },
      { header: 'Tolerancia (min)', value: (shift) => shift.toleranceMinutes },
      { header: 'Necessarios', value: (shift) => shift.requiredHeadcount },
      { header: 'Alocados', value: (shift) => shift.employees },
      { header: 'Dias', value: (shift) => shift.days.join(', ') },
      { header: 'Departamento', value: (shift) => shift.department },
      { header: 'Estado', value: (shift) => shift.status },
    ]);
    setToast(`Exportadas ${visibleShifts.length} escala(s) em CSV.`);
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
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de escalas">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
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
                    const short = shift.employees < shift.requiredHeadcount;

                    return (
                      <tr
                        key={shift.id}
                        className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                      >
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
                            {shift.employees} / {shift.requiredHeadcount}
                          </span>
                          {short && (
                            <span className="mt-0.5 block text-ds-xs text-ds-warning-ink">
                              faltam {shift.requiredHeadcount - shift.employees}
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
                  coveredPeople >= (rosterShift?.requiredHeadcount ?? 0)
                    ? 'text-ds-success-ink'
                    : 'text-ds-warning-ink'
                )}
              >
                {coveredPeople} de {rosterShift?.requiredHeadcount ?? 0} necessários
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
