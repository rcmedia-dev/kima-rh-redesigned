import { describe, expect, it } from 'vitest';
import {
  buildDefaultSuggestions,
  classifyQuery,
  runAssistantQuery,
  type AssistantDataContext,
  type AssistantIntent,
} from '../engine';
import { classifyAssistantQuery } from '../rerank';
import { extractThreshold, resolveEntities } from '../nlu/entities';
import {
  DEFAULT_SETTINGS,
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_ROLES,
  MOCK_SHIFTS,
  type Department,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS, type Permissions } from '../../permissions';
import { INTENT_CATALOG } from '../../voice/intentCatalog';
import { createDefaultPayrollRulesConfig } from '../../payroll/defaults';
import {
  GOLDEN_CASES,
  GOLDEN_VARIANTS,
  GOLDEN_VARIANTS_GENERATED,
  GOLDEN_VARIANTS_HANDWRITTEN,
  type GoldenCase,
} from './goldenDataset';

const PERIOD = '2026-12';

const PAYROLL_ONLY: Permissions = Object.fromEntries(
  Object.entries(ALL_PERMISSIONS).map(([module, level]) => [module, module === 'payroll' ? level : 'none']),
) as Permissions;

const makeContext = (overrides: Partial<AssistantDataContext> = {}): AssistantDataContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: MOCK_ROLES,
  attendance: [],
  leaveRequests: [],
  leaveBalance: () => ({ entitlement: 22, approved: 4, pending: 2, available: 16 }),
  payrollRules: createDefaultPayrollRulesConfig(),
  payroll: [],
  shifts: MOCK_SHIFTS,
  shiftAssignments: [],
  settings: DEFAULT_SETTINGS,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

// A cascata medida é a de produção (rerank.ts): catálogo com portão de
// confiança + regras + sinónimos, com as permissões do utilizador.
const classify = (phrase: string, permissions: Permissions = ALL_PERMISSIONS) =>
  classifyAssistantQuery(phrase, MOCK_EMPLOYEES, MOCK_DEPARTMENTS, PERIOD, MOCK_ROLES, MOCK_SHIFTS, permissions);

interface Report {
  total: number;
  correct: number;
  wrong: { expected: AssistantIntent; phrase: string; got: AssistantIntent | null }[];
}

function measure(cases: GoldenCase[]): Report {
  const report: Report = { total: 0, correct: 0, wrong: [] };
  for (const item of cases) {
    report.total += 1;
    const got = classify(item.phrase).intent;
    if (got === item.intent) report.correct += 1;
    else report.wrong.push({ expected: item.intent, phrase: item.phrase, got });
  }
  return report;
}

const share = (report: Report) => (report.total === 0 ? 0 : report.correct / report.total);

function printReport(title: string, report: Report) {
  const pct = (share(report) * 100).toFixed(1);
  console.log(`\n[NLU ${title}] ${report.correct}/${report.total} = ${pct}%`);
  for (const wrong of report.wrong.slice(0, 40)) {
    console.log(`  - "${wrong.phrase}" → esperado ${wrong.expected}, obtido ${wrong.got ?? 'null'}`);
  }
}

describe('Assistente Kima — NLU (Fases 0/5: dataset dourado e metas)', () => {
  it('frases canónicas do catálogo com top-1 >= 95%', () => {
    const report = measure(GOLDEN_CASES);
    printReport('canónicas', report);
    expect(report.total).toBeGreaterThanOrEqual(700);
    expect(share(report)).toBeGreaterThanOrEqual(0.95);
  });

  it('variações informais escritas à mão com top-1 >= 85%', () => {
    const report = measure(GOLDEN_VARIANTS_HANDWRITTEN);
    printReport('variações à mão', report);
    expect(report.total).toBeGreaterThanOrEqual(40);
    expect(share(report)).toBeGreaterThanOrEqual(0.85);
  });

  it('variações geradas por intenção (até 3) com top-1 >= 85%', () => {
    const report = measure(GOLDEN_VARIANTS_GENERATED);
    printReport('variações geradas', report);
    expect(report.total).toBeGreaterThanOrEqual(400);
    expect(share(report)).toBeGreaterThanOrEqual(0.85);
    expect(share(measure(GOLDEN_VARIANTS))).toBeGreaterThanOrEqual(0.85);
  });

  it('cobre todas as intenções do catálogo', () => {
    const covered = new Set(GOLDEN_CASES.map((c) => c.intent));
    const missing = (Object.keys(INTENT_CATALOG) as AssistantIntent[]).filter((i) => !covered.has(i));
    expect(missing).toEqual([]);
  });

  it('cada exemplo do catálogo classifica para a sua intenção (>= 95%)', () => {
    const cases: GoldenCase[] = Object.entries(INTENT_CATALOG).flatMap(([intent, entry]) =>
      entry.examples.map((phrase) => ({ intent: intent as AssistantIntent, phrase, kind: 'canonical' as const })),
    );
    const report = measure(cases);
    printReport('catálogo', report);
    // Frases duplicadas entre intenções no próprio catálogo (ex.: "Quantas
    // faltas injustificadas houve este mês?") impedem 100% determinístico;
    // a meta do plano (§2) é >= 95% de top-1.
    expect(share(report)).toBeGreaterThanOrEqual(0.95);
  });

  it('latência p95 da classificação < 10 ms', () => {
    for (const item of GOLDEN_CASES.slice(0, 20)) classify(item.phrase); // aquecimento (índice BM25)
    const durations: number[] = [];
    for (const item of GOLDEN_CASES) {
      const start = performance.now();
      classify(item.phrase);
      durations.push(performance.now() - start);
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95)] ?? 0;
    console.log(`\n[NLU latência] p95=${p95.toFixed(2)}ms em ${durations.length} frases`);
    expect(p95).toBeLessThan(10);
  });
});

describe('Assistente Kima — NLU (Fase 5: sugestões e permissões)', () => {
  it('cada sugestão visível aponta para intenção permitida e executável', () => {
    const suggestions = buildDefaultSuggestions({
      employees: MOCK_EMPLOYEES,
      departments: MOCK_DEPARTMENTS,
      permissions: ALL_PERMISSIONS,
    });
    expect(suggestions.length).toBeGreaterThan(0);
    for (const phrase of suggestions) {
      const classification = classify(phrase);
      expect(classification.intent, phrase).not.toBeNull();
      expect(runAssistantQuery(classification, makeContext()).denied, phrase).toBeFalsy();
    }

    const payrollSuggestions = buildDefaultSuggestions({
      employees: MOCK_EMPLOYEES,
      departments: MOCK_DEPARTMENTS,
      permissions: PAYROLL_ONLY,
    });
    expect(payrollSuggestions.length).toBeGreaterThan(0);
    for (const phrase of payrollSuggestions) {
      const classification = classify(phrase, PAYROLL_ONLY);
      expect(classification.intent?.startsWith('payroll.'), phrase).toBe(true);
    }
  });

  it('sem permissões não há sugestões visíveis', () => {
    expect(
      buildDefaultSuggestions({ employees: MOCK_EMPLOYEES, departments: MOCK_DEPARTMENTS, permissions: NO_PERMISSIONS }),
    ).toEqual([]);
  });

  it('nenhuma intenção executa sem canView do módulo', () => {
    const samples: [string, string][] = [
      ['attendance', 'Quem faltou mais de três vezes este mês?'],
      ['employees', 'Mostra os funcionários ativos'],
      ['roles', 'Quantos colaboradores existem em cada cargo?'],
      ['departments', 'Quantos colaboradores ativos há por departamento?'],
      ['leave', 'Que pedidos de férias estão pendentes?'],
      ['shifts', 'Quem está escalado para hoje?'],
      ['events', 'Que eventos estão marcados para esta semana?'],
      ['events/circulars', 'Que comunicados ainda não tiveram confirmação de leitura?'],
      ['payroll', 'Simula a folha deste mês'],
      ['approvals', 'Resume tudo o que está à espera de aprovação'],
      ['settings', 'Que regras fiscais INSS IRT estão ativas?'],
      ['settings/activity', 'Que ações foram feitas hoje?'],
      // Visão geral agrega por secções com permissão própria; o resumo da
      // folha (payrollSnapshot) exige o módulo de folha mesmo via overview.
      ['payroll via overview', 'Resumo da folha deste mês'],
    ];
    for (const [module, phrase] of samples) {
      const classification = classify(phrase);
      expect(classification.intent, `${module}: ${phrase}`).not.toBeNull();
      const result = runAssistantQuery(classification, makeContext({ permissions: NO_PERMISSIONS }));
      expect(result.denied, `${module}: ${phrase}`).toBe(true);
      expect(result.table, `${module}: ${phrase}`).toBeUndefined();
    }
  });
});

describe('Assistente Kima — NLU (Fase 1: entidades)', () => {
  const first = MOCK_EMPLOYEES[0];

  it('funcionário por nome completo, primeiro nome e número mecanográfico', () => {
    expect(classify(`Quantos dias ${first.name} trabalhou este mês?`).employee?.id).toBe(first.id);
    expect(classify(`Quantos dias ${first.name.split(/\s+/)[0]} trabalhou este mês?`).employee?.id).toBe(first.id);
    expect(classify(`Mostra a ficha do ${first.employeeNumber}`).employee?.employeeNumber).toBe(first.employeeNumber);
  });

  it('departamento por nome, sigla e palavra única', () => {
    expect(classify('Mostra os funcionários de Engenharia').department).toBe('Engenharia');
    const departments = [
      { id: 'd1', name: 'Recursos Humanos', manager: '', employees: 0, roles: 0, budget: 0, status: 'Ativo', description: '' },
      { id: 'd2', name: 'Operações Nacionais', manager: '', employees: 0, roles: 0, budget: 0, status: 'Ativo', description: '' },
    ] as Department[];
    expect(resolveEntities('pessoas de rh aqui', [], departments).department).toBe('Recursos Humanos');
    expect(resolveEntities('pessoas nacionais aqui', [], departments).department).toBe('Operações Nacionais');
  });

  it('período por mês por extenso, mês passado e data ISO', () => {
    expect(resolveEntities('faltas em dezembro', [], [], '2026-12').period).toBe('2026-12');
    expect(resolveEntities('faltas do mes passado', [], [], '2026-03').period).toBe('2026-02');
    expect(resolveEntities('faltas em 2025-03', [], [], '2026-12').period).toBe('2025-03');
  });

  it('limiar e montante por extenso ou dígitos', () => {
    expect(classify('Quem faltou mais de três vezes?').threshold).toBe(3);
    expect(extractThreshold('>= 2 faltas')).toBe(2);
    expect(resolveEntities('salários acima de cinquenta mil', [], []).threshold).toBe(50000);
    expect(classify('Simula a folha com mais cinquenta mil').extra).toBe(50000);
  });
});

describe('Assistente Kima — NLU (Fase 3: confiança)', () => {
  it('regra directa = high, sinónimos = medium (classifyQuery)', () => {
    const direct = classifyQuery('Quem faltou mais de três vezes este mês?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, PERIOD);
    expect(direct.confidenceSource).toBe('rule');
    expect(direct.confidenceLevel).toBe('high');

    const synonyms = classifyQuery('tem alguem de baixa medica?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, PERIOD);
    expect(synonyms.intent).toBe('leave.medical');
    expect(synonyms.confidenceSource).toBe('synonym');
    expect(synonyms.confidenceLevel).toBe('medium');
  });

  it('catálogo BM25 = medium/high conforme a confiança numérica', () => {
    const classification = classify('Mostra a ficha do colaborador');
    expect(classification.intent).toBe('employees.profile');
    expect(classification.confidenceSource).toBe('catalog');
    expect(classification.confidenceLevel).toBe('medium');
  });

  it('baixa confiança não executa: esclarece com opções válidas', () => {
    const classification = classify('xpto zzz qqq');
    expect(classification.intent).toBeNull();
    expect(classification.confidenceLevel).toBe('low');
    const result = runAssistantQuery(classification, makeContext());
    expect(result.clarify).toBe(true);
    expect(result.confidence).toBe('low');
    expect(result.followUps.length).toBeGreaterThan(0);

    const lowCatalog = {
      ...classifyQuery('Simula a folha deste mês', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, PERIOD),
      confidenceLevel: 'low' as const,
      confidenceSource: 'catalog' as const,
    };
    const refused = runAssistantQuery(lowCatalog, makeContext());
    expect(refused.clarify).toBe(true);
    expect(refused.confidence).toBe('low');
    expect(refused.table).toBeUndefined();
  });

  it('resultado de regra directa fica marcado high', () => {
    const classification = classifyQuery('Quem faltou mais de três vezes este mês?', MOCK_EMPLOYEES, MOCK_DEPARTMENTS, PERIOD);
    expect(runAssistantQuery(classification, makeContext()).confidence).toBe('high');
  });
});
