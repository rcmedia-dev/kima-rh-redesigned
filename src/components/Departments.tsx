import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Building2, Check, Download, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import type { Department } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { useHr } from '../store/hr';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardFooter,
  DsDialog,
  DsField,
  DsInput,
  DsPageHeader,
  DsSelect,
  DsSwitch,
  DsTextarea,
} from './ds';

interface FormValues {
  name: string;
  manager: string;
  budget: string;
  description: string;
  active: boolean;
}

type FormErrors = Partial<Record<'name' | 'manager' | 'budget', string>>;

const formatMoney = (value: number) =>
  value > 0 ? String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const toFormValues = (department: Department | null): FormValues => ({
  name: department?.name ?? '',
  manager: department?.manager ?? '',
  budget: department ? formatMoney(department.budget) : '',
  description: department?.description ?? '',
  active: department ? department.status === 'Ativo' : true,
});

// Opção que indica que o responsável será atribuído mais tarde.
const UNDEFINED_MANAGER = 'Por definir';

const buildManagerOptions = (registered: string[], current: string) => {
  const names = new Set(registered);
  names.add(UNDEFINED_MANAGER);
  if (current.trim() && !names.has(current)) names.add(current);
  return Array.from(names).map((name) => ({ value: name, label: name }));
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

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Identificação</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome do departamento" htmlFor="department-name" required error={errors.name} hint="Nome usado nas fichas e nos relatórios.">
                <DsInput
                  id="department-name"
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                  invalid={Boolean(errors.name)}
                  placeholder="Ex.: Operações"
                />
              </DsField>

              <DsField label="Responsável" htmlFor="department-manager" required error={errors.manager} hint="Pessoa que responde pela área. Escolha “Por definir” se ainda não estiver atribuída.">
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

              <DsField label="Orçamento anual" htmlFor="department-budget" optional error={errors.budget} hint="Valor de referência em kwanzas (AOA).">
                <DsInput
                  id="department-budget"
                  type="text"
                  inputMode="numeric"
                  value={values.budget}
                  onChange={(event) => update('budget', formatMoney(Number(digitsOnly(event.target.value))))}
                  invalid={Boolean(errors.budget)}
                  placeholder="Ex.: 1.200.000"
                />
              </DsField>

              <DsField label="Descrição" htmlFor="department-description" optional hint="Resumo curto apresentado no diretório interno." className="md:col-span-2">
                <DsTextarea
                  id="department-description"
                  value={values.description}
                  onChange={(event) => update('description', event.target.value)}
                  rows={3}
                  placeholder="Missão e âmbito do departamento."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Estado</h2>
            <DsSwitch
              checked={values.active}
              onChange={(checked) => update('active', checked)}
              label={values.active ? 'Departamento ativo' : 'Departamento inativo'}
              ariaLabel="Departamento ativo"
            />
            <p className="mt-1.5 text-ds-xs text-ds-subtle">
              Departamentos inativos deixam de estar disponíveis para novas atribuições.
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
            {department ? 'Guardar alterações' : 'Criar departamento'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

export default function Departments() {
  const { departments, addDepartment, updateDepartment, deleteDepartment } = useHr();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Department | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const visibleDepartments = useMemo(() => {
    const query = search.trim().toLowerCase();

    return departments.filter((department) => {
      const matchesQuery =
        !query ||
        department.name.toLowerCase().includes(query) ||
        department.manager.toLowerCase().includes(query);
      const matchesStatus = !statusFilter || department.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [departments, search, statusFilter]);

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
      setToast(result.error ?? 'Não foi possível guardar o departamento.');
      return;
    }

    setToast(editing ? 'Departamento atualizado com sucesso.' : 'Departamento criado com sucesso.');
    closeForm();
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteDepartment(deleteTarget.id);
    setToast(
      result.ok
        ? `${deleteTarget.name} foi eliminado.`
        : result.error ?? 'Não foi possível eliminar o departamento.'
    );
    setDeleteTarget(null);
  };

  const exportVisible = () => {
    if (visibleDepartments.length === 0) {
      setToast('Não há departamentos para exportar.');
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
    setToast(`Exportados ${visibleDepartments.length} departamento(s) em CSV.`);
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
  };

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar departamento' : 'Novo departamento'}
          description={
            editing
              ? `Atualize a informação de ${editing.name}.`
              : 'Defina a área, o responsável e o orçamento da equipa.'
          }
        />
        <DepartmentForm department={editing} onSubmit={saveDepartment} onCancel={closeForm} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Departamentos"
        description="Organize as áreas da empresa, os responsáveis e o orçamento de cada equipa."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo departamento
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
              placeholder="Buscar por departamento ou responsável…"
              aria-label="Buscar departamentos"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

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
            {departments.length} {departments.length === 1 ? 'departamento' : 'departamentos'}
          </span>
        </div>

        {visibleDepartments.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de departamentos">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Departamento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Responsável</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Colaboradores</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cargos</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Orçamento anual (AOA)</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDepartments.map((department) => (
                    <tr
                      key={department.id}
                      className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                    >
                      <td className="px-5 py-2.5">
                        <div className="min-w-[230px]">
                          <p className="truncate text-ds-label font-semibold text-ds-ink">{department.name}</p>
                          <p className="truncate text-ds-xs text-ds-muted">{department.description || 'Sem descrição'}</p>
                        </div>
                      </td>
                      <td className="px-5 py-2.5">
                        {department.manager === UNDEFINED_MANAGER ? (
                          <span className="text-ds-label text-ds-muted">Por definir</span>
                        ) : (
                          <div className="flex min-w-[160px] items-center gap-2.5">
                            <DsAvatar name={department.manager} size="md" />
                            <p className="truncate text-ds-label font-semibold text-ds-ink">{department.manager}</p>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-ds-sm text-ds-muted tabular-nums">
                          <Users aria-hidden="true" className="h-3.5 w-3.5" />
                          {department.employees}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {department.roles}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {department.budget > 0 ? formatMoney(department.budget) : '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={department.status === 'Ativo' ? 'success' : 'warning'} dot>
                          {department.status}
                        </DsBadge>
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(department)}
                            aria-label={`Editar ${department.name}`}
                            title="Editar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(department)}
                            aria-label={`Eliminar ${department.name}`}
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
                Mostrando 1–{visibleDepartments.length} de {visibleDepartments.length}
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
              <Building2 className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum departamento encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo departamento.</p>
            <DsButton variant="secondary" className="mt-2" onClick={clearFilters}>
              Limpar filtros
            </DsButton>
          </div>
        )}
      </DsCard>

      <DsDialog
        open={deleteTarget !== null}
        title="Eliminar departamento"
        onClose={() => setDeleteTarget(null)}
        description={
          <>
            Tem a certeza de que quer eliminar <strong className="text-ds-ink">{deleteTarget?.name}</strong>?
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

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[80] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#0f172a] px-4 py-2.5 text-ds-sm font-medium text-white"
        >
          <Check className="h-3.5 w-3.5 text-emerald-300" />
          {toast}
        </div>
      )}
    </div>
  );
}
