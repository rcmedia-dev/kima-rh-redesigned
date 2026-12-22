import { toast } from 'sonner';
import {useEffect, useMemo, useState} from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Check, CheckCircle2, Clock, Download, Eye, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import { EVENT_TYPES } from '../mockData';
import type { CalendarEvent } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateHuman } from '../lib/dates';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import { Circulars } from './Circulars';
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
  DsTextarea,
} from './ds';

const STATUSES: CalendarEvent['status'][] = ['Confirmado', 'Pendente', 'Cancelado'];

const TYPE_TONE: Record<CalendarEvent['type'], 'brand' | 'info' | 'warning' | 'neutral'> = {
  'Formação': 'brand',
  'Reunião': 'info',
  'Entrevista': 'warning',
  'Avaliação': 'neutral',
  'Evento interno': 'neutral',
};

const STATUS_TONE: Record<CalendarEvent['status'], 'success' | 'danger' | 'warning'> = {
  Confirmado: 'success',
  Cancelado: 'danger',
  Pendente: 'warning',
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
}

function EventForm({ event, onSubmit, onCancel }: EventFormProps) {
  const { employees } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(event));
  const [errors, setErrors] = useState<FormErrors>({});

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
      if (start !== null && end !== null && end < start) next.endTime = 'O fim deve ser depois do início.';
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

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Detalhes do evento</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Título" htmlFor="event-title" required error={errors.title} hint="Nome apresentado na agenda e nas notificações.">
                <DsInput
                  id="event-title"
                  value={values.title}
                  onChange={(e) => update('title', e.target.value)}
                  invalid={Boolean(errors.title)}
                  placeholder="Ex.: Formação de Segurança"
                />
              </DsField>

              <DsField label="Tipo" htmlFor="event-type" required hint="Categoria usada nos filtros e relatórios.">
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

              <DsField label="Horário" required hint="O fim é opcional; a duração é calculada automaticamente.">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="event-startTime" className="mb-1.5 block text-ds-xs font-semibold text-ds-muted">
                      Início
                    </label>
                    <DsInput
                      id="event-startTime"
                      type="time"
                      value={values.startTime}
                      onChange={(e) => update('startTime', e.target.value)}
                      invalid={Boolean(errors.startTime)}
                    />
                    {errors.startTime && <span className="mt-1 block text-ds-xs text-ds-danger-ink">{errors.startTime}</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="event-endTime" className="mb-1.5 block text-ds-xs font-semibold text-ds-muted">
                      Fim <span className="font-medium text-ds-subtle">opcional</span>
                    </label>
                    <DsInput
                      id="event-endTime"
                      type="time"
                      value={values.endTime}
                      onChange={(e) => update('endTime', e.target.value)}
                      invalid={Boolean(errors.endTime)}
                    />
                    {errors.endTime && <span className="mt-1 block text-ds-xs text-ds-danger-ink">{errors.endTime}</span>}
                  </div>
                  <div className="flex min-w-[96px] flex-col justify-center gap-1 rounded-ds-sm border border-dashed border-ds-line-strong px-3.5 py-2">
                    <span className="text-ds-micro font-bold text-ds-muted">Duração</span>
                    <strong className="text-ds-label text-ds-ink tabular-nums">
                      {formatDuration(values.startTime, values.endTime)}
                    </strong>
                  </div>
                </div>
              </DsField>

              <DsField label="Local" htmlFor="event-location" optional hint="Sala, plataforma ou endereço.">
                <DsInput
                  id="event-location"
                  value={values.location}
                  onChange={(e) => update('location', e.target.value)}
                  placeholder="Ex.: Sala 2, Online, Auditório"
                />
              </DsField>

              <DsField label="Responsável" htmlFor="event-responsible" optional hint="Pessoa que organiza o evento.">
                <DsSelect
                  id="event-responsible"
                  value={values.responsible}
                  onChange={(e) => update('responsible', e.target.value)}
                  placeholder="Sem responsável"
                  options={employees.map((employee) => ({ value: employee.name, label: employee.name }))}
                />
              </DsField>

              <DsField label="Participantes previstos" htmlFor="event-participants" optional hint="Número total esperado (inclui convidados externos).">
                <DsInput
                  id="event-participants"
                  type="number"
                  min={0}
                  step={1}
                  value={values.participants}
                  onChange={(e) => update('participants', e.target.value)}
                  placeholder="Ex.: 12"
                />
              </DsField>

              <DsField
                label="Convidados (colaboradores)"
                optional
                hint="Selecionar colaboradores substitui o número previsto pelo total de convidados."
                className="md:col-span-2"
              >
                {employees.length === 0 ? (
                  <p className="text-ds-sm text-ds-muted">Ainda não existem colaboradores.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {employees.map((employee) => {
                      const checked = values.participantIds.includes(employee.id);

                      return (
                        <label key={employee.id} className="relative cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleParticipant(employee.id)}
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

              <DsField label="Estado" required hint="Eventos cancelados permanecem na agenda como histórico." className="md:col-span-2">
                <DsSegmented
                  name="event-status"
                  value={values.status}
                  onChange={(value) => update('status', value as CalendarEvent['status'])}
                  options={STATUSES.map((status) => ({ value: status, label: status }))}
                  ariaLabel="Estado do evento"
                />
              </DsField>

              <DsField label="Descrição" htmlFor="event-description" optional hint="Visível para todos os participantes." className="md:col-span-2">
                <DsTextarea
                  id="event-description"
                  value={values.description}
                  onChange={(e) => update('description', e.target.value)}
                  rows={3}
                  placeholder="Agenda do evento, participantes esperados, materiais necessários, etc."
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
            {event ? 'Guardar alterações' : 'Criar evento'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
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

    return {
      total: events.length,
      confirmed: confirmed.length,
      pending: events.filter((event) => event.status === 'Pendente').length,
      participants: confirmed.reduce((sum, event) => sum + event.participants, 0),
    };
  }, [events]);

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
    enabled: view === 'list' && detailEvent === null && deleteTarget === null && bulkDeleteOpen === false,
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

  if (section === 'circulars') {
    return <Circulars onBackToEvents={() => setSection('events')} />;
  }

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar evento' : 'Novo evento'}
          description={
            editing
              ? `Atualize a informação de ${editing.title}.`
              : 'Defina o tipo, a data, o horário e os responsáveis.'
          }
          actions={
            <DsSegmented
              name="eventos-secao"
              value="events"
              options={[
                { value: 'events', label: 'Eventos' },
                { value: 'circulars', label: 'Comunicados' },
              ]}
              onChange={(value) => {
                if (value === 'circulars') setSection('circulars');
              }}
              ariaLabel="Secção de eventos e comunicados"
            />
          }
        />
        <EventForm event={editing} onSubmit={saveEvent} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Eventos e Agenda"
        description="Planeie formações, reuniões, entrevistas e eventos internos da empresa."
        actions={
          <>
            <DsSegmented
              name="eventos-secao"
              value="events"
              options={[
                { value: 'events', label: 'Eventos' },
                { value: 'circulars', label: 'Comunicados' },
              ]}
              onChange={(value) => {
                if (value === 'circulars') setSection('circulars');
              }}
              ariaLabel="Secção de eventos e comunicados"
            />
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo evento
            </DsButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Eventos" value={String(stats.total)} icon={CalendarDays} tone="brand" hint="na agenda" />
        <DsStatCard label="Confirmados" value={String(stats.confirmed)} icon={CheckCircle2} tone="success" hint="com presença garantida" />
        <DsStatCard label="Pendentes" value={String(stats.pending)} icon={Clock} tone="warning" hint="a aguardar confirmação" />
        <DsStatCard
          label="Participantes"
          value={String(stats.participants)}
          icon={Users}
          tone="info"
          hint="soma dos eventos confirmados"
        />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              id="events-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por evento, local ou responsável… ( / )"
              aria-label="Buscar eventos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrar por tipo"
            placeholder="Todos os tipos"
            options={EVENT_TYPES.map((type) => ({ value: type, label: type }))}
            className="h-[34px] w-auto min-w-[170px] text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={STATUSES.map((status) => ({ value: status, label: status }))}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {events.length} {events.length === 1 ? 'evento' : 'eventos'}
          </span>
        </div>

        {visibleEvents.length > 0 ? (
          <>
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

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left" aria-label="Agenda de eventos">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todos os eventos"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Evento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Tipo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Data e hora</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Participantes</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Responsável</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEvents.map((event) => (
                    <tr
                      key={event.id}
                      className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                    >
                      <td className="w-10 px-3 py-2.5">
                        <DsCheckbox
                          checked={selection.selectedIds.has(event.id)}
                          onChange={() => selection.toggle(event.id)}
                          ariaLabel={`Selecionar ${event.title}`}
                        />
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="min-w-[220px]">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">{event.title}</p>
                          <p className="truncate text-ds-xs text-ds-muted">{event.location || 'Sem local'}</p>
                        </div>
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={TYPE_TONE[event.type]}>{event.type}</DsBadge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5">
                        <span className="block text-ds-sm text-ds-body">{formatDateHuman(event.date)}</span>
                        <span className="mt-0.5 block text-ds-xs text-ds-muted tabular-nums">
                          {event.startTime}
                          {event.endTime ? ` – ${event.endTime}` : ''} · {formatDuration(event.startTime, event.endTime)}
                        </span>
                      </td>
                      <td className="px-5 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-ds-sm text-ds-muted tabular-nums">
                          <Users aria-hidden="true" className="h-3.5 w-3.5" />
                          {event.participants}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-ds-label">{event.responsible || '—'}</td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={STATUS_TONE[event.status]} dot>
                          {event.status}
                        </DsBadge>
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailEvent(event)}
                            aria-label={`Ver detalhes de ${event.title}`}
                            title="Ver detalhes"
                            className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(event)}
                            aria-label={`Editar ${event.title}`}
                            title="Editar"
                            className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(event)}
                            aria-label={`Eliminar ${event.title}`}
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

            {/* Cartões para ecrãs pequenos: toque abre os detalhes do evento. */}
            <div className="divide-y divide-ds-line-soft md:hidden">
              {visibleEvents.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => setDetailEvent(event)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors active:bg-ds-surface-muted"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-ds-label font-semibold text-ds-ink">{event.title}</p>
                      <DsBadge tone={STATUS_TONE[event.status]} dot>
                        {event.status}
                      </DsBadge>
                    </div>
                    <p className="mt-0.5 text-ds-xs text-ds-muted">
                      {formatDateHuman(event.date)} · {event.startTime}
                      {event.endTime ? ` – ${event.endTime}` : ''} · {formatDuration(event.startTime, event.endTime)}
                    </p>
                    <p className="mt-0.5 truncate text-ds-xs text-ds-muted">
                      {event.location || 'Sem local'}
                      {event.responsible ? ` · ${event.responsible}` : ''}
                    </p>
                  </div>
                  <span className="mt-0.5 flex shrink-0 items-center gap-1 text-ds-xs font-semibold text-ds-brand-ink">
                    Detalhes
                    <Eye className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleEvents.length} de {visibleEvents.length}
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
              <CalendarDays className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum evento encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo evento.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <DsButton variant="secondary" onClick={clearFilters}>
                Limpar filtros
              </DsButton>
              <DsButton variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo evento
              </DsButton>
            </div>
          </div>
        )}
      </DsCard>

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
              <dd className="mt-0.5 text-ds-sm text-ds-ink tabular-nums">{detailEvent.participants}</dd>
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
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{selection.count}</strong> evento(s)?
            Esta ação não pode ser desfeita.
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
