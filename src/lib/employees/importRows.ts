/**
 * Importador de funcionários — normalização e validação das linhas.
 *
 * Apenas o nome é obrigatório. Todas as outras colunas são opcionais e, quando
 * presentes, são normalizadas para os valores canónicos do Kima RH.
 */

import type { Employee } from '../../mockData';
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  GENDERS,
  MARITAL_STATUSES,
  PROVINCES,
  PROFESSIONAL_SITUATIONS,
} from '../../mockData';

export type ImportEmployeeDraft = Omit<Employee, 'id' | 'employeeNumber'>;

export type ImportField =
  | 'name'
  | 'email'
  | 'phone'
  | 'nif'
  | 'niss'
  | 'birthDate'
  | 'gender'
  | 'maritalStatus'
  | 'nationality'
  | 'birthPlace'
  | 'documentType'
  | 'documentNumber'
  | 'documentIssuedAt'
  | 'documentExpiresAt'
  | 'workVisaNumber'
  | 'workVisaExpiresAt'
  | 'province'
  | 'municipality'
  | 'address'
  | 'educationLevel'
  | 'educationCourse'
  | 'educationInstitution'
  | 'educationCompletionYear'
  | 'department'
  | 'role'
  | 'profession'
  | 'professionalCategory'
  | 'workCenter'
  | 'professionalSituation'
  | 'joinDate'
  | 'contract'
  | 'contractEndDate'
  | 'dailyHours'
  | 'weeklyHours'
  | 'salary'
  | 'emergencyContactName'
  | 'emergencyContactRelation'
  | 'emergencyContactPhone'
  | 'iban'
  | 'dependents'
  | 'notes'
  | 'status'
  | 'ignore';

export type ImportFieldKey = Exclude<ImportField, 'ignore'>;

export interface ImportFieldDefinition {
  key: ImportFieldKey;
  label: string;
  /** Cabeçalhos aceites (já normalizados por `normalizeKey`). */
  aliases: string[];
  required?: boolean;
  hint?: string;
}

/** Coluna da folha → campo do Kima ('' = ignorar). Índice da coluna como chave. */
export type ImportMapping = Record<number, ImportField>;

export interface ImportSourceRow {
  /** Número da linha na folha original (1-based), para mensagens de erro. */
  line: number;
  values: string[];
}

export interface ParsedSheet {
  /** Cabeçalhos da linha detetada. */
  headers: string[];
  /** Índice (0-based) da linha de cabeçalho na folha original. */
  headerIndex: number;
  rows: ImportSourceRow[];
}

export interface ImportIssue {
  message: string;
  line?: number;
}

export interface ImportPreviewRow {
  line: number;
  /** Valores originais da linha, para exportar as que ficaram de fora. */
  values: string[];
  name: string;
  email: string;
  department: string;
  role: string;
  salary: number | null;
  joinDate: string;
  ready: boolean;
  errors: string[];
  warnings: string[];
  draft: ImportEmployeeDraft | null;
}

export interface ImportPreview {
  rows: ImportPreviewRow[];
  total: number;
  ready: number;
  withErrors: number;
  /** Linhas prontas que entram sem salário base (ficam por completar). */
  withoutSalary: number;
  newDepartments: string[];
  newRoles: string[];
}

const FIELD_DEFINITIONS: ImportFieldDefinition[] = [
  {
    key: 'name',
    label: 'Nome completo',
    required: true,
    aliases: ['nome', 'nomecompleto', 'nomesecompletos', 'nomedocolaborador', 'colaborador', 'funcionario', 'nomefuncionario', 'employee', 'fullname', 'name'],
  },
  { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'emailprofissional', 'correioeletronico', 'correio', 'mail', 'emailcorporativo'] },
  { key: 'department', label: 'Departamento', aliases: ['departamento', 'sector', 'setor', 'department', 'area', 'direcao'] },
  { key: 'role', label: 'Cargo', aliases: ['cargo', 'funcao', 'position', 'jobtitle', 'cargofuncao'] },
  { key: 'salary', label: 'Salário base (AOA)', aliases: ['salariobase', 'salario', 'salariobaseaoa', 'salariobasekoa', 'salariomensal', 'remuneracao', 'remuneracaobase', 'vencimento', 'ordenado', 'salary', 'salariobruto'] },
  { key: 'joinDate', label: 'Data de admissão', aliases: ['datadeadmissao', 'admissao', 'datadeentrada', 'entrada', 'datainicio', 'iniciocontrato', 'joindate', 'hiredate'] },
  { key: 'phone', label: 'Telefone', aliases: ['telefone', 'telemovel', 'contacto', 'contactotelefonico', 'telefonecontacto', 'phone', 'mobile', 'celular'] },
  { key: 'nif', label: 'NIF', aliases: ['nif', 'nuif', 'numerodeidentificacaofiscal', 'numerofiscal', 'contribuinte', 'taxid'] },
  { key: 'niss', label: 'NISS (INSS)', aliases: ['niss', 'inss', 'numerodesegurancasocial', 'numerobeneficiario', 'segurancasocial'] },
  { key: 'birthDate', label: 'Data de nascimento', aliases: ['datadenascimento', 'nascimento', 'datanascimento', 'birthdate'] },
  { key: 'gender', label: 'Género', aliases: ['genero', 'sexo', 'gender'] },
  { key: 'maritalStatus', label: 'Estado civil', aliases: ['estadocivil', 'maritalstatus'] },
  { key: 'nationality', label: 'Nacionalidade', aliases: ['nacionalidade', 'nationality', 'pais'] },
  { key: 'birthPlace', label: 'Naturalidade', aliases: ['naturalidade', 'localdenascimento', 'birthplace'] },
  { key: 'documentType', label: 'Tipo de documento', aliases: ['tipodedocumento', 'tipodocumento', 'documento', 'tipodoc'] },
  { key: 'documentNumber', label: 'N.º do documento', aliases: ['numerododocumento', 'numerodocumento', 'ndocumento', 'numerobi', 'bi', 'passaporte'] },
  { key: 'documentIssuedAt', label: 'Emissão do documento', aliases: ['datadeemissao', 'emissao', 'dataemissao', 'emissaodocumento'] },
  { key: 'documentExpiresAt', label: 'Validade do documento', aliases: ['datadevalidade', 'validade', 'datavalidade', 'expira', 'expiracao'] },
  { key: 'workVisaNumber', label: 'N.º do visto de trabalho', aliases: ['vistodetrabalho', 'numerodovisto', 'visto'] },
  { key: 'workVisaExpiresAt', label: 'Validade do visto', aliases: ['validadedovisto', 'datavalidadevisto'] },
  { key: 'province', label: 'Província', aliases: ['provincia', 'provinciaderesidencia'] },
  { key: 'municipality', label: 'Município', aliases: ['municipio', 'cidade', 'concelho'] },
  { key: 'address', label: 'Morada', aliases: ['morada', 'endereco', 'enderecocompleto', 'rua', 'address'] },
  { key: 'educationLevel', label: 'Nível académico', aliases: ['nivelacademico', 'habilitacoes', 'habilitacoesliterarias', 'escolaridade', 'formacao'] },
  { key: 'educationCourse', label: 'Curso / área', aliases: ['curso', 'cursoarea', 'areaformacao', 'formacaoarea'] },
  { key: 'educationInstitution', label: 'Instituição de ensino', aliases: ['instituicao', 'instituicaodeensino', 'escola', 'universidade'] },
  { key: 'educationCompletionYear', label: 'Ano de conclusão', aliases: ['anodeconclusao', 'conclusao', 'anoformacao'] },
  { key: 'profession', label: 'Profissão', aliases: ['profissao', 'occupation', 'profession'] },
  { key: 'professionalCategory', label: 'Categoria profissional', aliases: ['categoria', 'categoriaprofissional', 'grau'] },
  { key: 'workCenter', label: 'Centro de trabalho', aliases: ['centrodetrabalho', 'localdetrabalho', 'unidade', 'estabelecimento', 'delegacao'] },
  { key: 'professionalSituation', label: 'Situação profissional', aliases: ['situacaoprofissional', 'situacao', 'vinculo'] },
  { key: 'contract', label: 'Tipo de contrato', aliases: ['tipodecontrato', 'contrato', 'regime', 'vinculocontratual'] },
  { key: 'contractEndDate', label: 'Fim do contrato', aliases: ['fimdocontrato', 'terminodocontrato', 'datadefim', 'fimcontrato'] },
  { key: 'dailyHours', label: 'Horas diárias', aliases: ['horasdiarias', 'horadiaria', 'cargahorariadiaria'] },
  { key: 'weeklyHours', label: 'Horas semanais', aliases: ['horassemanais', 'horasemanal', 'cargahorariasemanal'] },
  { key: 'emergencyContactName', label: 'Contacto de emergência', aliases: ['contactodeemergencia', 'nomecontactoemergencia', 'contactoemergencianome'] },
  { key: 'emergencyContactRelation', label: 'Parentesco do contacto', aliases: ['parentesco', 'grauparentesco'] },
  { key: 'emergencyContactPhone', label: 'Telefone de emergência', aliases: ['telefoneemergencia', 'telefonecontactoemergencia', 'telemovelemergencia'] },
  { key: 'iban', label: 'IBAN', aliases: ['iban', 'numerodeconta', 'contabancaria', 'conta'] },
  { key: 'dependents', label: 'Dependentes', aliases: ['dependentes', 'numerodedependentes', 'agregadofamiliar'] },
  { key: 'notes', label: 'Observações', aliases: ['observacoes', 'notas', 'comentarios', 'obs'] },
  { key: 'status', label: 'Estado', aliases: ['estado', 'status', 'situacaofuncionario'] },
];

export const IMPORT_FIELDS = FIELD_DEFINITIONS;

export const REQUIRED_IMPORT_FIELDS = FIELD_DEFINITIONS.filter((field) => field.required);

/** Cabeçalho → chave comparável: minúsculas, sem acentos nem pontuação. */
export const normalizeKey = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const ALIAS_LOOKUP = new Map<string, ImportFieldKey>();
/** Rótulo e aliases de cada campo, já normalizados (usado pelo fuzzy). */
const FIELD_LOOKUP = new Map<ImportFieldKey, { label: string; aliases: string[] }>();

for (const field of FIELD_DEFINITIONS) {
  const aliases = field.aliases.map((alias) => normalizeKey(alias)).filter(Boolean);
  FIELD_LOOKUP.set(field.key, { label: normalizeKey(field.label), aliases });
  for (const alias of aliases) {
    if (!ALIAS_LOOKUP.has(alias)) ALIAS_LOOKUP.set(alias, field.key);
  }
}

/** Deteta a linha de cabeçalho: a que tiver mais colunas reconhecidas. */
export function findHeaderRow(rows: string[][]): number {
  let bestIndex = -1;
  let bestMatches = 0;
  const limit = Math.min(rows.length, 15);

  for (let index = 0; index < limit; index += 1) {
    const matches = rows[index].reduce(
      (total, cell) => total + (ALIAS_LOOKUP.has(normalizeKey(cell ?? '')) ? 1 : 0),
      0
    );
    if (matches > bestMatches) {
      bestMatches = matches;
      bestIndex = index;
    }
  }

  return bestMatches > 0 ? bestIndex : 0;
}

export type ColumnMatchSource = 'alias' | 'fuzzy' | 'content';

export interface ColumnMatch {
  column: number;
  field: ImportFieldKey;
  /** 0–1: confiança de que a coluna corresponde mesmo ao campo. */
  confidence: number;
  source: ColumnMatchSource;
}

export interface ColumnAnalysis {
  /** Associações aplicadas automaticamente. */
  mapping: ImportMapping;
  applied: ColumnMatch[];
  /** Associações plausíveis mas ambíguas: pedem confirmação do utilizador. */
  suggestions: ColumnMatch[];
}

/** A partir daqui a coluna é associada sem intervenção. */
export const AUTO_MAP_THRESHOLD = 0.78;
/** A partir daqui vale a pena sugerir a associação ao utilizador. */
export const SUGGEST_MAP_THRESHOLD = 0.6;

/** Distância de Levenshtein entre duas cadeias. */
const levenshtein = (a: string, b: string): number => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
};

const similarity = (a: string, b: string): number => {
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
};

/** Palavras normalizadas: separa camelCase e pontuação. */
const words = (value: string): string[] =>
  value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map((token) => normalizeKey(token))
    .filter(Boolean);

/** Coeficiente de Dice entre dois conjuntos de palavras. */
const tokenOverlap = (a: string[], b: string[]): number => {
  if (!a.length || !b.length) return 0;
  const other = new Set(b);
  let hits = 0;
  for (const token of a) if (other.has(token)) hits += 1;
  return (2 * hits) / (a.length + b.length);
};

/**
 * Semelhança entre o cabeçalho de uma coluna e um campo: igualdade de alias,
 * sobreposição de palavras e tolerância a gralhas (Levenshtein).
 */
const scoreHeader = (header: string, field: ImportFieldKey): number => {
  const key = normalizeKey(header ?? '');
  const definition = FIELD_LOOKUP.get(field);
  if (!key || !definition) return 0;

  if (definition.label === key || definition.aliases.includes(key)) return 1;

  const headerTokens = words(header);
  let best = 0;

  for (const alias of definition.aliases) {
    best = Math.max(best, tokenOverlap(headerTokens, words(alias)));

    if (alias.length < 4 || key.length < 4) continue;

    // "salariobase" ⊂ "salariobasemensal" — mas só a partir de 5 letras,
    // para que "Data" não seja absorvida por "Datadeadmissao".
    const shorter = alias.length <= key.length ? alias : key;
    const longer = shorter === alias ? key : alias;
    if (shorter.length >= 5 && longer.includes(shorter)) {
      // "Telemóvel" é prefixo de "telemovelemergencia", mas já é alias de
      // outro campo: nesse caso é indício fraco, não certeza.
      const owner = ALIAS_LOOKUP.get(shorter);
      const weak = owner !== undefined && owner !== field;
      best = Math.max(best, weak ? 0.7 : 0.82);
    }

    best = Math.max(best, similarity(key, alias) * 0.94);
  }

  return best >= 0.6 ? best : 0;
};

const CONTENT_SAMPLES = 25;

const sampleValues = (column: number, rows: ImportSourceRow[]): string[] =>
  rows
    .map((row) => (row.values[column] ?? '').trim())
    .filter(Boolean)
    .slice(0, CONTENT_SAMPLES);

const ratio = (values: string[], predicate: (value: string) => boolean): number =>
  values.length === 0 ? 0 : values.filter(predicate).length / values.length;

const isEmailValue = (value: string) => EMAIL_PATTERN.test(value);

const isPhoneValue = (value: string) => {
  const digits = digitsOnly(value);
  return digits.length >= 9 && digits.length <= 15 && /^[+\d\s().-]+$/.test(value);
};

const isNissValue = (value: string) => /^\d{9,11}$/.test(value.replace(/\s/g, ''));

const isNifValue = (value: string) => {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (!NIF_PATTERN.test(compact)) return false;
  // NIF angolano tem letras (ex.: 004123456LA041); 9 dígitos puros são NISS.
  return /[A-Z]/.test(compact) || compact.length >= 12;
};

const isIbanValue = (value: string) =>
  /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(value.replace(/\s/g, '').toUpperCase());

/** Percentagem de células que são datas dentro do intervalo de anos aceite. */
const dateContentScore = (values: string[], minYear: number, maxYear: number): number => {
  const parsed = values
    .map((value) => parseImportDate(value))
    .filter((iso): iso is string => iso !== null);
  if (parsed.length === 0) return 0;

  const accepted = parsed.filter((iso) => {
    const year = Number(iso.slice(0, 4));
    return year >= minYear && year <= maxYear;
  }).length;
  return accepted / values.length;
};

const enumContentScore = (field: ImportFieldKey, values: string[]): number =>
  ratio(values, (value) => resolveEnum(field, value) !== null);

const CURRENT_YEAR = new Date().getFullYear();

/** Pistas tiradas do conteúdo das células, campo a campo. */
const CONTENT_SCORERS: Partial<Record<ImportFieldKey, (values: string[]) => number>> = {
  email: (values) => ratio(values, isEmailValue),
  phone: (values) => ratio(values, isPhoneValue),
  nif: (values) => ratio(values, isNifValue),
  niss: (values) => ratio(values, isNissValue),
  iban: (values) => ratio(values, isIbanValue),
  salary: (values) =>
    ratio(values, (value) => {
      if (parseImportDate(value) !== null) return false;
      if (value.trim().startsWith('+')) return false;
      const amount = parseImportMoney(value);
      // Salários mensais em AOA; os limites afastam telefones, NISS e anos.
      return amount !== null && amount >= 10000 && amount <= 100000000;
    }),
  birthDate: (values) => dateContentScore(values, 1930, CURRENT_YEAR - 14),
  joinDate: (values) => dateContentScore(values, 1970, CURRENT_YEAR + 1),
  documentIssuedAt: (values) => dateContentScore(values, 1970, CURRENT_YEAR),
  documentExpiresAt: (values) => dateContentScore(values, CURRENT_YEAR - 2, CURRENT_YEAR + 30),
  contractEndDate: (values) => dateContentScore(values, CURRENT_YEAR - 2, CURRENT_YEAR + 30),
  gender: (values) => enumContentScore('gender', values),
  maritalStatus: (values) => enumContentScore('maritalStatus', values),
  contract: (values) => enumContentScore('contract', values),
  documentType: (values) => enumContentScore('documentType', values),
  educationLevel: (values) => enumContentScore('educationLevel', values),
  professionalSituation: (values) => enumContentScore('professionalSituation', values),
  province: (values) => enumContentScore('province', values),
  status: (values) => enumContentScore('status', values),
};

/**
 * Mapeia colunas → campos combinando cabeçalho (alias e fuzzy) com o conteúdo
 * das primeiras células, e resolve os conflitos com uma atribuição 1-para-1
 * por ordem de confiança. Nunca associa o mesmo campo a duas colunas.
 */
export function analyzeColumns(headers: string[], rows: ImportSourceRow[] = []): ColumnAnalysis {
  const candidates: ColumnMatch[] = [];

  headers.forEach((header, column) => {
    const samples = sampleValues(column, rows);
    const contentScores = new Map<ImportFieldKey, number>();

    if (samples.length >= 3) {
      for (const field of FIELD_DEFINITIONS) {
        const scorer = CONTENT_SCORERS[field.key];
        if (!scorer) continue;
        const score = scorer(samples);
        if (score >= 0.6) contentScores.set(field.key, score);
      }
    }

    // Sem cabeçalho reconhecível e com duas leituras igualmente boas (ex.:
    // "Data" pode ser nascimento ou admissão), não se adivinha: sugere-se.
    const rankedContent = [...contentScores.entries()].sort((a, b) => b[1] - a[1]);
    const contentIsAmbiguous =
      rankedContent.length > 1 && rankedContent[0][1] - rankedContent[1][1] < 0.15;

    for (const field of FIELD_DEFINITIONS) {
      const headerScore = scoreHeader(header, field.key);
      const contentScore = contentScores.get(field.key) ?? 0;
      if (headerScore === 0 && contentScore === 0) continue;

      let confidence = headerScore;
      let source: ColumnMatchSource = headerScore >= 0.999 ? 'alias' : 'fuzzy';

      if (headerScore === 0) {
        confidence = contentIsAmbiguous ? 0.74 : 0.5 + 0.45 * contentScore;
        source = 'content';
      } else if (contentScore > 0) {
        // Cabeçalho e conteúdo a apontar para o mesmo campo reforçam-se.
        confidence = Math.min(0.99, headerScore + 0.15);
      }

      if (source === 'content' && contentIsAmbiguous) confidence = Math.min(confidence, 0.74);

      candidates.push({ column, field: field.key, confidence, source });
    }
  });

  candidates.sort((a, b) => b.confidence - a.confidence);

  const bestByColumn = new Map<number, ColumnMatch>();
  const usedFields = new Set<ImportFieldKey>();

  for (const candidate of candidates) {
    if (candidate.confidence < SUGGEST_MAP_THRESHOLD) continue;
    if (bestByColumn.has(candidate.column) || usedFields.has(candidate.field)) continue;
    bestByColumn.set(candidate.column, candidate);
    usedFields.add(candidate.field);
  }

  const mapping: ImportMapping = {};
  const applied: ColumnMatch[] = [];
  const suggestions: ColumnMatch[] = [];

  headers.forEach((_, column) => {
    const match = bestByColumn.get(column);
    if (match && match.confidence >= AUTO_MAP_THRESHOLD) {
      mapping[column] = match.field;
      applied.push(match);
    } else {
      mapping[column] = 'ignore';
      if (match) suggestions.push(match);
    }
  });

  return { mapping, applied, suggestions };
}

/** Mapeamento automático (só associações com confiança suficiente). */
export function autoMapColumns(headers: string[], rows: ImportSourceRow[] = []): ImportMapping {
  return analyzeColumns(headers, rows).mapping;
}

/** Campos obrigatórios que ainda não têm coluna atribuída. */
export function missingRequiredFields(mapping: ImportMapping): ImportFieldDefinition[] {
  const mapped = new Set(Object.values(mapping));
  return REQUIRED_IMPORT_FIELDS.filter((field) => !mapped.has(field.key));
}

/**
 * Converte um valor monetário em número, respeitando o formato:
 * "8.000,00" → 8000, "8,000.00" → 8000, "480.000" → 480000.
 */
export function parseImportMoney(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null;
  if (!value) return null;

  const cleaned = String(value)
    .replace(/[\s\u00a0]/g, '')
    .replace(/(aoa|kz|kwanzas?|usd|\$|€)/gi, '');
  if (!cleaned) return null;

  const negative = /^\(.*\)$/.test(cleaned) || cleaned.startsWith('-');
  const digits = cleaned.replace(/[^\d.,]/g, '');
  if (!digits) return null;

  const lastComma = digits.lastIndexOf(',');
  const lastDot = digits.lastIndexOf('.');
  let normalized: string;

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.';
    const thousandSeparator = decimalSeparator === ',' ? '.' : ',';
    normalized = digits.split(thousandSeparator).join('').replace(decimalSeparator, '.');
  } else if (lastComma >= 0) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(digits)
      ? digits.split(',').join('')
      : digits.replace(',', '.');
  } else if (lastDot >= 0) {
    normalized = /^\d{1,3}(\.\d{3})+$/.test(digits)
      ? digits.split('.').join('')
      : digits;
  } else {
    normalized = digits;
  }

  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  return Math.round(negative ? -amount : amount);
}

const pad = (value: number) => String(value).padStart(2, '0');

const toIsoDate = (year: number, month: number, day: number): string | null => {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
};

/**
 * Aceita AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA, DD.MM.AA, datas por extenso
 * ("12 de Abril de 1992") e o número de série do Excel.
 */
export function parseImportDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    // Serial do Excel (1900): 1 = 1900-01-01; 25569 = 1970-01-01.
    if (value < 1 || value > 80000) return null;
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  const text = String(value).trim();
  if (!text) return null;

  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (iso) return toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const short = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(text);
  if (short) {
    let year = Number(short[3]);
    if (year < 100) year += year > 40 ? 1900 : 2000;
    return toIsoDate(year, Number(short[2]), Number(short[1]));
  }

  const words = /^(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})$/i.exec(
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  );
  if (words) {
    const months = [
      'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
    ];
    const month = months.indexOf(words[2].toLowerCase());
    if (month >= 0) return toIsoDate(Number(words[3]), month + 1, Number(words[1]));
  }

  return null;
}

const ENUM_SYNONYMS: Partial<Record<ImportFieldKey, Record<string, string>>> = {
  gender: { m: 'Masculino', masc: 'Masculino', masculino: 'Masculino', f: 'Feminino', fem: 'Feminino', feminino: 'Feminino', outro: 'Outro', outros: 'Outro' },
  maritalStatus: {
    solteiro: 'Solteiro(a)', solteira: 'Solteiro(a)',
    casado: 'Casado(a)', casada: 'Casado(a)',
    divorciado: 'Divorciado(a)', divorciada: 'Divorciado(a)',
    viuvo: 'Viúvo(a)', viuva: 'Viúvo(a)',
    uniaodefacto: 'União de facto', uniaofacto: 'União de facto',
  },
  contract: {
    efetivo: 'Efetivo', efetiva: 'Efetivo', efetivos: 'Efetivo', contratoefetivo: 'Efetivo',
    contrato: 'Contrato', contratado: 'Contrato', prazocerto: 'Contrato', termo: 'Contrato',
    estagio: 'Estágio', estagiario: 'Estágio', estagiaria: 'Estágio', estagioprofissional: 'Estágio',
  },
  documentType: {
    bi: 'Bilhete de Identidade', bilhete: 'Bilhete de Identidade', bilhetedeidentidade: 'Bilhete de Identidade',
    passaporte: 'Passaporte', cartaoderesidente: 'Cartão de Residente', cartaoresidente: 'Cartão de Residente',
  },
  educationLevel: {
    nenhum: 'Nenhum', nenhuma: 'Nenhum', analfabeto: 'Nenhum',
    primario: 'Ensino Primário', ensinoprimario: 'Ensino Primário', quartaclasse: 'Ensino Primário',
    iciclo: 'I Ciclo', iiciclo: 'II Ciclo',
    medio: 'Ensino Médio', ensinomedio: 'Ensino Médio', secundario: 'Ensino Médio', ensinosecundario: 'Ensino Médio',
    licenciatura: 'Licenciatura', licenciado: 'Licenciatura', licenciada: 'Licenciatura',
    mestrado: 'Mestrado', mestre: 'Mestrado', doutoramento: 'Doutoramento', doutorado: 'Doutoramento', phd: 'Doutoramento',
  },
  professionalSituation: {
    ativo: 'Ativo', activo: 'Ativo', ematividade: 'Ativo',
    suspenso: 'Suspenso', suspensao: 'Suspenso',
    licenca: 'Licença', delincenca: 'Licença',
    cessado: 'Cessado', inativo: 'Cessado', desligado: 'Cessado',
  },
  status: { ativo: 'Ativo', activo: 'Ativo', inativo: 'Inativo', inactivo: 'Inativo', desligado: 'Inativo', cessado: 'Inativo' },
};

const ENUM_VALUES: Partial<Record<ImportFieldKey, readonly string[]>> = {
  gender: GENDERS,
  maritalStatus: MARITAL_STATUSES,
  contract: CONTRACT_TYPES,
  documentType: DOCUMENT_TYPES,
  educationLevel: EDUCATION_LEVELS,
  professionalSituation: PROFESSIONAL_SITUATIONS,
  province: PROVINCES,
  status: ['Ativo', 'Inativo'],
};

/** Devolve o valor canónico do enum ou null quando não há correspondência. */
export function resolveEnum(field: ImportFieldKey, value: string): string | null {
  const values = ENUM_VALUES[field];
  if (!values) return null;

  const key = normalizeKey(value);
  if (!key) return null;

  const direct = values.find((option) => normalizeKey(option) === key);
  if (direct) return direct;

  const synonym = ENUM_SYNONYMS[field]?.[key];
  if (synonym && values.includes(synonym)) return synonym;

  // Correspondência por prefixo ("Ensino Primário (4ª classe)").
  const prefix = values.find((option) => key.startsWith(normalizeKey(option)));
  return prefix ?? null;
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIF_PATTERN = /^[A-Z0-9]{9,14}$/;

const cellText = (value: string | undefined) => (value ?? '').trim();

const cell = (row: ImportSourceRow, mapping: ImportMapping, field: ImportFieldKey): string => {
  const column = Object.keys(mapping).find((key) => mapping[Number(key)] === field);
  if (column === undefined) return '';
  return cellText(row.values[Number(column)]);
};

export interface BuildPreviewOptions {
  rows: ImportSourceRow[];
  mapping: ImportMapping;
  /** E-mails já existentes (comparados em minúsculas). */
  existingEmails: string[];
  knownDepartments: string[];
  knownRoles: string[];
}

/** Aplica o mapeamento, valida cada linha e prepara o rascunho a importar. */
export function buildImportPreview({
  rows,
  mapping,
  existingEmails,
  knownDepartments,
  knownRoles,
}: BuildPreviewOptions): ImportPreview {
  const seenEmails = new Map<string, number>();
  const taken = new Set(existingEmails.map((email) => email.trim().toLowerCase()));
  const departments = new Set(knownDepartments.filter(Boolean));
  const roles = new Set(knownRoles.filter(Boolean));
  const newDepartments: string[] = [];
  const newRoles: string[] = [];

  const today = new Date().toISOString().slice(0, 10);

  const previewRows = rows.map((row) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const readEnum = (field: ImportFieldKey, label: string): string | undefined => {
      const raw = cell(row, mapping, field);
      if (!raw) return undefined;
      const resolved = resolveEnum(field, raw);
      if (!resolved) {
        warnings.push(`"${raw}" não é um ${label} reconhecido; ficou em branco.`);
        return undefined;
      }
      return resolved;
    };

    const readDate = (field: ImportFieldKey, label: string): string | undefined => {
      const raw = cell(row, mapping, field);
      if (!raw) return undefined;
      const parsed = parseImportDate(raw);
      if (!parsed) {
        errors.push(`${label}: "${raw}" não é uma data válida.`);
        return undefined;
      }
      return parsed;
    };

    const name = cell(row, mapping, 'name');
    const email = cell(row, mapping, 'email').toLowerCase();
    const department = cell(row, mapping, 'department');
    const role = cell(row, mapping, 'role');
    const salaryRaw = cell(row, mapping, 'salary');
    const salary = parseImportMoney(salaryRaw);
    const joinDate = readDate('joinDate', 'Data de admissão') ?? '';

    if (name.length < 3) errors.push('Indique o nome completo.');
    if (email) {
      if (!EMAIL_PATTERN.test(email)) {
        errors.push('O e-mail não é válido.');
      } else if (taken.has(email)) {
        errors.push('Já existe um funcionário com este e-mail.');
      } else if (seenEmails.has(email)) {
        errors.push(`E-mail repetido na folha (também na linha ${seenEmails.get(email)}).`);
      }
    }
    // O salário não bloqueia a importação: entra a 0 e fica assinalado para
    // completar na ficha, em vez de travar o lote inteiro.
    const salaryMissing = !salaryRaw || salary === null || salary <= 0;
    if (salaryRaw && salaryMissing) {
      warnings.push('O salário base não foi reconhecido; ficou a 0 e por completar.');
    }

    const nif = cell(row, mapping, 'nif').toUpperCase();
    if (nif && !NIF_PATTERN.test(nif)) {
      warnings.push('O NIF indicado não tem o formato esperado; importado na mesma.');
    }

    const niss = digitsOnly(cell(row, mapping, 'niss'));
    if (cell(row, mapping, 'niss') && (niss.length < 9 || niss.length > 11)) {
      warnings.push('O NISS deve ter 9 a 11 dígitos; ficou em branco.');
    }

    const phone = cell(row, mapping, 'phone');
    const phoneDigits = digitsOnly(phone);
    if (phone && (phoneDigits.length < 9 || phoneDigits.length > 15)) {
      warnings.push('O telefone deve ter 9 a 15 dígitos; ficou em branco.');
    }

    const birthDate = readDate('birthDate', 'Data de nascimento');
    if (birthDate && birthDate > today) errors.push('A data de nascimento não pode ser futura.');

    const documentIssuedAt = readDate('documentIssuedAt', 'Emissão do documento');
    const documentExpiresAt = readDate('documentExpiresAt', 'Validade do documento');
    if (documentIssuedAt && documentExpiresAt && documentExpiresAt <= documentIssuedAt) {
      errors.push('A validade do documento deve ser posterior à emissão.');
    }

    const contractEndDate = readDate('contractEndDate', 'Fim do contrato');
    const professionalSituation = readEnum('professionalSituation', 'situação profissional');
    const contract = (readEnum('contract', 'tipo de contrato') ?? 'Efetivo') as Employee['contract'];
    if (contract !== 'Efetivo' && !contractEndDate) {
      warnings.push('Contrato sem data de fim; pode ser completado mais tarde.');
    }

    const dailyHours = Number(cell(row, mapping, 'dailyHours').replace(',', '.'));
    const weeklyHours = Number(cell(row, mapping, 'weeklyHours').replace(',', '.'));
    const dependents = Number(cell(row, mapping, 'dependents'));

    const ready = errors.length === 0;
    const notes = cell(row, mapping, 'notes');
    const pendingNotes = ready && salaryMissing ? 'Salário base por completar.' : '';

    // Só se anuncia o que vai mesmo ser criado: linhas com erros não entram.
    if (ready && department && !departments.has(department)) {
      departments.add(department);
      newDepartments.push(department);
      warnings.push(`O departamento "${department}" será criado.`);
    }
    if (ready && role && !roles.has(role)) {
      roles.add(role);
      newRoles.push(role);
      warnings.push(`O cargo "${role}" será criado.`);
    }

    if (email && !taken.has(email) && !seenEmails.has(email)) {
      seenEmails.set(email, row.line);
    }

    const draft: ImportEmployeeDraft | null = ready
      ? {
          name,
          email,
          phone: phoneDigits.length >= 9 && phoneDigits.length <= 15 ? phone : '',
          location: '',
          department,
          role,
          salary: salary ?? 0,
          status: (readEnum('status', 'estado') as Employee['status']) ?? 'Ativo',
          joinDate,
          contract,
          notes: [notes, pendingNotes].filter(Boolean).join(' '),
          nif,
          niss: niss.length >= 9 && niss.length <= 11 ? niss : undefined,
          birthDate,
          gender: readEnum('gender', 'género') as Employee['gender'],
          maritalStatus: readEnum('maritalStatus', 'estado civil') as Employee['maritalStatus'],
          nationality: cell(row, mapping, 'nationality') || undefined,
          birthPlace: cell(row, mapping, 'birthPlace') || undefined,
          documentType: readEnum('documentType', 'tipo de documento') as Employee['documentType'],
          documentNumber: cell(row, mapping, 'documentNumber') || undefined,
          documentIssuedAt,
          documentExpiresAt,
          workVisaNumber: cell(row, mapping, 'workVisaNumber') || undefined,
          workVisaExpiresAt: readDate('workVisaExpiresAt', 'Validade do visto'),
          province: readEnum('province', 'província'),
          municipality: cell(row, mapping, 'municipality') || undefined,
          address: cell(row, mapping, 'address') || undefined,
          educationLevel: readEnum('educationLevel', 'nível académico') as Employee['educationLevel'],
          educationCourse: cell(row, mapping, 'educationCourse') || undefined,
          educationInstitution: cell(row, mapping, 'educationInstitution') || undefined,
          educationCompletionYear: cell(row, mapping, 'educationCompletionYear') || undefined,
          profession: cell(row, mapping, 'profession') || undefined,
          professionalCategory: cell(row, mapping, 'professionalCategory') || undefined,
          workCenter: cell(row, mapping, 'workCenter') || undefined,
          professionalSituation: professionalSituation as Employee['professionalSituation'],
          dailyHours: Number.isFinite(dailyHours) && dailyHours > 0 ? dailyHours : undefined,
          weeklyHours: Number.isFinite(weeklyHours) && weeklyHours > 0 ? weeklyHours : undefined,
          contractEndDate,
          emergencyContactName: cell(row, mapping, 'emergencyContactName') || undefined,
          emergencyContactRelation: cell(row, mapping, 'emergencyContactRelation') || undefined,
          emergencyContactPhone: cell(row, mapping, 'emergencyContactPhone') || undefined,
          iban: cell(row, mapping, 'iban').toUpperCase() || undefined,
          dependents: Number.isInteger(dependents) && dependents >= 0 ? dependents : 0,
        }
      : null;

    return {
      line: row.line,
      values: row.values,
      name,
      email,
      department,
      role,
      salary,
      joinDate,
      ready,
      errors,
      warnings,
      draft,
    };
  });

  const readyRows = previewRows.filter((row) => row.ready);

  return {
    rows: previewRows,
    total: previewRows.length,
    ready: readyRows.length,
    withErrors: previewRows.length - readyRows.length,
    withoutSalary: readyRows.filter((row) => (row.draft?.salary ?? 0) <= 0).length,
    newDepartments,
    newRoles,
  };
}

const escapeCsv = (value: string) =>
  /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/**
 * CSV com as linhas que não entraram, mantendo as colunas originais e juntando
 * o motivo. É o ficheiro que o utilizador corrige e volta a importar.
 */
export function buildRejectedRowsCsv(headers: string[], rows: ImportPreviewRow[]): string {
  const rejected = rows.filter((row) => !row.ready);
  const header = [...headers, 'Motivo da rejeição'];
  const lines = rejected.map((row) => [
    ...headers.map((_, index) => row.values[index] ?? ''),
    row.errors.join(' '),
  ]);

  return `\uFEFF${[header, ...lines]
    .map((cells) => cells.map(escapeCsv).join(';'))
    .join('\n')}\n`;
}

/** Modelo CSV para o utilizador descarregar e preencher. */
export function buildImportTemplate(): string {
  const headers = [
    'Nome completo',
    'E-mail',
    'Telefone',
    'Departamento',
    'Cargo',
    'Salário base (AOA)',
    'Data de admissão',
    'NIF',
    'NISS',
    'Data de nascimento',
    'Género',
    'Estado civil',
    'Província',
    'Tipo de contrato',
    'Fim do contrato',
  ];

  const example = [
    'Ana Manuel Domingos',
    'ana.domingos@empresa.com',
    '+244 923 000 111',
    'Operações',
    'Técnica de Logística',
    '750000',
    '2026-01-05',
    '004123456LA041',
    '123456789',
    '1994-06-18',
    'Feminino',
    'Solteiro(a)',
    'Luanda',
    'Efetivo',
    '',
  ];

  return `\uFEFF${headers.map(escapeCsv).join(';')}\n${example.map(escapeCsv).join(';')}\n`;
}
