import { toast } from 'sonner';
import {useEffect, useMemo, useState} from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import type { FormEvent } from 'react';
import { Calculator, CalendarCheck2, Check, ClipboardCheck, Clock, Download, FileSpreadsheet, Pencil, Plus, Search, Settings2, Timer, Trash2, UserCheck } from 'lucide-react';
import type { AttendanceRecord } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateShort, formatDateHuman } from '../lib/dates';
import { useHr } from '../store/hr';
import type { ExpectedShift } from '../store/hr';
import AttendanceSettings from './AttendanceSettings';
import AttendanceCalendar from './AttendanceCalendar';
import AttendanceImportDialog from './AttendanceImportDialog';
import AttendancePayrollSimulation from './AttendancePayrollSimulation';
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
  DsSegmented,
  DsSelect,
  DsStatCard,
  DsTextarea,
} from './ds';

const STATUSES: AttendanceRecord['status'][] = ['Presente', 'Atraso', 'Ausente', 'Férias'];

const toMinutes = (time: string) => {
  if (!time) return null;
  const [hours, mins] = time.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return null;
  return hours * 60 + mins;
};

const workMinutes = (entry: string, exit: string) => {
  const start = toMinutes(entry);
  const end = toMinutes(exit);
  if (start === null || end === null || end < start) return null;
  return end - start;
};

const formatDuration = (total: number | null) => {
  if (total === null) return '—';
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
};

const formatDate = (iso: string) => {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
};

const STATUS_TONE: Record<AttendanceRecord['status'], 'success' | 'warning' | 'danger' | 'info'> = {
  Presente: 'success',
  Atraso: 'warning',
  Ausente: 'danger',
  'Férias': 'info',
};

interface FormValues {
  employeeId: string;
  employee: string;
  date: string;
  entry: string;
  exit: string;
  status: AttendanceRecord['status'];
  notes: string;
}

type FormErrors = Partial<Record<'employee' | 'date' | 'entry' | 'exit', string>>;

const today = () => new Date().toISOString().slice(0, 10);

const toFormValues = (
  record: AttendanceRecord | null,
  initial?: { employeeId?: string; date?: string }
): FormValues => ({
  employeeId: record?.employeeId ?? initial?.employeeId ?? '',
  employee: record?.employee ?? '',
  date: record?.date ?? initial?.date ?? today(),
  entry: record?.entry ?? '',
  exit: record?.exit ?? '',
  status: record?.status ?? 'Presente',
  notes: record?.notes ?? '',
});

interface AttendanceFormProps {
  record: AttendanceRecord | null;
  initial?: { employeeId?: string; date?: string };
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function AttendanceForm({ record, initial, onSubmit, onCancel }: AttendanceFormProps) {
  const { employees } = useHr();
  const [values, setValues] = useState<FormValues>(() => {
    const base = toFormValues(record, initial);
    const employee = employees.find((item) => item.id === base.employeeId);
    return { ...base, employee: base.employee || employee?.name || '' };
  });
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
    }));
  };

  const needsTime = values.status === 'Presente' || values.status === 'Atraso';

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (!values.employeeId) next.employee = 'Selecione um colaborador.';
    if (!values.date) next.date = 'Indique a data.';
    if (needsTime && !values.entry) next.entry = 'Indique a hora de entrada.';

    if (values.entry && values.exit) {
      const start = toMinutes(values.entry);
      const end = toMinutes(values.exit);
      if (start !== null && end !== null && end < start) next.exit = 'A saída deve ser depois da entrada.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`attendance-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const total = formatDuration(workMinutes(values.entry, values.exit));

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Registo</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Colaborador" htmlFor="attendance-employee" required error={errors.employee} hint="O departamento é preenchido automaticamente.">
                <DsSelect
                  id="attendance-employee"
                  value={values.employeeId}
                  onChange={(event) => selectEmployee(event.target.value)}
                  invalid={Boolean(errors.employee)}
                  placeholder="Selecionar colaborador"
                  options={employees.map((employee) => ({ value: employee.id, label: employee.name }))}
                />
              </DsField>

              <DsField label="Data" htmlFor="attendance-date" required error={errors.date} hint="Dia a que o registo se refere.">
                <DsInput
                  id="attendance-date"
                  type="date"
                  value={values.date}
                  onChange={(event) => update('date', event.target.value)}
                  invalid={Boolean(errors.date)}
                />
              </DsField>

              <DsField label="Estado" required hint="O atraso é calculado pela hora de entrada e pela tolerância da escala.">
                <DsSegmented
                  name="attendance-status"
                  value={values.status}
                  onChange={(value) => update('status', value as AttendanceRecord['status'])}
                  options={STATUSES.map((status) => ({ value: status, label: status }))}
                  ariaLabel="Estado do registo"
                />
              </DsField>

              <DsField label="Horário" optional hint={needsTime ? 'Entrada obrigatória; a saída calcula o total do dia.' : 'Não aplicável a ausências e férias.'}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="attendance-entry" className="mb-1.5 block text-ds-xs font-semibold text-ds-muted">
                      Entrada
                    </label>
                    <DsInput
                      id="attendance-entry"
                      type="time"
                      value={values.entry}
                      onChange={(event) => update('entry', event.target.value)}
                      invalid={Boolean(errors.entry)}
                      disabled={!needsTime}
                    />
                    {errors.entry && <span className="mt-1 block text-ds-xs text-ds-danger-ink">{errors.entry}</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="attendance-exit" className="mb-1.5 block text-ds-xs font-semibold text-ds-muted">
                      Saída <span className="font-medium text-ds-subtle">opcional</span>
                    </label>
                    <DsInput
                      id="attendance-exit"
                      type="time"
                      value={values.exit}
                      onChange={(event) => update('exit', event.target.value)}
                      invalid={Boolean(errors.exit)}
                      disabled={!needsTime}
                    />
                    {errors.exit && <span className="mt-1 block text-ds-xs text-ds-danger-ink">{errors.exit}</span>}
                  </div>
                  <div className="flex min-w-[96px] flex-col justify-center gap-1 rounded-ds-sm border border-dashed border-ds-line-strong px-3.5 py-2">
                    <span className="text-ds-micro font-bold text-ds-muted">Total</span>
                    <strong className="text-ds-label text-ds-ink tabular-nums">{total}</strong>
                  </div>
                </div>
              </DsField>

              <DsField label="Observações" htmlFor="attendance-notes" optional hint="Justificação de atraso, ausência, trabalho remoto, etc." className="md:col-span-2">
                <DsTextarea
                  id="attendance-notes"
                  value={values.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  rows={3}
                  placeholder="Justifique ausências e atrasos para evitar descontos na folha."
                />
              </DsField>
            </div>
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
            {record ? 'Guardar alterações' : 'Registar ponto'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

const expectedState = (item: ExpectedShift) => {
  if (item.onLeave) return { label: 'Férias aprovadas', tone: 'info' as const };
  if (item.hasRecord) return { label: 'Registado', tone: 'success' as const };
  return { label: 'Por registar', tone: 'warning' as const };
};

export default function Attendance() {
  const {
    attendance: records,
    addAttendance,
    updateAttendance,
    deleteAttendance,
    expectedRoster,
    punchImports,
  } = useHr();
  const [view, setView] = useState<'list' | 'form' | 'settings'>('list');
  const [showImport, setShowImport] = useState(false);
  const [showSimulation, setShowSimulation] = useState(false);
  const latestImport = punchImports[0] ?? null;
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [initial, setInitial] = useState<{ employeeId?: string; date?: string } | undefined>();
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState(today);
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);


  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase();

    return records.filter((record) => {
      const matchesQuery = !query || record.employee.toLowerCase().includes(query);
      const matchesDate = !dateFilter || record.date === dateFilter;
      const matchesStatus = !statusFilter || record.status === statusFilter;

      return matchesQuery && matchesDate && matchesStatus;
    });
  }, [records, search, dateFilter, statusFilter]);

  const selection = useTableSelection(visibleRecords, (record) => record.id);

  const bulkSetStatus = (status: AttendanceRecord['status']) => {
    const targets = selection.selectedItems.filter((record) => record.status !== status);
    if (targets.length === 0) {
      toast('Os registos selecionados já estão nesse estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((record) => {
      const { id, ...draft } = record;
      const result = updateAttendance(id, { ...draft, status });
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o registo.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} registo(s) marcado(s) como ${status}.`
        : `${okCount} de ${targets.length} atualizado(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((record) => {
      const result = deleteAttendance(record.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o registo.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} registo(s) eliminado(s).`
        : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(() => {
    const present = visibleRecords.filter((record) => record.status === 'Presente').length;
    const late = visibleRecords.filter((record) => record.status === 'Atraso').length;
    const totalMinutes = visibleRecords.reduce(
      (sum, record) => sum + (workMinutes(record.entry, record.exit) ?? 0),
      0
    );

    return { total: visibleRecords.length, present, late, hours: totalMinutes };
  }, [visibleRecords]);

  const expected = useMemo(() => expectedRoster(dateFilter), [expectedRoster, dateFilter]);
  const missing = expected.filter((item) => !item.onLeave && !item.hasRecord);

  const openCreate = (prefill?: { employeeId?: string; date?: string }) => {
    setEditing(null);
    setInitial(prefill);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (record: AttendanceRecord) => {
    setEditing(record);
    setInitial(undefined);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setInitial(undefined);
    setView('list');
  };

  // Deep link: uma notificação abre diretamente o registo para justificar.
  useEffect(() => {
    const id = consumeFocus('attendance');
    if (!id) return;
    const target = records.find((record) => record.id === id);
    if (!target) return;
    setDateFilter(target.date);
    setEditing(target);
    setInitial(undefined);
    setView('form');
    // Só corre ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useListShortcuts({
    searchId: 'attendance-search',
    onNew: () => openCreate(),
    enabled: view === 'list' && deleteTarget === null && bulkDeleteOpen === false,
  });

  const saveRecord = (values: FormValues) => {
    const needsTime = values.status === 'Presente' || values.status === 'Atraso';

    const data = {
      employeeId: values.employeeId,
      employee: values.employee,
      department: '',
      date: values.date,
      entry: needsTime ? values.entry : '',
      exit: needsTime ? values.exit : '',
      status: values.status,
      notes: values.notes.trim(),
    };

    const result = editing ? updateAttendance(editing.id, data) : addAttendance(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o registo.');
      return;
    }

    toast(
      editing
        ? 'Registo atualizado com sucesso.'
        : values.status === 'Atraso'
          ? 'Ponto registado como atraso pela tolerância da escala.'
          : 'Ponto registado com sucesso.'
    );
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteAttendance(deleteTarget.id);
    toast(
      result.ok
        ? `Registo de ${deleteTarget.employee} eliminado.`
        : result.error ?? 'Não foi possível eliminar o registo.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleRecords.length === 0) {
      toast('Não há registos para exportar.');
      return;
    }

    exportCsv(csvFilename('frequencia'), visibleRecords, [
      { header: 'Colaborador', value: (record) => record.employee },
      { header: 'Departamento', value: (record) => record.department },
      { header: 'Data', value: (record) => record.date },
      { header: 'Entrada', value: (record) => record.entry },
      { header: 'Saida', value: (record) => record.exit },
      {
        header: 'Horas',
        value: (record) => {
          const minutes = workMinutes(record.entry, record.exit);
          return minutes === null ? '' : (minutes / 60).toFixed(2);
        },
      },
      { header: 'Estado', value: (record) => record.status },
      { header: 'Observacoes', value: (record) => record.notes },
    ]);
    toast(`Exportados ${visibleRecords.length} registo(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setDateFilter(today());
    setStatusFilter('');
  };

  if (view === 'settings') {
    return <AttendanceSettings onBack={() => setView('list')} />;
  }

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar registo' : 'Registar ponto'}
          description={
            editing
              ? `Atualize o registo de ${editing.employee}.`
              : 'Indique o colaborador, a data e os horários do dia.'
          }
        />
        <AttendanceForm record={editing} initial={initial} onSubmit={saveRecord} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Frequência"
        description="Registe entradas e saídas, valide a escala esperada do dia e justifique exceções."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setView('settings')}>
              <Settings2 className="h-4 w-4" />
              Configurações
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton
              variant="secondary"
              size="md"
              onClick={() => setShowSimulation(true)}
              disabled={!latestImport}
              title={latestImport ? 'Ver os descontos antes de gerar a folha' : 'Importe primeiro o ficheiro de assiduidade'}
            >
              <Calculator className="h-4 w-4" />
              Simular na folha
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={() => setShowImport(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Importar ficheiro
            </DsButton>
            <DsButton variant="primary" size="md" onClick={() => openCreate({ date: dateFilter })}>
              <Plus className="h-4 w-4" />
              Registar ponto
            </DsButton>
          </>
        }
      />

      {latestImport && <AttendanceCalendar punchImport={latestImport} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Registos" value={String(stats.total)} icon={ClipboardCheck} tone="brand" hint="no dia/pesquisa atual" />
        <DsStatCard label="Presenças" value={String(stats.present)} icon={UserCheck} tone="success" hint="pontos completos" />
        <DsStatCard label="Atrasos" value={String(stats.late)} icon={Clock} tone="warning" hint="acima da tolerância" />
        <DsStatCard
          label="Horas registadas"
          value={stats.hours > 0 ? formatDuration(stats.hours) : '—'}
          icon={Timer}
          tone="info"
          hint="soma de entrada/saída"
        />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ds-line-soft px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-ds-label font-bold text-ds-ink">
              <CalendarCheck2 className="h-4 w-4 text-ds-brand" />
              Escala esperada · {formatDateHuman(dateFilter)}
            </h2>
            <p className="mt-0.5 text-ds-xs text-ds-muted">
              {expected.length} pessoa(s) previstas · {missing.length} por registar
            </p>
          </div>
          <DsInput
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            aria-label="Dia da escala esperada"
            className="h-[34px] w-auto text-ds-sm"
          />
        </div>

        {expected.length === 0 ? (
          <div className="px-5 py-6 text-center text-ds-sm text-ds-muted">
            Sem escalas ativas previstas para este dia. As escalas atribuem o template e o roster por dia.
          </div>
        ) : (
          <ul className="divide-y divide-ds-line-soft">
            {expected.map((item) => {
              const state = expectedState(item);
              return (
                <li key={`${item.shiftId}-${item.employeeId}`} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                  <DsAvatar name={item.employee} size="md" />
                  <div className="min-w-[170px] flex-1">
                    <p className="text-ds-label font-semibold text-ds-ink">{item.employee}</p>
                    <p className="text-ds-xs text-ds-muted">
                      {item.department} · {item.shiftName} · {item.startTime}–{item.endTime}
                    </p>
                  </div>
                  <DsBadge tone={state.tone} dot>
                    {state.label}
                  </DsBadge>
                  {!item.onLeave && !item.hasRecord && (
                    <DsButton
                      variant="secondary"
                      size="sm"
                      onClick={() => openCreate({ employeeId: item.employeeId, date: dateFilter })}
                    >
                      Registar
                    </DsButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DsCard>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              id="attendance-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por colaborador… ( / )"
              aria-label="Buscar registos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsInput
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            aria-label="Filtrar por data"
            className="h-[34px] w-auto text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={STATUSES.map((status) => ({ value: status, label: status }))}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {visibleRecords.length} {visibleRecords.length === 1 ? 'registo' : 'registos'}
          </span>
        </div>

        {visibleRecords.length > 0 ? (
          <>
            <DsBulkBar count={selection.count} onClear={selection.clear}>
              <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Presente')}>
                <Check className="h-3.5 w-3.5" />
                Marcar Presente
              </DsButton>
              <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Ausente')}>
                Marcar Ausente
              </DsButton>
              <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar
              </DsButton>
            </DsBulkBar>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left" aria-label="Registos de frequência">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todos os registos"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Colaborador</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Data</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Entrada</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Saída</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Horas</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRecords.map((record) => (
                    <tr
                      key={record.id}
                      className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                    >
                      <td className="w-10 px-3 py-2.5">
                        <DsCheckbox
                          checked={selection.selectedIds.has(record.id)}
                          onChange={() => selection.toggle(record.id)}
                          ariaLabel={`Selecionar registo de ${record.employee}`}
                        />
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex min-w-[200px] items-center gap-2.5">
                          <DsAvatar name={record.employee} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-ds-label font-semibold text-ds-ink">{record.employee}</p>
                            <p className="truncate text-ds-xs text-ds-muted">{record.department}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {formatDate(record.date)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {record.entry || '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {record.exit || '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {formatDuration(workMinutes(record.entry, record.exit))}
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={STATUS_TONE[record.status]} dot>
                          {record.status}
                        </DsBadge>
                        {record.notes && (
                          <span
                            className="mt-1 block max-w-[190px] truncate text-ds-xs text-ds-subtle"
                            title={record.notes}
                          >
                            {record.notes}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(record)}
                            aria-label={`Editar registo de ${record.employee}`}
                            title="Editar"
                            className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(record)}
                            aria-label={`Eliminar registo de ${record.employee}`}
                            title="Eliminar"
                            className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cartões para ecrãs pequenos. */}
            <div className="divide-y divide-ds-line-soft md:hidden">
              {visibleRecords.map((record) => {
                const minutes = workMinutes(record.entry, record.exit);
                return (
                  <div key={record.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <DsAvatar name={record.employee} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">
                            {record.employee}
                          </p>
                          <DsBadge tone={STATUS_TONE[record.status]} dot>
                            {record.status}
                          </DsBadge>
                        </div>
                        <p className="mt-0.5 text-ds-xs text-ds-muted tabular-nums">
                          {formatDateShort(record.date)}
                          {record.entry ? ` · ${record.entry}` : ''}
                          {record.exit ? `–${record.exit}` : ''}
                          {minutes !== null ? ` · ${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m` : ''}
                        </p>
                        {record.notes ? (
                          <p className="mt-1 text-ds-xs text-ds-body">
                            <span className="font-semibold text-ds-muted">Nota: </span>
                            {record.notes}
                          </p>
                        ) : (
                          <p className="mt-1 text-ds-xs text-ds-subtle">Sem justificação.</p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                      <DsButton variant="secondary" size="sm" onClick={() => openEdit(record)}>
                        <Pencil className="h-3.5 w-3.5" />
                        {record.status === 'Atraso' || record.status === 'Ausente' ? 'Justificar' : 'Editar'}
                      </DsButton>
                      <DsButton variant="danger" size="sm" onClick={() => setDeleteTarget(record)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </DsButton>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleRecords.length} de {visibleRecords.length}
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
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum registo encontrado</h3>
            <p className="text-ds-label text-ds-muted">Registe o ponto de {formatDateShort(dateFilter)}.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <DsButton variant="secondary" onClick={clearFilters}>
                Ver hoje
              </DsButton>
              <DsButton variant="primary" onClick={() => openCreate()}>
                <Plus className="h-4 w-4" />
                Registar ponto
              </DsButton>
            </div>
          </div>
        )}
      </DsCard>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar registos"
        description={
          <>
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{selection.count}</strong> registo(s)
            de frequência? Esta ação não pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar registo"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar o registo de{' '}
            <strong className="text-ds-ink">
              {deleteTarget?.employee} ({formatDate(deleteTarget?.date ?? '')})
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

      <AttendanceImportDialog open={showImport} onClose={() => setShowImport(false)} />
      <AttendancePayrollSimulation
        open={showSimulation}
        punchImport={latestImport}
        onClose={() => setShowSimulation(false)}
      />
    </div>
  );
}
