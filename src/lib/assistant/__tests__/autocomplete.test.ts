import { describe, expect, it } from 'vitest';
import {
  applyAutocompleteSuggestion,
  buildUsageCounts,
  getAutocompleteSuggestions,
  type AutocompleteContext,
} from '../autocomplete';
import {
  MOCK_DEPARTMENTS,
  MOCK_EMPLOYEES,
  MOCK_ROLES,
  type Department,
  type Employee,
} from '../../../mockData';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';

const employee = (name: string): Employee =>
  ({ name, status: 'Ativo' } as unknown as Employee);

const department = (name: string): Department =>
  ({ name, status: 'Ativo' } as unknown as Department);

const ctx = (overrides: Partial<AutocompleteContext> = {}): AutocompleteContext => ({
  employees: MOCK_EMPLOYEES,
  departments: MOCK_DEPARTMENTS,
  roles: MOCK_ROLES,
  permissions: ALL_PERMISSIONS,
  ...overrides,
});

describe('Assistente Kima — autocomplete (Fase 4)', () => {
  it('sugere funcionários, departamentos, meses e cargos por fragmento', () => {
    const firstName = MOCK_EMPLOYEES[0].name.split(/\s+/)[0];
    const employees = getAutocompleteSuggestions(`quantos dias o ${firstName.slice(0, 2)}`, ctx());
    expect(employees.some((s) => s.kind === 'employee' && s.insert === MOCK_EMPLOYEES[0].name)).toBe(true);

    const departments = getAutocompleteSuggestions('funcionários de Eng', ctx());
    expect(departments.some((s) => s.kind === 'department' && s.insert === 'Engenharia')).toBe(true);

    const months = getAutocompleteSuggestions('faltas em dez', ctx());
    expect(months.some((s) => s.kind === 'month' && s.insert === 'dezembro')).toBe(true);

    const roles = getAutocompleteSuggestions('cargo de Engenheiro', ctx());
    expect(roles.some((s) => s.kind === 'role' && s.insert === 'Engenheiro de Software')).toBe(true);
  });

  it('filtra sugestões por permissão do módulo', () => {
    const withoutEmployees = getAutocompleteSuggestions('o Jo', ctx({
      permissions: { ...ALL_PERMISSIONS, employees: 'none' },
    }));
    expect(withoutEmployees.some((s) => s.kind === 'employee')).toBe(false);

    expect(getAutocompleteSuggestions('o Jo', ctx({ permissions: NO_PERMISSIONS }))).toEqual([]);
    expect(getAutocompleteSuggestions('em dez', ctx({ permissions: NO_PERMISSIONS }))).toEqual([]);
  });

  it('frequência de uso ordena primeiro quem já foi mais perguntado', () => {
    const people = [employee('Ana Sousa'), employee('Ana Pereira')];
    const usage = buildUsageCounts(
      ['quantos dias a Ana Pereira trabalhou?', 'a ficha da Ana Pereira', 'salário da Ana Sousa'],
      people.map((p) => p.name),
    );
    const suggestions = getAutocompleteSuggestions('dias da Ana', ctx({ employees: people, usage }));
    expect(suggestions[0]?.insert).toBe('Ana Pereira');
    expect(suggestions[1]?.insert).toBe('Ana Sousa');
  });

  it('ecrã actual ordena o tipo correspondente primeiro', () => {
    const people = [employee('Enzo Lima')];
    const departments = [department('Engenharia')];
    const plain = getAutocompleteSuggestions('en', ctx({ employees: people, departments }));
    expect(plain[0]?.kind).toBe('employee');

    const onDepartments = getAutocompleteSuggestions(
      'en',
      ctx({ employees: people, departments, screen: 'Departamentos' }),
    );
    expect(onDepartments[0]?.kind).toBe('department');
  });

  it('aplicar a sugestão substitui apenas o último fragmento', () => {
    expect(applyAutocompleteSuggestion('quantos dias o Jo', 'João Silva')).toBe('quantos dias o João Silva ');
    expect(applyAutocompleteSuggestion('Jo', 'João Silva')).toBe('João Silva ');
  });
});
