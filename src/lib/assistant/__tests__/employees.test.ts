import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
import {
  DEFAULT_SETTINGS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  type Employee,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS, type Permissions } from '../../permissions';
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

const EMPLOYEES_ONLY: Permissions = {
  ...NO_PERMISSIONS,
  employees: 'view',
};

describe('Assistente Kima — Funcionários (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções sem colisões', () => {
    const firstName = MOCK_EMPLOYEES[0].name.split(/\s+/)[0];
    const cases: [string, string][] = [
      ['Resumo dos funcionários', 'employees.summary'],
      ['Quem está inativo, suspenso ou cessado?', 'employees.inactive'],
      ['Quantos colaboradores são efetivos, contrato ou estágio?', 'employees.byContract'],
      ['Mostra os funcionários por centro de trabalho', 'employees.byWorkCenter'],
      [`Mostra a ficha de ${firstName}`, 'employees.profile'],
      ['Quem está sem email ou telefone?', 'employees.contacts'],
      ['Quem não tem contacto de emergência?', 'employees.emergencyMissing'],
      ['Que funcionários não têm foto de perfil?', 'employees.noPhoto'],
      ['Há contratos vencidos ainda ativos?', 'employees.expiredContracts'],
      ['Quem são os funcionários mais antigos?', 'employees.tenure'],
      ['Que BI ou passaportes estão a caducar?', 'employees.expiringIdDocs'],
      ['Qual é a completude das fichas de funcionários?', 'employees.dataCompleteness'],
      ['Distribuição por género', 'employees.genderBreakdown'],
      ['Qual é o nível de escolaridade da equipa?', 'employees.educationBreakdown'],
      ['Qual é a idade média dos funcionários?', 'employees.ageProfile'],
      ['Quantos colaboradores estrangeiros temos?', 'employees.nationalityBreakdown'],
      ['Quem tem o maior salário?', 'employees.salaryTop'],
      ['Que funcionários têm subsídios ou bónus na ficha?', 'employees.allowancesBreakdown'],
      ['Quem ainda não tem acesso ao portal?', 'employees.portalStatus'],
      ['Há anomalias ou registos duplicados nas fichas?', 'employees.workloadAnomalies'],
    ];

    for (const [phrase, expected] of cases) {
      expect(classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent, phrase).toBe(expected);
    }

    // Preserva intenções existentes
    expect(classifyQuery('Mostra os funcionários ativos', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('employees.search');
    expect(classifyQuery('Quem tem o contrato a terminar nos próximos 30 dias?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('employees.expiringContracts');
    expect(classifyQuery('Que colaboradores estão com documentos (BI/NIF/NISS/IBAN) em falta?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('employees.missingDocs');
    expect(classifyQuery('Quem entrou na empresa nos últimos 90 dias?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('employees.recentHires');
    expect(classifyQuery('Que colaboradores têm categoria profissional por preencher?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('employees.missingCategory');
    expect(classifyQuery(`Quantos dias ${firstName} trabalhou este mês?`, MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('attendance.employeeSummary');
    expect(classifyQuery('Aniversariantes do mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('events.birthdays');
    expect(classifyQuery('Que módulos estão visíveis no portal do colaborador?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('settings.portal');
    expect(classifyQuery('Quem eliminou ou editou fichas de colaboradores recentemente?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent).toBe('activity.employees');
  });

  it('executa as 20 intenções sem erros e devolve lead não vazio', () => {
    const ctx = makeContext();
    const prompts = [
      'Resumo dos funcionários',
      'Quem está inativo, suspenso ou cessado?',
      'Quantos colaboradores são efetivos, contrato ou estágio?',
      'Mostra os funcionários por centro de trabalho',
      `Mostra a ficha de ${MOCK_EMPLOYEES[0].name.split(/\s+/)[0]}`,
      'Quem está sem email ou telefone?',
      'Quem não tem contacto de emergência?',
      'Que funcionários não têm foto de perfil?',
      'Há contratos vencidos ainda ativos?',
      'Quem são os funcionários mais antigos?',
      'Que BI ou passaportes estão a caducar?',
      'Qual é a completude das fichas de funcionários?',
      'Distribuição por género',
      'Qual é o nível de escolaridade da equipa?',
      'Qual é a idade média dos funcionários?',
      'Quantos colaboradores estrangeiros temos?',
      'Quem tem o maior salário?',
      'Que funcionários têm subsídios ou bónus na ficha?',
      'Quem ainda não tem acesso ao portal?',
      'Há anomalias ou registos duplicados nas fichas?',
    ];

    for (const prompt of prompts) {
      const c = classifyQuery(prompt, ctx.employees, ctx.departments);
      const res = runAssistantQuery(c, ctx);
      expect(res.denied, prompt).toBeFalsy();
      expect(res.lead.length, prompt).toBeGreaterThan(10);
    }
  });

  it('respeita RBAC: bloqueia sem employees e restringe salários sem payroll', () => {
    const noAccess = makeContext({ permissions: NO_PERMISSIONS });
    const cSummary = classifyQuery('Resumo dos funcionários', noAccess.employees, noAccess.departments);
    expect(runAssistantQuery(cSummary, noAccess).denied).toBe(true);

    const empOnly = makeContext({ permissions: EMPLOYEES_ONLY });
    const cTop = classifyQuery('Quem tem o maior salário?', empOnly.employees, empOnly.departments);
    expect(runAssistantQuery(cTop, empOnly).denied).toBe(true);

    const cAllow = classifyQuery('Que funcionários têm subsídios ou bónus na ficha?', empOnly.employees, empOnly.departments);
    expect(runAssistantQuery(cAllow, empOnly).denied).toBe(true);

    // Em summary sem payroll não deve expor "Salário base médio"
    const resSummary = runAssistantQuery(cSummary, empOnly);
    expect(resSummary.denied).toBeFalsy();
    expect(resSummary.lead.toLowerCase()).not.toContain('salário base médio');
  });

  it('deteta contratos vencidos, duplicados de NIF e carga horária fora do padrão', () => {
    const sample: Employee[] = [
      {
        ...MOCK_EMPLOYEES[0],
        id: 'e-1',
        status: 'Ativo',
        nif: '541234567',
        email: 'dup@kima.ao',
        documentNumber: '001122LA011',
        contractEndDate: '2020-01-10',
        dailyHours: 10,
        weeklyHours: 50,
        allowance: 50000,
        bonus: 25000,
        accountUserId: 'uid-1',
      },
      {
        ...MOCK_EMPLOYEES[1],
        id: 'e-2',
        status: 'Ativo',
        nif: '541234567',
        email: 'ok@kima.ao',
        documentNumber: '009988LA022',
        contractEndDate: undefined,
        dailyHours: 8,
        weeklyHours: 44,
        allowance: 0,
        bonus: 0,
        accountUserId: undefined,
      },
    ];
    const ctx = makeContext({ employees: sample });

    const expired = runAssistantQuery(classifyQuery('Há contratos vencidos ainda ativos?', sample, ctx.departments), ctx);
    expect(expired.lead).toContain('**1 contrato(s) vencido(s)**');

    const anomalies = runAssistantQuery(classifyQuery('Há anomalias ou registos duplicados nas fichas?', sample, ctx.departments), ctx);
    expect(anomalies.lead).toContain('**1 duplicado(s)**');
    expect(anomalies.lead).toContain('**1 colaborador(es) ativo(s)**');

    const portal = runAssistantQuery(classifyQuery('Quem ainda não tem acesso ao portal?', sample, ctx.departments), ctx);
    expect(portal.lead).toContain('**1 de 2**');
    expect(portal.lead).toContain('50%');

    const allowances = runAssistantQuery(classifyQuery('Que funcionários têm subsídios ou bónus na ficha?', sample, ctx.departments), ctx);
    expect(allowances.lead).toContain('**1 funcionário(s) ativo(s)**');
  });
});
