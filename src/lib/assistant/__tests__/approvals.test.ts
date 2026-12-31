import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
import { runApprovalsQuery } from '../approvalsHandlers';
import {
  DEFAULT_SETTINGS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  type AttendanceRecord,
  type LeaveRequest,
  type PayrollEntry,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: [],
  attendance: [],
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 0, pending: 0, available: 10 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  payroll: [],
  shifts: [],
  shiftAssignments: [],
  events: [],
  circulars: [],
  activity: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

describe('Assistente Kima — Aprovações (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisão com existentes', () => {
    const cases: [string, string][] = [
      ['Resumo de aprovações de hoje', 'approvals.briefingDay'],
      ['Aprovações desta semana', 'approvals.briefingWeek'],
      ['Como está dividida a fila de aprovações?', 'approvals.queueBreakdown'],
      ['Que departamentos têm mais aprovações pendentes?', 'approvals.byDepartment'],
      ['Que pedidos já deviam ter sido decididos?', 'approvals.overdueLeave'],
      ['Que pedidos pendentes têm conflito de equipa?', 'approvals.leaveConflicts'],
      ['Algum pedido pendente excede o saldo de férias?', 'approvals.insufficientBalance'],
      ['Que pedidos pendentes estão sem anexo?', 'approvals.missingAttachments'],
      ['Separa os pedidos pendentes por tipo', 'approvals.leaveByType'],
      ['Que pedidos posso aprovar sem risco?', 'approvals.safeToApprove'],
      ['Que lançamentos de folha aguardam aprovação?', 'approvals.payrollPending'],
      ['Qual é o valor total da folha por aprovar?', 'approvals.payrollValue'],
      ['Há algum impedimento nos rascunhos da folha?', 'approvals.payrollBlockers'],
      ['Que exceções de ponto preciso de rever?', 'approvals.attendanceExceptions'],
      ['Que faltas ainda não têm justificação?', 'approvals.unjustifiedAbsences'],
      ['Quem tem mais exceções de ponto por rever?', 'approvals.repeatExceptions'],
      ['Que pedidos já aprovei ou rejeitei recentemente?', 'approvals.recentDecisions'],
      ['Porque é que rejeitamos pedidos?', 'approvals.rejectionReasons'],
      ['Qual é a taxa de aprovação de pedidos?', 'approvals.approvalRate'],
      ['Qual é o impacto total se eu aprovar tudo?', 'approvals.impactSummary'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent, phrase).toBe(expected);
    }

    // Preserva intenções existentes
    expect(classifyQuery('Dá-me a visão geral de hoje', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('overview.briefingDay');
    expect(classifyQuery('Visão geral da semana', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('overview.briefingWeek');
    expect(classifyQuery('Simula a folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('payroll.simulate');
    expect(classifyQuery('Que pedidos de férias estão pendentes?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('leave.list');
    expect(classifyQuery('Que pedidos estão pendentes há mais de 3 dias?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('approvals.stale');
    expect(classifyQuery('Resume tudo o que está à espera de aprovação', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('approvals.summary');
  });

  it('avalia safeToApprove exigindo anexo obrigatório apenas em Médica e Maternidade', () => {
    const today = '2026-12-16';
    const [e1, e2, e3, e4] = MOCK_EMPLOYEES;
    const leaveRequests: LeaveRequest[] = [
      // Seguro: férias sem conflito, 5 <= 10 saldo, sem anexo
      {
        id: 'l-safe', employeeId: e1.id, employee: e1.name, department: 'DeptA',
        type: 'Férias', startDate: '2027-01-10', endDate: '2027-01-14',
        days: 5, workingDays: 5, status: 'Pendente', reason: '', attachmentName: '',
      },
      // Alerta: saldo insuficiente (15 > 10)
      {
        id: 'l-bal', employeeId: e2.id, employee: e2.name, department: 'DeptB',
        type: 'Férias', startDate: '2027-01-10', endDate: '2027-01-24',
        days: 15, workingDays: 15, status: 'Pendente', reason: '', attachmentName: '',
      },
      // Alerta: médica sem anexo
      {
        id: 'l-med', employeeId: e3.id, employee: e3.name, department: 'DeptC',
        type: 'Médica', startDate: '2027-01-10', endDate: '2027-01-12',
        days: 3, workingDays: 3, status: 'Pendente', reason: '', attachmentName: '',
      },
      // Seguro: médica com anexo
      {
        id: 'l-med-ok', employeeId: e4.id, employee: e4.name, department: 'DeptD',
        type: 'Médica', startDate: '2027-01-10', endDate: '2027-01-12',
        days: 3, workingDays: 3, status: 'Pendente', reason: '', attachmentName: 'atestado.pdf',
      },
    ];

    const cls = classifyQuery('Que pedidos posso aprovar sem risco?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runApprovalsQuery(cls, makeContext({ leaveRequests }), today)!;
    expect(res.lead).toContain('2 de 4 pedido(s)');
    expect(res.metrics?.[0].value).toBe('2');
    expect(res.metrics?.[1].value).toBe('2');
  });

  it('consolida as 3 filas em queueBreakdown e impactSummary e respeita RBAC', () => {
    const today = '2026-12-16';
    const emp = { ...MOCK_EMPLOYEES[0], iban: '', nif: '123456789' };
    const leaveRequests: LeaveRequest[] = [
      {
        id: 'l1', employeeId: emp.id, employee: emp.name, department: emp.department,
        type: 'Férias', startDate: '2026-12-18', endDate: '2026-12-20',
        days: 3, workingDays: 3, status: 'Pendente', reason: '', attachmentName: '',
      },
    ];
    const payroll: PayrollEntry[] = [
      {
        id: 'p1', employeeId: emp.id, period: '2026-12', employee: emp.name,
        role: emp.role, department: emp.department, salary: 300000, allowances: 50000,
        deductions: 0, overtime: 0, absenceDeductions: 0, status: 'Rascunho', notes: '',
      },
    ];
    const attendance: AttendanceRecord[] = [
      { id: 'a1', employeeId: emp.id, employee: emp.name, department: emp.department, date: today, entry: '', exit: '', status: 'Ausente', notes: '' },
    ];

    const ctx = makeContext({ employees: [emp], leaveRequests, payroll, attendance });

    const qRes = runApprovalsQuery(
      classifyQuery('Como está dividida a fila de aprovações?', [emp], MOCK_DEPARTMENTS, '2026-12'),
      ctx,
      today,
    )!;
    expect(qRes.metrics?.[0].value).toBe('3');

    const impactRes = runApprovalsQuery(
      classifyQuery('Qual é o impacto total se eu aprovar tudo?', [emp], MOCK_DEPARTMENTS, '2026-12'),
      ctx,
      today,
    )!;
    expect(impactRes.lead).toContain('3 dias úteis');
    expect(impactRes.lead).toContain('350');

    const blockersRes = runApprovalsQuery(
      classifyQuery('Há algum impedimento nos rascunhos da folha?', [emp], MOCK_DEPARTMENTS, '2026-12'),
      ctx,
      today,
    )!;
    expect(blockersRes.lead).toContain('1 rascunho(s) com alerta');
    expect(blockersRes.table?.rows[0].issue.text).toContain('sem IBAN');

    // RBAC
    const deniedRes = runAssistantQuery(
      classifyQuery('Qual é o valor total da folha por aprovar?', [emp], MOCK_DEPARTMENTS, '2026-12'),
      makeContext({ permissions: NO_PERMISSIONS }),
    );
    expect(deniedRes.denied).toBe(true);
  });

  it('calcula histórico, motivos de rejeição e taxa de aprovação', () => {
    const today = '2026-12-16';
    const [e1, e2, e3] = MOCK_EMPLOYEES;
    const leaveRequests: LeaveRequest[] = [
      {
        id: 'd1', employeeId: e1.id, employee: e1.name, department: e1.department,
        type: 'Férias', startDate: '2026-11-10', endDate: '2026-11-12',
        days: 3, workingDays: 3, status: 'Aprovada', reason: '', attachmentName: '',
        decidedAt: '2026-11-05', decisionNote: 'Sem conflitos',
      },
      {
        id: 'd2', employeeId: e2.id, employee: e2.name, department: e2.department,
        type: 'Férias', startDate: '2026-11-15', endDate: '2026-11-17',
        days: 3, workingDays: 3, status: 'Aprovada', reason: '', attachmentName: '',
        decidedAt: '2026-11-06',
      },
      {
        id: 'd3', employeeId: e3.id, employee: e3.name, department: e3.department,
        type: 'Médica', startDate: '2026-11-20', endDate: '2026-11-21',
        days: 2, workingDays: 2, status: 'Rejeitada', reason: '', attachmentName: '',
        decidedAt: '2026-11-18', decisionNote: 'Documento de justificação em falta.',
      },
    ];
    const ctx = makeContext({ leaveRequests });

    const rateRes = runApprovalsQuery(
      classifyQuery('Qual é a taxa de aprovação de pedidos?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12'),
      ctx,
      today,
    )!;
    expect(rateRes.lead).toContain('67%');

    const rejRes = runApprovalsQuery(
      classifyQuery('Porque é que rejeitamos pedidos?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12'),
      ctx,
      today,
    )!;
    expect(rejRes.lead).toContain('Documento de justificação em falta.');
  });
});
