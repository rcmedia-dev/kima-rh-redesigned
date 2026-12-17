/**
 * Modelo de domínio do motor salarial do Kima RH.
 *
 * As regras são dados versionados — nunca código — para que a legislação
 * angolana (IRT, INSS, atrasos e faltas) possa ser actualizada sem alterar o
 * motor. Ver `defaults.ts` para a tabela do OGE 2026.
 */

/** Período de processamento no formato `AAAA-MM`. */
export type PayrollPeriod = string;

/** Âmbito de aplicação de uma regra. */
export type PayrollRuleScope = 'global' | 'category' | 'employee';

export type CurrencyCode = 'AOA';

/** Tratamento de uma componente numa base de incidência. */
export type IncidenceTreatment = 'subject' | 'exempt' | 'notSubject' | 'exemptUpTo';

/** O INSS apenas distingue sujeito de isento/não sujeito. */
export type InssTreatment = 'subject' | 'exempt' | 'notSubject';

/**
 * Limite de isenção de uma componente. Pode ser um valor fixo mensal
 * (ex.: alimentação/transporte até 30.000 Kz) ou uma percentagem do
 * salário-base (ex.: abono de família até 5%).
 */
export type ExemptionLimit =
  | { type: 'none' }
  | { type: 'fixed'; amount: number; period: 'month' }
  | { type: 'percentOfBaseSalary'; percent: number };

/** Regra de incidência de uma componente remuneratória. */
export interface ComponentIncidenceRule {
  inss: InssTreatment;
  irt: IncidenceTreatment;
  irtExemptLimit?: ExemptionLimit;
  notes?: string;
}

/** Códigos das componentes suportadas pela matriz legal angolana. */
export type EarningComponentCode =
  | 'baseSalary'
  | 'mealAllowance'
  | 'transportAllowance'
  | 'vacationAllowance'
  | 'christmasAllowance'
  | 'overtime'
  | 'commissions'
  | 'bonuses'
  | 'gratifications'
  | 'familyAllowance'
  | 'reimbursements'
  | 'other';

/** Definição de uma componente no catálogo (rótulo, ordem e incidência). */
export interface EarningComponentDefinition {
  code: EarningComponentCode;
  label: string;
  order: number;
  incidence: ComponentIncidenceRule;
}

/**
 * Linha de remuneração de um processamento. O `code` referencia o catálogo;
 * códigos desconhecidos usam a regra de `other`.
 */
export interface EarningLine {
  code: string;
  label?: string;
  amount: number;
  details?: Record<string, string | number | boolean | undefined>;
}

/**
 * Ajuste manual. Nunca altera silenciosamente INSS/IRT: é sempre uma linha
 * separada, com motivo e autor, para auditoria.
 */
export interface OtherDeduction {
  id?: string;
  label: string;
  amount: number;
  reason: string;
  authorizedBy?: string;
}

/** Registo de atraso. `minutes`, quando presente, já é o valor efectivo. */
export interface LatenessRecord {
  id?: string;
  date?: string;
  expectedStart?: string;
  actualEntry?: string;
  /** Minutos efectivos de atraso (já descontada a tolerância). */
  minutes?: number;
}

/** Registo de falta. */
export interface AbsenceRecord {
  id?: string;
  date?: string;
  hours: number;
  justified: boolean;
  reason?: string;
}

export type RoundingMode = 'halfUp' | 'halfEven' | 'down' | 'up';

export interface RoundingRule {
  decimalPlaces: number;
  mode: RoundingMode;
}

/** Escalão de IRT. `upTo` é o limite superior publicado (inclusivo). */
export interface IrtBracket {
  id: string;
  label: string;
  /** Limite superior publicado; `null` no último escalão (sem limite). */
  upTo: number | null;
  /** Limite inferior usado na fórmula `PF + (RC - LE) × T`. */
  lowerLimit: number;
  fixed: number;
  rate: number;
}

export interface IrtRule {
  group: 'A' | 'B' | 'C';
  exemptionLimit: number;
  tableVersion: string;
  brackets: IrtBracket[];
}

export interface InssRule {
  employeeRate: number;
  employerRate: number;
}

export interface LatenessRule {
  method: 'hourly' | 'daily';
  toleranceMinutes: number;
}

export interface AbsenceRule {
  /** Quando verdadeiro, faltas justificadas não são descontadas. */
  ignoreJustified: boolean;
}

/** Conjunto completo de regras aplicáveis a um processamento. */
export interface PayrollRuleValues {
  irt: IrtRule;
  inss: InssRule;
  lateness: LatenessRule;
  absences: AbsenceRule;
  components: Record<string, ComponentIncidenceRule>;
  rounding: RoundingRule;
  autoApply: boolean;
}

/** Versão imutável das regras globais. */
export interface PayrollRulesVersion {
  id: string;
  version: number;
  name: string;
  effectiveFrom: PayrollPeriod;
  active: boolean;
  rules: PayrollRuleValues;
  createdAt: string;
  createdBy: string;
  justification?: string;
}

/**
 * Excepção por categoria ou colaborador. O `patch` contém apenas os campos
 * alterados; os restantes continuam a herdar da regra global.
 */
export interface PayrollRuleOverride {
  id: string;
  scope: 'category' | 'employee';
  /** Nome da categoria profissional ou `employeeId`. */
  target: string;
  effectiveFrom: PayrollPeriod;
  version: number;
  active: boolean;
  patch: DeepPartial<PayrollRuleValues>;
  justification: string;
  author: string;
  createdAt: string;
}

export interface PayrollRulesConfig {
  versions: PayrollRulesVersion[];
  overrides: PayrollRuleOverride[];
}

/** Resultado da resolução de regras para um período/colaborador. */
export interface ResolvedRules {
  rules: PayrollRuleValues;
  globalVersion: PayrollRulesVersion;
  appliedOverrides: PayrollRuleOverride[];
}

export interface PayrollCalculationInput {
  employeeId: string;
  employeeName?: string;
  period: PayrollPeriod;
  /** Horas normais semanais; fallback 40 quando inválido. */
  weeklyHours?: number;
  /** Horas normais diárias; fallback 8 quando inválido. */
  dailyHours?: number;
  earnings: EarningLine[];
  lateness?: LatenessRecord[];
  absences?: AbsenceRecord[];
  otherDeductions?: OtherDeduction[];
  rules: PayrollRuleValues;
  ruleSetId?: string;
  ruleVersion?: number;
}

export interface PayrollComponentResult {
  code: string;
  label: string;
  amount: number;
  inssBase: number;
  irtBase: number;
  irtExempt: number;
  incidence: ComponentIncidenceRule;
}

export interface PayrollBreakdownLine {
  order: number;
  label: string;
  kind: 'earning' | 'deduction' | 'info';
  amount: number;
  detail?: string;
}

export interface PayrollCalculationResult {
  employeeId: string;
  employeeName: string;
  period: PayrollPeriod;
  currency: CurrencyCode;
  ruleSetId: string;
  ruleVersion: number;
  components: PayrollComponentResult[];
  gross: number;
  hourlyRate: number;
  dailyRate: number;
  inssBase: number;
  inssEmployee: number;
  inssEmployer: number;
  irtTaxableBase: number;
  irtExemptTotal: number;
  taxableIncome: number;
  irt: number;
  irtBracketId?: string;
  irtBracketLabel?: string;
  /** Taxa marginal (%) do escalão aplicável (IRPS/IRT). */
  irtBracketRate?: number;
  absenceHours: number;
  absenceDeductions: number;
  lateMinutes: number;
  lateDeductions: number;
  otherDeductions: number;
  totalDeductions: number;
  net: number;
  employerCost: number;
  breakdown: PayrollBreakdownLine[];
  warnings: string[];
  computedAt: string;
}

export interface RuleValidationIssue {
  path: string;
  message: string;
}

export interface RuleValidationResult {
  ok: boolean;
  errors: RuleValidationIssue[];
  warnings: RuleValidationIssue[];
}

/** Partial recursivo; arrays são substituídos por inteiro. */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer U>
    ? U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};
