import { describe, expect, it } from 'vitest';
import {
  PAYROLL_STATUSES,
  canReopenPayroll,
  isPayrollEditable,
  nextPayrollStatus,
  normalizePayrollStatus,
} from '../../mockData';

describe('Fluxo simplificado da folha', () => {
  it('tem apenas Rascunho, Aprovado e Pago', () => {
    expect(PAYROLL_STATUSES).toEqual(['Rascunho', 'Aprovado', 'Pago']);
  });

  it('avança Rascunho → Aprovado → Pago', () => {
    expect(nextPayrollStatus('Rascunho')).toBe('Aprovado');
    expect(nextPayrollStatus('Aprovado')).toBe('Pago');
    expect(nextPayrollStatus('Pago')).toBeNull();
  });

  it('só permite editar em Rascunho e reabrir Aprovado ou Pago', () => {
    expect(isPayrollEditable('Rascunho')).toBe(true);
    expect(isPayrollEditable('Aprovado')).toBe(false);
    expect(isPayrollEditable('Pago')).toBe(false);
    expect(canReopenPayroll('Rascunho')).toBe(false);
    expect(canReopenPayroll('Aprovado')).toBe(true);
    expect(canReopenPayroll('Pago')).toBe(true);
  });

  it('migra estados legados para o fluxo simplificado', () => {
    expect(normalizePayrollStatus('Em revisão')).toBe('Rascunho');
    expect(normalizePayrollStatus('Processado')).toBe('Rascunho');
    expect(normalizePayrollStatus('Rascunho')).toBe('Rascunho');
    expect(normalizePayrollStatus('Aprovado')).toBe('Aprovado');
    expect(normalizePayrollStatus('Pago')).toBe('Pago');
    expect(normalizePayrollStatus('Fechado')).toBe('Pago');
    expect(normalizePayrollStatus('desconhecido')).toBe('Rascunho');
  });
});
