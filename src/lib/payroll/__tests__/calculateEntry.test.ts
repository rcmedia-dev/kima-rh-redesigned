import { describe, expect, it } from 'vitest';
import type { AttendanceRecord, Employee, Shift, ShiftAssignment } from '../../../mockData';
import { calculateEntry } from '../calculateEntry';
import { createDefaultPayrollRules } from '../defaults';

const rules = createDefaultPayrollRules();

const employee = {
  id: 'emp-1',
  name: 'Maria Santos',
  professionalCategory: 'Técnico',
  weeklyHours: 40,
  dailyHours: 8,
} as Pick<Employee, 'id' | 'name' | 'professionalCategory' | 'weeklyHours' | 'dailyHours'>;

const shift = {
  id: 'shift-1',
  name: 'Manhã',
  shift: 'Manhã',
  days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
  department: 'Toda a empresa',
  startTime: '08:00',
  endTime: '17:00',
  breakMinutes: 60,
  toleranceMinutes: 10,
  requiredHeadcount: 1,
  employeeIds: [],
  employees: 0,
  status: 'Ativa',
  notes: '',
} as Shift;

const base = {
  employee,
  period: '2026-11',
  salary: 300000,
  allowances: 0,
  overtime: 0,
  rules,
  shifts: [shift],
  shiftAssignments: [] as ShiftAssignment[],
};

const attendance = (overrides: Partial<AttendanceRecord>): AttendanceRecord => ({
  id: Math.random().toString(36).slice(2),
  employeeId: 'emp-1',
  employee: 'Maria Santos',
  department: 'Marketing',
  date: '2026-11-24',
  entry: '08:00',
  exit: '17:00',
  status: 'Presente',
  notes: '',
  ...overrides,
});

describe('calculateEntry — descontos automáticos', () => {
  it('calcula INSS e IRT pelas regras a partir do salário base', () => {
    const result = calculateEntry({ ...base, attendance: [] });
    expect(result).not.toBeNull();
    expect(result!.calculation.inssEmployee).toBeGreaterThan(0);
    expect(result!.calculation.irt).toBeGreaterThan(0);
    expect(result!.deductions).toBeCloseTo(
      result!.calculation.inssEmployee + result!.calculation.irt,
      2
    );
    expect(result!.absenceDeductions).toBe(0);
    expect(result!.calculation.net).toBeCloseTo(300000 - result!.deductions, 2);
  });

  it('desconta faltas da Frequência pela taxa horária legal', () => {
    const result = calculateEntry({
      ...base,
      attendance: [attendance({ status: 'Ausente', entry: '' })],
    });
    expect(result).not.toBeNull();
    expect(result!.absenceCount).toBe(1);
    expect(result!.absenceDeductions).toBeGreaterThan(0);
    expect(result!.calculation.absenceHours).toBe(8);
  });

  it('desconta atrasos depois da tolerância do turno', () => {
    const result = calculateEntry({
      ...base,
      attendance: [attendance({ status: 'Atraso', entry: '08:40' })],
    });
    expect(result).not.toBeNull();
    expect(result!.lateCount).toBe(1);
    // 40 min menos 10 min de tolerância = 30 min efectivos.
    expect(result!.calculation.lateMinutes).toBe(30);
    expect(result!.calculation.lateDeductions).toBeGreaterThan(0);
    expect(result!.deductions).toBeGreaterThan(result!.calculation.inssEmployee);
  });

  it('não desconta faltas nem atrasos quando a opção está desligada', () => {
    const result = calculateEntry({
      ...base,
      attendanceAutoDeductions: false,
      attendance: [
        attendance({ status: 'Ausente', entry: '' }),
        attendance({ status: 'Atraso', entry: '08:40', date: '2026-11-25' }),
      ],
    });
    expect(result).not.toBeNull();
    expect(result!.absenceDeductions).toBe(0);
    expect(result!.calculation.lateDeductions).toBe(0);
  });

  it('soma o ajuste avulso como linha separada, com motivo', () => {
    const result = calculateEntry({
      ...base,
      attendance: [],
      otherDeductionAmount: 20000,
      otherDeductionReason: 'Adiantamento de salário',
    });
    expect(result).not.toBeNull();
    expect(result!.otherDeduction).toBe(20000);
    expect(result!.calculation.net).toBeCloseTo(300000 - result!.deductions, 2);
  });

  it('subsídios e horas extra entram na base de INSS/IRT', () => {
    const withExtras = calculateEntry({
      ...base,
      attendance: [],
      allowances: 50000,
      overtime: 10000,
    });
    const plain = calculateEntry({ ...base, attendance: [] });
    expect(withExtras).not.toBeNull();
    expect(plain).not.toBeNull();
    expect(withExtras!.calculation.gross).toBe(360000);
    expect(withExtras!.deductions).toBeGreaterThan(plain!.deductions);
  });
});
