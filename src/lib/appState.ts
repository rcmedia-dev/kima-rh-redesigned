import { COMPANY_WIDE_DEPARTMENT, DEFAULT_SETTINGS, shiftDefaults } from '../mockData';
import type { PunchImport } from '../mockData';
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
 * Não há persistência local nem dados de demonstração: a fonte de verdade
 * é o Supabase. O estado nasce vazio e os hooks `useRemote*` hidratam-no a
 * partir da BD e publicam as alterações.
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
