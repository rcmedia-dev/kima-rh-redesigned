import { toast } from 'sonner';
import {useMemo, useState} from 'react';
import type { FormEvent } from 'react';
import { Check, Download, Pencil, Plus, Search, Shield, Trash2, Users } from 'lucide-react';
import { ROLE_LEVELS } from '../mockData';
import type { Role } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { maskMoneyInput } from '../lib/money';
import { useHr } from '../store/hr';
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
  DsSwitch,
  DsTextarea,
} from './ds';

interface FormValues {
  name: string;
  department: string;
  level: Role['level'];
  salary: string;
  description: string;
  active: boolean;
}

type FormErrors = Partial<Record<'name' | 'department' | 'salary', string>>;

const formatMoney = (value: number) =>
  value > 0 ? String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const toFormValues = (role: Role | null): FormValues => ({
  name: role?.name ?? '',
  department: role?.department ?? '',
  level: role?.level ?? 'Júnior',
  salary: role ? formatMoney(role.salary) : '',
  description: role?.description ?? '',
  active: role ? role.status === 'Ativo' : true,
});

const LEVEL_TONE: Record<Role['level'], 'brand' | 'info' | 'neutral'> = {
  Sénior: 'brand',
  Pleno: 'info',
  Júnior: 'neutral',
};

// Valor especial que indica que o cargo pode ser usado em qualquer departamento.
const ANY_DEPARTMENT = 'Qualquer departamento';

const buildDepartmentOptions = (registered: string[], current: string) => {
  const names = new Set(registered);
  names.add(ANY_DEPARTMENT);
  if (current.trim() && !names.has(current)) names.add(current);
  return Array.from(names).map((name) => ({ value: name, label: name }));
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

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Identificação</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome do cargo" htmlFor="role-name" required error={errors.name} hint="Designação usada nas fichas e na folha.">
                <DsInput
                  id="role-name"
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                  invalid={Boolean(errors.name)}
                  placeholder="Ex.: Técnica de RH"
                />
              </DsField>

              <DsField label="Departamento" htmlFor="role-department" required error={errors.department} hint="Área a que o cargo pertence. Escolha “Qualquer departamento” para o tornar transversal.">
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
                <DsSegmented
                  name="role-level"
                  value={values.level}
                  onChange={(value) => update('level', value as Role['level'])}
                  options={ROLE_LEVELS.map((level) => ({ value: level, label: level }))}
                  ariaLabel="Nível do cargo"
                />
              </DsField>

              <DsField label="Salário base" htmlFor="role-salary" optional error={errors.salary} hint="Valor de referência em kwanzas (AOA).">
                <DsInput
                  id="role-salary"
                  type="text"
                  inputMode="numeric"
                  value={values.salary}
                  onChange={(event) => update('salary', maskMoneyInput(event.target.value))}
                  invalid={Boolean(errors.salary)}
                  placeholder="Ex.: 450.000"
                />
              </DsField>

              <DsField label="Responsabilidades" htmlFor="role-description" optional hint="Resumo curto apresentado no diretório interno." className="md:col-span-2">
                <DsTextarea
                  id="role-description"
                  value={values.description}
                  onChange={(event) => update('description', event.target.value)}
                  rows={3}
                  placeholder="Principais tarefas e competências esperadas para este cargo."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Estado</h2>
            <DsSwitch
              checked={values.active}
              onChange={(checked) => update('active', checked)}
              label={values.active ? 'Cargo ativo' : 'Cargo inativo'}
              ariaLabel="Cargo ativo"
            />
            <p className="mt-1.5 text-ds-xs text-ds-subtle">
              Cargos inativos deixam de estar disponíveis para novas atribuições.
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
            {role ? 'Guardar alterações' : 'Criar cargo'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

export default function Roles() {
  const { roles, departments, addRole, updateRole, deleteRole } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Role | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);


  const visibleRoles = useMemo(() => {
    const query = search.trim().toLowerCase();

    return roles.filter((role) => {
      const matchesQuery =
        !query ||
        role.name.toLowerCase().includes(query) ||
        role.department.toLowerCase().includes(query) ||
        role.level.toLowerCase().includes(query);
      const matchesDepartment =
        !departmentFilter ||
        role.department === departmentFilter ||
        role.department === ANY_DEPARTMENT;
      const matchesStatus = !statusFilter || role.status === statusFilter;

      return matchesQuery && matchesDepartment && matchesStatus;
    });
  }, [roles, search, departmentFilter, statusFilter]);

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
    setStatusFilter('');
  };

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar cargo' : 'Novo cargo'}
          description={
            editing
              ? `Atualize a informação de ${editing.name}.`
              : 'Descreva a função para a usar na atribuição de colaboradores.'
          }
        />
        <RoleForm role={editing} onSubmit={saveRole} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Cargos"
        description="Defina as funções da empresa, o nível e o departamento de cada cargo."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo cargo
            </DsButton>
          </>
        }
      />

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por cargo, nível ou departamento…"
              aria-label="Buscar cargos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
            aria-label="Filtrar por departamento"
            placeholder="Todos os departamentos"
            options={[
              ...departments.map((department) => ({ value: department.name, label: department.name })),
              { value: ANY_DEPARTMENT, label: ANY_DEPARTMENT },
            ]}
            className="h-[34px] w-auto min-w-[190px] text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={[
              { value: 'Ativo', label: 'Ativo' },
              { value: 'Inativo', label: 'Inativo' },
            ]}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {roles.length} {roles.length === 1 ? 'cargo' : 'cargos'}
          </span>
        </div>

        {visibleRoles.length > 0 ? (
          <>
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

            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de cargos">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2.5">
                      <DsCheckbox
                        checked={selection.allSelected}
                        indeterminate={selection.someSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Selecionar todos os cargos"
                      />
                    </th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cargo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Departamento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Nível</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Salário base (AOA)</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Colaboradores</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRoles.map((role) => (
                    <tr
                      key={role.id}
                      className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                    >
                      <td className="w-10 px-3 py-2.5">
                        <DsCheckbox
                          checked={selection.selectedIds.has(role.id)}
                          onChange={() => selection.toggle(role.id)}
                          ariaLabel={`Selecionar ${role.name}`}
                        />
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="min-w-[230px]">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">{role.name}</p>
                          <p className="truncate text-ds-xs text-ds-muted">{role.description || 'Sem descrição'}</p>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-ds-label">
                        {role.department === ANY_DEPARTMENT ? (
                          <DsBadge tone="info">Qualquer departamento</DsBadge>
                        ) : (
                          role.department
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={LEVEL_TONE[role.level]}>{role.level}</DsBadge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {role.salary > 0 ? formatMoney(role.salary) : '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-ds-sm text-ds-muted tabular-nums">
                          <Users aria-hidden="true" className="h-3.5 w-3.5" />
                          {role.employees}
                        </span>
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={role.status === 'Ativo' ? 'success' : 'warning'} dot>
                          {role.status}
                        </DsBadge>
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(role)}
                            aria-label={`Editar ${role.name}`}
                            title="Editar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(role)}
                            aria-label={`Eliminar ${role.name}`}
                            title="Eliminar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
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

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleRoles.length} de {visibleRoles.length}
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
              <Shield className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum cargo encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo cargo.</p>
            <DsButton variant="secondary" className="mt-2" onClick={clearFilters}>
              Limpar filtros
            </DsButton>
          </div>
        )}
      </DsCard>

      <DsBulkConfirmDialog
        open={bulkDeleteOpen}
        title="Eliminar cargos"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{selection.count}</strong> cargo(s)? Cargos com colaboradores
            associados não são eliminados.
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
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{deleteTarget?.name}</strong>? Os
            colaboradores associados terão de ser reatribuídos.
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
