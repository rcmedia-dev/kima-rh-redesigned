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

describe('Assistente Kima — Eventos e Agenda (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const cases: [string, string][] = [
      ['Resumo da agenda deste mês', 'events.summary'],
      ['Qual é o próximo evento?', 'events.next'],
      ['Que eventos estão cancelados?', 'events.cancelled'],
      ['Que eventos estão por confirmar?', 'events.pending'],
      ['Quantos eventos existem por tipo?', 'events.byType'],
      ['Que eventos tem cada responsável?', 'events.byResponsible'],
      ['Há eventos ao mesmo tempo?', 'events.conflicts'],
      ['Que eventos têm mais participantes?', 'events.participantsTop'],
      ['Que eventos estão sem participantes?', 'events.withoutParticipants'],
      ['Que formações estão agendadas este mês?', 'events.training'],
      ['Que entrevistas estão agendadas?', 'events.interviews'],
      ['Qual é a duração dos eventos?', 'events.duration'],
      ['Que eventos há na próxima semana?', 'events.nextWeek'],
      ['Que eventos há ao fim de semana?', 'events.weekend'],
      ['Que comunicados estão em rascunho?', 'circulars.drafts'],
      ['Que comunicados estão arquivados?', 'circulars.archived'],
      ['Que comunicados estão fixados no topo?', 'circulars.pinned'],
      ['Que comunicados vão expirar em breve?', 'circulars.expiring'],
      ['Que comunicados existem por categoria?', 'circulars.byCategory'],
      ['Que comunicados existem por público-alvo?', 'circulars.byAudience'],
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

  it('preserva as sugestões antigas da tela Eventos e Agenda', () => {
    const cases: [string, string][] = [
      ['Que eventos estão marcados para esta semana?', 'events.week'],
      ['Que reuniões ou formações estão agendadas para hoje?', 'events.today'],
      ['Quais são os próximos feriados ou datas importantes?', 'events.holidays'],
      ['Quem faz anos este mês?', 'events.birthdays'],
      ['Que comunicados ainda não tiveram confirmação de leitura?', 'circulars.unread'],
      ['Resume os comunicados publicados este mês', 'circulars.summary'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });

  it('bloqueia as novas intenções sem permissão de eventos', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const res = runAssistantQuery(classify('Resumo da agenda deste mês'), ctx);
    expect(res.denied).toBe(true);
  });
});
