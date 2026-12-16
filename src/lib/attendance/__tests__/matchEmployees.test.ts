import { describe, expect, it } from 'vitest';
import { matchPunchEmployees, normalizeName } from '../matchEmployees';

const employees = [
  { id: 'e1', name: 'Cândido Bento Bernardo Pedro' },
  { id: 'e2', name: 'Maria Gaspar' },
  { id: 'e3', name: 'Maria Gaspar' },
  { id: 'e4', name: 'Stela Maria Dombel' },
];

describe('matchPunchEmployees', () => {
  it('normaliza acentos, maiúsculas e espaços', () => {
    expect(normalizeName('CÂNDIDO  Bento')).toBe('candido bento');
    expect(normalizeName('Sr. João Silva')).toBe('joao silva');
  });

  it('liga pelo nome exacto sem acentos nem maiúsculas', () => {
    const matches = matchPunchEmployees(employees, [
      { id: '0001', name: 'CANDIDO BENTO BERNARDO PEDRO', days: {} },
    ]);
    expect(matches[0].status).toBe('matched');
    expect(matches[0].employeeId).toBe('e1');
  });

  it('marca nomes repetidos como ambíguos', () => {
    const matches = matchPunchEmployees(employees, [{ id: '0002', name: 'Maria Gaspar', days: {} }]);
    expect(matches[0].status).toBe('ambiguous');
    expect(matches[0].employeeId).toBeNull();
    expect(matches[0].candidates).toHaveLength(2);
  });

  it('sugere nomes parecidos quando não há correspondência exacta', () => {
    const matches = matchPunchEmployees(employees, [{ id: '0003', name: 'Stela Dombel', days: {} }]);
    expect(matches[0].status).toBe('unmatched');
    expect(matches[0].candidates.map((item) => item.employeeId)).toContain('e4');
  });
});
