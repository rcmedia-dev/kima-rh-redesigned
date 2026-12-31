import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
import { runOverviewQuery } from '../overviewHandlers';
import {
  DEFAULT_SETTINGS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  type AttendanceRecord,
  type LeaveRequest,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: [],
  attendance: [],
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 0, pending: 0, available: 22 }),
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

describe('Assistente Kima — Visão Geral (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisão com existentes', () => {
    const cases: [string, string][] = [
      ['Dá-me a visão geral de hoje', 'overview.briefingDay'],
      ['Visão geral da semana', 'overview.briefingWeek'],
      ['Gera a visão geral do mês', 'overview.briefingMonth'],
      ['Como está o pulso da equipa esta semana?', 'overview.pulse'],
      ['Qual é a taxa de assiduidade este mês?', 'overview.attendanceRate'],
      ['Qual é a tendência de presenças nos últimos 6 meses?', 'overview.attendanceTrend'],
      ['Quem não veio hoje?', 'overview.absentToday'],
      ['Quem chegou atrasado hoje?', 'overview.lateToday'],
      ['Resume o quadro da empresa', 'overview.workforceSummary'],
      ['Como está a equipa dividida por departamento?', 'overview.departmentBreakdown'],
      ['Que riscos de renovação ou saída temos?', 'overview.turnoverRisk'],
      ['Que documentos estão a caducar?', 'overview.expiringDocuments'],
      ['Qual é a qualidade dos nossos dados?', 'overview.dataQuality'],
      ['O que devo fazer primeiro hoje?', 'overview.actionQueue'],
      ['Resumo da folha deste mês', 'overview.payrollSnapshot'],
      ['Compara o custo de pessoal com o mês passado', 'overview.costComparison'],
      ['O que acontece hoje na empresa?', 'overview.todayAgenda'],
      ['Há algum departamento com pouca gente hoje?', 'overview.coverageCheck'],
      ['O que mudou na aplicação nos últimos dias?', 'overview.recentChanges'],
      ['Qual é a saúde geral do RH?', 'overview.healthScore'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent, phrase).toBe(expected);
    }

    // Não interfere com intenções já existentes
    expect(classifyQuery('Simula a folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('payroll.simulate');
    expect(classifyQuery('Que pedidos de férias estão pendentes?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('leave.list');
    expect(classifyQuery('Que eventos há hoje?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('events.today');
    expect(classifyQuery('Qual é o total de INSS deste mês?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('payroll.inss');
  });

  it('gera briefings do dia, semana e mês e omite secções restritas sem vazar dados', () => {
    const today = '2026-12-16';
    const emp = MOCK_EMPLOYEES[0];
    const att: AttendanceRecord[] = [
      { id: '1', employeeId: emp.id, employee: emp.name, department: emp.department, date: today, entry: '08:00', exit: '17:00', status: 'Presente', notes: '' },
      { id: '2', employeeId: emp.id, employee: emp.name, department: emp.department, date: '2026-12-15', entry: '', exit: '', status: 'Ausente', notes: '' },
    ];
    const leave: LeaveRequest[] = [
      {
        id: 'l1', employeeId: emp.id, employee: emp.name, department: emp.department,
        type: 'Férias', startDate: '2026-12-20', endDate: '2026-12-22',
        days: 3, workingDays: 3, status: 'Pendente', reason: '', attachmentName: '',
      },
    ];
    const ctx = makeContext({ attendance: att, leaveRequests: leave });

    const dayCls = classifyQuery('Dá-me a visão geral de hoje', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const dayRes = runOverviewQuery(dayCls, ctx, today)!;
    expect(dayRes.sourceModule).toBe('Visão Geral');
    expect(dayRes.lead).toContain('1 presentes');
    expect(dayRes.lead).toContain('1 pedido(s) pendente(s)');

    const weekCls = classifyQuery('Visão geral da semana', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const weekRes = runOverviewQuery(weekCls, ctx, today)!;
    expect(weekRes.lead).toContain('50%');

    const monthRestricted = runOverviewQuery(
      classifyQuery('Gera a visão geral do mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12'),
      makeContext({ permissions: NO_PERMISSIONS }),
      today,
    )!;
    expect(monthRestricted.metricsNote).toContain('Secções omitidas por permissão');
    expect(monthRestricted.table?.rows.length).toBe(0);
  });

  it('bloqueia comandos exclusivos de módulo quando falta permissão', () => {
    const cls = classifyQuery('Resumo da folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runAssistantQuery(cls, makeContext({ permissions: NO_PERMISSIONS }));
    expect(res.denied).toBe(true);
  });

  it('calcula o healthScore (0–100) com os pesos 30/20/20/15/15', () => {
    const today = '2026-12-16';
    const cls = classifyQuery('Qual é a saúde geral do RH?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runOverviewQuery(cls, makeContext(), today)!;
    expect(res.metrics?.[0].label).toBe('Pontuação global');
    const score = parseInt(res.metrics?.[0].value.split('/')[0] ?? '-1', 10);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
    expect(res.table?.rows.length).toBe(5);
  });

  it('detecta departamento abaixo do limiar de 75% em coverageCheck', () => {
    const today = '2026-12-16';
    const targetDept = MOCK_EMPLOYEES[0].department;
    const deptEmps = MOCK_EMPLOYEES.filter((e) => e.status === 'Ativo' && e.department === targetDept);
    const leaveRequests: LeaveRequest[] = deptEmps.map((e, i) => ({
      id: `cov-${i}`, employeeId: e.id, employee: e.name, department: e.department,
      type: 'Férias', startDate: today, endDate: today,
      days: 1, workingDays: 1, status: 'Aprovada', reason: '', attachmentName: '',
    }));

    const cls = classifyQuery('Há algum departamento com pouca gente hoje?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runOverviewQuery(cls, makeContext({ leaveRequests }), today)!;
    expect(res.lead).toContain(targetDept);
    expect(res.lead).toContain('0%');
  });
});
