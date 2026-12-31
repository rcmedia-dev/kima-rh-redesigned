import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
import {
  DEFAULT_SETTINGS,
  MOCK_ATTENDANCE,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_SHIFTS,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: [],
  attendance: MOCK_ATTENDANCE,
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 0, pending: 0, available: 10 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  payroll: [],
  shifts: MOCK_SHIFTS,
  shiftAssignments: [],
  events: [],
  circulars: [],
  activity: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

const classify = (phrase: string) =>
  classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12', [], MOCK_SHIFTS);

describe('Assistente Kima — Escalas (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const cases: [string, string][] = [
      ['Resumo das escalas', 'shifts.summary'],
      ['Escalas por período da manhã', 'shifts.byPeriod'],
      ['Quais escalas estão inativas?', 'shifts.inactive'],
      ['Que escalas estão abaixo da lotação?', 'shifts.understaffed'],
      ['Que escalas estão acima da lotação?', 'shifts.overstaffed'],
      ['Qual é a taxa de cobertura das escalas?', 'shifts.coverageRate'],
      ['Que escalas noturnas existem?', 'shifts.nightShifts'],
      ['Que escalas de fim de semana existem?', 'shifts.weekendShifts'],
      ['Qual é a tolerância e pausa das escalas?', 'shifts.tolerance'],
      ['Há alertas de descanso curto entre turnos?', 'shifts.restAlert'],
      ['Qual é a duração das escalas?', 'shifts.duration'],
      ['Que escalas são para toda a empresa?', 'shifts.companyWide'],
      ['Que escalas existem por departamento?', 'shifts.byDepartment'],
      ['Que escalas estão vazias?', 'shifts.empty'],
      ['Quem está em mais de uma escala?', 'shifts.multiShift'],
      ['Que atribuições de escala há hoje?', 'shifts.assignmentsToday'],
      ['Que atribuições de escala há esta semana?', 'shifts.assignmentsWeek'],
      ['Que faltas por escala existem este mês?', 'shifts.absencesByShift'],
      ['Que observações têm as escalas?', 'shifts.notes'],
      ['Mostra os detalhes da escala Turno da Manhã', 'shifts.detail'],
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

  it('preserva as sugestões antigas da tela Escalas', () => {
    const cases: [string, string][] = [
      ['Que colaboradores estão sem escala atribuída?', 'shifts.unassigned'],
      ['Quem está escalado para hoje?', 'shifts.today'],
      ['Que turnos têm sobreposição ou conflito de horário?', 'shifts.conflicts'],
      ['Quantas pessoas estão alocadas em cada turno?', 'shifts.headcount'],
      ['Quem está de férias ou licença durante um turno ativo?', 'shifts.onLeave'],
      ['Que escalas sofrem mais atrasos este mês?', 'shifts.late'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });

  it('bloqueia as novas intenções sem permissão de escalas', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const res = runAssistantQuery(classify('Resumo das escalas'), ctx);
    expect(res.denied).toBe(true);
  });
});
