import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Download,
  FileText,
  History,
  Mail,
  MapPin,
  Clock,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { CONTRACT_TYPES, payrollNet } from '../mockData';
import { CURRENT_PERIOD } from '../mockData';
import type { Employee, PayrollEntry, PayrollStatus } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { formatDateHuman, formatDateRange, formatDateShort, formatTenure } from '../lib/dates';
import { formatMoney, parseMoney } from '../lib/money';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import type { EmployeeDraft } from '../store/hr';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardDescription,
  DsCardFooter,
  DsCardHeader,
  DsCardTitle,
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

interface FormValues {
  name: string;
  email: string;
  phone: string;
  nif: string;
  location: string;
  department: string;
  role: string;
  salary: string;
  joinDate: string;
  contract: Employee['contract'];
  active: boolean;
  notes: string;
}

type FormErrors = Partial<
  Record<'name' | 'email' | 'phone' | 'nif' | 'department' | 'role' | 'salary' | 'joinDate', string>
>;

const toFormValues = (employee: Employee | null): FormValues => ({
  name: employee?.name ?? '',
  email: employee?.email ?? '',
  phone: employee?.phone ?? '',
  nif: employee?.nif ?? '',
  location: employee?.location ?? '',
  department: employee?.department ?? '',
  role: employee?.role ?? '',
  salary: employee ? formatMoney(employee.salary) : '',
  joinDate: employee?.joinDate ?? new Date().toISOString().slice(0, 10),
  contract: employee?.contract ?? 'Efetivo',
  active: employee ? employee.status === 'Ativo' : true,
  notes: employee?.notes ?? '',
});

// Constrói as opções do select a partir dos registos existentes,
// garante a opção "Por definir" e preserva o valor atual ao editar.
const buildSelectOptions = (registered: string[], current: string) => {
  const names = new Set(registered.filter(Boolean));
  names.add('Por definir');
  if (current.trim() && !names.has(current)) names.add(current);
  return Array.from(names).map((name) => ({ value: name, label: name }));
};

const PAYROLL_TONE: Record<PayrollStatus, 'success' | 'warning' | 'info' | 'neutral' | 'brand'> = {
  Fechado: 'neutral',
  Pago: 'success',
  Aprovado: 'brand',
  'Em revisão': 'info',
  Rascunho: 'warning',
};

interface EmployeeFormProps {
  employee: Employee | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function EmployeeForm({ employee, onSubmit, onCancel }: EmployeeFormProps) {
  const { departments, roles } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(employee));
  const [errors, setErrors] = useState<FormErrors>({});

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};

    if (values.name.trim().length < 3) next.name = 'Indique o nome completo.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) next.email = 'Indique um e-mail válido.';
    if (values.phone.trim() && !/^\d{9,15}$/.test(values.phone.replace(/\D/g, ''))) {
      next.phone = 'Indique um telefone com 9 a 15 dígitos.';
    }
    if (values.nif.trim() && !/^\d{9}$/.test(values.nif.trim())) {
      next.nif = 'O NIF deve ter 9 dígitos (NIF angolano).';
    }
    if (!values.department) next.department = 'Selecione um departamento.';
    if (!values.role.trim()) next.role = 'Selecione o cargo.';
    if (parseMoney(values.salary) <= 0) next.salary = 'Indique o salário base mensal.';
    if (!values.joinDate) next.joinDate = 'Indique a data de admissão.';

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`employee-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const salary = parseMoney(values.salary);

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Dados pessoais</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome completo" htmlFor="employee-name" required error={errors.name} hint="Como aparecerá no diretório interno.">
                <DsInput
                  id="employee-name"
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                  invalid={Boolean(errors.name)}
                  placeholder="Ex.: Joana Cardoso"
                  autoComplete="name"
                />
              </DsField>

              <DsField label="E-mail" htmlFor="employee-email" required error={errors.email} hint="Usado para acesso e comunicações.">
                <DsInput
                  id="employee-email"
                  type="email"
                  value={values.email}
                  onChange={(event) => update('email', event.target.value)}
                  invalid={Boolean(errors.email)}
                  placeholder="nome@empresa.com"
                  autoComplete="email"
                />
              </DsField>

              <DsField label="Telefone" htmlFor="employee-phone" optional error={errors.phone} hint="Contacto direto do colaborador.">
                <DsInput
                  id="employee-phone"
                  type="tel"
                  value={values.phone}
                  onChange={(event) => update('phone', event.target.value)}
                  placeholder="+244 900 000 000"
                  autoComplete="tel"
                  invalid={Boolean(errors.phone)}
                />
              </DsField>

              <DsField label="NIF" htmlFor="employee-nif" optional error={errors.nif} hint="Número de identificação fiscal angolano (9 dígitos).">
                <DsInput
                  id="employee-nif"
                  inputMode="numeric"
                  value={values.nif}
                  onChange={(event) => update('nif', event.target.value.replace(/\D/g, '').slice(0, 9))}
                  placeholder="Ex.: 004123456"
                  invalid={Boolean(errors.nif)}
                />
              </DsField>

              <DsField label="Localização" htmlFor="employee-location" optional hint="Cidade e país onde trabalha.">
                <DsInput
                  id="employee-location"
                  value={values.location}
                  onChange={(event) => update('location', event.target.value)}
                  placeholder="Luanda, Angola"
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Informação profissional</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Departamento" htmlFor="employee-department" required error={errors.department} hint="Equipa a que o colaborador pertence.">
                <DsSelect
                  id="employee-department"
                  value={values.department}
                  onChange={(event) => update('department', event.target.value)}
                  invalid={Boolean(errors.department)}
                  placeholder="Selecionar departamento"
                  options={buildSelectOptions(
                    departments.map((department) => department.name),
                    values.department
                  )}
                />
              </DsField>

              <DsField label="Cargo" htmlFor="employee-role" required error={errors.role} hint="Função exercida atualmente.">
                <DsSelect
                  id="employee-role"
                  value={values.role}
                  onChange={(event) => update('role', event.target.value)}
                  invalid={Boolean(errors.role)}
                  placeholder="Selecionar cargo"
                  options={buildSelectOptions(
                    roles.map((role) => role.name),
                    values.role
                  )}
                />
              </DsField>

              <DsField label="Data de admissão" htmlFor="employee-joinDate" required error={errors.joinDate} hint="Início efetivo do contrato.">
                <DsInput
                  id="employee-joinDate"
                  type="date"
                  value={values.joinDate}
                  onChange={(event) => update('joinDate', event.target.value)}
                  invalid={Boolean(errors.joinDate)}
                />
              </DsField>

              <DsField label="Tipo de contrato" hint="Define o regime aplicado na folha.">
                <DsSegmented
                  name="employee-contract"
                  value={values.contract}
                  onChange={(value) => update('contract', value as Employee['contract'])}
                  options={CONTRACT_TYPES.map((contract) => ({ value: contract, label: contract }))}
                  ariaLabel="Tipo de contrato"
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-1 text-ds-label font-bold text-ds-ink">Remuneração</h2>
            <p className="mb-3 text-ds-xs text-ds-subtle">
              O salário base é usado como referência na folha de pagamento deste colaborador.
            </p>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField
                label="Salário base"
                htmlFor="employee-salary"
                required
                error={errors.salary}
                hint="Valor bruto mensal em kwanzas (AOA)."
              >
                <div className="relative">
                  <DsInput
                    id="employee-salary"
                    type="text"
                    inputMode="numeric"
                    value={values.salary}
                    onChange={(event) => update('salary', formatMoney(parseMoney(event.target.value)))}
                    invalid={Boolean(errors.salary)}
                    placeholder="Ex.: 480.000"
                    className="pr-14"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ds-xs font-bold text-ds-subtle">
                    AOA
                  </span>
                </div>
              </DsField>

              <div className="flex items-end">
                <div className="w-full rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-3.5 py-2.5">
                  <p className="text-ds-micro font-bold uppercase text-ds-brand">Impacto na folha</p>
                  <p className="mt-0.5 text-ds-label font-semibold text-ds-brand-ink tabular-nums">
                    {formatMoney(salary)} AOA <span className="font-normal text-ds-brand">/ mês</span>
                  </p>
                </div>
              </div>

              <DsField label="Observações" htmlFor="employee-notes" optional hint="Visível apenas para administradores de RH." className="md:col-span-2">
                <DsTextarea
                  id="employee-notes"
                  value={values.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  rows={3}
                  placeholder="Notas internas sobre o colaborador, competências relevantes, etc."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Estado</h2>
            <DsSwitch
              checked={values.active}
              onChange={(checked) => update('active', checked)}
              label={values.active ? 'Funcionário ativo' : 'Funcionário inativo'}
              ariaLabel="Funcionário ativo"
            />
            <p className="mt-1.5 text-ds-xs text-ds-subtle">
              Colaboradores inativos mantêm o histórico, mas não aparecem nas listas operacionais.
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
            {employee ? 'Guardar alterações' : 'Criar funcionário'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
  );
}

interface DetailItem {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}

function DetailCard({ title, description, items }: { title: string; description?: string; items: DetailItem[] }) {
  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>{title}</DsCardTitle>
          {description && <DsCardDescription>{description}</DsCardDescription>}
        </div>
      </DsCardHeader>
      <dl className="divide-y divide-ds-line-soft">
        {items.map((item) => (
          <div key={item.label} className="flex items-start gap-3 px-5 py-3">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-ds-sm bg-ds-surface-muted text-ds-muted">
              <item.icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <dt className="text-ds-micro font-bold uppercase text-ds-muted">{item.label}</dt>
              <dd className="mt-0.5 break-words text-ds-label font-medium text-ds-ink">{item.value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </DsCard>
  );
}

function MoneyRow({ label, value, negative = false, strong = false }: { label: string; value: number; negative?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn('text-ds-label', strong ? 'font-bold text-ds-ink' : 'text-ds-muted')}>{label}</span>
      <span
        className={cn(
          'tabular-nums',
          strong ? 'text-ds-heading font-bold text-ds-brand-ink' : 'text-ds-label font-medium text-ds-ink'
        )}
      >
        {negative && value > 0 ? '− ' : ''}
        {formatMoney(value)} <span className="text-ds-xs font-normal text-ds-subtle">AOA</span>
      </span>
    </div>
  );
}

interface EmployeeProfileProps {
  employee: Employee;
  payrollEntry: PayrollEntry | null;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

type ProfileTab = 'resumo' | 'jornada' | 'ausencias' | 'remuneracao';

const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'jornada', label: 'Jornada' },
  { id: 'ausencias', label: 'Ausências' },
  { id: 'remuneracao', label: 'Remuneração' },
];

const minutesOnRecord = (entry: string, exit: string) => {
  const [entryHours, entryMinutes] = entry.split(':').map(Number);
  const [exitHours, exitMinutes] = exit.split(':').map(Number);
  if ([entryHours, entryMinutes, exitHours, exitMinutes].some((value) => Number.isNaN(value))) {
    return null;
  }
  const total = exitHours * 60 + exitMinutes - (entryHours * 60 + entryMinutes);
  return total > 0 ? total : null;
};

function EmployeeProfile({ employee, payrollEntry, onBack, onEdit, onDelete }: EmployeeProfileProps) {
  const { attendance, leaveRequests, payroll, leaveBalance } = useHr();
  const [tab, setTab] = useState<ProfileTab>('resumo');

  const allowances = payrollEntry?.allowances ?? 0;
  const deductions = payrollEntry?.deductions ?? 0;
  const net = payrollEntry
    ? payrollNet(payrollEntry)
    : Math.max(employee.salary + allowances - deductions, 0);

  const employeeAttendance = attendance
    .filter((record) => record.employeeId === employee.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const employeeLeave = leaveRequests
    .filter((request) => request.employeeId === employee.id)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  const employeePayroll = payroll
    .filter((entry) => entry.employeeId === employee.id)
    .sort((a, b) => b.period.localeCompare(a.period));
  const balance = leaveBalance(employee.id, new Date().getFullYear());

  const contactItems: DetailItem[] = [
    {
      icon: Mail,
      label: 'E-mail',
      value: (
        <a href={`mailto:${employee.email}`} className="text-ds-brand hover:underline">
          {employee.email}
        </a>
      ),
    },
    {
      icon: Phone,
      label: 'Telefone',
      value: employee.phone ? (
        <a href={`tel:${employee.phone.replace(/\s/g, '')}`} className="text-ds-brand hover:underline">
          {employee.phone}
        </a>
      ) : (
        <span className="text-ds-subtle">Não indicado</span>
      ),
    },
    {
      icon: MapPin,
      label: 'Localização',
      value: employee.location || <span className="text-ds-subtle">Não indicada</span>,
    },
  ];

  const professionalItems: DetailItem[] = [
    { icon: Building2, label: 'Departamento', value: employee.department },
    { icon: Briefcase, label: 'Cargo', value: employee.role },
    { icon: FileText, label: 'Tipo de contrato', value: employee.contract },
    { icon: CalendarDays, label: 'Data de admissão', value: formatDateHuman(employee.joinDate) },
    { icon: CalendarDays, label: 'Tempo de casa', value: formatTenure(employee.joinDate) },
    { icon: UserRound, label: 'Número de colaborador', value: employee.employeeNumber },
    { icon: FileText, label: 'NIF', value: employee.nif || 'Não indicado' },
  ];

  return (
    <div className="space-y-5">
      <DsPageHeader
        title={employee.name}
        onBack={onBack}
        breadcrumbs={
          <div className="flex items-center gap-1.5 text-ds-xs text-ds-muted">
            <Users className="h-3.5 w-3.5" />
            <span>Funcionários</span>
            <span aria-hidden="true">/</span>
            <span className="text-ds-body">Ficha do colaborador</span>
          </div>
        }
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
              Editar
            </DsButton>
            <DsButton variant="danger" size="md" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              Eliminar
            </DsButton>
          </>
        }
      />

      <DsCard className="overflow-hidden">
        <div className="bg-ds-brand-gradient px-6 py-6">
          <div className="flex flex-wrap items-center gap-5">
            <DsAvatar name={employee.name} size="xl" className="bg-white/15 text-white" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-ds-title font-bold tracking-tight text-white">{employee.name}</h2>
                <DsBadge tone={employee.status === 'Ativo' ? 'success' : 'warning'} dot>
                  {employee.status}
                </DsBadge>
              </div>
              <p className="mt-1 text-ds-body text-white/85">
                {employee.role} · {employee.department}
              </p>
              <p className="mt-1 text-ds-xs text-white/65">
                Colaborador desde {formatDateHuman(employee.joinDate)} · {formatTenure(employee.joinDate)} de casa
              </p>
            </div>
          </div>
        </div>
      </DsCard>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Salário base" value={formatMoney(employee.salary)} icon={Wallet} tone="brand" hint="AOA · mensal" />
        <DsStatCard
          label="Líquido na folha"
          value={formatMoney(net)}
          icon={Banknote}
          tone="success"
          hint={payrollEntry ? payrollEntry.status.toLowerCase() : 'sem lançamento'}
        />
        <DsStatCard label="Tempo de casa" value={formatTenure(employee.joinDate)} icon={CalendarDays} tone="info" hint={`desde ${formatDateShort(employee.joinDate)}`} />
        <DsStatCard
          label="Contrato"
          value={employee.contract}
          icon={FileText}
          tone="warning"
          hint={employee.status === 'Ativo' ? 'colaborador ativo' : 'colaborador inativo'}
        />
      </div>

      <div
        role="tablist"
        aria-label="Secções da ficha do colaborador"
        className="flex flex-wrap gap-1 rounded-ds border border-ds-line bg-ds-surface p-1"
      >
        {PROFILE_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'rounded-ds-sm px-3.5 py-2 text-ds-label transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
              tab === item.id
                ? 'bg-ds-brand-soft font-semibold text-ds-brand-ink'
                : 'text-ds-body hover:bg-ds-brand-soft hover:text-ds-brand-ink'
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'resumo' && (
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <DetailCard
            title="Informação profissional"
            description="Vínculo atual do colaborador com a empresa."
            items={professionalItems}
          />

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Remuneração</DsCardTitle>
                <DsCardDescription>Valores mensais em kwanzas (AOA).</DsCardDescription>
              </div>
              {payrollEntry && (
                <DsBadge tone={PAYROLL_TONE[payrollEntry.status]} dot>
                  {payrollEntry.status}
                </DsBadge>
              )}
            </DsCardHeader>
            <div className="space-y-2.5 px-5 py-4">
              <MoneyRow label="Salário base" value={employee.salary} />
              <MoneyRow label="Subsídios" value={allowances} />
              <MoneyRow label="Descontos" value={deductions} negative />
              <div className="border-t border-ds-line-soft pt-2.5">
                <MoneyRow label="Líquido a pagar" value={net} strong />
              </div>
            </div>
            <DsCardFooter className="bg-ds-surface-muted text-ds-xs text-ds-subtle">
              {payrollEntry
                ? 'Os valores de subsídios e descontos são geridos na Folha de Pagamento.'
                : 'Ainda não existe lançamento deste colaborador na folha de pagamento.'}
            </DsCardFooter>
          </DsCard>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Observações</DsCardTitle>
                <DsCardDescription>Notas internas visíveis apenas para administradores de RH.</DsCardDescription>
              </div>
            </DsCardHeader>
            <DsCardBody className="pt-4">
              <p className={cn('text-ds-label', employee.notes ? 'text-ds-body' : 'text-ds-subtle')}>
                {employee.notes || 'Sem observações registadas.'}
              </p>
            </DsCardBody>
          </DsCard>
        </div>

        <div className="space-y-4">
          <DetailCard title="Contactos" description="Canais diretos do colaborador." items={contactItems} />

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Folha de pagamento</DsCardTitle>
                <DsCardDescription>Estado do lançamento atual.</DsCardDescription>
              </div>
            </DsCardHeader>
            <DsCardBody className="space-y-3 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Estado</span>
                {payrollEntry ? (
                  <DsBadge tone={PAYROLL_TONE[payrollEntry.status]} dot>
                    {payrollEntry.status}
                  </DsBadge>
                ) : (
                  <DsBadge tone="neutral">Sem lançamento</DsBadge>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Salário base</span>
                <span className="text-ds-label font-semibold text-ds-ink tabular-nums">
                  {formatMoney(employee.salary)} AOA
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Líquido</span>
                <span className="text-ds-label font-semibold text-ds-ink tabular-nums">{formatMoney(net)} AOA</span>
              </div>
              <p className="border-t border-ds-line-soft pt-3 text-ds-xs text-ds-subtle">
                Alterações ao salário base atualizam lançamentos em aberto. Períodos já pagos mantêm o valor histórico.
              </p>
            </DsCardBody>
          </DsCard>
        </div>
      </div>
      )}

      {tab === 'jornada' && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle>Jornada</DsCardTitle>
              <DsCardDescription>Registos de frequência mais recentes deste colaborador.</DsCardDescription>
            </div>
          </DsCardHeader>
          {employeeAttendance.length === 0 ? (
            <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
              Sem registos de ponto para este colaborador.
            </DsCardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Jornada do colaborador">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-bold">Data</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Entrada</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Saída</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Horas</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeAttendance.map((record) => {
                    const minutes = minutesOnRecord(record.entry, record.exit);
                    return (
                      <tr key={record.id} className="border-b border-ds-line-soft last:border-b-0">
                        <td className="px-5 py-2.5 text-ds-sm text-ds-body tabular-nums">{formatDateShort(record.date)}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">{record.entry || '—'}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">{record.exit || '—'}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                          {minutes === null ? '—' : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`}
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge
                            tone={
                              record.status === 'Presente'
                                ? 'success'
                                : record.status === 'Atraso'
                                  ? 'warning'
                                  : record.status === 'Férias'
                                    ? 'info'
                                    : 'danger'
                            }
                            dot
                          >
                            {record.status}
                          </DsBadge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </DsCard>
      )}

      {tab === 'ausencias' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <DsStatCard label="Direito anual" value={`${balance.entitlement} dias`} icon={CalendarDays} tone="info" hint={`política em ${new Date().getFullYear()}`} />
            <DsStatCard label="Aprovados" value={`${balance.approved} dias`} icon={Check} tone="success" hint="férias gozadas/pedidas" />
            <DsStatCard label="Pendentes" value={`${balance.pending} dias`} icon={Clock} tone="warning" hint="a aguardar decisão" />
            <DsStatCard label="Disponíveis" value={`${balance.available} dias`} icon={Wallet} tone="brand" hint="saldo de férias" />
          </div>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Ausências</DsCardTitle>
                <DsCardDescription>Pedidos de férias e licenças registados.</DsCardDescription>
              </div>
            </DsCardHeader>
            {employeeLeave.length === 0 ? (
              <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
                Sem pedidos de ausência.
              </DsCardBody>
            ) : (
              <ul className="divide-y divide-ds-line-soft">
                {employeeLeave.map((request) => (
                  <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-[220px]">
                      <p className="text-ds-label font-semibold text-ds-ink">
                        {request.type} · {formatDateRange(request.startDate, request.endDate)}
                      </p>
                      <p className="text-ds-xs text-ds-muted">
                        {request.days} dia(s) · {request.workingDays} úteis
                        {request.decisionNote ? ` · ${request.decisionNote}` : ''}
                      </p>
                    </div>
                    <DsBadge
                      tone={
                        request.status === 'Aprovada'
                          ? 'success'
                          : request.status === 'Pendente'
                            ? 'warning'
                            : 'danger'
                      }
                      dot
                    >
                      {request.status}
                    </DsBadge>
                  </li>
                ))}
              </ul>
            )}
          </DsCard>
        </div>
      )}

      {tab === 'remuneracao' && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle>Remuneração</DsCardTitle>
              <DsCardDescription>Histórico de lançamentos da folha por período.</DsCardDescription>
            </div>
            <DsBadge tone="info">
              <Banknote className="h-3 w-3" /> AOA
            </DsBadge>
          </DsCardHeader>
          {employeePayroll.length === 0 ? (
            <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
              Ainda não existe folha para este colaborador.
            </DsCardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Histórico remuneratório">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-bold">Período</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Base</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Extra</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Descontos</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Líquido</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {employeePayroll.map((entry) => (
                    <tr key={entry.id} className="border-b border-ds-line-soft last:border-b-0">
                      <td className="px-5 py-2.5 text-ds-sm font-semibold text-ds-ink tabular-nums">{entry.period}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">{formatMoney(entry.salary)}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">{formatMoney(entry.overtime)}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                        {formatMoney(entry.deductions + entry.absenceDeductions)}
                      </td>
                      <td className="px-5 py-2.5 text-right text-ds-label font-bold text-ds-ink tabular-nums">{formatMoney(payrollNet(entry))}</td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={PAYROLL_TONE[entry.status]} dot>{entry.status}</DsBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <DsCardFooter className="bg-ds-surface-muted text-ds-xs text-ds-subtle">
            <span className="flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Lançamentos pagos e fechados preservam os valores históricos.
            </span>
          </DsCardFooter>
        </DsCard>
      )}
    </div>
  );
}

interface EmployeesProps {
  initialView?: 'list' | 'form';
}

export default function Employees({ initialView = 'list' }: EmployeesProps) {
  const { employees, payroll, departments, addEmployee, updateEmployee, deleteEmployee } = useHr();
  const [view, setView] = useState<'list' | 'form' | 'profile'>(initialView);
  const [origin, setOrigin] = useState<'list' | 'profile'>('list');
  const [editing, setEditing] = useState<Employee | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selected = employees.find((employee) => employee.id === selectedId) ?? null;
  const selectedPayroll = selected
    ? payroll.find((entry) => entry.employeeId === selected.id && entry.period === CURRENT_PERIOD) ??
      payroll.find((entry) => entry.employeeId === selected.id) ??
      null
    : null;

  const visibleEmployees = useMemo(() => {
    const query = search.trim().toLowerCase();

    return employees.filter((employee) => {
      const matchesQuery =
        !query ||
        employee.name.toLowerCase().includes(query) ||
        employee.email.toLowerCase().includes(query) ||
        employee.role.toLowerCase().includes(query);
      const matchesDepartment = !departmentFilter || employee.department === departmentFilter;
      const matchesStatus = !statusFilter || employee.status === statusFilter;

      return matchesQuery && matchesDepartment && matchesStatus;
    });
  }, [employees, search, departmentFilter, statusFilter]);

  const openCreate = () => {
    setOrigin('list');
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (employee: Employee) => {
    setOrigin(view === 'profile' ? 'profile' : 'list');
    setEditing(employee);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openProfile = (employee: Employee) => {
    setSelectedId(employee.id);
    setView('profile');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setView(origin === 'profile' && selectedId !== null ? 'profile' : 'list');
  };

  const closeProfile = () => {
    setSelectedId(null);
    setView('list');
    window.scrollTo({ top: 0 });
  };

  const saveEmployee = (values: FormValues) => {
    const draft: EmployeeDraft = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      nif: values.nif.trim(),
      location: values.location.trim(),
      department: values.department,
      role: values.role.trim(),
      salary: parseMoney(values.salary),
      joinDate: values.joinDate,
      contract: values.contract,
      notes: values.notes.trim(),
      status: values.active ? 'Ativo' : 'Inativo',
    };

    const result = editing ? updateEmployee(editing.id, draft) : addEmployee(draft);

    if (!result.ok) {
      setToast(result.error ?? 'Não foi possível guardar o funcionário.');
      return;
    }

    setToast(
      editing
        ? 'Funcionário atualizado. Lançamentos em aberto foram sincronizados.'
        : 'Funcionário criado e adicionado à folha do período atual.'
    );

    setEditing(null);
    setView(origin === 'profile' && selectedId !== null ? 'profile' : 'list');
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteEmployee(deleteTarget.id);
    setToast(
      result.ok
        ? `${deleteTarget.name} foi eliminado, incluindo registos de ponto, licenças e folha.`
        : result.error ?? 'Não foi possível eliminar o funcionário.'
    );
    setDeleteTarget(null);
    if (result.ok && view === 'profile') {
      setSelectedId(null);
      setView('list');
    }
  };

  const clearFilters = () => {
    setSearch('');
    setDepartmentFilter('');
    setStatusFilter('');
  };

  const exportVisible = () => {
    if (visibleEmployees.length === 0) {
      setToast('Não há funcionários para exportar.');
      return;
    }

    exportCsv(csvFilename('funcionarios'), visibleEmployees, [
      { header: 'Numero', value: (employee) => employee.employeeNumber },
      { header: 'Nome', value: (employee) => employee.name },
      { header: 'Email', value: (employee) => employee.email },
      { header: 'Telefone', value: (employee) => employee.phone },
      { header: 'NIF', value: (employee) => employee.nif },
      { header: 'Departamento', value: (employee) => employee.department },
      { header: 'Cargo', value: (employee) => employee.role },
      { header: 'Salario base (AOA)', value: (employee) => employee.salary },
      { header: 'Contrato', value: (employee) => employee.contract },
      { header: 'Admissao', value: (employee) => employee.joinDate },
      { header: 'Estado', value: (employee) => employee.status },
    ]);
    setToast(`Exportados ${visibleEmployees.length} funcionário(s) em CSV.`);
  };

  const deleteDialog = (
    <DsDialog
      open={deleteTarget !== null}
      title="Eliminar funcionário"
      onClose={() => setDeleteTarget(null)}
      description={
        <>
          Tem a certeza de que quer eliminar <strong className="text-ds-ink">{deleteTarget?.name}</strong>? O
          lançamento associado na folha de pagamento também será removido. Esta ação não pode ser desfeita.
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
  );

  const toastNode = toast ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 left-1/2 z-[80] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#0f172a] px-4 py-2.5 text-ds-sm font-medium text-white"
    >
      <Check className="h-3.5 w-3.5 text-emerald-300" />
      {toast}
    </div>
  ) : null;

  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar funcionário' : 'Novo funcionário'}
          description={
            editing
              ? `Atualize os dados de ${editing.name}.`
              : 'Preencha os dados para adicionar um colaborador ao quadro.'
          }
        />
        <EmployeeForm employee={editing} onSubmit={saveEmployee} onCancel={closeForm} />
        {toastNode}
      </div>
    );
  }

  if (view === 'profile' && selected) {
    return (
      <>
        <EmployeeProfile
          employee={selected}
          payrollEntry={selectedPayroll}
          onBack={closeProfile}
          onEdit={() => openEdit(selected)}
          onDelete={() => setDeleteTarget(selected)}
        />
        {deleteDialog}
        {toastNode}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Funcionários"
        description="Consulte, edite e gerencie o quadro de colaboradores da empresa."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Exportar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo funcionário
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
              placeholder="Buscar por nome, e-mail ou cargo…"
              aria-label="Buscar funcionários"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
            aria-label="Filtrar por departamento"
            placeholder="Todos os departamentos"
            options={departments.map((department) => ({ value: department.name, label: department.name }))}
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
            {employees.length} {employees.length === 1 ? 'funcionário' : 'funcionários'}
          </span>
        </div>

        {visibleEmployees.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de funcionários">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Nome</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Departamento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cargo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Salário base</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Admissão</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEmployees.map((employee) => (
                    <tr
                      key={employee.id}
                      onClick={() => openProfile(employee)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openProfile(employee);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`Abrir ficha de ${employee.name}`}
                      className="cursor-pointer border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft focus-visible:bg-ds-brand-soft focus-visible:outline-none"
                    >
                      <td className="px-5 py-2.5">
                        <div className="flex min-w-[200px] items-center gap-2.5">
                          <DsAvatar name={employee.name} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-ds-label font-semibold text-ds-ink">{employee.name}</p>
                            <p className="truncate text-ds-xs text-ds-muted">{employee.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-ds-label">{employee.department}</td>
                      <td className="px-5 py-2.5 text-ds-label">{employee.role}</td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-label text-ds-body tabular-nums">
                        {formatMoney(employee.salary)}
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={employee.status === 'Ativo' ? 'success' : 'warning'} dot>
                          {employee.status}
                        </DsBadge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {formatDateShort(employee.joinDate)}
                      </td>
                      <td className="px-5 py-2.5">
                        <div
                          className="flex items-center justify-end gap-1"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEdit(employee)}
                            aria-label={`Editar ${employee.name}`}
                            title="Editar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(employee)}
                            aria-label={`Eliminar ${employee.name}`}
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
                Mostrando 1–{visibleEmployees.length} de {visibleEmployees.length}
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
              <Users className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum funcionário encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo funcionário.</p>
            <DsButton variant="secondary" className="mt-2" onClick={clearFilters}>
              Limpar filtros
            </DsButton>
          </div>
        )}
      </DsCard>

      {deleteDialog}

      {toastNode}
    </div>
  );
}
