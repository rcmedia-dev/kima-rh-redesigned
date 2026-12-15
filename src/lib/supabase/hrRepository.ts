import {
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  GENDERS,
  MARITAL_STATUSES,
  PROFESSIONAL_SITUATIONS,
} from '../../mockData';
import type { Employee, PayrollEntry } from '../../mockData';
import type { PayrollCalculationResult } from '../payroll/types';
import { getDeviceId } from '../device';
import { listChanges, listDocuments, softDeleteDocument, upsertDocument } from './db';
import { getRemoteTenant } from './tenantContext';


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

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

const optionalNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** Subsídios extras guardados como JSON na ficha. */
const optionalNamedAmounts = (value: unknown): import('../../mockData').NamedAmount[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      label: typeof item.label === 'string' ? item.label : '',
      amount: typeof item.amount === 'number' && Number.isFinite(item.amount) ? item.amount : 0,
    }))
    .filter((item) => item.label.trim());
  return items.length ? items : undefined;
};

const optionalDate = (value: unknown): string | undefined => {
  const date = dateOnly(typeof value === 'string' ? value : undefined);
  return date || undefined;
};

const optionalEnum = <T extends string>(value: unknown, options: readonly T[]): T | undefined =>
  typeof value === 'string' && options.includes(value as T) ? (value as T) : undefined;

/** Restaura o cálculo do motor guardado como JSON; ignora valores inválidos. */
const parseCalculation = (value: unknown): PayrollCalculationResult | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = JSON.parse(value) as PayrollCalculationResult;
    return parsed && typeof parsed === 'object' && Array.isArray(parsed.components)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
};

const toEmployee = (doc: RemoteDocument): Employee => ({
  id: doc.$id,
  employeeNumber: String(doc.employeeNumber ?? ''),
  nif: String(doc.nif ?? ''),
  name: String(doc.name ?? ''),
  email: String(doc.email ?? ''),
  phone: String(doc.phone ?? ''),
  department: String(doc.department ?? ''),
  role: String(doc.role ?? ''),
  salary: Number(doc.salary ?? 0),
  status: doc.status === 'Inativo' ? 'Inativo' : 'Ativo',
  joinDate: dateOnly(doc.joinDate as string | undefined),
  contract:
    doc.contract === 'Contrato' || doc.contract === 'Estágio' ? doc.contract : 'Efetivo',
  notes: String(doc.notes ?? ''),
  accountUserId: optionalString(doc.accountUserId),
  photoUrl: optionalString(doc.photoUrl),
  birthDate: optionalDate(doc.birthDate),
  gender: optionalEnum(doc.gender, GENDERS),
  maritalStatus: optionalEnum(doc.maritalStatus, MARITAL_STATUSES),
  nationality: optionalString(doc.nationality),
  birthPlace: optionalString(doc.birthPlace),
  niss: optionalString(doc.niss),
  documentType: optionalEnum(doc.documentType, DOCUMENT_TYPES),
  documentNumber: optionalString(doc.documentNumber),
  documentIssuedAt: optionalDate(doc.documentIssuedAt),
  documentExpiresAt: optionalDate(doc.documentExpiresAt),
  address: optionalString(doc.address),
  educationLevel: optionalEnum(doc.educationLevel, EDUCATION_LEVELS),
  professionalCategory: optionalString(doc.professionalCategory),
  workCenter: optionalString(doc.workCenter),
  professionalSituation: optionalEnum(doc.professionalSituation, PROFESSIONAL_SITUATIONS),
  dailyHours: optionalNumber(doc.dailyHours),
  weeklyHours: optionalNumber(doc.weeklyHours),
  contractEndDate: optionalDate(doc.contractEndDate),
  emergencyContactRelation: optionalString(doc.emergencyContactRelation),
  emergencyContactPhone: optionalString(doc.emergencyContactPhone),
  iban: optionalString(doc.iban),
  allowance: optionalNumber(doc.allowance),
  bonus: optionalNumber(doc.bonus),
  extraAllowances: optionalNamedAmounts(doc.extraAllowances),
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
  calculation: parseCalculation(doc.calculationJson),
});

const employeeData = (employee: Employee) => ({
  tenantId: getRemoteTenant(),
  employeeNumber: employee.employeeNumber,
  nif: employee.nif,
  name: employee.name,
  email: employee.email,
  phone: employee.phone,
  department: employee.department,
  role: employee.role,
  salary: employee.salary,
    allowance: employee.allowance ?? null,
    bonus: employee.bonus ?? null,
    extraAllowances: employee.extraAllowances ?? null,
  status: employee.status,
  joinDate: fullDate(employee.joinDate),
  contract: employee.contract,
  notes: employee.notes,
  photoUrl: employee.photoUrl ?? null,
  birthDate: employee.birthDate ? fullDate(employee.birthDate) : null,
  gender: employee.gender ?? null,
  maritalStatus: employee.maritalStatus ?? null,
  nationality: employee.nationality ?? null,
  birthPlace: employee.birthPlace ?? null,
  niss: employee.niss ?? null,
  documentType: employee.documentType ?? null,
  documentNumber: employee.documentNumber ?? null,
  documentIssuedAt: employee.documentIssuedAt ? fullDate(employee.documentIssuedAt) : null,
  documentExpiresAt: employee.documentExpiresAt ? fullDate(employee.documentExpiresAt) : null,
  address: employee.address ?? null,
  educationLevel: employee.educationLevel ?? null,
  professionalCategory: employee.professionalCategory ?? null,
  workCenter: employee.workCenter ?? null,
  professionalSituation: employee.professionalSituation ?? null,
  dailyHours: employee.dailyHours ?? null,
  weeklyHours: employee.weeklyHours ?? null,
  contractEndDate: employee.contractEndDate ? fullDate(employee.contractEndDate) : null,
  emergencyContactRelation: employee.emergencyContactRelation ?? null,
  emergencyContactPhone: employee.emergencyContactPhone ?? null,
  iban: employee.iban ?? null,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
});

const payrollData = (entry: PayrollEntry) => ({
  tenantId: getRemoteTenant(),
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
  calculationJson: entry.calculation ? JSON.stringify(entry.calculation) : null,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
});

export async function loadRemoteSnapshot(): Promise<RemoteSnapshot> {
  const [employeeDocs, payrollDocs] = await Promise.all([
    listDocuments('employees', { orderBy: 'clientUpdatedAt', ascending: false, limit: 500 }),
    listDocuments('payroll_entries', { orderBy: 'clientUpdatedAt', ascending: false, limit: 500 }),
  ]);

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
  await softDeleteDocument(collection, id);
}

/** Alterações remotas desde o cursor (ou todas, quando `since` é null). */
export async function pullChanges(
  collection: 'employees' | 'payroll_entries',
  since: string | null
): Promise<RemoteChange[]> {
  const docs = await listChanges(collection, since, 200);

  return docs.map((doc) => ({
    id: doc.$id,
    deletedAt: (doc.deletedAt as string | null | undefined) ?? null,
    clientUpdatedAt:
      typeof doc.clientUpdatedAt === 'string'
        ? doc.clientUpdatedAt
        : typeof doc.$updatedAt === 'string'
          ? doc.$updatedAt
          : new Date().toISOString(),
    ...(collection === 'employees' ? { employee: toEmployee(doc) } : { payroll: toPayroll(doc) }),
  }));
}
