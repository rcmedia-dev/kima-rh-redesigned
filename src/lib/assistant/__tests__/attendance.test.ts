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

describe('Assistente Kima — Frequência (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const cases: [string, string][] = [
      ['Resumo da frequência de hoje', 'attendance.summaryDay'],
      ['Panorama da assiduidade desta semana', 'attendance.summaryWeek'],
      ['Quem tem assiduidade perfeita este mês?', 'attendance.perfectAttendance'],
      ['Quem tem faltas consecutivas este mês?', 'attendance.consecutiveAbsences'],
      ['Quantas faltas injustificadas houve este mês?', 'attendance.unjustified'],
      ['Que motivos das faltas justificadas este mês?', 'attendance.justified'],
      ['Ranking de minutos de atraso este mês', 'attendance.lateMinutes'],
      ['Quem saiu cedo antes da hora esta semana?', 'attendance.earlyExit'],
      ['Quem não registou entrada hoje?', 'attendance.missingEntry'],
      ['Qual é a origem dos registos de ponto?', 'attendance.sourceBreakdown'],
      ['Que ficheiros de ponto importou este mês?', 'attendance.recentImports'],
      ['Quem não picou nenhum registo este mês?', 'attendance.noRecords'],
      ['Qual é o padrão de faltas por dia da semana?', 'attendance.byWeekday'],
      ['Quem fez horas extra este mês?', 'attendance.overtime'],
      ['Qual é o total de horas trabalhadas este mês?', 'attendance.workedHours'],
      ['Há registos de férias na frequência deste mês?', 'attendance.onVacationRecords'],
      ['Quem são os mais pontuais este mês?', 'attendance.punctualityRanking'],
      ['Qual foi o pior dia de faltas este mês?', 'attendance.trendDays'],
      ['Que registos de ponto têm observações?', 'attendance.notesFlagged'],
      ['Há anomalias nos registos de ponto deste mês?', 'attendance.anomalies'],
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

  it('preserva as sugestões antigas da tela Frequência', () => {
    const firstName = MOCK_EMPLOYEES[0].name.split(/\s+/)[0];
    const cases: [string, string][] = [
      ['Quem faltou mais de 3 vezes este mês?', 'attendance.threshold'],
      [`Quantos dias ${firstName} trabalhou este mês?`, 'attendance.employeeSummary'],
      ['Quem chegou atrasado mais de 3 vezes este mês?', 'attendance.late'],
      ['Quem não registou saída hoje?', 'attendance.missingExit'],
      ['Compara as faltas deste mês com o mês passado', 'attendance.compareMonth'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classify(phrase).intent, phrase).toBe(expected);
    }
  });

  it('bloqueia as novas intenções sem permissão de frequência', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const res = runAssistantQuery(classify('Resumo da frequência de hoje'), ctx);
    expect(res.denied).toBe(true);
  });
});
