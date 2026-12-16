import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  Gift,
  History,
  Info,
  LayoutGrid,
  Percent,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatPeriod } from '../lib/dates';
import { deepClone, selectRulesVersion, validateRules } from '../lib/payroll';
import { EARNING_COMPONENTS } from '../lib/payroll/components';
import { createDefaultPayrollRules } from '../lib/payroll/defaults';
import { simulatePayroll } from '../lib/payroll/payrollCalculationEngine';
import type {
  ComponentIncidenceRule,
  DeepPartial,
  EarningLine,
  ExemptionLimit,
  IncidenceTreatment,
  InssTreatment,
  IrtBracket,
  PayrollRuleOverride,
  PayrollRulesVersion,
  PayrollRuleValues,
} from '../lib/payroll';
import { maskMoneyInput } from '../lib/money';
import { useHr } from '../store/hr';
import './payroll-settings-redesign.css';

type Section = 'summary' | 'taxes' | 'irt' | 'components' | 'overrides';

type OverrideParam = 'inssEmployee' | 'inssEmployer' | 'tolerance' | 'mealLimit' | 'transportLimit';

interface MetaValues {
  name: string;
  effectiveFrom: string;
  justification: string;
}

interface SimulatorValues {
  base: string;
  meal: string;
  transport: string;
  overtime: string;
  absenceHours: string;
  lateMinutes: string;
  otherDeductions: string;
  weeklyHours: string;
}

interface OverrideFormValues {
  scope: 'category' | 'employee';
  target: string;
  effectiveFrom: string;
  justification: string;
  param: OverrideParam;
  value: string;
}

interface RuleChange {
  label: string;
  from: string;
  to: string;
}

const STEPS: Array<{
  id: Section;
  label: string;
  hint: string;
  Icon: typeof LayoutGrid;
}> = [
  { id: 'summary', label: 'Resumo', hint: 'O essencial', Icon: LayoutGrid },
  { id: 'taxes', label: 'Impostos e descontos', hint: 'INSS, atrasos e faltas', Icon: Percent },
  { id: 'irt', label: 'Tabela de IRT', hint: 'Escalões e taxas', Icon: Table2 },
  { id: 'components', label: 'Subsídios e abonos', hint: 'O que conta para cada imposto', Icon: Gift },
  { id: 'overrides', label: 'Excepções', hint: 'Por categoria ou pessoa', Icon: ShieldCheck },
];

const INSS_OPTIONS: Array<{ value: InssTreatment; label: string }> = [
  { value: 'subject', label: 'Sujeito' },
  { value: 'exempt', label: 'Isento' },
  { value: 'notSubject', label: 'Não sujeito' },
];

const IRT_OPTIONS: Array<{ value: IncidenceTreatment; label: string }> = [
  { value: 'subject', label: 'Sujeito' },
  { value: 'exempt', label: 'Isento' },
  { value: 'notSubject', label: 'Não sujeito' },
  { value: 'exemptUpTo', label: 'Isento até limite' },
];

const INSS_LABELS: Record<string, string> = {
  subject: 'Sujeito',
  exempt: 'Isento',
  notSubject: 'Não sujeito',
};

const IRT_LABELS: Record<string, string> = {
  subject: 'Sujeito',
  exempt: 'Isento',
  notSubject: 'Não sujeito',
  exemptUpTo: 'Isento até',
};

const ROUNDING_LABELS: Record<string, string> = {
  halfUp: 'Meio para cima',
  halfEven: 'Meio para par',
  down: 'Para baixo',
  up: 'Para cima',
};

const COMPONENT_DESCRIPTIONS: Record<string, string> = {
  baseSalary: 'O vencimento base mensal combinado com o colaborador.',
  mealAllowance: 'Ajuda para refeições. Por regra, isenta de IRT até 30.000 Kz por mês.',
  transportAllowance: 'Ajuda para deslocações. Por regra, isenta de IRT até 30.000 Kz por mês.',
  vacationAllowance: 'Subsídio de férias. Isento de INSS e sujeito a IRT.',
  christmasAllowance: 'Subsídio de Natal. Sujeito a INSS e IRT.',
  overtime: 'Trabalho realizado fora do horário normal.',
  commissions: 'Valores variáveis pagos por vendas ou objectivos.',
  bonuses: 'Prémios de desempenho atribuídos pela empresa.',
  gratifications: 'Gratificações atribuídas pela empresa.',
  familyAllowance: 'Abono de família. Isento de IRT até 5% do salário-base.',
  reimbursements: 'Reembolso de despesas comprovadas. Fora do âmbito de INSS e IRT.',
  other: 'Outras remunerações não classificadas nas restantes rubricas.',
};

const OVERRIDE_PARAMS: Record<
  OverrideParam,
  { label: string; suffix: string; placeholder: string; type: 'percent' | 'int' | 'money' }
> = {
  inssEmployee: { label: 'INSS do trabalhador', suffix: '%', placeholder: '3', type: 'percent' },
  inssEmployer: { label: 'INSS da empresa', suffix: '%', placeholder: '8', type: 'percent' },
  tolerance: { label: 'Tolerância de atraso', suffix: 'min', placeholder: '10', type: 'int' },
  mealLimit: { label: 'Limite de isenção — alimentação', suffix: 'Kz', placeholder: '30000', type: 'money' },
  transportLimit: { label: 'Limite de isenção — transporte', suffix: 'Kz', placeholder: '30000', type: 'money' },
};

const DEFAULT_SIM: SimulatorValues = {
  base: '300.000',
  meal: '',
  transport: '',
  overtime: '',
  absenceHours: '',
  lateMinutes: '',
  otherDeductions: '',
  weeklyHours: '40',
};

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const numberValue = (value: string): number => {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};

const maskInt = (value: string): string => maskMoneyInput(value);

const intText = (value: number): string => (value > 0 ? maskMoneyInput(String(value)) : '');

const round2 = (value: number): number =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const numberFormatter = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });

const fmt = (value: number): string =>
  numberFormatter.format(round2(Number.isFinite(value) ? value : 0));

const money = (value: number): string => `${fmt(value)} Kz`;

const pct = (value: number): string => `${fmt(value)}%`;

const currentPeriod = (): string => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatPeriodLower = (period: string): string => {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return '—';
  const month = Number(match[2]);
  if (month < 1 || month > 12) return '—';
  return `${MONTH_NAMES[month - 1]} de ${match[1]}`;
};

const sortVersions = (versions: PayrollRulesVersion[]): PayrollRulesVersion[] =>
  [...versions].sort((a, b) =>
    a.effectiveFrom === b.effectiveFrom
      ? a.version - b.version
      : a.effectiveFrom < b.effectiveFrom
        ? -1
        : 1
  );

const maxVersion = (versions: PayrollRulesVersion[]): number =>
  Math.max(0, ...versions.map((version) => Number(version.version) || 0));

const describeIncidence = (rule: ComponentIncidenceRule | undefined): string => {
  if (!rule) return '—';
  const inss = INSS_LABELS[rule.inss] ?? rule.inss;
  let irt = IRT_LABELS[rule.irt] ?? rule.irt;
  if (rule.irt === 'exemptUpTo') {
    const limit = rule.irtExemptLimit;
    if (limit && limit.type === 'fixed') irt += ` ${money(limit.amount)}`;
    else if (limit && limit.type === 'percentOfBaseSalary') irt += ` ${fmt(limit.percent)}% do base`;
    else irt = 'Isento até 0 Kz';
  }
  return `INSS ${inss} · IRT ${irt}`;
};

const bracketChangedCount = (a: IrtBracket[], b: IrtBracket[]): number => {
  let changed = 0;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    if (JSON.stringify(a[index]) !== JSON.stringify(b[index])) changed += 1;
  }
  return changed;
};

const diffRules = (a: PayrollRuleValues, b: PayrollRuleValues): RuleChange[] => {
  const out: RuleChange[] = [];
  const add = (label: string, from: string, to: string) => {
    if (String(from) !== String(to)) out.push({ label, from: String(from), to: String(to) });
  };

  add('INSS do trabalhador', pct(a.inss.employeeRate), pct(b.inss.employeeRate));
  add('INSS da empresa', pct(a.inss.employerRate), pct(b.inss.employerRate));
  add(
    'Método de atrasos',
    a.lateness.method === 'daily' ? 'Por dia' : 'Por hora',
    b.lateness.method === 'daily' ? 'Por dia' : 'Por hora'
  );
  add(
    'Tolerância de atraso',
    `${Math.round(a.lateness.toleranceMinutes)} min`,
    `${Math.round(b.lateness.toleranceMinutes)} min`
  );
  add(
    'Faltas justificadas',
    a.absences.ignoreJustified ? 'Não descontam' : 'Descontam',
    b.absences.ignoreJustified ? 'Não descontam' : 'Descontam'
  );
  add('Identificação da tabela de IRT', a.irt.tableVersion, b.irt.tableVersion);
  add('Limite de isenção de IRT', money(a.irt.exemptionLimit), money(b.irt.exemptionLimit));
  if (JSON.stringify(a.irt.brackets) !== JSON.stringify(b.irt.brackets)) {
    const changed = bracketChangedCount(a.irt.brackets, b.irt.brackets);
    out.push({
      label: 'Tabela de IRT',
      from: `${a.irt.brackets.length} escalões`,
      to: `${b.irt.brackets.length} escalões${changed ? ` · ${changed} alterado(s)` : ''}`,
    });
  }
  add('Casas decimais', String(a.rounding.decimalPlaces), String(b.rounding.decimalPlaces));
  add(
    'Modo de arredondamento',
    ROUNDING_LABELS[a.rounding.mode] ?? a.rounding.mode,
    ROUNDING_LABELS[b.rounding.mode] ?? b.rounding.mode
  );
  add('Aplicação automática', a.autoApply ? 'Ligada' : 'Desligada', b.autoApply ? 'Ligada' : 'Desligada');

  for (const component of EARNING_COMPONENTS) {
    const ruleA = a.components[component.code];
    const ruleB = b.components[component.code];
    if (JSON.stringify(ruleA) !== JSON.stringify(ruleB)) {
      out.push({
        label: `Rubrica · ${component.label}`,
        from: describeIncidence(ruleA),
        to: describeIncidence(ruleB),
      });
    }
  }

  return out;
};

const describePatch = (patch: DeepPartial<PayrollRuleValues>): string => {
  const parts: string[] = [];
  if (patch.inss?.employeeRate != null) parts.push(`INSS trabalhador ${pct(patch.inss.employeeRate)}`);
  if (patch.inss?.employerRate != null) parts.push(`INSS empresa ${pct(patch.inss.employerRate)}`);
  if (patch.lateness?.toleranceMinutes != null) {
    parts.push(`tolerância ${Math.round(patch.lateness.toleranceMinutes)} min`);
  }
  const mealLimit = patch.components?.mealAllowance?.irtExemptLimit;
  if (mealLimit && mealLimit.type === 'fixed') parts.push(`alimentação isenta até ${money(mealLimit.amount)}`);
  const transportLimit = patch.components?.transportAllowance?.irtExemptLimit;
  if (transportLimit && transportLimit.type === 'fixed') {
    parts.push(`transporte isento até ${money(transportLimit.amount)}`);
  }
  return parts.join(' · ') || '—';
};

const buildOverridePatch = (
  param: OverrideParam,
  value: number
): DeepPartial<PayrollRuleValues> => {
  if (param === 'inssEmployee') return { inss: { employeeRate: value } };
  if (param === 'inssEmployer') return { inss: { employerRate: value } };
  if (param === 'tolerance') return { lateness: { toleranceMinutes: Math.round(value) } };
  if (param === 'mealLimit') {
    return {
      components: {
        mealAllowance: { irtExemptLimit: { type: 'fixed', amount: value, period: 'month' } },
      },
    };
  }
  return {
    components: {
      transportAllowance: { irtExemptLimit: { type: 'fixed', amount: value, period: 'month' } },
    },
  };
};

const overrideIssue = (form: OverrideFormValues): string => {
  const param = OVERRIDE_PARAMS[form.param] ?? OVERRIDE_PARAMS.inssEmployee;
  const value = numberValue(form.value);
  if (!form.target) return 'Escolha a categoria ou o colaborador abrangido.';
  if (!form.justification.trim()) return 'Indique o fundamento da excepção.';
  if (!form.value.trim()) return 'Indique o novo valor do parâmetro escolhido.';
  if (param.type === 'percent' && (value < 0 || value > 100)) {
    return 'A percentagem deve estar entre 0% e 100%.';
  }
  if (value < 0) return 'O valor não pode ser negativo.';
  if (param.type === 'int' && value !== Math.round(value)) {
    return 'A tolerância deve ser um número inteiro de minutos.';
  }
  return '';
};

interface PayrollSettingsProps {
  onBack: () => void;
}

export default function PayrollSettings({ onBack }: PayrollSettingsProps) {
  const {
    employees,
    payrollRules,
    savePayrollRulesVersion,
    addPayrollRuleOverride,
    removePayrollRuleOverride,
  } = useHr();

  const sortedVersions = useMemo(
    () => sortVersions(payrollRules.versions),
    [payrollRules.versions]
  );
  const latest = useMemo(
    () =>
      selectRulesVersion(payrollRules, currentPeriod()) ??
      sortedVersions[sortedVersions.length - 1],
    [payrollRules, sortedVersions]
  );
  const nextVersion = maxVersion(payrollRules.versions) + 1;
  const baselineRules = latest?.rules ?? createDefaultPayrollRules();
  const versionCount = payrollRules.versions.length;

  const [section, setSection] = useState<Section>('summary');
  const [draft, setDraft] = useState<PayrollRuleValues>(() => deepClone(baselineRules));
  const [meta, setMeta] = useState<MetaValues>(() => ({
    name: `Regras salariais — versão ${nextVersion}`,
    effectiveFrom: latest?.effectiveFrom ?? '2026-01',
    justification: '',
  }));
  const [sim, setSim] = useState<SimulatorValues>(DEFAULT_SIM);
  const [modal, setModal] = useState<'publish' | 'history' | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [overrideError, setOverrideError] = useState('');
  const [overrideForm, setOverrideForm] = useState<OverrideFormValues>(() => ({
    scope: 'category',
    target: '',
    effectiveFrom: latest?.effectiveFrom ?? '2026-01',
    justification: '',
    param: 'inssEmployee',
    value: '',
  }));

  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          employees
            .map((employee) => employee.professionalCategory)
            .filter((category): category is string => Boolean(category))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [employees]
  );

  useEffect(() => {
    const latestNow =
      selectRulesVersion(payrollRules, currentPeriod()) ??
      sortVersions(payrollRules.versions)[payrollRules.versions.length - 1];
    if (!latestNow) return;
    setDraft(deepClone(latestNow.rules));
    setMeta({
      name: `Regras salariais — versão ${maxVersion(payrollRules.versions) + 1}`,
      effectiveFrom: latestNow.effectiveFrom,
      justification: '',
    });
    setOverrideForm((current) => ({ ...current, effectiveFrom: latestNow.effectiveFrom }));
  }, [versionCount, payrollRules.versions]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateDraft = (updater: (current: PayrollRuleValues) => PayrollRuleValues) => {
    setDraft((current) => updater(current));
  };

  const updateBracket = (index: number, patch: Partial<IrtBracket>) => {
    updateDraft((current) => ({
      ...current,
      irt: {
        ...current.irt,
        brackets: current.irt.brackets.map((bracket, bracketIndex) =>
          bracketIndex === index ? { ...bracket, ...patch } : bracket
        ),
      },
    }));
  };

  const addBracket = () => {
    updateDraft((current) => {
      const brackets = current.irt.brackets;
      const last = brackets[brackets.length - 1];
      if (last && last.upTo === null) {
        const step = 1000000;
        const boundary = Number(last.lowerLimit) + step;
        const updatedLast: IrtBracket = {
          ...last,
          upTo: boundary,
          label: `${fmt(Number(last.lowerLimit) + 1)} – ${fmt(boundary)} Kz`,
        };
        const newFixed = round2(
          Number(last.fixed) + ((boundary - Number(last.lowerLimit)) * Number(last.rate)) / 100
        );
        return {
          ...current,
          irt: {
            ...current.irt,
            brackets: [
              ...brackets.slice(0, -1),
              updatedLast,
              {
                id: `irt-${Date.now()}`,
                label: `Acima de ${fmt(boundary)} Kz`,
                upTo: null,
                lowerLimit: boundary,
                fixed: newFixed,
                rate: Number(last.rate),
              },
            ],
          },
        };
      }
      return {
        ...current,
        irt: {
          ...current.irt,
          brackets: [
            ...brackets,
            {
              id: `irt-${Date.now()}`,
              label: 'Novo escalão',
              upTo: null,
              lowerLimit: Number(last?.upTo) || 0,
              fixed: 0,
              rate: 0,
            },
          ],
        },
      };
    });
  };

  const removeBracket = (index: number) => {
    if (draft.irt.brackets.length <= 1) {
      toast('A tabela precisa de pelo menos um escalão.');
      return;
    }
    updateDraft((current) => {
      const brackets = current.irt.brackets.filter((_, bracketIndex) => bracketIndex !== index);
      if (!brackets.some((bracket) => bracket.upTo === null)) {
        brackets[brackets.length - 1] = { ...brackets[brackets.length - 1], upTo: null };
      }
      return { ...current, irt: { ...current.irt, brackets } };
    });
  };

  const updateComponent = (code: string, patch: Partial<ComponentIncidenceRule>) => {
    updateDraft((current) => {
      const fallback = createDefaultPayrollRules().components[code];
      const existing = current.components[code] ?? fallback;
      return {
        ...current,
        components: {
          ...current.components,
          [code]: { ...existing, ...patch },
        },
      };
    });
  };

  const updateComponentLimit = (code: string, limit: ExemptionLimit) => {
    updateComponent(code, { irtExemptLimit: limit });
  };

  const setLimitType = (code: string, type: 'none' | 'fixed' | 'percentOfBaseSalary') => {
    const current = draft.components[code];
    const existing = current?.irtExemptLimit;
    if (type === 'none') {
      updateComponentLimit(code, { type: 'none' });
      return;
    }
    if (type === 'fixed') {
      updateComponentLimit(code, {
        type: 'fixed',
        amount: existing?.type === 'fixed' ? existing.amount : 30000,
        period: 'month',
      });
      return;
    }
    updateComponentLimit(code, {
      type: 'percentOfBaseSalary',
      percent: existing?.type === 'percentOfBaseSalary' ? existing.percent : 5,
    });
  };

  const resetTaxes = () => {
    const defaults = createDefaultPayrollRules();
    updateDraft((current) => ({
      ...current,
      inss: defaults.inss,
      lateness: defaults.lateness,
      absences: defaults.absences,
      rounding: defaults.rounding,
      autoApply: defaults.autoApply,
    }));
    toast('Impostos e descontos repostos para os valores recomendados.');
  };

  const resetIrt = () => {
    updateDraft((current) => ({ ...current, irt: createDefaultPayrollRules().irt }));
    toast('Tabela de IRT reposta para 2026.');
  };

  const resetComponents = () => {
    updateDraft((current) => ({
      ...current,
      components: createDefaultPayrollRules().components,
    }));
    toast('Matriz de rubricas reposta para os valores recomendados.');
  };

  const discardDraft = () => {
    if (!latest) return;
    setDraft(deepClone(latest.rules));
    setMeta({
      name: `Regras salariais — versão ${nextVersion}`,
      effectiveFrom: latest.effectiveFrom,
      justification: '',
    });
    setErrors([]);
    toast('Alterações ao rascunho descartadas.');
  };

  const goToSection = (next: Section) => {
    setSection(next);
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changes = useMemo(() => diffRules(baselineRules, draft), [baselineRules, draft]);
  const ruleValidation = useMemo(() => validateRules(draft), [draft]);

  const metaErrors = useMemo(() => {
    const list: string[] = [];
    if (!meta.name.trim()) list.push('Dê um nome à nova versão.');
    if (!/^\d{4}-\d{2}$/.test(meta.effectiveFrom)) {
      list.push('Escolha um mês de vigência válido.');
    } else if (latest && meta.effectiveFrom < latest.effectiveFrom) {
      list.push(`A vigência não pode ser anterior a ${formatPeriod(latest.effectiveFrom)}.`);
    }
    return list;
  }, [meta, latest]);

  const validationErrors = useMemo(
    () => [...metaErrors, ...ruleValidation.errors.map((issue) => issue.message)],
    [metaErrors, ruleValidation.errors]
  );

  const validationWarnings = useMemo(
    () => ruleValidation.warnings.map((issue) => issue.message),
    [ruleValidation.warnings]
  );

  const validationOk = validationErrors.length === 0;
  const canPublish = validationOk && changes.length > 0;

  const publish = () => {
    if (!validationOk) {
      toast(validationErrors[0] ?? 'Corrija os problemas indicados.');
      return;
    }
    if (changes.length === 0) {
      toast('Não há alterações às regras para publicar.');
      return;
    }
    const result = savePayrollRulesVersion({
      name: meta.name,
      effectiveFrom: meta.effectiveFrom,
      rules: draft,
      justification: meta.justification,
    });
    if (!result.ok) {
      setErrors([result.error ?? 'Não foi possível publicar a versão.']);
      toast(result.error ?? 'Não foi possível publicar a versão.');
      return;
    }
    setErrors([]);
    setModal(null);
    toast(`Versão v${nextVersion} publicada. Vigente a partir de ${formatPeriod(meta.effectiveFrom)}.`);
  };

  const submitOverride = () => {
    const issue = overrideIssue(overrideForm);
    if (issue) {
      setOverrideError(issue);
      toast(issue);
      return;
    }
    const result = addPayrollRuleOverride({
      scope: overrideForm.scope,
      target: overrideForm.target,
      effectiveFrom: overrideForm.effectiveFrom,
      justification: overrideForm.justification,
      patch: buildOverridePatch(overrideForm.param, numberValue(overrideForm.value)),
    });
    if (!result.ok) {
      setOverrideError(result.error ?? 'Não foi possível criar a excepção.');
      toast(result.error ?? 'Não foi possível criar a excepção.');
      return;
    }
    setOverrideError('');
    setOverrideForm((current) => ({
      ...current,
      target: '',
      justification: '',
      value: '',
    }));
    toast('Excepção criada.');
  };

  const addExampleOverride = () => {
    const target = categories.includes('Motoristas') ? 'Motoristas' : categories[0];
    if (!target) {
      toast('Crie primeiro uma categoria profissional nos colaboradores.');
      return;
    }
    const result = addPayrollRuleOverride({
      scope: 'category',
      target,
      effectiveFrom: latest?.effectiveFrom ?? currentPeriod(),
      justification: 'Acordo colectivo: tolerância de 20 minutos para a categoria.',
      patch: { lateness: { toleranceMinutes: 20 } },
    });
    toast(
      result.ok
        ? `Excepção de exemplo criada para ${target}.`
        : result.error ?? 'Não foi possível criar a excepção.'
    );
  };

  const removeOverride = (override: PayrollRuleOverride) => {
    const result = removePayrollRuleOverride(override.id);
    toast(result.ok ? 'Excepção removida.' : result.error ?? 'Não foi possível remover a excepção.');
  };

  const calculate = (rules: PayrollRuleValues, values: SimulatorValues) => {
    const baseSalary = Math.max(0, numberValue(values.base.replace(/\D/g, '')));
    const meal = Math.max(0, numberValue(values.meal.replace(/\D/g, '')));
    const transport = Math.max(0, numberValue(values.transport.replace(/\D/g, '')));
    const overtime = Math.max(0, numberValue(values.overtime.replace(/\D/g, '')));
    const lateMinutesTotal = Math.max(0, numberValue(values.lateMinutes.replace(/\D/g, '')));
    const absenceHours = Math.max(0, numberValue(values.absenceHours.replace(/\D/g, '')));
    const otherDeductions = Math.max(0, numberValue(values.otherDeductions.replace(/\D/g, '')));
    const weeklyHours = Math.max(0, numberValue(values.weeklyHours.replace(/\D/g, ''))) || 40;
    const earnings: EarningLine[] = [{ code: 'baseSalary', amount: baseSalary }];
    if (meal > 0) earnings.push({ code: 'mealAllowance', amount: meal });
    if (transport > 0) earnings.push({ code: 'transportAllowance', amount: transport });
    if (overtime > 0) earnings.push({ code: 'overtime', amount: overtime });

    const tolerance = Math.max(0, Math.round(Number(rules.lateness.toleranceMinutes) || 0));
    const effectiveLateMinutes = Math.max(0, Math.round(lateMinutesTotal) - tolerance);

    const result = simulatePayroll({
      employeeId: 'simulation',
      period: currentPeriod(),
      weeklyHours,
      dailyHours: 8,
      earnings,
      lateness: effectiveLateMinutes > 0 ? [{ minutes: effectiveLateMinutes }] : [],
      absences: absenceHours > 0 ? [{ hours: absenceHours, justified: false }] : [],
      otherDeductions:
        otherDeductions > 0
          ? [{ label: 'Outros descontos', amount: otherDeductions, reason: 'Simulação' }]
          : [],
      rules,
    });

    return {
      ...result,
      inssRate: Number(rules.inss.employeeRate) || 0,
      bracket: rules.irt.brackets.find((bracket) => bracket.id === result.irtBracketId) ?? null,
    };
  };

  const draftCalc = useMemo(() => calculate(draft, sim), [draft, sim]);
  const baseCalc = useMemo(
    () => calculate(latest?.rules ?? baselineRules, sim),
    [latest, baselineRules, sim]
  );
  const exampleTax = useMemo(
    () => calculate(draft, { ...DEFAULT_SIM, base: '300.000' }),
    [draft]
  );

  const inssChanged =
    Number(draft.inss.employeeRate) !== Number(baselineRules.inss.employeeRate) ||
    Number(draft.inss.employerRate) !== Number(baselineRules.inss.employerRate);
  const irtChanged =
    Number(draft.irt.exemptionLimit) !== Number(baselineRules.irt.exemptionLimit) ||
    draft.irt.brackets.length !== baselineRules.irt.brackets.length ||
    JSON.stringify(draft.irt.brackets) !== JSON.stringify(baselineRules.irt.brackets);

  const inssTotal =
    Math.max(0, Number(draft.inss.employeeRate) || 0) +
    Math.max(0, Number(draft.inss.employerRate) || 0);
  const workerShare =
    inssTotal > 0 ? (Math.max(0, Number(draft.inss.employeeRate) || 0) / inssTotal) * 100 : 0;

  const lateTolerance = Math.max(0, Math.round(Number(draft.lateness.toleranceMinutes) || 0));
  const lateHint =
    lateTolerance === 0
      ? 'Sem tolerância: qualquer minuto é descontado.'
      : `Os primeiros ${lateTolerance} min de cada dia não são descontados.`;

  const delta = round2(draftCalc.net - baseCalc.net);
  const sameNet = Math.abs(delta) < 0.005;
  const deltaClass = sameNet ? 'same' : delta > 0 ? 'pos' : 'neg';
  const deltaText = sameNet
    ? 'Sem impacto no líquido'
    : `${delta > 0 ? '+ ' : '− '}${money(Math.abs(delta))} no líquido`;

  const checklist = [
    {
      ok: !validationErrors.some((error) => error.toLowerCase().includes('irt')),
      label: 'Tabela de IRT válida',
      detail: 'Escalões crescentes e taxas entre 0% e 100%.',
      warn: false,
    },
    {
      ok: !validationErrors.some((error) => error.toLowerCase().includes('inss')),
      label: 'INSS válido',
      detail: 'Percentagens do trabalhador e da empresa entre 0% e 100%.',
      warn: false,
    },
    {
      ok: !validationErrors.some((error) => error.toLowerCase().includes('tolerância')),
      label: 'Atrasos e faltas definidos',
      detail: 'Tolerância e tratamento das faltas configurados.',
      warn: false,
    },
    {
      ok: validationErrors.length === 0,
      label: 'Restantes campos válidos',
      detail: 'Meta, rubricas e arredondamento coerentes.',
      warn: false,
    },
    {
      ok: changes.length > 0,
      label: 'Alterações detectadas',
      detail: changes.length ? `${changes.length} regra(s) mudam.` : 'Ainda não alterou nenhuma regra.',
      warn: changes.length === 0,
    },
    {
      ok: Boolean(meta.justification.trim()),
      label: 'Fundamento preenchido',
      detail: 'Recomendado para auditoria.',
      warn: !meta.justification.trim(),
    },
  ];

  const renderMark = (ok: boolean, warn: boolean) => (
    <span className={`check-ic ${ok ? 'ok' : warn ? 'warn' : 'bad'}`}>
      {ok ? <Check className="ic" /> : <AlertTriangle className="ic" />}
    </span>
  );

  const renderValidation = (includeNoChanges: boolean) => {
    const errorsList = validationErrors;
    const warningsList = validationWarnings.filter((warning) =>
      includeNoChanges ? true : !warning.toLowerCase().includes('alterações')
    );
    if (errorsList.length === 0 && warningsList.length === 0) return null;
    const danger = errorsList.length > 0;
    const list = danger ? errorsList : warningsList;
    return (
      <div className={`callout ${danger ? 'danger' : 'warn'}`}>
        <AlertTriangle className="ic" />
        <div>
          <strong>{danger ? 'Corrija antes de publicar' : 'Atenção'}</strong>
          <ul>
            {list.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  };

  return (
    <div className="ps-root">
      <div className="shell">
        <aside className="side">
          <div className="steps">
            <div className="steps-label">Configurações</div>
            {STEPS.map(({ id, label, hint, Icon }) => (
              <button
                key={id}
                type="button"
                className={`step ${section === id ? 'is-active' : ''}`}
                onClick={() => goToSection(id)}
                aria-current={section === id ? 'page' : undefined}
              >
                <span className="step-ic">
                  <Icon className="ic" />
                </span>
                <span className="step-txt">
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="help-card">
            <div className="hc-ic">
              <ShieldCheck className="ic" />
            </div>
            <strong>Alterar não apaga o passado</strong>
            <p>
              Cada publicação cria uma versão nova. Salários já aprovados ou pagos não são
              recalculados.
            </p>
            <button type="button" className="link-btn" onClick={() => setModal('history')}>
              <History className="ic" /> Ver histórico de versões
            </button>
            <br />
            <br />
            <button type="button" className="link-btn" onClick={discardDraft}>
              <RotateCcw className="ic" /> Descartar rascunho
            </button>
          </div>
        </aside>

        <div className="main">
          <div className="page-head">
            <div className="page-title">
              <span className="eyebrow">Configurações da folha</span>
              <h1>Regras da folha de pagamento</h1>
              <p>
                Defina o INSS, o IRT, os descontos por atrasos e faltas e o que conta para cada
                imposto — em linguagem simples e com simulação antes de publicar.
              </p>
            </div>
            <div className="head-actions">
              <button type="button" className="btn secondary" onClick={onBack}>
                <ArrowLeft className="ic" /> Voltar
              </button>
              <button type="button" className="btn secondary" onClick={() => setModal('history')}>
                <History className="ic" /> Histórico
              </button>
              <button type="button" className="btn primary" onClick={() => setModal('publish')}>
                <Save className="ic" /> Publicar alterações
                <span
                  className="pill soft"
                  style={{ background: 'rgba(255,255,255,.16)', borderColor: 'transparent', color: '#fff' }}
                >
                  v{nextVersion}
                </span>
              </button>
            </div>
          </div>

          {changes.length > 0 && (
            <div className="dirty">
              <div className="dirty-txt">
                <span className="pulse" />
                <div>
                  <strong>{changes.length} alteração(ões) por publicar</strong>
                  <small>A versão em vigor continua a ser aplicada até publicar.</small>
                </div>
              </div>
              <div className="dirty-actions">
                <button type="button" className="btn ghost" onClick={discardDraft}>
                  Descartar
                </button>
                <button type="button" className="btn primary" onClick={() => setModal('publish')}>
                  Rever e publicar
                </button>
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <div className="callout danger">
              <AlertTriangle className="ic" />
              <div>
                <strong>Não foi possível publicar</strong>
                <ul>
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {validationErrors.length > 0 && renderValidation(false)}

          {section === 'summary' && (
            <section className="section">
              <div className="hero card">
                <div className="hero-copy">
                  <span className="eyebrow">Passo a passo, sem juridiquês</span>
                  <h2>As regras dos salários, explicadas.</h2>
                  <p className="lead">
                    Aqui define quanto se desconta de <strong>INSS</strong>, como se calcula o{' '}
                    <strong>IRT</strong> e o que acontece com <strong>atrasos e faltas</strong>.
                    Antes de publicar, teste o impacto no simulador. Cada publicação cria uma{' '}
                    <strong>versão imutável</strong>, válida para este mês e seguintes.
                  </p>
                  <div className="hero-actions">
                    <button type="button" className="btn primary" onClick={() => goToSection('taxes')}>
                      <Percent className="ic" /> Rever impostos
                    </button>
                    <button type="button" className="btn ghost" onClick={() => goToSection('irt')}>
                      <Table2 className="ic" /> Ver tabela de IRT
                    </button>
                  </div>
                </div>
                <div className="hero-flow" aria-label="Resumo do cálculo">
                  <div className="mini">
                    <span>Bruto</span>
                    <strong>{money(draftCalc.gross)}</strong>
                  </div>
                  <div className="mini-arrow">−</div>
                  <div className="mini">
                    <span>Descontos</span>
                    <strong>{money(draftCalc.totalDeductions)}</strong>
                  </div>
                  <div className="mini-arrow">=</div>
                  <div className="mini net">
                    <span>Líquido</span>
                    <strong>{money(draftCalc.net)}</strong>
                  </div>
                </div>
              </div>

              <div className="stats">
                <div className="stat">
                  <div className="s-label">
                    <History className="ic" /> Versão em vigor
                  </div>
                  <div className="s-value">v{latest?.version ?? 1}</div>
                  <div className="s-sub">
                    Desde {latest ? formatPeriod(latest.effectiveFrom) : '—'}
                  </div>
                </div>
                <div className="stat">
                  <div className="s-label">
                    <Users className="ic" /> INSS
                  </div>
                  <div className="s-value">{pct(draft.inss.employeeRate)} trabalhador</div>
                  <div className="s-sub">{pct(draft.inss.employerRate)} empresa · base própria</div>
                  {inssChanged && (
                    <span className="delta-chip">
                      {fmt(baselineRules.inss.employeeRate)}% → {fmt(draft.inss.employeeRate)}%
                    </span>
                  )}
                </div>
                <div className="stat">
                  <div className="s-label">
                    <Table2 className="ic" /> IRT
                  </div>
                  <div className="s-value">{draft.irt.brackets.length} escalões</div>
                  <div className="s-sub">Isenção até {money(draft.irt.exemptionLimit)}</div>
                  {irtChanged && <span className="delta-chip">tabela alterada</span>}
                </div>
                <div className="stat">
                  <div className="s-label">
                    <ShieldCheck className="ic" /> Excepções
                  </div>
                  <div className="s-value">{payrollRules.overrides.length}</div>
                  <div className="s-sub">Por categoria ou colaborador</div>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <span className="eyebrow">Como funciona</span>
                    <h3>Do salário bruto ao líquido</h3>
                    <p>
                      Cinco passos simples. O INSS e o IRT usam bases próprias, por isso a ordem
                      importa.
                    </p>
                  </div>
                  <span className="pill soft">5 passos</span>
                </div>
                <div className="card-b">
                  <ol className="flow">
                    <li>
                      <span className="flow-n">1</span>
                      <div>
                        <strong>Somam-se as rubricas</strong>
                        <p>
                          Salário-base, subsídios, horas extra e prémios formam o <strong>bruto</strong>.
                        </p>
                      </div>
                      <span className="pill soft tag">Bruto</span>
                    </li>
                    <li>
                      <span className="flow-n">2</span>
                      <div>
                        <strong>Calcula-se o INSS</strong>
                        <p>
                          Uma percentagem do salário sujeito a INSS. Desconta-se ao trabalhador e a
                          empresa paga a sua parte.
                        </p>
                      </div>
                      <span className="pill soft tag">INSS</span>
                    </li>
                    <li>
                      <span className="flow-n">3</span>
                      <div>
                        <strong>Calcula-se o IRT</strong>
                        <p>
                          Subtrai-se o INSS à matéria tributável e aplica-se o escalão da tabela.
                          Cada escalão tem uma parcela fixa e uma taxa.
                        </p>
                      </div>
                      <span className="pill soft tag">IRT</span>
                    </li>
                    <li>
                      <span className="flow-n">4</span>
                      <div>
                        <strong>Descontam-se faltas e atrasos</strong>
                        <p>
                          Faltas não justificadas e minutos de atraso fora da tolerância são
                          descontados ao valor/hora.
                        </p>
                      </div>
                      <span className="pill soft tag">Assiduidade</span>
                    </li>
                    <li>
                      <span className="flow-n">5</span>
                      <div>
                        <strong>Chega-se ao líquido</strong>
                        <p>
                          Bruto menos INSS, IRT, faltas, atrasos e outros descontos. Nunca fica
                          abaixo de zero.
                        </p>
                      </div>
                      <span className="pill brand tag">Líquido</span>
                    </li>
                  </ol>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>O que vai mudar</h3>
                    <p>
                      {changes.length
                        ? `${changes.length} alteração(ões) em relação à versão em vigor.`
                        : 'Comparação com a versão em vigor.'}
                    </p>
                  </div>
                  {changes.length > 0 && <span className="pill warn">Por publicar</span>}
                </div>
                <div className="card-b">
                  {changes.length === 0 ? (
                    <div className="empty">
                      <div className="empty-ic">
                        <Check className="ic" />
                      </div>
                      <strong>Está tudo igual à versão em vigor</strong>
                      <p>
                        Altere uma regra em qualquer secção para ver aqui o resumo das diferenças
                        antes de publicar.
                      </p>
                    </div>
                  ) : (
                    <div className="diff-list">
                      {changes.map((change) => (
                        <div className="diff-row" key={`${change.label}-${change.from}-${change.to}`}>
                          <span className="diff-label">{change.label}</span>
                          <span className="diff-from">{change.from}</span>
                          <span className="diff-arrow">→</span>
                          <span className="diff-to">{change.to}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>Checklist antes de publicar</h3>
                    <p>Confirmações automáticas para evitar erros.</p>
                  </div>
                </div>
                <div className="card-b">
                  <div className="checks">
                    {checklist.map((item) => (
                      <div className="check-row" key={item.label}>
                        {renderMark(item.ok, item.warn)}
                        <div>
                          <strong>{item.label}</strong>
                          <span>{item.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {section === 'taxes' && (
            <section className="section">
              <div className="sec-head">
                <div>
                  <span className="eyebrow">Passo 2</span>
                  <h2>Impostos e descontos</h2>
                  <p>
                    Estes valores aplicam-se a todos, salvo excepções por categoria ou colaborador.
                    Comece pelo INSS e depois ajuste atrasos e faltas.
                  </p>
                </div>
                <div className="sec-tools">
                  <button type="button" className="btn secondary small" onClick={resetTaxes}>
                    <RotateCcw className="ic" /> Repor recomendado
                  </button>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>INSS — Segurança Social</h3>
                    <p>
                      Percentagem aplicada ao salário sujeito. A base pode excluir algumas rubricas
                      (ver “Subsídios e abonos”).
                    </p>
                  </div>
                  <span className="pill brand">Base própria</span>
                </div>
                <div className="card-b">
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="inss-employee">Desconto ao trabalhador</label>
                      <div className="input-affix">
                        <input
                          className="input"
                          id="inss-employee"
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={draft.inss.employeeRate}
                          onChange={(event) =>
                            updateDraft((current) => ({
                              ...current,
                              inss: {
                                ...current.inss,
                                employeeRate: numberValue(event.target.value.replace(/\D/g, '')),
                              },
                            }))
                          }
                        />
                        <span className="suffix">%</span>
                      </div>
                      <span className="hint">Sai do salário do colaborador.</span>
                    </div>
                    <div className="field">
                      <label htmlFor="inss-employer">Contribuição da empresa</label>
                      <div className="input-affix">
                        <input
                          className="input"
                          id="inss-employer"
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={draft.inss.employerRate}
                          onChange={(event) =>
                            updateDraft((current) => ({
                              ...current,
                              inss: {
                                ...current.inss,
                                employerRate: numberValue(event.target.value),
                              },
                            }))
                          }
                        />
                        <span className="suffix">%</span>
                      </div>
                      <span className="hint">Custo da empresa, não desconta ao colaborador.</span>
                    </div>
                  </div>
                  <div className="inss-visual">
                    <div className="split">
                      <div className="worker" style={{ width: `${workerShare}%` }} />
                      <div className="company" style={{ width: `${100 - workerShare}%` }} />
                    </div>
                    <div className="split-legend">
                      <span>
                        <span className="legend-dot" style={{ background: 'var(--ds-brand)' }} />
                        Trabalhador <b>{pct(draft.inss.employeeRate)}</b>
                      </span>
                      <span>
                        <span className="legend-dot" style={{ background: 'var(--ds-info)' }} />
                        Empresa <b>{pct(draft.inss.employerRate)}</b>
                      </span>
                    </div>
                  </div>
                  <details className="help">
                    <summary>
                      <Info className="ic" /> O que é o INSS e porque é separado do IRT?
                    </summary>
                    <div className="help-body">
                      <p>
                        O INSS financia a protecção social e calcula-se sobre as rubricas marcadas
                        como <strong>sujeitas</strong>. O IRT é um imposto sobre o rendimento e tem a
                        sua própria base.
                      </p>
                      <p>
                        Por serem bases diferentes, uma rubrica pode pagar INSS e estar isenta de
                        IRT — é o caso típico dos subsídios de alimentação e transporte.
                      </p>
                    </div>
                  </details>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <div className="card-h">
                    <div>
                      <h3>Atrasos</h3>
                      <p>Como descontar os minutos de atraso.</p>
                    </div>
                  </div>
                  <div className="card-b">
                    <div className="field">
                      <label htmlFor="late-tolerance">Tolerância por dia</label>
                      <div className="input-affix">
                        <input
                          className="input"
                          id="late-tolerance"
                          type="text"
                          inputMode="numeric"
                          value={intText(draft.lateness.toleranceMinutes)}
                          onChange={(event) =>
                            updateDraft((current) => ({
                              ...current,
                              lateness: {
                                ...current.lateness,
                                toleranceMinutes: Math.max(0, Math.round(numberValue(event.target.value.replace(/\D/g, '')))),
                              },
                            }))
                          }
                        />
                        <span className="suffix">min</span>
                      </div>
                      <span className="hint">{lateHint}</span>
                    </div>
                    <div className="field" style={{ marginTop: 12 }}>
                      <span className="field-label">Método de desconto</span>
                      <div className="seg" role="group" aria-label="Método de desconto de atrasos">
                        <button
                          type="button"
                          className={draft.lateness.method === 'hourly' ? 'on' : ''}
                          onClick={() =>
                            updateDraft((current) => ({
                              ...current,
                              lateness: { ...current.lateness, method: 'hourly' },
                            }))
                          }
                        >
                          Por hora
                        </button>
                        <button
                          type="button"
                          className={draft.lateness.method === 'daily' ? 'on' : ''}
                          onClick={() =>
                            updateDraft((current) => ({
                              ...current,
                              lateness: { ...current.lateness, method: 'daily' },
                            }))
                          }
                        >
                          Por dia
                        </button>
                      </div>
                      <span className="hint" style={{ marginTop: 5 }}>
                        Por hora usa o salário/hora legal: salário × 12 ÷ (52 × horas semanais).
                      </span>
                    </div>
                    <details className="help">
                      <summary>
                        <Info className="ic" /> Como é calculado o desconto?
                      </summary>
                      <div className="help-body">
                        <p>
                          O sistema ignora os primeiros minutos dentro da tolerância. Só o excedente
                          é descontado.
                        </p>
                        <p>
                          <code>minutos efetivos = atraso real − tolerância</code>
                        </p>
                        <p>
                          <code>desconto = salário/hora × minutos ÷ 60</code>
                        </p>
                      </div>
                    </details>
                  </div>
                </div>

                <div className="card">
                  <div className="card-h">
                    <div>
                      <h3>Faltas</h3>
                      <p>Regra aplicada às ausências do mês.</p>
                    </div>
                  </div>
                  <div className="card-b">
                    <label className="switch" style={{ marginTop: 2 }}>
                      <input
                        type="checkbox"
                        checked={draft.absences.ignoreJustified}
                        onChange={(event) =>
                          updateDraft((current) => ({
                            ...current,
                            absences: { ignoreJustified: event.target.checked },
                          }))
                        }
                      />
                      <span className="track" />
                      <span className="sw-txt">Não descontar faltas justificadas</span>
                    </label>
                    <p className="hint" style={{ margin: '10px 0 0' }}>
                      Quando ligado, faltas com justificação aprovada não geram desconto. Faltas
                      injustificadas são sempre descontadas ao valor/hora.
                    </p>
                    <details className="help">
                      <summary>
                        <Info className="ic" /> O que conta como falta justificada?
                      </summary>
                      <div className="help-body">
                        <p>
                          Doença comprovada, luto, casamento, dever cívico ou outras situações
                          previstas na lei ou no regulamento interno. O RH marca a falta como
                          justificada no registo de assiduidade.
                        </p>
                      </div>
                    </details>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>Arredondamento e automação</h3>
                    <p>Detalhe técnico com impacto nos cêntimos.</p>
                  </div>
                </div>
                <div className="card-b">
                  <div className="grid-3">
                    <div className="field">
                      <label htmlFor="round-decimals">Casas decimais</label>
                      <select
                        className="select"
                        id="round-decimals"
                        value={draft.rounding.decimalPlaces}
                        onChange={(event) =>
                          updateDraft((current) => ({
                            ...current,
                            rounding: {
                              ...current.rounding,
                              decimalPlaces: Number(event.target.value),
                            },
                          }))
                        }
                      >
                        <option value={0}>0 (sem cêntimos)</option>
                        <option value={2}>2 (cêntimos)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="round-mode">Modo</label>
                      <select
                        className="select"
                        id="round-mode"
                        value={draft.rounding.mode}
                        onChange={(event) =>
                          updateDraft((current) => ({
                            ...current,
                            rounding: {
                              ...current.rounding,
                              mode: event.target.value as PayrollRuleValues['rounding']['mode'],
                            },
                          }))
                        }
                      >
                        <option value="halfUp">Meio para cima</option>
                        <option value="halfEven">Meio para par</option>
                        <option value="down">Para baixo</option>
                        <option value="up">Para cima</option>
                      </select>
                    </div>
                    <div className="field">
                      <span className="field-label">Aplicação automática</span>
                      <label className="switch" style={{ height: 38 }}>
                        <input
                          type="checkbox"
                          checked={draft.autoApply}
                          onChange={(event) =>
                            updateDraft((current) => ({
                              ...current,
                              autoApply: event.target.checked,
                            }))
                          }
                        />
                        <span className="track" />
                        <span className="sw-txt">Aplicar nas próximas folhas</span>
                      </label>
                    </div>
                  </div>
                  <p className="hint" style={{ marginTop: 8 }}>
                    Recomendado: 2 casas e “meio para cima”. A aplicação automática só deve ser
                    ligada depois de validar a versão.
                  </p>
                </div>
              </div>

              <div className="card example-card">
                <div className="card-h">
                  <div>
                    <h3>Exemplo rápido com 300.000 Kz</h3>
                    <p>Salário-base sem faltas, atrasos, subsídios ou outros descontos.</p>
                  </div>
                  <span className="pill brand">Validação</span>
                </div>
                <div className="card-b">
                  <div className="calc-lines">
                    <div className="calc-line">
                      <span>Remuneração bruta</span>
                      <strong>{money(exampleTax.gross)}</strong>
                    </div>
                    <div className="calc-line">
                      <span>INSS do trabalhador ({pct(exampleTax.inssRate)})</span>
                      <strong className="neg">− {money(exampleTax.inssEmployee)}</strong>
                    </div>
                    <div className="calc-line">
                      <span>Rendimento colectável (após INSS)</span>
                      <strong>{money(exampleTax.taxableIncome)}</strong>
                    </div>
                    <div className="calc-line">
                      <span>
                        IRT
                        {exampleTax.bracket ? ` · ${exampleTax.bracket.label}` : ''}
                      </span>
                      <strong className="neg">− {money(exampleTax.irt)}</strong>
                    </div>
                    <div className="calc-line total">
                      <span>Salário líquido</span>
                      <strong>{money(exampleTax.net)}</strong>
                    </div>
                  </div>
                  <p className="hint" style={{ marginTop: 10 }}>
                    Exemplo calculado com a versão em edição. Altere o INSS ou a tabela para ver o
                    impacto.
                  </p>
                </div>
              </div>
            </section>
          )}

          {section === 'irt' && (
            <section className="section">
              <div className="sec-head">
                <div>
                  <span className="eyebrow">Passo 3</span>
                  <h2>Tabela de IRT</h2>
                  <p>
                    O IRT é calculado por escalões. A parcela fixa e os limites são usados
                    exactamente como publicados — os saltos entre escalões são intencionais.
                  </p>
                </div>
                <div className="sec-tools">
                  <button type="button" className="btn secondary small" onClick={resetIrt}>
                    <RotateCcw className="ic" /> Repor tabela oficial 2026
                  </button>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>Escalões e taxas</h3>
                    <p>Fonte: Lei n.º 14/25 — Orçamento Geral do Estado 2026, Anexo I.</p>
                  </div>
                  <span className="pill soft">{draft.irt.brackets.length} escalões</span>
                </div>
                <div className="card-b">
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="irt-version">Identificação da tabela</label>
                      <input
                        className="input"
                        id="irt-version"
                        value={draft.irt.tableVersion}
                        onChange={(event) =>
                          updateDraft((current) => ({
                            ...current,
                            irt: { ...current.irt, tableVersion: event.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="irt-exemption">Limite de isenção</label>
                      <div className="input-affix">
                        <input
                          className="input"
                          id="irt-exemption"
                          type="text"
                          inputMode="numeric"
                          value={intText(draft.irt.exemptionLimit)}
                          onChange={(event) =>
                            updateDraft((current) => ({
                              ...current,
                              irt: {
                                ...current.irt,
                                exemptionLimit: numberValue(event.target.value.replace(/\D/g, '')),
                              },
                            }))
                          }
                        />
                        <span className="suffix">Kz</span>
                      </div>
                      <span className="hint">
                        Abaixo deste rendimento colectável, o IRT é zero.
                      </span>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table aria-label="Escalões de IRT">
                      <thead>
                        <tr>
                          <th>Escalão</th>
                          <th className="num">Até (Kz)</th>
                          <th className="num">Limite inferior</th>
                          <th className="num">Parcela fixa</th>
                          <th className="num">Taxa</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {draft.irt.brackets.map((bracket, index) => (
                          <tr
                            key={bracket.id}
                            className={draftCalc.bracket?.id === bracket.id ? 'is-active' : ''}
                          >
                            <td>
                              <input
                                className="input cell-input"
                                value={bracket.label}
                                aria-label={`Nome do escalão ${index + 1}`}
                                onChange={(event) =>
                                  updateBracket(index, { label: event.target.value })
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input cell-input num"
                                type="text"
                                inputMode="numeric"
                                value={bracket.upTo === null ? '' : intText(bracket.upTo)}
                                placeholder="Sem limite"
                                aria-label={`Limite superior do escalão ${index + 1}`}
                                onChange={(event) =>
                                  updateBracket(index, {
                                    upTo:
                                      event.target.value === ''
                                        ? null
                                        : numberValue(event.target.value),
                                  })
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input cell-input num"
                                type="text"
                                inputMode="numeric"
                                value={intText(bracket.lowerLimit)}
                                aria-label={`Limite inferior do escalão ${index + 1}`}
                                onChange={(event) =>
                                  updateBracket(index, {
                                    lowerLimit: numberValue(event.target.value.replace(/\D/g, '')),
                                  })
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input cell-input num"
                                type="text"
                                inputMode="numeric"
                                value={intText(bracket.fixed)}
                                aria-label={`Parcela fixa do escalão ${index + 1}`}
                                onChange={(event) =>
                                  updateBracket(index, { fixed: numberValue(event.target.value.replace(/\D/g, '')) })
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input cell-input num"
                                type="number"
                                min="0"
                                max="100"
                                step="0.1"
                                value={bracket.rate}
                                aria-label={`Taxa do escalão ${index + 1}`}
                                onChange={(event) =>
                                  updateBracket(index, { rate: numberValue(event.target.value) })
                                }
                              />
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn danger small"
                                title="Remover escalão"
                                aria-label={`Remover escalão ${index + 1}`}
                                onClick={() => removeBracket(index)}
                              >
                                <Trash2 className="ic" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-foot">
                    <button type="button" className="btn ghost small" onClick={addBracket}>
                      <Plus className="ic" /> Adicionar escalão
                    </button>
                    <span className="tiny muted">
                      O último escalão pode não ter limite superior. Os limites superiores têm de ser
                      crescentes.
                    </span>
                  </div>
                  <details className="help">
                    <summary>
                      <Info className="ic" /> Porque há saltos entre escalões?
                    </summary>
                    <div className="help-body">
                      <p>
                        A lei publica uma <strong>parcela fixa</strong> para cada escalão. Não se deve
                        interpolar nem suavizar: o valor é aplicado tal como está na tabela oficial.
                      </p>
                      <p>
                        <code>
                          IRT = parcela fixa + (rendimento colectável − limite inferior) × taxa
                        </code>
                      </p>
                      <p>
                        Se o rendimento colectável estiver dentro do limite de isenção, o IRT é
                        zero.
                      </p>
                    </div>
                  </details>
                </div>
              </div>

              <div className="card example-card">
                <div className="card-h">
                  <div>
                    <h3>Exemplo de aplicação</h3>
                    <p>Usa o salário-base do simulador para mostrar o escalão aplicado.</p>
                  </div>
                  <span className="pill brand">Ao vivo</span>
                </div>
                <div className="card-b">
                  {draftCalc.taxableIncome <= Number(draft.irt.exemptionLimit) ? (
                    <div className="calc-lines">
                      <div className="calc-line">
                        <span>Rendimento colectável (após INSS)</span>
                        <strong>{money(draftCalc.taxableIncome)}</strong>
                      </div>
                      <div className="calc-line">
                        <span>Limite de isenção</span>
                        <strong>{money(draft.irt.exemptionLimit)}</strong>
                      </div>
                      <div className="calc-line total">
                        <span>IRT</span>
                        <strong>{money(0)}</strong>
                      </div>
                      <p className="hint" style={{ marginTop: 8 }}>
                        O rendimento colectável está dentro da isenção. Não há IRT a pagar.
                      </p>
                    </div>
                  ) : !draftCalc.bracket || Number(draftCalc.bracket.rate) === 0 ? (
                    <div className="calc-lines">
                      <div className="calc-line">
                        <span>Rendimento colectável (após INSS)</span>
                        <strong>{money(draftCalc.taxableIncome)}</strong>
                      </div>
                      <div className="calc-line total">
                        <span>IRT</span>
                        <strong>{money(0)}</strong>
                      </div>
                      <p className="hint" style={{ marginTop: 8 }}>
                        O escalão aplicável tem taxa zero.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="calc-lines">
                        <div className="calc-line">
                          <span>Rendimento colectável (após INSS)</span>
                          <strong>{money(draftCalc.taxableIncome)}</strong>
                        </div>
                        <div className="calc-line">
                          <span>Escalão aplicável</span>
                          <strong>{draftCalc.bracket.label}</strong>
                        </div>
                        <div className="calc-line">
                          <span>Fórmula</span>
                          <strong>
                            {money(draftCalc.bracket.fixed)} + ({money(draftCalc.taxableIncome)} −{' '}
                            {money(draftCalc.bracket.lowerLimit)}) × {pct(draftCalc.bracket.rate)}
                          </strong>
                        </div>
                        <div className="calc-line total">
                          <span>IRT</span>
                          <strong>{money(draftCalc.irt)}</strong>
                        </div>
                      </div>
                      <p className="hint" style={{ marginTop: 8 }}>
                        Valores calculados com o salário e subsídios do simulador.
                      </p>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          {section === 'components' && (
            <section className="section">
              <div className="sec-head">
                <div>
                  <span className="eyebrow">Passo 4</span>
                  <h2>Subsídios e abonos</h2>
                  <p>
                    Decida o que entra nas bases de INSS e de IRT. Uma rubrica pode pagar INSS e
                    estar isenta de IRT — as bases são independentes.
                  </p>
                </div>
                <div className="sec-tools">
                  <button type="button" className="btn secondary small" onClick={resetComponents}>
                    <RotateCcw className="ic" /> Repor recomendado
                  </button>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>Matriz de incidência</h3>
                    <p>
                      “Sujeito” entra na base; “Isento” e “Não sujeito” não entram; “Isento até” só
                      entra acima do limite.
                    </p>
                  </div>
                </div>
                <div className="card-b">
                  <div className="legend">
                    <span className="pill good">Sujeito</span>
                    <span className="pill soft">Isento</span>
                    <span className="pill soft">Não sujeito</span>
                    <span className="pill warn">Isento até limite</span>
                  </div>
                  <div className="comp-list">
                    {EARNING_COMPONENTS.map((component) => {
                      const rule = draft.components[component.code] ?? component.incidence;
                      const limit = rule.irtExemptLimit;
                      const limitType = !limit || limit.type === 'none' ? 'none' : limit.type;

                      return (
                        <div className="comp" key={component.code}>
                          <div className="comp-main">
                            <div className="c-name">
                              {component.label} <span className="code">{component.code}</span>
                            </div>
                            <p className="c-desc">
                              {COMPONENT_DESCRIPTIONS[component.code] ?? component.label}
                            </p>
                          </div>
                          <div className="comp-controls">
                            <label className="mini-field">
                              <span>INSS</span>
                              <select
                                className="select"
                                value={rule.inss}
                                onChange={(event) =>
                                  updateComponent(component.code, {
                                    inss: event.target.value as InssTreatment,
                                  })
                                }
                              >
                                {INSS_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="mini-field">
                              <span>IRT</span>
                              <select
                                className="select"
                                value={rule.irt}
                                onChange={(event) =>
                                  updateComponent(component.code, {
                                    irt: event.target.value as IncidenceTreatment,
                                  })
                                }
                              >
                                {IRT_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {rule.irt === 'exemptUpTo' && (
                              <div className="mini-field">
                                <span>Limite de isenção de IRT</span>
                                <div className="limit-editor">
                                  <div
                                    className="seg small"
                                    role="group"
                                    aria-label={`Tipo de isenção de ${component.label}`}
                                  >
                                    <button
                                      type="button"
                                      className={limitType === 'none' ? 'on' : ''}
                                      onClick={() => setLimitType(component.code, 'none')}
                                    >
                                      Sem isenção
                                    </button>
                                    <button
                                      type="button"
                                      className={limitType === 'fixed' ? 'on' : ''}
                                      onClick={() => setLimitType(component.code, 'fixed')}
                                    >
                                      Valor fixo
                                    </button>
                                    <button
                                      type="button"
                                      className={
                                        limitType === 'percentOfBaseSalary' ? 'on' : ''
                                      }
                                      onClick={() =>
                                        setLimitType(component.code, 'percentOfBaseSalary')
                                      }
                                    >
                                      % do base
                                    </button>
                                  </div>
                                  {limitType === 'fixed' && (
                                    <div className="limit-row">
                                      <input
                                        className="input"
                                        type="text"
                                        inputMode="numeric"
                                        value={limit?.type === 'fixed' ? intText(limit.amount) : ''}
                                        aria-label={`Limite fixo de ${component.label}`}
                                        onChange={(event) =>
                                          updateComponentLimit(component.code, {
                                            type: 'fixed',
                                            amount: numberValue(event.target.value.replace(/\D/g, '')),
                                            period: 'month',
                                          })
                                        }
                                      />
                                      <span className="tiny muted">Kz/mês</span>
                                    </div>
                                  )}
                                  {limitType === 'percentOfBaseSalary' && (
                                    <div className="limit-row">
                                      <input
                                        className="input"
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.1"
                                        value={
                                          limit?.type === 'percentOfBaseSalary' ? limit.percent : 0
                                        }
                                        aria-label={`Percentagem de ${component.label}`}
                                        onChange={(event) =>
                                          updateComponentLimit(component.code, {
                                            type: 'percentOfBaseSalary',
                                            percent: numberValue(event.target.value),
                                          })
                                        }
                                      />
                                      <span className="tiny muted">% do salário-base</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <details className="help">
                    <summary>
                      <Info className="ic" /> Qual a diferença entre isento e não sujeito?
                    </summary>
                    <div className="help-body">
                      <p>
                        <strong>Isento</strong>: a rubrica está no âmbito do imposto, mas a lei
                        dispensa o pagamento. <strong>Não sujeito</strong>: a rubrica está fora do
                        âmbito (por exemplo, reembolso de despesas comprovadas).
                      </p>
                      <p>
                        Para o INSS não existe a categoria “isento até”: ou a rubrica é sujeita, ou é
                        isenta/não sujeita.
                      </p>
                    </div>
                  </details>
                </div>
              </div>
            </section>
          )}

          {section === 'overrides' && (
            <section className="section">
              <div className="sec-head">
                <div>
                  <span className="eyebrow">Passo 5</span>
                  <h2>Excepções</h2>
                  <p>
                    Condições próprias para uma categoria ou colaborador. Só os campos indicados
                    mudam; os restantes continuam a herdar a versão global.
                  </p>
                </div>
              </div>

              <div className="card">
                <div className="card-h">
                  <div>
                    <h3>Como funciona a herança</h3>
                    <p>A regra mais específica ganha, campo a campo.</p>
                  </div>
                  <span className="pill brand">{payrollRules.overrides.length} activa(s)</span>
                </div>
                <div className="card-b">
                  <div className="inherit">
                    <span className="inherit-node active">Global</span>
                    <span className="inherit-arrow">→</span>
                    <span className="inherit-node">Categoria</span>
                    <span className="inherit-arrow">→</span>
                    <span className="inherit-node">Colaborador</span>
                  </div>
                  <p className="hint" style={{ marginTop: 9 }}>
                    Exemplo: uma categoria pode ter tolerância de atraso diferente, mantendo as
                    taxas de INSS globais. As excepções são guardadas imediatamente — não dependem da
                    publicação de uma versão.
                  </p>

                  <div style={{ marginTop: 12 }}>
                    {payrollRules.overrides.length === 0 ? (
                      <div className="empty">
                        <div className="empty-ic">
                          <ShieldCheck className="ic" />
                        </div>
                        <strong>Sem excepções registadas</strong>
                        <p>
                          Todos os colaboradores seguem a versão global. Crie uma excepção quando uma
                          categoria ou pessoa tiver condições diferentes.
                        </p>
                        <button type="button" className="btn secondary small" onClick={addExampleOverride}>
                          <Plus className="ic" /> Criar exemplo
                        </button>
                      </div>
                    ) : (
                      <div className="ov-list">
                        {payrollRules.overrides.map((override) => {
                          const target =
                            override.scope === 'employee'
                              ? employees.find((employee) => employee.id === override.target)
                                  ?.name ?? override.target
                              : override.target;
                          return (
                            <div className="ov-item" key={override.id}>
                              <span
                                className={`pill ${
                                  override.scope === 'category' ? 'brand' : 'good'
                                }`}
                              >
                                {override.scope === 'category' ? 'Categoria' : 'Colaborador'}
                              </span>
                              <div className="ov-main">
                                <strong>{target}</strong>
                                <p>{describePatch(override.patch)}</p>
                                <p className="tiny muted">
                                  Vigente desde {formatPeriod(override.effectiveFrom)} ·{' '}
                                  {override.justification || 'Sem fundamento indicado'}
                                </p>
                              </div>
                              <button
                                type="button"
                                className="btn danger small"
                                onClick={() => removeOverride(override)}
                              >
                                <Trash2 className="ic" /> Remover
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="form-block">
                    <h4>Nova excepção</h4>
                    <p className="form-sub">
                      Escolha quem é abrangido e o único parâmetro que deve ser diferente.
                    </p>
                    <div className="grid-2">
                      <div className="field">
                        <span className="field-label">Âmbito</span>
                        <div className="seg" role="group" aria-label="Âmbito da excepção">
                          <button
                            type="button"
                            className={overrideForm.scope === 'category' ? 'on' : ''}
                            onClick={() => {
                              setOverrideError('');
                              setOverrideForm((current) => ({
                                ...current,
                                scope: 'category',
                                target: '',
                              }));
                            }}
                          >
                            Categoria
                          </button>
                          <button
                            type="button"
                            className={overrideForm.scope === 'employee' ? 'on' : ''}
                            onClick={() => {
                              setOverrideError('');
                              setOverrideForm((current) => ({
                                ...current,
                                scope: 'employee',
                                target: '',
                              }));
                            }}
                          >
                            Colaborador
                          </button>
                        </div>
                      </div>
                      <div className="field">
                        <label htmlFor="ov-target">
                          {overrideForm.scope === 'category'
                            ? 'Categoria profissional'
                            : 'Colaborador'}
                        </label>
                        <select
                          className="select"
                          id="ov-target"
                          value={overrideForm.target}
                          onChange={(event) => {
                            setOverrideError('');
                            setOverrideForm((current) => ({
                              ...current,
                              target: event.target.value,
                            }));
                          }}
                        >
                          <option value="">
                            {overrideForm.scope === 'category'
                              ? 'Selecionar categoria'
                              : 'Selecionar colaborador'}
                          </option>
                          {overrideForm.scope === 'category'
                            ? categories.map((category) => (
                                <option key={category} value={category}>
                                  {category}
                                </option>
                              ))
                            : employees.map((employee) => (
                                <option key={employee.id} value={employee.id}>
                                  {employee.name} — {employee.professionalCategory ?? 'Sem categoria'}
                                </option>
                              ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="ov-effective">Vigência</label>
                        <input
                          className="input"
                          id="ov-effective"
                          type="month"
                          value={overrideForm.effectiveFrom}
                          onChange={(event) =>
                            setOverrideForm((current) => ({
                              ...current,
                              effectiveFrom: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ov-just">Fundamento</label>
                        <input
                          className="input"
                          id="ov-just"
                          value={overrideForm.justification}
                          placeholder="Ex.: acordo colectivo de categoria"
                          onChange={(event) =>
                            setOverrideForm((current) => ({
                              ...current,
                              justification: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ov-param">Parâmetro a alterar</label>
                        <select
                          className="select"
                          id="ov-param"
                          value={overrideForm.param}
                          onChange={(event) =>
                            setOverrideForm((current) => ({
                              ...current,
                              param: event.target.value as OverrideParam,
                              value: '',
                            }))
                          }
                        >
                          {Object.entries(OVERRIDE_PARAMS).map(([key, value]) => (
                            <option key={key} value={key}>
                              {value.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="ov-value">Novo valor</label>
                        <div className="input-affix">
                          <input
                            className="input"
                            id="ov-value"
                            type="number"
                            step="0.1"
                            value={overrideForm.value}
                            placeholder={OVERRIDE_PARAMS[overrideForm.param].placeholder}
                            onChange={(event) =>
                              setOverrideForm((current) => ({
                                ...current,
                                value: event.target.value,
                              }))
                            }
                          />
                          <span className="suffix">{OVERRIDE_PARAMS[overrideForm.param].suffix}</span>
                        </div>
                        <span className="hint">Os restantes parâmetros são herdados.</span>
                      </div>
                    </div>
                    {overrideError && (
                      <div className="callout danger" style={{ marginTop: 10 }}>
                        <AlertTriangle className="ic" />
                        <div>{overrideError}</div>
                      </div>
                    )}
                    <div className="form-actions">
                      <button type="button" className="btn primary" onClick={submitOverride}>
                        <Plus className="ic" /> Adicionar excepção
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="callout info">
                <Info className="ic" />
                <div>
                  <strong>A simulação usa as regras globais.</strong> As excepções aplicam-se apenas
                  aos colaboradores ou categorias abrangidos, quando a folha é gerada.
                </div>
              </div>
            </section>
          )}
        </div>

        <aside className="sim card" aria-label="Simulador de salário">
          <div className="sim-head">
            <div>
              <span className="eyebrow">Simulador</span>
              <h3>Teste antes de publicar</h3>
            </div>
            <button
              type="button"
              className="icon-btn"
              title="Repor valores do simulador"
              aria-label="Repor simulador"
              onClick={() => {
                setSim(DEFAULT_SIM);
                toast('Simulador reposto.');
              }}
            >
              <RotateCcw className="ic" />
            </button>
          </div>
          <p className="sim-sub">Altere os valores e veja o impacto das regras no mesmo instante.</p>
          <div className="sim-fields">
            <div className="field">
              <label className="field-label" htmlFor="sim-base">
                Salário-base
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-base"
                  type="text"
                  inputMode="numeric"
                  value={sim.base}
                  onChange={(event) =>
                    setSim((current) => ({ ...current, base: maskInt(event.target.value) }))
                  }
                />
                <span className="suffix">Kz</span>
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sim-meal">
                Alimentação
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-meal"
                  type="text"
                  inputMode="numeric"
                  value={sim.meal}
                  onChange={(event) =>
                    setSim((current) => ({ ...current, meal: maskInt(event.target.value) }))
                  }
                />
                <span className="suffix">Kz</span>
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sim-transport">
                Transporte
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-transport"
                  type="text"
                  inputMode="numeric"
                  value={sim.transport}
                  onChange={(event) =>
                    setSim((current) => ({
                      ...current,
                      transport: maskInt(event.target.value),
                    }))
                  }
                />
                <span className="suffix">Kz</span>
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sim-overtime">
                Horas extra
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-overtime"
                  type="text"
                  inputMode="numeric"
                  value={sim.overtime}
                  onChange={(event) =>
                    setSim((current) => ({
                      ...current,
                      overtime: maskInt(event.target.value),
                    }))
                  }
                />
                <span className="suffix">Kz</span>
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sim-absence">
                Faltas não justificadas
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-absence"
                  type="text"
                  inputMode="numeric"
                  value={sim.absenceHours}
                  onChange={(event) =>
                    setSim((current) => ({
                      ...current,
                      absenceHours: maskInt(event.target.value),
                    }))
                  }
                />
                <span className="suffix">h</span>
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sim-late">
                Atrasos no mês
              </label>
              <div className="input-affix">
                <input
                  className="input"
                  id="sim-late"
                  type="text"
                  inputMode="numeric"
                  value={sim.lateMinutes}
                  onChange={(event) =>
                    setSim((current) => ({
                      ...current,
                      lateMinutes: maskInt(event.target.value),
                    }))
                  }
                />
                <span className="suffix">min</span>
              </div>
            </div>
            <details>
              <summary>
                <Calculator className="ic" /> Opções avançadas
              </summary>
              <div className="sim-advanced">
                <div className="field">
                  <label className="field-label" htmlFor="sim-weekly">
                    Horas semanais
                  </label>
                  <div className="input-affix">
                    <input
                      className="input"
                      id="sim-weekly"
                      type="text"
                  inputMode="numeric"
                      value={sim.weeklyHours}
                      onChange={(event) =>
                        setSim((current) => ({
                          ...current,
                          weeklyHours: maskInt(event.target.value),
                        }))
                      }
                    />
                    <span className="suffix">h</span>
                  </div>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="sim-other">
                    Outros descontos
                  </label>
                  <div className="input-affix">
                    <input
                      className="input"
                      id="sim-other"
                      type="text"
                  inputMode="numeric"
                      value={sim.otherDeductions}
                      onChange={(event) =>
                        setSim((current) => ({
                          ...current,
                          otherDeductions: maskInt(event.target.value),
                        }))
                      }
                    />
                    <span className="suffix">Kz</span>
                  </div>
                </div>
              </div>
            </details>
          </div>

          <div className="sim-results">
            <div className="sim-card base">
              <div className="sim-card-h">
                <span className="sc-label">
                  <History className="ic" /> Em vigor · v{latest?.version ?? 1}
                </span>
                <span className="sc-net">{money(baseCalc.net)}</span>
              </div>
              <div className="sim-card-b">
                <div className="sim-row">
                  <span>Bruto</span>
                  <strong>{money(baseCalc.gross)}</strong>
                </div>
                <div className="sim-row">
                  <span>INSS ({pct(baseCalc.inssRate)})</span>
                  <strong className="neg">− {money(baseCalc.inssEmployee)}</strong>
                </div>
                <div className="sim-row">
                  <span>IRT</span>
                  <strong className="neg">− {money(baseCalc.irt)}</strong>
                </div>
                <div className="sim-row">
                  <span>Faltas</span>
                  <strong className="neg">− {money(baseCalc.absenceDeductions)}</strong>
                </div>
                <div className="sim-row">
                  <span>Atrasos</span>
                  <strong className="neg">− {money(baseCalc.lateDeductions)}</strong>
                </div>
                <div className="sim-row">
                  <span>Outros descontos</span>
                  <strong className="neg">− {money(baseCalc.otherDeductions)}</strong>
                </div>
              </div>
            </div>

            <div className="sim-card draft">
              <div className="sim-card-h">
                <span className="sc-label">
                  <Calculator className="ic" /> Com as suas alterações
                </span>
                <span className="sc-net">{money(draftCalc.net)}</span>
              </div>
              <div className={`sim-delta ${deltaClass}`}>
                <span>
                  {sameNet
                    ? 'Igual à versão em vigor'
                    : delta > 0
                      ? 'O colaborador recebe mais'
                      : 'O colaborador recebe menos'}
                </span>
                <span>{deltaText}</span>
              </div>
              <div className="sim-card-b">
                <div className="sim-row">
                  <span>Bruto</span>
                  <strong>{money(draftCalc.gross)}</strong>
                </div>
                <div className="sim-row">
                  <span>INSS ({pct(draftCalc.inssRate)})</span>
                  <strong className="neg">− {money(draftCalc.inssEmployee)}</strong>
                </div>
                <div className="sim-row">
                  <span>IRT</span>
                  <strong className="neg">− {money(draftCalc.irt)}</strong>
                </div>
                <div className="sim-row">
                  <span>Faltas</span>
                  <strong className="neg">− {money(draftCalc.absenceDeductions)}</strong>
                </div>
                <div className="sim-row">
                  <span>Atrasos</span>
                  <strong className="neg">− {money(draftCalc.lateDeductions)}</strong>
                </div>
                <div className="sim-row">
                  <span>Outros descontos</span>
                  <strong className="neg">− {money(draftCalc.otherDeductions)}</strong>
                </div>
              </div>
            </div>
          </div>

          <p className="sim-note">
            Cálculo estimado. Atrasos e faltas usam o salário-base para o valor/hora. As excepções
            não entram nesta simulação.
          </p>
        </aside>
      </div>

      {modal === 'publish' && (
        <div
          className="overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-label="Publicar nova versão">
            <div className="modal-h">
              <div>
                <span className="eyebrow">Nova versão</span>
                <h3>Publicar alterações</h3>
                <p>
                  Passa a valer a partir do mês indicado. Versões anteriores ficam no histórico.
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Fechar"
                onClick={() => setModal(null)}
              >
                <X className="ic" />
              </button>
            </div>
            <div className="modal-b">
              <div className="callout info">
                <Info className="ic" />
                <div>
                  <strong>O que acontece ao publicar?</strong> É criada uma versão imutável com as
                  regras atuais. Salários já aprovados ou pagos não são alterados.
                </div>
              </div>
              <div className="grid-2">
                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="pub-name">Nome da versão</label>
                  <input
                    className="input"
                    id="pub-name"
                    value={meta.name}
                    onChange={(event) =>
                      setMeta((current) => ({ ...current, name: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="pub-effective">Vigência</label>
                  <input
                    className="input"
                    id="pub-effective"
                    type="month"
                    value={meta.effectiveFrom}
                    onChange={(event) =>
                      setMeta((current) => ({ ...current, effectiveFrom: event.target.value }))
                    }
                  />
                  <span className="hint">Não pode ser anterior à versão em vigor.</span>
                </div>
                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="pub-just">Fundamento da alteração</label>
                  <textarea
                    className="textarea"
                    id="pub-just"
                    rows={2}
                    value={meta.justification}
                    placeholder="Ex.: actualização da tabela do OGE 2027."
                    onChange={(event) =>
                      setMeta((current) => ({ ...current, justification: event.target.value }))
                    }
                  />
                  <span className="hint">Fica registado no histórico e na versão publicada.</span>
                </div>
              </div>

              {renderValidation(true)}

              <h4>Resumo das alterações</h4>
              <div className="pub-summary">
                {changes.length === 0 ? (
                  <div className="empty" style={{ padding: 14 }}>
                    <strong>Sem alterações às regras</strong>
                    <p>Altere uma regra para poder publicar uma nova versão.</p>
                  </div>
                ) : (
                  <div className="diff-list">
                    {changes.map((change) => (
                      <div className="diff-row" key={`pub-${change.label}-${change.from}-${change.to}`}>
                        <span className="diff-label">{change.label}</span>
                        <span className="diff-from">{change.from}</span>
                        <span className="diff-arrow">→</span>
                        <span className="diff-to">{change.to}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="modal-f">
              <span className="f-note">
                {changes.length === 0
                  ? 'Sem alterações para publicar.'
                  : validationErrors.length > 0
                    ? 'Corrija os problemas indicados.'
                    : 'Cria uma versão imutável.'}
              </span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn ghost" onClick={() => setModal(null)}>
                  Cancelar
                </button>
                <button type="button" className="btn primary" disabled={!canPublish} onClick={publish}>
                  <Save className="ic" /> Publicar v{nextVersion}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modal === 'history' && (
        <div
          className="overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <div
            className="modal wide"
            role="dialog"
            aria-modal="true"
            aria-label="Histórico de versões"
          >
            <div className="modal-h">
              <div>
                <span className="eyebrow">Histórico</span>
                <h3>Versões publicadas</h3>
                <p>As versões são imutáveis e mantêm autor, data e fundamento.</p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Fechar"
                onClick={() => setModal(null)}
              >
                <X className="ic" />
              </button>
            </div>
            <div className="modal-b">
              <div className="history-list">
                {[...sortedVersions].reverse().map((version) => {
                  const isCurrent = version.id === latest?.id;
                  const isFuture = version.effectiveFrom > currentPeriod();
                  return (
                    <div className={`history-item ${isCurrent ? 'current' : ''}`} key={version.id}>
                      <div className="v-badge">v{version.version}</div>
                      <div className="history-main">
                        <div className="h-top">
                          <strong>{version.name}</strong>
                          {isCurrent ? (
                            <span className="pill good">Em vigor</span>
                          ) : isFuture ? (
                            <span className="pill soft">Programada</span>
                          ) : (
                            <span className="pill soft">Substituída</span>
                          )}
                        </div>
                        <p>
                          Vigente desde {formatPeriodLower(version.effectiveFrom)} · criada em{' '}
                          {formatDate(version.createdAt)} por {version.createdBy || '—'}
                        </p>
                        <p>
                          INSS {pct(version.rules.inss.employeeRate)} /{' '}
                          {pct(version.rules.inss.employerRate)} · {version.rules.irt.brackets.length}{' '}
                          escalões de IRT · tolerância{' '}
                          {Math.round(version.rules.lateness.toleranceMinutes)} min
                        </p>
                        {version.justification && (
                          <p className="h-just">“{version.justification}”</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <h4>Excepções activas</h4>
              {payrollRules.overrides.length === 0 ? (
                <p className="hint">Sem excepções activas.</p>
              ) : (
                <div className="ov-list">
                  {payrollRules.overrides.map((override) => {
                    const target =
                      override.scope === 'employee'
                        ? employees.find((employee) => employee.id === override.target)?.name ??
                          override.target
                        : override.target;
                    return (
                      <div className="ov-item" key={override.id}>
                        <span className="pill brand">
                          {override.scope === 'category' ? 'Categoria' : 'Colaborador'}
                        </span>
                        <div className="ov-main">
                          <strong>{target}</strong>
                          <p>{describePatch(override.patch)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="modal-f">
              <span className="f-note">
                A versão em vigor é aplicada às folhas do período correspondente e seguintes.
              </span>
              <button type="button" className="btn secondary" onClick={() => setModal(null)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
