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
  type Department,
  type Employee,
  type Role,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS, type Permissions } from '../../permissions';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';

const SAMPLE_ROLES: Role[] = [
  {
    id: 'role-1',
    name: 'Engenheiro de Software',
    department: 'Engenharia',
    level: 'Pleno',
    employees: 0,
    status: 'Ativo',
    salary: 450000,
    description: 'Desenvolve sistemas internos.',
  },
  {
    id: 'role-2',
    name: 'Analista de RH',
    department: 'RH',
    level: 'Júnior',
    employees: 0,
    status: 'Inativo',
    salary: 280000,
    description: '',
  },
  {
    id: 'role-3',
    name: 'Diretor Comercial',
    department: 'Vendas',
    level: 'Sénior',
    employees: 0,
    status: 'Ativo',
    salary: 900000,
    description: 'Lidera vendas.',
  },
  {
    id: 'role-4',
    name: 'analista de rh',
    department: 'RH',
    level: 'Pleno',
    employees: 0,
    status: 'Ativo',
    salary: 350000,
    description: 'Recrutamento.',
  },
];

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: SAMPLE_ROLES,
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

const ROLES_DEPT_ONLY: Permissions = {
  ...NO_PERMISSIONS,
  roles: 'view',
  departments: 'view',
  employees: 'view',
};

describe('Assistente Kima — Cargos (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções de cargos sem colisões', () => {
    const cases: [string, string][] = [
      ['Resumo dos cargos', 'roles.summary'],
      ['Quantos cargos existem por nível?', 'roles.byLevel'],
      ['Mostra os cargos por departamento', 'roles.byDepartment'],
      ['Que cargos estão inativos?', 'roles.inactive'],
      ['Há cargos inativos com colaboradores ainda atribuídos?', 'roles.inactiveWithPeople'],
      ['Que cargos estão sem descrição?', 'roles.noDescription'],
      ['Qual é a diferença entre salário de referência e real por cargo?', 'roles.salaryGap'],
      ['Que cargos têm o maior salário?', 'roles.topPaid'],
      ['Que cargos têm maior variação salarial?', 'roles.salarySpread'],
      ['Há colaboradores com cargos não registados no catálogo?', 'roles.unregistered'],
      ['Distribuição de contratos por cargo', 'roles.contractMix'],
      ['Há cargos duplicados no catálogo?', 'roles.duplicates'],
      ['Mostra os detalhes do cargo Engenheiro de Software', 'roles.detail'],
      ['Que cargos têm mais faltas este mês?', 'roles.absencesByRole'],
      ['Que cargos têm férias pendentes?', 'roles.pendingLeaveByRole'],
      ['Qual é a adesão ao portal por cargo?', 'roles.portalAdoption'],
      ['Qual é a antiguidade média por cargo?', 'roles.tenureByRole'],
      ['Que cargos têm mais documentos em falta?', 'roles.missingDataByRole'],
      ['Que cargos têm apenas um colaborador?', 'roles.singleOccupancy'],
      ['Que cargos tiveram mais admissões nos últimos 90 dias?', 'roles.growth'],
    ];

    for (const [phrase, expected] of cases) {
      expect(
        classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent,
        phrase,
      ).toBe(expected);
    }

    // Preserva intenções existentes
    expect(classifyQuery('Quantos colaboradores existem em cada cargo?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('roles.headcount');
    expect(classifyQuery('Que cargos não têm nenhum colaborador associado?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('roles.empty');
    expect(classifyQuery('Qual é o salário base médio por cargo?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('roles.salaryStats');
  });

  it('executa as 20 intenções, respeita RBAC e deteta duplicados', () => {
    const ctx = makeContext();
    const cDup = classifyQuery('Há cargos duplicados no catálogo?', ctx.employees, ctx.departments, undefined, SAMPLE_ROLES);
    const resDup = runAssistantQuery(cDup, ctx);
    expect(resDup.lead).toContain('**1 nome(s) de cargo duplicado(s)**');

    const cTop = classifyQuery('Que cargos têm o maior salário?', ctx.employees, ctx.departments, undefined, SAMPLE_ROLES);
    expect(runAssistantQuery(cTop, makeContext({ permissions: ROLES_DEPT_ONLY })).denied).toBe(true);
    expect(runAssistantQuery(cTop, ctx).denied).toBeFalsy();

    const cNoDesc = classifyQuery('Que cargos estão sem descrição?', ctx.employees, ctx.departments, undefined, SAMPLE_ROLES);
    expect(runAssistantQuery(cNoDesc, ctx).lead).toContain('**1 de 4 cargo(s)**');
  });
});

describe('Assistente Kima — Departamentos (+20 capacidades)', () => {
  it('classifica correctamente as 20 novas intenções de departamentos sem colisões', () => {
    const deptName = MOCK_DEPARTMENTS[0].name;
    const cases: [string, string][] = [
      ['Resumo dos departamentos', 'departments.summary'],
      ['Como está o orçamento por departamento?', 'departments.budgetStatus'],
      ['Que departamentos estão acima do orçamento?', 'departments.overBudget'],
      ['Que departamentos não têm orçamento definido?', 'departments.noBudget'],
      ['Que departamentos estão inativos?', 'departments.inactive'],
      ['Que departamentos estão sem descrição?', 'departments.noDescription'],
      ['Que cargos pertencem a cada departamento?', 'departments.rolesBreakdown'],
      ['Quem são os responsáveis de cada departamento?', 'departments.managersList'],
      ['Distribuição de contratos por departamento', 'departments.contractMix'],
      ['Qual é a taxa de assiduidade por departamento?', 'departments.attendanceRate'],
      ['Qual é o salário médio por departamento?', 'departments.avgSalary'],
      ['Qual é o custo médio por colaborador em cada departamento?', 'departments.costPerEmployee'],
      ['Qual é a antiguidade média por departamento?', 'departments.tenure'],
      ['Que departamentos tiveram mais admissões nos últimos 90 dias?', 'departments.recentHires'],
      ['Que departamentos têm contratos a terminar ou vencidos?', 'departments.expiringContracts'],
      ['Qual é a adesão ao portal por departamento?', 'departments.portalAdoption'],
      ['Qual é a completude documental por departamento?', 'departments.dataQuality'],
      ['Distribuição de género por departamento', 'departments.genderBreakdown'],
      [`Mostra os detalhes do departamento ${deptName}`, 'departments.detail'],
      ['Há colaboradores ou cargos em departamentos não registados?', 'departments.unregistered'],
    ];

    for (const [phrase, expected] of cases) {
      expect(
        classifyQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent,
        phrase,
      ).toBe(expected);
    }

    // Preserva intenções existentes
    expect(classifyQuery('Qual é o custo salarial mensal por departamento?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('departments.cost');
    expect(classifyQuery('Qual é o departamento com mais faltas este mês?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('departments.absences');
    expect(classifyQuery('Que departamentos têm pedidos de férias pendentes?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('departments.pendingLeave');
    expect(classifyQuery('Que departamentos não têm responsável definido?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, undefined, SAMPLE_ROLES).intent).toBe('departments.noManager');
  });

  it('deteta departamento acima do orçamento e departamento não registado, respeitando RBAC', () => {
    const depts: Department[] = [
      { id: 'd-1', name: 'Engenharia', manager: 'Ana', employees: 0, roles: 0, budget: 100000, status: 'Ativo', description: 'Tech' },
    ];
    const emps: Employee[] = [
      { ...MOCK_EMPLOYEES[0], id: 'e-1', status: 'Ativo', department: 'Engenharia', salary: 300000, allowance: 0, bonus: 0, extraAllowances: [] },
      { ...MOCK_EMPLOYEES[1], id: 'e-2', status: 'Ativo', department: 'Inexistente', salary: 200000 },
    ];
    const ctx = makeContext({ departments: depts, employees: emps });

    const over = runAssistantQuery(classifyQuery('Que departamentos estão acima do orçamento?', emps, depts), ctx);
    expect(over.lead).toContain('**1 departamento(s)**');

    const unreg = runAssistantQuery(classifyQuery('Há colaboradores ou cargos em departamentos não registados?', emps, depts), ctx);
    expect(unreg.lead).toContain('**1 colaborador(es)**');

    const deniedBudget = runAssistantQuery(
      classifyQuery('Como está o orçamento por departamento?', emps, depts),
      makeContext({ departments: depts, employees: emps, permissions: ROLES_DEPT_ONLY }),
    );
    expect(deniedBudget.denied).toBe(true);
  });
});
