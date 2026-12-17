import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompanySettings, Employee, PayrollEntry } from '../../mockData';
import { createDefaultPayrollRulesConfig } from '../payroll/defaults';
import { openPayrollReceipt } from '../payroll/documents';

describe('Recibo de pagamento', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra a data de pagamento legível e apenas pagamento e descontos', () => {
    let html = '';
    const document = {
      open: vi.fn(),
      write: vi.fn((content: string) => {
        html += content;
      }),
      close: vi.fn(),
    };
    vi.stubGlobal('window', {
      open: vi.fn(() => ({ document, focus: vi.fn() })),
    });

    const entry: PayrollEntry = {
      id: 'pay-1',
      employeeId: 'emp-1',
      period: '2026-12',
      employee: 'João Silva',
      role: 'Engenheiro',
      department: 'Engenharia',
      salary: 450000,
      allowances: 94814,
      deductions: 48191.38,
      overtime: 0,
      absenceDeductions: 0,
      status: 'Pago',
      paidAt: '2026-12-16T08:42:07.066Z',
      notes: '',
    };

    const opened = openPayrollReceipt(entry, {
      company: { name: 'Kima', nif: '5000000000' } as CompanySettings,
      employee: { employeeNumber: 'RH-0001', nif: '0000000000', iban: 'AO06004400006729503010102' } as Employee,
      payrollRules: createDefaultPayrollRulesConfig(),
    });

    expect(opened).toBe(true);
    expect(html).toContain('16/12/2026');
    expect(html).not.toContain('2026-12-16T08:42:07.066Z');
    expect(html).toContain('<h3>Pagamento</h3>');
    expect(html).toContain('<h3>Descontos</h3>');
    expect(html).toContain('Total bruto');
    expect(html).toContain('Total de descontos');
    expect(html).toContain('INSS do trabalhador');
    expect(html).toContain('IRT');
    expect(html).not.toContain('Base INSS');
    expect(html).not.toContain('Base IRT');
    expect(html).not.toContain('Base de cálculo');
    expect(html).not.toContain('<td>Faltas</td>');
  });

  it('usa o logótipo da empresa no cabeçalho do recibo quando existe', () => {
    let html = '';
    const document = {
      open: vi.fn(),
      write: vi.fn((content: string) => {
        html += content;
      }),
      close: vi.fn(),
    };
    vi.stubGlobal('window', {
      open: vi.fn(() => ({ document, focus: vi.fn() })),
    });

    const entry: PayrollEntry = {
      id: 'pay-logo',
      employeeId: 'emp-1',
      period: '2026-12',
      employee: 'João Silva',
      role: 'Engenheiro',
      department: 'Engenharia',
      salary: 450000,
      allowances: 0,
      deductions: 0,
      overtime: 0,
      absenceDeductions: 0,
      status: 'Pago',
      paidAt: '2026-12-25T08:00:00.000Z',
      notes: '',
    };

    const opened = openPayrollReceipt(entry, {
      company: { name: 'Kima', nif: '5000000000' } as CompanySettings,
      logoUrl: 'https://example.supabase.co/storage/v1/object/public/media/tenant-1/logo.png',
      employee: null,
      payrollRules: createDefaultPayrollRulesConfig(),
    });

    expect(opened).toBe(true);
    expect(html).toContain(
      '<img src="https://example.supabase.co/storage/v1/object/public/media/tenant-1/logo.png"'
    );
  });
});
