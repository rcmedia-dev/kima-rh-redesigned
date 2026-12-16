import type { PunchEmployee, PunchMatch, PunchMatchCandidate } from './types';

/** Normaliza um nome: sem acentos, minúsculas, espaços simples, sem títulos. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(sr|sra|dr|dra|eng|eng\.|exmo|exma)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Palavras do nome, sem duplicados, para comparar nomes parecidos. */
function tokens(name: string): string[] {
  return Array.from(new Set(normalizeName(name).split(' ').filter((token) => token.length > 1)));
}

function similarity(a: string, b: string): number {
  const left = tokens(a);
  const right = tokens(b);
  if (left.length === 0 || right.length === 0) return 0;
  const shared = left.filter((token) => right.includes(token)).length;
  return shared / Math.max(left.length, right.length);
}

export interface MatchableEmployee {
  id: string;
  name: string;
}

/**
 * Cria a correspondência entre as pessoas do ficheiro e os funcionários do
 * app, pelo nome normalizado. Nomes repetidos ficam "ambiguous" e nomes
 * parecidos ficam como sugestão, para o RH escolher.
 */
export function matchPunchEmployees(
  employees: MatchableEmployee[],
  fileEmployees: PunchEmployee[]
): PunchMatch[] {
  return fileEmployees.map((fileEmployee) => {
    const target = normalizeName(fileEmployee.name);
    const exact = employees.filter((employee) => normalizeName(employee.name) === target);

    if (exact.length === 1) {
      return {
        fileEmployee,
        employeeId: exact[0].id,
        status: 'matched',
        candidates: [{ employeeId: exact[0].id, name: exact[0].name }],
      };
    }

    if (exact.length > 1) {
      const candidates: PunchMatchCandidate[] = exact.map((employee) => ({
        employeeId: employee.id,
        name: employee.name,
      }));
      return { fileEmployee, employeeId: null, status: 'ambiguous', candidates };
    }

    const similar: PunchMatchCandidate[] = employees
      .map((employee) => ({ employee, score: similarity(fileEmployee.name, employee.name) }))
      .filter((item) => item.score >= 0.6)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((item) => ({ employeeId: item.employee.id, name: item.employee.name }));

    return {
      fileEmployee,
      employeeId: null,
      status: 'unmatched',
      candidates: similar,
    };
  });
}
