import { toast } from 'sonner';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Megaphone,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import { EVENT_TYPES } from '../mockData';
import type { CalendarEvent } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateHuman } from '../lib/dates';
import { useHr } from '../store/hr';
import { Circulars } from './Circulars';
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
import './events-redesign.css';

const STATUSES: CalendarEvent['status'][] = ['Confirmado', 'Pendente', 'Cancelado'];

const TYPE_TONE: Record<CalendarEvent['type'], 'brand' | 'info' | 'warning' | 'neutral'> = {
  'Formação': 'brand',
  'Reunião': 'info',
  'Entrevista': 'warning',
  'Avaliação': 'neutral',
  'Evento interno': 'neutral',
};

const TYPE_CHIP: Record<CalendarEvent['type'], string> = {
  'Formação': 'brand',
  'Reunião': 'info',
  'Entrevista': 'amber',
  'Avaliação': 'mint',
  'Evento interno': 'neutral',
};

const TYPE_ICO: Record<CalendarEvent['type'], string> = {
  'Formação': 'tint-brand',
  'Reunião': 'tint-info',
  'Entrevista': 'tint-amber',
  'Avaliação': 'tint-mint',
  'Evento interno': 'tint-neutral',
};

const TYPE_BAR_GRADIENT: Record<CalendarEvent['type'], string> = {
  'Formação': 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  'Reunião': 'linear-gradient(90deg, #7dd3fc, #38bdf8)',
  'Entrevista': 'linear-gradient(90deg, #fcd34d, #f59e0b)',
  'Avaliação': 'linear-gradient(90deg, #6ee7b7, #10b981)',
  'Evento interno': 'linear-gradient(90deg, #cbd5e1, #94a3b8)',
};

const STATUS_TONE: Record<CalendarEvent['status'], 'success' | 'danger' | 'warning'> = {
  Confirmado: 'success',
  Cancelado: 'danger',
  Pendente: 'warning',
};

const STATUS_PILL: Record<CalendarEvent['status'], string> = {
  Confirmado: 'ok',
  Cancelado: 'bad',
  Pendente: 'warn',
};

const STATUS_COLOR: Record<CalendarEvent['status'], string> = {
  Confirmado: '#6ee7b7',
  Pendente: '#fbbf24',
  Cancelado: '#fb7185',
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

const toMinutes = (time: string) => {
  if (!time) return null;
  const [hours, mins] = time.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return null;
  return hours * 60 + mins;
};

const formatDuration = (start: string, end: string) => {
  const startMins = toMinutes(start);
  const endMins = toMinutes(end);
  if (startMins === null || endMins === null || endMins < startMins) return '—';
  const total = endMins - startMins;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins}min`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
};

interface FormValues {
  title: string;
  type: CalendarEvent['type'];
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  responsible: string;
  participantIds: string[];
  participants: string;
  status: CalendarEvent['status'];
  description: string;
}

type FormErrors = Partial<Record<'title' | 'date' | 'startTime' | 'endTime', string>>;

const toFormValues = (event: CalendarEvent | null): FormValues => ({
  title: event?.title ?? '',
  type: event?.type ?? 'Formação',
  date: event?.date ?? '',
  startTime: event?.startTime ?? '',
  endTime: event?.endTime ?? '',
  location: event?.location ?? '',
  responsible: event?.responsible ?? '',
  participantIds: event?.participantIds ?? [],
  participants: event && event.participants > 0 ? String(event.participants) : '',
  status: event?.status ?? 'Confirmado',
  description: event?.description ?? '',
});

interface EventFormProps {
  event: CalendarEvent | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
  onOpenCirculars: () => void;
}

function EventForm({ event, onSubmit, onCancel, onOpenCirculars }: EventFormProps) {
  const { employees } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(event));
  const [errors, setErrors] = useState<FormErrors>({});
  const todayLabel = getTodayLabel();

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const toggleParticipant = (employeeId: string) => {
    setValues((prev) => ({
      ...prev,
      participantIds: prev.participantIds.includes(employeeId)
        ? prev.participantIds.filter((id) => id !== employeeId)
        : [...prev.participantIds, employeeId],
    }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.title.trim().length < 3) next.title = 'Indique o título do evento.';
    if (!values.date) next.date = 'Indique a data do evento.';
    if (!values.startTime) next.startTime = 'Indique a hora de início.';

    if (values.startTime && values.endTime) {
      const start = toMinutes(values.startTime);
      const end = toMinutes(values.endTime);
      if (start !== null && end !== null && end < start) {
        next.endTime = 'O fim deve ser depois do início.';
      }
    }

    return next;
  };

  const handleSubmit = (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`event-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const duration = formatDuration(values.startTime, values.endTime);
  const titleOk = values.title.trim().length >= 3;
  const dateOk = Boolean(values.date);
  const timeOk =
    Boolean(values.startTime) &&
    (!values.endTime ||
      (() => {
        const start = toMinutes(values.startTime);
        const end = toMinutes(values.endTime);
        return start !== null && end !== null && end >= start;
      })());
  const readyOk = titleOk && dateOk && timeOk;

  const checklist = [
    { label: 'Título definido', ok: titleOk },
    { label: 'Data escolhida', ok: dateOk },
    { label: 'Horário válido', ok: timeOk },
    { label: event ? 'Pronto para guardar' : 'Pronto para criar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'título', ok: titleOk },
    { label: 'data', ok: dateOk },
    { label: 'hora de início', ok: timeOk },
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const totalParticipants =
    values.participantIds.length > 0
      ? values.participantIds.length
      : Math.max(0, Number(values.participants) || 0);
  const submitLabel = event ? 'Guardar alterações' : 'Criar evento';

  return (
    <div className="emp-page events-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="event-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <div className="hero-top">
                <p className="date">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                  {todayLabel}
                </p>
                <div className="hero-seg" role="tablist" aria-label="Secção de eventos e comunicados">
                  <button type="button" role="tab" aria-selected="true" className="on">
                    Eventos
                  </button>
                  <button type="button" role="tab" aria-selected="false" onClick={onOpenCirculars}>
                    Comunicados
                  </button>
                </div>
              </div>
              <h1 id="event-form-title">{event ? 'Editar evento' : 'Novo evento'}</h1>
              <p className="lead">
                {event
                  ? `Atualize a informação de ${event.title}. As alterações refletem-se na agenda e nas notificações.`
                  : 'Defina o tipo, a data, o horário e os responsáveis. Os campos com * são obrigatórios.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="event-form" className="btn-primary">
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
                <span className="queue-title">Progresso do evento</span>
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

        <form id="event-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <CalendarDays className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Detalhes do evento</h2>
                    <p className="sec-sub">Título, categoria, data, horário e convidados</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Título"
                      htmlFor="event-title"
                      required
                      error={errors.title}
                      hint="Nome apresentado na agenda e nas notificações."
                    >
                      <DsInput
                        id="event-title"
                        value={values.title}
                        onChange={(e) => update('title', e.target.value)}
                        invalid={Boolean(errors.title)}
                        placeholder="Ex.: Formação de Segurança"
                      />
                    </DsField>

                    <DsField
                      label="Tipo"
                      htmlFor="event-type"
                      required
                      hint="Categoria usada nos filtros e relatórios."
                    >
                      <DsSelect
                        id="event-type"
                        value={values.type}
                        onChange={(e) => update('type', e.target.value as CalendarEvent['type'])}
                        options={EVENT_TYPES.map((type) => ({ value: type, label: type }))}
                      />
                    </DsField>

                    <DsField
                      label="Data"
                      htmlFor="event-date"
                      required
                      error={errors.date}
                      hint={values.date ? formatDateHuman(values.date) : 'Escolha o dia do evento.'}
                    >
                      <DsInput
                        id="event-date"
                        type="date"
                        value={values.date}
                        onChange={(e) => update('date', e.target.value)}
                        invalid={Boolean(errors.date)}
                      />
                    </DsField>

                    <DsField
                      label="Horário"
                      required
                      hint="O fim é opcional; a duração é calculada automaticamente."
                    >
                      <div className="time-row">
                        <div className="time-col">
                          <label htmlFor="event-startTime">Início</label>
                          <DsInput
                            id="event-startTime"
                            type="time"
                            value={values.startTime}
                            onChange={(e) => update('startTime', e.target.value)}
                            invalid={Boolean(errors.startTime)}
                          />
                          {errors.startTime && <span className="time-err">{errors.startTime}</span>}
                        </div>
                        <div className="time-col">
                          <label htmlFor="event-endTime">
                            Fim <span className="text-ds-subtle">opcional</span>
                          </label>
                          <DsInput
                            id="event-endTime"
                            type="time"
                            value={values.endTime}
                            onChange={(e) => update('endTime', e.target.value)}
                            invalid={Boolean(errors.endTime)}
                          />
                          {errors.endTime && <span className="time-err">{errors.endTime}</span>}
                        </div>
                        <div className="duration-box">
                          <span>Duração</span>
                          <strong>{duration}</strong>
                        </div>
                      </div>
                    </DsField>

                    <DsField
                      label="Local"
                      htmlFor="event-location"
                      optional
                      hint="Sala, plataforma ou endereço."
                    >
                      <DsInput
                        id="event-location"
                        value={values.location}
                        onChange={(e) => update('location', e.target.value)}
                        placeholder="Ex.: Sala 2, Online, Auditório"
                      />
                    </DsField>

                    <DsField
                      label="Responsável"
                      htmlFor="event-responsible"
                      optional
                      hint="Pessoa que organiza o evento."
                    >
                      <DsSelect
                        id="event-responsible"
                        value={values.responsible}
                        onChange={(e) => update('responsible', e.target.value)}
                        placeholder="Sem responsável"
                        options={employees.map((employee) => ({
                          value: employee.name,
                          label: employee.name,
                        }))}
                      />
                    </DsField>

                    <DsField
                      label="Participantes previstos"
                      htmlFor="event-participants"
                      optional
                      hint="Número total esperado (inclui convidados externos)."
                      className="span-2"
                    >
                      <DsInput
                        id="event-participants"
                        type="number"
                        min={0}
                        step={1}
                        value={values.participants}
                        onChange={(e) => update('participants', e.target.value)}
                        placeholder="Ex.: 12"
                        style={{ maxWidth: 200 }}
                      />
                    </DsField>

                    <DsField
                      label="Convidados (colaboradores)"
                      optional
                      hint="Selecionar colaboradores substitui o número previsto pelo total de convidados."
                      className="span-2"
                    >
                      {employees.length === 0 ? (
                        <p className="text-ds-sm text-ds-muted">Ainda não existem colaboradores.</p>
                      ) : (
                        <div className="chip-group">
                          {employees.map((employee) => {
                            const checked = values.participantIds.includes(employee.id);
                            return (
                              <label key={employee.id} className={`sel-chip${checked ? ' on' : ''}`}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleParticipant(employee.id)}
                                />
                                {employee.name}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </DsField>

                    <DsField
                      label="Estado"
                      required
                      hint="Eventos cancelados permanecem na agenda como histórico."
                      className="span-2"
                    >
                      <div className="seg" role="radiogroup" aria-label="Estado do evento">
                        {STATUSES.map((status) => (
                          <label key={status} className={values.status === status ? 'on' : ''}>
                            <input
                              type="radio"
                              name="event-status"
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
                      label="Descrição"
                      htmlFor="event-description"
                      optional
                      hint="Visível para todos os participantes."
                      className="span-2"
                    >
                      <DsTextarea
                        id="event-description"
                        value={values.description}
                        onChange={(e) => update('description', e.target.value)}
                        rows={3}
                        placeholder="Agenda do evento, participantes esperados, materiais necessários, etc."
                      />
                    </DsField>
                  </div>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="event-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="event-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Como o evento aparece na agenda</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    <span className={`role-ico lg ${TYPE_ICO[values.type]}`} aria-hidden="true">
                      <CalendarDays className="ic" />
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">{values.title.trim() || 'Título do evento'}</p>
                      <p className="side-meta">
                        {values.location.trim() || 'Sem local'} · {values.type.toLowerCase()}
                      </p>
                      <div className="side-chips">
                        <span className={`chip ${TYPE_CHIP[values.type]}`}>{values.type}</span>
                        <span className={`pill ${STATUS_PILL[values.status]}`}>
                          <i />
                          {values.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Data</span>
                      <b>{values.date ? formatDateHuman(values.date) : '—'}</b>
                    </div>
                    <div className="mrow">
                      <span>Horário</span>
                      <b>
                        {values.startTime || '—'}
                        {values.endTime ? ` – ${values.endTime}` : ''}
                      </b>
                    </div>
                    <div className="mrow">
                      <span>Duração</span>
                      <b>{duration}</b>
                    </div>
                    <div className="mrow">
                      <span>Responsável</span>
                      <b>{values.responsible || '—'}</b>
                    </div>
                    <div className="mrow total">
                      <span>Participantes</span>
                      <b className="num">
                        {totalParticipants} <small>{totalParticipants === 1 ? 'pessoa' : 'pessoas'}</small>
                      </b>
                    </div>
                  </div>

                  <p className="side-desc">
                    {values.description.trim() || 'Sem descrição definida.'}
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
                  <strong>Agenda partilhada com a equipa</strong>
                  <p>
                    Eventos confirmados ficam visíveis nas notificações e ajudam a coordenar
                    formações, reuniões e entrevistas sem conflitos de agenda.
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

export default function Events() {
  const { events, employees, addEvent, updateEvent, deleteEvent } = useHr();
  const [section, setSection] = useState<'events' | 'circulars'>('events');
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<CalendarEvent | null>(null);

  const todayLabel = getTodayLabel();

  const visibleEvents = useMemo(() => {
    const query = search.trim().toLowerCase();

    return events
      .filter((event) => {
        const matchesQuery =
          !query ||
          event.title.toLowerCase().includes(query) ||
          event.location.toLowerCase().includes(query) ||
          event.responsible.toLowerCase().includes(query);
        const matchesType = !typeFilter || event.type === typeFilter;
        const matchesStatus = !statusFilter || event.status === statusFilter;

        return matchesQuery && matchesType && matchesStatus;
      })
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  }, [events, search, typeFilter, statusFilter]);

  const selection = useTableSelection(visibleEvents, (event) => event.id);

  const bulkConfirm = () => {
    const targets = selection.selectedItems.filter((event) => event.status !== 'Confirmado');
    if (targets.length === 0) {
      toast('Os eventos selecionados já estão confirmados.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((event) => {
      const { id, ...draft } = event;
      const result = updateEvent(id, { ...draft, status: 'Confirmado' });
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o evento.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} evento(s) confirmado(s).`
        : `${okCount} de ${targets.length} confirmado(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((event) => {
      const result = deleteEvent(event.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o evento.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} evento(s) eliminado(s).`
        : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(() => {
    const confirmed = events.filter((event) => event.status === 'Confirmado');
    const pending = events.filter((event) => event.status === 'Pendente');
    const cancelled = events.filter((event) => event.status === 'Cancelado');
    const byType = EVENT_TYPES.map((type) => {
      const group = events.filter((event) => event.type === type);
      return {
        type,
        count: group.length,
        participants: group.reduce((sum, event) => sum + event.participants, 0),
      };
    });

    return {
      total: events.length,
      confirmed: confirmed.length,
      pending: pending.length,
      cancelled: cancelled.length,
      participants: confirmed.reduce((sum, event) => sum + event.participants, 0),
      byType,
    };
  }, [events]);

  const lead =
    stats.total === 0
      ? 'Ainda não há eventos agendados. Crie o primeiro evento para começar.'
      : `${stats.total} ${stats.total === 1 ? 'evento na agenda' : 'eventos na agenda'}: ${stats.confirmed} ${
          stats.confirmed === 1 ? 'confirmado' : 'confirmados'
        }, ${stats.pending} ${stats.pending === 1 ? 'pendente' : 'pendentes'} e ${stats.cancelled} ${
          stats.cancelled === 1 ? 'cancelado' : 'cancelados'
        }. ${stats.participants} ${
          stats.participants === 1 ? 'participante previsto' : 'participantes previstos'
        } nos eventos confirmados.`;

  const openCreate = () => {
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (event: CalendarEvent) => {
    setDetailEvent(null);
    setEditing(event);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  // Deep link: uma notificação abre diretamente o evento indicado.
  useEffect(() => {
    const id = consumeFocus('events-schedule');
    if (!id) return;
    const target = events.find((event) => event.id === id);
    if (target) setDetailEvent(target);
    // Só corre ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useListShortcuts({
    searchId: 'events-search',
    onNew: openCreate,
    enabled:
      section === 'events' &&
      view === 'list' &&
      detailEvent === null &&
      deleteTarget === null &&
      bulkDeleteOpen === false,
  });

  const closeForm = () => {
    setEditing(null);
    setView('list');
  };

  const saveEvent = (values: FormValues) => {
    const participants = values.participants.trim();

    const data = {
      title: values.title.trim(),
      type: values.type,
      date: values.date,
      startTime: values.startTime,
      endTime: values.endTime,
      location: values.location.trim(),
      responsible: values.responsible,
      participantIds: values.participantIds,
      participants: participants === '' ? 0 : Number(participants),
      description: values.description.trim(),
      status: values.status,
    };

    const result = editing ? updateEvent(editing.id, data) : addEvent(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o evento.');
      return;
    }

    toast(editing ? 'Evento atualizado com sucesso.' : 'Evento criado com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteEvent(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.title} foi eliminado.`
        : result.error ?? 'Não foi possível eliminar o evento.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleEvents.length === 0) {
      toast('Não há eventos para exportar.');
      return;
    }

    exportCsv(csvFilename('eventos'), visibleEvents, [
      { header: 'Evento', value: (event) => event.title },
      { header: 'Tipo', value: (event) => event.type },
      { header: 'Data', value: (event) => event.date },
      { header: 'Inicio', value: (event) => event.startTime },
      { header: 'Fim', value: (event) => event.endTime },
      { header: 'Local', value: (event) => event.location },
      { header: 'Responsavel', value: (event) => event.responsible },
      { header: 'Participantes', value: (event) => event.participants },
      { header: 'Estado', value: (event) => event.status },
    ]);
    toast(`Exportados ${visibleEvents.length} evento(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('');
    setStatusFilter('');
  };

  const showPending = () => {
    setStatusFilter('Pendente');
    document.getElementById('events-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (section === 'circulars') {
    return <Circulars onBackToEvents={() => setSection('events')} />;
  }

  if (view === 'form') {
    return (
      <EventForm
        event={editing}
        onSubmit={saveEvent}
        onCancel={closeForm}
        onOpenCirculars={() => setSection('circulars')}
      />
    );
  }

  const maxTypeCount = Math.max(1, ...stats.byType.map((item) => item.count));
  const queueSegments: { status: CalendarEvent['status']; count: number }[] = [
    { status: 'Confirmado', count: stats.confirmed },
    { status: 'Pendente', count: stats.pending },
    { status: 'Cancelado', count: stats.cancelled },
  ];

  return (
    <div className="emp-page events-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="events-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <div className="hero-top">
                <p className="date">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                  {todayLabel}
                </p>
                <div className="hero-seg" role="tablist" aria-label="Secção de eventos e comunicados">
                  <button type="button" role="tab" aria-selected="true" className="on">
                    Eventos
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    onClick={() => setSection('circulars')}
                  >
                    Comunicados
                  </button>
                </div>
              </div>
              <h1 id="events-hero-title">Eventos e Agenda</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo evento
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Estado da agenda">
              <div className="queue-head">
                <span className="queue-title">Estado da agenda</span>
                <span className={`live${stats.pending > 0 ? ' amber' : ''}`}>
                  <i />
                  {stats.pending > 0 ? `${stats.pending} por confirmar` : 'Em direto'}
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'evento agendado' : 'eventos agendados'}</span>
              </div>
              {stats.total > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {queueSegments.map((item) =>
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
                {queueSegments.map((item) => (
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
        <section className="summary" aria-label="Resumo dos eventos">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <CalendarDays className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Eventos</p>
              <p className="value">{stats.total}</p>
              <p className="hint">na agenda</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <CheckCircle2 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Confirmados</p>
              <p className="value">{stats.confirmed}</p>
              <p className="hint">com presença garantida</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pendentes</p>
              <p className="value">{stats.pending}</p>
              <p className="hint">a aguardar confirmação</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Participantes</p>
              <p className="value">{stats.participants}</p>
              <p className="hint">nos eventos confirmados</p>
            </div>
          </div>
        </section>

        {/* Agenda */}
        <section
          className="card"
          id="events-catalog"
          aria-labelledby="events-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="events-cat-title">
                Agenda de eventos
              </h2>
              <p className="card-sub">
                Planeie formações, reuniões, entrevistas e eventos internos da empresa.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo evento
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                id="events-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por evento, local ou responsável… ( / )"
                aria-label="Buscar eventos"
              />
            </label>
            <select
              className="select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo"
            >
              <option value="">Todos os tipos</option>
              {EVENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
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
              {visibleEvents.length} {visibleEvents.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
              <DsBulkBar count={selection.count} onClear={selection.clear}>
                <DsButton variant="secondary" size="sm" onClick={bulkConfirm}>
                  <Check className="h-3.5 w-3.5" />
                  Confirmar
                </DsButton>
                <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </DsButton>
              </DsBulkBar>
            </div>
          )}

          {visibleEvents.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Agenda de eventos">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os eventos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Evento</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Data e hora</th>
                      <th scope="col">Participantes</th>
                      <th scope="col">Responsável</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEvents.map((event) => (
                      <tr key={event.id} className={event.status === 'Cancelado' ? 'is-off' : ''}>
                        <td>
                          <DsCheckbox
                            checked={selection.selectedIds.has(event.id)}
                            onChange={() => selection.toggle(event.id)}
                            ariaLabel={`Selecionar ${event.title}`}
                            className="emp-check"
                          />
                        </td>
                        <td>
                          <div className="role-cell">
                            <span
                              className={`role-ico ${TYPE_ICO[event.type]}`}
                              aria-hidden="true"
                            >
                              <CalendarDays className="ic" />
                            </span>
                            <div className="min-w-0">
                              <strong>{event.title}</strong>
                              <span title={event.location || 'Sem local'}>
                                {event.location || 'Sem local'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`chip ${TYPE_CHIP[event.type]}`}>{event.type}</span>
                        </td>
                        <td className="date-cell">
                          {formatDateHuman(event.date)}
                          <span>
                            {event.startTime}
                            {event.endTime ? ` – ${event.endTime}` : ''} ·{' '}
                            {formatDuration(event.startTime, event.endTime)}
                          </span>
                        </td>
                        <td>
                          <span className="count">
                            <Users className="ic" aria-hidden="true" />
                            {event.participants}
                          </span>
                        </td>
                        <td>
                          {event.responsible ? (
                            event.responsible
                          ) : (
                            <span className="muted-cell">—</span>
                          )}
                        </td>
                        <td>
                          <span className={`pill ${STATUS_PILL[event.status]}`}>
                            <i />
                            {event.status}
                          </span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => setDetailEvent(event)}
                              aria-label={`Ver detalhes de ${event.title}`}
                              title="Ver detalhes"
                            >
                              <Eye className="ic" />
                            </button>
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => openEdit(event)}
                              aria-label={`Editar ${event.title}`}
                              title="Editar"
                            >
                              <Pencil className="ic" />
                            </button>
                            <button
                              type="button"
                              className="ico-act danger"
                              onClick={() => setDeleteTarget(event)}
                              aria-label={`Eliminar ${event.title}`}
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

              {/* Cartões para ecrãs pequenos: toque abre os detalhes do evento. */}
              <div className="m-cards" aria-label="Agenda de eventos">
                {visibleEvents.map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    className="m-item m-item-btn"
                    onClick={() => setDetailEvent(event)}
                  >
                    <div className="m-top">
                      <span
                        className={`role-ico ${TYPE_ICO[event.type]}`}
                        aria-hidden="true"
                      >
                        <CalendarDays className="ic" />
                      </span>
                      <div className="m-id">
                        <div className="m-name">
                          <strong>{event.title}</strong>
                          <span className={`pill ${STATUS_PILL[event.status]}`}>
                            <i />
                            {event.status}
                          </span>
                        </div>
                        <p className="m-meta">
                          {formatDateHuman(event.date)} · {event.startTime}
                          {event.endTime ? ` – ${event.endTime}` : ''} ·{' '}
                          {formatDuration(event.startTime, event.endTime)}
                        </p>
                        <p className="m-meta">
                          {event.location || 'Sem local'}
                          {event.responsible ? ` · ${event.responsible}` : ''}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="tbl-foot">
                <span>
                  Mostrando 1–{visibleEvents.length} de {visibleEvents.length}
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
                <CalendarDays className="ic" />
              </span>
              <h3>Nenhum evento encontrado</h3>
              <p>Ajuste os filtros ou crie um novo evento.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo evento
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Distribuição por tipo + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="events-types-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="events-types-title">
                  Eventos por tipo
                </h2>
                <p className="card-sub">Distribuição da agenda e participantes por categoria</p>
              </div>
              <button
                type="button"
                className="link-btn"
                onClick={() => setSection('circulars')}
              >
                Ver comunicados
              </button>
            </div>
            <div className="card-body">
              {stats.byType.map((item) => (
                <div key={item.type} className="dep">
                  <div className="dep-top">
                    <span className={`chip ${TYPE_CHIP[item.type]}`}>{item.type}</span>
                    <span className="dep-count">
                      {item.participants} {item.participants === 1 ? 'participante' : 'participantes'}
                    </span>
                    <span className="dep-val num">
                      {item.count} {item.count === 1 ? 'evento' : 'eventos'}
                    </span>
                  </div>
                  <div className="dep-bar">
                    <i
                      style={{
                        width: `${stats.total > 0 ? (item.count / maxTypeCount) * 100 : 0}%`,
                        background: TYPE_BAR_GRADIENT[item.type],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="events-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="events-actions-title">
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
                    <span className="action-label">Novo evento</span>
                  </button>
                  <button
                    type="button"
                    className="action"
                    onClick={() => setSection('circulars')}
                  >
                    <span className="action-ico tint-info">
                      <Megaphone className="ic" />
                    </span>
                    <span className="action-label">Ver comunicados</span>
                  </button>
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
                  </button>
                  <button type="button" className="action" onClick={showPending}>
                    <span className="action-ico tint-amber">
                      <Clock className="ic" />
                    </span>
                    <span className="action-label">Ver pendentes</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Ligado às notificações e comunicados</strong>
                <p>
                  Alterne para a aba Comunicados para publicar avisos formatados no portal e na app
                  dos colaboradores.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsDialog
        open={detailEvent !== null}
        title={detailEvent?.title ?? 'Detalhes do evento'}
        onClose={() => setDetailEvent(null)}
        description={
          detailEvent ? (
            <>
              <DsBadge tone={TYPE_TONE[detailEvent.type]}>{detailEvent.type}</DsBadge>{' '}
              <DsBadge tone={STATUS_TONE[detailEvent.status]} dot>
                {detailEvent.status}
              </DsBadge>
            </>
          ) : null
        }
        footer={
          detailEvent ? (
            <>
              <DsButton
                variant="danger"
                size="md"
                onClick={() => {
                  setDeleteTarget(detailEvent);
                  setDetailEvent(null);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Eliminar
              </DsButton>
              <DsButton variant="secondary" size="md" onClick={() => setDetailEvent(null)}>
                Fechar
              </DsButton>
              <DsButton variant="primary" size="md" onClick={() => openEdit(detailEvent)}>
                <Pencil className="h-4 w-4" />
                Editar
              </DsButton>
            </>
          ) : null
        }
      >
        {detailEvent && (
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <div>
              <dt className="text-ds-xs font-bold text-ds-muted">Data</dt>
              <dd className="mt-0.5 text-ds-sm text-ds-ink">{formatDateHuman(detailEvent.date)}</dd>
            </div>
            <div>
              <dt className="text-ds-xs font-bold text-ds-muted">Horário</dt>
              <dd className="mt-0.5 text-ds-sm text-ds-ink tabular-nums">
                {detailEvent.startTime}
                {detailEvent.endTime ? ` – ${detailEvent.endTime}` : ''} ·{' '}
                {formatDuration(detailEvent.startTime, detailEvent.endTime)}
              </dd>
            </div>
            <div>
              <dt className="text-ds-xs font-bold text-ds-muted">Local</dt>
              <dd className="mt-0.5 text-ds-sm text-ds-ink">{detailEvent.location || '—'}</dd>
            </div>
            <div>
              <dt className="text-ds-xs font-bold text-ds-muted">Responsável</dt>
              <dd className="mt-0.5 text-ds-sm text-ds-ink">{detailEvent.responsible || '—'}</dd>
            </div>
            <div>
              <dt className="text-ds-xs font-bold text-ds-muted">Participantes previstos</dt>
              <dd className="mt-0.5 text-ds-sm text-ds-ink tabular-nums">
                {detailEvent.participants}
              </dd>
            </div>
            {detailEvent.participantIds.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="text-ds-xs font-bold text-ds-muted">Convidados</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {detailEvent.participantIds.map((id) => {
                    const name = employees.find((employee) => employee.id === id)?.name ?? id;
                    return (
                      <span
                        key={id}
                        className="rounded-full border border-ds-line bg-ds-surface-muted px-2.5 py-1 text-ds-xs font-medium text-ds-body"
                      >
                        {name}
                      </span>
                    );
                  })}
                </dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-ds-xs font-bold text-ds-muted">Descrição</dt>
              <dd className="mt-0.5 whitespace-pre-line text-ds-sm text-ds-body">
                {detailEvent.description || 'Sem descrição.'}
              </dd>
            </div>
          </dl>
        )}
      </DsDialog>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar eventos"
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{selection.count}</strong> evento(s)? Esta ação não
            pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar evento"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">
              {deleteTarget?.title} ({formatDateHuman(deleteTarget?.date ?? '')})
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
    </div>
  );
}
