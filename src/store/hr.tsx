import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  CURRENT_PERIOD,
  canReopenPayroll,
  employeeAllowancesTotal,
  isPayrollEditable,
  nextPayrollStatus,
  shiftDefaults,
} from '../mockData';
import type {
  ActivityEntry,
  AttendanceMethod,
  AttendanceRecord,
  CalendarEvent,
  Circular,
  CompanySettings,
  Department,
  Employee,
  LeaveRequest,
  PayrollEntry,
  PayrollStatus,
  PunchImport,
  Role,
  Shift,
  ShiftAssignment,
} from '../mockData';
import {
  countDays,
  eachDateInclusive,
  periodRange,
  weekdayLabel,
  workingDaysBetween,
} from '../lib/dates';
import { emptyAppState } from '../lib/appState';
import type { AppState, AppCompany } from '../lib/appState';
import {
  calculateEntry,
  employeeAllowanceLines,
  deepClone,
  mergeRuleValues,
  resolveRules,
  selectRulesVersion,
  validateRules,
} from '../lib/payroll';
import type {
  DeepPartial,
  PayrollRuleOverride,
  PayrollRulesConfig,
  PayrollRulesVersion,
  PayrollRuleValues,
  ResolvedRules,
} from '../lib/payroll';
import {
  pushAttendancePointSettings,
  type AttendancePointSettings,
} from '../lib/supabase/attendanceSettingsRepository';
import { pushCompanyBranding } from '../lib/supabase/companyRepository';
import { pushEmployee } from '../lib/supabase/hrRepository';
import { newId } from '../lib/id';
import {
  ALL_PERMISSIONS,
  MODULE_BY_ID,
  canEdit,
  type MemberRole,
  type ModuleId,
  type Permissions,
} from '../lib/permissions';
import {
  findShiftForEmployee,
} from '../lib/shifts';
import { useRemoteJornada } from './useRemoteJornada';
import { useRemoteCirculars } from './useRemoteCirculars';
import { useRemoteEmployees } from './useRemoteEmployees';
import { useRemoteOrganization } from './useRemoteOrganization';
import { useRemotePayrollRules } from './useRemotePayrollRules';
import { useRemoteActivity } from './useRemoteActivity';
import { circularHtmlIsEmpty, plainTextFromHtml, sanitizeCircularHtml } from '../lib/richText';

export type EmployeeDraft = Omit<Employee, 'id' | 'employeeNumber'>;
export type PayrollDraft = Omit<PayrollEntry, 'id' | 'approvedAt' | 'paidAt' | 'lockedAt'>;
export interface PayrollRulesVersionDraft {
  name: string;
  effectiveFrom: string;
  rules: PayrollRuleValues;
  justification: string;
}
export interface PayrollRuleOverrideDraft {
  scope: PayrollRuleOverride['scope'];
  target: string;
  effectiveFrom: string;
  patch: DeepPartial<PayrollRuleValues>;
  justification: string;
}
export type AttendanceDraft = Omit<AttendanceRecord, 'id'>;

export interface ImportPunchRecordInput {
  employeeId: string;
  date: string;
  entry: string;
  exit: string;
}

export interface ImportPunchInput {
  fileName: string;
  dates: string[];
  records: ImportPunchRecordInput[];
}
export type LeaveDraft = Omit<LeaveRequest, 'id' | 'decidedAt' | 'decisionNote' | 'days' | 'workingDays'>;
export type ShiftDraft = Omit<Shift, 'id' | 'employees'>;
export type EventDraft = Omit<CalendarEvent, 'id'>;
export type CircularDraft = Omit<Circular, 'id' | 'authorId' | 'authorName' | 'createdAt' | 'bodyText'> & {
  bodyText?: string;
};
export type DepartmentDraft = Omit<Department, 'id' | 'employees' | 'roles'>;
export type RoleDraft = Omit<Role, 'id' | 'employees'>;

export interface ActionResult {
  ok: boolean;
  error?: string;
  id?: string;
}

export interface GenerationResult extends ActionResult {
  created: number;
}

export interface ImportEmployeesResult extends ActionResult {
  created: number;
  updated: number;
  skipped: number;
  createdDepartments: string[];
  createdRoles: string[];
}

/** Atualização de um funcionário existente a partir da folha importada. */
export interface EmployeeImportUpdate {
  email: string;
  /** Só os campos preenchidos na folha; o resto da ficha fica intacto. */
  patch: Partial<EmployeeDraft>;
}

export interface LeaveBalance {
  entitlement: number;
  approved: number;
  pending: number;
  available: number;
}

/** Pessoa esperada num dia, a partir do template da escala e do roster. */
export interface ExpectedShift {
  employeeId: string;
  employee: string;
  department: string;
  shiftId: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  onLeave: boolean;
  hasRecord: boolean;
}

const ok = (id?: string): ActionResult => ({ ok: true, id });
const fail = (error: string): ActionResult => ({ ok: false, error });

const logError = (context: string) => (error: unknown) => {
  console.error(`[Kima RH] ${context}:`, error);
};

const actor = 'Gestor de RH';

/** Identidade ativa do utilizador, atualizada pelo HrProvider. */
let activeActor = { name: actor, id: '', role: 'owner' };
const logEntry = (
  message: string,
  kind: ActivityEntry['kind'],
  at = new Date().toISOString()
): ActivityEntry => ({
  id: newId(),
  at,
  actor: activeActor.name || actor,
  message,
  kind,
  actorId: activeActor.id || undefined,
  actorRole: activeActor.role || undefined,
});

const rangesOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  Boolean(aStart && aEnd && bStart && bEnd && aStart <= bEnd && bStart <= aEnd);

const NIF_PATTERN = /^[A-Z0-9]{9,14}$/i;
const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Telefone angolano válido: 9 dígitos a começar por 9, com ou sem +244. */
const isValidAngolanPhone = (value: string): boolean => {
  const digits = value.replace(/\D/g, '');
  const national = digits.startsWith('244') && digits.length === 12 ? digits.slice(3) : digits;
  return /^9\d{8}$/.test(national);
};

const validateContact = (draft: Pick<Employee, 'email' | 'nif' | 'phone'>): string | null => {
  const nif = draft.nif.trim();
  if (nif && !NIF_PATTERN.test(nif)) {
    return 'Indique um NIF válido (BI: 9 dígitos + sigla da província + 3 dígitos).';
  }

  const email = draft.email.trim();
  const phone = draft.phone.trim();
  const emailValid = EMAIL_PATTERN.test(email);
  const phoneValid = isValidAngolanPhone(phone);

  if (!emailValid && !phoneValid) {
    return 'Indique um e-mail válido ou um telefone angolano válido (ex.: +244 923 000 111).';
  }
  if (email && !emailValid) return 'Indique um e-mail válido.';
  if (phone && !phoneValid) {
    return 'Indique um telefone angolano válido (9 dígitos, ex.: 923 000 111).';
  }

  return null;
};

const nextEmployeeNumber = (employees: Employee[]) => {
  const highest = employees.reduce((max, employee) => {
    const match = /^(?:RH-)?(\d+)$/i.exec(employee.employeeNumber ?? '');
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return `RH-${String(highest + 1).padStart(4, '0')}`;
};

/** Datas (AAAA-MM-DD) entre start e end, inclusive. */
const eachDate = (start: string, end: string): string[] => eachDateInclusive(start, end);

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return Number.isNaN(hours) || Number.isNaN(minutes) ? null : hours * 60 + minutes;
};

/**
 * Estado "Atraso" é derivado da hora de entrada face ao início da escala
 * e à tolerância configurada (por omissão 08:00 + 10 min).
 */
const deriveAttendanceStatus = (
  status: AttendanceRecord['status'],
  entry: string,
  expectedStart = '08:00',
  toleranceMinutes = 10
): AttendanceRecord['status'] => {
  if (status !== 'Presente' && status !== 'Atraso') return status;
  if (!entry) return status;

  const entryMinutes = toMinutes(entry);
  const startMinutes = toMinutes(expectedStart);
  if (entryMinutes === null || startMinutes === null) return status;

  return entryMinutes > startMinutes + toleranceMinutes ? 'Atraso' : 'Presente';
};

const leaveNote = (request: Pick<LeaveRequest, 'type'>) => `Licença ${request.type.toLowerCase()}`;

/** Adiciona registos de "Férias" na frequência para um pedido aprovado. */
const applyApprovedLeave = (
  attendance: AttendanceRecord[],
  request: LeaveRequest
): AttendanceRecord[] => {
  const dates = eachDate(request.startDate, request.endDate);
  const existing = new Set(attendance.map((record) => `${record.employeeId}|${record.date}`));
  const additions: AttendanceRecord[] = dates
    .filter((date) => !existing.has(`${request.employeeId}|${date}`))
    .map((date) => ({
      id: newId(),
      employeeId: request.employeeId,
      employee: request.employee,
      department: request.department,
      date,
      entry: '',
      exit: '',
      status: 'Férias',
      notes: leaveNote(request),
    }));

  return additions.length > 0 ? [...additions, ...attendance] : attendance;
};

/** Remove os registos de férias gerados por um pedido (ao rejeitar/eliminar). */
const removeLeaveAttendance = (
  attendance: AttendanceRecord[],
  request: LeaveRequest
): AttendanceRecord[] => {
  const note = leaveNote(request);
  const dates = new Set(eachDate(request.startDate, request.endDate));
  return attendance.filter(
    (record) =>
      !(
        record.employeeId === request.employeeId &&
        record.status === 'Férias' &&
        record.notes === note &&
        dates.has(record.date)
      )
  );
};

interface HrContextValue {
  ready: boolean;
  /** Permissões efetivas do utilizador na sessão. */
  permissions: Permissions;
  memberRole: MemberRole;
  currentUserId: string;
  employees: Employee[];
  payroll: PayrollEntry[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  events: CalendarEvent[];
  circulars: Circular[];
  /** Contadores derivados dos funcionários/cargos (nunca guardados). */
  departments: Department[];
  roles: Role[];
  settings: CompanySettings;
  activity: ActivityEntry[];
  /** Regras salariais versionadas e excepções (IRT/INSS/atrasos/faltas). */
  payrollRules: PayrollRulesConfig;
  /** Importações do ficheiro do relógio de ponto. */
  punchImports: PunchImport[];

  addEmployee: (draft: EmployeeDraft) => ActionResult;
  /**
   * Importa funcionários em lote: valida e-mails duplicados contra a base e
   * dentro do próprio lote, cria departamentos/cargos inexistentes e um
   * lançamento de folha em rascunho por colaborador.
   */
  importEmployees: (drafts: EmployeeDraft[]) => ImportEmployeesResult;
  /**
   * Aplica à ficha os campos preenchidos na folha para funcionários que já
   * existem, sem apagar o que não veio na importação.
   */
  updateEmployeesFromImport: (updates: EmployeeImportUpdate[]) => ImportEmployeesResult;
  updateEmployee: (id: string, draft: EmployeeDraft) => ActionResult;
  deleteEmployee: (id: string) => ActionResult;

  addPayrollEntry: (draft: PayrollDraft) => ActionResult;
  updatePayrollEntry: (id: string, draft: PayrollDraft) => ActionResult;
  deletePayrollEntry: (id: string) => ActionResult;
  /** Cria rascunhos para todos os colaboradores ativos sem lançamento no período. */
  generatePayroll: (period: string) => GenerationResult;
  /** Avança o lançamento (Rascunho → Aprovado → Pago) ou reabre para edição. */
  setPayrollStatus: (id: string, status: PayrollStatus) => ActionResult;

  /** Publica uma nova versão global das regras salariais. */
  savePayrollRulesVersion: (draft: PayrollRulesVersionDraft) => ActionResult;
  /** Cria uma excepção por categoria/colaborador sobre a versão eficaz. */
  addPayrollRuleOverride: (draft: PayrollRuleOverrideDraft) => ActionResult;
  /** Remove uma excepção (mantendo-a no histórico de actividade). */
  removePayrollRuleOverride: (id: string) => ActionResult;

  addAttendance: (draft: AttendanceDraft) => ActionResult;
  updateAttendance: (id: string, draft: AttendanceDraft) => ActionResult;
  deleteAttendance: (id: string) => ActionResult;
  /** Importa marcações do ficheiro de assiduidade (actualiza dias existentes). */
  importPunchFile: (payload: ImportPunchInput) => ActionResult & { imported: number };
  /** Grava ou limpa a justificação de uma falta. */
  justifyAttendance: (employeeId: string, date: string, reason: string) => ActionResult;

  addLeave: (draft: LeaveDraft) => ActionResult;
  updateLeave: (id: string, draft: LeaveDraft) => ActionResult;
  deleteLeave: (id: string) => ActionResult;
  decideLeave: (id: string, status: LeaveRequest['status'], note: string) => ActionResult;
  /** Saldo de férias do colaborador no ano indicado (ou ano atual). */
  leaveBalance: (employeeId: string, year?: number) => LeaveBalance;

  addShift: (draft: ShiftDraft) => ActionResult;
  updateShift: (id: string, draft: ShiftDraft) => ActionResult;
  deleteShift: (id: string) => ActionResult;

  /** Roster: atribuição explícita de um colaborador a uma escala num dia. */
  addShiftAssignment: (shiftId: string, employeeId: string, date: string) => ActionResult;
  removeShiftAssignment: (id: string) => ActionResult;
  /** Pessoas esperadas num dia, a partir das escalas ativas, roster e férias aprovadas. */
  expectedRoster: (date: string) => ExpectedShift[];

  addEvent: (draft: EventDraft) => ActionResult;
  updateEvent: (id: string, draft: EventDraft) => ActionResult;
  deleteEvent: (id: string) => ActionResult;

  addCircular: (draft: CircularDraft) => ActionResult;
  updateCircular: (id: string, draft: CircularDraft) => ActionResult;
  deleteCircular: (id: string) => ActionResult;
  publishCircular: (id: string) => ActionResult;
  archiveCircular: (id: string) => ActionResult;
  togglePinCircular: (id: string) => ActionResult;

  addDepartment: (draft: DepartmentDraft) => ActionResult;
  updateDepartment: (id: string, draft: DepartmentDraft) => ActionResult;
  deleteDepartment: (id: string) => ActionResult;

  addRole: (draft: RoleDraft) => ActionResult;
  updateRole: (id: string, draft: RoleDraft) => ActionResult;
  deleteRole: (id: string) => ActionResult;

  updateSettings: (settings: CompanySettings) => ActionResult;
  /** Guarda o método de ponto e publica-o para o app do colaborador. */
  saveAttendanceSettings: (draft: {
    enabled: boolean;
    method: AttendanceMethod;
    qrValiditySeconds: number;
    autoDeductions: boolean;
  }) => ActionResult;
}

const HrContext = createContext<HrContextValue | null>(null);

interface HrProviderProps {
  children: ReactNode;
  /** Empresa ativa; cada tenant tem o seu próprio snapshot. */
  tenantId: string;
  /** Dados da empresa, usados apenas ao arrancar um tenant novo. */
  company?: AppCompany;
  /** Identidade mostrada como autora dos comunicados. */
  authorName?: string;
  authorId?: string;
  /** Permissões do utilizador (só o papel `rh` as tem limitadas). */
  permissions?: Permissions;
  memberRole?: MemberRole;
  /** ID do utilizador Supabase (para a gestão da equipa). */
  userId?: string;
}

/** Ação de escrita → módulo que a autoriza. */
const ACTION_MODULE: Partial<Record<keyof HrContextValue, ModuleId>> = {
  addEmployee: 'employees',
  importEmployees: 'employees',
  updateEmployeesFromImport: 'employees',
  updateEmployee: 'employees',
  deleteEmployee: 'employees',
  addPayrollEntry: 'payroll',
  updatePayrollEntry: 'payroll',
  deletePayrollEntry: 'payroll',
  generatePayroll: 'payroll',
  setPayrollStatus: 'payroll',
  savePayrollRulesVersion: 'payroll',
  addPayrollRuleOverride: 'payroll',
  removePayrollRuleOverride: 'payroll',
  addAttendance: 'attendance',
  updateAttendance: 'attendance',
  deleteAttendance: 'attendance',
  importPunchFile: 'attendance',
  justifyAttendance: 'attendance',
  addLeave: 'leave',
  updateLeave: 'leave',
  deleteLeave: 'leave',
  decideLeave: 'leave',
  addShift: 'shifts',
  updateShift: 'shifts',
  deleteShift: 'shifts',
  addShiftAssignment: 'shifts',
  removeShiftAssignment: 'shifts',
  addEvent: 'events',
  updateEvent: 'events',
  deleteEvent: 'events',
  addCircular: 'events',
  updateCircular: 'events',
  deleteCircular: 'events',
  publishCircular: 'events',
  archiveCircular: 'events',
  togglePinCircular: 'events',
  addDepartment: 'departments',
  updateDepartment: 'departments',
  deleteDepartment: 'departments',
  addRole: 'roles',
  updateRole: 'roles',
  deleteRole: 'roles',
  updateSettings: 'settings',
  saveAttendanceSettings: 'attendance',
};

/**
 * Bloqueia as escritas nos módulos em que o papel `rh` só pode ver.
 * O owner (e o acesso legacy sem memberRole) mantém tudo.
 */
function guardActions(
  base: HrContextValue,
  memberRole: MemberRole,
  permissions: Permissions
): HrContextValue {
  if (memberRole !== 'rh') return base;
  const out = { ...base } as Record<string, unknown>;
  const approvalsEdit = canEdit(permissions, 'approvals');
  for (const key of Object.keys(ACTION_MODULE) as Array<keyof HrContextValue>) {
    const module = ACTION_MODULE[key];
    if (!module || canEdit(permissions, module)) continue;
    // Decisões também podem ser tomadas a partir de Aprovações.
    if (approvalsEdit && (key === 'decideLeave' || key === 'setPayrollStatus')) continue;
    out[key] = () => ({
      ok: false,
      error: `Apenas leitura: não tem permissão para alterar em ${MODULE_BY_ID[module].label}.`,
    });
  }
  return out as unknown as HrContextValue;
}

export function HrProvider({
  children,
  tenantId,
  company,
  authorName = 'Equipa de RH',
  authorId = '',
  permissions = ALL_PERMISSIONS,
  memberRole = 'owner',
  userId = '',
}: HrProviderProps) {
  // Sem snapshot local: o estado nasce vazio e é hidratado a partir do
  // Supabase pelos hooks useRemote*. Não há modo local nem dados de demonstração.
  const [snapshot, setSnapshot] = useState<AppState>(() => emptyAppState(company));
  const ready = true;
  activeActor = { name: authorName, id: userId || authorId, role: memberRole };

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useRemoteEmployees({ ready, snapshot, setSnapshot });
  useRemoteOrganization({ ready, snapshot, setSnapshot, tenantId });
  useRemotePayrollRules({ ready, snapshot, setSnapshot, tenantId });
  useRemoteActivity({ ready, snapshot, setSnapshot });
  useRemoteJornada({ ready, snapshot, setSnapshot });
  useRemoteCirculars({ ready, snapshot, setSnapshot });

  const employeeById = useCallback(
    (id: string) => snapshotRef.current.employees.find((employee) => employee.id === id),
    []
  );

  /**
   * Cria um lançamento já com os descontos calculados: INSS e IRT pelas
   * regras em vigor, faltas e atrasos pela Frequência. Usado na admissão,
   * na importação e em qualquer lançamento criado pelo sistema.
   */
  const calculatedDraftFor = (
    employee: Employee,
    period: string,
    status: PayrollEntry['status'],
    notes: string
  ): Omit<PayrollEntry, 'id'> => {
    const base: Omit<PayrollEntry, 'id'> = {
      employeeId: employee.id,
      period,
      employee: employee.name,
      role: employee.role,
      department: employee.department,
      salary: employee.salary,
      allowances: employeeAllowancesTotal(employee),
      deductions: 0,
      overtime: 0,
      absenceDeductions: 0,
      status,
      notes,
    };
    const resolved = resolveRules({
      config: snapshotRef.current.payrollRules,
      period,
      category: employee.professionalCategory,
      employeeId: employee.id,
    });
    if (!resolved) return base;
    const result = calculateEntry({
      employee,
      period,
      salary: base.salary,
      allowances: base.allowances,
      allowanceLines: employeeAllowanceLines(employee),
      overtime: 0,
      rules: resolved.rules,
      ruleSetId: resolved.globalVersion.id,
      ruleVersion: resolved.globalVersion.version,
      attendance: snapshotRef.current.attendance,
      shifts: snapshotRef.current.shifts,
      shiftAssignments: snapshotRef.current.shiftAssignments,
      attendanceAutoDeductions: snapshotRef.current.settings.attendanceAutoDeductions !== false,
    });
    if (!result) return base;
    return {
      ...base,
      deductions: result.deductions,
      absenceDeductions: result.absenceDeductions,
      calculation: result.calculation,
    };
  };

  /**
   * Reescreve um lançamento editável com o salário/subsídios atuais do
   * funcionário, recalculando INSS/IRT/faltas e o objeto `calculation`.
   * Sem isto, o detalhe da folha continuava a mostrar o bruto e os impostos
   * do salário anterior (o cálculo guardado nunca era refeito).
   */
  const recalculateEntryForEmployee = (entry: PayrollEntry, employee: Employee): PayrollEntry => {
    const base: PayrollEntry = {
      ...entry,
      employee: employee.name,
      role: employee.role,
      department: employee.department,
      salary: employee.salary,
      allowances: employeeAllowancesTotal(employee),
    };
    const resolved = resolveRules({
      config: snapshotRef.current.payrollRules,
      period: entry.period,
      category: employee.professionalCategory,
      employeeId: employee.id,
    });
    if (!resolved) return { ...base, calculation: undefined };
    const result = calculateEntry({
      employee,
      period: entry.period,
      salary: base.salary,
      allowances: base.allowances,
      allowanceLines: employeeAllowanceLines(employee),
      overtime: entry.overtime,
      rules: resolved.rules,
      ruleSetId: resolved.globalVersion.id,
      ruleVersion: resolved.globalVersion.version,
      attendance: snapshotRef.current.attendance,
      shifts: snapshotRef.current.shifts,
      shiftAssignments: snapshotRef.current.shiftAssignments,
      attendanceAutoDeductions: snapshotRef.current.settings.attendanceAutoDeductions !== false,
    });
    if (!result) return { ...base, calculation: undefined };
    return {
      ...base,
      deductions: result.deductions,
      absenceDeductions: result.absenceDeductions,
      calculation: result.calculation,
    };
  };

  // ── Funcionários ────────────────────────────────────────────────────────────
  const addEmployee = useCallback((draft: EmployeeDraft): ActionResult => {
    const email = draft.email.trim().toLowerCase();
    if (
      email &&
      snapshotRef.current.employees.some((item) => item.email.trim().toLowerCase() === email)
    ) {
      return fail('Já existe um funcionário com este e-mail.');
    }

    const contactError = validateContact(draft);
    if (contactError) return fail(contactError);

    const employee: Employee = {
      id: newId(),
      ...draft,
      employeeNumber: nextEmployeeNumber(snapshotRef.current.employees),
      name: draft.name.trim(),
      email: email,
      nif: draft.nif.trim(),
      phone: draft.phone.trim(),
    };

    const entry: PayrollEntry = {
      id: newId(),
      ...calculatedDraftFor(employee, CURRENT_PERIOD, 'Rascunho', 'Gerado automaticamente na admissão.'),
    };

    setSnapshot((prev) => ({
      ...prev,
      employees: [employee, ...prev.employees],
      payroll: [entry, ...prev.payroll],
      activity: [
        logEntry(`admitiu ${employee.name} (${employee.department}).`, 'employee'),
        ...prev.activity,
      ],
    }));

    // Mantém foto e restantes dados disponíveis no app do colaborador.
    void pushEmployee(employee).catch(logError('publicar funcionário'));

    return ok(employee.id);
  }, []);

  const importEmployees = useCallback((drafts: EmployeeDraft[]): ImportEmployeesResult => {
    const current = snapshotRef.current;
    const emails = new Set(
      current.employees.map((employee) => employee.email.trim().toLowerCase())
    );
    const departmentNames = new Set(current.departments.map((item) => item.name.toLowerCase()));
    const roleNames = new Set(current.roles.map((item) => item.name.toLowerCase()));

    const newDepartments: Department[] = [];
    const newRoles: Role[] = [];
    const employees: Employee[] = [];
    const entries: PayrollEntry[] = [];
    let skipped = 0;

    // A numeração é atribuída dentro do lote: chamar addEmployee em ciclo
    // reaproveitaria o mesmo snapshot e duplicaria RH-0001.
    let sequence = current.employees.reduce((max, employee) => {
      const match = /^(?:RH-)?(\d+)$/i.exec(employee.employeeNumber ?? '');
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);

    for (const draft of drafts) {
      if (validateContact(draft)) {
        skipped += 1;
        continue;
      }
      const email = draft.email.trim().toLowerCase();
      if (email && emails.has(email)) {
        skipped += 1;
        continue;
      }
      if (email) emails.add(email);

      const department = draft.department.trim();
      if (department && !departmentNames.has(department.toLowerCase())) {
        departmentNames.add(department.toLowerCase());
        newDepartments.push({
          id: newId(),
          name: department,
          manager: 'Por definir',
          employees: 0,
          roles: 0,
          budget: 0,
          status: 'Ativo',
          description: 'Criado durante a importação de funcionários.',
        });
      }

      const role = draft.role.trim();
      if (role && !roleNames.has(role.toLowerCase())) {
        roleNames.add(role.toLowerCase());
        newRoles.push({
          id: newId(),
          name: role,
          department,
          level: 'Pleno',
          employees: 0,
          status: 'Ativo',
          salary: draft.salary,
          description: 'Criado durante a importação de funcionários.',
        });
      }

      sequence += 1;
      const employee: Employee = {
        id: newId(),
        ...draft,
        employeeNumber: `RH-${String(sequence).padStart(4, '0')}`,
        name: draft.name.trim(),
        email,
        nif: draft.nif.trim().toUpperCase(),
        phone: draft.phone.trim(),
      };

      const entry: PayrollEntry = {
        id: newId(),
        ...calculatedDraftFor(employee, CURRENT_PERIOD, 'Rascunho', 'Gerado na importação de funcionários.'),
      };

      employees.push(employee);
      entries.push(entry);
    }

    if (employees.length === 0) {
      return {
        ok: false,
        error: 'Nenhum dos registos pode ser importado.',
        created: 0,
        updated: 0,
        skipped,
        createdDepartments: [],
        createdRoles: [],
      };
    }

    setSnapshot((prev) => ({
      ...prev,
      employees: [...employees, ...prev.employees],
      payroll: [...entries, ...prev.payroll],
      departments: [...newDepartments, ...prev.departments],
      roles: [...newRoles, ...prev.roles],
      activity: [
        logEntry(
          `importou ${employees.length} funcionário(s) de uma folha de cálculo.`,
          'employee'
        ),
        ...prev.activity,
      ],
    }));

    employees.forEach((employee) => {
      void pushEmployee(employee).catch(logError('publicar funcionário importado'));
    });

    return {
      ok: true,
      created: employees.length,
      updated: 0,
      skipped,
      createdDepartments: newDepartments.map((department) => department.name),
      createdRoles: newRoles.map((role) => role.name),
    };
  }, []);

  const updateEmployeesFromImport = useCallback(
    (updates: EmployeeImportUpdate[]): ImportEmployeesResult => {
      const current = snapshotRef.current;
      const byEmail = new Map(
        current.employees.map((employee) => [employee.email.trim().toLowerCase(), employee])
      );
      const updated: Employee[] = [];
      let skipped = 0;

      for (const update of updates) {
        const existing = byEmail.get(update.email.trim().toLowerCase());
        if (!existing) {
          skipped += 1;
          continue;
        }

        const next: Employee = {
          ...existing,
          ...update.patch,
          employeeNumber: existing.employeeNumber,
          email: existing.email,
        };

        // Nunca deixar a ficha sem os campos obrigatórios por a folha ter uma
        // célula vazia: o que não veio mantém o valor atual.
        next.name = (update.patch.name ?? existing.name).trim() || existing.name;
        next.phone = (update.patch.phone ?? existing.phone).trim();
        next.nif = (update.patch.nif ?? existing.nif).trim();
        if (!(next.salary > 0)) next.salary = existing.salary;

        updated.push(next);
      }

      if (updated.length === 0) {
        return {
          ok: false,
          error: 'Nenhum registo corresponde a um funcionário existente.',
          created: 0,
          updated: 0,
          skipped,
          createdDepartments: [],
          createdRoles: [],
        };
      }

      const byId = new Map(updated.map((employee) => [employee.id, employee]));

      setSnapshot((prev) => ({
        ...prev,
        employees: prev.employees.map((employee) => byId.get(employee.id) ?? employee),
        payroll: prev.payroll.map((entry) => {
          const employee = byId.get(entry.employeeId);
          if (!employee) return entry;
          const base = {
            ...entry,
            employee: employee.name,
            role: employee.role,
            department: employee.department,
          };
          return isPayrollEditable(entry.status)
            ? recalculateEntryForEmployee(entry, employee)
            : base;
        }),
        activity: [
          logEntry(
            `atualizou ${updated.length} funcionário(s) a partir de uma folha de cálculo.`,
            'employee'
          ),
          ...prev.activity,
        ],
      }));

      updated.forEach((employee) => {
        void pushEmployee(employee).catch(logError('publicar funcionário atualizado'));
      });

      return {
        ok: true,
        created: 0,
        updated: updated.length,
        skipped,
        createdDepartments: [],
        createdRoles: [],
      };
    },
    []
  );

  const updateEmployee = useCallback((id: string, draft: EmployeeDraft): ActionResult => {
    const current = snapshotRef.current.employees.find((employee) => employee.id === id);
    if (!current) return fail('Funcionário não encontrado.');

    const email = draft.email.trim().toLowerCase();
    const duplicate = snapshotRef.current.employees.some(
      (employee) => employee.id !== id && employee.email.trim().toLowerCase() === email
    );
    if (email && duplicate) return fail('Já existe um funcionário com este e-mail.');

    const contactError = validateContact(draft);
    if (contactError) return fail(contactError);

    const updated: Employee = {
      ...current,
      ...draft,
      employeeNumber: current.employeeNumber,
      name: draft.name.trim(),
      email,
      nif: draft.nif.trim(),
      phone: draft.phone.trim(),
    };

    setSnapshot((prev) => {
      const payroll = prev.payroll.map((entry) => {
        if (entry.employeeId !== id) return entry;
        const base = {
          ...entry,
          employee: updated.name,
          role: updated.role,
          department: updated.department,
        };
        return isPayrollEditable(entry.status) ? recalculateEntryForEmployee(entry, updated) : base;
      });

      return {
        ...prev,
        employees: prev.employees.map((employee) => (employee.id === id ? updated : employee)),
        payroll,
        attendance: prev.attendance.map((record) =>
          record.employeeId === id
            ? { ...record, employee: updated.name, department: updated.department }
            : record
        ),
        leaveRequests: prev.leaveRequests.map((request) =>
          request.employeeId === id
            ? { ...request, employee: updated.name, department: updated.department }
            : request
        ),
        events: prev.events.map((event) =>
          event.responsible === current.name
            ? { ...event, responsible: updated.name }
            : event
        ),
        departments: prev.departments.map((department) =>
          department.manager === current.name
            ? { ...department, manager: updated.name }
            : department
        ),
        activity: [logEntry(`atualizou a ficha de ${updated.name}.`, 'employee'), ...prev.activity],
      };
    });

    void pushEmployee(updated).catch(logError('publicar funcionário'));

    return ok(id);
  }, []);

  const deleteEmployee = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.employees.find((employee) => employee.id === id);
    if (!current) return fail('Funcionário não encontrado.');

    const locked = snapshotRef.current.payroll.filter(
      (entry) => entry.employeeId === id && entry.status === 'Pago'
    );
    if (locked.length > 0) {
      return fail(
        'Não é possível eliminar: existem lançamentos pagos. Reabra-os para edição primeiro.'
      );
    }

    setSnapshot((prev) => {
      return {
        ...prev,
        employees: prev.employees.filter((employee) => employee.id !== id),
        payroll: prev.payroll.filter((entry) => entry.employeeId !== id),
        attendance: prev.attendance.filter((record) => record.employeeId !== id),
        leaveRequests: prev.leaveRequests.filter((request) => request.employeeId !== id),
        shiftAssignments: prev.shiftAssignments.filter(
          (assignment) => assignment.employeeId !== id
        ),
        shifts: prev.shifts.map((shift) =>
          shift.employeeIds.includes(id)
            ? {
                ...shift,
                employeeIds: shift.employeeIds.filter((employeeId) => employeeId !== id),
                employees: shift.employeeIds.filter((employeeId) => employeeId !== id).length,
              }
            : shift
        ),
        events: prev.events.map((event) =>
          event.participantIds.includes(id)
            ? {
                ...event,
                participantIds: event.participantIds.filter((employeeId) => employeeId !== id),
                participants: Math.max(
                  0,
                  event.participants - (event.participantIds.length > 0 ? 1 : 0)
                ),
              }
            : event
        ),
        departments: prev.departments.map((department) =>
          department.manager === current.name
            ? { ...department, manager: 'Por definir' }
            : department
        ),
        activity: [
          logEntry(`eliminou ${current.name} e os registos associados.`, 'employee'),
          ...prev.activity,
        ],
      };
    });

    return ok(id);
  }, []);

  // ── Folha de pagamento ──────────────────────────────────────────────────────
  /** Recalcula INSS, IRT, faltas e atrasos pelas regras. Totais digitados à mão são ignorados. */
  const withAutoCalculation = (draft: PayrollDraft): PayrollDraft => {
    const employee = snapshotRef.current.employees.find((item) => item.id === draft.employeeId);
    if (!employee) return draft;
    const resolved = resolveRules({
      config: snapshotRef.current.payrollRules,
      period: draft.period || CURRENT_PERIOD,
      category: employee.professionalCategory,
      employeeId: employee.id,
    });
    if (!resolved) return draft;
    const result = calculateEntry({
      employee,
      period: draft.period || CURRENT_PERIOD,
      salary: draft.salary,
      allowances: draft.allowances,
      allowanceLines: employeeAllowanceLines(employee),
      overtime: draft.overtime,
      rules: resolved.rules,
      ruleSetId: resolved.globalVersion.id,
      ruleVersion: resolved.globalVersion.version,
      attendance: snapshotRef.current.attendance,
      shifts: snapshotRef.current.shifts,
      shiftAssignments: snapshotRef.current.shiftAssignments,
      attendanceAutoDeductions: snapshotRef.current.settings.attendanceAutoDeductions !== false,
    });
    if (!result) return draft;
    return {
      ...draft,
      deductions: result.deductions,
      absenceDeductions: result.absenceDeductions,
      calculation: result.calculation,
    };
  };

  const addPayrollEntry = useCallback((draft: PayrollDraft): ActionResult => {
    const period = draft.period || CURRENT_PERIOD;
    const duplicate = snapshotRef.current.payroll.some(
      (entry) => entry.employeeId === draft.employeeId && entry.period === period
    );
    if (duplicate) {
      return fail('Já existe um lançamento para este funcionário no período indicado.');
    }

    const entry: PayrollEntry = {
      id: newId(),
      ...withAutoCalculation(draft),
      period,
      status: draft.status,
      approvedAt: draft.status === 'Aprovado' ? new Date().toISOString() : undefined,
      paidAt: draft.status === 'Pago' ? new Date().toISOString() : undefined,
    };

    setSnapshot((prev) => ({
      ...prev,
      payroll: [entry, ...prev.payroll],
      activity: [
        logEntry(`criou o lançamento de ${entry.employee} para ${period}.`, 'payroll'),
        ...prev.activity,
      ],
    }));

    return ok(entry.id);
  }, []);

  const updatePayrollEntry = useCallback((id: string, draft: PayrollDraft): ActionResult => {
    const current = snapshotRef.current.payroll.find((entry) => entry.id === id);
    if (!current) return fail('Lançamento não encontrado.');
    if (!isPayrollEditable(current.status)) {
      return fail(
        `Lançamentos em estado "${current.status}" são imutáveis. Reverta para revisão antes de editar.`
      );
    }

    const period = draft.period || current.period;
    const duplicate = snapshotRef.current.payroll.some(
      (entry) => entry.id !== id && entry.employeeId === draft.employeeId && entry.period === period
    );
    if (duplicate) {
      return fail('Já existe um lançamento para este funcionário no período indicado.');
    }

    const updated: PayrollEntry = {
      ...current,
      ...withAutoCalculation({ ...draft, calculation: undefined }),
      period,
      // O estado só muda pelo fluxo de aprovação, nunca no formulário.
      status: current.status,
    };

    setSnapshot((prev) => ({
      ...prev,
      payroll: prev.payroll.map((entry) => (entry.id === id ? updated : entry)),
      activity: [
        logEntry(`atualizou o lançamento de ${updated.employee} (${period}).`, 'payroll'),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  const deletePayrollEntry = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.payroll.find((entry) => entry.id === id);
    if (!current) return fail('Lançamento não encontrado.');
    if (!isPayrollEditable(current.status)) {
      return fail(`Não é possível eliminar um lançamento em estado "${current.status}".`);
    }

    setSnapshot((prev) => ({
      ...prev,
      payroll: prev.payroll.filter((entry) => entry.id !== id),
      activity: [
        logEntry(`eliminou o lançamento de ${current.employee} (${current.period}).`, 'payroll'),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  const generatePayroll = useCallback((period: string): GenerationResult => {
    const range = periodRange(period);
    if (!range) return { ok: false, error: 'Indique um período válido (AAAA-MM).', created: 0 };

    const existing = new Set(
      snapshotRef.current.payroll
        .filter((entry) => entry.period === period)
        .map((entry) => entry.employeeId)
    );
    const periodAttendance = snapshotRef.current.attendance.filter(
      (record) => record.date >= range.start && record.date <= range.end
    );

    const activeEmployees = snapshotRef.current.employees.filter(
      (employee) => employee.status === 'Ativo' && !existing.has(employee.id)
    );

    const resolvedRules = new Map<string, ResolvedRules>();
    for (const employee of activeEmployees) {
      const resolved = resolveRules({
        config: snapshotRef.current.payrollRules,
        period,
        category: employee.professionalCategory,
        employeeId: employee.id,
      });
      if (!resolved) {
        return {
          ok: false,
          created: 0,
          error: `Não existe uma configuração de regras eficaz para ${period}. Configure-a antes de gerar a folha.`,
        };
      }
      resolvedRules.set(employee.id, resolved);
    }

    const autoDeductions = snapshotRef.current.settings.attendanceAutoDeductions !== false;
    const created: PayrollEntry[] = [];

    for (const employee of activeEmployees) {
      const resolved = resolvedRules.get(employee.id) as ResolvedRules;
      const result = calculateEntry({
        employee,
        period,
        salary: employee.salary,
        allowanceLines: employeeAllowanceLines(employee),
        overtime: 0,
        rules: resolved.rules,
        ruleSetId: resolved.globalVersion.id,
        ruleVersion: resolved.globalVersion.version,
        attendance: periodAttendance,
        shifts: snapshotRef.current.shifts,
        shiftAssignments: snapshotRef.current.shiftAssignments,
        attendanceAutoDeductions: autoDeductions,
      });
      if (!result) continue;
      const calculation = result.calculation;
      const absences = result.absenceCount;
      const lateness = result.lateCount;

      const notes = [
        absences > 0 ? `${absences} falta(s) registada(s).` : '',
        lateness > 0 ? `${lateness} atraso(s) efectivo(s).` : '',
        !autoDeductions && (absences > 0 || lateness > 0)
          ? 'Descontos automáticos de faltas/atrasos desactivados na Frequência.'
          : '',
      ]
        .filter(Boolean)
        .join(' ');

      created.push({
        id: newId(),
        employeeId: employee.id,
        period,
        employee: employee.name,
        role: employee.role,
        department: employee.department,
        salary: employee.salary,
        allowances: employeeAllowancesTotal(employee),
        deductions: result.deductions,
        overtime: 0,
        absenceDeductions: result.absenceDeductions,
        status: 'Rascunho' as const,
        notes: notes || 'Gerado automaticamente a partir do quadro ativo.',
        calculation,
      });
    }

    if (created.length === 0) {
      return {
        ok: true,
        created: 0,
        error: 'Nenhum colaborador ativo sem lançamento neste período.',
      };
    }

    setSnapshot((prev) => ({
      ...prev,
      payroll: [...created, ...prev.payroll],
      activity: [
        logEntry(`gerou ${created.length} lançamento(s) de folha para ${period}.`, 'payroll'),
        ...prev.activity,
      ],
    }));

    return { ok: true, created: created.length };
  }, []);

  const setPayrollStatus = useCallback((id: string, status: PayrollStatus): ActionResult => {
    const current = snapshotRef.current.payroll.find((entry) => entry.id === id);
    if (!current) return fail('Lançamento não encontrado.');
    if (current.status === status) return ok(id);

    const forward = nextPayrollStatus(current.status);
    const reopening = status === 'Rascunho' && canReopenPayroll(current.status);
    if (status !== forward && !reopening) {
      return fail(
        `Transição inválida: ${current.status} → ${status}. Use Rascunho → Aprovado → Pago ou reabra para Rascunho.`
      );
    }

    const now = new Date().toISOString();
    // Ao aprovar/pagar, garante o cálculo guardado (INSS, IRT, faltas) para
    // o recibo mostrar o detalhe mesmo em lançamentos antigos.
    const recalculated: PayrollEntry =
      (status === 'Aprovado' || status === 'Pago') && !current.calculation
        ? (() => {
            const employee = snapshotRef.current.employees.find(
              (item) => item.id === current.employeeId
            );
            if (!employee) return current;
            const resolved = resolveRules({
              config: snapshotRef.current.payrollRules,
              period: current.period,
              category: employee.professionalCategory,
              employeeId: employee.id,
            });
            if (!resolved) return current;
            const result = calculateEntry({
              employee,
              period: current.period,
              salary: current.salary,
              allowances: current.allowances,
              allowanceLines: employeeAllowanceLines(employee),
              overtime: current.overtime,
              rules: resolved.rules,
              ruleSetId: resolved.globalVersion.id,
              ruleVersion: resolved.globalVersion.version,
              attendance: snapshotRef.current.attendance,
              shifts: snapshotRef.current.shifts,
              shiftAssignments: snapshotRef.current.shiftAssignments,
              attendanceAutoDeductions:
                snapshotRef.current.settings.attendanceAutoDeductions !== false,
            });
            if (!result) return current;
            return {
              ...current,
              deductions: result.deductions,
              absenceDeductions: result.absenceDeductions,
              calculation: result.calculation,
            };
          })()
        : current;

    const updated: PayrollEntry = {
      ...recalculated,
      status,
      approvedAt:
        status === 'Aprovado'
          ? now
          : status === 'Pago'
            ? current.approvedAt ?? now
            : undefined,
      paidAt: status === 'Pago' ? current.paidAt ?? now : undefined,
      lockedAt: undefined,
    };

    setSnapshot((prev) => ({
      ...prev,
      payroll: prev.payroll.map((entry) => (entry.id === id ? updated : entry)),
      activity: [
        logEntry(
          reopening
            ? `reabriu o lançamento de ${current.employee} (${current.period}) para edição.`
            : `alterou o lançamento de ${current.employee} (${current.period}) para "${status}".`,
          'payroll'
        ),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  const savePayrollRulesVersion = useCallback(
    (draft: PayrollRulesVersionDraft): ActionResult => {
      const config = snapshotRef.current.payrollRules;
      const name = draft.name.trim();

      if (!name) return fail('Indique um nome para a versão.');
      if (!PERIOD_PATTERN.test(draft.effectiveFrom)) {
        return fail('Indique um período de vigência válido (AAAA-MM).');
      }

      const validation = validateRules(draft.rules);
      if (!validation.ok) {
        return fail(validation.errors[0]?.message ?? 'As regras indicadas são inválidas.');
      }

      const latest = [...config.versions].sort((a, b) =>
        a.effectiveFrom === b.effectiveFrom
          ? a.version - b.version
          : a.effectiveFrom < b.effectiveFrom
            ? -1
            : 1
      )[config.versions.length - 1];

      if (latest && draft.effectiveFrom < latest.effectiveFrom) {
        return fail(
          'A nova versão não pode vigorar antes da versão actual. Crie uma excepção para correcções retroactivas.'
        );
      }

      const version: PayrollRulesVersion = {
        id: newId(),
        version: Math.max(0, ...config.versions.map((item) => item.version)) + 1,
        name,
        effectiveFrom: draft.effectiveFrom,
        active: true,
        rules: deepClone(draft.rules),
        createdAt: new Date().toISOString(),
        createdBy: actor,
        justification: draft.justification.trim() || undefined,
      };

      setSnapshot((prev) => ({
        ...prev,
        payrollRules: {
          ...prev.payrollRules,
          versions: [...prev.payrollRules.versions, version],
        },
        activity: [
          logEntry(
            `publicou a versão ${version.version} das regras salariais (${name}).`,
            'payroll'
          ),
          ...prev.activity,
        ],
      }));

      return ok(version.id);
    },
    []
  );

  const addPayrollRuleOverride = useCallback(
    (draft: PayrollRuleOverrideDraft): ActionResult => {
      const config = snapshotRef.current.payrollRules;
      const target = draft.target.trim();

      if (!target) {
        return fail(
          draft.scope === 'category'
            ? 'Indique a categoria profissional.'
            : 'Indique o colaborador.'
        );
      }
      if (!PERIOD_PATTERN.test(draft.effectiveFrom)) {
        return fail('Indique um período de vigência válido (AAAA-MM).');
      }
      if (!draft.justification.trim()) {
        return fail('Indique a justificação da excepção.');
      }

      const globalVersion = selectRulesVersion(config, draft.effectiveFrom);
      if (!globalVersion) {
        return fail('Não existe uma versão global eficaz para o período indicado.');
      }

      const validation = validateRules(mergeRuleValues(globalVersion.rules, draft.patch));
      if (!validation.ok) {
        return fail(validation.errors[0]?.message ?? 'A excepção produz regras inválidas.');
      }

      const previousVersions = config.overrides
        .filter((override) => override.scope === draft.scope && override.target === target)
        .map((override) => override.version);

      const override: PayrollRuleOverride = {
        id: newId(),
        scope: draft.scope,
        target,
        effectiveFrom: draft.effectiveFrom,
        version: Math.max(0, ...previousVersions) + 1,
        active: true,
        patch: deepClone(draft.patch),
        justification: draft.justification.trim(),
        author: actor,
        createdAt: new Date().toISOString(),
      };

      setSnapshot((prev) => ({
        ...prev,
        payrollRules: {
          ...prev.payrollRules,
          overrides: [...prev.payrollRules.overrides, override],
        },
        activity: [
          logEntry(
            `criou uma excepção de ${draft.scope === 'category' ? 'categoria' : 'colaborador'} para ${target} (${draft.effectiveFrom}).`,
            'payroll'
          ),
          ...prev.activity,
        ],
      }));

      return ok(override.id);
    },
    []
  );

  const removePayrollRuleOverride = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.payrollRules.overrides.find(
      (override) => override.id === id
    );
    if (!current) return fail('Excepção não encontrada.');

    setSnapshot((prev) => ({
      ...prev,
      payrollRules: {
        ...prev.payrollRules,
        overrides: prev.payrollRules.overrides.filter((override) => override.id !== id),
      },
      activity: [
        logEntry(
          `removeu a excepção de ${current.scope === 'category' ? 'categoria' : 'colaborador'} para ${current.target}.`,
          'payroll'
        ),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  // ── Frequência ──────────────────────────────────────────────────────────────
  /** Escala prevista para a pessoa no dia (roster explícito ou template). */
  const expectedShiftFor = useCallback((employeeId: string, date: string) => {
    const assignment = snapshotRef.current.shiftAssignments.find(
      (item) => item.employeeId === employeeId && item.date === date
    );

    return findShiftForEmployee(
      snapshotRef.current.shifts,
      employeeId,
      weekdayLabel(date),
      assignment?.shiftId
    );
  }, []);

  const normalizeAttendance = useCallback(
    (draft: AttendanceDraft): AttendanceDraft | { error: string } => {
      const employee = employeeById(draft.employeeId);
      if (!employee) return { error: 'Selecione um colaborador válido.' };

      const shift = expectedShiftFor(draft.employeeId, draft.date);
      const status = deriveAttendanceStatus(
        draft.status,
        draft.entry,
        shift?.startTime,
        shift?.toleranceMinutes
      );
      if ((status === 'Presente' || status === 'Atraso') && !draft.entry) {
        return { error: 'Indique a hora de entrada para presenças e atrasos.' };
      }

      return {
        ...draft,
        employeeId: employee.id,
        employee: employee.name,
        department: employee.department,
        status,
        notes: draft.notes.trim(),
      };
    },
    [employeeById, expectedShiftFor]
  );

  const addAttendance = useCallback(
    (draft: AttendanceDraft): ActionResult => {
      const normalized = normalizeAttendance(draft);
      if ('error' in normalized) return fail(normalized.error);

      const duplicate = snapshotRef.current.attendance.some(
        (record) =>
          record.employeeId === normalized.employeeId && record.date === normalized.date
      );
      if (duplicate) {
        return fail('Já existe um registo para este colaborador nesta data.');
      }

      const record: AttendanceRecord = { id: newId(), ...normalized };

      setSnapshot((prev) => ({
        ...prev,
        attendance: [record, ...prev.attendance],
        activity: [
          logEntry(
            `registou ${record.status.toLowerCase()} de ${record.employee} em ${record.date}.`,
            'attendance'
          ),
          ...prev.activity,
        ],
      }));

      return ok(record.id);
    },
    [normalizeAttendance]
  );

  const updateAttendance = useCallback(
    (id: string, draft: AttendanceDraft): ActionResult => {
      const current = snapshotRef.current.attendance.find((record) => record.id === id);
      if (!current) return fail('Registo não encontrado.');

      const normalized = normalizeAttendance(draft);
      if ('error' in normalized) return fail(normalized.error);

      const duplicate = snapshotRef.current.attendance.some(
        (record) =>
          record.id !== id &&
          record.employeeId === normalized.employeeId &&
          record.date === normalized.date
      );
      if (duplicate) {
        return fail('Já existe um registo para este colaborador nesta data.');
      }

      const updated: AttendanceRecord = {
      id,
      ...normalized,
      source: current.source,
      justification: current.justification,
    };

      setSnapshot((prev) => ({
        ...prev,
        attendance: prev.attendance.map((record) => (record.id === id ? updated : record)),
        activity: [
          logEntry(`corrigiu o registo de ${updated.employee} em ${updated.date}.`, 'attendance'),
          ...prev.activity,
        ],
      }));

      return ok(id);
    },
    [normalizeAttendance]
  );

  const deleteAttendance = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.attendance.find((record) => record.id === id);
    if (!current) return fail('Registo não encontrado.');

    setSnapshot((prev) => ({
      ...prev,
      attendance: prev.attendance.filter((record) => record.id !== id),
      activity: [
        logEntry(`eliminou o registo de ${current.employee} em ${current.date}.`, 'attendance'),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  const importPunchFile = useCallback(
    (payload: ImportPunchInput): ActionResult & { imported: number } => {
      const current = snapshotRef.current;
      const records = [...current.attendance];
      const indexByKey = new Map(
        records.map((record, index) => [`${record.employeeId}|${record.date}`, index])
      );
      const employeeIds = new Set<string>();
      let imported = 0;

      for (const item of payload.records) {
        const employee = employeeById(item.employeeId);
        if (!employee) continue;

        const shift = expectedShiftFor(employee.id, item.date);
        const hasMark = Boolean(item.entry || item.exit);
        const status: AttendanceRecord['status'] = hasMark
          ? deriveAttendanceStatus('Presente', item.entry, shift?.startTime, shift?.toleranceMinutes)
          : 'Ausente';
        const key = `${employee.id}|${item.date}`;
        const existingIndex = indexByKey.get(key);

        if (existingIndex !== undefined) {
          records[existingIndex] = {
            ...records[existingIndex],
            employee: employee.name,
            department: employee.department,
            entry: item.entry,
            exit: item.exit,
            status,
            source: 'importado',
          };
        } else {
          indexByKey.set(key, records.length);
          records.push({
            id: newId(),
            employeeId: employee.id,
            employee: employee.name,
            department: employee.department,
            date: item.date,
            entry: item.entry,
            exit: item.exit,
            status,
            notes: '',
            source: 'importado',
          });
        }

        employeeIds.add(employee.id);
        imported += 1;
      }

      if (imported === 0) {
        return { ok: false, error: 'Nenhuma marcação válida para importar.', imported: 0 };
      }

      const punchImport: PunchImport = {
        id: newId(),
        fileName: payload.fileName,
        importedAt: new Date().toISOString(),
        dates: payload.dates,
        employeeIds: Array.from(employeeIds),
      };

      setSnapshot((prev) => ({
        ...prev,
        attendance: records,
        punchImports: [punchImport, ...prev.punchImports],
        activity: [
          logEntry(
            `importou ${imported} marcação(ões) de ${payload.fileName} (${payload.dates.length} dia(s)).`,
            'attendance'
          ),
          ...prev.activity,
        ],
      }));

      return { ok: true, imported, id: punchImport.id };
    },
    [employeeById, expectedShiftFor]
  );

  const justifyAttendance = useCallback(
    (employeeId: string, date: string, reason: string): ActionResult => {
      const employee = employeeById(employeeId);
      if (!employee) return fail('Funcionário não encontrado.');

      const trimmed = reason.trim();
      const current = snapshotRef.current.attendance.find(
        (record) => record.employeeId === employeeId && record.date === date
      );

      if (!current && !trimmed) return ok();

      setSnapshot((prev) => {
        const existing = prev.attendance.find(
          (record) => record.employeeId === employeeId && record.date === date
        );
        if (existing) {
          return {
            ...prev,
            attendance: prev.attendance.map((record) =>
              record.id === existing.id
                ? { ...record, justification: trimmed || undefined }
                : record
            ),
            activity: [
              logEntry(
                trimmed
                  ? `justificou a falta de ${employee.name} em ${date} (${trimmed}).`
                  : `removeu a justificação da falta de ${employee.name} em ${date}.`,
                'attendance'
              ),
              ...prev.activity,
            ],
          };
        }

        return {
          ...prev,
          attendance: [
            {
              id: newId(),
              employeeId: employee.id,
              employee: employee.name,
              department: employee.department,
              date,
              entry: '',
              exit: '',
              status: 'Ausente',
              notes: '',
              source: 'manual',
              justification: trimmed,
            },
            ...prev.attendance,
          ],
          activity: [
            logEntry(`justificou a falta de ${employee.name} em ${date} (${trimmed}).`, 'attendance'),
            ...prev.activity,
          ],
        };
      });

      return ok(current?.id);
    },
    [employeeById]
  );

  // ── Licenças ────────────────────────────────────────────────────────────────
  /** Saldo de férias calculado a pedido, com opção de excluir um pedido em edição. */
  const balanceForLeave = useCallback((employeeId: string, year: number, ignoreId?: string) => {
    const entitlement = snapshotRef.current.settings.vacationDaysPerYear;
    const vacation = snapshotRef.current.leaveRequests.filter(
      (request) =>
        request.id !== ignoreId &&
        request.employeeId === employeeId &&
        request.type === 'Férias' &&
        request.startDate.startsWith(String(year))
    );

    const approved = vacation
      .filter((request) => request.status === 'Aprovada')
      .reduce((total, request) => total + request.workingDays, 0);
    const pending = vacation
      .filter((request) => request.status === 'Pendente')
      .reduce((total, request) => total + request.workingDays, 0);

    return {
      entitlement,
      approved,
      pending,
      available: Math.max(0, entitlement - approved - pending),
    };
  }, []);

  const leaveBalance = useCallback(
    (employeeId: string, year = new Date().getFullYear()): LeaveBalance =>
      balanceForLeave(employeeId, year),
    [balanceForLeave]
  );

  const validateLeave = useCallback(
    (
      draft: LeaveDraft,
      ignoreId?: string
    ): { request: Omit<LeaveRequest, 'id' | 'decidedAt' | 'decisionNote'> } | { error: string } => {
      const employee = employeeById(draft.employeeId);
      if (!employee) return { error: 'Selecione um colaborador válido.' };
      if (!draft.startDate || !draft.endDate) return { error: 'Indique o período do pedido.' };
      if (draft.endDate < draft.startDate) {
        return { error: 'A data de fim deve ser igual ou posterior ao início.' };
      }

      const days = countDays(draft.startDate, draft.endDate) ?? 0;
      const workingDays = workingDaysBetween(draft.startDate, draft.endDate);
      if (days === 0) return { error: 'Indique um período válido.' };

      const conflict = snapshotRef.current.leaveRequests.find(
        (request) =>
          request.id !== ignoreId &&
          request.employeeId === draft.employeeId &&
          request.status !== 'Rejeitada' &&
          rangesOverlap(draft.startDate, draft.endDate, request.startDate, request.endDate)
      );
      if (conflict) {
        return {
          error: `Período sobrepõe-se ao pedido ${conflict.status.toLowerCase()} de ${conflict.startDate} a ${conflict.endDate}.`,
        };
      }

      if (draft.type === 'Férias' && draft.status !== 'Rejeitada') {
        const year = Number(draft.startDate.slice(0, 4));
        const balance = balanceForLeave(employee.id, year, ignoreId);
        if (workingDays > balance.available) {
          return {
            error: `Saldo de férias insuficiente para ${year}: ${balance.available} dia(s) disponíveis, ${workingDays} pedidos.`,
          };
        }
      }

      return {
        request: {
          ...draft,
          employeeId: employee.id,
          employee: employee.name,
          department: employee.department,
          reason: draft.reason.trim(),
          attachmentName: draft.attachmentName.trim(),
          days,
          workingDays,
        },
      };
    },
    [balanceForLeave, employeeById]
  );

  const addLeave = useCallback(
    (draft: LeaveDraft): ActionResult => {
      const result = validateLeave(draft);
      if ('error' in result) return fail(result.error);

      const request: LeaveRequest = { id: newId(), ...result.request };
      const shouldApply = request.status === 'Aprovada';

      setSnapshot((prev) => ({
        ...prev,
        leaveRequests: [request, ...prev.leaveRequests],
        attendance: shouldApply ? applyApprovedLeave(prev.attendance, request) : prev.attendance,
        activity: [
          logEntry(
            `criou um pedido de ${request.type.toLowerCase()} para ${request.employee}.`,
            'leave'
          ),
          ...prev.activity,
        ],
      }));

      return ok(request.id);
    },
    [validateLeave]
  );

  const updateLeave = useCallback(
    (id: string, draft: LeaveDraft): ActionResult => {
      const current = snapshotRef.current.leaveRequests.find((request) => request.id === id);
      if (!current) return fail('Pedido não encontrado.');

      if (draft.status !== current.status) {
        return fail('Use as ações aprovar/rejeitar para alterar o estado do pedido.');
      }

      const result = validateLeave(draft, id);
      if ('error' in result) return fail(result.error);

      const updated: LeaveRequest = {
        ...current,
        ...result.request,
        decidedAt:
          draft.status === 'Pendente'
            ? undefined
            : current.decidedAt ?? new Date().toISOString(),
      };

      setSnapshot((prev) => {
        let attendance = removeLeaveAttendance(prev.attendance, current);
        if (updated.status === 'Aprovada') {
          attendance = applyApprovedLeave(attendance, updated);
        }

        return {
          ...prev,
          leaveRequests: prev.leaveRequests.map((request) =>
            request.id === id ? updated : request
          ),
          attendance,
          activity: [
            logEntry(`atualizou o pedido de ${updated.employee}.`, 'leave'),
            ...prev.activity,
          ],
        };
      });

      return ok(id);
    },
    [validateLeave]
  );

  const deleteLeave = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.leaveRequests.find((request) => request.id === id);
    if (!current) return fail('Pedido não encontrado.');

    setSnapshot((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.filter((request) => request.id !== id),
      attendance: removeLeaveAttendance(prev.attendance, current),
      activity: [
        logEntry(`eliminou o pedido de ${current.employee}.`, 'leave'),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  const decideLeave = useCallback(
    (id: string, status: LeaveRequest['status'], note: string): ActionResult => {
      const current = snapshotRef.current.leaveRequests.find((request) => request.id === id);
      if (!current) return fail('Pedido não encontrado.');
      if (!note.trim()) return fail('Indique o motivo da decisão.');

      if (status === 'Aprovada') {
        if (current.type === 'Férias') {
          const year = Number(current.startDate.slice(0, 4));
          const balance = balanceForLeave(current.employeeId, year, current.id);
          if (current.workingDays > balance.available) {
            return fail(
              `Saldo de férias insuficiente para ${year}: ${balance.available} dia(s) disponíveis.`
            );
          }
        }

        const conflict = snapshotRef.current.leaveRequests.find(
          (request) =>
            request.id !== id &&
            request.employeeId === current.employeeId &&
            request.status === 'Aprovada' &&
            rangesOverlap(
              current.startDate,
              current.endDate,
              request.startDate,
              request.endDate
            )
        );
        if (conflict) {
          return fail(
            `Conflito com outro período aprovado (${conflict.startDate} a ${conflict.endDate}).`
          );
        }
      }

      const updated: LeaveRequest = {
        ...current,
        status,
        decidedAt: new Date().toISOString(),
        decisionNote: note.trim(),
      };

      setSnapshot((prev) => {
        let attendance = removeLeaveAttendance(prev.attendance, current);
        if (status === 'Aprovada') {
          attendance = applyApprovedLeave(attendance, updated);
        }

        return {
          ...prev,
          leaveRequests: prev.leaveRequests.map((request) =>
            request.id === id ? updated : request
          ),
          attendance,
          activity: [
            logEntry(
              `${status === 'Aprovada' ? 'aprovou' : 'rejeitou'} o pedido de ${current.employee}.`,
              'leave'
            ),
            ...prev.activity,
          ],
        };
      });

      return ok(id);
    },
    [balanceForLeave]
  );

  // ── Escalas ─────────────────────────────────────────────────────────────────
  const normalizeShift = useCallback((draft: ShiftDraft): ShiftDraft => {
    const employeeIds = Array.from(new Set(draft.employeeIds)).filter((id) => Boolean(employeeById(id)));
    const defaults = shiftDefaults(draft.shift);

    return {
      ...draft,
      employeeIds,
      name: draft.name.trim(),
      notes: draft.notes.trim(),
      startTime: draft.startTime || defaults.startTime,
      endTime: draft.endTime || defaults.endTime,
      breakMinutes: Math.max(0, Math.round(draft.breakMinutes || 0)),
      toleranceMinutes: Math.max(0, Math.round(draft.toleranceMinutes || 0)),
      requiredHeadcount: Math.max(1, Math.round(draft.requiredHeadcount || 1)),
    };
  }, [employeeById]);

  const addShift = useCallback(
    (draft: ShiftDraft): ActionResult => {
      const normalized = normalizeShift(draft);
      const shift: Shift = {
        id: newId(),
        ...normalized,
        employees: normalized.employeeIds.length,
      };

      setSnapshot((prev) => ({
        ...prev,
        shifts: [shift, ...prev.shifts],
        activity: [logEntry(`criou a escala ${shift.name}.`, 'org'), ...prev.activity],
      }));

      return ok(shift.id);
    },
    [normalizeShift]
  );

  const updateShift = useCallback(
    (id: string, draft: ShiftDraft): ActionResult => {
      const current = snapshotRef.current.shifts.find((shift) => shift.id === id);
      if (!current) return fail('Escala não encontrada.');

      const normalized = normalizeShift(draft);
      const updated: Shift = {
        ...current,
        ...normalized,
        employees: normalized.employeeIds.length,
      };

      setSnapshot((prev) => ({
        ...prev,
        shifts: prev.shifts.map((shift) => (shift.id === id ? updated : shift)),
        activity: [logEntry(`atualizou a escala ${updated.name}.`, 'org'), ...prev.activity],
      }));

      return ok(id);
    },
    [normalizeShift]
  );

  const deleteShift = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.shifts.find((shift) => shift.id === id);
    if (!current) return fail('Escala não encontrada.');

    setSnapshot((prev) => ({
      ...prev,
      shifts: prev.shifts.filter((shift) => shift.id !== id),
      shiftAssignments: prev.shiftAssignments.filter((assignment) => assignment.shiftId !== id),
      activity: [logEntry(`eliminou a escala ${current.name}.`, 'org'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const addShiftAssignment = useCallback(
    (shiftId: string, employeeId: string, date: string): ActionResult => {
      const shift = snapshotRef.current.shifts.find((item) => item.id === shiftId);
      if (!shift) return fail('Escala não encontrada.');

      const employee = employeeById(employeeId);
      if (!employee) return fail('Selecione um colaborador válido.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Indique uma data válida.');

      const duplicate = snapshotRef.current.shiftAssignments.some(
        (assignment) =>
          assignment.date === date &&
          assignment.employeeId === employeeId &&
          assignment.shiftId === shiftId
      );
      if (duplicate) return fail('Este colaborador já está nesta escala neste dia.');

      const conflict = snapshotRef.current.shiftAssignments.find(
        (assignment) => assignment.date === date && assignment.employeeId === employeeId
      );
      if (conflict) {
        const other = snapshotRef.current.shifts.find((item) => item.id === conflict.shiftId);
        return fail(
          `${employee.name} já está atribuído à escala ${other?.name ?? 'de outro turno'} em ${date}.`
        );
      }

      const assignment: ShiftAssignment = { id: newId(), shiftId, employeeId, date };

      setSnapshot((prev) => ({
        ...prev,
        shiftAssignments: [assignment, ...prev.shiftAssignments],
        activity: [
          logEntry(`atribuiu ${employee.name} à escala ${shift.name} em ${date}.`, 'org'),
          ...prev.activity,
        ],
      }));

      return ok(assignment.id);
    },
    [employeeById]
  );

  const removeShiftAssignment = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.shiftAssignments.find(
      (assignment) => assignment.id === id
    );
    if (!current) return fail('Atribuição não encontrada.');

    setSnapshot((prev) => ({
      ...prev,
      shiftAssignments: prev.shiftAssignments.filter((assignment) => assignment.id !== id),
      activity: [logEntry('removeu uma atribuição do roster.', 'org'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const expectedRoster = useCallback((date: string): ExpectedShift[] => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];

    const todayLabel = weekdayLabel(date);
    const records = snapshotRef.current.attendance;
    const leave = snapshotRef.current.leaveRequests;
    const expected: ExpectedShift[] = [];
    const seen = new Set<string>();

    for (const shift of snapshotRef.current.shifts) {
      if (shift.status !== 'Ativa') continue;

      const rosterIds = snapshotRef.current.shiftAssignments
        .filter((assignment) => assignment.shiftId === shift.id && assignment.date === date)
        .map((assignment) => assignment.employeeId);
      const templateIds = shift.days.includes(todayLabel) ? shift.employeeIds : [];
      const ids = Array.from(new Set([...templateIds, ...rosterIds]));

      for (const employeeId of ids) {
        const employee = employeeById(employeeId);
        if (!employee || employee.status !== 'Ativo') continue;

        const key = `${employee.id}|${shift.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        expected.push({
          employeeId: employee.id,
          employee: employee.name,
          department: employee.department,
          shiftId: shift.id,
          shiftName: shift.name,
          startTime: shift.startTime,
          endTime: shift.endTime,
          onLeave: leave.some(
            (request) =>
              request.employeeId === employee.id &&
              request.status === 'Aprovada' &&
              request.startDate <= date &&
              request.endDate >= date
          ),
          hasRecord: records.some(
            (record) => record.employeeId === employee.id && record.date === date
          ),
        });
      }
    }

    return expected;
  }, [employeeById]);

  // ── Eventos ─────────────────────────────────────────────────────────────────
  const normalizeEvent = useCallback((draft: EventDraft): EventDraft => {
    const participantIds = Array.from(new Set(draft.participantIds)).filter((id) =>
      Boolean(employeeById(id))
    );
    return {
      ...draft,
      participantIds,
      participants: participantIds.length > 0 ? participantIds.length : Math.max(0, draft.participants),
      title: draft.title.trim(),
      location: draft.location.trim(),
      description: draft.description.trim(),
    };
  }, [employeeById]);

  const addEvent = useCallback(
    (draft: EventDraft): ActionResult => {
      const normalized = normalizeEvent(draft);
      const event: CalendarEvent = { id: newId(), ...normalized };

      setSnapshot((prev) => ({
        ...prev,
        events: [event, ...prev.events],
        activity: [logEntry(`criou o evento ${event.title}.`, 'event'), ...prev.activity],
      }));

      return ok(event.id);
    },
    [normalizeEvent]
  );

  const updateEvent = useCallback(
    (id: string, draft: EventDraft): ActionResult => {
      const current = snapshotRef.current.events.find((event) => event.id === id);
      if (!current) return fail('Evento não encontrado.');

      const updated: CalendarEvent = { id, ...normalizeEvent(draft) };

      setSnapshot((prev) => ({
        ...prev,
        events: prev.events.map((event) => (event.id === id ? updated : event)),
        activity: [logEntry(`atualizou o evento ${updated.title}.`, 'event'), ...prev.activity],
      }));

      return ok(id);
    },
    [normalizeEvent]
  );

  const deleteEvent = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.events.find((event) => event.id === id);
    if (!current) return fail('Evento não encontrado.');

    setSnapshot((prev) => ({
      ...prev,
      events: prev.events.filter((event) => event.id !== id),
      activity: [logEntry(`eliminou o evento ${current.title}.`, 'event'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  // ── Comunicados / circulares ────────────────────────────────────────────────
  const normalizeCircular = useCallback(
    (draft: CircularDraft): CircularDraft & { bodyText: string } => {
      const bodyHtml = sanitizeCircularHtml(draft.bodyHtml);
      const bodyText = plainTextFromHtml(bodyHtml);
      const summary = (draft.summary.trim() || bodyText.slice(0, 180)).slice(0, 280);
      const normalizeDateTime = (value: string | undefined, endOfDay = false) => {
        const trimmed = value?.trim();
        if (!trimmed) return undefined;
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          return `${trimmed}T${endOfDay ? '23:59:59' : '00:00:00'}.000Z`;
        }
        return trimmed;
      };

      return {
        ...draft,
        title: draft.title.trim().slice(0, 160),
        summary,
        bodyHtml,
        bodyText,
        audienceDepartments: Array.from(new Set(draft.audienceDepartments)),
        audienceEmployeeIds: Array.from(new Set(draft.audienceEmployeeIds.filter(Boolean))),
        publishedAt: normalizeDateTime(draft.publishedAt),
        expiresAt: normalizeDateTime(draft.expiresAt, true),
      };
    },
    []
  );

  const validateCircular = useCallback((draft: CircularDraft): string | null => {
    if (draft.title.trim().length < 3) return 'Indique o título do comunicado.';
    if (circularHtmlIsEmpty(draft.bodyHtml)) return 'Escreva o conteúdo do comunicado.';
    if (
      draft.audienceType === 'Departamentos' &&
      draft.audienceDepartments.length === 0
    ) {
      return 'Selecione pelo menos um departamento.';
    }
    if (draft.audienceType === 'Colaboradores' && draft.audienceEmployeeIds.length === 0) {
      return 'Selecione pelo menos um colaborador.';
    }
    return null;
  }, []);

  const addCircular = useCallback(
    (draft: CircularDraft): ActionResult => {
      const normalized = normalizeCircular(draft);
      const problem = validateCircular(normalized);
      if (problem) return fail(problem);

      const circular: Circular = {
        id: newId(),
        ...normalized,
        status: normalized.status === 'Publicado' ? 'Publicado' : normalized.status,
        publishedAt:
          normalized.status === 'Publicado'
            ? normalized.publishedAt ?? new Date().toISOString()
            : normalized.publishedAt,
        authorId,
        authorName,
        createdAt: new Date().toISOString(),
      };

      setSnapshot((prev) => ({
        ...prev,
        circulars: [circular, ...prev.circulars],
        activity: [logEntry(`criou o comunicado ${circular.title}.`, 'circular'), ...prev.activity],
      }));

      return ok(circular.id);
    },
    [authorId, authorName, normalizeCircular, validateCircular]
  );

  const updateCircular = useCallback(
    (id: string, draft: CircularDraft): ActionResult => {
      const current = snapshotRef.current.circulars.find((item) => item.id === id);
      if (!current) return fail('Comunicado não encontrado.');

      const normalized = normalizeCircular(draft);
      const problem = validateCircular(normalized);
      if (problem) return fail(problem);

      const updated: Circular = {
        ...current,
        ...normalized,
        publishedAt:
          normalized.status === 'Publicado'
            ? normalized.publishedAt ?? current.publishedAt ?? new Date().toISOString()
            : normalized.publishedAt,
      };

      setSnapshot((prev) => ({
        ...prev,
        circulars: prev.circulars.map((item) => (item.id === id ? updated : item)),
        activity: [
          logEntry(`atualizou o comunicado ${updated.title}.`, 'circular'),
          ...prev.activity,
        ],
      }));

      return ok(id);
    },
    [normalizeCircular, validateCircular]
  );

  const deleteCircular = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.circulars.find((item) => item.id === id);
    if (!current) return fail('Comunicado não encontrado.');

    setSnapshot((prev) => ({
      ...prev,
      circulars: prev.circulars.filter((item) => item.id !== id),
      activity: [logEntry(`eliminou o comunicado ${current.title}.`, 'circular'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const publishCircular = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.circulars.find((item) => item.id === id);
    if (!current) return fail('Comunicado não encontrado.');

    const updated: Circular = {
      ...current,
      status: 'Publicado',
      publishedAt: current.publishedAt ?? new Date().toISOString(),
    };

    setSnapshot((prev) => ({
      ...prev,
      circulars: prev.circulars.map((item) => (item.id === id ? updated : item)),
      activity: [logEntry(`publicou o comunicado ${updated.title}.`, 'circular'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const archiveCircular = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.circulars.find((item) => item.id === id);
    if (!current) return fail('Comunicado não encontrado.');

    const updated: Circular = { ...current, status: 'Arquivado' };

    setSnapshot((prev) => ({
      ...prev,
      circulars: prev.circulars.map((item) => (item.id === id ? updated : item)),
      activity: [logEntry(`arquivou o comunicado ${updated.title}.`, 'circular'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const togglePinCircular = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.circulars.find((item) => item.id === id);
    if (!current) return fail('Comunicado não encontrado.');

    const updated: Circular = { ...current, pinned: !current.pinned };

    setSnapshot((prev) => ({
      ...prev,
      circulars: prev.circulars.map((item) => (item.id === id ? updated : item)),
      activity: [
        logEntry(
          `${updated.pinned ? 'fixou' : 'desafixou'} o comunicado ${updated.title}.`,
          'circular'
        ),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  // ── Departamentos ───────────────────────────────────────────────────────────
  const addDepartment = useCallback((draft: DepartmentDraft): ActionResult => {
    const name = draft.name.trim();
    if (
      snapshotRef.current.departments.some(
        (department) => department.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      return fail('Já existe um departamento com este nome.');
    }

    const department: Department = {
      id: newId(),
      ...draft,
      name,
      employees: 0,
      roles: 0,
    };

    setSnapshot((prev) => ({
      ...prev,
      departments: [department, ...prev.departments],
      activity: [logEntry(`criou o departamento ${name}.`, 'org'), ...prev.activity],
    }));

    return ok(department.id);
  }, []);

  const updateDepartment = useCallback((id: string, draft: DepartmentDraft): ActionResult => {
    const current = snapshotRef.current.departments.find((department) => department.id === id);
    if (!current) return fail('Departamento não encontrado.');

    const name = draft.name.trim();
    if (
      snapshotRef.current.departments.some(
        (department) => department.id !== id && department.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      return fail('Já existe um departamento com este nome.');
    }

    const renamed = name !== current.name;

    setSnapshot((prev) => ({
      ...prev,
      departments: prev.departments.map((department) =>
        department.id === id ? { ...department, ...draft, name } : department
      ),
      employees: renamed
        ? prev.employees.map((employee) =>
            employee.department === current.name
              ? { ...employee, department: name }
              : employee
          )
        : prev.employees,
      roles: renamed
        ? prev.roles.map((role) =>
            role.department === current.name ? { ...role, department: name } : role
          )
        : prev.roles,
      attendance: renamed
        ? prev.attendance.map((record) =>
            record.department === current.name
              ? { ...record, department: name }
              : record
          )
        : prev.attendance,
      leaveRequests: renamed
        ? prev.leaveRequests.map((request) =>
            request.department === current.name
              ? { ...request, department: name }
              : request
          )
        : prev.leaveRequests,
      activity: [logEntry(`atualizou o departamento ${name}.`, 'org'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const deleteDepartment = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.departments.find((department) => department.id === id);
    if (!current) return fail('Departamento não encontrado.');

    const assigned = snapshotRef.current.employees.filter(
      (employee) => employee.department === current.name
    ).length;
    if (assigned > 0) {
      return fail(
        `Não é possível eliminar: ${assigned} funcionário(s) continuam neste departamento.`
      );
    }

    const roleCount = snapshotRef.current.roles.filter(
      (role) => role.department === current.name
    ).length;
    if (roleCount > 0) {
      return fail(`Não é possível eliminar: ${roleCount} cargo(s) usam este departamento.`);
    }

    setSnapshot((prev) => ({
      ...prev,
      departments: prev.departments.filter((department) => department.id !== id),
      activity: [
        logEntry(`eliminou o departamento ${current.name}.`, 'org'),
        ...prev.activity,
      ],
    }));

    return ok(id);
  }, []);

  // ── Cargos ──────────────────────────────────────────────────────────────────
  const addRole = useCallback((draft: RoleDraft): ActionResult => {
    const name = draft.name.trim();
    if (
      snapshotRef.current.roles.some((role) => role.name.toLowerCase() === name.toLowerCase())
    ) {
      return fail('Já existe um cargo com este nome.');
    }

    const role: Role = { id: newId(), ...draft, name, employees: 0 };

    setSnapshot((prev) => ({
      ...prev,
      roles: [role, ...prev.roles],
      activity: [logEntry(`criou o cargo ${name}.`, 'org'), ...prev.activity],
    }));

    return ok(role.id);
  }, []);

  const updateRole = useCallback((id: string, draft: RoleDraft): ActionResult => {
    const current = snapshotRef.current.roles.find((role) => role.id === id);
    if (!current) return fail('Cargo não encontrado.');

    const name = draft.name.trim();
    if (
      snapshotRef.current.roles.some(
        (role) => role.id !== id && role.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      return fail('Já existe um cargo com este nome.');
    }

    const renamed = name !== current.name;

    setSnapshot((prev) => ({
      ...prev,
      roles: prev.roles.map((role) => (role.id === id ? { ...role, ...draft, name } : role)),
      employees: renamed
        ? prev.employees.map((employee) =>
            employee.role === current.name ? { ...employee, role: name } : employee
          )
        : prev.employees,
      payroll: renamed
        ? prev.payroll.map((entry) =>
            entry.role === current.name ? { ...entry, role: name } : entry
          )
        : prev.payroll,
      activity: [logEntry(`atualizou o cargo ${name}.`, 'org'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  const deleteRole = useCallback((id: string): ActionResult => {
    const current = snapshotRef.current.roles.find((role) => role.id === id);
    if (!current) return fail('Cargo não encontrado.');

    const assigned = snapshotRef.current.employees.filter(
      (employee) => employee.role === current.name
    ).length;
    if (assigned > 0) {
      return fail(`Não é possível eliminar: ${assigned} funcionário(s) exercem este cargo.`);
    }

    setSnapshot((prev) => ({
      ...prev,
      roles: prev.roles.filter((role) => role.id !== id),
      activity: [logEntry(`eliminou o cargo ${current.name}.`, 'org'), ...prev.activity],
    }));

    return ok(id);
  }, []);

  // ── Configurações ───────────────────────────────────────────────────────────
  const updateSettings = useCallback((settings: CompanySettings): ActionResult => {
    setSnapshot((prev) => ({
      ...prev,
      settings: { ...settings },
      activity: [logEntry('atualizou os dados da empresa.', 'settings'), ...prev.activity],
    }));

    // Nome e logótipo alimentam o cabeçalho do app do colaborador.
    void pushCompanyBranding(settings).catch(logError('publicar marca da empresa'));

    return ok();
  }, []);

  const saveAttendanceSettings = useCallback(
    (draft: {
      enabled: boolean;
      method: AttendanceMethod;
      qrValiditySeconds: number;
      autoDeductions: boolean;
    }): ActionResult => {
      const settings: AttendancePointSettings = {
        enabled: draft.enabled,
        method: draft.method,
        qrValiditySeconds: Math.max(15, Math.round(draft.qrValiditySeconds)),
        autoDeductions: draft.autoDeductions,
      };

      setSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          attendancePointEnabled: settings.enabled,
          attendanceMethod: settings.method,
          attendanceQrValiditySeconds: settings.qrValiditySeconds,
          attendanceAutoDeductions: settings.autoDeductions,
        },
        activity: [
          logEntry(
            settings.enabled
              ? `configurou o registo de ponto por ${settings.method.toLowerCase()}.`
              : 'desativou o registo de ponto.',
            'attendance'
          ),
          ...prev.activity,
        ],
      }));

      void pushAttendancePointSettings(settings).catch(
        logError('publicar configuração de ponto')
      );

      return ok();
    },
    []
  );

  // ── Views derivadas ─────────────────────────────────────────────────────────
  const departments = useMemo<Department[]>(
    () =>
      snapshot.departments.map((department) => ({
        ...department,
        employees: snapshot.employees.filter(
          (employee) => employee.department === department.name && employee.status === 'Ativo'
        ).length,
        roles: snapshot.roles.filter((role) => role.department === department.name).length,
      })),
    [snapshot.departments, snapshot.employees, snapshot.roles]
  );

  const roles = useMemo<Role[]>(
    () =>
      snapshot.roles.map((role) => ({
        ...role,
        employees: snapshot.employees.filter((employee) => employee.role === role.name).length,
      })),
    [snapshot.roles, snapshot.employees]
  );

  const value = useMemo<HrContextValue>(
    () => {
      const base: HrContextValue = {
      ready,
      permissions,
      memberRole,
      currentUserId: userId,
      employees: snapshot.employees,
      payroll: snapshot.payroll,
      attendance: snapshot.attendance,
      leaveRequests: snapshot.leaveRequests,
      shifts: snapshot.shifts.map((shift) => ({
        ...shift,
        employees: Array.from(
          new Set([
            ...shift.employeeIds,
            ...snapshot.shiftAssignments
              .filter((assignment) => assignment.shiftId === shift.id)
              .map((assignment) => assignment.employeeId),
          ])
        ).length,
      })),
      shiftAssignments: snapshot.shiftAssignments,
      events: snapshot.events,
      circulars: snapshot.circulars,
      departments,
      roles,
      settings: snapshot.settings,
      activity: snapshot.activity,
      payrollRules: snapshot.payrollRules,
      punchImports: snapshot.punchImports,

      addEmployee,
      importEmployees,
      updateEmployeesFromImport,
      updateEmployee,
      deleteEmployee,

      addPayrollEntry,
      updatePayrollEntry,
      deletePayrollEntry,
      generatePayroll,
      setPayrollStatus,
      savePayrollRulesVersion,
      addPayrollRuleOverride,
      removePayrollRuleOverride,

      addAttendance,
      updateAttendance,
      deleteAttendance,
      importPunchFile,
      justifyAttendance,

      addLeave,
      updateLeave,
      deleteLeave,
      decideLeave,
      leaveBalance,

      addShift,
      updateShift,
      deleteShift,
      addShiftAssignment,
      removeShiftAssignment,
      expectedRoster,

      addEvent,
      updateEvent,
      deleteEvent,

      addCircular,
      updateCircular,
      deleteCircular,
      publishCircular,
      archiveCircular,
      togglePinCircular,

      addDepartment,
      updateDepartment,
      deleteDepartment,

      addRole,
      updateRole,
      deleteRole,

      updateSettings,
      saveAttendanceSettings,
      };
      return guardActions(base, memberRole, permissions);
    },
    [
      ready,
      permissions,
      memberRole,
      userId,
      snapshot,
      departments,
      roles,
      addEmployee,
      importEmployees,
      updateEmployeesFromImport,
      updateEmployee,
      deleteEmployee,
      addPayrollEntry,
      updatePayrollEntry,
      deletePayrollEntry,
      generatePayroll,
      setPayrollStatus,
      savePayrollRulesVersion,
      addPayrollRuleOverride,
      removePayrollRuleOverride,
      addAttendance,
      updateAttendance,
      deleteAttendance,
      importPunchFile,
      justifyAttendance,
      addLeave,
      updateLeave,
      deleteLeave,
      decideLeave,
      leaveBalance,
      addShift,
      updateShift,
      deleteShift,
      addShiftAssignment,
      removeShiftAssignment,
      expectedRoster,
      addEvent,
      updateEvent,
      deleteEvent,
      addCircular,
      updateCircular,
      deleteCircular,
      publishCircular,
      archiveCircular,
      togglePinCircular,
      addDepartment,
      updateDepartment,
      deleteDepartment,
      addRole,
      updateRole,
      deleteRole,
      updateSettings,
      saveAttendanceSettings,
    ]
  );

  return <HrContext.Provider value={value}>{children}</HrContext.Provider>;
}

export function useHr() {
  const context = useContext(HrContext);
  if (!context) {
    throw new Error('useHr deve ser usado dentro de <HrProvider>.');
  }
  return context;
}
