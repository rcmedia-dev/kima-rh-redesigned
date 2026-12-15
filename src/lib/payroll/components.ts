import type {
  ComponentIncidenceRule,
  EarningComponentCode,
  EarningComponentDefinition,
} from './types';

/**
 * Catálogo de componentes remuneratórias e respectiva matriz de incidência
 * (INSS e IRT) para Angola.
 *
 * A matriz é apenas o default da empresa; cada componente pode ser
 * reconfigurada no ecrã de configurações. As notas documentam a base legal e
 * os pontos que exigem validação do contabilista.
 */
export const EARNING_COMPONENTS: EarningComponentDefinition[] = [
  {
    code: 'baseSalary',
    label: 'Salário-base',
    order: 1,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'mealAllowance',
    label: 'Subsídio de alimentação',
    order: 2,
    incidence: {
      inss: 'subject',
      irt: 'exemptUpTo',
      irtExemptLimit: { type: 'fixed', amount: 30000, period: 'month' },
      notes: 'Sujeito a INSS. Isento de IRT até 30.000 Kz/mês; só o excedente entra na base de IRT.',
    },
  },
  {
    code: 'transportAllowance',
    label: 'Subsídio de transporte',
    order: 3,
    incidence: {
      inss: 'subject',
      irt: 'exemptUpTo',
      irtExemptLimit: { type: 'fixed', amount: 30000, period: 'month' },
      notes: 'Sujeito a INSS. Isento de IRT até 30.000 Kz/mês; só o excedente entra na base de IRT.',
    },
  },
  {
    code: 'vacationAllowance',
    label: 'Subsídio de férias',
    order: 4,
    incidence: {
      inss: 'exempt',
      irt: 'subject',
      notes: 'Excluído da base de INSS; sujeito a IRT.',
    },
  },
  {
    code: 'christmasAllowance',
    label: 'Subsídio de Natal',
    order: 5,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'overtime',
    label: 'Horas extraordinárias',
    order: 6,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'commissions',
    label: 'Comissões',
    order: 7,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'bonuses',
    label: 'Prémios',
    order: 8,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'gratifications',
    label: 'Gratificações',
    order: 9,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
  {
    code: 'familyAllowance',
    label: 'Abono de família',
    order: 10,
    incidence: {
      inss: 'subject',
      irt: 'exemptUpTo',
      irtExemptLimit: { type: 'percentOfBaseSalary', percent: 5 },
      notes: 'Sujeito a INSS conforme o regime aplicável; não sujeito a IRT até 5% do salário-base.',
    },
  },
  {
    code: 'reimbursements',
    label: 'Reembolso de despesas comprovadas',
    order: 11,
    incidence: {
      inss: 'exempt',
      irt: 'notSubject',
      notes: 'Requer análise da natureza e comprovativos; não sujeito quando cumpridos os requisitos legais.',
    },
  },
  {
    code: 'other',
    label: 'Outras remunerações',
    order: 99,
    incidence: {
      inss: 'subject',
      irt: 'subject',
    },
  },
];

const cloneIncidence = (incidence: ComponentIncidenceRule): ComponentIncidenceRule => ({
  ...incidence,
  irtExemptLimit: incidence.irtExemptLimit ? { ...incidence.irtExemptLimit } : undefined,
});

export const EARNING_COMPONENT_MAP: Record<string, EarningComponentDefinition> = Object.fromEntries(
  EARNING_COMPONENTS.map((component) => [component.code, component])
);

export const getComponentDefinition = (code: string): EarningComponentDefinition =>
  EARNING_COMPONENT_MAP[code] ?? EARNING_COMPONENT_MAP.other;

/** Matriz default, pronta a ser copiada para uma versão de regras. */
export function buildDefaultComponentRules(): Record<string, ComponentIncidenceRule> {
  return Object.fromEntries(
    EARNING_COMPONENTS.map((component) => [component.code, cloneIncidence(component.incidence)])
  );
}

/** Valida se um código pertence ao catálogo. */
export const isKnownComponentCode = (code: string): code is EarningComponentCode =>
  Boolean(EARNING_COMPONENT_MAP[code]);
