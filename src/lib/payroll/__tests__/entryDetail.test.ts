import { describe, expect, it } from 'vitest';
import type { AttendanceRecord, PayrollEntry, Shift } from '../../../mockData';
import { createDefaultPayrollRules, createDefaultPayrollRulesConfig } from '../defaults';
import { buildPayrollEntryDetail, formatExactMoney } from '../entryDetail';
import { calculatePayroll } from '../payrollCalculationEngine';

const rulesConfig = createDefaultPayrollRulesConfig();
const rules = createDefaultPayrollRules();

const defaultShift: Shift = {
  id: 'shift-1',
  name: 'Escala Normal',
  shift: 'Manhã',
  days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
  department: 'Toda a empresa',
  startTime: '08:00',
  endTime: '17:00',
  breakMinutes: 60,
  toleranceMinutes: 10,
  requiredHeadcount: 1,
  employeeIds: ['emp-1'],
  employees: 1,
  status: 'Ativa',
  notes: '',
};

describe('formatExactMoney', () => {
  it('formata inteiros sem casas decimais e preserva cêntimos quando existem', () => {
    expect(formatExactMoney(0)).toBe('0');
    expect(formatExactMoney(480000)).toBe('480.000');
    expect(formatExactMoney(22153.85)).toBe('22.153,85');
    expect(formatExactMoney(-1500.5)).toBe('1.500,50');
  });
});

describe('buildPayrollEntryDetail', () => {
  it('expõe discriminação exacta quando o lançamento tem cálculo do motor', () => {
    const calculation = calculatePayroll({
      employeeId: 'emp-1',
      employeeName: 'João Silva',
      period: '2026-11',
      weeklyHours: 40,
      dailyHours: 8,
      earnings: [{ code: 'baseSalary', amount: 480000 }],
      absences: [{ date: '2026-11-12', hours: 8, justified: false }],
      lateness: [{ date: '2026-11-18', expectedStart: '08:00', actualEntry: '08:25', minutes: 15 }],
      rules,
      ruleSetId: 'payroll-rules-2026-v1',
      ruleVersion: 1,
    });

    const entry: PayrollEntry = {
      id: 'pay-calc',
      employeeId: 'emp-1',
      period: '2026-11',
      employee: 'João Silva',
      role: 'Engenheiro de Software',
      department: 'Engenharia',
      salary: 480000,
      allowances: 0,
      deductions:
        calculation.inssEmployee +
        calculation.irt +
        calculation.lateDeductions +
        calculation.otherDeductions,
      overtime: 0,
      absenceDeductions: calculation.absenceDeductions,
      status: 'Rascunho',
      notes: '1 falta(s) registada(s). 1 atraso(s) efectivo(s).',
      calculation,
    };

    const attendance: AttendanceRecord[] = [
      {
        id: 'att-1',
        employeeId: 'emp-1',
        employee: 'João Silva',
        department: 'Engenharia',
        date: '2026-11-12',
        entry: '',
        exit: '',
        status: 'Ausente',
        notes: '',
      },
      {
        id: 'att-2',
        employeeId: 'emp-1',
        employee: 'João Silva',
        department: 'Engenharia',
        date: '2026-11-18',
        entry: '08:25',
        exit: '17:00',
        status: 'Atraso',
        notes: 'Trânsito',
      },
      {
        id: 'att-outside',
        employeeId: 'emp-1',
        employee: 'João Silva',
        department: 'Engenharia',
        date: '2026-10-05',
        entry: '',
        exit: '',
        status: 'Ausente',
        notes: '',
      },
    ];

    const detail = buildPayrollEntryDetail({
      entry,
      attendance,
      shifts: [defaultShift],
      shiftAssignments: [],
      payrollRules: rulesConfig,
    });

    expect(detail.hasDetailedCalculation).toBe(true);
    expect(detail.gross).toBe(480000);
    expect(detail.totalDeductions).toBe(calculation.totalDeductions);
    expect(detail.net).toBe(calculation.net);
    expect(detail.gross - detail.totalDeductions).toBeCloseTo(detail.net, 2);

    const byId = Object.fromEntries(detail.deductions.map((item) => [item.id, item]));
    expect(byId.inss.amount).toBe(calculation.inssEmployee);
    expect(byId.irt.amount).toBe(calculation.irt);
    expect(byId.irt.meta).toContain(calculation.irtBracketLabel);
    expect(byId.absences.amount).toBe(calculation.absenceDeductions);
    expect(byId.lateness.amount).toBe(calculation.lateDeductions);

    expect(detail.attendanceEvents).toHaveLength(2);
    expect(detail.attendanceEvents[0].status).toBe('Ausente');
    expect(detail.attendanceEvents[0].justified).toBe(false);
    expect(detail.attendanceEvents[1].status).toBe('Atraso');
    expect(detail.attendanceEvents[1].effectiveLateMinutes).toBe(15);
  });

  it('preserva valores exactos num lançamento manual sem cálculo do motor', () => {
    const manualEntry: PayrollEntry = {
      id: 'pay-5',
      employeeId: 'emp-5',
      period: '2026-12',
      employee: 'Carlos Souza',
      role: 'Designer de UI',
      department: 'Design',
      salary: 390000,
      allowances: 20000,
      deductions: 31200,
      overtime: 10000,
      absenceDeductions: 13000,
      status: 'Rascunho',
      notes: 'Ajuste manual.',
    };

    const detail = buildPayrollEntryDetail({
      entry: manualEntry,
      attendance: [],
      shifts: [defaultShift],
      shiftAssignments: [],
      payrollRules: rulesConfig,
    });

    expect(detail.hasDetailedCalculation).toBe(false);
    expect(detail.gross).toBe(420000);
    expect(detail.totalDeductions).toBe(44200);
    expect(detail.net).toBe(375800);

    const byId = Object.fromEntries(detail.deductions.map((item) => [item.id, item]));
    expect(byId.inss).toBeDefined();
    expect(byId.irt).toBeDefined();
    expect(byId.inss.amount + byId.irt.amount).toBeLessThanOrEqual(31200);
    expect(byId.absences.amount).toBe(13000);
    expect(detail.deductions.reduce((sum, item) => sum + item.amount, 0)).toBeCloseTo(44200, 2);
  });

  it('evita NaN quando o bruto é zero', () => {
    const zeroEntry: PayrollEntry = {
      id: 'pay-zero',
      employeeId: 'emp-9',
      period: '2026-12',
      employee: 'Sem Remuneração',
      role: 'Estagiário',
      department: 'RH',
      salary: 0,
      allowances: 0,
      deductions: 0,
      overtime: 0,
      absenceDeductions: 0,
      status: 'Rascunho',
      notes: '',
    };

    const detail = buildPayrollEntryDetail({
      entry: zeroEntry,
      attendance: [],
      shifts: [],
      shiftAssignments: [],
      payrollRules: rulesConfig,
    });

    expect(detail.deductionRate).toBe(0);
    expect(detail.netRate).toBe(0);
    expect(detail.net).toBe(0);
    expect(detail.deductions.every((d) => Number.isFinite(d.percentOfGross))).toBe(true);
  });

  it('ignora cálculo guardado quando o salário foi editado depois do cálculo', () => {
    const staleCalculation = calculatePayroll({
      employeeId: 'emp-1',
      employeeName: 'João Silva',
      period: '2026-11',
      weeklyHours: 40,
      dailyHours: 8,
      earnings: [{ code: 'baseSalary', amount: 300000 }],
      absences: [],
      lateness: [],
      rules,
      ruleSetId: 'payroll-rules-2026-v1',
      ruleVersion: 1,
    });
    expect(staleCalculation.gross).toBe(300000);

    // Salário editado (ex.: após importação por folha) sem refazer o cálculo.
    const entry: PayrollEntry = {
      id: 'pay-stale',
      employeeId: 'emp-1',
      period: '2026-11',
      employee: 'João Silva',
      role: 'Engenheiro de Software',
      department: 'Engenharia',
      salary: 450000,
      allowances: 30000,
      deductions: 0,
      overtime: 0,
      absenceDeductions: 0,
      status: 'Rascunho',
      notes: '',
      calculation: staleCalculation,
    };

    const detail = buildPayrollEntryDetail({
      entry,
      attendance: [],
      shifts: [defaultShift],
      shiftAssignments: [],
      payrollRules: rulesConfig,
    });

    expect(detail.gross).toBe(480000);
    expect(detail.hasDetailedCalculation).toBe(false);
    expect(detail.net).toBe(480000);
    const byId = Object.fromEntries(detail.earnings.map((item) => [item.id, item]));
    expect(byId.salary.amount).toBe(450000);
    expect(byId.allowances.amount).toBe(30000);
  });
});
