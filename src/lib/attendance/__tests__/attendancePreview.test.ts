import { describe, expect, it } from 'vitest';
import type { AttendanceRecord, Employee, Shift } from '../../../mockData';
import { shiftDefaults } from '../../../mockData';
import { calculateEntry } from '../../payroll/calculateEntry';
import { createDefaultPayrollRules } from '../../payroll/defaults';

const employee: Employee = {
  id: 'emp-1',
  employeeNumber: 'RH-0001',
  nif: '',
  name: 'Ana Teste',
  email: '',
  phone: '',
  department: 'RH',
  role: 'Técnica',
  salary: 480000,
  status: 'Ativo',
  joinDate: '2025-01-01',
  contract: 'Efetivo',
  notes: '',
  dailyHours: 8,
  weeklyHours: 40,
};

const shift: Shift = {
  id: 'shift-1',
  name: 'Escala Normal',
  shift: 'Manhã',
  days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
  department: 'Empresa',
  ...shiftDefaults('Manhã'),
  requiredHeadcount: 1,
  employeeIds: ['emp-1'],
  employees: 1,
  status: 'Ativa',
  notes: '',
};

const rules = createDefaultPayrollRules();

const absence = (date: string, justification?: string): AttendanceRecord => ({
  id: `att-${date}`,
  employeeId: 'emp-1',
  employee: 'Ana Teste',
  department: 'RH',
  date,
  entry: '',
  exit: '',
  status: 'Ausente',
  notes: '',
  justification,
});

describe('descontos de assiduidade na folha', () => {
  it('falta justificada pelo campo justification não desconta', () => {
    const withJustification = calculateEntry({
      employee,
      period: '2026-10',
      salary: employee.salary,
      rules,
      attendance: [absence('2026-10-01', 'Doença')],
      shifts: [shift],
      shiftAssignments: [],
    });
    const withoutJustification = calculateEntry({
      employee,
      period: '2026-10',
      salary: employee.salary,
      rules,
      attendance: [absence('2026-10-01')],
      shifts: [shift],
      shiftAssignments: [],
    });

    expect(withJustification?.calculation.absenceDeductions).toBe(0);
    expect(withoutJustification?.calculation.absenceDeductions).toBeGreaterThan(0);
  });

  it('atraso usa a tolerância da escala e só desconta o excedente', () => {
    const record: AttendanceRecord = {
      id: 'att-late',
      employeeId: 'emp-1',
      employee: 'Ana Teste',
      department: 'RH',
      date: '2026-10-01',
      entry: '08:15',
      exit: '17:00',
      status: 'Atraso',
      notes: '',
    };
    const base = {
      employee,
      period: '2026-10',
      salary: employee.salary,
      rules,
      shifts: [shift],
      shiftAssignments: [],
    };

    const onTolerance = calculateEntry({ ...base, attendance: [record] });
    const afterTolerance = calculateEntry({
      ...base,
      attendance: [{ ...record, entry: '08:25' }],
    });

    expect(onTolerance?.calculation.lateDeductions).toBe(0);
    expect(afterTolerance?.calculation.lateDeductions).toBeGreaterThan(0);
  });
});
