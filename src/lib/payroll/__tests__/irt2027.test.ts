import { describe, expect, it } from 'vitest';
import { calculateAngolaTaxes, calculateIrt } from '../angolaTaxEngine';
import {
  createDefaultPayrollRulesConfig,
  createDefaultPayrollRulesVersion,
  createPayrollRules2027,
  createPayrollRulesVersion2027,
} from '../defaults';
import { D } from '../decimal';
import { normalizePayrollRules } from '../normalizePayrollRules';
import { resolveRules } from '../rulesEngine';

const rules2027 = createPayrollRules2027();

describe('Tabela IRPS 2027 (em vigor desde 2026-12)', () => {
  it('tem 6 escalões com limite superior aberto no último', () => {
    expect(rules2027.irt.brackets).toHaveLength(6);
    expect(rules2027.irt.brackets[0].upTo).toBe(150000);
    expect(rules2027.irt.brackets[5].upTo).toBeNull();
  });

  it('aplica a fórmula RC × taxa − parcela a abater em cada escalão', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [100000, 0],
      [150000, 0],
      [150001, 0.1],
      [300000, 15000],
      [500000, 35000],
      [500001, 35000.15],
      [1000000, 110000],
      [2000000, 310000],
      [5000000, 1060000],
      [5000001, 1060000.3],
    ];

    for (const [income, expected] of cases) {
      const result = calculateIrt(D(income), rules2027.irt, rules2027.rounding);
      expect(result.amount.toNumber(), `RC ${income}`).toBeCloseTo(expected, 2);
    }
  });

  it('exemplo: salário 300.000 → INSS 9.000, RC 291.000, IRT 14.100', () => {
    const result = calculateAngolaTaxes([{ code: 'baseSalary', amount: 300000 }], rules2027);

    expect(result.inssEmployee).toBe(9000);
    // Matéria colectável = base de IRT menos o INSS.
    expect(result.taxableIncome).toBe(291000);
    expect(result.irt).toBe(14100);
    expect(result.irtBracketId).toBe('irt-2027-02');
  });

  it('exemplo do RH: base 450.000 + alimentação 36.000 + transporte 58.814', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 450000 },
        { code: 'mealAllowance', amount: 36000 },
        { code: 'transportAllowance', amount: 58814 },
      ],
      rules2027
    );

    // Bruto 544.814. INSS sobre os três componentes (3%).
    expect(result.gross).toBe(544814);
    expect(result.inssBase).toBe(544814);
    expect(result.inssEmployee).toBe(16344.42);
    // Só os excedentes acima de 30.000 entram no IRT.
    expect(result.irtExemptTotal).toBe(60000);
    expect(result.irtTaxableBase).toBe(484814);
    // Matéria colectável = 484.814 - INSS 16.344,42 = 468.469,58.
    expect(result.taxableIncome).toBeCloseTo(468469.58, 2);
    // Escalão 2: 468.469,58 x 10% - 15.000 = 31.846,96 (em PF: 0 + (RC-150.000) x 10%).
    expect(result.irt).toBeCloseTo(31846.96, 2);
    expect(result.irtBracketId).toBe('irt-2027-02');
    expect(result.inssEmployer).toBeCloseTo(43585.12, 2);
    expect(result.gross - result.inssEmployee - result.irt).toBeCloseTo(496622.62, 2);
  });

  it('em novembro de 2026 ainda usa a tabela de 2026', () => {
    const config = createDefaultPayrollRulesConfig();
    const resolved = resolveRules({
      config,
      period: '2026-11',
      category: undefined,
      employeeId: 'x',
    });
    expect(resolved?.globalVersion.id).toBe('payroll-rules-2026-v1');

    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 450000 },
        { code: 'mealAllowance', amount: 36000 },
        { code: 'transportAllowance', amount: 58814 },
      ],
      resolved!.rules
    );

    expect(result.gross).toBe(544814);
    expect(result.inssEmployee).toBe(16344.42);
    expect(result.irtTaxableBase).toBe(484814);
    expect(result.taxableIncome).toBeCloseTo(468469.58, 2);
    expect(result.irt).toBeCloseTo(81259.22, 2);
    expect(result.gross - result.inssEmployee - result.irt).toBeCloseTo(447210.36, 2);
  });

  it('em dezembro de 2026 já usa a tabela IRPS', () => {
    const config = createDefaultPayrollRulesConfig();
    const resolved = resolveRules({
      config,
      period: '2026-12',
      category: undefined,
      employeeId: 'x',
    });
    expect(resolved?.globalVersion.id).toBe('payroll-rules-2027-v1');

    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 450000 },
        { code: 'mealAllowance', amount: 36000 },
        { code: 'transportAllowance', amount: 58814 },
      ],
      resolved!.rules
    );

    expect(result.irt).toBeCloseTo(31846.96, 2);
    expect(result.gross - result.inssEmployee - result.irt).toBeCloseTo(496622.62, 2);
  });

  it('a configuração por omissão mantém 2026 em novembro e antecipa o IRPS para dezembro', () => {
    const config = createDefaultPayrollRulesConfig();

    const nov2026 = resolveRules({ config, period: '2026-11', category: undefined, employeeId: 'x' });
    const dec2026 = resolveRules({ config, period: '2026-12', category: undefined, employeeId: 'x' });

    expect(nov2026?.globalVersion.id).toBe('payroll-rules-2026-v1');
    expect(nov2026?.rules.irt.brackets).toHaveLength(11);
    expect(dec2026?.globalVersion.id).toBe('payroll-rules-2027-v1');
    expect(dec2026?.rules.irt.brackets).toHaveLength(6);
  });

  it('migra configurações guardadas com a versão IRPS antiga em 2027-01', () => {
    const stored = createPayrollRulesVersion2027();
    stored.effectiveFrom = '2027-01';
    stored.name = 'IRPS 2027 — em vigor a partir de janeiro de 2027';
    stored.rules.irt.tableVersion = 'IRPS — em vigor a partir de 1 de janeiro de 2027';
    const config = normalizePayrollRules({
      versions: [createDefaultPayrollRulesVersion(), stored],
      overrides: [],
    });

    const irps = config.versions.find((version) => version.id === 'payroll-rules-2027-v1');
    expect(irps?.effectiveFrom).toBe('2026-12');
    expect(irps?.name).toContain('dezembro de 2026');
    expect(irps?.rules.irt.tableVersion).toContain('dezembro de 2026');
    expect(
      resolveRules({ config, period: '2026-12', category: undefined, employeeId: 'x' })?.globalVersion.id
    ).toBe('payroll-rules-2027-v1');

    const twice = normalizePayrollRules(config);
    expect(twice.versions).toHaveLength(2);
    expect(twice.versions.find((version) => version.id === 'payroll-rules-2027-v1')?.effectiveFrom).toBe(
      '2026-12'
    );
  });

  it('acrescenta a versão IRPS às configurações antigas sem duplicar versões', () => {
    const config = normalizePayrollRules({
      versions: [createDefaultPayrollRulesVersion()],
      overrides: [],
    });

    expect(config.versions).toHaveLength(2);
    expect(config.versions[1].id).toBe('payroll-rules-2027-v1');
    expect(config.versions[1].effectiveFrom).toBe('2026-12');
    expect(config.versions[1].version).toBe(2);
  });
});
