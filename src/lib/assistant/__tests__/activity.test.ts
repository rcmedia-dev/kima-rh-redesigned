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
  type ActivityEntry,
} from '../../../mockData';
import { ALL_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const ACTIVITY: ActivityEntry[] = [
  { id: 'a1', at: '2026-12-02T10:00:00Z', actor: 'Ana', message: 'aprovou a folha de novembro', kind: 'payroll', actorRole: 'owner', module: 'Folha' },
  { id: 'a2', at: '2026-12-03T11:00:00Z', actor: 'Rui', message: 'eliminou um registo de ponto', kind: 'attendance', actorRole: 'rh', module: 'Frequência' },
  { id: 'a3', at: '2026-12-05T09:00:00Z', actor: 'Ana', message: 'admitiu João Silva', kind: 'employee', actorRole: 'owner', module: 'Funcionários' },
  { id: 'a4', at: '2026-12-06T15:00:00Z', actor: 'Rui', message: 'aprovou um pedido de férias', kind: 'leave', actorRole: 'rh', module: 'Férias' },
  { id: 'a5', at: '2026-12-07T12:00:00Z', actor: 'Ana', message: 'criou um comunicado interno', kind: 'circular', actorRole: 'owner', module: 'Comunicados' },
];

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
  activity: ACTIVITY,
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

const classify = (phrase: string) =>
  classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12', [], MOCK_SHIFTS);

describe('Assistente Kima — Atividade da equipa (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const cases: [string, string][] = [
      ['Resumo da atividade deste mês', 'activity.summary'],
      ['Qual foi a última ação registada?', 'activity.last'],
      ['Quantas ações foram feitas esta semana?', 'activity.countWeek'],
      ['Quantas ações foram registadas este mês?', 'activity.countMonth'],
      ['Atividade por módulo', 'activity.byModule'],
      ['Atividade por tipo de ação', 'activity.byKind'],
      ['Quem é o utilizador mais ativo?', 'activity.actorTop'],
      ['Lista de atividade por utilizador', 'activity.actorList'],
      ['Que ações fez a conta principal?', 'activity.owners'],
      ['Que ações foram feitas pela conta RH?', 'activity.rh'],
      ['Atividade de férias e licenças', 'activity.leaves'],
      ['Que alterações de frequência foram registadas?', 'activity.attendanceChanges'],
      ['Alterações de cargos e departamentos', 'activity.org'],
      ['Atividade de eventos', 'activity.events'],
      ['Atividade de comunicados', 'activity.circulars'],
      ['Que atividade de folha aprovada ou paga existe?', 'activity.payrollApproved'],
      ['Que ações foram feitas ao fim de semana?', 'activity.weekend'],
      ['Atividade por dia', 'activity.byDay'],
      ['Que registos foram eliminados?', 'activity.deletions'],
      ['Que registos foram criados?', 'activity.creations'],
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

  it('preserva as sugestões antigas da tela Atividade da equipa', () => {
    const cases: [string, string][] = [
      ['Quem fez alterações na folha de pagamento este mês?', 'activity.payroll'],
      ['Que ações foram feitas hoje pela equipa de RH?', 'activity.today'],
      ['Que aprovações ou rejeições foram registadas esta semana?', 'activity.approvals'],
      ['Quem eliminou ou editou fichas de colaboradores recentemente?', 'activity.employees'],
      ['Houve alterações nas configurações ou regras fiscais?', 'activity.settings'],
      ['Resume a atividade por utilizador esta semana', 'activity.byActor'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });
});
