import {
  COMPANY_WIDE_DEPARTMENT,
  CURRENT_PERIOD,
  DEFAULT_SETTINGS,
  MOCK_ATTENDANCE,
  MOCK_CIRCULARS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_EVENTS,
  MOCK_LEAVE_REQUESTS,
  MOCK_PAYROLL,
  MOCK_ROLES,
  MOCK_SHIFTS,
  shiftDefaults,
} from '../../mockData';
import type {
  ActivityEntry,
  AttendanceRecord,
  CalendarEvent,
  Circular,
  CompanySettings,
  Department,
  Employee,
  LeaveRequest,
  PayrollEntry,
  PayrollStatus,
  Role,
  Shift,
  ShiftAssignment,
} from '../../mockData';
import { countDays, workingDaysBetween } from '../dates';
import { createDefaultPayrollRulesConfig } from '../payroll/defaults';
import type { PayrollRulesConfig } from '../payroll/types';
import { getActiveTenant, LEGACY_SNAPSHOT_KEY, snapshotKeyFor } from '../tenant';

/**
 * Snapshot completo do domínio.
 *
 * É a fonte de verdade da UI. No web é persistido em localStorage; no desktop
 * é persistido em localStorage e espelhado no SQLite (funcionários e folha).
 * A versão permite migrar snapshots de esquemas antigos sem perder dados.
 */
export const SNAPSHOT_VERSION = 9;
/** Versões antigas aceites e migradas para o esquema actual. */
const SUPPORTED_VERSIONS = [4, 5, 6, 7, 8, 9] as const;

/** Dados legais da empresa, usados para arrancar um tenant novo. */
export interface SnapshotCompany {
  name: string;
  nif: string;
  email: string;
}

/** Marca do tenant que adotou o snapshot antigo (formato de conta única). */
const LEGACY_OWNER_KEY = 'kima-rh-snapshot-owner';

export interface DomainSnapshot {
  version: number;
  employees: Employee[];
  payroll: PayrollEntry[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  events: CalendarEvent[];
  circulars: Circular[];
  departments: Department[];
  roles: Role[];
  settings: CompanySettings;
  activity: ActivityEntry[];
  /** Versões e excepções do motor salarial (IRT/INSS/atrasos/faltas). */
  payrollRules: PayrollRulesConfig;
}

const seedActivity = (): ActivityEntry[] => [
  {
    id: 'seed-activity-1',
    at: '2026-11-19T16:30:00.000Z',
    actor: 'Aline Costa',
    message: 'aprovou a licença Médica de Maria Santos.',
    kind: 'leave',
  },
  {
    id: 'seed-activity-2',
    at: '2026-11-10T09:00:00.000Z',
    actor: 'Aline Costa',
    message: 'aprovou as férias de Aline Costa.',
    kind: 'leave',
  },
  {
    id: 'seed-activity-3',
    at: '2026-09-25T10:00:00.000Z',
    actor: 'Aline Costa',
    message: 'registou a licença de maternidade de Diana Lima.',
    kind: 'leave',
  },
];

/**
 * Escala normal da empresa: horário de referência 08:00–17:00, pausa de 60
 * minutos e tolerância de 15. Fica activa e abrange toda a empresa, podendo
 * ser editada como qualquer outra escala.
 */
function defaultCompanyShift(): Shift {
  return {
    id: 'shift-company-default',
    name: 'Escala Normal',
    shift: 'Manhã',
    days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    department: COMPANY_WIDE_DEPARTMENT,
    ...shiftDefaults('Manhã'),
    requiredHeadcount: 1,
    employeeIds: [],
    employees: 0,
    status: 'Ativa',
    notes: 'Horário padrão da empresa. Editável.',
  };
}

/** Dados iniciais do modo de demonstração (sem contas criadas). */
export function seedSnapshot(): DomainSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    employees: MOCK_EMPLOYEES.map((employee) => ({ ...employee })),
    payroll: MOCK_PAYROLL.map((entry) => ({
      ...entry,
      period: entry.period || CURRENT_PERIOD,
    })),
    attendance: MOCK_ATTENDANCE.map((record) => ({ ...record })),
    leaveRequests: MOCK_LEAVE_REQUESTS.map((request) => ({ ...request })),
    shifts: [
      defaultCompanyShift(),
      ...MOCK_SHIFTS.map((shift) => ({ ...shift, employeeIds: [...shift.employeeIds] })),
    ],
    shiftAssignments: [],
    events: MOCK_EVENTS.map((event) => ({ ...event, participantIds: [...event.participantIds] })),
    circulars: MOCK_CIRCULARS.map((circular) => ({
      ...circular,
      audienceDepartments: [...circular.audienceDepartments],
      audienceEmployeeIds: [...circular.audienceEmployeeIds],
    })),
    departments: MOCK_DEPARTMENTS.map((department) => ({ ...department })),
    roles: MOCK_ROLES.map((role) => ({ ...role })),
    settings: { ...DEFAULT_SETTINGS },
    activity: seedActivity(),
    payrollRules: createDefaultPayrollRulesConfig(),
  };
}

/**
 * Snapshot de uma empresa nova: sem funcionários, folha ou histórico de
 * outra empresa. As configurações arrancam com os dados do registo.
 */
export function emptySnapshot(company?: SnapshotCompany): DomainSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    employees: [],
    payroll: [],
    attendance: [],
    leaveRequests: [],
    shifts: [defaultCompanyShift()],
    shiftAssignments: [],
    events: [],
    circulars: [],
    departments: [],
    roles: [],
    settings: {
      ...DEFAULT_SETTINGS,
      name: company?.name?.trim() || DEFAULT_SETTINGS.name,
      nif: company?.nif?.trim() || '',
      email: company?.email?.trim() || '',
    },
    activity: [],
    payrollRules: createDefaultPayrollRulesConfig(),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const normalizePayrollStatus = (value: unknown): PayrollStatus => {
  switch (value) {
    case 'Pago':
    case 'Fechado':
    case 'Aprovado':
    case 'Em revisão':
    case 'Rascunho':
      return value;
    case 'Processado':
      return 'Em revisão';
    default:
      return 'Rascunho';
  }
};

const normalizePayrollRules = (value: unknown): PayrollRulesConfig => {
  if (!isRecord(value) || !Array.isArray(value.versions) || !Array.isArray(value.overrides)) {
    return createDefaultPayrollRulesConfig();
  }
  const config = value as unknown as PayrollRulesConfig;
  // Acrescenta a tabela de 2027 às contas criadas antes dela existir,
  // sem alterar versões já guardadas (folhas antigas ficam intactas).
  const has2027 = config.versions.some(
    (version) => version.effectiveFrom >= '2027-01' && version.id.includes('2027')
  );
  if (!has2027) {
    const defaults = createDefaultPayrollRulesConfig();
    const version2027 = defaults.versions.find((version) => version.effectiveFrom === '2027-01');
    if (version2027) {
      const maxVersion = Math.max(0, ...config.versions.map((v) => Number(v.version) || 0));
      if (version2027.version <= maxVersion) {
        version2027.version = maxVersion + 1;
      }
      config.versions = [...config.versions, version2027];
    }
  }
  return config;
};

/**
 * Migra snapshots antigos (v4) e normaliza os atuais (v5), preenchendo os
 * campos introduzidos na Fase 1 sem descartar nada do que o utilizador criou.
 */
function normalizeSnapshot(parsed: Record<string, unknown>): DomainSnapshot | null {
  const requiredArrays = [
    'employees',
    'payroll',
    'attendance',
    'leaveRequests',
    'shifts',
    'events',
    'departments',
    'roles',
    'activity',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(parsed[key])) return null;
  }

  if (!isRecord(parsed.settings)) return null;

  const REMOVED_EMPLOYEE_FIELDS = [
    'location', 'workVisaNumber', 'workVisaExpiresAt', 'province', 'municipality',
    'educationCourse', 'educationInstitution', 'educationCompletionYear', 'profession',
    'emergencyContactName', 'dependents',
  ] as const;
  const employees = (parsed.employees as Record<string, unknown>[]).map((employee, index) => {
    const cleaned: Record<string, unknown> = { ...(employee as Record<string, unknown>) };
    for (const field of REMOVED_EMPLOYEE_FIELDS) delete cleaned[field];
    return {
      ...(cleaned as unknown as Employee),
      employeeNumber: asString(employee.employeeNumber, `RH-${String(index + 1).padStart(4, '0')}`),
      nif: asString(employee.nif),
    };
  });

  const payroll = (parsed.payroll as Record<string, unknown>[]).map((entry) => ({
    ...(entry as unknown as PayrollEntry),
    period: asString(entry.period, CURRENT_PERIOD) || CURRENT_PERIOD,
    overtime: asNumber(entry.overtime),
    absenceDeductions: asNumber(entry.absenceDeductions),
    status: normalizePayrollStatus(entry.status),
  }));

  const shifts = (parsed.shifts as Record<string, unknown>[]).map((shift) => {
    const kind = (shift.shift === 'Tarde' || shift.shift === 'Noite' ? shift.shift : 'Manhã') as
      | 'Manhã'
      | 'Tarde'
      | 'Noite';

    return {
      ...shiftDefaults(kind),
      ...(shift as unknown as Shift),
      requiredHeadcount: asNumber(
        shift.requiredHeadcount,
        Array.isArray(shift.employeeIds) ? shift.employeeIds.length : 0
      ),
    };
  });

  const leaveRequests = (parsed.leaveRequests as Record<string, unknown>[]).map((request) => {
    const startDate = asString(request.startDate);
    const endDate = asString(request.endDate);

    return {
      ...(request as unknown as LeaveRequest),
      days: asNumber(request.days, countDays(startDate, endDate) ?? 0),
      workingDays: asNumber(request.workingDays, workingDaysBetween(startDate, endDate)),
      attachmentName: asString(request.attachmentName),
    };
  });

  const shiftAssignments = Array.isArray(parsed.shiftAssignments)
    ? (parsed.shiftAssignments as ShiftAssignment[])
    : [];

  const circulars = Array.isArray(parsed.circulars)
    ? (parsed.circulars as Circular[])
    : [];

  return {
    version: SNAPSHOT_VERSION,
    employees,
    payroll,
    attendance: parsed.attendance as AttendanceRecord[],
    leaveRequests,
    shifts,
    shiftAssignments,
    events: parsed.events as CalendarEvent[],
    circulars,
    departments: parsed.departments as Department[],
    roles: parsed.roles as Role[],
    settings: {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings as unknown as CompanySettings),
      // Snapshots antigos guardavam o logótipo como data URL em `logoDataUrl`.
      logoUrl: asString(parsed.settings.logoUrl) || asString(parsed.settings.logoDataUrl),
      vacationDaysPerYear: asNumber(
        parsed.settings.vacationDaysPerYear,
        DEFAULT_SETTINGS.vacationDaysPerYear
      ),
      attendanceMethod:
        parsed.settings.attendanceMethod === 'Biométrico' ? 'Biométrico' : 'QR Code',
      attendanceQrValiditySeconds: Math.max(
        15,
        asNumber(
          parsed.settings.attendanceQrValiditySeconds,
          DEFAULT_SETTINGS.attendanceQrValiditySeconds
        )
      ),
      attendanceAutoDeductions: parsed.settings.attendanceAutoDeductions !== false,
    },
    activity: parsed.activity as ActivityEntry[],
    payrollRules: normalizePayrollRules(parsed.payrollRules),
  };
}

/**
 * Migra o snapshot do formato antigo (uma empresa por dispositivo) para o
 * tenant que iniciar sessão primeiro. O marcador garante que os dados nunca
 * são copiados para uma segunda empresa.
 */
function adoptLegacySnapshot(tenantId: string): string | null {
  try {
    if (window.localStorage.getItem(LEGACY_OWNER_KEY)) return null;

    const legacy = window.localStorage.getItem(LEGACY_SNAPSHOT_KEY);
    if (!legacy) return null;

    window.localStorage.setItem(snapshotKeyFor(tenantId), legacy);
    window.localStorage.setItem(LEGACY_OWNER_KEY, tenantId);
    window.localStorage.removeItem(LEGACY_SNAPSHOT_KEY);
    return legacy;
  } catch {
    return null;
  }
}

/**
 * Lê o snapshot da empresa indicada (por omissão, a empresa ativa).
 * Devolve null se ainda não existir ou for ilegível.
 */
export function readSnapshot(tenantId: string = getActiveTenant()): DomainSnapshot | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw =
      window.localStorage.getItem(snapshotKeyFor(tenantId)) ?? adoptLegacySnapshot(tenantId);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (
      typeof parsed.version !== 'number' ||
      !SUPPORTED_VERSIONS.includes(parsed.version as (typeof SUPPORTED_VERSIONS)[number])
    )
      return null;

    return normalizeSnapshot(parsed);
  } catch (error) {
    console.error('[Kima RH] snapshot inválido; a arrancar sem dados guardados.', error);
    return null;
  }
}

/** Persiste o snapshot da empresa. Falhas de quota não devem derrubar a app. */
export function writeSnapshot(
  snapshot: DomainSnapshot,
  tenantId: string = getActiveTenant()
): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(snapshotKeyFor(tenantId), JSON.stringify(snapshot));
  } catch (error) {
    console.error('[Kima RH] não foi possível guardar os dados localmente.', error);
  }
}

/** Remove o snapshot da empresa (usado apenas em ações explícitas de reposição). */
export function clearSnapshot(tenantId: string = getActiveTenant()): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(snapshotKeyFor(tenantId));
}