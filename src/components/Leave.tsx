import { toast } from 'sonner';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Paperclip,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { LEAVE_TYPES } from '../mockData';
import type { LeaveRequest } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { countDays, formatDateRange, workingDaysBetween } from '../lib/dates';
import { useHr } from '../store/hr';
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
import './leave-redesign.css';

const STATUSES: LeaveRequest['status'][] = ['Pendente', 'Aprovada', 'Rejeitada'];

const QUICK_DECISION_NOTES = [
  'Período sem conflitos com a equipa.',
  'Equipa sem cobertura neste período.',
  'Documento de justificação em falta.',
  'Saldo de férias insuficiente.',
  'Pedido aprovado conforme política interna.',
];

const TYPE_CHIP: Record<LeaveRequest['type'], string> = {
  'Férias': 'brand',
  'Médica': 'info',
  'Maternidade': 'amber',
  'Pessoal': 'neutral',
  'Sem vencimento': 'neutral',
};

const TYPE_BAR_GRADIENT: Record<LeaveRequest['type'], string> = {
  'Férias': 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  'Médica': 'linear-gradient(90deg, #7dd3fc, #38bdf8)',
  'Maternidade': 'linear-gradient(90deg, #fcd34d, #f59e0b)',
  'Pessoal': 'linear-gradient(90deg, #6ee7b7, #10b981)',
  'Sem vencimento': 'linear-gradient(90deg, #cbd5e1, #94a3b8)',
};

const STATUS_PILL: Record<LeaveRequest['status'], string> = {
  Aprovada: 'ok',
  Rejeitada: 'bad',
  Pendente: 'warn',
};

const STATUS_COLOR: Record<LeaveRequest['status'], string> = {
  Pendente: '#fbbf24',
  Aprovada: '#6ee7b7',
  Rejeitada: '#fb7185',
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
  type: LeaveRequest['type'];
  startDate: string;
  endDate: string;
  reason: string;
  attachmentName: string;
}

type FormErrors = Partial<Record<'employee' | 'startDate' | 'endDate', string>>;

const toFormValues = (request: LeaveRequest | null): FormValues => ({
  employeeId: request?.employeeId ?? '',
  employee: request?.employee ?? '',
  type: request?.type ?? 'Férias',
  startDate: request?.startDate ?? '',
  endDate: request?.endDate ?? '',
  reason: request?.reason ?? '',
  attachmentName: request?.attachmentName ?? '',
});

interface LeaveFormProps {
  request: LeaveRequest | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function LeaveForm({ request, onSubmit, onCancel }: LeaveFormProps) {
  const { employees, leaveBalance } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(request));
  const [errors, setErrors] = useState<FormErrors>({});
  const todayLabel = getTodayLabel();

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const selectEmployee = (employeeId: string) => {
    const employee = employees.find((item) => item.id === employeeId);
    setValues((prev) => ({ ...prev, employeeId, employee: employee?.name ?? '' }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (!values.employeeId) next.employee = 'Selecione um colaborador.';
    if (!values.startDate) next.startDate = 'Indique a data de início.';
    if (!values.endDate) next.endDate = 'Indique a data de fim.';
    if (values.startDate && values.endDate && values.endDate < values.startDate) {
      next.endDate = 'A data de fim deve ser igual ou posterior ao início.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`leave-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const selectedEmployee = employees.find((item) => item.id === values.employeeId);
  const days = countDays(values.startDate, values.endDate);
  const workingDays =
    values.startDate && values.endDate ? workingDaysBetween(values.startDate, values.endDate) : 0;
  const year = Number((values.startDate || new Date().toISOString()).slice(0, 4));
  const balance = values.employeeId ? leaveBalance(values.employeeId, year) : null;
  // Ao editar um pedido pendente, os seus dias já contam no saldo; somamos de volta
  // para comparar apenas o novo período.
  const ownPendingDays =
    request?.status === 'Pendente' &&
    request.type === 'Férias' &&
    request.startDate.startsWith(String(year))
      ? request.workingDays
      : 0;
  const availableForRequest = (balance?.available ?? 0) + ownPendingDays;
  const exceedsBalance = values.type === 'Férias' && balance !== null && workingDays > availableForRequest;

  const employeeOk = Boolean(values.employeeId);
  const startOk = Boolean(values.startDate);
  const periodOk = Boolean(values.startDate && values.endDate && values.endDate >= values.startDate);
  const readyOk = employeeOk && periodOk;

  const checklist = [
    { label: 'Colaborador escolhido', ok: employeeOk },
    { label: 'Data de início', ok: startOk },
    { label: 'Período válido', ok: periodOk },
    { label: request ? 'Pronto para guardar' : 'Pronto para criar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'colaborador', ok: employeeOk },
    { label: 'data de início', ok: startOk },
    { label: 'data de fim', ok: periodOk },
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const submitLabel = request ? 'Guardar alterações' : 'Criar pedido';
  const currentStatus = request?.status ?? 'Pendente';

  return (
    <div className="emp-page leave-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="leave-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="leave-form-title">{request ? 'Editar pedido' : 'Novo pedido'}</h1>
              <p className="lead">
                {request
                  ? `Atualize o pedido de ${request.employee}. As alterações refletem-se no saldo e na frequência.`
                  : 'Registe o tipo de ausência, o período e o motivo. Os campos com * são obrigatórios.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="leave-form" className="btn-primary">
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
                <span className="queue-title">Progresso do pedido</span>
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

        <form id="leave-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <CalendarDays className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Dados do pedido</h2>
                    <p className="sec-sub">Colaborador, tipo de ausência, datas e justificação</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Colaborador"
                      htmlFor="leave-employee"
                      required
                      error={errors.employee}
                      hint="O departamento é preenchido automaticamente."
                    >
                      <DsSelect
                        id="leave-employee"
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
                      label="Tipo"
                      htmlFor="leave-type"
                      required
                      hint="Categoria usada nos relatórios de ausência."
                    >
                      <DsSelect
                        id="leave-type"
                        value={values.type}
                        onChange={(event) =>
                          update('type', event.target.value as LeaveRequest['type'])
                        }
                        options={LEAVE_TYPES.map((type) => ({ value: type, label: type }))}
                      />
                    </DsField>

                    <DsField
                      label="Data de início"
                      htmlFor="leave-startDate"
                      required
                      error={errors.startDate}
                      hint="Primeiro dia de ausência."
                    >
                      <DsInput
                        id="leave-startDate"
                        type="date"
                        value={values.startDate}
                        onChange={(event) => update('startDate', event.target.value)}
                        invalid={Boolean(errors.startDate)}
                      />
                    </DsField>

                    <DsField
                      label="Data de fim"
                      htmlFor="leave-endDate"
                      required
                      error={errors.endDate}
                      hint={
                        days !== null
                          ? `Duração: ${days} dia(s) · ${workingDays} dia(s) úteis.`
                          : 'Escolha as datas para calcular os dias.'
                      }
                    >
                      <DsInput
                        id="leave-endDate"
                        type="date"
                        value={values.endDate}
                        onChange={(event) => update('endDate', event.target.value)}
                        invalid={Boolean(errors.endDate)}
                      />
                    </DsField>

                    {values.type === 'Férias' && balance && (
                      <div className={`balance-box span-2${exceedsBalance ? ' over' : ''}`}>
                        <p className="b-lbl">Saldo de férias em {year}</p>
                        <p className="b-val">
                          {balance.available} de {balance.entitlement} dias disponíveis
                          <span>
                            ({balance.approved} aprovados · {balance.pending} pendentes)
                          </span>
                        </p>
                        {exceedsBalance && (
                          <p className="b-warn">
                            O pedido excede o saldo disponível em {workingDays - availableForRequest}{' '}
                            dia(s).
                          </p>
                        )}
                      </div>
                    )}

                    <DsField
                      label="Anexo"
                      htmlFor="leave-attachmentName"
                      optional
                      hint="Nome ou referência do documento de justificação (ex.: atestado.pdf)."
                      className="span-2"
                    >
                      <DsInput
                        id="leave-attachmentName"
                        value={values.attachmentName}
                        onChange={(event) => update('attachmentName', event.target.value)}
                        placeholder="Ex.: atestado-medico.pdf"
                      />
                    </DsField>

                    <DsField
                      label="Motivo"
                      htmlFor="leave-reason"
                      optional
                      hint="Justificação do pedido, visível para o RH."
                      className="span-2"
                    >
                      <DsTextarea
                        id="leave-reason"
                        value={values.reason}
                        onChange={(event) => update('reason', event.target.value)}
                        rows={3}
                        placeholder="Justificação do pedido, notas de aprovação, etc."
                      />
                    </DsField>
                  </div>

                  <p className="form-hint-foot">
                    O estado é alterado pelas ações aprovar/rejeitar da lista, com motivo
                    obrigatório.
                  </p>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="leave-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="leave-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Resumo do pedido e impacto no saldo</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    <span
                      className={`av av-xl ${avToneFor(values.employee || 'K')}`}
                      aria-hidden="true"
                    >
                      {initials(values.employee)}
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">
                        {values.employee || 'Selecionar colaborador'}
                      </p>
                      <p className="side-meta">
                        {selectedEmployee?.department || request?.department || 'Sem departamento'}{' '}
                        · {values.type.toLowerCase()}
                      </p>
                      <div className="side-chips">
                        <span className={`chip ${TYPE_CHIP[values.type]}`}>{values.type}</span>
                        <span className={`pill ${STATUS_PILL[currentStatus]}`}>
                          <i />
                          {currentStatus}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Período</span>
                      <b>
                        {values.startDate && values.endDate
                          ? formatDateRange(values.startDate, values.endDate)
                          : '—'}
                      </b>
                    </div>
                    <div className="mrow">
                      <span>Dias de calendário</span>
                      <b>{days !== null ? `${days} dia(s)` : '—'}</b>
                    </div>
                    {values.type === 'Férias' && balance && (
                      <div className="mrow">
                        <span>Saldo disponível ({year})</span>
                        <b>
                          {balance.available} / {balance.entitlement}
                        </b>
                      </div>
                    )}
                    <div className="mrow total">
                      <span>Dias úteis</span>
                      <b className="num">
                        {workingDays} <small>{workingDays === 1 ? 'dia' : 'dias'}</small>
                      </b>
                    </div>
                  </div>

                  <p className="side-desc">
                    {values.reason.trim() || 'Sem motivo indicado.'}
                  </p>
                  {values.attachmentName.trim() && (
                    <span className="side-attach">
                      <Paperclip className="ic" aria-hidden="true" />
                      {values.attachmentName.trim()}
                    </span>
                  )}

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
                  <strong>Ligado à frequência e ao saldo</strong>
                  <p>
                    Quando um pedido é aprovado, os dias abrangidos são atualizados automaticamente
                    na frequência e os dias úteis descontados do saldo anual de férias.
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

interface LeaveProps {
  onNavigate?: (tab: string) => void;
}

export default function Leave({ onNavigate }: LeaveProps) {
  const {
    leaveRequests: requests,
    leaveBalance,
    addLeave,
    updateLeave,
    deleteLeave,
    decideLeave,
  } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<LeaveRequest | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LeaveRequest | null>(null);
  const [decision, setDecision] = useState<{
    request: LeaveRequest;
    status: 'Aprovada' | 'Rejeitada';
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [bulkDecision, setBulkDecision] = useState<{
    requests: LeaveRequest[];
    status: 'Aprovada' | 'Rejeitada';
  } | null>(null);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const todayLabel = getTodayLabel();

  const visibleRequests = useMemo(() => {
    const query = search.trim().toLowerCase();

    return requests.filter((request) => {
      const matchesQuery = !query || request.employee.toLowerCase().includes(query);
      const matchesType = !typeFilter || request.type === typeFilter;
      const matchesStatus = !statusFilter || request.status === statusFilter;

      return matchesQuery && matchesType && matchesStatus;
    });
  }, [requests, search, typeFilter, statusFilter]);

  const selection = useTableSelection(visibleRequests, (request) => request.id);
  const pendingSelected = selection.selectedItems.filter(
    (request) => request.status === 'Pendente'
  );

  const openBulkDecision = (status: 'Aprovada' | 'Rejeitada') => {
    if (pendingSelected.length === 0) {
      toast('Selecione pelo menos um pedido pendente.');
      return;
    }
    setBulkDecision({ requests: pendingSelected, status });
    setBulkNote('');
  };

  const submitBulkDecision = () => {
    if (!bulkDecision) return;
    if (!bulkNote.trim()) return;

    let okCount = 0;
    let firstError = '';
    bulkDecision.requests.forEach((request) => {
      const result = decideLeave(request.id, bulkDecision.status, bulkNote);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o pedido.';
    });

    toast(
      okCount === bulkDecision.requests.length
        ? `${okCount} pedido(s) ${bulkDecision.status === 'Aprovada' ? 'aprovado(s)' : 'rejeitado(s)'}.`
        : `${okCount} de ${bulkDecision.requests.length} atualizado(s). ${firstError}`
    );
    setBulkDecision(null);
    setBulkNote('');
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((request) => {
      const result = deleteLeave(request.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o pedido.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} pedido(s) eliminado(s).`
        : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const stats = useMemo(() => {
    const approved = requests.filter((request) => request.status === 'Aprovada');
    const byType = LEAVE_TYPES.map((type) => {
      const group = requests.filter((request) => request.type === type);
      const workingDays = group.reduce((sum, request) => sum + request.workingDays, 0);
      return { type, count: group.length, workingDays };
    });

    return {
      total: requests.length,
      pending: requests.filter((request) => request.status === 'Pendente').length,
      approved: approved.length,
      rejected: requests.filter((request) => request.status === 'Rejeitada').length,
      days: approved.reduce((sum, request) => sum + request.workingDays, 0),
      byType,
    };
  }, [requests]);

  const lead =
    stats.total === 0
      ? 'Ainda não há pedidos registados. Crie o primeiro pedido de licença ou férias para começar.'
      : `${stats.total} ${stats.total === 1 ? 'pedido registado' : 'pedidos registados'}: ${stats.pending} ${
          stats.pending === 1 ? 'pendente' : 'pendentes'
        }, ${stats.approved} ${stats.approved === 1 ? 'aprovado' : 'aprovados'} e ${stats.rejected} ${
          stats.rejected === 1 ? 'rejeitado' : 'rejeitados'
        }. Total de ${stats.days} ${stats.days === 1 ? 'dia útil aprovado' : 'dias úteis aprovados'}.`;

  const openCreate = () => {
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  // Deep link: uma notificação abre diretamente o pedido indicado.
  useEffect(() => {
    const id = consumeFocus('leave');
    if (!id) return;
    const target = requests.find((request) => request.id === id);
    if (!target) return;
    if (target.status === 'Pendente') {
      setDecision({ request: target, status: 'Aprovada' });
      setDecisionNote(target.decisionNote ?? '');
    } else {
      setEditing(target);
      setView('form');
    }
    // Só corre ao montar: o pedido vem do snapshot inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useListShortcuts({
    searchId: 'leave-search',
    onNew: openCreate,
    enabled: view === 'list' && decision === null && bulkDecision === null && deleteTarget === null,
  });

  const openEdit = (request: LeaveRequest) => {
    setEditing(request);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setView('list');
  };

  const saveRequest = (values: FormValues) => {
    const data = {
      employeeId: values.employeeId,
      employee: values.employee,
      department: '',
      type: values.type,
      startDate: values.startDate,
      endDate: values.endDate,
      status: editing?.status ?? 'Pendente',
      reason: values.reason.trim(),
      attachmentName: values.attachmentName.trim(),
    } as const;

    const result = editing ? updateLeave(editing.id, data) : addLeave(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o pedido.');
      return;
    }

    toast(editing ? 'Pedido atualizado com sucesso.' : 'Pedido criado com sucesso.');
    closeForm();
  };

  const openDecision = (request: LeaveRequest, status: 'Aprovada' | 'Rejeitada') => {
    setDecision({ request, status });
    setDecisionNote(request.decisionNote ?? '');
  };

  const submitDecision = () => {
    if (!decision) return;

    const result = decideLeave(decision.request.id, decision.status, decisionNote);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível atualizar o pedido.');
      return;
    }

    toast(
      decision.status === 'Aprovada'
        ? `Pedido de ${decision.request.employee} aprovado. A frequência foi atualizada.`
        : `Pedido de ${decision.request.employee} rejeitado.`
    );
    setDecision(null);
    setDecisionNote('');
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteLeave(deleteTarget.id);
    toast(
      result.ok
        ? `Pedido de ${deleteTarget.employee} eliminado.`
        : result.error ?? 'Não foi possível eliminar o pedido.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleRequests.length === 0) {
      toast('Não há pedidos para exportar.');
      return;
    }

    exportCsv(csvFilename('licencas'), visibleRequests, [
      { header: 'Colaborador', value: (request) => request.employee },
      { header: 'Departamento', value: (request) => request.department },
      { header: 'Tipo', value: (request) => request.type },
      { header: 'Inicio', value: (request) => request.startDate },
      { header: 'Fim', value: (request) => request.endDate },
      { header: 'Dias', value: (request) => request.days },
      { header: 'Dias uteis', value: (request) => request.workingDays },
      { header: 'Estado', value: (request) => request.status },
      { header: 'Motivo', value: (request) => request.reason },
      { header: 'Anexo', value: (request) => request.attachmentName },
      { header: 'Nota de decisao', value: (request) => request.decisionNote ?? '' },
    ]);
    toast(`Exportados ${visibleRequests.length} pedido(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('');
    setStatusFilter('');
  };

  const showPending = () => {
    setStatusFilter('Pendente');
    document.getElementById('leave-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const decisionBalance = decision?.request
    ? leaveBalance(decision.request.employeeId, Number(decision.request.startDate.slice(0, 4)))
    : null;
  // O pedido pendente já está contabilizado no saldo; mostramos o saldo antes desta decisão.
  const decisionAvailable =
    decisionBalance && decision
      ? decisionBalance.available +
        (decision.request.status === 'Pendente' && decision.request.type === 'Férias'
          ? decision.request.workingDays
          : 0)
      : 0;

  if (view === 'form') {
    return <LeaveForm request={editing} onSubmit={saveRequest} onCancel={closeForm} />;
  }

  const maxTypeCount = Math.max(1, ...stats.byType.map((item) => item.count));
  const queueSegments: { status: LeaveRequest['status']; count: number }[] = [
    { status: 'Pendente', count: stats.pending },
    { status: 'Aprovada', count: stats.approved },
    { status: 'Rejeitada', count: stats.rejected },
  ];

  return (
    <div className="emp-page leave-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="leave-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="leave-hero-title">Licenças e Férias</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo pedido
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Fila de decisões">
              <div className="queue-head">
                <span className="queue-title">Fila de decisões</span>
                <span className={`live${stats.pending > 0 ? ' amber' : ''}`}>
                  <i />
                  {stats.pending > 0 ? `${stats.pending} por decidir` : 'Em dia'}
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'pedido registado' : 'pedidos registados'}</span>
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
        <section className="summary" aria-label="Resumo de licenças e férias">
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pendentes</p>
              <p className="value">{stats.pending}</p>
              <p className="hint">a aguardar decisão</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <CheckCircle2 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Aprovados</p>
              <p className="value">{stats.approved}</p>
              <p className="hint">pedidos aprovados</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-rose">
              <XCircle className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Rejeitados</p>
              <p className="value">{stats.rejected}</p>
              <p className="hint">pedidos recusados</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <CalendarDays className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Dias úteis aprovados</p>
              <p className="value">{stats.days}</p>
              <p className="hint">soma dos aprovados</p>
            </div>
          </div>
        </section>

        {/* Pedidos */}
        <section
          className="card"
          id="leave-catalog"
          aria-labelledby="leave-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="leave-cat-title">
                Pedidos de licença e férias
              </h2>
              <p className="card-sub">
                Gira pedidos, valide saldos e conflitos e registe o motivo de cada decisão.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo pedido
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                id="leave-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por colaborador… ( / )"
                aria-label="Buscar pedidos"
              />
            </label>
            <select
              className="select"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              aria-label="Filtrar por tipo"
            >
              <option value="">Todos os tipos</option>
              {LEAVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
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
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <span className="tbl-count">
              {visibleRequests.length} {visibleRequests.length === 1 ? 'pedido' : 'pedidos'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
              <DsBulkBar count={selection.count} onClear={selection.clear}>
                <DsButton
                  variant="secondary"
                  size="sm"
                  disabled={pendingSelected.length === 0}
                  onClick={() => openBulkDecision('Aprovada')}
                >
                  <Check className="h-3.5 w-3.5" />
                  Aprovar pendentes
                </DsButton>
                <DsButton
                  variant="secondary"
                  size="sm"
                  disabled={pendingSelected.length === 0}
                  onClick={() => openBulkDecision('Rejeitada')}
                >
                  <X className="h-3.5 w-3.5" />
                  Rejeitar pendentes
                </DsButton>
                <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </DsButton>
              </DsBulkBar>
            </div>
          )}

          {visibleRequests.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Pedidos de licença e férias">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os pedidos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Colaborador</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Período</th>
                      <th scope="col">Motivo</th>
                      <th scope="col">Dias</th>
                      <th scope="col">Saldo</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRequests.map((request) => {
                      const days = request.days || countDays(request.startDate, request.endDate) || 0;
                      const pending = request.status === 'Pendente';
                      const balance = leaveBalance(
                        request.employeeId,
                        Number(request.startDate.slice(0, 4))
                      );

                      return (
                        <tr key={request.id}>
                          <td>
                            <DsCheckbox
                              checked={selection.selectedIds.has(request.id)}
                              onChange={() => selection.toggle(request.id)}
                              ariaLabel={`Selecionar pedido de ${request.employee}`}
                              className="emp-check"
                            />
                          </td>
                          <td>
                            <div className="who">
                              <span
                                className={`av ${avToneFor(request.employee)}`}
                                aria-hidden="true"
                              >
                                {initials(request.employee)}
                              </span>
                              <div className="min-w-0">
                                <strong>{request.employee}</strong>
                                <span>{request.department || '—'}</span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`chip ${TYPE_CHIP[request.type]}`}>{request.type}</span>
                            {request.attachmentName && (
                              <span className="attach" title={request.attachmentName}>
                                <Paperclip className="ic" aria-hidden="true" />
                                {request.attachmentName}
                              </span>
                            )}
                          </td>
                          <td className="period-cell">
                            {formatDateRange(request.startDate, request.endDate)}
                          </td>
                          <td>
                            {request.reason ? (
                              <span className="reason-cell" title={request.reason}>
                                {request.reason}
                              </span>
                            ) : (
                              <span className="muted-cell">—</span>
                            )}
                          </td>
                          <td className="days-cell">
                            {days} {days === 1 ? 'dia' : 'dias'}
                            <span>{request.workingDays} úteis</span>
                          </td>
                          <td
                            className={`balance-cell${
                              request.type === 'Férias' && balance.available === 0 ? ' empty' : ''
                            }`}
                          >
                            {request.type === 'Férias' ? (
                              `${balance.available} / ${balance.entitlement}`
                            ) : (
                              <span className="muted-cell">—</span>
                            )}
                          </td>
                          <td>
                            <span className={`pill ${STATUS_PILL[request.status]}`}>
                              <i />
                              {request.status}
                            </span>
                            {request.decisionNote && (
                              <span className="notes" title={request.decisionNote}>
                                {request.decisionNote}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="row-actions">
                              {pending && (
                                <>
                                  <button
                                    type="button"
                                    className="ico-act ok"
                                    onClick={() => openDecision(request, 'Aprovada')}
                                    aria-label={`Aprovar pedido de ${request.employee}`}
                                    title="Aprovar"
                                  >
                                    <Check className="ic" />
                                  </button>
                                  <button
                                    type="button"
                                    className="ico-act danger"
                                    onClick={() => openDecision(request, 'Rejeitada')}
                                    aria-label={`Rejeitar pedido de ${request.employee}`}
                                    title="Rejeitar"
                                  >
                                    <X className="ic" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openEdit(request)}
                                aria-label={`Editar pedido de ${request.employee}`}
                                title="Editar"
                              >
                                <Pencil className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act danger"
                                onClick={() => setDeleteTarget(request)}
                                aria-label={`Eliminar pedido de ${request.employee}`}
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
              <div className="m-cards" aria-label="Pedidos de licença e férias">
                {visibleRequests.map((request) => {
                  const pending = request.status === 'Pendente';
                  const balance = leaveBalance(
                    request.employeeId,
                    Number(request.startDate.slice(0, 4))
                  );

                  return (
                    <div key={request.id} className="m-item">
                      <div className="m-top">
                        <div className="m-check">
                          <DsCheckbox
                            checked={selection.selectedIds.has(request.id)}
                            onChange={() => selection.toggle(request.id)}
                            ariaLabel={`Selecionar pedido de ${request.employee}`}
                            className="emp-check"
                          />
                        </div>
                        <span
                          className={`av ${avToneFor(request.employee)}`}
                          aria-hidden="true"
                        >
                          {initials(request.employee)}
                        </span>
                        <div className="m-id">
                          <div className="m-name">
                            <strong>{request.employee}</strong>
                            <span className={`chip ${TYPE_CHIP[request.type]}`}>{request.type}</span>
                            <span className={`pill ${STATUS_PILL[request.status]}`}>
                              <i />
                              {request.status}
                            </span>
                          </div>
                          <p className="m-meta">
                            {request.department}
                            {request.department ? ' · ' : ''}
                            {formatDateRange(request.startDate, request.endDate)} ·{' '}
                            {request.workingDays} dia(s) úteis
                            {request.type === 'Férias'
                              ? ` · saldo ${balance.available}/${balance.entitlement}`
                              : ''}
                          </p>
                          <p className="m-meta">
                            Motivo: {request.reason || 'sem motivo indicado.'}
                          </p>
                          {request.attachmentName && (
                            <span className="m-attach">
                              <Paperclip className="ic" aria-hidden="true" />
                              {request.attachmentName}
                            </span>
                          )}
                          {request.decisionNote && (
                            <p className="m-meta">Decisão: {request.decisionNote}</p>
                          )}
                        </div>
                      </div>
                      <div className="m-acts">
                        {pending && (
                          <>
                            <button
                              type="button"
                              className="btn-line sm"
                              onClick={() => openDecision(request, 'Aprovada')}
                            >
                              <Check className="ic" />
                              Aprovar
                            </button>
                            <button
                              type="button"
                              className="btn-line sm"
                              onClick={() => openDecision(request, 'Rejeitada')}
                            >
                              <X className="ic" />
                              Rejeitar
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openEdit(request)}
                        >
                          <Pencil className="ic" />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => setDeleteTarget(request)}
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
                  Mostrando 1–{visibleRequests.length} de {visibleRequests.length}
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
              <h3>Nenhum pedido encontrado</h3>
              <p>Ajuste os filtros ou crie um novo pedido.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo pedido
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Pedidos por tipo + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="leave-types-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="leave-types-title">
                  Pedidos por tipo
                </h2>
                <p className="card-sub">Distribuição dos pedidos e dias úteis solicitados</p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigate('approvals')}
                >
                  Ver aprovações
                </button>
              )}
            </div>
            <div className="card-body">
              {stats.byType.map((item) => (
                <div key={item.type} className="dep">
                  <div className="dep-top">
                    <span className={`chip ${TYPE_CHIP[item.type]}`}>{item.type}</span>
                    <span className="dep-count">
                      {item.workingDays} {item.workingDays === 1 ? 'dia útil' : 'dias úteis'}
                    </span>
                    <span className="dep-val num">
                      {item.count} {item.count === 1 ? 'pedido' : 'pedidos'}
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
            <section className="card" aria-labelledby="leave-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="leave-actions-title">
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
                    <span className="action-label">Novo pedido</span>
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
                <strong>Ligado à frequência e ao saldo</strong>
                <p>
                  Cada decisão fica registada na auditoria com motivo obrigatório. Os pedidos
                  aprovados atualizam automaticamente a frequência e o saldo de férias.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsDialog
        open={decision !== null}
        title={decision?.status === 'Aprovada' ? 'Aprovar pedido' : 'Rejeitar pedido'}
        onClose={() => setDecision(null)}
        description={
          decision ? (
            <>
              <strong className="text-ds-ink">{decision.request.employee}</strong> ·{' '}
              {decision.request.type} ·{' '}
              {formatDateRange(decision.request.startDate, decision.request.endDate)}
              {decision.request.reason && (
                <span className="mt-2 block rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2 text-ds-sm text-ds-body">
                  <span className="block text-ds-xs font-bold text-ds-muted">
                    Motivo do colaborador
                  </span>
                  {decision.request.reason}
                  {decision.request.attachmentName && (
                    <span className="mt-1 flex items-center gap-1 text-ds-xs text-ds-subtle">
                      <Paperclip className="h-3 w-3" />
                      {decision.request.attachmentName}
                    </span>
                  )}
                </span>
              )}
              {!decision.request.reason && decision.request.attachmentName && (
                <span className="mt-2 flex items-center gap-1 text-ds-xs text-ds-subtle">
                  <Paperclip className="h-3 w-3" />
                  {decision.request.attachmentName}
                </span>
              )}
              {decision.request.type === 'Férias' && decisionBalance && (
                <span className="mt-2 block text-ds-xs text-ds-muted">
                  Saldo antes desta decisão: {decisionAvailable} de {decisionBalance.entitlement}{' '}
                  dias · {decision.request.workingDays} dias úteis neste pedido.
                </span>
              )}
            </>
          ) : null
        }
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setDecision(null)}>
              Cancelar
            </DsButton>
            <DsButton
              variant={decision?.status === 'Aprovada' ? 'primary' : 'danger'}
              size="md"
              onClick={submitDecision}
              disabled={!decisionNote.trim()}
            >
              {decision?.status === 'Aprovada' ? 'Aprovar' : 'Rejeitar'}
            </DsButton>
          </>
        }
      >
        <DsField
          label="Motivo da decisão"
          htmlFor="leave-decisionNote"
          required
          hint="Fica registado na auditoria e visível na lista de pedidos."
        >
          <DsTextarea
            id="leave-decisionNote"
            value={decisionNote}
            onChange={(event) => setDecisionNote(event.target.value)}
            rows={3}
            placeholder="Ex.: período aprovado sem conflitos com a equipa."
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_DECISION_NOTES.map((note) => (
              <button
                key={note}
                type="button"
                onClick={() => setDecisionNote(note)}
                className="rounded-full border border-ds-line bg-ds-surface px-2.5 py-1 text-ds-xs font-medium text-ds-muted transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft hover:text-ds-brand-ink"
              >
                {note}
              </button>
            ))}
          </div>
        </DsField>
      </DsDialog>

      <DsDialog
        open={bulkDecision !== null}
        title={bulkDecision?.status === 'Aprovada' ? 'Aprovar pedidos' : 'Rejeitar pedidos'}
        onClose={() => setBulkDecision(null)}
        description={
          bulkDecision ? (
            <>
              {bulkDecision.requests.length} pedido(s) pendente(s) selecionado(s). O mesmo motivo
              será registado em todos.
            </>
          ) : null
        }
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setBulkDecision(null)}>
              Cancelar
            </DsButton>
            <DsButton
              variant={bulkDecision?.status === 'Aprovada' ? 'primary' : 'danger'}
              size="md"
              onClick={submitBulkDecision}
              disabled={!bulkNote.trim()}
            >
              {bulkDecision?.status === 'Aprovada' ? 'Aprovar' : 'Rejeitar'}
            </DsButton>
          </>
        }
      >
        <DsField
          label="Motivo da decisão"
          htmlFor="leave-bulk-decisionNote"
          required
          hint="Fica registado na auditoria e visível na lista de pedidos."
        >
          <DsTextarea
            id="leave-bulk-decisionNote"
            value={bulkNote}
            onChange={(event) => setBulkNote(event.target.value)}
            rows={3}
            placeholder="Ex.: período aprovado sem conflitos com a equipa."
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_DECISION_NOTES.map((note) => (
              <button
                key={note}
                type="button"
                onClick={() => setBulkNote(note)}
                className="rounded-full border border-ds-line bg-ds-surface px-2.5 py-1 text-ds-xs font-medium text-ds-muted transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft hover:text-ds-brand-ink"
              >
                {note}
              </button>
            ))}
          </div>
        </DsField>
      </DsDialog>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar pedidos"
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{selection.count}</strong> pedido(s)? Esta ação não
            pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar pedido"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar o pedido de{' '}
            <strong className="text-ds-ink">
              {deleteTarget?.employee} ({deleteTarget?.type})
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
