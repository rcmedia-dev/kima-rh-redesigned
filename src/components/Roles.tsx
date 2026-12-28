import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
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
import { ROLE_LEVELS } from '../mockData';
import type { Role } from '../mockData';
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
import './roles-redesign.css';

interface FormValues {
  name: string;
  department: string;
  level: Role['level'];
  salary: string;
  description: string;
  active: boolean;
}

type FormErrors = Partial<Record<'name' | 'department' | 'salary', string>>;

const formatNumber = (value: number) =>
  String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const formatMoney = (value: number) => (value > 0 ? formatNumber(value) : '');

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const toFormValues = (role: Role | null): FormValues => ({
  name: role?.name ?? '',
  department: role?.department ?? '',
  level: role?.level ?? 'Pleno',
  salary: role ? formatMoney(role.salary) : '',
  description: role?.description ?? '',
  active: role ? role.status === 'Ativo' : true,
});

const LEVEL_CHIP: Record<Role['level'], string> = {
  Júnior: 'neutral',
  Pleno: 'info',
  Sénior: 'brand',
};

const LEVEL_ICO: Record<Role['level'], string> = {
  Júnior: 'tint-amber',
  Pleno: 'tint-brand',
  Sénior: 'tint-info',
};

const LEVEL_BAR_COLOR: Record<Role['level'], string> = {
  Júnior: '#fbbf24',
  Pleno: '#c4b5fd',
  Sénior: '#7dd3fc',
};

const DEPT_TONES: Record<string, string> = {
  Engenharia: 'd-brand',
  Marketing: 'd-mint',
  Vendas: 'd-amber',
  RH: 'd-indigo',
  Design: 'd-any',
};

const DEPT_BARS: Record<string, string> = {
  Engenharia: '',
  Marketing: 'b-mkt',
  Vendas: 'b-vnd',
  RH: 'b-rh',
  Design: 'b-dsg',
};

// Valor especial que indica que o cargo pode ser usado em qualquer departamento.
const ANY_DEPARTMENT = 'Qualquer departamento';

const deptTone = (department: string) =>
  department === ANY_DEPARTMENT ? 'd-any' : DEPT_TONES[department] ?? 'd-any';

const buildDepartmentOptions = (registered: string[], current: string) => {
  const names = new Set(registered);
  names.add(ANY_DEPARTMENT);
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

interface RoleFormProps {
  role: Role | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function RoleForm({ role, onSubmit, onCancel }: RoleFormProps) {
  const { departments } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(role));
  const [errors, setErrors] = useState<FormErrors>({});
  const todayLabel = getTodayLabel();

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.name.trim().length < 3) next.name = 'Indique o nome do cargo.';
    if (!values.department) next.department = 'Selecione um departamento.';
    if (values.salary.trim() !== '' && Number.isNaN(Number(digitsOnly(values.salary)))) {
      next.salary = 'Indique um valor válido.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`role-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const salaryNumber = Number(digitsOnly(values.salary) || 0);
  const nameOk = values.name.trim().length >= 3;
  const deptOk = Boolean(values.department);
  const salaryOk = salaryNumber > 0;

  const checklist = [
    { label: 'Nome definido', ok: nameOk },
    { label: 'Departamento associado', ok: deptOk },
    { label: 'Salário de referência', ok: salaryOk },
    { label: 'Pronto para atribuir', ok: nameOk && deptOk && values.active },
  ];

  const requiredItems = [
    { label: 'nome', ok: nameOk },
    { label: 'departamento', ok: deptOk },
  ];
  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const progress = Math.round(((requiredItems.length - missing.length) / requiredItems.length) * 100);
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.join(', ')}`;

  const submitLabel = role ? 'Guardar alterações' : 'Criar cargo';

  return (
    <div className="emp-page roles-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="role-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="role-form-title">{role ? 'Editar cargo' : 'Novo cargo'}</h1>
              <p className="lead">
                {role
                  ? `Atualize a informação de ${role.name}. As alterações refletem-se nas fichas e na folha do período atual.`
                  : 'Descreva a função para a usar nas fichas dos colaboradores e na folha de pagamento.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="role-form" className="btn-primary">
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
                <span className="queue-title">Progresso do cargo</span>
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

        <form id="role-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              {/* Identificação */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand">
                    <Shield className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Identificação</h2>
                    <p className="sec-sub">Designação, área, nível e salário de referência</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Nome do cargo"
                      htmlFor="role-name"
                      required
                      error={errors.name}
                      hint="Designação usada nas fichas, nos recibos e na folha."
                    >
                      <DsInput
                        id="role-name"
                        value={values.name}
                        onChange={(event) => update('name', event.target.value)}
                        invalid={Boolean(errors.name)}
                        placeholder="Ex.: Técnica de RH"
                      />
                    </DsField>

                    <DsField
                      label="Departamento"
                      htmlFor="role-department"
                      required
                      error={errors.department}
                      hint="Escolha “Qualquer departamento” para um cargo transversal."
                    >
                      <DsSelect
                        id="role-department"
                        value={values.department}
                        onChange={(event) => update('department', event.target.value)}
                        invalid={Boolean(errors.department)}
                        placeholder="Selecionar departamento"
                        options={buildDepartmentOptions(
                          departments.map((department) => department.name),
                          values.department
                        )}
                      />
                    </DsField>

                    <DsField label="Nível" required hint="Senioridade aplicada ao cargo.">
                      <div className="seg" role="radiogroup" aria-label="Nível do cargo">
                        {ROLE_LEVELS.map((level) => (
                          <label key={level} className={values.level === level ? 'on' : ''}>
                            <input
                              type="radio"
                              name="role-level"
                              value={level}
                              checked={values.level === level}
                              onChange={() => update('level', level)}
                            />
                            {level}
                          </label>
                        ))}
                      </div>
                    </DsField>

                    <DsField
                      label="Salário base"
                      htmlFor="role-salary"
                      optional
                      error={errors.salary}
                      hint="Valor de referência mensal em kwanzas."
                    >
                      <div className="money">
                        <DsInput
                          id="role-salary"
                          type="text"
                          inputMode="numeric"
                          value={values.salary}
                          onChange={(event) => update('salary', maskMoneyInput(event.target.value))}
                          invalid={Boolean(errors.salary)}
                          placeholder="Ex.: 450.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Responsabilidades"
                      htmlFor="role-description"
                      optional
                      hint="Resumo curto apresentado no diretório interno."
                      className="span-2"
                    >
                      <DsTextarea
                        id="role-description"
                        value={values.description}
                        onChange={(event) => update('description', event.target.value)}
                        rows={3}
                        placeholder="Principais tarefas e competências esperadas para este cargo."
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Estado */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint">
                    <Check className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Estado</h2>
                    <p className="sec-sub">Disponibilidade do cargo para novas atribuições</p>
                  </div>
                </div>
                <div className="card-body">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={values.active}
                      onChange={(event) => update('active', event.target.checked)}
                      aria-label="Cargo ativo"
                    />
                    <span className={`switch ${values.active ? 'on' : ''}`} aria-hidden="true">
                      <i />
                    </span>
                    <span className="switch-txt">
                      <strong>{values.active ? 'Cargo ativo' : 'Cargo inativo'}</strong>
                      <p>
                        Cargos inativos deixam de estar disponíveis para novas atribuições, mas mantêm
                        o histórico.
                      </p>
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-label="Pré-visualização do cargo">
                <div className="card-body">
                  <div className="side-id">
                    <span
                      className={`role-ico lg ${LEVEL_ICO[values.level]}`}
                      aria-hidden="true"
                    >
                      <Shield className="ic" />
                    </span>
                    <div className="min-w-0">
                      <p className="side-name">{values.name.trim() || 'Nome do cargo'}</p>
                      <p className="side-meta">
                        {values.department || 'Sem departamento'} · {values.level.toLowerCase()}
                      </p>
                      <div className="side-chips">
                        <span className="chip brand">{values.level}</span>
                        <span className={`chip ${values.active ? 'mint' : 'neutral'}`}>
                          {values.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Salário base</span>
                      <b className="num">{salaryOk ? formatNumber(salaryNumber) : '—'} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Colaboradores</span>
                      <b className="num">{role?.employees ?? 0}</b>
                    </div>
                    <div className="mrow">
                      <span>Estado</span>
                      <b>{values.active ? 'Ativo' : 'Inativo'}</b>
                    </div>
                  </div>

                  <p className="side-desc">
                    {values.description.trim() || 'Sem responsabilidades definidas.'}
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
                    Campos com <span className="req">*</span> são obrigatórios.
                  </p>
                </div>
              </section>

              <div className="decision-note">
                <span className="dn-ico" aria-hidden="true">
                  <ShieldCheck className="ic" />
                </span>
                <div>
                  <strong>Ligado à folha e às fichas</strong>
                  <p>
                    O salário base do cargo serve de referência na admissão e na folha. Guardar atualiza
                    as fichas e a folha do período atual.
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

interface RolesProps {
  onNavigate?: (tab: string) => void;
}

export default function Roles({ onNavigate }: RolesProps) {
  const { roles, departments, addRole, updateRole, deleteRole } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Role | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const todayLabel = getTodayLabel();

  const stats = useMemo(() => {
    const total = roles.length;
    const active = roles.filter((role) => role.status === 'Ativo').length;
    const inactive = total - active;
    const avg = total ? roles.reduce((sum, role) => sum + role.salary, 0) / total : 0;

    const byLevel = ROLE_LEVELS.map((level) => ({
      level,
      count: roles.filter((role) => role.level === level).length,
    }));

    const deptMap = new Map<string, { count: number; employees: number; mass: number }>();
    roles.forEach((role) => {
      const current = deptMap.get(role.department) ?? { count: 0, employees: 0, mass: 0 };
      current.count += 1;
      current.employees += role.employees;
      current.mass += role.salary;
      deptMap.set(role.department, current);
    });
    const byDept = Array.from(deptMap.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.mass - a.mass || a.name.localeCompare(b.name));
    const topDept = [...byDept].sort(
      (a, b) => b.count - a.count || b.mass - a.mass || a.name.localeCompare(b.name)
    )[0];

    return { total, active, inactive, avg, byLevel, byDept, topDept };
  }, [roles]);

  const lead =
    stats.total === 0
      ? 'Ainda não há cargos definidos. Crie o primeiro cargo para começar.'
      : `${stats.total} ${stats.total === 1 ? 'cargo definido' : 'cargos definidos'}: ${stats.active} ${
          stats.active === 1 ? 'ativo' : 'ativos'
        } e ${stats.inactive} ${stats.inactive === 1 ? 'inativo' : 'inativos'}.${
          stats.topDept
            ? ` ${stats.topDept.name} concentra ${
                stats.topDept.count === 1 ? '1 função' : `${stats.topDept.count} funções`
              }.`
            : ''
        } O salário base médio é de ${formatNumber(stats.avg)} AOA.`;

  const visibleRoles = useMemo(() => {
    const query = search.trim().toLowerCase();

    return roles.filter((role) => {
      const matchesQuery =
        !query ||
        role.name.toLowerCase().includes(query) ||
        role.department.toLowerCase().includes(query) ||
        role.level.toLowerCase().includes(query) ||
        role.description.toLowerCase().includes(query);
      const matchesDepartment =
        !departmentFilter ||
        role.department === departmentFilter ||
        role.department === ANY_DEPARTMENT;
      const matchesLevel = !levelFilter || role.level === levelFilter;
      const matchesStatus = !statusFilter || role.status === statusFilter;

      return matchesQuery && matchesDepartment && matchesLevel && matchesStatus;
    });
  }, [roles, search, departmentFilter, levelFilter, statusFilter]);

  const selection = useTableSelection(visibleRoles, (role) => role.id);

  const bulkSetStatus = (status: Role['status']) => {
    const targets = selection.selectedItems.filter((role) => role.status !== status);
    if (targets.length === 0) {
      toast('Os cargos selecionados já estão nesse estado.');
      return;
    }
    let okCount = 0;
    let firstError = '';
    targets.forEach((role) => {
      const { id, employees: _employees, ...draft } = role;
      const result = updateRole(id, { ...draft, status });
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível atualizar o cargo.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} cargo(s) ${status === 'Ativo' ? 'ativado(s)' : 'desativado(s)'}.`
        : `${okCount} de ${targets.length} atualizado(s). ${firstError}`
    );
    selection.clear();
  };

  const confirmBulkDelete = () => {
    const targets = selection.selectedItems;
    let okCount = 0;
    let firstError = '';
    targets.forEach((role) => {
      const result = deleteRole(role.id);
      if (result.ok) okCount += 1;
      else if (!firstError) firstError = result.error ?? 'Não foi possível eliminar o cargo.';
    });
    toast(
      okCount === targets.length
        ? `${okCount} cargo(s) eliminado(s).`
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

  const openEdit = (role: Role) => {
    setEditing(role);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setView('list');
  };

  const saveRole = (values: FormValues) => {
    const salary = digitsOnly(values.salary);

    const data = {
      name: values.name.trim(),
      department: values.department,
      level: values.level,
      salary: salary === '' ? 0 : Number(salary),
      description: values.description.trim(),
      status: (values.active ? 'Ativo' : 'Inativo') as Role['status'],
    };

    const result = editing ? updateRole(editing.id, data) : addRole(data);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o cargo.');
      return;
    }

    toast(editing ? 'Cargo atualizado com sucesso.' : 'Cargo criado com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteRole(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.name} foi eliminado.`
        : result.error ?? 'Não foi possível eliminar o cargo.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleRoles.length === 0) {
      toast('Não há cargos para exportar.');
      return;
    }

    exportCsv(csvFilename('cargos'), visibleRoles, [
      { header: 'Cargo', value: (role) => role.name },
      { header: 'Departamento', value: (role) => role.department },
      { header: 'Nivel', value: (role) => role.level },
      { header: 'Colaboradores', value: (role) => role.employees },
      { header: 'Salario base (AOA)', value: (role) => role.salary },
      { header: 'Estado', value: (role) => role.status },
    ]);
    toast(`Exportados ${visibleRoles.length} cargo(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setDepartmentFilter('');
    setLevelFilter('');
    setStatusFilter('');
  };

  const showInactive = () => {
    setStatusFilter('Inativo');
    document.getElementById('roles-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (view === 'form') {
    return <RoleForm role={editing} onSubmit={saveRole} onCancel={closeForm} />;
  }

  const maxMass = Math.max(1, ...stats.byDept.map((department) => department.mass));

  return (
    <div className="emp-page roles-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="roles-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="roles-hero-title">Cargos</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo cargo
                </button>
                <button type="button" className="btn-ghost" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Mapa de níveis">
              <div className="queue-head">
                <span className="queue-title">Mapa de níveis</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'cargo no catálogo' : 'cargos no catálogo'}</span>
              </div>
              {stats.total > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {stats.byLevel.map((item) =>
                    item.count > 0 ? (
                      <i
                        key={item.level}
                        style={{
                          width: `${(item.count / stats.total) * 100}%`,
                          background: LEVEL_BAR_COLOR[item.level],
                        }}
                      />
                    ) : null
                  )}
                </div>
              )}
              <div className="queue-foot">
                {stats.byLevel.map((item) => (
                  <span key={item.level}>
                    <i style={{ background: LEVEL_BAR_COLOR[item.level] }} />
                    {item.level} {item.count}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo dos cargos">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Shield className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Cargos</p>
              <p className="value">{stats.total}</p>
              <p className="hint">funções no catálogo</p>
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
            <div className="stat-ico tint-amber">
              <UserX className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Inativos</p>
              <p className="value">{stats.inactive}</p>
              <p className="hint">fora de novas atribuições</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Banknote className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Salário médio</p>
              <p className="value">
                {formatNumber(stats.avg)} <span className="unit">AOA</span>
              </p>
              <p className="hint">referência base por cargo</p>
            </div>
          </div>
        </section>

        {/* Catálogo */}
        <section
          className="card"
          id="roles-catalog"
          aria-labelledby="roles-cat-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="roles-cat-title">
                Catálogo de cargos
              </h2>
              <p className="card-sub">
                Cada cargo liga a ficha do colaborador, o nível e o salário base à folha.
              </p>
            </div>
            <button type="button" className="link-btn" onClick={openCreate}>
              + Novo cargo
            </button>
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por cargo, nível ou departamento…"
                aria-label="Buscar cargos"
              />
            </label>
            <select
              className="select"
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
              aria-label="Filtrar por departamento"
            >
              <option value="">Todos os departamentos</option>
              {departments.map((department) => (
                <option key={department.id} value={department.name}>
                  {department.name}
                </option>
              ))}
              <option value={ANY_DEPARTMENT}>{ANY_DEPARTMENT}</option>
            </select>
            <select
              className="select"
              value={levelFilter}
              onChange={(event) => setLevelFilter(event.target.value)}
              aria-label="Filtrar por nível"
            >
              <option value="">Todos os níveis</option>
              {ROLE_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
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
              <option value="Ativo">Ativo</option>
              <option value="Inativo">Inativo</option>
            </select>
            <span className="tbl-count">
              {visibleRoles.length} {visibleRoles.length === 1 ? 'cargo' : 'cargos'}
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

          {visibleRoles.length > 0 ? (
            <>
              <div className="tbl-wrap">
                <table className="tbl" aria-label="Lista de cargos">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: 44 }}>
                        <DsCheckbox
                          checked={selection.allSelected}
                          indeterminate={selection.someSelected}
                          onChange={selection.toggleAll}
                          ariaLabel="Selecionar todos os cargos"
                          className="emp-check"
                        />
                      </th>
                      <th scope="col">Cargo</th>
                      <th scope="col">Departamento</th>
                      <th scope="col">Nível</th>
                      <th scope="col" className="r">
                        Salário base
                      </th>
                      <th scope="col">Colaboradores</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="r">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRoles.map((role) => (
                      <tr key={role.id} className={role.status === 'Inativo' ? 'is-off' : ''}>
                        <td>
                          <DsCheckbox
                            checked={selection.selectedIds.has(role.id)}
                            onChange={() => selection.toggle(role.id)}
                            ariaLabel={`Selecionar ${role.name}`}
                            className="emp-check"
                          />
                        </td>
                        <td>
                          <div className="role-cell">
                            <span
                              className={`role-ico ${LEVEL_ICO[role.level]}`}
                              aria-hidden="true"
                            >
                              <Shield className="ic" />
                            </span>
                            <div className="min-w-0">
                              <strong>{role.name}</strong>
                              <span title={role.description || 'Sem descrição'}>
                                {role.description || 'Sem descrição'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`dept ${deptTone(role.department)}`}>
                            {role.department}
                          </span>
                        </td>
                        <td>
                          <span className={`chip ${LEVEL_CHIP[role.level]}`}>{role.level}</span>
                        </td>
                        <td className="r money num">
                          {role.salary > 0 ? (
                            <>
                              {formatMoney(role.salary)} <span className="unit">AOA</span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <span className="count">
                            <Users className="ic" aria-hidden="true" />
                            {role.employees}
                          </span>
                        </td>
                        <td>
                          <span className={`status${role.status === 'Ativo' ? '' : ' off'}`}>
                            <i />
                            {role.status}
                          </span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="ico-act"
                              onClick={() => openEdit(role)}
                              aria-label={`Editar ${role.name}`}
                              title="Editar"
                            >
                              <Pencil className="ic" />
                            </button>
                            <button
                              type="button"
                              className="ico-act danger"
                              onClick={() => setDeleteTarget(role)}
                              aria-label={`Eliminar ${role.name}`}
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
              <div className="m-cards" aria-label="Lista de cargos">
                {visibleRoles.map((role) => (
                  <div key={role.id} className="m-item">
                    <div className="m-top">
                      <span
                        className={`role-ico ${LEVEL_ICO[role.level]}`}
                        aria-hidden="true"
                      >
                        <Shield className="ic" />
                      </span>
                      <div className="m-id">
                        <div className="m-name">
                          <strong>{role.name}</strong>
                          <span className={`dept ${deptTone(role.department)}`}>
                            {role.department}
                          </span>
                        </div>
                        <p className="m-meta">
                          {role.level} · {role.employees}{' '}
                          {role.employees === 1 ? 'colaborador' : 'colaboradores'}
                          {role.salary > 0 ? ` · ${formatMoney(role.salary)} AOA` : ''}
                        </p>
                      </div>
                      <span className={`status${role.status === 'Ativo' ? '' : ' off'}`}>
                        <i />
                        {role.status}
                      </span>
                    </div>
                    <div className="m-acts">
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => openEdit(role)}
                      >
                        <Pencil className="ic" />
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() => setDeleteTarget(role)}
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
                  Mostrando 1–{visibleRoles.length} de {visibleRoles.length}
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
                <Shield className="ic" />
              </span>
              <h3>Nenhum cargo encontrado</h3>
              <p>Ajuste os filtros ou crie um novo cargo.</p>
              <div className="emp-empty-acts">
                <button type="button" className="btn-line sm" onClick={clearFilters}>
                  Limpar filtros
                </button>
                <button type="button" className="btn-line sm" onClick={openCreate}>
                  <Plus className="ic" />
                  Novo cargo
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Por departamento + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="roles-dep-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="roles-dep-title">
                  Cargos por departamento
                </h2>
                <p className="card-sub">Funções e massa salarial de referência por área</p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigate('departments')}
                >
                  Gerir departamentos
                </button>
              )}
            </div>
            <div className="card-body">
              {stats.byDept.length > 0 ? (
                stats.byDept.map((department) => (
                  <div key={department.name} className="dep">
                    <div className="dep-top">
                      <span className={`dept ${deptTone(department.name)}`}>{department.name}</span>
                      <span className="dep-count">
                        {department.count} {department.count === 1 ? 'cargo' : 'cargos'} ·{' '}
                        {department.employees}{' '}
                        {department.employees === 1 ? 'colaborador' : 'colaboradores'}
                      </span>
                      <span className="dep-val num">{formatNumber(department.mass)} AOA</span>
                    </div>
                    <div className="dep-bar">
                      <i
                        className={DEPT_BARS[department.name] ?? ''}
                        style={{ width: `${(department.mass / maxMass) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="card-sub">Sem cargos para mostrar.</p>
              )}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="roles-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="roles-actions-title">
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
                    <span className="action-label">Novo cargo</span>
                  </button>
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
                  </button>
                  {onNavigate && (
                    <button type="button" className="action" onClick={() => onNavigate('employees')}>
                      <span className="action-ico tint-info">
                        <Users className="ic" />
                      </span>
                      <span className="action-label">Ver funcionários</span>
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
                <strong>Ligado à folha e às fichas</strong>
                <p>
                  O salário base do cargo serve de referência na admissão e na folha. Cargos inativos
                  ficam visíveis no histórico, mas não podem ser atribuídos.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar cargos"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{selection.count}</strong> cargo(s)? Cargos com
            colaboradores associados não são eliminados.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={confirmBulkDelete}
      />

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar cargo"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar{' '}
            <strong className="text-ds-ink">{deleteTarget?.name}</strong>? Os colaboradores
            associados terão de ser reatribuídos.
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
