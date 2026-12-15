import { describe, expect, it } from 'vitest';
import { calculateAngolaTaxes, calculateIrt } from '../angolaTaxEngine';
import { createDefaultPayrollRules } from '../defaults';
import { D } from '../decimal';
import type { EarningLine } from '../types';

const rules = createDefaultPayrollRules();

const component = (result: ReturnType<typeof calculateAngolaTaxes>, code: string) => {
  const item = result.components.find((entry) => entry.code === code);
  if (!item) throw new Error(`Componente ${code} não encontrada.`);
  return item;
};

describe('AngolaTaxEngine — IRT 2026', () => {
  it('usa os valores publicados nos limites de cada escalão', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [100000, 0],
      [149999, 0],
      [150000, 0],
      [150001, 12500.16],
      [200000, 20500],
      [200001, 31250.18],
      [300000, 49250],
      [300001, 49250.19],
      [500000, 87250],
      [500001, 87250.2],
      [1000000, 187250],
      [1000001, 187250.21],
      [1500000, 292250],
      [1500001, 292250.22],
      [2000000, 402250],
      [2000001, 402250.23],
      [2500000, 517250],
      [2500001, 517250.24],
      [5000000, 1117250],
      [5000001, 1117250.25],
      [10000000, 2342250],
      [10000001, 2342250.25],
    ];

    for (const [income, expected] of cases) {
      const result = calculateIrt(D(income), rules.irt, rules.rounding);
      expect(result.amount.toNumber(), `RC ${income}`).toBeCloseTo(expected, 2);
    }
  });

  it('produz o exemplo de ouro: 300.000 → INSS 9.000, RC 291.000, IRT 47.630', () => {
    const result = calculateAngolaTaxes([{ code: 'baseSalary', amount: 300000 }], rules);

    expect(result.gross).toBe(300000);
    expect(result.inssBase).toBe(300000);
    expect(result.inssEmployee).toBe(9000);
    expect(result.inssEmployer).toBe(24000);
    expect(result.irtTaxableBase).toBe(300000);
    // Matéria colectável = base de IRT menos o INSS do trabalhador.
    expect(result.taxableIncome).toBe(291000);
    expect(result.irt).toBe(47630);
    expect(result.irtBracketId).toBe('irt-2026-03');
  });
});

describe('AngolaTaxEngine — matriz de componentes', () => {
  it('alimentação: sujeita a INSS e isenta de IRT até 30.000 Kz', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'mealAllowance', amount: 30000 },
      ],
      rules
    );

    expect(result.inssBase).toBe(330000);
    expect(result.irtTaxableBase).toBe(300000);
    expect(component(result, 'mealAllowance').irtExempt).toBe(30000);
    expect(component(result, 'mealAllowance').irtBase).toBe(0);
    expect(component(result, 'mealAllowance').inssBase).toBe(30000);
  });

  it('alimentação acima do limite: o excedente entra na base de IRT', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'mealAllowance', amount: 40000 },
      ],
      rules
    );

    expect(result.irtTaxableBase).toBe(310000);
    expect(component(result, 'mealAllowance').irtExempt).toBe(30000);
    expect(component(result, 'mealAllowance').irtBase).toBe(10000);
  });

  it('transporte: sujeito a INSS e isento de IRT até 30.000 Kz', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'transportAllowance', amount: 30000 },
      ],
      rules
    );

    expect(result.inssBase).toBe(330000);
    expect(result.irtTaxableBase).toBe(300000);
    expect(component(result, 'transportAllowance').irtExempt).toBe(30000);
    expect(component(result, 'transportAllowance').inssBase).toBe(30000);
  });

  it('subsídio de férias: excluído do INSS, incluído no IRT', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'vacationAllowance', amount: 50000 },
      ],
      rules
    );

    expect(result.inssBase).toBe(300000);
    expect(result.irtTaxableBase).toBe(350000);
    expect(component(result, 'vacationAllowance').inssBase).toBe(0);
    expect(component(result, 'vacationAllowance').irtBase).toBe(50000);
  });

  it('abono de família: não sujeito a IRT até 5% do salário-base', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'familyAllowance', amount: 20000 },
      ],
      rules
    );

    expect(component(result, 'familyAllowance').irtExempt).toBe(15000);
    expect(component(result, 'familyAllowance').irtBase).toBe(5000);
    expect(result.inssBase).toBe(320000);
  });

  it('reembolsos comprovados: fora das bases de INSS e IRT por omissão', () => {
    const result = calculateAngolaTaxes(
      [
        { code: 'baseSalary', amount: 300000 },
        { code: 'reimbursements', amount: 10000 },
      ],
      rules
    );

    expect(component(result, 'reimbursements').inssBase).toBe(0);
    expect(component(result, 'reimbursements').irtBase).toBe(0);
    expect(result.inssBase).toBe(300000);
    expect(result.irtTaxableBase).toBe(300000);
  });

  it('soma linhas repetidas da mesma componente', () => {
    const earnings: EarningLine[] = [
      { code: 'baseSalary', amount: 200000 },
      { code: 'baseSalary', amount: 100000 },
      { code: 'overtime', amount: 5000 },
      { code: 'overtime', amount: 2500 },
    ];

    const result = calculateAngolaTaxes(earnings, rules);

    expect(result.gross).toBe(307500);
    expect(result.inssBase).toBe(307500);
    expect(result.irtTaxableBase).toBe(307500);
  });
});
