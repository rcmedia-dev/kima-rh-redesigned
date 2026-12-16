import { toast } from 'sonner';
import {useMemo, useState} from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  FileText,
  Megaphone,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  CIRCULAR_CATEGORIES,
  CIRCULAR_STATUSES,
  type Circular,
  type CircularAudienceType,
  type CircularCategory,
  type CircularStatus,
} from '../mockData';
import { formatDateHuman } from '../lib/dates';
import { sanitizeCircularHtml } from '../lib/richText';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import {
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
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
import { RichTextEditor } from './RichTextEditor';
import { DsBulkBar, DsBulkConfirmDialog, useTableSelection } from './tableBulk';

const CATEGORY_TONE: Record<CircularCategory, 'neutral' | 'brand' | 'info' | 'warning' | 'danger' | 'success'> = {
  Geral: 'neutral',
  Salários: 'info',
  Manutenção: 'warning',
  RH: 'brand',
  Urgente: 'danger',
};

const STATUS_TONE: Record<CircularStatus, 'neutral' | 'success' | 'info'> = {
  Rascunho: 'neutral',
  Publicado: 'success',
  Arquivado: 'info',
};

interface CircularFormValues {
  title: string;
  category: CircularCategory;
  summary: string;
  bodyHtml: string;
  audienceType: CircularAudienceType;
  audienceDepartments: string[];
  audienceEmployeeIds: string[];
  status: CircularStatus;
  pinned: boolean;
  expiresAt: string;
}

const emptyValues = (): CircularFormValues => ({
  title: '',
  category: 'Geral',
  summary: '',
  bodyHtml: '<p></p>',
  audienceType: 'Todos',
  audienceDepartments: [],
  audienceEmployeeIds: [],
  status: 'Rascunho',
  pinned: false,
  expiresAt: '',
});

const toFormValues = (circular: Circular | null): CircularFormValues => {
  if (!circular) return emptyValues();

  return {
    title: circular.title,
    category: circular.category,
    summary: circular.summary,
    bodyHtml: circular.bodyHtml || '<p></p>',
    audienceType: circular.audienceType,
    audienceDepartments: [...circular.audienceDepartments],
    audienceEmployeeIds: [...circular.audienceEmployeeIds],
    status: circular.status === 'Arquivado' ? 'Rascunho' : circular.status,
    pinned: circular.pinned,
    expiresAt: circular.expiresAt ? circular.expiresAt.slice(0, 10) : '',
  };
};

const audienceLabel = (circular: Circular) => {
  if (circular.audienceType === 'Todos') return 'Todos';
  if (circular.audienceType === 'Departamentos') {
    return circular.audienceDepartments.length > 0
      ? circular.audienceDepartments.join(', ')
      : 'Sem departamentos';
  }
  return circular.audienceEmployeeIds.length > 0
    ? `${circular.audienceEmployeeIds.length} colaborador(es)`
    : 'Sem colaboradores';
};

function CircularPaper({ circular }: { circular: Circular }) {
  return (
    <article className="circular-paper mx-auto w-full max-w-[760px] rounded-[4px] bg-white px-8 py-9 text-[15px] leading-[1.6] text-[#1f2937] sm:px-12 sm:py-12">
      <div className="mb-7 border-b border-[#e5e7eb] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-[#f3f0fa] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5b21b6]">
            {circular.category}
          </span>
          <span className="text-[11.5px] text-[#6b7280]">
            {circular.publishedAt
              ? formatDateHuman(circular.publishedAt.slice(0, 10))
              : 'Rascunho'}
          </span>
        </div>
        <h1 className="mt-3 text-[26px] font-bold leading-[1.2] text-[#111827]">
          {circular.title}
        </h1>
        <p className="mt-2 text-[12px] text-[#6b7280]">
          {circular.authorName || 'Equipa de RH'}
          {circular.pinned ? ' · Fixado' : ''}
        </p>
      </div>

      <div
        className="circular-content"
        dangerouslySetInnerHTML={{ __html: sanitizeCircularHtml(circular.bodyHtml) }}
      />
    </article>
  );
}

interface CircularsProps {
  onBackToEvents: () => void;
}

export function Circulars({ onBackToEvents }: CircularsProps) {
  const {
    circulars,
    departments,
    employees,
    addCircular,
    updateCircular,
    deleteCircular,
    publishCircular,
    archiveCircular,
    togglePinCircular,
  } = useHr();

  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Circular | null>(null);
  const [values, setValues] = useState<CircularFormValues>(() => emptyValues());
  const [formError, setFormError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Circular | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Circular | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);


  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();

    return circulars
      .filter((circular) => {
        const matchesQuery =
          !query ||
          circular.title.toLowerCase().includes(query) ||
          circular.summary.toLowerCase().includes(query) ||
          circular.bodyText.toLowerCase().includes(query);
        const matchesCategory = !categoryFilter || circular.category === categoryFilter;
        const matchesStatus = !statusFilter || circular.status === statusFilter;
        return matchesQuery && matchesCategory && matchesStatus;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        const dateA = a.publishedAt ?? a.createdAt;
        const dateB = b.publishedAt ?? b.createdAt;
        return dateB.localeCompare(dateA);
      });
  }, [circulars, search, categoryFilter, statusFilter]);

  const selection = useTableSelection(visible, (circular) => circular.id);
  const unpublishable = selection.selectedItems.filter((circular) => circular.status !== 'Publicado');
  const publishableToArchive = selection.selectedItems.filter((circular) => circular.status === 'Publicado');

  const bulkRun = (targets: Circular[], action: (id: string) => { ok: boolean; error?: string }, doneLabel: string) => {
    if (targets.length === 0) {
      toast('Nenhum comunicado selecionado neste estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((circular) => {
      const result = action(circular.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o comunicado.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} comunicado(s) ${doneLabel}.`
        : `${okCount} de ${targets.length} ${doneLabel}. ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((circular) => {
      const result = deleteCircular(circular.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o comunicado.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} comunicado(s) eliminado(s).`
        : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(
    () => ({
      total: circulars.length,
      published: circulars.filter((circular) => circular.status === 'Publicado').length,
      drafts: circulars.filter((circular) => circular.status === 'Rascunho').length,
      pinned: circulars.filter((circular) => circular.pinned).length,
    }),
    [circulars]
  );

  const updateValue = <K extends keyof CircularFormValues>(
    key: K,
    value: CircularFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const openCreate = () => {
    setEditing(null);
    setValues(emptyValues());
    setFormError(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (circular: Circular) => {
    setEditing(circular);
    setValues(toFormValues(circular));
    setFormError(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setFormError(null);
    setView('list');
  };

  const save = (status: CircularStatus) => {
    const payload = {
      ...values,
      status,
      summary: values.summary.trim(),
    };

    const result = editing ? updateCircular(editing.id, payload) : addCircular(payload);
    if (!result.ok) {
      setFormError(result.error ?? 'Não foi possível guardar o comunicado.');
      return;
    }

    toast(
      status === 'Publicado'
        ? editing
          ? 'Comunicado atualizado e publicado.'
          : 'Comunicado publicado.'
        : editing
          ? 'Comunicado atualizado.'
          : 'Rascunho guardado.'
    );
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteCircular(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.title} foi eliminado.`
        : result.error ?? 'Não foi possível eliminar o comunicado.'
    );
    setDeleteTarget(null);
  };

  const toggleDepartment = (department: string) => {
    setValues((prev) => ({
      ...prev,
      audienceDepartments: prev.audienceDepartments.includes(department)
        ? prev.audienceDepartments.filter((item) => item !== department)
        : [...prev.audienceDepartments, department],
    }));
  };

  const toggleEmployee = (employeeId: string) => {
    setValues((prev) => ({
      ...prev,
      audienceEmployeeIds: prev.audienceEmployeeIds.includes(employeeId)
        ? prev.audienceEmployeeIds.filter((item) => item !== employeeId)
        : [...prev.audienceEmployeeIds, employeeId],
    }));
  };

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar comunicado' : 'Novo comunicado'}
          description="Escreva um comunicado com formatação e publique para os colaboradores no mobile."
          actions={
            <DsSegmented
              name="eventos-secao"
              value="circulars"
              options={[
                { value: 'events', label: 'Eventos' },
                { value: 'circulars', label: 'Comunicados' },
              ]}
              onChange={(value) => {
                if (value === 'events') onBackToEvents();
              }}
              ariaLabel="Secção de eventos e comunicados"
            />
          }
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(380px,0.8fr)]">
          <div className="space-y-5">
            <DsCard>
              <DsCardBody className="space-y-4">
                <DsField label="Título" htmlFor="circular-title" required>
                  <DsInput
                    id="circular-title"
                    maxLength={160}
                    value={values.title}
                    onChange={(event) => updateValue('title', event.target.value)}
                    placeholder="Ex.: Manutenção do escritório no sábado"
                  />
                </DsField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <DsField label="Categoria" htmlFor="circular-category" required>
                    <DsSelect
                      id="circular-category"
                      value={values.category}
                      onChange={(event) =>
                        updateValue('category', event.target.value as CircularCategory)
                      }
                      options={CIRCULAR_CATEGORIES.map((category) => ({
                        value: category,
                        label: category,
                      }))}
                    />
                  </DsField>
                  <DsField label="Expira em" htmlFor="circular-expires" optional>
                    <DsInput
                      id="circular-expires"
                      type="date"
                      value={values.expiresAt}
                      onChange={(event) => updateValue('expiresAt', event.target.value)}
                    />
                  </DsField>
                </div>

                <DsField
                  label="Resumo"
                  htmlFor="circular-summary"
                  optional
                  hint="Aparece na lista do mobile. Se ficar vazio, usamos o início do texto."
                >
                  <DsTextarea
                    id="circular-summary"
                    maxLength={280}
                    value={values.summary}
                    onChange={(event) => updateValue('summary', event.target.value)}
                    placeholder="Uma frase curta para pré-visualização."
                    className="min-h-[68px]"
                  />
                </DsField>

                <DsField label="Público" htmlFor="circular-audience" required>
                  <DsSelect
                    id="circular-audience"
                    value={values.audienceType}
                    onChange={(event) =>
                      updateValue('audienceType', event.target.value as CircularAudienceType)
                    }
                    options={[
                      { value: 'Todos', label: 'Todos os colaboradores' },
                      { value: 'Departamentos', label: 'Departamentos específicos' },
                      { value: 'Colaboradores', label: 'Colaboradores específicos' },
                    ]}
                  />
                </DsField>

                {values.audienceType === 'Departamentos' && (
                  <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted p-3">
                    <p className="mb-2 text-ds-xs font-semibold uppercase tracking-wide text-ds-muted">
                      Departamentos
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {departments.length === 0 ? (
                        <p className="text-ds-sm text-ds-muted">Sem departamentos registados.</p>
                      ) : (
                        departments.map((department) => {
                          const active = values.audienceDepartments.includes(department.name);
                          return (
                            <button
                              key={department.name}
                              type="button"
                              onClick={() => toggleDepartment(department.name)}
                              className={cn(
                                'rounded-full border px-3 py-1.5 text-ds-xs font-semibold transition-colors',
                                active
                                  ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
                                  : 'border-ds-line-strong bg-ds-surface text-ds-muted hover:border-ds-brand-tint'
                              )}
                            >
                              {department.name}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {values.audienceType === 'Colaboradores' && (
                  <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted p-3">
                    <p className="mb-2 text-ds-xs font-semibold uppercase tracking-wide text-ds-muted">
                      Colaboradores
                    </p>
                    <div className="grid max-h-[220px] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                      {employees
                        .filter((employee) => employee.status === 'Ativo')
                        .map((employee) => {
                          const active = values.audienceEmployeeIds.includes(employee.id);
                          return (
                            <button
                              key={employee.id}
                              type="button"
                              onClick={() => toggleEmployee(employee.id)}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-[7px] border px-3 py-2 text-left text-ds-xs transition-colors',
                                active
                                  ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
                                  : 'border-ds-line bg-ds-surface text-ds-body hover:border-ds-brand-tint'
                              )}
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold">{employee.name}</span>
                                <span className="block truncate text-[11px] opacity-70">
                                  {employee.department}
                                </span>
                              </span>
                              {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                <DsField label="Conteúdo" htmlFor="circular-body" required>
                  <RichTextEditor
                    key={editing?.id ?? 'new'}
                    value={values.bodyHtml}
                    onChange={(html) => updateValue('bodyHtml', html)}
                  />
                </DsField>

                <div className="flex items-center justify-between gap-3 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2.5">
                  <div>
                    <p className="text-ds-sm font-semibold text-ds-body">Fixar no topo</p>
                    <p className="text-ds-xs text-ds-muted">
                      O comunicado aparece primeiro no portal do colaborador.
                    </p>
                  </div>
                  <DsSwitch
                    checked={values.pinned}
                    onChange={(checked) => updateValue('pinned', checked)}
                    label="Fixar no topo"
                  />
                </div>

                {formError && (
                  <p className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-sm text-ds-danger-ink">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap justify-end gap-2 border-t border-ds-line-soft pt-4">
                  <DsButton variant="ghost" size="md" onClick={closeForm}>
                    Cancelar
                  </DsButton>
                  <DsButton variant="secondary" size="md" onClick={() => save('Rascunho')}>
                    <FileText className="h-4 w-4" />
                    Guardar rascunho
                  </DsButton>
                  <DsButton variant="primary" size="md" onClick={() => save('Publicado')}>
                    <Send className="h-4 w-4" />
                    {editing ? 'Guardar e publicar' : 'Publicar'}
                  </DsButton>
                </div>
              </DsCardBody>
            </DsCard>
          </div>

          <div className="min-w-0">
            <div className="sticky top-4">
              <p className="mb-2 text-ds-xs font-semibold uppercase tracking-wide text-ds-muted">
                Pré-visualização
              </p>
              <CircularPaper
                circular={{
                  id: editing?.id ?? 'preview',
                  title: values.title || 'Título do comunicado',
                  category: values.category,
                  summary: values.summary,
                  bodyHtml: values.bodyHtml,
                  bodyText: '',
                  audienceType: values.audienceType,
                  audienceDepartments: values.audienceDepartments,
                  audienceEmployeeIds: values.audienceEmployeeIds,
                  status: values.status,
                  pinned: values.pinned,
                  publishedAt: values.status === 'Publicado' ? new Date().toISOString() : undefined,
                  expiresAt: undefined,
                  authorId: editing?.authorId ?? '',
                  authorName: editing?.authorName ?? 'Equipa de RH',
                  createdAt: editing?.createdAt ?? new Date().toISOString(),
                }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Eventos e Agenda"
        description="Planeie eventos e publique comunicados formatados para os colaboradores."
        actions={
          <>
            <DsSegmented
              name="eventos-secao"
              value="circulars"
              options={[
                { value: 'events', label: 'Eventos' },
                { value: 'circulars', label: 'Comunicados' },
              ]}
              onChange={(value) => {
                if (value === 'events') onBackToEvents();
              }}
              ariaLabel="Secção de eventos e comunicados"
            />
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo comunicado
            </DsButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Comunicados" value={String(stats.total)} icon={Megaphone} tone="brand" hint="no total" />
        <DsStatCard label="Publicados" value={String(stats.published)} icon={Send} tone="success" hint="visíveis no mobile" />
        <DsStatCard label="Rascunhos" value={String(stats.drafts)} icon={FileText} tone="warning" hint="ainda não publicados" />
        <DsStatCard label="Fixados" value={String(stats.pinned)} icon={Pin} tone="info" hint="no topo do portal" />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle"
            />
            <DsInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar comunicados…"
              aria-label="Buscar comunicados"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filtrar por categoria"
            placeholder="Todas as categorias"
            options={CIRCULAR_CATEGORIES.map((category) => ({ value: category, label: category }))}
            className="h-[34px] w-auto min-w-[170px] text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={CIRCULAR_STATUSES.map((status) => ({ value: status, label: status }))}
            className="h-[34px] w-auto min-w-[150px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {circulars.length} {circulars.length === 1 ? 'comunicado' : 'comunicados'}
          </span>
        </div>

        {visible.length > 0 ? (
          <>
          <DsBulkBar count={selection.count} onClear={selection.clear}>
            <DsButton
              variant="secondary"
              size="sm"
              disabled={unpublishable.length === 0}
              onClick={() => bulkRun(unpublishable, publishCircular, 'publicado(s)')}
            >
              <Send className="h-3.5 w-3.5" />
              Publicar
            </DsButton>
            <DsButton
              variant="secondary"
              size="sm"
              disabled={publishableToArchive.length === 0}
              onClick={() => bulkRun(publishableToArchive, archiveCircular, 'arquivado(s)')}
            >
              <Archive className="h-3.5 w-3.5" />
              Arquivar publicados
            </DsButton>
            <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Eliminar
            </DsButton>
          </DsBulkBar>
          <div className="overflow-x-auto">
            <table className="w-full text-left" aria-label="Lista de comunicados">
              <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2.5">
                    <DsCheckbox
                      checked={selection.allSelected}
                      indeterminate={selection.someSelected}
                      onChange={selection.toggleAll}
                      ariaLabel="Selecionar todos os comunicados"
                    />
                  </th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Comunicado</th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Categoria</th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Público</th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Publicado</th>
                  <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((circular) => (
                  <tr
                    key={circular.id}
                    className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                  >
                    <td className="w-10 px-3 py-3">
                      <DsCheckbox
                        checked={selection.selectedIds.has(circular.id)}
                        onChange={() => selection.toggle(circular.id)}
                        ariaLabel={`Selecionar ${circular.title}`}
                      />
                    </td>
                    <td className="px-5 py-3">
                      <div className="min-w-[240px] max-w-[460px]">
                        <div className="flex items-center gap-2">
                          {circular.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-ds-brand" />}
                          <p className="truncate text-ds-label font-semibold text-ds-ink">
                            {circular.title}
                          </p>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-ds-xs text-ds-muted">
                          {circular.summary || circular.bodyText}
                        </p>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <DsBadge tone={CATEGORY_TONE[circular.category]}>{circular.category}</DsBadge>
                    </td>
                    <td className="max-w-[220px] px-5 py-3">
                      <span className="line-clamp-2 text-ds-sm text-ds-body">{audienceLabel(circular)}</span>
                    </td>
                    <td className="px-5 py-3">
                      <DsBadge tone={STATUS_TONE[circular.status]} dot>
                        {circular.status}
                      </DsBadge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-ds-sm text-ds-body">
                      {circular.publishedAt
                        ? formatDateHuman(circular.publishedAt.slice(0, 10))
                        : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setPreview(circular)}
                          aria-label={`Pré-visualizar ${circular.title}`}
                          title="Pré-visualizar"
                          className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(circular)}
                          aria-label={`Editar ${circular.title}`}
                          title="Editar"
                          className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {circular.status !== 'Publicado' && (
                          <button
                            type="button"
                            onClick={() => {
                              const result = publishCircular(circular.id);
                              toast(result.ok ? 'Comunicado publicado.' : result.error ?? 'Falhou.');
                            }}
                            aria-label={`Publicar ${circular.title}`}
                            title="Publicar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-success-soft hover:text-ds-success-ink"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {circular.status === 'Publicado' && (
                          <button
                            type="button"
                            onClick={() => {
                              const result = archiveCircular(circular.id);
                              toast(result.ok ? 'Comunicado arquivado.' : result.error ?? 'Falhou.');
                            }}
                            aria-label={`Arquivar ${circular.title}`}
                            title="Arquivar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-warning-soft hover:text-ds-warning-ink"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const result = togglePinCircular(circular.id);
                            toast(
                              result.ok
                                ? circular.pinned
                                  ? 'Comunicado desafixado.'
                                  : 'Comunicado fixado no topo.'
                                : result.error ?? 'Não foi possível atualizar.'
                            );
                          }}
                          aria-label={circular.pinned ? `Desafixar ${circular.title}` : `Fixar ${circular.title}`}
                          title={circular.pinned ? 'Desafixar' : 'Fixar'}
                          className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
                        >
                          {circular.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(circular)}
                          aria-label={`Eliminar ${circular.title}`}
                          title="Eliminar"
                          className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink"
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
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
              <Megaphone className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum comunicado encontrado</h3>
            <p className="text-ds-label text-ds-muted">
              Crie o primeiro comunicado para os colaboradores.
            </p>
            <DsButton variant="primary" className="mt-2" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo comunicado
            </DsButton>
          </div>
        )}
      </DsCard>

      <DsDialog
        open={Boolean(preview)}
        title={preview?.title ?? 'Pré-visualização'}
        onClose={() => setPreview(null)}
        className="max-h-[calc(100vh-40px)] max-w-4xl overflow-y-auto"
        footer={
          <DsButton variant="secondary" onClick={() => setPreview(null)}>
            Fechar
          </DsButton>
        }
      >
        {preview && (
          <div className="rounded-ds-lg bg-ds-canvas p-3">
            <CircularPaper circular={preview} />
          </div>
        )}
      </DsDialog>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar comunicados"
        description={
          <>
            Tem a certeza que quer eliminar <strong className="text-ds-ink">{selection.count}</strong> comunicado(s)?
            Esta ação não pode ser anulada.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={Boolean(deleteTarget)}
        title="Eliminar comunicado"
        description={
          deleteTarget ? (
            <>Tem a certeza que quer eliminar “{deleteTarget.title}”? Esta ação não pode ser anulada.</>
          ) : undefined
        }
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <DsButton variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </DsButton>
            <DsButton variant="danger" onClick={confirmDelete}>
              Eliminar
            </DsButton>
          </>
        }
      />

    </div>
  );
}
