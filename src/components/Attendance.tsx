import { toast } from 'sonner';
import { useEffect, useMemo, useState } from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CalendarCheck2,
  Check,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Timer,
  Trash2,
  UserCheck,
} from 'lucide-react';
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
  DsButton,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsSelect,
  DsTextarea,
} from './ds';
import './employees-redesign.css';
import './attendance-redesign.css';

const STATUSES: AttendanceRecord['status'][] = ['Presente', 'Atraso', 'Ausente', 'Férias'];

const STATUS_CLASS: Record<AttendanceRecord['status'], string> = {
  Presente: 'ok',
  Atraso: 'warn',
  Ausente: 'bad',
  'Férias': 'info',
};

const STATUS_COLOR: Record<AttendanceRecord['status'], string> = {
  Presente: '#6ee7b7',
  Atraso: '#fbbf24',
  Ausente: '#fb7185',
  'Férias': '#7dd3fc',
};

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

const initials = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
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
  const submitLabel = record ? 'Guardar alterações' : 'Registar ponto';

  const employeeOk = Boolean(values.employeeId);
  const dateOk = Boolean(values.date);
  const timeOk = !needsTime || Boolean(values.entry);
  const readyOk = employeeOk && dateOk && timeOk;

  const checklist = [
    { label: 'Colaborador escolhido', ok: employeeOk },
    { label: 'Data definida', ok: dateOk },
    {
      label: needsTime ? 'Hora de entrada' : 'Horário não aplicável',
      ok: timeOk,
    },
    { label: record ? 'Pronto para guardar' : 'Pronto para registar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'colaborador', ok: employeeOk },
    { label: 'data', ok: dateOk },
    ...(needsTime ? [{ label: 'entrada', ok: Boolean(values.entry) }] : []),
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  return (
    <div className="emp-page att-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="att-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="att-form-title">{record ? 'Editar registo' : 'Registar ponto'}</h1>
              <p className="lead">
                {record
                  ? `Atualize o registo de ${record.employee}.`
                  : 'Indique o colaborador, a data e os horários do dia.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="att-form" className="btn-primary">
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
                <span className="queue-title">Progresso do registo</span>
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

        <form id="att-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <Clock className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Registo</h2>
                    <p className="sec-sub">Colaborador, data, estado e horários do dia</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Colaborador"
                      htmlFor="attendance-employee"
                      required
                      error={errors.employee}
                      hint="O departamento é preenchido automaticamente."
                    >
                      <DsSelect
                        id="attendance-employee"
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
                      label="Data"
                      htmlFor="attendance-date"
                      required
                      error={errors.date}
                      hint="Dia a que o registo se refere."
                    >
                      <DsInput
                        id="attendance-date"
                        type="date"
                        value={values.date}
                        onChange={(event) => update('date', event.target.value)}
                        invalid={Boolean(errors.date)}
                      />
                    </DsField>

                    <DsField
                      label="Estado"
                      required
                      hint="O atraso é calculado pela hora de entrada e pela tolerância da escala."
                      className="span-2"
                    >
                      <div className="seg" role="radiogroup" aria-label="Estado do registo">
                        {STATUSES.map((status) => (
                          <label key={status} className={values.status === status ? 'on' : ''}>
                            <input
                              type="radio"
                              name="attendance-status"
                              value={status}
                              checked={values.status === status}
                              onChange={() => update('status', status)}
                            />
                            {status}
                          </label>
                        ))}
                      </div>
                    </DsField>

                    <DsField
                      label="Hora de entrada"
                      htmlFor="attendance-entry"
                      required={needsTime}
                      error={errors.entry}
                      hint={
                        needsTime
                          ? 'Hora a que o colaborador entrou.'
                          : 'Não aplicável a ausências e férias.'
                      }
                    >
                      <DsInput
                        id="attendance-entry"
                        type="time"
                        value={values.entry}
                        onChange={(event) => update('entry', event.target.value)}
                        invalid={Boolean(errors.entry)}
                        disabled={!needsTime}
                      />
                    </DsField>

                    <DsField
                      label="Hora de saída"
                      htmlFor="attendance-exit"
                      optional
                      error={errors.exit}
                      hint="A saída calcula o total do dia."
                    >
                      <DsInput
                        id="attendance-exit"
                        type="time"
                        value={values.exit}
                        onChange={(event) => update('exit', event.target.value)}
                        invalid={Boolean(errors.exit)}
                        disabled={!needsTime}
                      />
                    </DsField>

                    <DsField
                      label="Observações"
                      htmlFor="attendance-notes"
                      optional
                      hint="Justificação de atraso, ausência, trabalho remoto, etc."
                      className="span-2"
                    >
                      <DsTextarea
                        id="attendance-notes"
                        value={values.notes}
                        onChange={(event) => update('notes', event.target.value)}
                        rows={3}
                        placeholder="Justifique ausências e atrasos para evitar descontos na folha."
                      />
                    </DsField>
                  </div>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="att-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="att-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Como o registo aparece na frequência</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    <span className="role-ico lg tint-brand" aria-hidden="true">
                      <Clock className="ic" />
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">{values.employee || 'Colaborador'}</p>
                      <p className="side-meta">
                        {values.date ? formatDate(values.date) : 'Sem data'} ·{' '}
                        {values.status.toLowerCase()}
                      </p>
                      <div className="side-chips">
                        <span className={`pill ${STATUS_CLASS[values.status]}`}>
                          <i />
                          {values.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Data</span>
                      <b className="num">{values.date ? formatDate(values.date) : '—'}</b>
                    </div>
                    <div className="mrow">
                      <span>Entrada</span>
                      <b className="num">{needsTime && values.entry ? values.entry : '—'}</b>
                    </div>
                    <div className="mrow">
                      <span>Saída</span>
                      <b className="num">{needsTime && values.exit ? values.exit : '—'}</b>
                    </div>
                    <div className="mrow total">
                      <span>Total do dia</span>
                      <b className="num">{needsTime ? total : '—'}</b>
                    </div>
                  </div>

                  <p className="side-desc">
                    {values.notes.trim() || 'Sem observações.'}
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
                  <strong>Ligado à folha e às escalas</strong>
                  <p>
                    As horas registadas e a tolerância da escala definem atrasos e faltas. Os
                    descontos seguem para a folha do período atual.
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

const expectedState = (item: ExpectedShift) => {
  if (item.onLeave) return { label: 'Férias aprovadas', cls: 'info' };
  if (item.hasRecord) return { label: 'Registado', cls: 'ok' };
  return { label: 'Por registar', cls: 'warn' };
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
  const [view, setView] = useState<'list' | 'form' | 'settings' | 'import'>('list');
  const [showSimulation, setShowSimulation] = useState(false);
  const latestImport = punchImports[0] ?? null;
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [initial, setInitial] = useState<{ employeeId?: string; date?: string } | undefined>();
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState(today);
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const todayLabel = getTodayLabel();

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
    const absent = visibleRecords.filter((record) => record.status === 'Ausente').length;
    const leave = visibleRecords.filter((record) => record.status === 'Férias').length;
    const totalMinutes = visibleRecords.reduce(
      (sum, record) => sum + (workMinutes(record.entry, record.exit) ?? 0),
      0
    );

    return { total: visibleRecords.length, present, late, absent, leave, hours: totalMinutes };
  }, [visibleRecords]);

  const byStatus = STATUSES.map((status) => ({
    status,
    count: stats[status === 'Presente' ? 'present' : status === 'Atraso' ? 'late' : status === 'Ausente' ? 'absent' : 'leave'],
  }));

  const expected = useMemo(() => expectedRoster(dateFilter), [expectedRoster, dateFilter]);
  const missing = expected.filter((item) => !item.onLeave && !item.hasRecord);

  const lead =
    stats.total === 0
      ? `Sem registos para ${formatDateHuman(dateFilter)}. Registe o ponto ou importe o ficheiro do relógio.`
      : `${stats.total} ${stats.total === 1 ? 'registo' : 'registos'} no período: ${stats.present} presente(s), ${stats.late} atraso(s), ${stats.absent} ausente(s) e ${stats.leave} de férias. ${missing.length} pessoa(s) da escala ainda por registar.`;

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

  if (view === 'import') {
    return <AttendanceImportDialog onClose={() => setView('list')} />;
  }

  if (view === 'form') {
    return <AttendanceForm record={editing} initial={initial} onSubmit={saveRecord} onCancel={closeForm} />;
  }

  return (
    <div className="emp-page att-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="att-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="att-hero-title">Frequência</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={() => openCreate({ date: dateFilter })}>
                  <Plus className="ic" />
                  Registar ponto
                </button>
                <button type="button" className="btn-ghost" onClick={() => setView('import')}>
                  <FileSpreadsheet className="ic" />
                  Importar ficheiro
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowSimulation(true)}
                  disabled={!latestImport}
                  title={
                    latestImport
                      ? 'Ver os descontos antes de gerar a folha'
                      : 'Importe primeiro o ficheiro de assiduidade'
                  }
                  style={latestImport ? undefined : { opacity: 0.5, cursor: 'default' }}
                >
                  <Calculator className="ic" />
                  Simular na folha
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Resumo dos registos">
              <div className="queue-head">
                <span className="queue-title">Registos do período</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'registo' : 'registos'}</span>
              </div>
              {stats.total > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {byStatus.map((item) =>
                    item.count > 0 ? (
                      <i
                        key={item.status}
                        style={{
                          width: `${(item.count / stats.total) * 100}%`,
                          background: STATUS_COLOR[item.status],
                        }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <div className="queue-foot">
                {byStatus.map((item) => (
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
        <section className="summary" aria-label="Resumo da frequência">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <ClipboardCheck className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Registos</p>
              <p className="value">{stats.total}</p>
              <p className="hint">no dia/pesquisa atual</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <UserCheck className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Presenças</p>
              <p className="value">{stats.present}</p>
              <p className="hint">pontos completos</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Atrasos</p>
              <p className="value">{stats.late}</p>
              <p className="hint">acima da tolerância</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Timer className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Horas registadas</p>
              <p className="value">{stats.hours > 0 ? formatDuration(stats.hours) : '—'}</p>
              <p className="hint">soma de entrada/saída</p>
            </div>
          </div>
        </section>

        {/* Escala esperada */}
        <section className="card" aria-labelledby="att-exp-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="att-exp-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CalendarCheck2 className="ic" style={{ width: 17, height: 17, color: 'var(--brand)' }} />
                Escala esperada · {formatDateHuman(dateFilter)}
              </h2>
              <p className="card-sub">
                {expected.length} pessoa(s) previstas · {missing.length} por registar
              </p>
            </div>
            <input
              type="date"
              className="cv-input"
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
              aria-label="Dia da escala esperada"
            />
          </div>

          {expected.length === 0 ? (
            <p className="exp-empty">
              Sem escalas ativas previstas para este dia. As escalas atribuem o template e o roster
              por dia.
            </p>
          ) : (
            <ul className="exp-list" style={{ marginTop: 14 }}>
              {expected.map((item) => {
                const state = expectedState(item);
                return (
                  <li key={`${item.shiftId}-${item.employeeId}`} className="exp-row">
                    <span className="av t-brand" aria-hidden="true">
                      {initials(item.employee)}
                    </span>
                    <div className="exp-main">
                      <p className="exp-name">{item.employee}</p>
                      <p className="exp-meta">
                        {item.department} · {item.shiftName} · {item.startTime}–{item.endTime}
                      </p>
                    </div>
                    <span className={`pill ${state.cls}`}>
                      <i />
                      {state.label}
                    </span>
                    {!item.onLeave && !item.hasRecord && (
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => openCreate({ employeeId: item.employeeId, date: dateFilter })}
                      >
                        Registar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Assiduidade importada */}
        {latestImport && <AttendanceCalendar punchImport={latestImport} />}

        {/* Registos */}
        <section className="card" id="att-records" aria-labelledby="att-rec-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="att-rec-title">
                Registos de frequência
              </h2>
              <p className="card-sub">
                Entradas, saídas e justificações do dia. Cada registo liga o ponto à folha.
              </p>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => openCreate({ date: dateFilter })}
            >
              + Registar ponto
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                id="attendance-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por colaborador… ( / )"
                aria-label="Buscar registos"
              />
            </label>
            <input
              type="date"
              className="cv-input"
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
              aria-label="Filtrar por data"
            />
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos os estados</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <span className="tbl-count">
              {visibleRecords.length} {visibleRecords.length === 1 ? 'registo' : 'registos'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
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
            </div>
          )}

          {visibleRecords.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Registos de frequência">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os registos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Colaborador</th>
                      <th scope="col">Data</th>
                      <th scope="col">Entrada</th>
                      <th scope="col">Saída</th>
                      <th scope="col">Horas</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRecords.map((record) => (
                      <tr key={record.id} className={record.status === 'Ausente' ? 'is-off' : ''}>
                        <td>
                          <DsCheckbox
                            checked={selection.selectedIds.has(record.id)}
                            onChange={() => selection.toggle(record.id)}
                            ariaLabel={`Selecionar registo de ${record.employee}`}
                            className="emp-check"
                          />
                        </td>
                        <td>
                          <div className="who">
                            <span className="av t-brand" aria-hidden="true">
                              {initials(record.employee)}
                            </span>
                            <div className="min-w-0">
                              <strong>{record.employee}</strong>
                              <span>{record.department || '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="date-cell">{formatDate(record.date)}</td>
                        <td className="time">{record.entry || '—'}</td>
                        <td className="time">{record.exit || '—'}</td>
                        <td className="time">{formatDuration(workMinutes(record.entry, record.exit))}</td>
                        <td>
                          <span className={`pill ${STATUS_CLASS[record.status]}`}>
                            <i />
                            {record.status}
                          </span>
                          {record.notes && (
                            <span className="notes" title={record.notes}>
                              {record.notes}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => openEdit(record)}
                              aria-label={`Editar registo de ${record.employee}`}
                              title="Editar"
                            >
                              <Pencil className="ic" />
                            </button>
                            <button
                              type="button"
                              className="ico-act danger"
                              onClick={() => setDeleteTarget(record)}
                              aria-label={`Eliminar registo de ${record.employee}`}
                              title="Eliminar"
                            >
                              <Trash2 className="ic" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Cartões para ecrãs pequenos. */}
              <div className="m-cards" aria-label="Registos de frequência">
                {visibleRecords.map((record) => {
                  const minutes = workMinutes(record.entry, record.exit);
                  return (
                    <div key={record.id} className="m-item">
                      <div className="m-top">
                        <span className="av t-brand" aria-hidden="true">
                          {initials(record.employee)}
                        </span>
                        <div className="m-id">
                          <div className="m-name">
                            <strong>{record.employee}</strong>
                            <span className={`pill ${STATUS_CLASS[record.status]}`}>
                              <i />
                              {record.status}
                            </span>
                          </div>
                          <p className="m-meta">
                            {formatDateShort(record.date)}
                            {record.entry ? ` · ${record.entry}` : ''}
                            {record.exit ? `–${record.exit}` : ''}
                            {minutes !== null
                              ? ` · ${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
                              : ''}
                          </p>
                          {record.notes ? (
                            <p className="m-meta">Nota: {record.notes}</p>
                          ) : (
                            <p className="m-meta">Sem justificação.</p>
                          )}
                        </div>
                      </div>
                      <div className="m-acts">
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openEdit(record)}
                        >
                          <Pencil className="ic" />
                          {record.status === 'Atraso' || record.status === 'Ausente'
                            ? 'Justificar'
                            : 'Editar'}
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => setDeleteTarget(record)}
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
                  Mostrando 1–{visibleRecords.length} de {visibleRecords.length}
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
                <ClipboardCheck className="ic" />
              </span>
              <h3>Nenhum registo encontrado</h3>
              <p>Registe o ponto de {formatDateShort(dateFilter)}.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Ver hoje
                </button>
                <button type="button" className="btn-line sm" onClick={() => openCreate()}>
                  <Plus className="ic" />
                  Registar ponto
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Resumo por estado + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="att-mix-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="att-mix-title">
                  Resumo por estado
                </h2>
                <p className="card-sub">Distribuição dos registos do dia/pesquisa atual</p>
              </div>
              <button type="button" className="link-btn" onClick={() => setView('settings')}>
                <Settings2 className="ic" style={{ display: 'inline', width: 13, height: 13, verticalAlign: '-2px' }} />{' '}
                Configurações
              </button>
            </div>
            <div className="card-body">
              {byStatus.map((item) => (
                <div key={item.status} className="dep">
                  <div className="dep-top">
                    <span className={`pill ${STATUS_CLASS[item.status]}`}>
                      <i />
                      {item.status}
                    </span>
                    <span className="dep-count">
                      {item.count} {item.count === 1 ? 'registo' : 'registos'}
                    </span>
                    <span className="dep-val num">
                      {stats.total > 0 ? Math.round((item.count / stats.total) * 100) : 0}%
                    </span>
                  </div>
                  <div className="dep-bar">
                    <i
                      style={{
                        width: `${stats.total > 0 ? (item.count / stats.total) * 100 : 0}%`,
                        background: STATUS_COLOR[item.status],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="att-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="att-actions-title">
                    Ações rápidas
                  </h2>
                  <p className="card-sub">O que costumas fazer nesta área</p>
                </div>
              </div>
              <div className="card-body">
                <div className="actions">
                  <button type="button" className="action" onClick={() => openCreate({ date: dateFilter })}>
                    <span className="action-ico tint-brand">
                      <Plus className="ic" />
                    </span>
                    <span className="action-label">Registar ponto</span>
                  </button>
                  <button type="button" className="action" onClick={() => setView('import')}>
                    <span className="action-ico tint-info">
                      <FileSpreadsheet className="ic" />
                    </span>
                    <span className="action-label">Importar ficheiro</span>
                  </button>
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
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
                <strong>Ligado à folha e às escalas</strong>
                <p>
                  A escala esperada mostra quem devia registar ponto. Atrasos acima da tolerância e
                  faltas sem justificação passam para a folha do período.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar registos"
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{selection.count}</strong> registo(s) de frequência?
            Esta ação não pode ser desfeita.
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

      <AttendancePayrollSimulation
        open={showSimulation}
        punchImport={latestImport}
        onClose={() => setShowSimulation(false)}
      />
    </div>
  );
}
