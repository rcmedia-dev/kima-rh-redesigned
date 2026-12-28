import { DEFAULT_SETTINGS } from '../../mockData';
import type { CompanySettings, Department, Role } from '../../mockData';
import { getDeviceId } from '../device';
import {
  getDocument,
  listDocuments,
  softDeleteDocument,
  upsertDocument,
} from './db';
import { getRemoteTenant } from './tenantContext';

const SETTINGS_COLLECTION = 'company_settings';

const nowIso = () => new Date().toISOString();

type RemoteDocument = Record<string, unknown> & {
  $id: string;
  $updatedAt?: string;
  deletedAt?: string | null;
};

const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const statusOf = (value: unknown): 'Ativo' | 'Inativo' =>
  value === 'Inativo' ? 'Inativo' : 'Ativo';

const toDepartment = (doc: RemoteDocument): Department => ({
  id: doc.$id,
  name: str(doc.name),
  manager: str(doc.manager),
  // Contagens exibidas são derivadas dos funcionários/cargos locais.
  employees: 0,
  roles: 0,
  budget: num(doc.budget),
  status: statusOf(doc.status),
  description: str(doc.description),
});

const toRole = (doc: RemoteDocument): Role => ({
  id: doc.$id,
  name: str(doc.name),
  department: str(doc.department),
  level: doc.level === 'Júnior' || doc.level === 'Sénior' ? doc.level : 'Pleno',
  employees: 0,
  status: statusOf(doc.status),
  salary: num(doc.salary),
  description: str(doc.description),
});

const departmentData = (department: Department) => ({
  tenantId: getRemoteTenant(),
  name: department.name,
  manager: department.manager,
  budget: department.budget,
  status: department.status,
  description: department.description,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

const roleData = (role: Role) => ({
  tenantId: getRemoteTenant(),
  name: role.name,
  department: role.department,
  level: role.level,
  salary: role.salary,
  status: role.status,
  description: role.description,
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

async function listCollection<T>(
  collection: 'departments' | 'roles',
  map: (doc: RemoteDocument) => T
): Promise<T[]> {
  const docs = await listDocuments(collection, {
    orderBy: 'clientUpdatedAt',
    ascending: true,
    limit: 500,
  });
  return docs.filter((doc) => !doc.deletedAt).map(map);
}

/** Normaliza/configurações recebidas para o esquema atual, sem perder valores. */
function normalizeSettings(value: unknown): CompanySettings | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Record<string, unknown>;

  return {
    ...DEFAULT_SETTINGS,
    name: str(parsed.name, DEFAULT_SETTINGS.name) || DEFAULT_SETTINGS.name,
    nif: str(parsed.nif),
    sector: str(parsed.sector, DEFAULT_SETTINGS.sector),
    size: str(parsed.size, DEFAULT_SETTINGS.size),
    address: str(parsed.address),
    city: str(parsed.city),
    country: str(parsed.country),
    email: str(parsed.email),
    phone: str(parsed.phone),
    currency: str(parsed.currency, DEFAULT_SETTINGS.currency),
    timezone: str(parsed.timezone, DEFAULT_SETTINGS.timezone),
    locale: str(parsed.locale, DEFAULT_SETTINGS.locale),
    logoUrl: str(parsed.logoUrl),
    vacationDaysPerYear: num(
      parsed.vacationDaysPerYear,
      DEFAULT_SETTINGS.vacationDaysPerYear
    ),
    attendancePointEnabled: parsed.attendancePointEnabled !== false,
    attendanceMethod: parsed.attendanceMethod === 'Biométrico' ? 'Biométrico' : 'QR Code',
    attendanceQrValiditySeconds: Math.max(
      15,
      num(parsed.attendanceQrValiditySeconds, DEFAULT_SETTINGS.attendanceQrValiditySeconds)
    ),
    attendanceAutoDeductions: parsed.attendanceAutoDeductions !== false,
  };
}

function parseSettingsJson(raw: unknown): CompanySettings | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export interface RemoteOrganization {
  departments: Department[];
  roles: Role[];
  settings: CompanySettings | null;
}

/** Carrega departamentos, cargos e configurações partilhados. */
export async function loadRemoteOrganization(): Promise<RemoteOrganization> {
  const [departments, roles] = await Promise.all([
    listCollection('departments', toDepartment),
    listCollection('roles', toRole),
  ]);

  let settings: CompanySettings | null = null;
  try {
    const doc = await getDocument(SETTINGS_COLLECTION, getRemoteTenant());
    settings = parseSettingsJson(doc?.data);
  } catch {
    // Documento ainda nao criado ou sem permissao: arranca sem configuracoes remotas.
  }

  return { departments, roles, settings };
}

export async function pushDepartment(department: Department): Promise<void> {
  await upsertDocument('departments', department.id, departmentData(department));
}

export async function pushRole(role: Role): Promise<void> {
  await upsertDocument('roles', role.id, roleData(role));
}

export async function softDeleteOrganization(
  collection: 'departments' | 'roles',
  id: string
): Promise<void> {
  await softDeleteDocument(collection, id);
}

/** Publica as configurações da empresa (cria o documento se faltar). */
export async function pushCompanySettings(settings: CompanySettings): Promise<void> {
  const data = {
    tenantId: getRemoteTenant(),
    data: JSON.stringify(settings),
    version: 1,
    clientUpdatedAt: nowIso(),
    originDevice: getDeviceId(),
    deletedAt: null,
  };
  await upsertDocument(SETTINGS_COLLECTION, getRemoteTenant(), data);
}
