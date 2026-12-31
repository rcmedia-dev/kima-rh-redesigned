import { describe, expect, it } from 'vitest';
import { parseFieldQuery, runFieldQuery } from '../fields';
import { classifyQuery, runAssistantQuery, type AssistantDataContext } from '../engine';
import {
  DEFAULT_SETTINGS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_PAYROLL,
  MOCK_ROLES,
  type PayrollEntry,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: MOCK_ROLES,
  attendance: [],
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 4, pending: 2, available: 16 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  payroll: MOCK_PAYROLL,
  shifts: [],
  shiftAssignments: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

const fieldData = () => {
  const ctx = makeContext();
  return {
    employees: ctx.employees,
    departments: ctx.departments,
    roles: MOCK_ROLES,
    payroll: MOCK_PAYROLL,
    permissions: ALL_PERMISSIONS,
  };
};

describe('Assistente Kima — consulta de campos (Fase 2)', () => {
  it('parse: operadores acima/abaixo de, vazio, preenchido e igual', () => {
    const gt = parseFieldQuery('funcionários com salário acima de 250000');
    expect(gt?.module).toBe('employees');
    expect(gt?.field.key).toBe('salary');
    expect(gt?.operator).toBe('gt');
    expect(gt?.value).toBe(250000);

    const lt = parseFieldQuery('departamentos com orçamento abaixo de 1000000');
    expect(lt?.module).toBe('departments');
    expect(lt?.field.key).toBe('budget');
    expect(lt?.operator).toBe('lt');

    const empty = parseFieldQuery('funcionários sem email');
    expect(empty?.field.key).toBe('email');
    expect(empty?.operator).toBe('empty');

    const filled = parseFieldQuery('funcionários com telefone preenchido');
    expect(filled?.field.key).toBe('phone');
    expect(filled?.operator).toBe('filled');

    const eq = parseFieldQuery('cargos com nível sénior');
    expect(eq?.module).toBe('roles');
    expect(eq?.field.key).toBe('level');
    expect(eq?.operator).toBe('eq');
    expect(eq?.value).toBe('senior');
  });

  it('parse: folha usa o campo líquido; sem módulo/campo devolve null', () => {
    const net = parseFieldQuery('folha com líquido acima de 100000');
    expect(net?.module).toBe('payroll');
    expect(net?.field.key).toBe('net');
    expect(net?.operator).toBe('gt');
    expect(parseFieldQuery('qual a previsão do tempo')).toBeNull();
  });

  it('executa leitura com tabela e confiança medium', () => {
    const result = runFieldQuery('funcionários com salário acima de 250000', fieldData());
    const expected = MOCK_EMPLOYEES.filter((e) => e.salary > 250000).length;
    expect(result?.sourceModule).toBe('Funcionários');
    expect(result?.confidence).toBe('medium');
    expect(result?.table?.rows.length).toBe(Math.min(expected, 25));
    expect(result?.lead).toContain(String(expected));
  });

  it('operador vazio encontra apenas registos sem o campo', () => {
    const result = runFieldQuery('funcionários sem email', fieldData());
    const expected = MOCK_EMPLOYEES.filter((e) => !e.email).length;
    if (expected === 0) expect(result?.lead).toContain('Nenhum registo');
    else expect(result?.lead).toContain(`**${expected}**`);
  });

  it('igualdade com valores compostos (cargo com várias palavras)', () => {
    const result = runFieldQuery('funcionários com cargo de engenheiro de software', fieldData());
    const expected = MOCK_EMPLOYEES.filter((e) => e.role === 'Engenheiro de Software').length;
    expect(expected).toBeGreaterThan(0);
    expect(result?.table?.rows.length).toBe(expected);
  });

  it('sem permissão do módulo devolve denied e sem tabela', () => {
    const result = runFieldQuery('funcionários com salário acima de 1', {
      ...fieldData(),
      permissions: NO_PERMISSIONS,
    });
    expect(result?.denied).toBe(true);
    expect(result?.table).toBeUndefined();
  });

  it('folha respeita o período quando indicado', () => {
    const period = MOCK_PAYROLL[0]?.period ?? '2026-12';
    const entries: PayrollEntry[] = [
      { ...MOCK_PAYROLL[0], id: 'p1', period, salary: 500000, allowances: 0, deductions: 0, overtime: 0, absenceDeductions: 0, calculation: undefined },
      { ...MOCK_PAYROLL[0], id: 'p2', period: '1999-01', salary: 900000, allowances: 0, deductions: 0, overtime: 0, absenceDeductions: 0, calculation: undefined },
    ];
    const result = runFieldQuery('folha com salário acima de 400000', { ...fieldData(), payroll: entries }, period);
    expect(result?.table?.rows.length).toBe(1);
  });

  it('ligado em runAssistantQuery como último recurso antes do esclarecimento', () => {
    const base = classifyQuery('xpto zzz qqq', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const classification = { ...base, intent: null, query: 'funcionários com salário acima de 250000' };
    const result = runAssistantQuery(classification, makeContext());
    expect(result.confidence).toBe('medium');
    expect(result.sourceModule).toBe('Funcionários');
    expect(result.table).toBeDefined();
    expect(result.clarify).toBeFalsy();
  });
});
