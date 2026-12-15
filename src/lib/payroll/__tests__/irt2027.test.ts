import { describe, expect, it } from 'vitest';
import { calculateAngolaTaxes, calculateIrt } from '../angolaTaxEngine';
import {
  createDefaultPayrollRulesConfig,
  createPayrollRules2027,
} from '../defaults';
import { D } from '../decimal';
import { resolveRules } from '../rulesEngine';

const rules2027 = createPayrollRules2027();

describe('Tabela IRPS 2027 (a partir de 2027-01)', () => {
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
    expect(result.taxableIncome).toBe(291000);
    expect(result.irt).toBe(14100);
    expect(result.irtBracketId).toBe('irt-2027-02');
  });

  it('a configuração por omissão mantém 2026 até dezembro e muda em janeiro de 2027', () => {
    const config = createDefaultPayrollRulesConfig();

    const dec2026 = resolveRules({ config, period: '2026-12', category: undefined, employeeId: 'x' });
    const jan2027 = resolveRules({ config, period: '2027-01', category: undefined, employeeId: 'x' });

    expect(dec2026?.globalVersion.id).toBe('payroll-rules-2026-v1');
    expect(dec2026?.rules.irt.brackets).toHaveLength(11);
    expect(jan2027?.globalVersion.id).toBe('payroll-rules-2027-v1');
    expect(jan2027?.rules.irt.brackets).toHaveLength(6);
  });
});
