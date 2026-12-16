import { buildDefaultComponentRules } from './components';
import type {
  AbsenceRule,
  InssRule,
  IrtBracket,
  IrtRule,
  LatenessRule,
  PayrollRulesConfig,
  PayrollRulesVersion,
  PayrollRuleValues,
  RoundingRule,
} from './types';

/**
 * Tabela de IRT do Grupo A — Anexo I da Lei n.º 14/25 (OGE 2026).
 *
 * Os valores são usados exactamente como publicados. As parcelas fixas não
 * são interpoladas nem suavizadas: os saltos entre o 1.º/2.º e o 2.º/3.º
 * escalões são intencionais e devem ser validados pelo contabilista.
 *
 * `upTo` é o limite superior publicado (inclusivo) e serve para escolher o
 * escalão. `lowerLimit` é o limite inferior usado na fórmula
 * `IRT = PF + (RC - LE) × T`, tal como publicado.
 */
export const ANGOLA_IRT_2026_VERSION = 'Lei n.º 14/25 — OGE 2026';

export const ANGOLA_IRT_2026_BRACKETS: IrtBracket[] = [
  {
    id: 'irt-2026-01',
    label: 'Até 150.000 Kz',
    upTo: 150000,
    lowerLimit: 0,
    fixed: 0,
    rate: 0,
  },
  {
    id: 'irt-2026-02',
    label: '150.001 – 200.000 Kz',
    upTo: 200000,
    lowerLimit: 150000,
    fixed: 12500,
    rate: 16,
  },
  {
    id: 'irt-2026-03',
    label: '200.001 – 300.000 Kz',
    upTo: 300000,
    lowerLimit: 200000,
    fixed: 31250,
    rate: 18,
  },
  {
    id: 'irt-2026-04',
    label: '300.001 – 500.000 Kz',
    upTo: 500000,
    lowerLimit: 300000,
    fixed: 49250,
    rate: 19,
  },
  {
    id: 'irt-2026-05',
    label: '500.001 – 1.000.000 Kz',
    upTo: 1000000,
    lowerLimit: 500000,
    fixed: 87250,
    rate: 20,
  },
  {
    id: 'irt-2026-06',
    label: '1.000.001 – 1.500.000 Kz',
    upTo: 1500000,
    lowerLimit: 1000000,
    fixed: 187250,
    rate: 21,
  },
  {
    id: 'irt-2026-07',
    label: '1.500.001 – 2.000.000 Kz',
    upTo: 2000000,
    lowerLimit: 1500000,
    fixed: 292250,
    rate: 22,
  },
  {
    id: 'irt-2026-08',
    label: '2.000.001 – 2.500.000 Kz',
    upTo: 2500000,
    lowerLimit: 2000000,
    fixed: 402250,
    rate: 23,
  },
  {
    id: 'irt-2026-09',
    label: '2.500.001 – 5.000.000 Kz',
    upTo: 5000000,
    lowerLimit: 2500000,
    fixed: 517250,
    rate: 24,
  },
  {
    id: 'irt-2026-10',
    label: '5.000.001 – 10.000.000 Kz',
    upTo: 10000000,
    lowerLimit: 5000000,
    fixed: 1117250,
    rate: 24.5,
  },
  {
    id: 'irt-2026-11',
    label: 'Acima de 10.000.000 Kz',
    upTo: null,
    lowerLimit: 10000000,
    fixed: 2342250,
    rate: 25,
  },
];

export const DEFAULT_INSS_RULE: InssRule = {
  employeeRate: 3,
  employerRate: 8,
};

export const DEFAULT_ROUNDING: RoundingRule = {
  decimalPlaces: 2,
  mode: 'halfUp',
};

export const DEFAULT_LATENESS_RULE: LatenessRule = {
  method: 'hourly',
  toleranceMinutes: 10,
};

export const DEFAULT_ABSENCE_RULE: AbsenceRule = {
  ignoreJustified: true,
};

export const DEFAULT_IRT_RULE: IrtRule = {
  group: 'A',
  exemptionLimit: 150000,
  tableVersion: ANGOLA_IRT_2026_VERSION,
  brackets: ANGOLA_IRT_2026_BRACKETS.map((bracket) => ({ ...bracket })),
};

/** Conjunto default de regras, isolado por cópia para evitar mutações. */
export function createDefaultPayrollRules(): PayrollRuleValues {
  return {
    irt: {
      ...DEFAULT_IRT_RULE,
      brackets: DEFAULT_IRT_RULE.brackets.map((bracket) => ({ ...bracket })),
    },
    inss: { ...DEFAULT_INSS_RULE },
    lateness: { ...DEFAULT_LATENESS_RULE },
    absences: { ...DEFAULT_ABSENCE_RULE },
    components: buildDefaultComponentRules(),
    rounding: { ...DEFAULT_ROUNDING },
    autoApply: false,
  };
}

export function createDefaultPayrollRulesVersion(
  effectiveFrom = '2026-01',
  createdBy = 'Sistema'
): PayrollRulesVersion {
  return {
    id: 'payroll-rules-2026-v1',
    version: 1,
    name: 'IRT Angola 2026 — versão 1',
    effectiveFrom,
    active: true,
    rules: createDefaultPayrollRules(),
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy,
    justification: 'Tabela inicial do OGE 2026 (Lei n.º 14/25).',
  };
}


/**
 * Nova tabela de IRT (IRPS 2027), aplicada antecipadamente a partir de
 * dezembro de 2026.
 *
 * A tabela publicada usa "Parcela a Abater" (PA): `IRT = RC × T − PA`.
 * O motor usa a fórmula `IRT = PF + (RC − LE) × T`, por isso cada parcela
 * fixa foi convertida com `PF = T × LE − PA`. A conversão é contínua:
 * no limite de cada escalão, o imposto coincide com o do escalão anterior.
 *
 * Ex.: escalão 2: PF = 10% × 150.000 − 15.000 = 0.
 *      escalão 3: PF = 15% × 500.000 − 40.000 = 35.000.
 */
export const ANGOLA_IRPS_EFFECTIVE_FROM = '2026-12';

export const ANGOLA_IRT_2027_VERSION = 'IRPS — em vigor desde dezembro de 2026';

export const ANGOLA_IRT_2027_BRACKETS: IrtBracket[] = [
  {
    id: 'irt-2027-01',
    label: 'Até 150.000 Kz',
    upTo: 150000,
    lowerLimit: 0,
    fixed: 0,
    rate: 0,
  },
  {
    id: 'irt-2027-02',
    label: '150.001 – 500.000 Kz',
    upTo: 500000,
    lowerLimit: 150000,
    fixed: 0,
    rate: 10,
  },
  {
    id: 'irt-2027-03',
    label: '500.001 – 1.000.000 Kz',
    upTo: 1000000,
    lowerLimit: 500000,
    fixed: 35000,
    rate: 15,
  },
  {
    id: 'irt-2027-04',
    label: '1.000.001 – 2.000.000 Kz',
    upTo: 2000000,
    lowerLimit: 1000000,
    fixed: 110000,
    rate: 20,
  },
  {
    id: 'irt-2027-05',
    label: '2.000.001 – 5.000.000 Kz',
    upTo: 5000000,
    lowerLimit: 2000000,
    fixed: 310000,
    rate: 25,
  },
  {
    id: 'irt-2027-06',
    label: 'Acima de 5.000.000 Kz',
    upTo: null,
    lowerLimit: 5000000,
    fixed: 1060000,
    rate: 30,
  },
];

export const ANGOLA_IRT_2027_RULE: IrtRule = {
  group: 'A',
  exemptionLimit: 150000,
  tableVersion: ANGOLA_IRT_2027_VERSION,
  brackets: ANGOLA_IRT_2027_BRACKETS.map((bracket) => ({ ...bracket })),
};

/** Regras completas com a tabela de 2027 (mesmo INSS, atrasos e faltas). */
export function createPayrollRules2027(): PayrollRuleValues {
  return {
    ...createDefaultPayrollRules(),
    irt: {
      ...ANGOLA_IRT_2027_RULE,
      brackets: ANGOLA_IRT_2027_RULE.brackets.map((bracket) => ({ ...bracket })),
    },
  };
}

export function createPayrollRulesVersion2027(
  createdBy = 'Sistema'
): PayrollRulesVersion {
  return {
    id: 'payroll-rules-2027-v1',
    version: 2,
    name: 'IRPS 2027 — em vigor desde dezembro de 2026',
    effectiveFrom: ANGOLA_IRPS_EFFECTIVE_FROM,
    active: true,
    rules: createPayrollRules2027(),
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy,
    justification:
      'Nova tabela de escalões do IRPS, aplicada antecipadamente a partir de dezembro de 2026.',
  };
}

export function createDefaultPayrollRulesConfig(): PayrollRulesConfig {
  return {
    versions: [createDefaultPayrollRulesVersion(), createPayrollRulesVersion2027()],
    overrides: [],
  };
}
