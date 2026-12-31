/**
 * Resolução de entidades do Assistente Kima (Fase 1 do plano NLU).
 *
 * Extrai da frase: funcionário, departamento, período, limiar e valor extra.
 * Os acessores continuam tolerantes a erros de transcrição e a nomes parciais.
 */
import { CURRENT_PERIOD, type Department, type Employee } from '../../../mockData';
import { normalizeQuery, NUMBER_WORDS } from './text';

const MONTH_MAP: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

const NUMWORDS = NUMBER_WORDS;

export interface ResolvedEntities {
  employee: Employee | null;
  department: string | null;
  period: string;
  threshold: number | null;
  amount: number;
}

export const normalizeText = normalizeQuery;

export const extractPeriod = (query: string, fallback = CURRENT_PERIOD): string => {
  const n = normalizeText(query);
  const yearMatch = n.match(/\b(20\d{2})\b/);
  const defaultYear = fallback.slice(0, 4);
  const year = yearMatch ? yearMatch[1] : defaultYear;

  if (n.includes('mes passado') || n.includes('ultimo mes')) {
    const [y, m] = fallback.split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    return `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
  }

  for (const [name, mm] of Object.entries(MONTH_MAP)) {
    if (new RegExp(`\\b${name}\\b`).test(n)) {
      return `${year}-${mm}`;
    }
  }

  const isoMatch = n.match(/\b(20\d{2})-(0[1-9]|1[0-2])\b/);
  if (isoMatch) return isoMatch[0];

  return fallback;
};

export const findEmployeeInQuery = (query: string, employees: Employee[]): Employee | null => {
  const n = ` ${normalizeText(query).replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim()} `;

  // Match por número mecanográfico (ex.: RH-0001).
  for (const emp of employees) {
    if (!emp.employeeNumber) continue;
    const num = normalizeText(emp.employeeNumber);
    if (num && n.includes(` ${num} `)) return emp;
  }

  // Match por nome completo primeiro.
  for (const emp of employees) {
    const full = normalizeText(emp.name);
    if (full && n.includes(` ${full} `)) return emp;
  }

  // Match por partes do nome (mín. 3 chars, priorizando 2+ acertos).
  let best: { emp: Employee; score: number } | null = null;
  for (const emp of employees) {
    const parts = normalizeText(emp.name)
      .split(/\s+/)
      .filter((part) => part.length >= 3 && !['dos', 'das', 'del'].includes(part));
    if (parts.length === 0) continue;

    const hits = parts.filter((part) => n.includes(` ${part} `));
    if (hits.length === 0) continue;

    const matchedFirst = n.includes(` ${parts[0]} `);
    if (hits.length >= 2 || matchedFirst) {
      const score = hits.length * 10 + (matchedFirst ? 5 : 0);
      if (!best || score > best.score) best = { emp, score };
    }
  }

  return best?.emp ?? null;
};

const DEPARTMENT_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para']);

export const findDepartmentInQuery = (query: string, departments: Department[]): string | null => {
  const n = ` ${normalizeText(query)} `;
  // Ordena por comprimento para preferir nomes mais específicos.
  const sorted = [...departments].sort((a, b) => b.name.length - a.name.length);
  for (const dept of sorted) {
    const dn = normalizeText(dept.name);
    if (dn && dn.length >= 2 && n.includes(` ${dn} `)) return dept.name;
  }

  // Alcunha: sigla das iniciais ("RH" -> Recursos Humanos) ou palavra
  // significativa única do nome — só quando identifica um só departamento.
  const wordsOf = (name: string) =>
    normalizeText(name).split(/\s+/).filter((w) => w.length >= 2 && !DEPARTMENT_STOPWORDS.has(w));
  const acronymMatches = departments.filter((dept) => {
    const words = wordsOf(dept.name);
    if (words.length < 2) return false;
    const acronym = words.map((w) => w[0]).join('');
    return acronym.length >= 2 && new RegExp(`\\b${acronym}\\b`).test(n);
  });
  if (acronymMatches.length === 1) return acronymMatches[0].name;

  const wordCounts = new Map<string, number>();
  for (const dept of departments) {
    for (const w of new Set(wordsOf(dept.name))) {
      if (w.length >= 5) wordCounts.set(w, (wordCounts.get(w) ?? 0) + 1);
    }
  }
  for (const dept of sorted) {
    for (const w of wordsOf(dept.name)) {
      if (w.length >= 5 && wordCounts.get(w) === 1 && new RegExp(`\\b${w}\\b`).test(n)) {
        return dept.name;
      }
    }
  }
  return null;
};

export const extractThreshold = (query: string): number | null => {
  const n = normalizeText(query);
  const moreMatch = n.match(/(?:mais de|acima de|superior a)\s+(\d+|[a-z]+)(\s+mil)?/);
  if (moreMatch) {
    const token = moreMatch[1];
    const mult = moreMatch[2] ? 1000 : 1;
    if (/^\d+$/.test(token)) return parseInt(token, 10) * mult;
    if (token in NUMWORDS) return NUMWORDS[token] * mult;
  }
  const geMatch = n.match(/>=?\s*(\d+)/);
  if (geMatch) return parseInt(geMatch[1], 10);
  return null;
};

export const extractExtraAmount = (query: string): number => {
  const cleaned = normalizeText(query).replace(/\./g, '').replace(/,/g, '');
  const plusMatch = cleaned.match(/\+\s*(\d{3,})/);
  if (plusMatch) return parseInt(plusMatch[1], 10);
  const comMatch = cleaned.match(/com\s+(\d{4,})/);
  if (comMatch) return parseInt(comMatch[1], 10);
  // "com mais 50000" (cinquenta mil já convertido por cleanSpokenQuery)
  const maisMatch = cleaned.match(/\bmais\s+(\d{4,})/);
  if (maisMatch) return parseInt(maisMatch[1], 10);
  return 0;
};

/** Todas as entidades de uma frase, numa chamada. */
export function resolveEntities(
  query: string,
  employees: Employee[],
  departments: Department[],
  defaultPeriod = CURRENT_PERIOD,
): ResolvedEntities {
  return {
    employee: findEmployeeInQuery(query, employees),
    department: findDepartmentInQuery(query, departments),
    period: extractPeriod(query, defaultPeriod),
    threshold: extractThreshold(query),
    amount: extractExtraAmount(query),
  };
}
