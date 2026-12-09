import { describe, expect, it } from 'vitest';
import { createDefaultPayrollRules } from '../defaults';
import {
  calculateAbsenceHours,
  calculateLateMinutes,
  calculatePayroll,
  computeDailyRate,
  computeHourlyRate,
} from '../payrollCalculationEngine';
import type { PayrollCalculationInput, PayrollRuleValues } from '../types';

const rules = createDefaultPayrollRules();

const baseInput = (overrides: Partial<PayrollCalculationInput> = {}): PayrollCalculationInput => ({
  employeeId: 'emp-1',
  employeeName: 'João Silva',
  period: '2026-11',
  weeklyHours: 44,
  dailyHours: 8,
  earnings: [{ code: 'baseSalary', amount: 300000 }],
  rules,
  ruleSetId: 'payroll-rules-2026-v1',
  ruleVersion: 1,
  ...overrides,
});

describe('PayrollCalculationEngine — salário/hora', () => {
  it('aplica S/H = Sm × 12 / (52 × Hs)', () => {
    const hourly = computeHourlyRate(300000, 44);

    expect(hourly.toNumber()).toBeCloseTo(1573.426573, 3);
    expect(computeDailyRate(hourly, 8).toNumber()).toBeCloseTo(12587.412587, 3);
  });
});

describe('PayrollCalculationEngine — atrasos', () => {
  it('calcula minutos efectivos: 17 − 10 = 7', () => {
    expect(
      calculateLateMinutes([{ expectedStart: '08:00', actualEntry: '08:17' }], 10)
    ).toBe(7);
  });

  it('não gera atraso quando a entrada está dentro da tolerância', () => {
    expect(
      calculateLateMinutes([{ expectedStart: '08:00', actualEntry: '08:10' }], 10)
    ).toBe(0);
  });

  it('desconta 30 minutos com S/H de 44h semanais', () => {
    const result = calculatePayroll(
      baseInput({
        lateness: [{ minutes: 30 }],
      })
    );

    expect(result.lateMinutes).toBe(30);
    expect(result.lateDeductions).toBe(786.71);
    expect(result.totalDeductions).toBeCloseTo(57416.71, 2);
    expect(result.net).toBe(242583.29);
  });

  it('desconta exactamente os 7 minutos efectivos', () => {
    const result = calculatePayroll(
      baseInput({
        lateness: [{ expectedStart: '08:00', actualEntry: '08:17' }],
      })
    );

    expect(result.lateMinutes).toBe(7);
    expect(result.lateDeductions).toBe(183.57);
  });

  it('o método diário produz o mesmo valor para o mesmo tempo', () => {
    const dailyRules: PayrollRuleValues = {
      ...createDefaultPayrollRules(),
      lateness: { method: 'daily', toleranceMinutes: 10 },
    };

    const result = calculatePayroll(
      baseInput({
        rules: dailyRules,
        lateness: [{ minutes: 30 }],
      })
    );

    expect(result.lateDeductions).toBe(786.71);
  });
});

describe('PayrollCalculationEngine — faltas', () => {
  it('desconta um dia completo com base nas horas diárias', () => {
    const result = calculatePayroll(
      baseInput({
        absences: [{ hours: 8, justified: false }],
      })
    );

    expect(result.absenceHours).toBe(8);
    expect(result.absenceDeductions).toBe(12587.41);
    expect(result.net).toBe(230782.59);
  });

  it('não desconta faltas justificadas quando ignoreJustified = true', () => {
    const { hours } = calculateAbsenceHours([{ hours: 8, justified: true }], rules);
    expect(hours.toNumber()).toBe(0);
  });

  it('desconta faltas justificadas quando a regra permite', () => {
    const permissive: PayrollRuleValues = {
      ...createDefaultPayrollRules(),
      absences: { ignoreJustified: false },
    };

    const result = calculatePayroll(
      baseInput({
        rules: permissive,
        absences: [{ hours: 8, justified: true }],
      })
    );

    expect(result.absenceHours).toBe(8);
    expect(result.absenceDeductions).toBe(12587.41);
  });

  it('acumula ausências parciais no mesmo período', () => {
    const result = calculatePayroll(
      baseInput({
        absences: [
          { hours: 4, justified: false },
          { hours: 4, justified: false },
        ],
      })
    );

    expect(result.absenceHours).toBe(8);
    expect(result.absenceDeductions).toBe(12587.41);
  });

  it('desconta uma ausência parcial proporcional', () => {
    const result = calculatePayroll(
      baseInput({
        absences: [{ hours: 4, justified: false }],
      })
    );

    expect(result.absenceDeductions).toBe(6293.71);
  });
});

describe('PayrollCalculationEngine — líquido e custos', () => {
  it('calcula líquido, descontos e custo da empresa', () => {
    const result = calculatePayroll(
      baseInput({
        otherDeductions: [
          { label: 'Adiantamento', amount: 5000, reason: 'Adiantamento autorizado' },
        ],
      })
    );

    expect(result.gross).toBe(300000);
    expect(result.inssEmployee).toBe(9000);
    expect(result.inssEmployer).toBe(24000);
    expect(result.irt).toBe(47630);
    expect(result.otherDeductions).toBe(5000);
    expect(result.totalDeductions).toBe(61630);
    expect(result.net).toBe(238370);
    expect(result.employerCost).toBe(324000);
  });

  it('limita o líquido a zero quando os descontos excedem o bruto', () => {
    const result = calculatePayroll(
      baseInput({
        earnings: [{ code: 'baseSalary', amount: 10000 }],
        otherDeductions: [
          { label: 'Adiantamento', amount: 20000, reason: 'Adiantamento autorizado' },
        ],
      })
    );

    expect(result.net).toBe(0);
    expect(result.warnings).toContain(
      'Os descontos excedem a remuneração bruta; líquido limitado a zero.'
    );
  });

  it('avisa quando falta o salário-base', () => {
    const result = calculatePayroll(
      baseInput({
        earnings: [{ code: 'overtime', amount: 10000 }],
      })
    );

    expect(result.warnings.some((warning) => warning.includes('salário-base'))).toBe(true);
  });

  it('preenche o detalhe na ordem funcional (1 a 10)', () => {
    const result = calculatePayroll(baseInput());

    const orders = result.breakdown.map((line) => line.order);
    expect(orders).toContain(1);
    expect(orders).toContain(3);
    expect(orders).toContain(4);
    expect(orders).toContain(5);
    expect(orders).toContain(6);
    expect(orders).toContain(7);
    expect(orders).toContain(8);
    expect(orders).toContain(9);
    expect(orders).toContain(10);
  });
});
