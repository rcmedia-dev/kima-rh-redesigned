import { AppwriteException, Permission, Query, Role } from 'appwrite';
import type { Employee, PayrollEntry } from '../../mockData';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, APPWRITE_TENANT_ID, databases } from './client';

const DB = APPWRITE_DATABASE_ID;
const TENANT = APPWRITE_TENANT_ID;

const documentPermissions = [
  Permission.read(Role.team(TENANT)),
  Permission.update(Role.team(TENANT)),
  Permission.delete(Role.team(TENANT)),
];

const nowIso = () => new Date().toISOString();

const dateOnly = (value?: string | null) => (value ? value.slice(0, 10) : '');
const fullDate = (value: string) =>
  value.includes('T') ? value : `${value || new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;

type RemoteDocument = Record<string, unknown> & {
  $id: string;
  $updatedAt?: string;
  deletedAt?: string | null;
  clientUpdatedAt?: string | null;
};

export interface RemoteSnapshot {
  employees: Employee[];
  payroll: PayrollEntry[];
}

export interface RemoteChange {
  id: string;
  deletedAt: string | null;
  clientUpdatedAt: string;
  employee?: Employee;
  payroll?: PayrollEntry;
}

const toEmployee = (doc: RemoteDocument): Employee => ({
  id: doc.$id,
  employeeNumber: String(doc.employeeNumber ?? ''),
  nif: String(doc.nif ?? ''),
  name: String(doc.name ?? ''),
  email: String(doc.email ?? ''),
  phone: String(doc.phone ?? ''),
  location: String(doc.location ?? ''),
  department: String(doc.department ?? ''),
  role: String(doc.role ?? ''),
  salary: Number(doc.salary ?? 0),
  status: doc.status === 'Inativo' ? 'Inativo' : 'Ativo',
  joinDate: dateOnly(doc.joinDate as string | undefined),
  contract:
    doc.contract === 'Contrato' || doc.contract === 'Estágio' ? doc.contract : 'Efetivo',
  notes: String(doc.notes ?? ''),
});

const toPayroll = (doc: RemoteDocument): PayrollEntry => ({
  id: doc.$id,
  employeeId: String(doc.employeeId ?? ''),
  period: String(doc.period ?? new Date().toISOString().slice(0, 7)),
  employee: String(doc.employee ?? ''),
  role: String(doc.role ?? ''),
  department: String(doc.department ?? ''),
  salary: Number(doc.salary ?? 0),
  allowances: Number(doc.allowances ?? 0),
  deductions: Number(doc.deductions ?? 0),
  overtime: Number(doc.overtime ?? 0),
  absenceDeductions: Number(doc.absenceDeductions ?? 0),
  status: (() => {
    switch (doc.status) {
      case 'Pago':
      case 'Fechado':
      case 'Aprovado':
      case 'Em revisão':
        return doc.status;
      case 'Processado':
        return 'Em revisão';
      default:
        return 'Rascunho';
    }
  })(),
  notes: String(doc.notes ?? ''),
  approvedAt: typeof doc.approvedAt === 'string' ? doc.approvedAt : undefined,
  paidAt: typeof doc.paidAt === 'string' && doc.paidAt ? doc.paidAt : undefined,
  lockedAt: typeof doc.lockedAt === 'string' && doc.lockedAt ? doc.lockedAt : undefined,
});

const employeeData = (employee: Employee) => ({
  tenantId: TENANT,
  employeeNumber: employee.employeeNumber,
  nif: employee.nif,
  name: employee.name,
  email: employee.email,
  phone: employee.phone,
  location: employee.location,
  department: employee.department,
  role: employee.role,
  salary: employee.salary,
  status: employee.status,
  joinDate: fullDate(employee.joinDate),
  contract: employee.contract,
  notes: employee.notes,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
});

const payrollData = (entry: PayrollEntry) => ({
  tenantId: TENANT,
  employeeId: entry.employeeId,
  period: entry.period,
  employee: entry.employee,
  role: entry.role,
  department: entry.department,
  salary: entry.salary,
  allowances: entry.allowances,
  deductions: entry.deductions,
  overtime: entry.overtime,
  absenceDeductions: entry.absenceDeductions,
  status: entry.status,
  notes: entry.notes,
  approvedAt: entry.approvedAt ?? null,
  paidAt: entry.paidAt ?? null,
  lockedAt: entry.lockedAt ?? null,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
});

const isNotFound = (error: unknown) =>
  error instanceof AppwriteException && error.code === 404;

/** Cria ou atualiza um documento com o ID fornecido. */
async function upsertDocument(
  collection: 'employees' | 'payroll_entries',
  id: string,
  data: Record<string, unknown>
) {
  try {
    await databases.updateDocument(DB, collection, id, data, documentPermissions);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await databases.createDocument(DB, collection, id, data, documentPermissions);
  }
}

export async function loadRemoteSnapshot(): Promise<RemoteSnapshot> {
  const queries = [
    Query.equal('tenantId', TENANT),
    Query.orderDesc('clientUpdatedAt'),
    Query.limit(500),
  ];

  const [employees, payroll] = await Promise.all([
    databases.listDocuments(DB, 'employees', queries),
    databases.listDocuments(DB, 'payroll_entries', queries),
  ]);

  const employeeDocs = employees.documents as unknown as RemoteDocument[];
  const payrollDocs = payroll.documents as unknown as RemoteDocument[];

  return {
    employees: employeeDocs.filter((doc) => !doc.deletedAt).map(toEmployee),
    payroll: payrollDocs.filter((doc) => !doc.deletedAt).map(toPayroll),
  };
}

export async function pushEmployee(employee: Employee) {
  await upsertDocument('employees', employee.id, employeeData(employee));
}

export async function pushPayrollEntry(entry: PayrollEntry) {
  await upsertDocument('payroll_entries', entry.id, payrollData(entry));
}

export async function softDeleteRemote(
  collection: 'employees' | 'payroll_entries',
  id: string
) {
  try {
    await databases.updateDocument(
      DB,
      collection,
      id,
      { deletedAt: nowIso(), clientUpdatedAt: nowIso(), originDevice: getDeviceId() },
      documentPermissions
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Alterações remotas desde o cursor (ou todas, quando `since` é null). */
export async function pullChanges(
  collection: 'employees' | 'payroll_entries',
  since: string | null
): Promise<RemoteChange[]> {
  const queries = [
    Query.equal('tenantId', TENANT),
    Query.orderAsc('clientUpdatedAt'),
    Query.limit(200),
  ];

  if (since) {
    queries.push(Query.greaterThan('clientUpdatedAt', since));
  }

  const response = await databases.listDocuments(DB, collection, queries);
  const docs = response.documents as unknown as RemoteDocument[];

  return docs.map((doc) => ({
    id: doc.$id,
    deletedAt: (doc.deletedAt as string | null | undefined) ?? null,
    clientUpdatedAt:
      (doc.clientUpdatedAt as string | undefined) ?? doc.$updatedAt ?? new Date().toISOString(),
    ...(collection === 'employees' ? { employee: toEmployee(doc) } : { payroll: toPayroll(doc) }),
  }));
}
