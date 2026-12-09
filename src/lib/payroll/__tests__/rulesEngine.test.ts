import { describe, expect, it } from 'vitest';
import { createDefaultPayrollRules, createDefaultPayrollRulesVersion } from '../defaults';
import {
  isPeriodEffective,
  mergeRuleValues,
  resolveRules,
  selectRulesVersion,
  validateRules,
} from '../rulesEngine';
import type { PayrollRuleOverride, PayrollRulesConfig, PayrollRuleValues } from '../types';

const buildConfig = (): PayrollRulesConfig => {
  const v1 = createDefaultPayrollRulesVersion('2026-01');
  const v2 = createDefaultPayrollRulesVersion('2026-07');
  v2.id = 'payroll-rules-2026-v2';
  v2.version = 2;
  v2.name = 'IRT Angola 2026 — versão 2';
  v2.rules = { ...v2.rules, inss: { employeeRate: 5, employerRate: 8 } };

  const categoryOverride: PayrollRuleOverride = {
    id: 'override-category',
    scope: 'category',
    target: 'Técnico Superior',
    effectiveFrom: '2026-03',
    version: 1,
    active: true,
    patch: { inss: { employeeRate: 4 } },
    justification: 'Acordo colectivo de categoria.',
    author: 'Admin RH',
    createdAt: '2026-03-01T00:00:00.000Z',
  };

  const employeeOverride: PayrollRuleOverride = {
    id: 'override-employee',
    scope: 'employee',
    target: 'emp-1',
    effectiveFrom: '2026-02',
    version: 1,
    active: true,
    patch: {
      components: {
        mealAllowance: {
          irtExemptLimit: { type: 'fixed', amount: 35000, period: 'month' },
        },
      },
    },
    justification: 'Subsídio de alimentação negociado individualmente.',
    author: 'Admin RH',
    createdAt: '2026-02-01T00:00:00.000Z',
  };

  return {
    versions: [v1, v2],
    overrides: [categoryOverride, employeeOverride],
  };
};

const mealLimit = (rules: PayrollRuleValues) =>
  rules.components.mealAllowance.irtExemptLimit;

describe('PayrollRulesEngine — vigência', () => {
  it('compara períodos AAAA-MM', () => {
    expect(isPeriodEffective('2026-01', '2026-01')).toBe(true);
    expect(isPeriodEffective('2026-02', '2026-01')).toBe(false);
    expect(isPeriodEffective('2026-01', '2027-03')).toBe(true);
  });

  it('escolhe a versão mais recente eficaz para o período', () => {
    const config = buildConfig();

    expect(selectRulesVersion(config, '2026-06')?.version).toBe(1);
    expect(selectRulesVersion(config, '2026-07')?.version).toBe(2);
    expect(selectRulesVersion(config, '2027-01')?.version).toBe(2);
    expect(selectRulesVersion(config, '2025-12')).toBeNull();
  });
});

describe('PayrollRulesEngine — herança de overrides', () => {
  it('em 2026-01 não aplica excepções futuras', () => {
    const resolved = resolveRules({
      config: buildConfig(),
      period: '2026-01',
      category: 'Técnico Superior',
      employeeId: 'emp-1',
    });

    expect(resolved).not.toBeNull();
    expect(resolved?.rules.inss.employeeRate).toBe(3);
    expect(mealLimit(resolved!.rules)).toEqual({
      type: 'fixed',
      amount: 30000,
      period: 'month',
    });
    expect(resolved?.appliedOverrides).toHaveLength(0);
  });

  it('em 2026-02 aplica apenas a excepção individual', () => {
    const resolved = resolveRules({
      config: buildConfig(),
      period: '2026-02',
      category: 'Técnico Superior',
      employeeId: 'emp-1',
    });

    expect(resolved?.rules.inss.employeeRate).toBe(3);
    expect(mealLimit(resolved!.rules)).toEqual({
      type: 'fixed',
      amount: 35000,
      period: 'month',
    });
    expect(resolved?.appliedOverrides.map((override) => override.id)).toEqual([
      'override-employee',
    ]);
  });

  it('em 2026-04 aplica categoria e colaborador, herdando o resto da global', () => {
    const resolved = resolveRules({
      config: buildConfig(),
      period: '2026-04',
      category: 'Técnico Superior',
      employeeId: 'emp-1',
    });

    expect(resolved?.rules.inss.employeeRate).toBe(4);
    expect(resolved?.rules.inss.employerRate).toBe(8);
    expect(resolved?.rules.irt.brackets).toHaveLength(11);
    expect(resolved?.rules.irt.tableVersion).toContain('OGE 2026');
    expect(resolved?.appliedOverrides.map((override) => override.scope)).toEqual([
      'category',
      'employee',
    ]);
  });

  it('em 2026-08 a categoria mantém o override face à nova versão global', () => {
    const resolved = resolveRules({
      config: buildConfig(),
      period: '2026-08',
      category: 'Técnico Superior',
      employeeId: 'emp-1',
    });

    expect(resolved?.globalVersion.version).toBe(2);
    // A versão global passa a 5%, mas a categoria sobrepõe 4%.
    expect(resolved?.rules.inss.employeeRate).toBe(4);
  });

  it('um colaborador sem categoria herda a nova versão global', () => {
    const resolved = resolveRules({
      config: buildConfig(),
      period: '2026-08',
      category: 'Motorista',
      employeeId: 'emp-2',
    });

    expect(resolved?.rules.inss.employeeRate).toBe(5);
    expect(resolved?.appliedOverrides).toHaveLength(0);
  });

  it('devolve null quando não existe versão global eficaz', () => {
    expect(
      resolveRules({
        config: buildConfig(),
        period: '2025-12',
        category: 'Técnico Superior',
        employeeId: 'emp-1',
      })
    ).toBeNull();
  });
});

describe('PayrollRulesEngine — merge', () => {
  it('funde objectos parciais sem mutar a base', () => {
    const base = createDefaultPayrollRules();
    const snapshot = JSON.stringify(base);

    const merged = mergeRuleValues(base, {
      inss: { employeeRate: 4 },
      components: {
        mealAllowance: {
          irtExemptLimit: { type: 'fixed', amount: 35000, period: 'month' },
        },
      },
    });

    expect(merged.inss.employeeRate).toBe(4);
    expect(merged.inss.employerRate).toBe(8);
    expect(mealLimit(merged)).toEqual({ type: 'fixed', amount: 35000, period: 'month' });
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it('substitui arrays por inteiro', () => {
    const base = createDefaultPayrollRules();
    const merged = mergeRuleValues(base, {
      irt: {
        brackets: [
          {
            id: 'custom',
            label: 'Escalão único',
            upTo: null,
            lowerLimit: 0,
            fixed: 0,
            rate: 10,
          },
        ],
      },
    });

    expect(merged.irt.brackets).toHaveLength(1);
    expect(merged.irt.brackets[0].id).toBe('custom');
  });
});

describe('PayrollRulesEngine — validação', () => {
  it('aceita a tabela default', () => {
    const result = validateRules(createDefaultPayrollRules());
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejeita taxas fora do intervalo', () => {
    const rules = createDefaultPayrollRules();
    rules.inss.employeeRate = 150;
    rules.inss.employerRate = -1;

    const result = validateRules(rules);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.path)).toContain('inss.employeeRate');
    expect(result.errors.map((error) => error.path)).toContain('inss.employerRate');
  });

  it('rejeita escalões desordenados', () => {
    const rules = createDefaultPayrollRules();
    rules.irt.brackets[1] = { ...rules.irt.brackets[1], upTo: 100000 };

    const result = validateRules(rules);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.path.includes('upTo'))).toBe(true);
  });

  it('rejeita último escalão fechado', () => {
    const rules = createDefaultPayrollRules();
    const last = rules.irt.brackets[rules.irt.brackets.length - 1];
    last.upTo = 20000000;

    const result = validateRules(rules);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.message.includes('aberto'))).toBe(true);
  });

  it('rejeita isenção percentual sem limite', () => {
    const rules = createDefaultPayrollRules();
    rules.components.familyAllowance = {
      inss: 'subject',
      irt: 'exemptUpTo',
      irtExemptLimit: { type: 'none' },
    };

    const result = validateRules(rules);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.path.includes('familyAllowance'))).toBe(true);
  });

  it('rejeita tolerância negativa', () => {
    const rules = createDefaultPayrollRules();
    rules.lateness.toleranceMinutes = -5;

    const result = validateRules(rules);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.path === 'lateness.toleranceMinutes')).toBe(true);
  });

  it('avisa quando o limite inferior não coincide com o escalão anterior', () => {
    const rules = createDefaultPayrollRules();
    rules.irt.brackets[1] = { ...rules.irt.brackets[1], lowerLimit: 150001 };

    const result = validateRules(rules);
    expect(result.ok).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes('contabilista'))).toBe(true);
  });
});
