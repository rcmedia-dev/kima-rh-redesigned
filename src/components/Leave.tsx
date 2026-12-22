import { toast } from 'sonner';
import {useEffect, useMemo, useState} from 'react';
import type { FormEvent } from 'react';
import { consumeFocus } from '../lib/focusTarget';
import { useListShortcuts } from '../lib/useListShortcuts';
import { CalendarDays, Check, CheckCircle2, Clock, Download, Paperclip, Pencil, Plus, Search, Trash2, X, XCircle } from 'lucide-react';
import { LEAVE_TYPES } from '../mockData';
import type { LeaveRequest } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { countDays, formatDateRange, workingDaysBetween } from '../lib/dates';
import { useHr } from '../store/hr';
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
  DsSelect,
  DsStatCard,
  DsTextarea,
} from './ds';

const STATUSES: LeaveRequest['status'][] = ['Pendente', 'Aprovada', 'Rejeitada'];

const QUICK_DECISION_NOTES = [
  'Período sem conflitos com a equipa.',
  'Equipa sem cobertura neste período.',
  'Documento de justificação em falta.',
  'Saldo de férias insuficiente.',
  'Pedido aprovado conforme política interna.',
];

const TYPE_TONE: Record<LeaveRequest['type'], 'brand' | 'info' | 'warning' | 'neutral'> = {
  'Férias': 'brand',
  'Médica': 'info',
  'Maternidade': 'warning',
  'Pessoal': 'neutral',
  'Sem vencimento': 'neutral',
};

const STATUS_TONE: Record<LeaveRequest['status'], 'success' | 'danger' | 'warning'> = {
  Aprovada: 'success',
  Rejeitada: 'danger',
  Pendente: 'warning',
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

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Pedido</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Colaborador" htmlFor="leave-employee" required error={errors.employee} hint="O departamento é preenchido automaticamente.">
                <DsSelect
                  id="leave-employee"
                  value={values.employeeId}
                  onChange={(event) => selectEmployee(event.target.value)}
                  invalid={Boolean(errors.employee)}
                  placeholder="Selecionar colaborador"
                  options={employees.map((employee) => ({ value: employee.id, label: employee.name }))}
                />
              </DsField>

              <DsField label="Tipo" htmlFor="leave-type" required hint="Categoria usada nos relatórios de ausência.">
                <DsSelect
                  id="leave-type"
                  value={values.type}
                  onChange={(event) => update('type', event.target.value as LeaveRequest['type'])}
                  options={LEAVE_TYPES.map((type) => ({ value: type, label: type }))}
                />
              </DsField>

              <DsField label="Data de início" htmlFor="leave-startDate" required error={errors.startDate} hint="Primeiro dia de ausência.">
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
                <div className="rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-3.5 py-2.5 md:col-span-2">
                  <p className="text-ds-micro font-bold text-ds-brand">
                    Saldo de férias em {year}
                  </p>
                  <p className="mt-0.5 text-ds-label font-semibold text-ds-brand-ink">
                    {balance.available} de {balance.entitlement} dias disponíveis
                    <span className="ml-2 font-normal text-ds-brand">
                      ({balance.approved} aprovados · {balance.pending} pendentes)
                    </span>
                  </p>
                  {workingDays > availableForRequest && (
                    <p className="mt-1 text-ds-xs font-semibold text-ds-danger-ink">
                      O pedido excede o saldo disponível em {workingDays - availableForRequest} dia(s).
                    </p>
                  )}
                </div>
              )}

              <DsField
                label="Anexo"
                htmlFor="leave-attachmentName"
                optional
                hint="Nome ou referência do documento de justificação (ex.: atestado.pdf)."
              >
                <DsInput
                  id="leave-attachmentName"
                  value={values.attachmentName}
                  onChange={(event) => update('attachmentName', event.target.value)}
                  placeholder="Ex.: atestado-medico.pdf"
                />
              </DsField>

              <DsField label="Motivo" htmlFor="leave-reason" optional hint="Justificação do pedido, visível para o RH.">
                <DsTextarea
                  id="leave-reason"
                  value={values.reason}
                  onChange={(event) => update('reason', event.target.value)}
                  rows={3}
                  placeholder="Justificação do pedido, notas de aprovação, etc."
                />
              </DsField>
            </div>
            <p className="mt-3 text-ds-xs text-ds-subtle">
              O estado é alterado pelas ações aprovar/rejeitar da lista, com motivo obrigatório.
            </p>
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
            {request ? 'Guardar alterações' : 'Criar pedido'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

export default function Leave() {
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
  const pendingSelected = selection.selectedItems.filter((request) => request.status === 'Pendente');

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

    return {
      pending: requests.filter((request) => request.status === 'Pendente').length,
      approved: approved.length,
      rejected: requests.filter((request) => request.status === 'Rejeitada').length,
      days: approved.reduce((sum, request) => sum + request.workingDays, 0),
    };
  }, [requests]);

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

  const decisionBalance = decision?.request ? leaveBalance(
    decision.request.employeeId,
    Number(decision.request.startDate.slice(0, 4))
  ) : null;
  // O pedido pendente já está contabilizado no saldo; mostramos o saldo antes desta decisão.
  const decisionAvailable =
    decisionBalance && decision
      ? decisionBalance.available +
        (decision.request.status === 'Pendente' && decision.request.type === 'Férias'
          ? decision.request.workingDays
          : 0)
      : 0;

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar pedido' : 'Novo pedido'}
          description={
            editing
              ? `Atualize o pedido de ${editing.employee}.`
              : 'Registe o tipo de ausência, o período e o motivo.'
          }
        />
        <LeaveForm request={editing} onSubmit={saveRequest} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Licenças e Férias"
        description="Gira pedidos, valide saldos e conflitos e registe o motivo de cada decisão."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo pedido
            </DsButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Pendentes" value={String(stats.pending)} icon={Clock} tone="warning" hint="a aguardar decisão" />
        <DsStatCard label="Aprovados" value={String(stats.approved)} icon={CheckCircle2} tone="success" hint="pedidos aprovados" />
        <DsStatCard label="Rejeitados" value={String(stats.rejected)} icon={XCircle} tone="brand" hint="pedidos recusados" />
        <DsStatCard
          label="Dias úteis aprovados"
          value={String(stats.days)}
          icon={CalendarDays}
          tone="info"
          hint="soma dos pedidos aprovados"
        />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              id="leave-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por colaborador… ( / )"
              aria-label="Buscar pedidos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filtrar por tipo"
            placeholder="Todos os tipos"
            options={LEAVE_TYPES.map((type) => ({ value: type, label: type }))}
            className="h-[34px] w-auto min-w-[170px] text-ds-sm"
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
            {requests.length} {requests.length === 1 ? 'pedido' : 'pedidos'}
          </span>
        </div>

        {visibleRequests.length > 0 ? (
          <>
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

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left" aria-label="Pedidos de licença e férias">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todos os pedidos"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Colaborador</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Tipo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Período</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Motivo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Dias</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Saldo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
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
                      <tr
                        key={request.id}
                        className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                      >
                        <td className="w-10 px-3 py-2.5">
                          <DsCheckbox
                            checked={selection.selectedIds.has(request.id)}
                            onChange={() => selection.toggle(request.id)}
                            ariaLabel={`Selecionar pedido de ${request.employee}`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="flex min-w-[200px] items-center gap-2.5">
                            <DsAvatar name={request.employee} size="md" />
                            <div className="min-w-0">
                              <p className="truncate text-ds-label font-semibold text-ds-ink">{request.employee}</p>
                              <p className="truncate text-ds-xs text-ds-muted">{request.department}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge tone={TYPE_TONE[request.type]}>{request.type}</DsBadge>
                          {request.attachmentName && (
                            <span className="mt-1 flex items-center gap-1 text-ds-xs text-ds-subtle">
                              <Paperclip className="h-3 w-3" />
                              {request.attachmentName}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-body">{formatDateRange(request.startDate, request.endDate)}</td>
                        <td className="px-5 py-2.5">
                          {request.reason ? (
                            <span
                              className="block max-w-[200px] truncate text-ds-sm text-ds-body"
                              title={request.reason}
                            >
                              {request.reason}
                            </span>
                          ) : (
                            <span className="text-ds-sm text-ds-subtle">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                          {days}
                          <span className="ml-1 text-ds-xs">({request.workingDays} úteis)</span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm tabular-nums">
                          {request.type === 'Férias' ? (
                            <span className={balance.available === 0 ? 'font-semibold text-ds-danger-ink' : 'text-ds-body'}>
                              {balance.available} / {balance.entitlement}
                            </span>
                          ) : (
                            <span className="text-ds-subtle">—</span>
                          )}
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge tone={STATUS_TONE[request.status]} dot>
                            {request.status}
                          </DsBadge>
                          {request.decisionNote && (
                            <span
                              className="mt-1 block max-w-[190px] truncate text-ds-xs text-ds-subtle"
                              title={request.decisionNote}
                            >
                              {request.decisionNote}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            {pending && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openDecision(request, 'Aprovada')}
                                  aria-label={`Aprovar pedido de ${request.employee}`}
                                  title="Aprovar"
                                  className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-success-soft hover:text-ds-success-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDecision(request, 'Rejeitada')}
                                  aria-label={`Rejeitar pedido de ${request.employee}`}
                                  title="Rejeitar"
                                  className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(request)}
                              aria-label={`Editar pedido de ${request.employee}`}
                              title="Editar"
                              className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(request)}
                              aria-label={`Eliminar pedido de ${request.employee}`}
                              title="Eliminar"
                              className="grid h-9 w-9 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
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

            {/* Cartões para ecrãs pequenos. */}
            <div className="divide-y divide-ds-line-soft md:hidden">
              {visibleRequests.map((request) => {
                const pending = request.status === 'Pendente';
                const balance = leaveBalance(request.employeeId, Number(request.startDate.slice(0, 4)));
                return (
                  <div key={request.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <DsCheckbox
                        checked={selection.selectedIds.has(request.id)}
                        onChange={() => selection.toggle(request.id)}
                        ariaLabel={`Selecionar pedido de ${request.employee}`}
                      />
                      <DsAvatar name={request.employee} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">{request.employee}</p>
                          <DsBadge tone={TYPE_TONE[request.type]}>{request.type}</DsBadge>
                          <DsBadge tone={STATUS_TONE[request.status]} dot>
                            {request.status}
                          </DsBadge>
                        </div>
                        <p className="mt-0.5 text-ds-xs text-ds-muted">
                          {request.department}
                          {request.department ? ' · ' : ''}
                          {formatDateRange(request.startDate, request.endDate)} · {request.workingDays} dia(s) úteis
                          {request.type === 'Férias' ? ` · saldo ${balance.available}/${balance.entitlement}` : ''}
                        </p>
                        <p className="mt-1 text-ds-xs text-ds-body">
                          <span className="font-semibold text-ds-muted">Motivo: </span>
                          {request.reason || 'sem motivo indicado.'}
                        </p>
                        {request.attachmentName && (
                          <p className="mt-0.5 flex items-center gap-1 text-ds-xs text-ds-subtle">
                            <Paperclip className="h-3 w-3" />
                            {request.attachmentName}
                          </p>
                        )}
                        {request.decisionNote && (
                          <p className="mt-1 text-ds-xs text-ds-muted">
                            <span className="font-semibold">Decisão: </span>
                            {request.decisionNote}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                      {pending && (
                        <>
                          <DsButton variant="primary" size="sm" onClick={() => openDecision(request, 'Aprovada')}>
                            <Check className="h-3.5 w-3.5" />
                            Aprovar
                          </DsButton>
                          <DsButton variant="secondary" size="sm" onClick={() => openDecision(request, 'Rejeitada')}>
                            <X className="h-3.5 w-3.5" />
                            Rejeitar
                          </DsButton>
                        </>
                      )}
                      <DsButton variant="secondary" size="sm" onClick={() => openEdit(request)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </DsButton>
                      <DsButton variant="danger" size="sm" onClick={() => setDeleteTarget(request)}>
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
                Mostrando 1–{visibleRequests.length} de {visibleRequests.length}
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
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum pedido encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo pedido.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <DsButton variant="secondary" onClick={clearFilters}>
                Limpar filtros
              </DsButton>
              <DsButton variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo pedido
              </DsButton>
            </div>
          </div>
        )}
      </DsCard>

      <DsDialog
        open={decision !== null}
        title={decision?.status === 'Aprovada' ? 'Aprovar pedido' : 'Rejeitar pedido'}
        onClose={() => setDecision(null)}
        description={
          decision ? (
            <>
              <strong className="text-ds-ink">{decision.request.employee}</strong> · {decision.request.type} ·{' '}
              {formatDateRange(decision.request.startDate, decision.request.endDate)}
              {decision.request.reason && (
                <span className="mt-2 block rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2 text-ds-sm text-ds-body">
                  <span className="block text-ds-xs font-bold text-ds-muted">Motivo do colaborador</span>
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
                  Saldo antes desta decisão: {decisionAvailable} de {decisionBalance.entitlement} dias ·{' '}
                  {decision.request.workingDays} dias úteis neste pedido.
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
              {bulkDecision.requests.length} pedido(s) pendente(s) selecionado(s). O mesmo motivo será registado em
              todos.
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
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{selection.count}</strong> pedido(s)?
            Esta ação não pode ser desfeita.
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
