import type { Employee, NamedAmount, PayrollEntry } from '../../mockData';
import { CURRENT_PERIOD, normalizePayrollStatus } from '../../mockData';
import type { PayrollCalculationResult } from '../payroll/types';
import { newId } from '../id';
import { getActiveTenant } from '../tenant';
import { getDatabase, isDesktop } from './client';

const nowIso = () => new Date().toISOString();

const logError = (context: string) => (error: unknown) => {
  console.error(`[Kima RH] ${context}`, error);
};

// ── Mapeamento linha ⇄ modelo ────────────────────────────────────────────────
interface EmployeeRow {
  id: string;
  employee_number: string | null;
  nif: string | null;
  name: string;
  email: string;
  phone: string;
  allowance: number | null;
  bonus: number | null;
  extra_allowances: string | null;
  department: string;
  role: string;
  salary: number;
  status: Employee['status'];
  join_date: string;
  contract: Employee['contract'];
  notes: string;
}

interface PayrollRow {
  id: string;
  employee_id: string;
  period: string | null;
  employee: string;
  role: string;
  department: string;
  salary: number;
  allowances: number;
  deductions: number;
  overtime: number | null;
  absence_deductions: number | null;
  status: PayrollEntry['status'];
  notes: string;
  approved_at: string | null;
  paid_at: string | null;
  locked_at: string | null;
  calculation_json: string | null;
}

const parseNamedAmounts = (raw: string | null): NamedAmount[] | undefined => {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as NamedAmount[];
    if (!Array.isArray(parsed)) return undefined;
    const items = parsed.filter((item) => item && typeof item.label === 'string' && item.label.trim());
    return items.length ? items : undefined;
  } catch {
    return undefined;
  }
};

const toEmployee = (row: EmployeeRow): Employee => ({
  id: row.id,
  employeeNumber: row.employee_number ?? '',
  nif: row.nif ?? '',
  name: row.name,
  email: row.email,
  phone: row.phone,
  allowance: row.allowance ?? undefined,
  bonus: row.bonus ?? undefined,
  extraAllowances: parseNamedAmounts(row.extra_allowances),
  department: row.department,
  role: row.role,
  salary: row.salary,
  status: row.status,
  joinDate: row.join_date,
  contract: row.contract,
  notes: row.notes,
});

const parseCalculation = (raw: string | null): PayrollCalculationResult | undefined => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as PayrollCalculationResult;
  } catch (error) {
    console.error('[Kima RH] cálculo salarial inválido na base local.', error);
    return undefined;
  }
};

const toPayrollEntry = (row: PayrollRow): PayrollEntry => ({
  id: row.id,
  employeeId: row.employee_id,
  period: row.period ?? CURRENT_PERIOD,
  employee: row.employee,
  role: row.role,
  department: row.department,
  salary: row.salary,
  allowances: row.allowances,
  deductions: row.deductions,
  overtime: row.overtime ?? 0,
  absenceDeductions: row.absence_deductions ?? 0,
  status: normalizePayrollStatus(row.status),
  notes: row.notes,
  approvedAt: row.approved_at ?? undefined,
  paidAt: row.paid_at ?? undefined,
  lockedAt: row.locked_at ?? undefined,
  calculation: parseCalculation(row.calculation_json),
});

// ── Leitura ──────────────────────────────────────────────────────────────────
export interface LocalSnapshot {
  employees: Employee[];
  payroll: PayrollEntry[];
}

export async function loadLocalSnapshot(): Promise<LocalSnapshot> {
  const db = await getDatabase();

  const employees = await db.select<EmployeeRow[]>(
    'SELECT * FROM employees WHERE tenant_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC',
    [getActiveTenant()]
  );

  const payroll = await db.select<PayrollRow[]>(
    'SELECT * FROM payroll_entries WHERE tenant_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC',
    [getActiveTenant()]
  );

  return {
    employees: employees.map(toEmployee),
    payroll: payroll.map(toPayrollEntry),
  };
}

// ── Outbox ───────────────────────────────────────────────────────────────────
async function enqueue(
  entity: 'employee' | 'payroll_entry',
  entityId: string,
  op: 'upsert' | 'delete',
  payload: unknown
) {
  const db = await getDatabase();
  await db.execute(
    `INSERT INTO outbox (client_change_id, tenant_id, entity, entity_id, op, payload, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (tenant_id, entity, entity_id, op)
     DO UPDATE SET
       payload = excluded.payload,
       created_at = excluded.created_at,
       client_change_id = excluded.client_change_id,
       attempts = 0,
       last_error = NULL`,
    [newId(), getActiveTenant(), entity, entityId, op, JSON.stringify(payload), nowIso()]
  );
}

// ── Escrita ──────────────────────────────────────────────────────────────────
interface WriteOptions {
  /** false = não enfileira para sincronização (usado no seed inicial). */
  queue?: boolean;
}

export async function upsertEmployee(employee: Employee, { queue = true }: WriteOptions = {}) {
  if (!isDesktop()) return;
  const db = await getDatabase();
  const now = nowIso();

  await db.execute(
    `INSERT INTO employees
       (id, tenant_id, employee_number, nif, name, email, phone, allowance, bonus, extra_allowances, department, role, salary, status, join_date, contract, notes, created_at, updated_at, version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, 1)
     ON CONFLICT (id) DO UPDATE SET
       employee_number = excluded.employee_number,
       nif = excluded.nif,
       name = excluded.name,
       email = excluded.email,
       phone = excluded.phone,
       allowance = excluded.allowance,
       bonus = excluded.bonus,
       extra_allowances = excluded.extra_allowances,
       department = excluded.department,
       role = excluded.role,
       salary = excluded.salary,
       status = excluded.status,
       join_date = excluded.join_date,
       contract = excluded.contract,
       notes = excluded.notes,
       updated_at = excluded.updated_at,
       deleted_at = NULL,
       version = employees.version + 1`,
    [
      employee.id,
      getActiveTenant(),
      employee.employeeNumber,
      employee.nif,
      employee.name,
      employee.email,
      employee.phone,
      employee.allowance ?? null,
      employee.bonus ?? null,
      employee.extraAllowances?.length ? JSON.stringify(employee.extraAllowances) : null,
      employee.department,
      employee.role,
      employee.salary,
      employee.status,
      employee.joinDate,
      employee.contract,
      employee.notes,
      now,
      now,
    ]
  );

  if (queue) await enqueue('employee', employee.id, 'upsert', employee);
}

export async function upsertPayrollEntry(entry: PayrollEntry, { queue = true }: WriteOptions = {}) {
  if (!isDesktop()) return;
  const db = await getDatabase();
  const now = nowIso();

  await db.execute(
    `INSERT INTO payroll_entries
       (id, tenant_id, employee_id, period, employee, role, department, salary, allowances, deductions, overtime, absence_deductions, status, notes, approved_at, paid_at, locked_at, calculation_json, created_at, updated_at, version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 1)
     ON CONFLICT (id) DO UPDATE SET
       employee_id = excluded.employee_id,
       period = excluded.period,
       employee = excluded.employee,
       role = excluded.role,
       department = excluded.department,
       salary = excluded.salary,
       allowances = excluded.allowances,
       deductions = excluded.deductions,
       overtime = excluded.overtime,
       absence_deductions = excluded.absence_deductions,
       status = excluded.status,
       notes = excluded.notes,
       approved_at = excluded.approved_at,
       paid_at = excluded.paid_at,
       locked_at = excluded.locked_at,
       calculation_json = excluded.calculation_json,
       updated_at = excluded.updated_at,
       deleted_at = NULL,
       version = payroll_entries.version + 1`,
    [
      entry.id,
      getActiveTenant(),
      entry.employeeId,
      entry.period,
      entry.employee,
      entry.role,
      entry.department,
      entry.salary,
      entry.allowances,
      entry.deductions,
      entry.overtime,
      entry.absenceDeductions,
      entry.status,
      entry.notes,
      entry.approvedAt ?? null,
      entry.paidAt ?? null,
      entry.lockedAt ?? null,
      entry.calculation ? JSON.stringify(entry.calculation) : null,
      now,
      now,
    ]
  );

  if (queue) await enqueue('payroll_entry', entry.id, 'upsert', entry);
}

export async function softDeletePayrollEntry(id: string, { queue = true }: WriteOptions = {}) {
  if (!isDesktop()) return;
  const db = await getDatabase();
  const now = nowIso();

  await db.execute(
    'UPDATE payroll_entries SET deleted_at = $1, updated_at = $1, version = version + 1 WHERE id = $2',
    [now, id]
  );

  if (queue) await enqueue('payroll_entry', id, 'delete', { id });
}

export async function softDeleteEmployee(id: string) {
  if (!isDesktop()) return;
  const db = await getDatabase();
  const now = nowIso();

  await db.execute(
    'UPDATE employees SET deleted_at = $1, updated_at = $1, version = version + 1 WHERE id = $2',
    [now, id]
  );
  await enqueue('employee', id, 'delete', { id });

  const entries = await db.select<{ id: string }[]>(
    'SELECT id FROM payroll_entries WHERE employee_id = $1 AND deleted_at IS NULL',
    [id]
  );

  for (const entry of entries) {
    await softDeletePayrollEntry(entry.id);
  }
}

// ── Seed inicial ─────────────────────────────────────────────────────────────
export async function seedLocalData(employees: Employee[], payroll: PayrollEntry[]) {
  for (const employee of employees) {
    await upsertEmployee(employee, { queue: false }).catch(logError(`seed employee ${employee.id}`));
  }
  for (const entry of payroll) {
    await upsertPayrollEntry(entry, { queue: false }).catch(logError(`seed payroll ${entry.id}`));
  }
}

export { logError };
