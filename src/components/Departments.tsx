import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import type { Department } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { maskMoneyInput } from '../lib/money';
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
import './departments-redesign.css';

interface FormValues {
  name: string;
  manager: string;
  budget: string;
  description: string;
  active: boolean;
}

type FormErrors = Partial<Record<'name' | 'manager' | 'budget', string>>;

const formatNumber = (value: number) =>
  String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const formatMoney = (value: number) => (value > 0 ? formatNumber(value) : '');

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const initials = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

const toFormValues = (department: Department | null): FormValues => ({
  name: department?.name ?? '',
  manager: department?.manager ?? '',
  budget: department ? formatMoney(department.budget) : '',
  description: department?.description ?? '',
  active: department ? department.status === 'Ativo' : true,
});

// Opção que indica que o responsável será atribuído mais tarde.
const UNDEFINED_MANAGER = 'Por definir';

interface DeptStyle {
  chip: string;
  tint: string;
  bar: string;
  barSolid: string;
  av: string;
}

const DEPT_STYLE: Record<string, DeptStyle> = {
  Engenharia: { chip: 'd-brand', tint: 'tint-brand', bar: '', barSolid: '#a78bfa', av: 't-indigo' },
  Marketing: { chip: 'd-mint', tint: 'tint-mint', bar: 'b-mkt', barSolid: '#fbbf24', av: 't-mint' },
  Vendas: { chip: 'd-amber', tint: 'tint-amber', bar: 'b-vnd', barSolid: '#7dd3fc', av: 't-amber' },
  RH: { chip: 'd-indigo', tint: 'tint-info', bar: 'b-rh', barSolid: '#6ee7b7', av: 't-brand' },
  Design: { chip: 'd-any', tint: 'tint-neutral', bar: 'b-dsg', barSolid: '#f9a8d4', av: 't-neutral' },
};

const styleOf = (name: string): DeptStyle =>
  DEPT_STYLE[name] ?? { chip: 'd-any', tint: 'tint-brand', bar: '', barSolid: '#c4b5fd', av: 't-indigo' };

const buildManagerOptions = (registered: string[], current: string) => {
  const names = new Set(registered);
  names.add(UNDEFINED_MANAGER);
  if (current.trim() && !names.has(current)) names.add(current);
  return Array.from(names).map((name) => ({ value: name, label: name }));
};

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

interface DepartmentFormProps {
  department: Department | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function DepartmentForm({ department, onSubmit, onCancel }: DepartmentFormProps) {
  const { employees } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(department));
  const [errors, setErrors] = useState<FormErrors>({});
  const todayLabel = getTodayLabel();

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.name.trim().length < 3) next.name = 'Indique o nome do departamento.';
    if (!values.manager) next.manager = 'Selecione um responsável.';
    if (values.budget.trim() !== '' && Number.isNaN(Number(digitsOnly(values.budget)))) {
      next.budget = 'Indique um valor válido.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`department-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const budgetNumber = Number(digitsOnly(values.budget) || 0);
  const nameOk = values.name.trim().length >= 3;
  const managerOk = Boolean(values.manager);
  const budgetOk = budgetNumber > 0;
  const readyOk = nameOk && managerOk && values.active;

  const checklist = [
    { label: 'Nome definido', ok: nameOk },
    { label: 'Responsável atribuído', ok: managerOk },
    { label: 'Orçamento de referência', ok: budgetOk },
    { label: department ? 'Pronto para guardar' : 'Pronto para criar', ok: readyOk },
  ];

  const requiredItems = [
    { label: 'nome', ok: nameOk },
    { label: 'responsável', ok: managerOk },
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const submitLabel = department ? 'Guardar alterações' : 'Criar departamento';
  const managerLabel = values.manager || 'Sem responsável';

  return (
    <div className="emp-page dept-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="dept-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="dept-form-title">{department ? 'Editar departamento' : 'Novo departamento'}</h1>
              <p className="lead">
                {department
                  ? `Atualize a informação de ${department.name}. As alterações refletem-se no diretório e nas fichas.`
                  : 'Defina a área, o responsável e o orçamento da equipa. Os campos com * são obrigatórios.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="dept-form" className="btn-primary">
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
                <span className="queue-title">Progresso do departamento</span>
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

        <form id="dept-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              {/* Identificação */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand" aria-hidden="true">
                    <Building2 className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Identificação</h2>
                    <p className="sec-sub">Nome, responsável, orçamento e âmbito da área</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Nome do departamento"
                      htmlFor="department-name"
                      required
                      error={errors.name}
                      hint="Nome usado nas fichas, nos cargos e nos relatórios."
                      className="span-2"
                    >
                      <DsInput
                        id="department-name"
                        value={values.name}
                        onChange={(event) => update('name', event.target.value)}
                        invalid={Boolean(errors.name)}
                        placeholder="Ex.: Operações"
                      />
                    </DsField>

                    <DsField
                      label="Responsável"
                      htmlFor="department-manager"
                      required
                      error={errors.manager}
                      hint="Pessoa que responde pela área. Escolha “Por definir” se ainda não estiver atribuída."
                    >
                      <DsSelect
                        id="department-manager"
                        value={values.manager}
                        onChange={(event) => update('manager', event.target.value)}
                        invalid={Boolean(errors.manager)}
                        placeholder="Selecionar responsável"
                        options={buildManagerOptions(
                          employees.map((employee) => employee.name),
                          values.manager
                        )}
                      />
                    </DsField>

                    <DsField
                      label="Orçamento anual"
                      htmlFor="department-budget"
                      optional
                      error={errors.budget}
                      hint="Valor de referência em kwanzas (AOA)."
                    >
                      <div className="money">
                        <DsInput
                          id="department-budget"
                          type="text"
                          inputMode="numeric"
                          value={values.budget}
                          onChange={(event) => update('budget', maskMoneyInput(event.target.value))}
                          invalid={Boolean(errors.budget)}
                          placeholder="Ex.: 800.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Descrição"
                      htmlFor="department-description"
                      optional
                      hint="Resumo curto apresentado no diretório interno."
                      className="span-2"
                    >
                      <DsTextarea
                        id="department-description"
                        value={values.description}
                        onChange={(event) => update('description', event.target.value)}
                        rows={3}
                        placeholder="Missão e âmbito do departamento."
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Estado */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint" aria-hidden="true">
                    <Check className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Estado</h2>
                    <p className="sec-sub">Disponibilidade do departamento para novas atribuições</p>
                  </div>
                </div>
                <div className="card-body">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={values.active}
                      onChange={(event) => update('active', event.target.checked)}
                      aria-label="Departamento ativo"
                    />
                    <span className={`switch ${values.active ? 'on' : ''}`} aria-hidden="true">
                      <i />
                    </span>
                    <span className="switch-txt">
                      <strong>{values.active ? 'Departamento ativo' : 'Departamento inativo'}</strong>
                      <p>
                        Departamentos inativos deixam de estar disponíveis para novas atribuições, mas
                        mantêm o histórico e os dados.
                      </p>
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-labelledby="dept-preview-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="dept-preview-title">
                      Pré-visualização
                    </h2>
                    <p className="card-sub">Como o departamento aparece no diretório</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="side-id">
                    <span className="role-ico lg tint-brand" aria-hidden="true">
                      <Building2 className="ic" />
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">{values.name.trim() || 'Nome do departamento'}</p>
                      <p className="side-meta">
                        {managerLabel} · {values.active ? 'ativo' : 'inativo'}
                      </p>
                      <div className="side-chips">
                        <span className={`chip ${values.active ? 'mint' : 'neutral'}`}>
                          {values.active ? 'Ativo' : 'Inativo'}
                        </span>
                        <span className={`chip ${managerOk ? 'neutral' : 'amber'}`}>{managerLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Responsável</span>
                      <b>{values.manager || '—'}</b>
                    </div>
                    <div className="mrow">
                      <span>Colaboradores</span>
                      <b>{department?.employees ?? 0}</b>
                    </div>
                    <div className="mrow">
                      <span>Cargos</span>
                      <b>{department?.roles ?? 0}</b>
                    </div>
                    <div className="mrow total">
                      <span>Orçamento anual</span>
                      <b className="num">
                        {budgetOk ? `${formatNumber(budgetNumber)} ` : '— '}
                        <small>AOA</small>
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
                  <strong>Ligado às fichas e aos cargos</strong>
                  <p>
                    O departamento organiza as fichas dos colaboradores, os cargos e o orçamento.
                    Guardar atualiza o diretório e os relatórios do período atual.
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

interface DepartmentsProps {
  onNavigate?: (tab: string) => void;
}

export default function Departments({ onNavigate }: DepartmentsProps) {
  const { departments, addDepartment, updateDepartment, deleteDepartment } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Department | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const todayLabel = getTodayLabel();

  const stats = useMemo(() => {
    const total = departments.length;
    const active = departments.filter((department) => department.status === 'Ativo').length;
    const inactive = total - active;
    const employees = departments.reduce((sum, department) => sum + department.employees, 0);
    const budget = departments.reduce((sum, department) => sum + department.budget, 0);
    const sorted = [...departments].sort(
      (a, b) => b.budget - a.budget || a.name.localeCompare(b.name)
    );

    return { total, active, inactive, employees, budget, sorted };
  }, [departments]);

  const topDept = stats.sorted[0];
  const lead =
    stats.total === 0
      ? 'Ainda não há departamentos definidos. Crie o primeiro departamento para começar.'
      : `${stats.total} ${stats.total === 1 ? 'departamento definido' : 'departamentos definidos'}: ${stats.active} ${
          stats.active === 1 ? 'ativo' : 'ativos'
        } e ${stats.inactive} ${stats.inactive === 1 ? 'inativo' : 'inativos'}.${
          topDept
            ? ` ${topDept.name} concentra ${topDept.employees} ${
                topDept.employees === 1 ? 'colaborador' : 'colaboradores'
              }.`
            : ''
        } O orçamento anual total é de ${formatNumber(stats.budget)} AOA.`;

  const visibleDepartments = useMemo(() => {
    const query = search.trim().toLowerCase();

    return departments.filter((department) => {
      const matchesQuery =
        !query ||
        department.name.toLowerCase().includes(query) ||
        department.manager.toLowerCase().includes(query) ||
        department.description.toLowerCase().includes(query);
      const matchesStatus = !statusFilter || department.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [departments, search, statusFilter]);

  const selection = useTableSelection(visibleDepartments, (department) => department.id);

  const bulkSetStatus = (status: Department['status']) => {
    const targets = selection.selectedItems.filter((department) => department.status !== status);
    if (targets.length === 0) {
      toast('Os departamentos selecionados já estão nesse estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((department) => {
      const { id, employees: _employees, roles: _roles, ...draft } = department;
      const result = updateDepartment(id, { ...draft, status });
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o departamento.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} departamento(s) ${status === 'Ativo' ? 'ativado(s)' : 'desativado(s)'}.`
        : `${okCount} de ${targets.length} atualizado(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((department) => {
      const result = deleteDepartment(department.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o departamento.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} departamento(s) eliminado(s).`
        : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
    );
    setBulkDeleteOpen(false);
    selection.clear();
  };

  const openCreate = () => {
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (department: Department) => {
    setEditing(department);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setView('list');
  };

  const saveDepartment = (values: FormValues) => {
    const budget = digitsOnly(values.budget);

    const data = {
      name: values.name.trim(),
      manager: values.manager,
      budget: budget === '' ? 0 : Number(budget),
      description: values.description.trim(),
      status: (values.active ? 'Ativo' : 'Inativo') as Department['status'],
    };

    const result = editing ? updateDepartment(editing.id, data) : addDepartment(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o departamento.');
      return;
    }

    toast(editing ? 'Departamento atualizado com sucesso.' : 'Departamento criado com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteDepartment(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.name} foi eliminado.`
        : result.error ?? 'Não foi possível eliminar o departamento.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleDepartments.length === 0) {
      toast('Não há departamentos para exportar.');
      return;
    }

    exportCsv(csvFilename('departamentos'), visibleDepartments, [
      { header: 'Departamento', value: (department) => department.name },
      { header: 'Gestor', value: (department) => department.manager },
      { header: 'Colaboradores', value: (department) => department.employees },
      { header: 'Cargos', value: (department) => department.roles },
      { header: 'Orcamento (AOA)', value: (department) => department.budget },
      { header: 'Estado', value: (department) => department.status },
    ]);
    toast(`Exportados ${visibleDepartments.length} departamento(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
  };

  const showInactive = () => {
    setStatusFilter('Inativo');
    document.getElementById('departments-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (view === 'form') {
    return <DepartmentForm department={editing} onSubmit={saveDepartment} onCancel={closeForm} />;
  }

  const maxBudget = Math.max(1, ...stats.sorted.map((department) => department.budget));

  return (
    <div className="emp-page dept-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="dept-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="dept-hero-title">Departamentos</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo departamento
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Orçamento por área">
              <div className="queue-head">
                <span className="queue-title">Orçamento por área</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b className="sm">{formatNumber(stats.budget)}</b>
                <span>AOA de orçamento anual</span>
              </div>
              {stats.budget > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {stats.sorted.map((department) =>
                    department.budget > 0 ? (
                      <i
                        key={department.id}
                        style={{
                          width: `${(department.budget / stats.budget) * 100}%`,
                          background: styleOf(department.name).barSolid,
                        }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <div className="queue-foot">
                {stats.sorted.map((department) => (
                  <span key={department.id}>
                    <i style={{ background: styleOf(department.name).barSolid }} />
                    {department.name}{' '}
                    {stats.budget > 0 ? Math.round((department.budget / stats.budget) * 100) : 0}%
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo dos departamentos">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Building2 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Departamentos</p>
              <p className="value">{stats.total}</p>
              <p className="hint">áreas na empresa</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <UserCheck className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Ativos</p>
              <p className="value">{stats.active}</p>
              <p className="hint">disponíveis para atribuição</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Colaboradores</p>
              <p className="value">{stats.employees}</p>
              <p className="hint">distribuídos pelas áreas</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Banknote className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Orçamento anual</p>
              <p className="value">
                {formatNumber(stats.budget)} <span className="unit">AOA</span>
              </p>
              <p className="hint">soma de todas as áreas</p>
            </div>
          </div>
        </section>

        {/* Diretório */}
        <section
          className="card"
          id="departments-catalog"
          aria-labelledby="dept-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="dept-cat-title">
                Diretório de departamentos
              </h2>
              <p className="card-sub">
                Cada departamento agrupa as fichas, os cargos e o orçamento da equipa.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo departamento
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por departamento ou responsável…"
                aria-label="Buscar departamentos"
              />
            </label>
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos os estados</option>
              <option value="Ativo">Ativo</option>
              <option value="Inativo">Inativo</option>
            </select>
            <span className="tbl-count">
              {departments.length} {departments.length === 1 ? 'departamento' : 'departamentos'}
            </span>
          </div>

          {selection.count > 0 && (
            <div className="bulk-wrap">
              <DsBulkBar count={selection.count} onClear={selection.clear}>
                <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Ativo')}>
                  <Check className="h-3.5 w-3.5" />
                  Ativar
                </DsButton>
                <DsButton variant="secondary" size="sm" onClick={() => bulkSetStatus('Inativo')}>
                  Desativar
                </DsButton>
                <DsButton variant="danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </DsButton>
              </DsBulkBar>
            </div>
          )}

          {visibleDepartments.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Lista de departamentos">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os departamentos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Departamento</th>
                      <th scope="col">Responsável</th>
                      <th scope="col">Colaboradores</th>
                      <th scope="col">Cargos</th>
                      <th scope="col" className="r">
                        Orçamento anual
                      </th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleDepartments.map((department) => {
                      const st = styleOf(department.name);
                      return (
                        <tr
                          key={department.id}
                          className={department.status === 'Inativo' ? 'is-off' : ''}
                        >
                          <td>
                            <DsCheckbox
                              checked={selection.selectedIds.has(department.id)}
                              onChange={() => selection.toggle(department.id)}
                              ariaLabel={`Selecionar ${department.name}`}
                              className="emp-check"
                            />
                          </td>
                          <td>
                            <div className="role-cell">
                              <span className={`role-ico ${st.tint}`} aria-hidden="true">
                                <Building2 className="ic" />
                              </span>
                              <div className="min-w-0">
                                <strong>{department.name}</strong>
                                <span title={department.description || 'Sem descrição'}>
                                  {department.description || 'Sem descrição'}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td>
                            {department.manager === UNDEFINED_MANAGER ? (
                              <span className="muted-cell">Por definir</span>
                            ) : (
                              <div className="mgr-cell">
                                <span className={`av ${st.av}`} aria-hidden="true">
                                  {initials(department.manager)}
                                </span>
                                <strong>{department.manager}</strong>
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="count">
                              <Users className="ic" aria-hidden="true" />
                              {department.employees}
                            </span>
                          </td>
                          <td>
                            <span className="count">
                              <Shield className="ic" aria-hidden="true" />
                              {department.roles}
                            </span>
                          </td>
                          <td className="r money num">
                            {department.budget > 0 ? (
                              <>
                                {formatNumber(department.budget)} <span className="unit">AOA</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <span className={`status${department.status === 'Ativo' ? '' : ' off'}`}>
                              <i />
                              {department.status}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openEdit(department)}
                                aria-label={`Editar ${department.name}`}
                                title="Editar"
                              >
                                <Pencil className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act danger"
                                onClick={() => setDeleteTarget(department)}
                                aria-label={`Eliminar ${department.name}`}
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
              <div className="m-cards" aria-label="Lista de departamentos">
                {visibleDepartments.map((department) => {
                  const st = styleOf(department.name);
                  return (
                    <div key={department.id} className="m-item">
                      <div className="m-top">
                        <span className={`role-ico ${st.tint}`} aria-hidden="true">
                          <Building2 className="ic" />
                        </span>
                        <div className="m-id">
                          <div className="m-name">
                            <strong>{department.name}</strong>
                            <span className={`dept ${st.chip}`}>{department.status}</span>
                          </div>
                          <p className="m-meta">
                            {department.manager} · {department.employees}{' '}
                            {department.employees === 1 ? 'colaborador' : 'colaboradores'}
                            {department.budget > 0 ? ` · ${formatNumber(department.budget)} AOA` : ''}
                          </p>
                        </div>
                        <span className={`status${department.status === 'Ativo' ? '' : ' off'}`}>
                          <i />
                          {department.status}
                        </span>
                      </div>
                      <div className="m-acts">
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => openEdit(department)}
                        >
                          <Pencil className="ic" />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => setDeleteTarget(department)}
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
                  Mostrando 1–{visibleDepartments.length} de {visibleDepartments.length}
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
                <Building2 className="ic" />
              </span>
              <h3>Nenhum departamento encontrado</h3>
              <p>Ajuste os filtros ou crie um novo departamento.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo departamento
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Orçamento por departamento + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="dept-breakdown-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dept-breakdown-title">
                  Orçamento por departamento
                </h2>
                <p className="card-sub">
                  Peso de cada área no orçamento anual e equipas associadas
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigate('roles')}
                >
                  Ver cargos
                </button>
              )}
            </div>
            <div className="card-body">
              {stats.sorted.length > 0 ? (
                stats.sorted.map((department) => {
                  const st = styleOf(department.name);
                  return (
                    <div key={department.id} className="dep">
                      <div className="dep-top">
                        <span className={`dept ${st.chip}`}>{department.name}</span>
                        <span className="dep-count">
                          {department.employees}{' '}
                          {department.employees === 1 ? 'colaborador' : 'colaboradores'} ·{' '}
                          {department.roles} {department.roles === 1 ? 'cargo' : 'cargos'}
                        </span>
                        <span className="dep-val num">
                          {department.budget > 0 ? `${formatNumber(department.budget)} AOA` : '—'}
                        </span>
                      </div>
                      <div className="dep-bar">
                        <i
                          className={st.bar}
                          style={{ width: `${(department.budget / maxBudget) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="card-sub">Sem departamentos para mostrar.</p>
              )}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="dept-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="dept-actions-title">
                    Ações rápidas
                  </h2>
                  <p className="card-sub">O que costumas fazer nesta área</p>
                </div>
              </div>
              <div className="card-body">
                <div className="actions">
                  <button type="button" className="action" onClick={openCreate}>
                    <span className="action-ico tint-brand">
                      <Building2 className="ic" />
                    </span>
                    <span className="action-label">Novo departamento</span>
                  </button>
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
                  </button>
                  {onNavigate && (
                    <button type="button" className="action" onClick={() => onNavigate('roles')}>
                      <span className="action-ico tint-info">
                        <Shield className="ic" />
                      </span>
                      <span className="action-label">Ver cargos</span>
                    </button>
                  )}
                  <button type="button" className="action" onClick={showInactive}>
                    <span className="action-ico tint-amber">
                      <UserX className="ic" />
                    </span>
                    <span className="action-label">Ver inativos</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Ligado às fichas e aos cargos</strong>
                <p>
                  O departamento organiza as fichas dos colaboradores, os cargos e o orçamento.
                  Departamentos inativos ficam visíveis no histórico, mas não podem receber novas
                  atribuições.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar departamentos"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{selection.count}</strong> departamento(s)?
            Departamentos com colaboradores ou cargos associados não são eliminados.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar departamento"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{deleteTarget?.name}</strong>?
            {deleteTarget && deleteTarget.employees > 0
              ? ` Os ${deleteTarget.employees} colaboradores associados terão de ser reatribuídos.`
              : ''}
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
