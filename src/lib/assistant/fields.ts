/**
 * Consulta genérica de campos simples do Assistente (Fase 2 do plano NLU).
 *
 * `FIELD_SCHEMA` descreve campos simples por módulo (funcionários,
 * departamentos, cargos, folha) com etiqueta, tipo, módulo de permissão e
 * acessor. `parseFieldQuery` extrai módulo, campo, operador e valor de uma
 * frase em linguagem natural; `runFieldQuery` devolve um `AssistantResult`
 * com tabela, só para leitura e depois de verificar `canView`.
 *
 * Não calcula totais nem substitui intenções: corre em `runAssistantQuery`
 * apenas como último recurso, quando nenhuma intenção conhecida respondeu.
 */
import {
  payrollNet,
  type Department,
  type Employee,
  type PayrollEntry,
  type Role,
} from '../../mockData';
import { canView, type ModuleId, type Permissions } from '../permissions';
import { formatMoney } from '../money';
import { cleanSpokenQuery, normalizeQuery } from './nlu/text';
import type { AssistantResult } from './engine';

export type FieldQueryModule = 'employees' | 'departments' | 'roles' | 'payroll';
export type FieldOperator = 'gt' | 'lt' | 'eq' | 'empty' | 'filled';

export type FieldRow = Employee | Department | Role | PayrollEntry;

export interface FieldDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'date';
  module: ModuleId;
  synonyms: string[];
  get: (row: FieldRow) => string | number | null | undefined;
}

export interface ParsedFieldQuery {
  module: FieldQueryModule;
  field: FieldDef;
  operator: FieldOperator;
  value: string | number | null;
}

export interface FieldQueryData {
  employees: Employee[];
  departments: Department[];
  roles?: Role[];
  payroll?: PayrollEntry[];
  permissions: Permissions;
}

const emp = (row: FieldRow) => row as Employee;
const dep = (row: FieldRow) => row as Department;
const rol = (row: FieldRow) => row as Role;
const pay = (row: FieldRow) => row as PayrollEntry;

export const FIELD_SCHEMA: Record<FieldQueryModule, FieldDef[]> = {
  employees: [
    { key: 'name', label: 'Nome', type: 'string', module: 'employees', synonyms: ['nome'], get: (r) => emp(r).name },
    { key: 'salary', label: 'Salário', type: 'number', module: 'employees', synonyms: ['salario', 'ordenado', 'vencimento'], get: (r) => emp(r).salary },
    { key: 'department', label: 'Departamento', type: 'string', module: 'employees', synonyms: ['departamento', 'setor', 'area'], get: (r) => emp(r).department },
    { key: 'role', label: 'Cargo', type: 'string', module: 'employees', synonyms: ['cargo', 'funcao'], get: (r) => emp(r).role },
    { key: 'contract', label: 'Contrato', type: 'string', module: 'employees', synonyms: ['contrato', 'vinculo'], get: (r) => emp(r).contract },
    { key: 'status', label: 'Estado', type: 'string', module: 'employees', synonyms: ['estado', 'situacao', 'status'], get: (r) => emp(r).status },
    { key: 'email', label: 'Email', type: 'string', module: 'employees', synonyms: ['email'], get: (r) => emp(r).email || null },
    { key: 'phone', label: 'Telefone', type: 'string', module: 'employees', synonyms: ['telefone', 'telemovel', 'contacto'], get: (r) => emp(r).phone || null },
    { key: 'employeeNumber', label: 'Número mecanográfico', type: 'string', module: 'employees', synonyms: ['numero mecanografico', 'mecanografico'], get: (r) => emp(r).employeeNumber },
    { key: 'joinDate', label: 'Admissão', type: 'date', module: 'employees', synonyms: ['admissao', 'entrada', 'data de entrada'], get: (r) => emp(r).joinDate },
    { key: 'nif', label: 'NIF', type: 'string', module: 'employees', synonyms: ['nif'], get: (r) => emp(r).nif || null },
    { key: 'iban', label: 'IBAN', type: 'string', module: 'employees', synonyms: ['iban'], get: (r) => emp(r).iban || null },
  ],
  departments: [
    { key: 'name', label: 'Nome', type: 'string', module: 'departments', synonyms: ['nome', 'departamento'], get: (r) => dep(r).name },
    { key: 'budget', label: 'Orçamento', type: 'number', module: 'departments', synonyms: ['orcamento'], get: (r) => dep(r).budget },
    { key: 'manager', label: 'Responsável', type: 'string', module: 'departments', synonyms: ['responsavel', 'gestor', 'chefia'], get: (r) => dep(r).manager || null },
    { key: 'status', label: 'Estado', type: 'string', module: 'departments', synonyms: ['estado', 'situacao'], get: (r) => dep(r).status },
    { key: 'headcount', label: 'Funcionários', type: 'number', module: 'departments', synonyms: ['funcionarios', 'colaboradores', 'pessoas', 'efetivo'], get: (r) => dep(r).employees },
    { key: 'description', label: 'Descrição', type: 'string', module: 'departments', synonyms: ['descricao'], get: (r) => dep(r).description || null },
  ],
  roles: [
    { key: 'name', label: 'Cargo', type: 'string', module: 'roles', synonyms: ['cargo', 'nome', 'funcao'], get: (r) => rol(r).name },
    { key: 'department', label: 'Departamento', type: 'string', module: 'roles', synonyms: ['departamento', 'setor', 'area'], get: (r) => rol(r).department },
    { key: 'level', label: 'Nível', type: 'string', module: 'roles', synonyms: ['nivel'], get: (r) => rol(r).level },
    { key: 'salary', label: 'Salário de referência', type: 'number', module: 'roles', synonyms: ['salario de referencia', 'salario', 'vencimento'], get: (r) => rol(r).salary },
    { key: 'status', label: 'Estado', type: 'string', module: 'roles', synonyms: ['estado', 'situacao'], get: (r) => rol(r).status },
    { key: 'description', label: 'Descrição', type: 'string', module: 'roles', synonyms: ['descricao'], get: (r) => rol(r).description || null },
  ],
  payroll: [
    { key: 'employee', label: 'Funcionário', type: 'string', module: 'payroll', synonyms: ['funcionario', 'colaborador', 'nome'], get: (r) => pay(r).employee },
    { key: 'salary', label: 'Salário base', type: 'number', module: 'payroll', synonyms: ['salario base', 'salario', 'vencimento base'], get: (r) => pay(r).salary },
    { key: 'net', label: 'Líquido', type: 'number', module: 'payroll', synonyms: ['salario liquido', 'liquido'], get: (r) => payrollNet(pay(r)) },
    { key: 'allowances', label: 'Subsídios', type: 'number', module: 'payroll', synonyms: ['subsidios'], get: (r) => pay(r).allowances },
    { key: 'deductions', label: 'Descontos', type: 'number', module: 'payroll', synonyms: ['descontos'], get: (r) => pay(r).deductions + pay(r).absenceDeductions },
    { key: 'overtime', label: 'Horas extra', type: 'number', module: 'payroll', synonyms: ['horas extra'], get: (r) => pay(r).overtime },
    { key: 'status', label: 'Estado', type: 'string', module: 'payroll', synonyms: ['estado', 'situacao'], get: (r) => pay(r).status },
    { key: 'department', label: 'Departamento', type: 'string', module: 'payroll', synonyms: ['departamento', 'setor'], get: (r) => pay(r).department },
    { key: 'period', label: 'Período', type: 'string', module: 'payroll', synonyms: ['periodo'], get: (r) => pay(r).period },
  ],
};

export const FIELD_MODULE_LABELS: Record<FieldQueryModule, string> = {
  employees: 'Funcionários',
  departments: 'Departamentos',
  roles: 'Cargos',
  payroll: 'Folha de Pagamento',
};

const MODULE_KEYWORDS: Record<FieldQueryModule, RegExp> = {
  employees: /\b(funcionarios?|colaboradores?|empregados?)\b/,
  departments: /\b(departamentos?|setores?)\b/,
  roles: /\b(cargos?|funcoes|funcao)\b/,
  payroll: /\b(folha|pagamento|pagamentos)\b/,
};

const MODULE_ORDER: FieldQueryModule[] = ['payroll', 'roles', 'departments', 'employees'];

const VALUE_STOPWORDS = new Set([
  'quais', 'qual', 'quem', 'mostra', 'mostrar', 'lista', 'listar', 'ver', 've',
  'com', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'que',
  'tem', 'e', 'ou', 'todos', 'todas', 'todo', 'toda', 'os', 'as', 'o', 'a', 'um', 'uma',
  'acima', 'abaixo', 'mais', 'menos', 'superior', 'inferior', 'maior', 'menor',
  'igual', 'vazio', 'vazia', 'preenchido', 'preenchida', 'sem', 'falta',
]);

const includesWord = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `);

interface FieldMatch {
  field: FieldDef;
  synonym: string;
  isModuleSynonym: boolean;
}

function findField(text: string, module: FieldQueryModule): FieldMatch | null {
  const keywords = MODULE_KEYWORDS[module];
  const matches: FieldMatch[] = [];
  for (const field of FIELD_SCHEMA[module]) {
    for (const synonym of field.synonyms) {
      if (includesWord(text, synonym)) {
        const isModuleSynonym = keywordMatches(synonym, keywords);
        matches.push({ field, synonym, isModuleSynonym });
      }
    }
  }
  if (matches.length === 0) return null;
  // Campos reais primeiro (o sinónimo do módulo, ex.: "funcionários", é a
  // palavra do módulo — não deve vencer "email"/"salário" na mesma frase).
  matches.sort((a, b) => Number(a.isModuleSynonym) - Number(b.isModuleSynonym) || b.synonym.length - a.synonym.length);
  return matches[0];
}

function keywordMatches(synonym: string, keywords: RegExp): boolean {
  return keywords.test(` ${synonym} `) || keywords.test(synonym);
}

const parseAmount = (token: string): number | null => {
  const cleaned = token.replace(/\./g, '').replace(',', '.');
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
};

export function parseFieldQuery(query: string): ParsedFieldQuery | null {
  const text = cleanSpokenQuery(query);
  if (!text) return null;

  // Escolhe o módulo: palavra-chave do módulo + campo desse módulo.
  // Se várias palavras-chave aparecem ("funcionários com cargo de..."),
  // ganha a que surge primeiro no texto.
  let module: FieldQueryModule | null = null;
  let match: FieldMatch | null = null;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const candidate of MODULE_ORDER) {
    const keywordMatch = text.match(MODULE_KEYWORDS[candidate]);
    if (!keywordMatch) continue;
    const at = keywordMatch.index ?? Number.POSITIVE_INFINITY;
    const found = findField(text, candidate);
    if (found && at < bestIndex) {
      module = candidate;
      match = found;
      bestIndex = at;
    }
  }
  if (!module || !match) {
    // Sem palavra do módulo: só aceita se um único módulo tiver o campo.
    const foundModules = MODULE_ORDER
      .map((candidate) => ({ candidate, found: findField(text, candidate) }))
      .filter((entry) => entry.found);
    if (foundModules.length !== 1) return null;
    module = foundModules[0].candidate;
    match = foundModules[0].found;
  }
  if (!module || !match) return null;

  const field = match.field;

  const gt = text.match(/\b(?:acima de|mais de|superior a|maior que|>=?)\s*(\d[\d.,]*)/);
  const lt = text.match(/\b(?:abaixo de|menos de|inferior a|menor que|<=?)\s*(\d[\d.,]*)/);
  if (field.type === 'number' && gt) {
    const value = parseAmount(gt[1]);
    if (value !== null) return { module, field, operator: 'gt', value };
  }
  if (field.type === 'number' && lt) {
    const value = parseAmount(lt[1]);
    if (value !== null) return { module, field, operator: 'lt', value };
  }

  if (/\b(vazio|vazia|em falta|por preencher|nao preenchido|nao tem|sem)\b/.test(text)) {
    return { module, field, operator: 'empty', value: null };
  }
  // "preenchido", ou "com <campo>" no fim da frase (sem valor a seguir —
  // senão "cargos com nível sénior" seria lido como preenchido).
  const trimmed = text.trim();
  if (
    /\bpreenchid[oa]\b/.test(text) ||
    field.synonyms.some((s) => trimmed.endsWith(` ${s}`) || trimmed === s)
  ) {
    return { module, field, operator: 'filled', value: null };
  }

  // Igualdade: o valor é o texto que sobra depois de tirar módulo/campo/operador.
  const removable = new Set<string>(VALUE_STOPWORDS);
  for (const word of MODULE_KEYWORDS[module].source.replace(/\\b|\(|\)|\?/g, '').split('|')) {
    removable.add(word.replace(/s$/, ''));
    removable.add(word);
  }
  for (const def of FIELD_SCHEMA[module]) {
    for (const synonym of def.synonyms) synonym.split(/\s+/).forEach((w) => removable.add(w));
  }
  const rest = text.split(/\s+/).filter((token) => token && !removable.has(token)).join(' ').trim();

  if (field.type === 'number') {
    const value = rest ? parseAmount(rest.split(/\s+/)[0]) : null;
    return value === null ? null : { module, field, operator: 'eq', value };
  }
  if (!rest) return null;
  return { module, field, operator: 'eq', value: rest };
}

const MONEY_KEYS = new Set(['salary', 'budget', 'net', 'allowances', 'deductions', 'overtime']);

const formatValue = (field: FieldDef, raw: string | number | null | undefined): string => {
  if (raw === null || raw === undefined || raw === '') return '—';
  if (typeof raw === 'number') {
    return MONEY_KEYS.has(field.key) ? `${formatMoney(raw)} AOA` : String(raw);
  }
  return String(raw);
};

const isEmptyValue = (raw: string | number | null | undefined) =>
  raw === null || raw === undefined || raw === '';

const acronymOf = (name: string) =>
  normalizeQuery(name)
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .map((w) => w[0])
    .join('');

const EQ_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'o', 'a', 'os', 'as', 'um', 'uma']);

const stripStopwords = (text: string) =>
  text.split(/\s+/).filter((w) => w && !EQ_STOPWORDS.has(w)).join(' ');

function matchesEq(field: FieldDef, raw: string | number | null | undefined, value: string | number): boolean {
  if (raw === null || raw === undefined) return false;
  if (field.type === 'number') return Number(raw) === Number(value);
  const needle = normalizeQuery(String(value));
  if (!needle) return false;
  // Sigla do departamento ("rh" deve encontrar "Recursos Humanos").
  if (acronymOf(String(raw)) === needle) return true;
  // Compara sem artigos/preposições: "engenheiro software" encontra
  // "Engenheiro de Software", que a extracção do valor já simplificou.
  const haystack = stripStopwords(normalizeQuery(String(raw)));
  const strippedNeedle = stripStopwords(needle);
  return haystack.includes(strippedNeedle) || strippedNeedle.includes(haystack);
}

function rowMatches(parsed: ParsedFieldQuery, row: FieldRow): boolean {
  const raw = parsed.field.get(row);
  switch (parsed.operator) {
    case 'empty':
      return isEmptyValue(raw);
    case 'filled':
      return !isEmptyValue(raw);
    case 'gt':
      return typeof raw === 'number' && parsed.value !== null && raw > Number(parsed.value);
    case 'lt':
      return typeof raw === 'number' && parsed.value !== null && raw < Number(parsed.value);
    case 'eq':
      return parsed.value !== null && matchesEq(parsed.field, raw, parsed.value);
  }
}

const NAME_COLUMN: Record<FieldQueryModule, { key: string; label: string; get: (row: FieldRow) => string }> = {
  employees: { key: 'name', label: 'Funcionário', get: (r) => (r as Employee).name },
  departments: { key: 'name', label: 'Departamento', get: (r) => (r as Department).name },
  roles: { key: 'name', label: 'Cargo', get: (r) => (r as Role).name },
  payroll: { key: 'name', label: 'Funcionário', get: (r) => (r as PayrollEntry).employee },
};

const operatorText = (parsed: ParsedFieldQuery): string => {
  const shown = parsed.operator === 'eq' || parsed.operator === 'gt' || parsed.operator === 'lt'
    ? formatValue(parsed.field, parsed.value)
    : '';
  switch (parsed.operator) {
    case 'gt': return `acima de ${shown}`;
    case 'lt': return `abaixo de ${shown}`;
    case 'eq': return `igual a “${shown}”`;
    case 'empty': return 'vazio';
    case 'filled': return 'preenchido';
  }
};

export function runFieldQuery(query: string, data: FieldQueryData, period?: string): AssistantResult | null {
  const parsed = parseFieldQuery(query);
  if (!parsed) return null;

  const moduleLabel = FIELD_MODULE_LABELS[parsed.module];

  if (!canView(data.permissions, parsed.field.module)) {
    return {
      intent: null,
      source: `${moduleLabel} · acesso restrito`,
      sourceModule: moduleLabel,
      lead: `Não tem permissão de leitura para consultar o módulo **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
      denied: true,
      confidence: 'medium',
      followUps: [],
    };
  }

  let rows: FieldRow[];
  switch (parsed.module) {
    case 'employees':
      rows = [...data.employees];
      break;
    case 'departments':
      rows = [...data.departments];
      break;
    case 'roles':
      rows = [...(data.roles ?? [])];
      break;
    case 'payroll': {
      const all = [...(data.payroll ?? [])];
      const inPeriod = period ? all.filter((e) => e.period === period) : all;
      rows = inPeriod.length > 0 ? inPeriod : all;
      break;
    }
  }

  const filtered = rows.filter((row) => rowMatches(parsed, row));
  const nameColumn = NAME_COLUMN[parsed.module];
  const capped = filtered.slice(0, 25);

  return {
    intent: null,
    source: `${moduleLabel} · consulta de campos`,
    sourceModule: moduleLabel,
    lead:
      filtered.length === 0
        ? `Nenhum registo em **${moduleLabel}** tem ${parsed.field.label.toLowerCase()} ${operatorText(parsed)}.`
        : `Encontrei **${filtered.length}** registo(s) em **${moduleLabel}** com ${parsed.field.label.toLowerCase()} ${operatorText(parsed)}.`,
    table: {
      title: `${moduleLabel} · ${parsed.field.label}`,
      subtitle: operatorText(parsed),
      filename: `assistente-campos-${parsed.module}-${parsed.field.key}`,
      columns: [
        { key: nameColumn.key, label: nameColumn.label, strong: true },
        { key: parsed.field.key, label: parsed.field.label, num: parsed.field.type === 'number' },
      ],
      rows: capped.map((row) => ({
        [nameColumn.key]: { text: nameColumn.get(row), csv: nameColumn.get(row) },
        [parsed.field.key]: {
          text: formatValue(parsed.field, parsed.field.get(row)),
          csv: formatValue(parsed.field, parsed.field.get(row)),
        },
      })),
      note: filtered.length > capped.length ? `Mostro os primeiros ${capped.length} de ${filtered.length} resultados.` : undefined,
    },
    confidence: 'medium',
    followUps: [],
  };
}
