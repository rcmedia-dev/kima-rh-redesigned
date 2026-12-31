import {
  CURRENT_PERIOD,
  type ActivityEntry,
  type AttendanceRecord,
  type CalendarEvent,
  type Circular,
  type CompanySettings,
  type Department,
  type Employee,
  type LeaveRequest,
  type PayrollEntry,
  type Role,
  type Shift,
  type ShiftAssignment,
} from '../../mockData';
import { classifyExtendedIntent, runExtendedQuery } from './extendedHandlers';
import { classifyAttendanceIntent, runAttendanceQuery } from './attendanceHandlers';
import { classifyShiftsIntent, runShiftsQuery } from './shiftsHandlers';
import { classifyLeaveIntent, runLeaveQuery } from './leaveHandlers';
import { classifyEventsIntent, runEventsQuery } from './eventsHandlers';
import { classifyPayrollIntent, runPayrollQuery } from './payrollHandlers';
import { classifyActivityIntent, runActivityQuery } from './activityHandlers';
import { classifyApprovalsIntent, runApprovalsQuery } from './approvalsHandlers';
import { classifyOverviewIntent, runOverviewQuery } from './overviewHandlers';
import { classifyEmployeesIntent, runEmployeesQuery } from './employeesHandlers';
import { classifyRolesIntent, runRolesQuery } from './rolesHandlers';
import { classifyDepartmentsIntent, runDepartmentsQuery } from './departmentsHandlers';
import { formatDateRange, formatPeriod, periodRange } from '../dates';
import { formatMoney } from '../money';
import { calculateEntry, employeeAllowanceLines } from '../payroll/calculateEntry';
import { resolveRules } from '../payroll/rulesEngine';
import type { PayrollRulesConfig } from '../payroll/types';
import { canView, type Permissions } from '../permissions';
import type { LeaveBalance } from '../../store/hr';
import {
  extractExtraAmount,
  extractPeriod,
  extractThreshold,
  findDepartmentInQuery,
  findEmployeeInQuery,
  normalizeText,
  resolveEntities,
} from './nlu/entities';
import { cleanSpokenQuery, expandSynonyms } from './nlu/text';
import { runFieldQuery } from './fields';

export {
  extractExtraAmount,
  extractPeriod,
  extractThreshold,
  findDepartmentInQuery,
  findEmployeeInQuery,
  normalizeText,
};

export type AssistantIntent =
  | 'attendance.threshold'
  | 'attendance.employeeSummary'
  | 'employees.search'
  | 'leave.list'
  | 'payroll.simulate'
  | 'overview.alerts'
  | 'overview.briefingDay'
  | 'overview.briefingWeek'
  | 'overview.briefingMonth'
  | 'overview.pulse'
  | 'overview.attendanceRate'
  | 'overview.attendanceTrend'
  | 'overview.absentToday'
  | 'overview.lateToday'
  | 'overview.workforceSummary'
  | 'overview.departmentBreakdown'
  | 'overview.turnoverRisk'
  | 'overview.expiringDocuments'
  | 'overview.dataQuality'
  | 'overview.actionQueue'
  | 'overview.payrollSnapshot'
  | 'overview.costComparison'
  | 'overview.todayAgenda'
  | 'overview.coverageCheck'
  | 'overview.recentChanges'
  | 'overview.healthScore'
  | 'approvals.summary'
  | 'approvals.stale'
  | 'approvals.priority'
  | 'approvals.briefingDay'
  | 'approvals.briefingWeek'
  | 'approvals.queueBreakdown'
  | 'approvals.byDepartment'
  | 'approvals.overdueLeave'
  | 'approvals.leaveConflicts'
  | 'approvals.insufficientBalance'
  | 'approvals.missingAttachments'
  | 'approvals.leaveByType'
  | 'approvals.safeToApprove'
  | 'approvals.payrollPending'
  | 'approvals.payrollValue'
  | 'approvals.payrollBlockers'
  | 'approvals.attendanceExceptions'
  | 'approvals.unjustifiedAbsences'
  | 'approvals.repeatExceptions'
  | 'approvals.recentDecisions'
  | 'approvals.rejectionReasons'
  | 'approvals.approvalRate'
  | 'approvals.impactSummary'
  | 'employees.expiringContracts'
  | 'employees.missingDocs'
  | 'employees.recentHires'
  | 'employees.missingCategory'
  | 'employees.summary'
  | 'employees.inactive'
  | 'employees.byContract'
  | 'employees.byWorkCenter'
  | 'employees.profile'
  | 'employees.contacts'
  | 'employees.emergencyMissing'
  | 'employees.noPhoto'
  | 'employees.expiredContracts'
  | 'employees.tenure'
  | 'employees.expiringIdDocs'
  | 'employees.dataCompleteness'
  | 'employees.genderBreakdown'
  | 'employees.educationBreakdown'
  | 'employees.ageProfile'
  | 'employees.nationalityBreakdown'
  | 'employees.salaryTop'
  | 'employees.allowancesBreakdown'
  | 'employees.portalStatus'
  | 'employees.workloadAnomalies'
  | 'roles.headcount'
  | 'roles.empty'
  | 'roles.salaryStats'
  | 'roles.summary'
  | 'roles.byLevel'
  | 'roles.byDepartment'
  | 'roles.inactive'
  | 'roles.inactiveWithPeople'
  | 'roles.noDescription'
  | 'roles.salaryGap'
  | 'roles.topPaid'
  | 'roles.salarySpread'
  | 'roles.unregistered'
  | 'roles.contractMix'
  | 'roles.duplicates'
  | 'roles.detail'
  | 'roles.absencesByRole'
  | 'roles.pendingLeaveByRole'
  | 'roles.portalAdoption'
  | 'roles.tenureByRole'
  | 'roles.missingDataByRole'
  | 'roles.singleOccupancy'
  | 'roles.growth'
  | 'departments.cost'
  | 'departments.absences'
  | 'departments.headcount'
  | 'departments.pendingLeave'
  | 'departments.noManager'
  | 'departments.summary'
  | 'departments.budgetStatus'
  | 'departments.overBudget'
  | 'departments.noBudget'
  | 'departments.inactive'
  | 'departments.noDescription'
  | 'departments.rolesBreakdown'
  | 'departments.managersList'
  | 'departments.contractMix'
  | 'departments.attendanceRate'
  | 'departments.avgSalary'
  | 'departments.costPerEmployee'
  | 'departments.tenure'
  | 'departments.recentHires'
  | 'departments.expiringContracts'
  | 'departments.portalAdoption'
  | 'departments.dataQuality'
  | 'departments.genderBreakdown'
  | 'departments.detail'
  | 'departments.unregistered'
  | 'attendance.late'
  | 'attendance.missingExit'
  | 'attendance.compareMonth'
  | 'attendance.justifications'
  | 'attendance.allSummary'
  | 'attendance.summaryDay'
  | 'attendance.summaryWeek'
  | 'attendance.perfectAttendance'
  | 'attendance.consecutiveAbsences'
  | 'attendance.unjustified'
  | 'attendance.justified'
  | 'attendance.lateMinutes'
  | 'attendance.earlyExit'
  | 'attendance.missingEntry'
  | 'attendance.sourceBreakdown'
  | 'attendance.recentImports'
  | 'attendance.noRecords'
  | 'attendance.byWeekday'
  | 'attendance.overtime'
  | 'attendance.workedHours'
  | 'attendance.onVacationRecords'
  | 'attendance.punctualityRanking'
  | 'attendance.trendDays'
  | 'attendance.notesFlagged'
  | 'attendance.anomalies'
  | 'shifts.unassigned'
  | 'shifts.today'
  | 'shifts.conflicts'
  | 'shifts.headcount'
  | 'shifts.onLeave'
  | 'shifts.late'
  | 'shifts.summary'
  | 'shifts.byPeriod'
  | 'shifts.inactive'
  | 'shifts.understaffed'
  | 'shifts.overstaffed'
  | 'shifts.coverageRate'
  | 'shifts.nightShifts'
  | 'shifts.weekendShifts'
  | 'shifts.tolerance'
  | 'shifts.duration'
  | 'shifts.byDepartment'
  | 'shifts.companyWide'
  | 'shifts.empty'
  | 'shifts.multiShift'
  | 'shifts.assignmentsWeek'
  | 'shifts.assignmentsToday'
  | 'shifts.absencesByShift'
  | 'shifts.notes'
  | 'shifts.detail'
  | 'shifts.restAlert'
  | 'leave.currentWeek'
  | 'leave.balances'
  | 'leave.conflicts'
  | 'leave.medical'
  | 'leave.nextMonth'
  | 'leave.summary'
  | 'leave.pendingDays'
  | 'leave.approvedMonth'
  | 'leave.rejected'
  | 'leave.byType'
  | 'leave.byDepartment'
  | 'leave.employeeHistory'
  | 'leave.upcoming'
  | 'leave.startsNextWeek'
  | 'leave.returningWeek'
  | 'leave.longest'
  | 'leave.avgDuration'
  | 'leave.balanceTop'
  | 'leave.balanceZero'
  | 'leave.withoutAttachment'
  | 'leave.pendingUrgent'
  | 'leave.maternity'
  | 'leave.unpaid'
  | 'leave.coverageRisk'
  | 'leave.recentDecisions'
  | 'events.week'
  | 'events.today'
  | 'events.holidays'
  | 'events.birthdays'
  | 'circulars.unread'
  | 'circulars.summary'
  | 'events.summary'
  | 'events.next'
  | 'events.cancelled'
  | 'events.pending'
  | 'events.byType'
  | 'events.byResponsible'
  | 'events.conflicts'
  | 'events.participantsTop'
  | 'events.withoutParticipants'
  | 'events.training'
  | 'events.interviews'
  | 'events.duration'
  | 'events.nextWeek'
  | 'events.weekend'
  | 'circulars.drafts'
  | 'circulars.archived'
  | 'circulars.pinned'
  | 'circulars.expiring'
  | 'circulars.byCategory'
  | 'circulars.byAudience'
  | 'payroll.inss'
  | 'payroll.irt'
  | 'payroll.drafts'
  | 'payroll.summary'
  | 'payroll.headcount'
  | 'payroll.totalGross'
  | 'payroll.totalNet'
  | 'payroll.totalDeductions'
  | 'payroll.allowances'
  | 'payroll.overtime'
  | 'payroll.absenceDeductions'
  | 'payroll.avgNet'
  | 'payroll.highestNet'
  | 'payroll.lowestNet'
  | 'payroll.byDepartment'
  | 'payroll.byStatus'
  | 'payroll.paid'
  | 'payroll.approvedUnpaid'
  | 'payroll.withoutCalculation'
  | 'payroll.employerCost'
  | 'payroll.irtBrackets'
  | 'payroll.topIrt'
  | 'payroll.variance'
  | 'activity.payroll'
  | 'activity.today'
  | 'activity.approvals'
  | 'activity.employees'
  | 'activity.settings'
  | 'activity.byActor'
  | 'activity.summary'
  | 'activity.last'
  | 'activity.countWeek'
  | 'activity.countMonth'
  | 'activity.byModule'
  | 'activity.byKind'
  | 'activity.actorTop'
  | 'activity.actorList'
  | 'activity.owners'
  | 'activity.rh'
  | 'activity.leaves'
  | 'activity.attendanceChanges'
  | 'activity.org'
  | 'activity.events'
  | 'activity.circulars'
  | 'activity.payrollApproved'
  | 'activity.weekend'
  | 'activity.byDay'
  | 'activity.deletions'
  | 'activity.creations'
  | 'settings.tax'
  | 'settings.attendance'
  | 'settings.vacation'
  | 'settings.payrollAccess'
  | 'settings.company'
  | 'settings.portal';

export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type ConfidenceSource = 'rule' | 'synonym' | 'catalog' | 'field';

export interface AssistantClassification {
  intent: AssistantIntent | null;
  label: string;
  period: string;
  periodLabel: string;
  employee: Employee | null;
  department: string | null;
  threshold: number | null;
  extra: number;
  /** Confiança 0..1 quando a cascata de voz (BM25) é a origem da intenção. */
  confidence?: number;
  /** Nível de confiança por caminho (Fase 3): regra/sinónimos/catálogo/campos. */
  confidenceLevel?: ConfidenceLevel;
  confidenceSource?: ConfidenceSource;
  /** Texto original da consulta (para a consulta genérica de campos, Fase 2). */
  query?: string;
}

export type AssistantBadgeTone = 'danger' | 'warning' | 'info' | 'success' | 'brand' | 'neutral';

export interface AssistantTableCol {
  key: string;
  label: string;
  num?: boolean;
  strong?: boolean;
}

export interface AssistantCell {
  text: string;
  sub?: string;
  badgeTone?: AssistantBadgeTone;
  csv?: string;
}

export interface AssistantTableData {
  title: string;
  subtitle: string;
  filename: string;
  columns: AssistantTableCol[];
  rows: Record<string, AssistantCell>[];
  note?: string;
}

export interface AssistantMetric {
  label: string;
  value: string;
}

export interface AssistantResult {
  intent: AssistantIntent | null;
  source: string;
  sourceModule: string;
  lead: string;
  metrics?: AssistantMetric[];
  metricsNote?: string;
  table?: AssistantTableData;
  simulationNote?: string;
  clarify?: boolean;
  denied?: boolean;
  followUps: string[];
  /** Confiança do caminho que produziu o resultado (Fase 3). */
  confidence?: ConfidenceLevel;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  label?: string;
  contextLabel?: string;
  steps?: string[];
  doneSteps?: number;
  running?: boolean;
  result?: AssistantResult;
  createdAt: string;
}

export interface AssistantTask {
  id: string;
  title: string;
  subtitle: string;
  tone: 'success' | 'warning' | 'danger';
  statusLabel: string;
  createdAt: string;
}

export interface AssistantDataContext {
  employees: Employee[];
  departments: Department[];
  roles?: Role[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  leaveBalance: (employeeId: string, year?: number) => LeaveBalance;
  payrollRules: PayrollRulesConfig;
  payroll?: PayrollEntry[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  events?: CalendarEvent[];
  circulars?: Circular[];
  activity?: ActivityEntry[];
  settings: CompanySettings;
  permissions: Permissions;
}

function classifyByRules(
  query: string,
  employees: Employee[],
  departments: Department[],
  defaultPeriod = CURRENT_PERIOD,
  roles: Role[] = [],
  shifts: Shift[] = [],
  /** Segunda tentativa (sinónimos). Uso interno. */
  retry = true,
): AssistantClassification {
  const n = normalizeText(query);
  const { employee, department, period, threshold, amount: extra } = resolveEntities(
    query,
    employees,
    departments,
    defaultPeriod,
  );
  const labelPeriod = formatPeriod(period);

  const approvals = classifyApprovalsIntent(n);
  if (approvals) {
    return {
      intent: approvals.intent,
      label: approvals.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const leave = classifyLeaveIntent(n);
  if (leave) {
    return {
      intent: leave.intent,
      label: leave.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const events = classifyEventsIntent(n);
  if (events) {
    return {
      intent: events.intent,
      label: events.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const payroll = classifyPayrollIntent(n);
  if (payroll) {
    return {
      intent: payroll.intent,
      label: payroll.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const activity = classifyActivityIntent(n);
  if (activity) {
    return {
      intent: activity.intent,
      label: activity.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const attendance = classifyAttendanceIntent(n);
  if (attendance) {
    return {
      intent: attendance.intent,
      label: attendance.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const shiftMatch = classifyShiftsIntent(n, shifts);
  if (shiftMatch) {
    return {
      intent: shiftMatch.intent,
      label: shiftMatch.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const overview = classifyOverviewIntent(n);
  if (overview) {
    return {
      intent: overview.intent,
      label: overview.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const employeesMatch = classifyEmployeesIntent(n, Boolean(employee));
  if (employeesMatch) {
    return {
      intent: employeesMatch.intent,
      label: employeesMatch.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const rolesMatch = classifyRolesIntent(n, roles);
  if (rolesMatch) {
    return {
      intent: rolesMatch.intent,
      label: rolesMatch.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const departmentsMatch = classifyDepartmentsIntent(n, departments);
  if (departmentsMatch) {
    return {
      intent: departmentsMatch.intent,
      label: departmentsMatch.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  const extended = classifyExtendedIntent(n, Boolean(employee));
  if (extended) {
    return {
      intent: extended.intent,
      label: extended.label,
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (/(folha|salario|processamento|recibo|vencimento)/.test(n) && /(simul|prepara|calcul|quanto|estim)/.test(n)) {
    return {
      intent: 'payroll.simulate',
      label: 'Simulação de folha',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (/(feria|licenca|pendente|saldo)/.test(n) && !/(faltou|faltas)/.test(n)) {
    return {
      intent: 'leave.list',
      label: 'Pedidos de férias e licenças',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (employee && /(trabalhou|dias|assiduidade|frequencia|faltou|faltas|horas|atraso|presenca)/.test(n)) {
    return {
      intent: 'attendance.employeeSummary',
      label: 'Resumo de assiduidade',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (/(falt|assiduidade|frequencia|atraso|ausenc)/.test(n) && threshold !== null) {
    return {
      intent: 'attendance.threshold',
      label: 'Análise de faltas',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (/(funcionario|colaborador|equipa|mostra|lista|pessoas|quem trabalha|departamento)/.test(n)) {
    return {
      intent: 'employees.search',
      label: 'Pesquisa de funcionários',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold,
      extra,
    };
  }

  if (/(falt|assiduidade|frequencia|atraso|ausenc)/.test(n)) {
    return {
      intent: 'attendance.threshold',
      label: 'Análise de faltas',
      period,
      periodLabel: labelPeriod,
      employee,
      department,
      threshold: 3,
      extra,
    };
  }

  // Segunda tentativa: sinónimos e frases informais (Fase 1 do plano NLU).
  // Só corre quando as regras não encontram intenção no texto original.
  if (retry) {
    const expanded = expandSynonyms(n);
    if (expanded !== n) {
      const second = classifyByRules(
        expanded,
        employees,
        departments,
        defaultPeriod,
        roles,
        shifts,
        false,
      );
      if (second.intent) {
        return {
          ...second,
          period,
          periodLabel: labelPeriod,
          employee,
          department,
          threshold,
          extra,
          confidenceLevel: 'medium',
          confidenceSource: 'synonym',
        };
      }
    }
  }

  return {
    intent: null,
    label: 'Esclarecimento',
    period,
    periodLabel: labelPeriod,
    employee,
    department,
    threshold,
    extra,
  };
}

/**
 * Classificação por regras (com limpeza de voz/números falados e segunda
 * tentativa por sinónimos). Marca a confiança do caminho: regra directa =
 * high, sinónimos = medium, sem intenção = low (Fase 3 do plano NLU).
 */
export function classifyQuery(
  query: string,
  employees: Employee[],
  departments: Department[],
  defaultPeriod = CURRENT_PERIOD,
  roles: Role[] = [],
  shifts: Shift[] = [],
  retry = true,
): AssistantClassification {
  const cleaned = cleanSpokenQuery(query);
  const result = classifyByRules(cleaned, employees, departments, defaultPeriod, roles, shifts, retry);
  return {
    ...result,
    query,
    confidenceLevel: result.confidenceLevel ?? (result.intent ? 'high' : 'low'),
    confidenceSource: result.confidenceSource ?? (result.intent ? 'rule' : undefined),
  };
}

const isJustifiedAbsence = (record: AttendanceRecord) =>
  Boolean(record.justification?.trim());

const deniedResult = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar o módulo **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

export function buildDefaultSuggestions(data: Pick<AssistantDataContext, 'employees' | 'departments' | 'permissions'>): string[] {
  const firstEmployee = data.employees.find((e) => e.status === 'Ativo') ?? data.employees[0];
  const firstDept = data.departments[0];
  const firstName = firstEmployee ? firstEmployee.name.split(/\s+/)[0] : '';
  const list: string[] = [];

  if (canView(data.permissions, 'attendance')) {
    list.push('Quem faltou mais de 3 vezes este mês?');
    if (firstName) list.push(`Quantos dias ${firstName} trabalhou este mês?`);
  }
  if (canView(data.permissions, 'employees')) {
    list.push(
      firstDept
        ? `Mostra os funcionários de ${firstDept.name}`
        : 'Mostra a lista de funcionários ativos'
    );
  }
  if (canView(data.permissions, 'leave')) {
    list.push('Que pedidos de férias estão pendentes?');
  }
  if (canView(data.permissions, 'payroll')) {
    list.push('Simula a folha deste mês');
  }

  return list;
}

function runAssistantQueryInner(
  c: AssistantClassification,
  data: AssistantDataContext
): AssistantResult {
  const activeEmployees = data.employees.filter((emp) => emp.status === 'Ativo');
  const sampleEmployee = activeEmployees[0] ?? data.employees[0];
  const sampleFirstName = sampleEmployee ? sampleEmployee.name.split(/\s+/)[0] : '';
  const sampleDept = data.departments[0]?.name;

  const followFor = (intent: AssistantIntent): string[] => {
    const out: string[] = [];
    if (intent !== 'attendance.employeeSummary' && sampleFirstName && canView(data.permissions, 'attendance')) {
      out.push(`Quantos dias ${sampleFirstName} trabalhou este mês?`);
    }
    if (intent !== 'attendance.threshold' && canView(data.permissions, 'attendance')) {
      out.push('Quem faltou mais de 3 vezes este mês?');
    }
    if (intent !== 'employees.search' && canView(data.permissions, 'employees')) {
      out.push(sampleDept ? `Mostra os funcionários de ${sampleDept}` : 'Mostra os funcionários ativos');
    }
    if (intent !== 'leave.list' && canView(data.permissions, 'leave')) {
      out.push('Que pedidos de férias estão pendentes?');
    }
    if (intent === 'payroll.simulate' && canView(data.permissions, 'payroll')) {
      return [
        'Simula a folha com +50000 Kz',
        ...(canView(data.permissions, 'attendance') ? ['Quem faltou mais de 3 vezes este mês?'] : []),
      ];
    }
    return out.slice(0, 2);
  };

  // Auditoria da equipa (activity.*): módulo 'settings' no catálogo; os
  // handlers de atividade não verificam permissão por si, por isso o portão
  // fica aqui, antes de qualquer execução.
  if (c.intent?.startsWith('activity.') && !canView(data.permissions, 'settings')) {
    return deniedResult('Atividade da equipa', c.intent);
  }

  if (c.intent === 'attendance.threshold') {
    if (!canView(data.permissions, 'attendance')) {
      return deniedResult('Frequência', c.intent);
    }
    const limit = c.threshold ?? 3;
    const periodPrefix = c.period;
    const periodRecords = data.attendance.filter((rec) => rec.date.startsWith(periodPrefix));
    const range = periodRange(periodPrefix);
    const todayIso = new Date().toISOString().slice(0, 10);
    const cutoff = range && range.end < todayIso ? range.end : todayIso;

    const counts = activeEmployees.map((emp) => {
      const recs = periodRecords.filter((rec) => rec.employeeId === emp.id && rec.date <= cutoff);
      let unjust = 0;
      let just = 0;
      let late = 0;
      let worked = 0;
      for (const rec of recs) {
        if (rec.status === 'Ausente') {
          if (isJustifiedAbsence(rec)) just += 1;
          else unjust += 1;
        } else if (rec.status === 'Atraso') {
          late += 1;
          worked += 1;
        } else if (rec.status === 'Presente') {
          worked += 1;
        }
      }
      const total = unjust + just;
      return { emp, unjust, just, late, worked, total, recorded: recs.length };
    });

    counts.sort((a, b) => b.total - a.total || b.unjust - a.unjust || b.late - a.late);
    const overLimit = counts.filter((item) => item.total > limit);
    const rows: Record<string, AssistantCell>[] = counts.slice(0, 25).map((item) => ({
      name: {
        text: item.emp.name,
        sub: `${item.emp.employeeNumber || '—'} · ${item.emp.department || 'Sem departamento'}`,
        csv: item.emp.name,
      },
      unjust: { text: String(item.unjust) },
      just: { text: String(item.just) },
      late: { text: String(item.late) },
      recorded: { text: String(item.recorded) },
      state:
        item.total > limit
          ? { text: 'Analisar', badgeTone: 'danger' }
          : { text: 'Dentro do limite', badgeTone: 'success' },
    }));

    const lead =
      periodRecords.length === 0
        ? `Não existem registos de frequência em **${c.periodLabel}**. Registe ou importe o ponto para analisar faltas.`
        : `Em **${c.periodLabel}**, encontrei **${overLimit.length} ${
            overLimit.length === 1 ? 'funcionário acima' : 'funcionários acima'
          } do limite de ${limit} ${limit === 1 ? 'falta' : 'faltas'}**. Dias sem registo não são contados como ausência.`;

    return {
      intent: c.intent,
      source: `Frequência · ${c.periodLabel}`,
      sourceModule: 'Frequência',
      lead,
      table:
        rows.length > 0
          ? {
              title: `Análise de faltas — ${c.periodLabel}`,
              subtitle: `Faltas = injustificadas + justificadas (limite: > ${limit}). Dias sem registo não contam como falta.`,
              filename: `assistente-faltas-${c.period}`,
              columns: [
                { key: 'name', label: 'Funcionário', strong: true },
                { key: 'unjust', label: 'Injust.', num: true },
                { key: 'just', label: 'Just.', num: true },
                { key: 'late', label: 'Atrasos', num: true },
                { key: 'recorded', label: 'Registos', num: true },
                { key: 'state', label: 'Estado' },
              ],
              rows,
              note:
                counts.length > 25
                  ? `A mostrar os 25 primeiros de ${counts.length} colaboradores ativos (ordenados por total de faltas).`
                  : 'Dados lidos em tempo real do módulo de Frequência (apenas leitura).',
            }
          : undefined,
      followUps: followFor(c.intent),
    };
  }

  if (c.intent === 'attendance.employeeSummary' && c.employee) {
    if (!canView(data.permissions, 'attendance')) {
      return deniedResult('Frequência', c.intent);
    }
    const emp = c.employee;
    const recs = data.attendance.filter(
      (rec) => rec.employeeId === emp.id && rec.date.startsWith(c.period)
    );
    let worked = 0;
    let unjust = 0;
    let just = 0;
    let late = 0;
    let vacation = 0;
    for (const rec of recs) {
      if (rec.status === 'Presente') worked += 1;
      else if (rec.status === 'Atraso') {
        worked += 1;
        late += 1;
      } else if (rec.status === 'Ausente') {
        if (isJustifiedAbsence(rec)) just += 1;
        else unjust += 1;
      } else if (rec.status === 'Férias') {
        vacation += 1;
      }
    }
    const denom = worked + unjust + just;
    const util = denom > 0 ? Math.round((worked / denom) * 100) : null;
    const year = Number(c.period.slice(0, 4)) || new Date().getFullYear();
    const balance = data.leaveBalance(emp.id, year);

    return {
      intent: c.intent,
      source: `Frequência · ${c.periodLabel} · ${emp.name}`,
      sourceModule: 'Frequência',
      lead: `**${emp.name}** (${emp.employeeNumber || '—'} · ${emp.department || 'Sem departamento'} · ${
        emp.role || 'Sem cargo'
      }) trabalhou **${worked} ${worked === 1 ? 'dia' : 'dias'}** em ${c.periodLabel}.`,
      metrics: [
        { label: 'Dias trabalhados', value: String(worked) },
        { label: 'Faltas injustificadas', value: String(unjust) },
        { label: 'Faltas justificadas', value: String(just) },
        { label: 'Atrasos', value: String(late) },
      ],
      metricsNote: `${
        util !== null ? `Presença ≈ ${util}% dos dias registados.` : 'Sem registos de trabalho/falta neste período.'
      }${vacation > 0 ? ` ${vacation} dia(s) marcados como férias.` : ''} Saldo de férias (${year}): ${
        balance.available
      } de ${balance.entitlement} dias disponíveis.`,
      followUps: followFor(c.intent),
    };
  }

  if (c.intent === 'employees.search') {
    if (!canView(data.permissions, 'employees')) {
      return deniedResult('Funcionários', c.intent);
    }
    const filtered = data.employees
      .filter((emp) => !c.department || emp.department === c.department)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'Ativo' ? -1 : 1;
        return a.name.localeCompare(b.name, 'pt');
      });

    const workedByEmp = new Map<string, number>();
    if (canView(data.permissions, 'attendance')) {
      for (const rec of data.attendance) {
        if (!rec.date.startsWith(c.period)) continue;
        if (rec.status === 'Presente' || rec.status === 'Atraso') {
          workedByEmp.set(rec.employeeId, (workedByEmp.get(rec.employeeId) ?? 0) + 1);
        }
      }
    }

    const showWorked = canView(data.permissions, 'attendance');
    const columns: AssistantTableCol[] = [
      { key: 'name', label: 'Funcionário', strong: true },
      { key: 'dept', label: 'Departamento' },
      { key: 'role', label: 'Cargo' },
      ...(showWorked ? [{ key: 'worked', label: `Dias (${c.periodLabel.split(' ')[0]})`, num: true }] : []),
      { key: 'state', label: 'Estado' },
    ];

    const rows: Record<string, AssistantCell>[] = filtered.map((emp) => ({
      name: {
        text: emp.name,
        sub: emp.employeeNumber || '—',
        csv: emp.name,
      },
      dept: { text: emp.department || '—' },
      role: { text: emp.role || '—' },
      ...(showWorked ? { worked: { text: `${workedByEmp.get(emp.id) ?? 0} d` } } : {}),
      state: {
        text: emp.status,
        badgeTone: emp.status === 'Ativo' ? 'success' : 'neutral',
      },
    }));

    return {
      intent: c.intent,
      source: `Funcionários · ${c.department ?? 'toda a empresa'}`,
      sourceModule: 'Funcionários',
      lead: `Encontrei **${filtered.length} ${filtered.length === 1 ? 'funcionário' : 'funcionários'}**${
        c.department ? ` em **${c.department}**` : ''
      }.`,
      table:
        rows.length > 0
          ? {
              title: c.department ? `Funcionários — ${c.department}` : 'Funcionários',
              subtitle: `${filtered.length} resultado(s) da base real`,
              filename: `assistente-funcionarios-${c.department ? normalizeText(c.department) : 'todos'}`,
              columns,
              rows,
            }
          : undefined,
      followUps: followFor(c.intent),
    };
  }

  if (c.intent === 'leave.list') {
    if (!canView(data.permissions, 'leave')) {
      return deniedResult('Licenças e Férias', c.intent);
    }
    const ordered = [...data.leaveRequests].sort((a, b) => {
      const rank = (s: LeaveRequest['status']) => (s === 'Pendente' ? 0 : s === 'Aprovada' ? 1 : 2);
      const diff = rank(a.status) - rank(b.status);
      return diff !== 0 ? diff : b.startDate.localeCompare(a.startDate);
    });
    const pendingCount = ordered.filter((req) => req.status === 'Pendente').length;

    const rows: Record<string, AssistantCell>[] = ordered.slice(0, 30).map((req) => ({
      name: {
        text: req.employee,
        sub: req.department || '—',
        csv: req.employee,
      },
      type: { text: req.type },
      period: { text: formatDateRange(req.startDate, req.endDate) },
      days: { text: String(req.workingDays) },
      state: {
        text: req.status,
        badgeTone:
          req.status === 'Pendente' ? 'warning' : req.status === 'Aprovada' ? 'success' : 'danger',
      },
    }));

    return {
      intent: c.intent,
      source: `Licenças e Férias · ${c.periodLabel}`,
      sourceModule: 'Licenças e Férias',
      lead:
        pendingCount === 0
          ? `Não há pedidos pendentes neste momento. Total registado: **${ordered.length}**.`
          : `Há **${pendingCount} ${pendingCount === 1 ? 'pedido pendente' : 'pedidos pendentes'}** à espera de decisão. Nada foi aprovado automaticamente.`,
      table:
        rows.length > 0
          ? {
              title: 'Pedidos de férias e licenças',
              subtitle: `${pendingCount} pendente(s) de decisão do RH`,
              filename: `assistente-licencas-${c.period}`,
              columns: [
                { key: 'name', label: 'Funcionário', strong: true },
                { key: 'type', label: 'Tipo' },
                { key: 'period', label: 'Período' },
                { key: 'days', label: 'Dias úteis', num: true },
                { key: 'state', label: 'Estado' },
              ],
              rows,
              note: 'O Assistente não aprova pedidos — apenas lista. A decisão continua em Aprovações ou Licenças e Férias.',
            }
          : undefined,
      followUps: followFor(c.intent),
    };
  }

  if (c.intent === 'payroll.simulate') {
    if (!canView(data.permissions, 'payroll')) {
      return deniedResult('Folha de Pagamento', c.intent);
    }
    const targetList = c.employee ? [c.employee] : activeEmployees.slice(0, 10);
    let totalNet = 0;
    let totalBase = 0;

    const rows: Record<string, AssistantCell>[] = targetList.map((emp) => {
      const resolved = resolveRules({
        config: data.payrollRules,
        period: c.period,
        category: emp.professionalCategory,
        employeeId: emp.id,
      });
      const base = (emp.salary || 0) + c.extra;
      totalBase += base;

      if (!resolved) {
        totalNet += base;
        return {
          name: { text: emp.name, sub: emp.department || '—', csv: emp.name },
          base: { text: `${formatMoney(base)} AOA` },
          deductions: { text: 'Regras indisponíveis' },
          net: { text: `${formatMoney(base)} AOA` },
        };
      }

      const calc = calculateEntry({
        employee: emp,
        period: c.period,
        salary: base,
        allowanceLines: employeeAllowanceLines(emp),
        rules: resolved.rules,
        ruleSetId: resolved.globalVersion.id,
        ruleVersion: resolved.globalVersion.version,
        attendance: data.attendance,
        shifts: data.shifts,
        shiftAssignments: data.shiftAssignments,
        attendanceAutoDeductions: data.settings.attendanceAutoDeductions !== false,
      });

      const inss = calc?.calculation.inssEmployee ?? 0;
      const irt = calc?.calculation.irt ?? 0;
      const absences = calc?.absenceDeductions ?? 0;
      const net = calc?.calculation.net ?? base;
      totalNet += net;

      return {
        name: { text: emp.name, sub: emp.department || '—', csv: emp.name },
        base: { text: `${formatMoney(base)} AOA` },
        deductions: {
          text: `IRT ${formatMoney(irt)} · INSS ${formatMoney(inss)}`,
          sub: absences > 0 ? `Faltas ${formatMoney(absences)} AOA` : undefined,
          csv: `IRT ${formatMoney(irt)} | INSS ${formatMoney(inss)} | Faltas ${formatMoney(absences)}`,
        },
        net: { text: `${formatMoney(net)} AOA` },
      };
    });

    return {
      intent: c.intent,
      source: `Folha de Pagamento · simulação · ${c.periodLabel}`,
      sourceModule: 'Folha de Pagamento',
      lead: `Preparei uma **simulação** da folha de ${c.periodLabel}${
        c.extra > 0 ? ` com **+${formatMoney(c.extra)} AOA** ao salário base` : ''
      }. Valores calculados em memória pelo motor salarial oficial — **nada foi gravado nem pago**.`,
      metrics: [
        { label: 'Colaboradores simulados', value: String(targetList.length) },
        { label: 'Base simulada', value: `${formatMoney(totalBase)} AOA` },
        { label: 'Líquido estimado', value: `${formatMoney(totalNet)} AOA` },
        { label: 'Acréscimo teste', value: c.extra > 0 ? `+${formatMoney(c.extra)} AOA` : '0 AOA' },
      ],
      table:
        rows.length > 0
          ? {
              title: `Simulação de folha — ${c.periodLabel}`,
              subtitle: `${targetList.length} colaborador(es) ativo(s)${
                c.extra > 0 ? ` · +${formatMoney(c.extra)} AOA ao salário base` : ''
              }`,
              filename: `assistente-simulacao-folha-${c.period}`,
              columns: [
                { key: 'name', label: 'Funcionário', strong: true },
                { key: 'base', label: 'Base (AOA)', num: true },
                { key: 'deductions', label: 'Descontos (INSS / IRT / Faltas)' },
                { key: 'net', label: 'Líquido est.', num: true, strong: true },
              ],
              rows,
            }
          : undefined,
      simulationNote:
        'Simulação apenas. Os valores utilizam as regras publicadas de INSS, IRT e frequência da sua empresa, sem criar lançamentos nem alterar a folha oficial.',
      followUps: followFor(c.intent),
    };
  }

  const approvalsResult = runApprovalsQuery(c, data);
  if (approvalsResult) return approvalsResult;

  const overviewResult = runOverviewQuery(c, data);
  if (overviewResult) return overviewResult;

  const employeesResult = runEmployeesQuery(c, data);
  if (employeesResult) return employeesResult;

  const rolesResult = runRolesQuery(c, data);
  if (rolesResult) return rolesResult;

  const departmentsResult = runDepartmentsQuery(c, data);
  if (departmentsResult) return departmentsResult;

  const leaveResult = runLeaveQuery(c, data);
  if (leaveResult) return leaveResult;

  const eventsResult = runEventsQuery(c, data);
  if (eventsResult) return eventsResult;

  const payrollResult = runPayrollQuery(c, data);
  if (payrollResult) return payrollResult;

  const activityResult = runActivityQuery(c, data);
  if (activityResult) return activityResult;

  const attendanceResult = runAttendanceQuery(c, data);
  if (attendanceResult) return attendanceResult;

  const shiftsResult = runShiftsQuery(c, data);
  if (shiftsResult) return shiftsResult;

  const extendedResult = runExtendedQuery(c, data);
  if (extendedResult) return extendedResult;

  // Último recurso antes do esclarecimento: consulta genérica de campos
  // simples (Fase 2), só leitura e com permissão verificada em fields.ts.
  if (c.query) {
    const fieldResult = runFieldQuery(c.query, data, c.period);
    if (fieldResult) return fieldResult;
  }

  return {
    intent: null,
    source: 'Esclarecimento',
    sourceModule: 'Assistente Kima',
    lead: 'Para não inventar uma resposta, prefiro esclarecer:',
    clarify: true,
    followUps: buildDefaultSuggestions(data).slice(0, 3),
  };
}

/**
 * Execução pública: anexa a confiança do caminho (Fase 3) e nunca executa
 * intenções de baixa confiança vindas do catálogo — em vez disso, pede
 * esclarecimento com opções válidas para o utilizador.
 */
export function runAssistantQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult {
  const level: ConfidenceLevel = c.confidenceLevel ?? (c.intent ? 'high' : 'low');

  if (level === 'low' && c.intent && c.confidenceSource === 'catalog') {
    return {
      intent: c.intent,
      source: 'Esclarecimento',
      sourceModule: 'Assistente Kima',
      lead: `Não tenho confiança suficiente para responder a isso. Quis dizer **${c.label}**? Escolha uma destas opções:`,
      clarify: true,
      confidence: 'low',
      followUps: buildDefaultSuggestions(data).slice(0, 3),
    };
  }

  const result = runAssistantQueryInner(c, data);
  return result.confidence ? result : { ...result, confidence: level };
}
