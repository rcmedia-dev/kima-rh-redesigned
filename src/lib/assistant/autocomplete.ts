/**
 * Autocomplete do Assistente (Fase 4 do plano NLU): sugestões em tempo real
 * no campo de pergunta — funcionários, departamentos, meses e cargos.
 *
 * Ranking: correspondência com o fragmento + frequência de uso (quantas
 * vezes cada entidade apareceu nas perguntas do utilizador) + ecrã/contexto
 * actual. Sempre filtrado por permissão do módulo de cada sugestão.
 */
import type { Department, Employee, Role } from '../../mockData';
import { canView, type Permissions } from '../permissions';
import { normalizeQuery } from './nlu/text';

export type AutocompleteKind = 'employee' | 'department' | 'role' | 'month';

export interface AutocompleteSuggestion {
  kind: AutocompleteKind;
  label: string;
  insert: string;
}

export interface AutocompleteContext {
  employees: Employee[];
  departments: Department[];
  roles?: Role[];
  permissions: Permissions;
  /** Ecrã/aba actual (rótulo livre); também se infere do texto já escrito. */
  screen?: string | null;
  /** Frequência de uso, chave = nome normalizado (ver buildUsageCounts). */
  usage?: Record<string, number>;
}

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const lastFragment = (text: string): string => {
  const normalized = normalizeQuery(text);
  const idx = normalized.lastIndexOf(' ');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
};

/** Conta, por nome normalizado, quantas mensagens contêm cada etiqueta. */
export function buildUsageCounts(texts: string[], labels: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const normalizedLabels = labels.map((label) => ({ key: normalizeQuery(label), label }));
  for (const text of texts) {
    const normalized = normalizeQuery(text);
    for (const { key } of normalizedLabels) {
      if (key && normalized.includes(key)) counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

/** Substitui o último fragmento digitado pela sugestão escolhida. */
export function applyAutocompleteSuggestion(text: string, insert: string): string {
  const idx = text.lastIndexOf(' ');
  const base = idx >= 0 ? text.slice(0, idx + 1) : '';
  return `${base}${insert} `;
}

const screenBoost = (kind: AutocompleteKind, screen: string | null | undefined, context: string): number => {
  const haystack = `${normalizeQuery(screen ?? '')} ${context}`;
  const has = (...words: string[]) => words.some((w) => haystack.includes(w));
  switch (kind) {
    case 'employee':
      return has('funcionario', 'colaborador', 'equipa') ? 4 : 0;
    case 'department':
      return has('departamento', 'setor', 'area') ? 4 : 0;
    case 'role':
      return has('cargo', 'funcao') ? 4 : 0;
    case 'month':
      return has('mes', 'semana', 'ferias', 'falta', 'folha', 'assiduidade') ? 3 : 0;
  }
};

const matchScore = (label: string, fragment: string): number | null => {
  if (!fragment) return 0;
  const normalized = normalizeQuery(label);
  if (normalized.startsWith(fragment)) return 3;
  if (normalized.split(/\s+/).some((word) => word.startsWith(fragment))) return 2;
  if (normalized.includes(fragment)) return 1;
  return null;
};

export function getAutocompleteSuggestions(
  text: string,
  ctx: AutocompleteContext,
  limit = 6,
): AutocompleteSuggestion[] {
  const fragment = lastFragment(text);
  const context = normalizeQuery(text.slice(0, Math.max(0, text.length - fragment.length)));
  const scored: { suggestion: AutocompleteSuggestion; score: number }[] = [];

  const consider = (kind: AutocompleteKind, label: string, extra = 0) => {
    const base = matchScore(label, fragment);
    if (base === null) return;
    const usage = Math.min(ctx.usage?.[normalizeQuery(label)] ?? 0, 10) * 2;
    const score = base + usage + screenBoost(kind, ctx.screen, context) + extra;
    scored.push({ suggestion: { kind, label, insert: label }, score });
  };

  if (canView(ctx.permissions, 'employees')) {
    for (const employee of ctx.employees) {
      consider('employee', employee.name, employee.status === 'Ativo' ? 0.5 : 0);
    }
  }
  if (canView(ctx.permissions, 'departments')) {
    for (const dept of ctx.departments) consider('department', dept.name);
  }
  if (canView(ctx.permissions, 'roles')) {
    const roleNames = new Set<string>();
    for (const role of ctx.roles ?? []) roleNames.add(role.name);
    for (const employee of ctx.employees) if (employee.role) roleNames.add(employee.role);
    for (const name of roleNames) consider('role', name);
  }
  if (canView(ctx.permissions, 'attendance') || canView(ctx.permissions, 'employees')) {
    for (const month of MONTHS) consider('month', month);
    consider('month', 'este mês');
    consider('month', 'mês passado');
  }

  scored.sort((a, b) => b.score - a.score || a.suggestion.label.localeCompare(b.suggestion.label));
  const seen = new Set<string>();
  const out: AutocompleteSuggestion[] = [];
  for (const { suggestion } of scored) {
    const key = `${suggestion.kind}:${normalizeQuery(suggestion.insert)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(suggestion);
    if (out.length >= limit) break;
  }
  return out;
}
