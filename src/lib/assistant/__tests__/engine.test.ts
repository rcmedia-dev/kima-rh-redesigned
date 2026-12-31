import { describe, expect, it } from 'vitest';
import {
  classifyQuery,
  extractExtraAmount,
  extractPeriod,
  extractThreshold,
  runAssistantQuery,
  type AssistantDataContext,
} from '../engine';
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
  attendance: [],
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 4, pending: 2, available: 16 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  shifts: [],
  shiftAssignments: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

describe('Assistente Kima engine', () => {
  it('normaliza e extrai período por mês em português', () => {
    expect(extractPeriod('Quem faltou em Dezembro?', '2026-06')).toBe('2026-12');
    expect(extractPeriod('Faltas de março de 2025', '2026-06')).toBe('2025-03');
    expect(extractPeriod('Mostra o mês passado', '2026-03')).toBe('2026-02');
  });

  it('extrai limite de faltas e acréscimo salarial', () => {
    expect(extractThreshold('Quem faltou mais de três vezes?')).toBe(3);
    expect(extractThreshold('mais de 5 faltas')).toBe(5);
    expect(extractThreshold('>= 2 faltas')).toBe(2);
    expect(extractExtraAmount('Simula a folha com +50.000 Kz')).toBe(50000);
    expect(extractExtraAmount('Simula a folha com +25000')).toBe(25000);
  });

  it('classifica as 5 intenções MVP e fallback', () => {
    const first = MOCK_EMPLOYEES[0];
    expect(
      classifyQuery('Quem faltou mais de três vezes em Dezembro?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBe('attendance.threshold');
    expect(
      classifyQuery(`Quantos dias ${first.name.split(' ')[0]} trabalhou em Maio?`, MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBe('attendance.employeeSummary');
    expect(
      classifyQuery('Mostra os funcionários de Engenharia', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBe('employees.search');
    expect(
      classifyQuery('Que pedidos de férias estão pendentes?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBe('leave.list');
    expect(
      classifyQuery('Simula a folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBe('payroll.simulate');
    expect(
      classifyQuery('Qual é a previsão do tempo?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS).intent
    ).toBeNull();
  });

  it('respeita permissões ao consultar módulos', () => {
    const ctx = makeContext({ permissions: NO_PERMISSIONS });
    const c = classifyQuery('Simula a folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runAssistantQuery(c, ctx);
    expect(res.denied).toBe(true);
    expect(res.table).toBeUndefined();
  });

  it('conta apenas ausências registadas e separa justificadas de injustificadas', () => {
    const emp = MOCK_EMPLOYEES[0];
    const attendance: AttendanceRecord[] = [
      { id: '1', employeeId: emp.id, employee: emp.name, department: emp.department, date: '2026-12-02', entry: '', exit: '', status: 'Ausente', notes: '' },
      { id: '2', employeeId: emp.id, employee: emp.name, department: emp.department, date: '2026-12-03', entry: '', exit: '', status: 'Ausente', notes: '', justification: 'Doença' },
      { id: '3', employeeId: emp.id, employee: emp.name, department: emp.department, date: '2026-12-04', entry: '08:00', exit: '17:00', status: 'Presente', notes: '' },
    ];
    const ctx = makeContext({ attendance });
    const c = classifyQuery(`Quantos dias ${emp.name} trabalhou em Dezembro?`, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runAssistantQuery(c, ctx);
    expect(res.metrics?.find((m) => m.label === 'Dias trabalhados')?.value).toBe('1');
    expect(res.metrics?.find((m) => m.label === 'Faltas injustificadas')?.value).toBe('1');
    expect(res.metrics?.find((m) => m.label === 'Faltas justificadas')?.value).toBe('1');
  });

  it('lista pedidos pendentes primeiro sem aprovar nada', () => {
    const leaveRequests: LeaveRequest[] = [
      { id: 'l1', employeeId: 'emp-1', employee: 'João Silva', department: 'Engenharia', type: 'Férias', startDate: '2026-12-01', endDate: '2026-12-05', days: 5, workingDays: 5, status: 'Aprovada', reason: '', attachmentName: '' },
      { id: 'l2', employeeId: 'emp-2', employee: 'Maria Santos', department: 'Marketing', type: 'Férias', startDate: '2026-12-10', endDate: '2026-12-12', days: 3, workingDays: 3, status: 'Pendente', reason: '', attachmentName: '' },
    ];
    const ctx = makeContext({ leaveRequests });
    const c = classifyQuery('Que pedidos de férias estão pendentes?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runAssistantQuery(c, ctx);
    expect(res.table?.rows[0].name.text).toBe('Maria Santos');
    expect(res.lead).toContain('1 pedido pendente');
  });

  it('simula a folha usando o motor oficial sem gravar dados', () => {
    const ctx = makeContext();
    const c = classifyQuery('Simula a folha deste mês com +50000 Kz', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
    const res = runAssistantQuery(c, ctx);
    expect(res.simulationNote).toBeTruthy();
    expect(res.table?.rows.length).toBeGreaterThan(0);
    expect(res.metrics?.find((m) => m.label === 'Acréscimo teste')?.value).toContain('50');
  });

  it('classifica e responde todas as 6 sugestões contextuais das 12 telas', () => {
    const ctx = makeContext();
    const questions = [
      // Visão Geral
      'Mostra os funcionários ativos',
      'Quem faltou mais de 3 vezes este mês?',
      'Que pedidos de férias estão pendentes?',
      'Simula a folha deste mês',
      'Resume os principais alertas de RH desta semana',
      'Quais os departamentos com mais ausências este mês?',
      // Aprovações
      'Que pedidos estão pendentes há mais de 3 dias?',
      'Existe algum conflito de férias na mesma equipa?',
      'Que justificações de falta aguardam decisão?',
      'Resume tudo o que está à espera de aprovação',
      'Quais os pedidos com maior prioridade esta semana?',
      // Funcionários
      'Mostra os funcionários de Engenharia',
      'Quantos dias João trabalhou este mês?',
      'Quem tem o contrato a terminar nos próximos 30 dias?',
      'Que colaboradores estão com documentos (BI/NIF/NISS/IBAN) em falta?',
      'Quem entrou na empresa nos últimos 90 dias?',
      // Cargos
      'Quantos colaboradores existem em cada cargo?',
      'Que cargos não têm nenhum colaborador associado?',
      'Qual é o salário base médio por cargo?',
      'Que cargos têm maior variação salarial?',
      'Que colaboradores têm categoria profissional por preencher?',
      // Departamentos
      'Qual é o custo salarial mensal por departamento?',
      'Qual é o departamento com mais faltas este mês?',
      'Quantos colaboradores ativos e inativos há em cada departamento?',
      'Que departamentos têm pedidos de férias pendentes?',
      'Que departamentos não têm responsável definido?',
      // Frequência
      'Quem faltou mais de 1 vez este mês?',
      'Quem chegou atrasado mais de 3 vezes este mês?',
      'Quem não registou saída hoje?',
      'Compara as faltas deste mês com o mês passado',
      'Quantos dias cada colaborador trabalhou este mês?',
      // Escalas
      'Que colaboradores estão sem escala atribuída?',
      'Quem está escalado para hoje?',
      'Que turnos têm sobreposição ou conflito de horário?',
      'Quantas pessoas estão alocadas em cada turno?',
      'Quem está de férias ou licença durante um turno ativo?',
      'Que escalas sofrem mais atrasos este mês?',
      // Licenças e Férias
      'Quem está de férias esta semana?',
      'Quem tem mais dias de férias disponíveis este ano?',
      'Existe algum departamento com sobreposição de férias?',
      'Que licenças médicas ou justificadas estão ativas?',
      'Quais os pedidos aprovados para o próximo mês?',
      // Eventos e Agenda
      'Que eventos estão marcados para esta semana?',
      'Que comunicados ainda não tiveram confirmação de leitura?',
      'Quais são os próximos feriados ou datas importantes?',
      'Quem faz anos este mês?',
      'Que reuniões ou formações estão agendadas para hoje?',
      'Resume os comunicados publicados este mês',
      // Folha de Pagamento
      'Simula a folha com +50000 Kz',
      'Qual é o total de INSS (trabalhador e empresa) deste mês?',
      'Qual é o total de IRT apurado neste período?',
      'Que lançamentos ainda estão em rascunho ou sem IBAN?',
      // Atividade da equipa
      'Quem fez alterações na folha de pagamento este mês?',
      'Que ações foram feitas hoje pela equipa de RH?',
      'Que aprovações ou rejeições foram registadas esta semana?',
      'Quem eliminou ou editou fichas de colaboradores recentemente?',
      'Houve alterações nas configurações ou regras fiscais?',
      'Resume a atividade por utilizador esta semana',
      // Configurações
      'Que regras fiscais (INSS/IRT) estão ativas neste momento?',
      'Qual é a tolerância de atraso e o horário padrão definidos?',
      'Quantos dias anuais de férias estão configurados na política?',
      'Que utilizadores têm acesso à Folha de Pagamento?',
      'Quais dados obrigatórios da empresa ainda estão por preencher?',
      'Que módulos estão visíveis no portal do colaborador?',
    ];

    for (const q of questions) {
      const c = classifyQuery(q, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, '2026-12');
      expect(c.intent, `Falha ao classificar: "${q}"`).not.toBeNull();
      const res = runAssistantQuery(c, ctx);
      expect(res.clarify, `Caiu em clarify: "${q}" -> ${c.intent}`).toBeFalsy();
      expect(res.lead.length).toBeGreaterThan(0);
    }
  });
});
