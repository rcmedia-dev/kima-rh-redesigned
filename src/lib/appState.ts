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
  type PunchImport,
} from '../mockData';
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
  Role,
  Shift,
  ShiftAssignment,
} from '../mockData';
import { createDefaultPayrollRulesConfig } from './payroll/defaults';
import type { PayrollRulesConfig } from './payroll/types';

/**
 * Estado completo do domínio em memória.
 *
 * Não há persistência local: a fonte de verdade é o Supabase. O estado
 * nasce vazio (ou, só no tenant de demonstração, semeado em memória) e os
 * hooks `useRemote*` hidratam-no a partir da BD e publicam as alterações.
 */
export const APP_STATE_VERSION = 1;

/** Dados legais da empresa, usados para arrancar um tenant novo. */
export interface AppCompany {
  name: string;
  nif: string;
  email: string;
}

export interface AppState {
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
  /** Importações do ficheiro do relógio de ponto. */
  punchImports: PunchImport[];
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
export function seedAppState(): AppState {
  return {
    version: APP_STATE_VERSION,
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
    punchImports: [],
  };
}

/**
 * Estado de uma empresa nova: sem funcionários, folha ou histórico.
 * As configurações arrancam com os dados do registo; os hooks
 * `useRemote*` substituem/puxam o resto a partir do Supabase.
 */
export function emptyAppState(company?: AppCompany): AppState {
  return {
    version: APP_STATE_VERSION,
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
    punchImports: [],
  };
}
