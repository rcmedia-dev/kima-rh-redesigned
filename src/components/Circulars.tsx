import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CalendarDays,
  Check,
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
  ShieldCheck,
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
import { useHr } from '../store/hr';
import {
  DsButton,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsSelect,
  DsTextarea,
} from './ds';
import { RichTextEditor } from './RichTextEditor';
import { DsBulkBar, DsBulkConfirmDialog, useTableSelection } from './tableBulk';
import './employees-redesign.css';
import './events-redesign.css';

const CATEGORY_CHIP: Record<CircularCategory, string> = {
  Geral: 'neutral',
  Salários: 'info',
  Manutenção: 'amber',
  RH: 'brand',
  Urgente: 'rose',
};

const CATEGORY_ICO: Record<CircularCategory, string> = {
  Geral: 'tint-neutral',
  Salários: 'tint-info',
  Manutenção: 'tint-amber',
  RH: 'tint-brand',
  Urgente: 'tint-rose',
};

const CATEGORY_BAR_GRADIENT: Record<CircularCategory, string> = {
  Geral: 'linear-gradient(90deg, #cbd5e1, #94a3b8)',
  Salários: 'linear-gradient(90deg, #7dd3fc, #38bdf8)',
  Manutenção: 'linear-gradient(90deg, #fcd34d, #f59e0b)',
  RH: 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  Urgente: 'linear-gradient(90deg, #fda4af, #f43f5e)',
};

const STATUS_PILL: Record<CircularStatus, string> = {
  Rascunho: 'off',
  Publicado: 'ok',
  Arquivado: 'info',
};

const STATUS_COLOR: Record<CircularStatus, string> = {
  Publicado: '#6ee7b7',
  Rascunho: '#fbbf24',
  Arquivado: '#7dd3fc',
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

const hasBodyText = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .trim().length > 0;

function CircularPaper({ circular }: { circular: Circular }) {
  return (
    <article className="circular-paper mx-auto w-full max-w-[68ch] bg-white px-7 py-8 text-[14.5px] leading-[1.6] text-[#1f2937] sm:px-9 sm:py-10">
      <div className="mb-6 border-b border-[#e5e7eb] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-[#f3f0fa] px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-[#5b21b6]">
            {circular.category}
          </span>
          <span className="text-[11.5px] text-[#6b7280]">
            {circular.publishedAt
              ? formatDateHuman(circular.publishedAt.slice(0, 10))
              : 'Rascunho'}
          </span>
        </div>
        <h1 className="text-[24px] font-bold leading-[1.2] text-[#111827]">{circular.title}</h1>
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

  const todayLabel = getTodayLabel();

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
  const unpublishable = selection.selectedItems.filter(
    (circular) => circular.status !== 'Publicado'
  );
  const publishableToArchive = selection.selectedItems.filter(
    (circular) => circular.status === 'Publicado'
  );

  const bulkRun = (
    targets: Circular[],
    action: (id: string) => { ok: boolean; error?: string },
    doneLabel: string
  ) => {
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

  const stats = useMemo(() => {
    const published = circulars.filter((circular) => circular.status === 'Publicado').length;
    const drafts = circulars.filter((circular) => circular.status === 'Rascunho').length;
    const archived = circulars.filter((circular) => circular.status === 'Arquivado').length;
    const pinned = circulars.filter((circular) => circular.pinned).length;
    const byCategory = CIRCULAR_CATEGORIES.map((category) => ({
      category,
      count: circulars.filter((circular) => circular.category === category).length,
    }));

    return { total: circulars.length, published, drafts, archived, pinned, byCategory };
  }, [circulars]);

  const lead =
    stats.total === 0
      ? 'Ainda não há comunicados registados. Crie o primeiro comunicado para informar a equipa.'
      : `${stats.total} ${stats.total === 1 ? 'comunicado registado' : 'comunicados registados'}: ${stats.published} ${
          stats.published === 1 ? 'publicado' : 'publicados'
        }, ${stats.drafts} ${stats.drafts === 1 ? 'rascunho' : 'rascunhos'} e ${stats.pinned} ${
          stats.pinned === 1 ? 'fixado' : 'fixados'
        } no topo do portal.`;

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

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setStatusFilter('');
  };

  const showDrafts = () => {
    setStatusFilter('Rascunho');
    document.getElementById('circulars-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (view === 'form') {
    const titleOk = values.title.trim().length > 0;
    const bodyOk = hasBodyText(values.bodyHtml);
    const audienceOk =
      values.audienceType === 'Todos' ||
      (values.audienceType === 'Departamentos' && values.audienceDepartments.length > 0) ||
      (values.audienceType === 'Colaboradores' && values.audienceEmployeeIds.length > 0);
    const requiredItems = [
      { label: 'título', ok: titleOk },
      { label: 'público', ok: audienceOk },
      { label: 'conteúdo', ok: bodyOk },
    ];
    const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
    const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
    const progressNote =
      missing.length === 0
        ? 'Pronto para guardar ou publicar'
        : `Faltam ${missing.length}: ${missing.join(', ')}`;

    return (
      <div className="emp-page events-page">
        <div className="wrap">
          {/* Hero */}
          <section className="hero" aria-labelledby="circular-form-title">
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
                    <button type="button" role="tab" aria-selected="false" onClick={onBackToEvents}>
                      Eventos
                    </button>
                    <button type="button" role="tab" aria-selected="true" className="on">
                      Comunicados
                    </button>
                  </div>
                </div>
                <h1 id="circular-form-title">
                  {editing ? 'Editar comunicado' : 'Novo comunicado'}
                </h1>
                <p className="lead">
                  Escreva um comunicado com formatação e publique para os colaboradores no mobile e
                  no portal.
                </p>
                <div className="hero-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => save('Publicado')}
                  >
                    <Send className="ic" />
                    {editing ? 'Guardar e publicar' : 'Publicar'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => save('Rascunho')}
                  >
                    <FileText className="ic" />
                    Guardar rascunho
                  </button>
                  <button type="button" className="btn-ghost" onClick={closeForm}>
                    <ArrowLeft className="ic" />
                    Cancelar
                  </button>
                </div>
              </div>

              <div className="queue progress" aria-label="Progresso do comunicado">
                <div className="queue-head">
                  <span className="queue-title">Progresso do comunicado</span>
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

          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <Megaphone className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Detalhes do comunicado</h2>
                    <p className="sec-sub">Título, categoria, validade e público destinatário</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Título"
                      htmlFor="circular-title"
                      required
                      className="span-2"
                    >
                      <DsInput
                        id="circular-title"
                        maxLength={160}
                        value={values.title}
                        onChange={(event) => updateValue('title', event.target.value)}
                        placeholder="Ex.: Manutenção do escritório no sábado"
                      />
                    </DsField>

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

                    <DsField
                      label="Resumo"
                      htmlFor="circular-summary"
                      optional
                      hint="Aparece na lista do mobile. Se ficar vazio, usamos o início do texto."
                      className="span-2"
                    >
                      <DsTextarea
                        id="circular-summary"
                        maxLength={280}
                        value={values.summary}
                        onChange={(event) => updateValue('summary', event.target.value)}
                        placeholder="Uma frase curta para pré-visualização."
                        rows={2}
                      />
                    </DsField>

                    <DsField
                      label="Público"
                      htmlFor="circular-audience"
                      required
                      className="span-2"
                    >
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
                      <div className="audience-box span-2">
                        <p className="audience-title">Departamentos</p>
                        {departments.length === 0 ? (
                          <p className="text-ds-sm text-ds-muted">Sem departamentos registados.</p>
                        ) : (
                          <div className="chip-group">
                            {departments.map((department) => {
                              const active = values.audienceDepartments.includes(department.name);
                              return (
                                <button
                                  key={department.name}
                                  type="button"
                                  onClick={() => toggleDepartment(department.name)}
                                  className={`sel-chip${active ? ' on' : ''}`}
                                >
                                  {department.name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {values.audienceType === 'Colaboradores' && (
                      <div className="audience-box span-2">
                        <p className="audience-title">Colaboradores</p>
                        <div className="emp-pick-grid">
                          {employees
                            .filter((employee) => employee.status === 'Ativo')
                            .map((employee) => {
                              const active = values.audienceEmployeeIds.includes(employee.id);
                              return (
                                <button
                                  key={employee.id}
                                  type="button"
                                  onClick={() => toggleEmployee(employee.id)}
                                  className={`emp-pick-btn${active ? ' on' : ''}`}
                                >
                                  <span className="min-w-0">
                                    <strong>{employee.name}</strong>
                                    <small>{employee.department}</small>
                                  </span>
                                  {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info" aria-hidden="true">
                    <FileText className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Conteúdo</h2>
                    <p className="sec-sub">Formate o texto apresentado no portal do colaborador</p>
                  </div>
                </div>
                <div className="card-body">
                  <RichTextEditor
                    key={editing?.id ?? 'new'}
                    value={values.bodyHtml}
                    onChange={(html) => updateValue('bodyHtml', html)}
                  />
                </div>
              </section>

              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint" aria-hidden="true">
                    <Pin className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Destaque e publicação</h2>
                    <p className="sec-sub">Defina se o comunicado fica fixado no topo</p>
                  </div>
                </div>
                <div className="card-body">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={values.pinned}
                      onChange={(event) => updateValue('pinned', event.target.checked)}
                      aria-label="Fixar no topo"
                    />
                    <span className={`switch ${values.pinned ? 'on' : ''}`} aria-hidden="true">
                      <i />
                    </span>
                    <span className="switch-txt">
                      <strong>Fixar no topo</strong>
                      <p>O comunicado aparece primeiro no portal e na app do colaborador.</p>
                    </span>
                  </label>

                  {formError && (
                    <p className="error-banner" role="alert">
                      <AlertCircle className="ic" aria-hidden="true" />
                      {formError}
                    </p>
                  )}

                  <div className="circ-actions">
                    <button type="button" className="btn-line" onClick={closeForm}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn-line"
                      onClick={() => save('Rascunho')}
                    >
                      <FileText className="ic" />
                      Guardar rascunho
                    </button>
                    <button
                      type="button"
                      className="btn-solid"
                      onClick={() => save('Publicado')}
                    >
                      <Send className="ic" />
                      {editing ? 'Guardar e publicar' : 'Publicar'}
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* Coluna lateral: pré-visualização */}
            <aside className="side-col">
              <section className="card" aria-labelledby="circular-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="circular-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Como os colaboradores veem o comunicado</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="paper-frame">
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
                        publishedAt:
                          values.status === 'Publicado' ? new Date().toISOString() : undefined,
                        expiresAt: undefined,
                        authorId: editing?.authorId ?? '',
                        authorName: editing?.authorName ?? 'Equipa de RH',
                        createdAt: editing?.createdAt ?? new Date().toISOString(),
                      }}
                    />
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  const maxCatCount = Math.max(1, ...stats.byCategory.map((item) => item.count));
  const queueSegments: { status: CircularStatus; count: number }[] = [
    { status: 'Publicado', count: stats.published },
    { status: 'Rascunho', count: stats.drafts },
    { status: 'Arquivado', count: stats.archived },
  ];

  return (
    <div className="emp-page events-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="circulars-hero-title">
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
                  <button type="button" role="tab" aria-selected="false" onClick={onBackToEvents}>
                    Eventos
                  </button>
                  <button type="button" role="tab" aria-selected="true" className="on">
                    Comunicados
                  </button>
                </div>
              </div>
              <h1 id="circulars-hero-title">Comunicados</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo comunicado
                </button>
                <button type="button" className="btn-ghost" onClick={onBackToEvents}>
                  <CalendarDays className="ic" />
                  Ver eventos
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Estado das publicações">
              <div className="queue-head">
                <span className="queue-title">Estado das publicações</span>
                <span className={`live${stats.drafts > 0 ? ' amber' : ''}`}>
                  <i />
                  {stats.drafts > 0 ? `${stats.drafts} em rascunho` : 'Em direto'}
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'comunicado' : 'comunicados'}</span>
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
        <section className="summary" aria-label="Resumo dos comunicados">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Megaphone className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Comunicados</p>
              <p className="value">{stats.total}</p>
              <p className="hint">no total</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <Send className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Publicados</p>
              <p className="value">{stats.published}</p>
              <p className="hint">visíveis no mobile</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <FileText className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Rascunhos</p>
              <p className="value">{stats.drafts}</p>
              <p className="hint">ainda não publicados</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Pin className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Fixados</p>
              <p className="value">{stats.pinned}</p>
              <p className="hint">no topo do portal</p>
            </div>
          </div>
        </section>

        {/* Lista */}
        <section
          className="card"
          id="circulars-catalog"
          aria-labelledby="circulars-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="circulars-cat-title">
                Lista de comunicados
              </h2>
              <p className="card-sub">
                Publique comunicados formatados para toda a empresa, departamentos ou equipas.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo comunicado
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar comunicados…"
                aria-label="Buscar comunicados"
              />
            </label>
            <select
              className="select"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              aria-label="Filtrar por categoria"
            >
              <option value="">Todas as categorias</option>
              {CIRCULAR_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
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
              {CIRCULAR_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <span className="tbl-count">
              {visible.length} {visible.length === 1 ? 'comunicado' : 'comunicados'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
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
            </div>
          )}

          {visible.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Lista de comunicados">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os comunicados"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Comunicado</th>
                      <th scope="col">Categoria</th>
                      <th scope="col">Público</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Publicado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((circular) => (
                      <tr
                        key={circular.id}
                        className={circular.status === 'Arquivado' ? 'is-off' : ''}
                      >
                        <td>
                          <DsCheckbox
                            checked={selection.selectedIds.has(circular.id)}
                            onChange={() => selection.toggle(circular.id)}
                            ariaLabel={`Selecionar ${circular.title}`}
                            className="emp-check"
                          />
                        </td>
                        <td>
                          <div className="role-cell">
                            <span
                              className={`role-ico ${CATEGORY_ICO[circular.category]}`}
                              aria-hidden="true"
                            >
                              <Megaphone className="ic" />
                            </span>
                            <div className="min-w-0">
                              <strong>
                                {circular.pinned && <Pin className="pin-ico" aria-hidden="true" />}
                                <span style={{ color: 'inherit', fontSize: 'inherit' }}>
                                  {circular.title}
                                </span>
                              </strong>
                              <span title={circular.summary || circular.bodyText}>
                                {circular.summary || circular.bodyText || 'Sem resumo'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`chip ${CATEGORY_CHIP[circular.category]}`}>
                            {circular.category}
                          </span>
                        </td>
                        <td>
                          <span className="audience-cell">{audienceLabel(circular)}</span>
                        </td>
                        <td>
                          <span className={`pill ${STATUS_PILL[circular.status]}`}>
                            <i />
                            {circular.status}
                          </span>
                        </td>
                        <td className="date-cell">
                          {circular.publishedAt
                            ? formatDateHuman(circular.publishedAt.slice(0, 10))
                            : '—'}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => setPreview(circular)}
                              aria-label={`Pré-visualizar ${circular.title}`}
                              title="Pré-visualizar"
                            >
                              <Eye className="ic" />
                            </button>
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => openEdit(circular)}
                              aria-label={`Editar ${circular.title}`}
                              title="Editar"
                            >
                              <Pencil className="ic" />
                            </button>
                            {circular.status !== 'Publicado' && (
                              <button
                                type="button"
                                className="ico-act ok"
                                onClick={() => {
                                  const result = publishCircular(circular.id);
                                  toast(
                                    result.ok ? 'Comunicado publicado.' : result.error ?? 'Falhou.'
                                  );
                                }}
                                aria-label={`Publicar ${circular.title}`}
                                title="Publicar"
                              >
                                <Send className="ic" />
                              </button>
                            )}
                            {circular.status === 'Publicado' && (
                              <button
                                type="button"
                                className="ico-act warn"
                                onClick={() => {
                                  const result = archiveCircular(circular.id);
                                  toast(
                                    result.ok ? 'Comunicado arquivado.' : result.error ?? 'Falhou.'
                                  );
                                }}
                                aria-label={`Arquivar ${circular.title}`}
                                title="Arquivar"
                              >
                                <Archive className="ic" />
                              </button>
                            )}
                            <button
                              type="button"
                              className="ico-act"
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
                              aria-label={
                                circular.pinned
                                  ? `Desafixar ${circular.title}`
                                  : `Fixar ${circular.title}`
                              }
                              title={circular.pinned ? 'Desafixar' : 'Fixar'}
                            >
                              {circular.pinned ? (
                                <PinOff className="ic" />
                              ) : (
                                <Pin className="ic" />
                              )}
                            </button>
                            <button
                              type="button"
                              className="ico-act danger"
                              onClick={() => setDeleteTarget(circular)}
                              aria-label={`Eliminar ${circular.title}`}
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
              <div className="m-cards" aria-label="Lista de comunicados">
                {visible.map((circular) => (
                  <div key={circular.id} className="m-item">
                    <div className="m-top">
                      <span
                        className={`role-ico ${CATEGORY_ICO[circular.category]}`}
                        aria-hidden="true"
                      >
                        <Megaphone className="ic" />
                      </span>
                      <div className="m-id">
                        <div className="m-name">
                          <strong>{circular.title}</strong>
                          <span className={`chip ${CATEGORY_CHIP[circular.category]}`}>
                            {circular.category}
                          </span>
                        </div>
                        <p className="m-meta">
                          {audienceLabel(circular)}
                          {circular.publishedAt
                            ? ` · ${formatDateHuman(circular.publishedAt.slice(0, 10))}`
                            : ' · Rascunho'}
                        </p>
                      </div>
                      <span className={`pill ${STATUS_PILL[circular.status]}`}>
                        <i />
                        {circular.status}
                      </span>
                    </div>
                    <div className="m-acts">
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => setPreview(circular)}
                      >
                        <Eye className="ic" />
                        Ver
                      </button>
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => openEdit(circular)}
                      >
                        <Pencil className="ic" />
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => setDeleteTarget(circular)}
                      >
                        <Trash2 className="ic" />
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="tbl-foot">
                <span>
                  Mostrando 1–{visible.length} de {visible.length}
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
                <Megaphone className="ic" />
              </span>
              <h3>Nenhum comunicado encontrado</h3>
              <p>
                {circulars.length === 0
                  ? 'Crie o primeiro comunicado para os colaboradores.'
                  : 'Ajuste os filtros ou crie um novo comunicado.'}
              </p>
              <div className="emp-empty-acts">
                {(search || categoryFilter || statusFilter) && (
                  <button type="button" className="btn-line sm" onClick={clearFilters}>
                    Limpar filtros
                  </button>
                )}
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo comunicado
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Por categoria + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="circulars-cat-breakdown-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="circulars-cat-breakdown-title">
                  Comunicados por categoria
                </h2>
                <p className="card-sub">Distribuição dos avisos publicados e em rascunho</p>
              </div>
              <button type="button" className="link-btn" onClick={onBackToEvents}>
                Ver eventos
              </button>
            </div>
            <div className="card-body">
              {stats.byCategory.map((item) => (
                <div key={item.category} className="dep">
                  <div className="dep-top">
                    <span className={`chip ${CATEGORY_CHIP[item.category]}`}>{item.category}</span>
                    <span className="dep-val num">
                      {item.count} {item.count === 1 ? 'comunicado' : 'comunicados'}
                    </span>
                  </div>
                  <div className="dep-bar">
                    <i
                      style={{
                        width: `${stats.total > 0 ? (item.count / maxCatCount) * 100 : 0}%`,
                        background: CATEGORY_BAR_GRADIENT[item.category],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="circulars-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="circulars-actions-title">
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
                    <span className="action-label">Novo comunicado</span>
                  </button>
                  <button type="button" className="action" onClick={onBackToEvents}>
                    <span className="action-ico tint-info">
                      <CalendarDays className="ic" />
                    </span>
                    <span className="action-label">Ver eventos</span>
                  </button>
                  <button type="button" className="action" onClick={showDrafts}>
                    <span className="action-ico tint-amber">
                      <FileText className="ic" />
                    </span>
                    <span className="action-label">Ver rascunhos</span>
                  </button>
                  <button
                    type="button"
                    className="action"
                    onClick={() => {
                      setStatusFilter('Publicado');
                      document
                        .getElementById('circulars-catalog')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <span className="action-ico tint-mint">
                      <Check className="ic" />
                    </span>
                    <span className="action-label">Ver publicados</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Visível no portal do colaborador</strong>
                <p>
                  Comunicados publicados ficam disponíveis para o público selecionado. Fixe um
                  comunicado para o destacar no topo da lista no mobile.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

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
            Tem a certeza que quer eliminar{' '}
            <strong className="text-ds-ink">{selection.count}</strong> comunicado(s)? Esta ação não
            pode ser anulada.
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
            <>
              Tem a certeza que quer eliminar “{deleteTarget.title}”? Esta ação não pode ser
              anulada.
            </>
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
