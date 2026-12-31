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
  MOCK_PAYROLL,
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
  payroll: MOCK_PAYROLL,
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

describe('Assistente Kima — Folha de Pagamento (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const cases: [string, string][] = [
      ['Panorama da folha deste mês', 'payroll.summary'],
      ['Quantos lançamentos de folha existem este mês?', 'payroll.headcount'],
      ['Qual é a massa salarial bruta deste mês?', 'payroll.totalGross'],
      ['Qual é o total líquido da folha?', 'payroll.totalNet'],
      ['Qual é o total de descontos da folha?', 'payroll.totalDeductions'],
      ['Qual é o total de subsídios da folha?', 'payroll.allowances'],
      ['Qual é o total de horas extra pagas?', 'payroll.overtime'],
      ['Quanto foi descontado por faltas na folha?', 'payroll.absenceDeductions'],
      ['Qual é o líquido médio da folha?', 'payroll.avgNet'],
      ['Quem recebe o maior líquido este mês?', 'payroll.highestNet'],
      ['Quem recebe o menor líquido este mês?', 'payroll.lowestNet'],
      ['Qual é o custo da folha por departamento?', 'payroll.byDepartment'],
      ['Quantos lançamentos estão em rascunho, aprovados ou pagos?', 'payroll.byStatus'],
      ['Que lançamentos já foram pagos este mês?', 'payroll.paid'],
      ['Que lançamentos estão aprovados mas ainda não foram pagos?', 'payroll.approvedUnpaid'],
      ['Que lançamentos não têm cálculo do motor?', 'payroll.withoutCalculation'],
      ['Qual é o custo total para a empresa com a folha?', 'payroll.employerCost'],
      ['Quais os escalões de IRT usados na folha?', 'payroll.irtBrackets'],
      ['Quem paga mais IRT este mês?', 'payroll.topIrt'],
      ['Compara a folha deste mês com o mês passado', 'payroll.variance'],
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

  it('preserva as sugestões antigas da tela Folha de Pagamento', () => {
    const cases: [string, string][] = [
      ['Simula a folha deste mês', 'payroll.simulate'],
      ['Qual é o total de INSS (trabalhador e empresa) deste mês?', 'payroll.inss'],
      ['Qual é o total de IRT apurado neste período?', 'payroll.irt'],
      ['Que lançamentos ainda estão em rascunho ou sem IBAN?', 'payroll.drafts'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });

  it('bloqueia as novas intenções sem permissão de folha', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const res = runAssistantQuery(classify('Panorama da folha deste mês'), ctx);
    expect(res.denied).toBe(true);
  });
});
