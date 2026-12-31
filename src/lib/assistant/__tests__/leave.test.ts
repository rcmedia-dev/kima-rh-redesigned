import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
import {
  DEFAULT_SETTINGS,
  MOCK_ATTENDANCE,
  MOCK_CIRCULARS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_EVENTS,
  MOCK_LEAVE_REQUESTS,
  MOCK_SHIFTS,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: [],
  attendance: MOCK_ATTENDANCE,
  leaveRequests: MOCK_LEAVE_REQUESTS,
  leaveBalance: () => ({ entitlement: 22, approved: 10, pending: 0, available: 12 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  payroll: [],
  shifts: MOCK_SHIFTS,
  shiftAssignments: [],
  events: MOCK_EVENTS,
  circulars: MOCK_CIRCULARS,
  activity: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

const classify = (phrase: string) =>
  classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12', [], MOCK_SHIFTS);

describe('Assistente Kima — Licenças e Férias (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const firstName = MOCK_EMPLOYEES[0].name.split(/\s+/)[0];
    const cases: [string, string][] = [
      ['Resumo das licenças e férias', 'leave.summary'],
      ['Quantos dias de férias estão pendentes?', 'leave.pendingDays'],
      ['Que pedidos de férias foram aprovados este mês?', 'leave.approvedMonth'],
      ['Que pedidos de férias foram rejeitados?', 'leave.rejected'],
      ['Quantos pedidos existem por tipo de licença?', 'leave.byType'],
      ['Que licenças existem por departamento?', 'leave.byDepartment'],
      [`Histórico de férias de ${firstName}`, 'leave.employeeHistory'],
      ['Quais são as próximas ausências?', 'leave.upcoming'],
      ['Quem entra de férias na próxima semana?', 'leave.startsNextWeek'],
      ['Quem regressa ao trabalho esta semana?', 'leave.returningWeek'],
      ['Quais são as ausências mais longas?', 'leave.longest'],
      ['Qual é a duração média das ausências?', 'leave.avgDuration'],
      ['Quem tem o maior saldo de férias por gozar?', 'leave.balanceTop'],
      ['Quem tem o saldo de férias esgotado?', 'leave.balanceZero'],
      ['Que pedidos de licença estão sem comprovativo?', 'leave.withoutAttachment'],
      ['Que pedidos pendentes começam nos próximos 5 dias?', 'leave.pendingUrgent'],
      ['Que licenças de maternidade existem?', 'leave.maternity'],
      ['Que licenças sem vencimento existem?', 'leave.unpaid'],
      ['Há risco de cobertura por férias?', 'leave.coverageRisk'],
      ['Que pedidos de férias foram decididos recentemente?', 'leave.recentDecisions'],
    ];

    const ctx = makeContext();
    for (const [phrase, expected] of cases) {
      const c = classify(phrase);
      expect(c.intent, phrase).toBe(expected);
      const res = runAssistantQuery(c, ctx);
      expect(res.denied, phrase).toBeFalsy();
      expect(res.lead.length, phrase).toBeGreaterThan(10);
    }
  });

  it('preserva as sugestões antigas da tela Licenças e Férias', () => {
    const cases: [string, string][] = [
      ['Que pedidos de férias estão pendentes?', 'leave.list'],
      ['Quem está de férias esta semana?', 'leave.currentWeek'],
      ['Quem tem mais dias de férias disponíveis este ano?', 'leave.balances'],
      ['Existe algum departamento com sobreposição de férias?', 'leave.conflicts'],
      ['Que licenças médicas ou justificadas estão ativas?', 'leave.medical'],
      ['Quais os pedidos aprovados para o próximo mês?', 'leave.nextMonth'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });

  it('bloqueia as novas intenções sem permissão de licenças', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const res = runAssistantQuery(classify('Resumo das licenças e férias'), ctx);
    expect(res.denied).toBe(true);
  });
});
