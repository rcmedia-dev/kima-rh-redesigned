/**
 * Importador de funcionários — normalização e validação das linhas.
 *
 * O nome completo é obrigatório. Para contacto, basta um dos dois:
 * e-mail válido ou telefone angolano válido. Todos os outros campos são
 * opcionais e, quando presentes, são normalizados para os valores
 * canónicos do Kima RH.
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
  | 'location'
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
  /** `tabela`: aparece na lista de funcionários. `ficha`: só na ficha (caracterização). */
  group: 'tabela' | 'ficha';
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
  /** Nome da aba lida (quando o ficheiro tem mais do que uma). */
  sheetName?: string;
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
  /** A linha corresponde a um funcionário que já existe (mesmo e-mail). */
  existing: boolean;
  /** A linha entra no lote (criação ou atualização, conforme o modo). */
  ready: boolean;
  errors: string[];
  warnings: string[];
  /** Dados completos para criar um funcionário novo. */
  draft: ImportEmployeeDraft | null;
  /**
   * Apenas os campos preenchidos na folha, para atualizar um funcionário
   * existente sem apagar o que já está na ficha.
   */
  patch: Partial<ImportEmployeeDraft> | null;
}

/** O que fazer quando o e-mail da folha já pertence a um funcionário. */
export type ImportDuplicateMode = 'skip' | 'update';

export interface ImportPreview {
  rows: ImportPreviewRow[];
  total: number;
  ready: number;
  /** Linhas que vão atualizar funcionários existentes (modo `update`). */
  updates: number;
  /** Linhas ignoradas por já existirem (modo `skip`). */
  skipped: number;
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
    group: 'tabela',
    aliases: ['nome', 'nomecompleto', 'nomesecompletos', 'nomedocolaborador', 'colaborador', 'funcionario', 'nomefuncionario', 'employee', 'fullname', 'name'],
  },
  { key: 'email', label: 'E-mail', group: 'tabela', aliases: ['email', 'e-mail', 'emailprofissional', 'correioeletronico', 'correio', 'mail', 'emailcorporativo'] },
  { key: 'department', label: 'Departamento', group: 'tabela', aliases: ['departamento', 'sector', 'setor', 'department', 'area', 'direcao'] },
  { key: 'role', label: 'Cargo', group: 'tabela', aliases: ['cargo', 'funcao', 'position', 'jobtitle', 'cargofuncao'] },
  { key: 'salary', label: 'Salário base (AOA)', group: 'tabela', aliases: ['salariobase', 'salario', 'salariobaseaoa', 'salariobasekoa', 'salariomensal', 'remuneracao', 'remuneracaobase', 'vencimento', 'ordenado', 'salary', 'salariobruto'] },
  { key: 'joinDate', label: 'Data de admissão', group: 'tabela', aliases: ['datadeadmissao', 'admissao', 'datadeentrada', 'entrada', 'datainicio', 'iniciocontrato', 'joindate', 'hiredate'] },
  { key: 'phone', label: 'Telefone', group: 'tabela', aliases: ['telefone', 'telemovel', 'contacto', 'contactotelefonico', 'telefonecontacto', 'phone', 'mobile', 'celular'] },
  { key: 'status', label: 'Estado', group: 'tabela', aliases: ['estado', 'status', 'situacaofuncionario'] },
  { key: 'location', label: 'Localização', group: 'ficha', aliases: ['localizacao', 'cidadeepais', 'localdetrabalho', 'residencia', 'cidade'] },
  { key: 'nif', label: 'NIF', group: 'ficha', aliases: ['nif', 'nuif', 'numerodeidentificacaofiscal', 'numerofiscal', 'contribuinte', 'taxid'] },
  { key: 'niss', label: 'NISS (INSS)', group: 'ficha', aliases: ['niss', 'inss', 'numerodesegurancasocial', 'numerobeneficiario', 'segurancasocial'] },
  { key: 'birthDate', label: 'Data de nascimento', group: 'ficha', aliases: ['datadenascimento', 'nascimento', 'datanascimento', 'birthdate'] },
  { key: 'gender', label: 'Género', group: 'ficha', aliases: ['genero', 'sexo', 'gender'] },
  { key: 'maritalStatus', label: 'Estado civil', group: 'ficha', aliases: ['estadocivil', 'maritalstatus'] },
  { key: 'nationality', label: 'Nacionalidade', group: 'ficha', aliases: ['nacionalidade', 'nationality', 'pais'] },
  { key: 'birthPlace', label: 'Naturalidade', group: 'ficha', aliases: ['naturalidade', 'localdenascimento', 'birthplace'] },
  { key: 'documentType', label: 'Tipo de documento', group: 'ficha', aliases: ['tipodedocumento', 'tipodocumento', 'documento', 'tipodoc'] },
  { key: 'documentNumber', label: 'N.º do documento', group: 'ficha', aliases: ['numerododocumento', 'numerodocumento', 'ndocumento', 'numerobi', 'bi', 'passaporte'] },
  { key: 'documentIssuedAt', label: 'Emissão do documento', group: 'ficha', aliases: ['datadeemissao', 'emissao', 'dataemissao', 'emissaodocumento'] },
  { key: 'documentExpiresAt', label: 'Validade do documento', group: 'ficha', aliases: ['datadevalidade', 'validade', 'datavalidade', 'expira', 'expiracao'] },
  { key: 'workVisaNumber', label: 'N.º do visto de trabalho', group: 'ficha', aliases: ['vistodetrabalho', 'numerodovisto', 'visto'] },
  { key: 'workVisaExpiresAt', label: 'Validade do visto', group: 'ficha', aliases: ['validadedovisto', 'datavalidadevisto'] },
  { key: 'province', label: 'Província', group: 'ficha', aliases: ['provincia', 'provinciaderesidencia'] },
  { key: 'municipality', label: 'Município', group: 'ficha', aliases: ['municipio', 'cidade', 'concelho'] },
  { key: 'address', label: 'Morada', group: 'ficha', aliases: ['morada', 'endereco', 'enderecocompleto', 'rua', 'address'] },
  { key: 'educationLevel', label: 'Nível académico', group: 'ficha', aliases: ['nivelacademico', 'habilitacoes', 'habilitacoesliterarias', 'escolaridade', 'formacao'] },
  { key: 'educationCourse', label: 'Curso / área', group: 'ficha', aliases: ['curso', 'cursoarea', 'areaformacao', 'formacaoarea'] },
  { key: 'educationInstitution', label: 'Instituição de ensino', group: 'ficha', aliases: ['instituicao', 'instituicaodeensino', 'escola', 'universidade'] },
  { key: 'educationCompletionYear', label: 'Ano de conclusão', group: 'ficha', aliases: ['anodeconclusao', 'conclusao', 'anoformacao'] },
  { key: 'profession', label: 'Profissão', group: 'ficha', aliases: ['profissao', 'occupation', 'profession'] },
  { key: 'professionalCategory', label: 'Categoria profissional', group: 'ficha', aliases: ['categoria', 'categoriaprofissional', 'grau'] },
  { key: 'workCenter', label: 'Centro de trabalho', group: 'ficha', aliases: ['centrodetrabalho', 'localdetrabalho', 'unidade', 'estabelecimento', 'delegacao'] },
  { key: 'professionalSituation', label: 'Situação profissional', group: 'ficha', aliases: ['situacaoprofissional', 'situacao', 'vinculo'] },
  { key: 'contract', label: 'Tipo de contrato', group: 'ficha', aliases: ['tipodecontrato', 'contrato', 'regime', 'vinculocontratual'] },
  { key: 'contractEndDate', label: 'Fim do contrato', group: 'ficha', aliases: ['fimdocontrato', 'terminodocontrato', 'datadefim', 'fimcontrato'] },
  { key: 'dailyHours', label: 'Horas diárias', group: 'ficha', aliases: ['horasdiarias', 'horadiaria', 'cargahorariadiaria'] },
  { key: 'weeklyHours', label: 'Horas semanais', group: 'ficha', aliases: ['horassemanais', 'horasemanal', 'cargahorariasemanal'] },
  { key: 'emergencyContactName', label: 'Contacto de emergência', group: 'ficha', aliases: ['contactodeemergencia', 'nomecontactoemergencia', 'contactoemergencianome'] },
  { key: 'emergencyContactRelation', label: 'Parentesco do contacto', group: 'ficha', aliases: ['parentesco', 'grauparentesco'] },
  { key: 'emergencyContactPhone', label: 'Telefone de emergência', group: 'ficha', aliases: ['telefoneemergencia', 'telefonecontactoemergencia', 'telemovelemergencia'] },
  { key: 'iban', label: 'IBAN', group: 'ficha', aliases: ['iban', 'numerodeconta', 'contabancaria', 'conta'] },
  { key: 'dependents', label: 'Dependentes', group: 'ficha', aliases: ['dependentes', 'numerodedependentes', 'agregadofamiliar'] },
  { key: 'notes', label: 'Observações', group: 'ficha', aliases: ['observacoes', 'notas', 'comentarios', 'obs'] },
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

/** Número de colunas de uma linha reconhecidas como campo conhecido. */
const rowHeaderMatches = (row: string[]): number =>
  row.reduce(
    (total, cell) => total + (ALIAS_LOOKUP.has(normalizeKey(cell ?? '')) ? 1 : 0),
    0
  );

/** Deteta a linha de cabeçalho: a que tiver mais colunas reconhecidas. */
export function findHeaderRow(rows: string[][]): number {
  let bestIndex = -1;
  let bestMatches = 0;
  const limit = Math.min(rows.length, 15);

  for (let index = 0; index < limit; index += 1) {
    const matches = rowHeaderMatches(rows[index]);
    if (matches > bestMatches) {
      bestMatches = matches;
      bestIndex = index;
    }
  }

  return bestMatches > 0 ? bestIndex : 0;
}

/**
 * Quantas colunas reconhecidas tem a melhor linha da folha. Serve para escolher
 * a folha certa num livro do Excel com várias abas (capa, resumo, dados...).
 */
export function headerMatchScore(rows: string[][]): number {
  const limit = Math.min(rows.length, 15);
  let best = 0;

  for (let index = 0; index < limit; index += 1) {
    best = Math.max(best, rowHeaderMatches(rows[index]));
  }

  return best;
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

/**
 * Procura um nome já existente que corresponda ao valor da folha.
 *
 * A folha do RH escreve quase sempre o mesmo departamento de forma ligeiramente
 * diferente ("Operações" / "Operacoes" / "Operação"). Sem isto, cada importação
 * criava departamentos e cargos duplicados.
 */
export function matchKnownName(value: string, known: string[]): string | null {
  const key = normalizeKey(value);
  if (!key) return null;

  const exact = known.find((item) => normalizeKey(item) === key);
  if (exact) return exact;

  let best: { name: string; score: number } | null = null;

  for (const item of known) {
    const other = normalizeKey(item);
    if (!other) continue;

    // "Operacoes" ⊂ "Operacoes Luanda" — só a partir de 5 letras para não
    // confundir "RH" com "RH e Administração".
    const shorter = other.length <= key.length ? other : key;
    const longer = shorter === other ? key : other;
    let score = 0;
    if (shorter.length >= 5 && longer.includes(shorter)) score = 0.92;
    else score = similarity(key, other) * 0.95;

    if (score >= 0.9 && (!best || score > best.score)) best = { name: item, score };
  }

  return best?.name ?? null;
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIF_PATTERN = /^[A-Z0-9]{9,14}$/;

/** Telefone angolano válido: 9 dígitos a começar por 9, com ou sem +244. */
const isValidAngolanPhoneValue = (value: string): boolean => {
  const digits = digitsOnly(value);
  const national = digits.startsWith('244') && digits.length === 12 ? digits.slice(3) : digits;
  return /^9\d{8}$/.test(national);
};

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
  /** O que fazer quando o e-mail já pertence a um funcionário. */
  duplicateMode?: ImportDuplicateMode;
}

/** Aplica o mapeamento, valida cada linha e prepara o rascunho a importar. */
export function buildImportPreview({
  rows,
  mapping,
  existingEmails,
  knownDepartments,
  knownRoles,
  duplicateMode = 'skip',
}: BuildPreviewOptions): ImportPreview {
  const seenEmails = new Map<string, number>();
  const taken = new Set(
    existingEmails.map((email) => email.trim().toLowerCase()).filter(Boolean)
  );
  const departmentNames = knownDepartments.filter(Boolean);
  const roleNames = knownRoles.filter(Boolean);
  const departments = new Set(departmentNames);
  const roles = new Set(roleNames);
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
        warnings.push(`O valor de ${label} (${raw}) não é conhecido. Ficou em branco; pode completar mais tarde na ficha.`);
        return undefined;
      }
      return resolved;
    };

    const readDate = (field: ImportFieldKey, label: string): string | undefined => {
      const raw = cell(row, mapping, field);
      if (!raw) return undefined;
      const parsed = parseImportDate(raw);
      if (!parsed) {
        errors.push(`${label} inválida: por favor escreva a data como dia/mês/ano (ex.: 05/01/2026). Valor na folha: ${raw}.`);
        return undefined;
      }
      return parsed;
    };

    const name = cell(row, mapping, 'name');
    const email = cell(row, mapping, 'email').toLowerCase();
    const rawDepartment = cell(row, mapping, 'department');
    const rawRole = cell(row, mapping, 'role');

    // Aproveita o departamento/cargo já existente mesmo com acentos, maiúsculas
    // ou pequenas diferenças, para não criar duplicados a cada importação.
    const matchedDepartment = rawDepartment
      ? matchKnownName(rawDepartment, departmentNames)
      : null;
    const matchedRole = rawRole ? matchKnownName(rawRole, roleNames) : null;
    const department = matchedDepartment ?? rawDepartment;
    const role = matchedRole ?? rawRole;

    if (matchedDepartment && matchedDepartment !== rawDepartment) {
      warnings.push(
        `"${rawDepartment}" corresponde ao departamento existente "${matchedDepartment}".`
      );
    }
    if (matchedRole && matchedRole !== rawRole) {
      warnings.push(`"${rawRole}" corresponde ao cargo existente "${matchedRole}".`);
    }

    const salaryRaw = cell(row, mapping, 'salary');
    const salary = parseImportMoney(salaryRaw);
    const joinDate = readDate('joinDate', 'Data de admissão') ?? '';

    if (name.length < 3) errors.push('Falta o nome completo. Escreva o nome da pessoa na coluna do nome.');

    const exists = Boolean(email) && taken.has(email);
    if (email) {
      if (!EMAIL_PATTERN.test(email)) {
        errors.push('O e-mail tem um erro. Escreva um e-mail completo, por exemplo nome@empresa.com.');
      } else if (seenEmails.has(email)) {
        errors.push(`O mesmo e-mail aparece também na linha ${seenEmails.get(email)}. Apague uma das duas linhas ou corrija um dos e-mails.`);
      } else if (exists) {
        warnings.push(
          duplicateMode === 'update'
            ? 'Esta pessoa já existe. Os dados desta folha vão atualizar a ficha dela.'
            : 'Esta pessoa já existe (mesmo e-mail). A linha será ignorada. Ative «Atualizar fichas» se quiser atualizar.'
        );
      }
    }

    // O salário não bloqueia a importação: entra a 0 e fica assinalado para
    // completar na ficha, em vez de travar o lote inteiro.
    const salaryMissing = !salaryRaw || salary === null || salary <= 0;
    if (salaryRaw && salaryMissing) {
      warnings.push('O salário não foi lido. A pessoa entra sem salário e fica «Por completar» — pode preencher depois.');
    }

    const nif = cell(row, mapping, 'nif').toUpperCase();
    if (nif && !NIF_PATTERN.test(nif)) {
      warnings.push('O NIF parece ter um erro de formato. Mesmo assim, foi guardado. Confira quando puder.');
    }

    const niss = digitsOnly(cell(row, mapping, 'niss'));
    if (cell(row, mapping, 'niss') && (niss.length < 9 || niss.length > 11)) {
      warnings.push('O NISS deve ter 9 a 11 números. Como estava fora disso, ficou em branco.');
    }

    const phone = cell(row, mapping, 'phone');
    const phoneDigits = digitsOnly(phone);
    if (phone && (phoneDigits.length < 9 || phoneDigits.length > 15)) {
      warnings.push('O telefone tem números a mais ou a menos. A pessoa entra, mas o telefone ficou em branco.');
    }

    const emailValid = EMAIL_PATTERN.test(email);
    const phoneValid = isValidAngolanPhoneValue(phone);
    if (!emailValid && !phoneValid) {
      errors.push('Falta contacto válido. Escreva um e-mail válido ou um telefone angolano válido (9 números a começar por 9, ex.: +244 923 000 111).');
    }

    const birthDate = readDate('birthDate', 'Data de nascimento');
    if (birthDate && birthDate > today) errors.push('A data de nascimento está no futuro. Confira o ano.');

    const documentIssuedAt = readDate('documentIssuedAt', 'Emissão do documento');
    const documentExpiresAt = readDate('documentExpiresAt', 'Validade do documento');
    if (documentIssuedAt && documentExpiresAt && documentExpiresAt <= documentIssuedAt) {
      errors.push('A validade do documento vem antes da emissão. Confira as duas datas.');
    }

    const contractEndDate = readDate('contractEndDate', 'Fim do contrato');
    const professionalSituation = readEnum('professionalSituation', 'situação profissional');
    const contractValue = readEnum('contract', 'tipo de contrato');
    const contract = (contractValue ?? 'Efetivo') as Employee['contract'];
    if (contract !== 'Efetivo' && !contractEndDate) {
      warnings.push('Este contrato precisa de data de fim. Pode preencher depois, na ficha.');
    }

    const status = readEnum('status', 'estado') as Employee['status'] | undefined;
    const gender = readEnum('gender', 'género') as Employee['gender'] | undefined;
    const maritalStatus = readEnum('maritalStatus', 'estado civil') as Employee['maritalStatus'] | undefined;
    const documentType = readEnum('documentType', 'tipo de documento') as Employee['documentType'] | undefined;
    const province = readEnum('province', 'província');
    const educationLevel = readEnum('educationLevel', 'nível académico') as Employee['educationLevel'] | undefined;

    const dailyHours = Number(cell(row, mapping, 'dailyHours').replace(',', '.'));
    const weeklyHours = Number(cell(row, mapping, 'weeklyHours').replace(',', '.'));
    const dependents = Number(cell(row, mapping, 'dependents'));

    const ready = errors.length === 0 && (!exists || duplicateMode === 'update');
    const notes = cell(row, mapping, 'notes');
    const pendingNotes = ready && !exists && salaryMissing ? 'Salário base por completar.' : '';

    // Só se anuncia o que vai mesmo ser criado: linhas com erros não entram e
    // uma atualização não cria departamentos/cargos novos.
    if (ready && !exists && department && !departments.has(department)) {
      departments.add(department);
      newDepartments.push(department);
      warnings.push(`O departamento "${department}" será criado.`);
    }
    if (ready && !exists && role && !roles.has(role)) {
      roles.add(role);
      newRoles.push(role);
      warnings.push(`O cargo "${role}" será criado.`);
    }

    if (email && !seenEmails.has(email)) {
      seenEmails.set(email, row.line);
    }

    // Só os campos que vêm preenchidos na folha: numa atualização, o que não
    // está na folha mantém o valor que já está na ficha.
    const patch: Partial<ImportEmployeeDraft> = {};
    const put = <K extends keyof ImportEmployeeDraft>(
      key: K,
      value: ImportEmployeeDraft[K] | undefined
    ) => {
      if (value === undefined || value === null) return;
      if (typeof value === 'string' && value.trim() === '') return;
      if (key === 'salary' && !(typeof value === 'number' && value > 0)) return;
      patch[key] = value;
    };

    const validPhone = isValidAngolanPhoneValue(phone) || (phoneDigits.length >= 9 && phoneDigits.length <= 15 && emailValid);

    put('name', name);
    put('email', email);
    put('phone', validPhone ? phone : undefined);
    put('location', cell(row, mapping, 'location') || undefined);
    put('department', department);
    put('role', role);
    put('salary', salary ?? undefined);
    put('status', status);
    put('joinDate', joinDate || undefined);
    put('contract', contractValue ? contract : undefined);
    put('nif', nif || undefined);
    put('niss', niss.length >= 9 && niss.length <= 11 ? niss : undefined);
    put('birthDate', birthDate);
    put('gender', gender);
    put('maritalStatus', maritalStatus);
    put('nationality', cell(row, mapping, 'nationality') || undefined);
    put('birthPlace', cell(row, mapping, 'birthPlace') || undefined);
    put('documentType', documentType);
    put('documentNumber', cell(row, mapping, 'documentNumber') || undefined);
    put('documentIssuedAt', documentIssuedAt);
    put('documentExpiresAt', documentExpiresAt);
    put('workVisaNumber', cell(row, mapping, 'workVisaNumber') || undefined);
    put('workVisaExpiresAt', readDate('workVisaExpiresAt', 'Validade do visto'));
    put('province', province);
    put('municipality', cell(row, mapping, 'municipality') || undefined);
    put('address', cell(row, mapping, 'address') || undefined);
    put('educationLevel', educationLevel);
    put('educationCourse', cell(row, mapping, 'educationCourse') || undefined);
    put('educationInstitution', cell(row, mapping, 'educationInstitution') || undefined);
    put('educationCompletionYear', cell(row, mapping, 'educationCompletionYear') || undefined);
    put('profession', cell(row, mapping, 'profession') || undefined);
    put('professionalCategory', cell(row, mapping, 'professionalCategory') || undefined);
    put('workCenter', cell(row, mapping, 'workCenter') || undefined);
    put(
      'professionalSituation',
      professionalSituation as Employee['professionalSituation'] | undefined
    );
    put('dailyHours', Number.isFinite(dailyHours) && dailyHours > 0 ? dailyHours : undefined);
    put('weeklyHours', Number.isFinite(weeklyHours) && weeklyHours > 0 ? weeklyHours : undefined);
    put('contractEndDate', contractEndDate);
    put('emergencyContactName', cell(row, mapping, 'emergencyContactName') || undefined);
    put('emergencyContactRelation', cell(row, mapping, 'emergencyContactRelation') || undefined);
    put('emergencyContactPhone', cell(row, mapping, 'emergencyContactPhone') || undefined);
    put('iban', cell(row, mapping, 'iban').toUpperCase() || undefined);
    put(
      'dependents',
      Number.isInteger(dependents) && dependents >= 0 ? dependents : undefined
    );
    put('notes', [notes, pendingNotes].filter(Boolean).join(' ') || undefined);

    // Valores base para criar; o patch não os pode deixar em falta.
    const base: ImportEmployeeDraft = {
      name,
      email,
      phone: validPhone ? phone : '',
      location: cell(row, mapping, 'location'),
      department,
      role,
      salary: salary ?? 0,
      status: status ?? 'Ativo',
      joinDate,
      contract,
      notes: [notes, pendingNotes].filter(Boolean).join(' '),
      dependents: 0,
      nif,
    };

    const draft: ImportEmployeeDraft | null =
      ready && !exists
        ? {
            ...base,
            ...patch,
            // Reforço dos obrigatórios: o spread de um `Partial` faz o
            // TypeScript tratá-los como possivelmente undefined.
            name,
            email,
            phone: base.phone,
            location: base.location,
            department,
            role,
            salary: base.salary,
            status: base.status,
            joinDate,
            contract,
            notes: base.notes,
            nif,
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
      existing: exists,
      ready,
      errors,
      warnings,
      draft,
      patch: ready && exists ? patch : null,
    };
  });

  const readyRows = previewRows.filter((row) => row.ready);

  return {
    rows: previewRows,
    total: previewRows.length,
    ready: readyRows.length,
    updates: readyRows.filter((row) => row.existing).length,
    skipped: previewRows.filter((row) => row.existing && !row.ready).length,
    withErrors: previewRows.filter((row) => row.errors.length > 0).length,
    withoutSalary: readyRows.filter((row) => !row.existing && (row.draft?.salary ?? 0) <= 0)
      .length,
    newDepartments,
    newRoles,
  };
}

const escapeCsv = (value: string) =>
  /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/**
 * Linhas com erro em formato tabela (texto), prontas para Excel. Inclui a
 * linha original e o que corrigir. Devolve cabeçalhos + linhas.
 */
export function buildRejectedRowsTable(
  headers: string[],
  rows: ImportPreviewRow[]
): { headers: string[]; lines: string[][] } {
  const rejected = rows.filter((row) => row.errors.length > 0);
  return {
    headers: ['Linha', ...headers, 'O que corrigir'],
    lines: rejected.map((row) => [
      String(row.line),
      ...headers.map((_, index) => row.values[index] ?? ''),
      row.errors.join(' '),
    ]),
  };
}

/**
 * CSV com as linhas que não entraram, mantendo as colunas originais e juntando
 * o motivo. É o ficheiro que o utilizador corrige e volta a importar.
 */
export function buildRejectedRowsCsv(headers: string[], rows: ImportPreviewRow[]): string {
  // Só as linhas com erros: as ignoradas por já existirem não precisam de
  // correção nenhuma no Excel.
  const table = buildRejectedRowsTable(headers, rows);

  return `\uFEFF${[table.headers, ...table.lines]
    .map((cells) => cells.map(escapeCsv).join(';'))
    .join('\n')}\n`;
}

/**
 * Cabeçalhos do modelo — partilhados pelo CSV e pelo Excel (.xlsx).
 *
 * Os campos essenciais vêm primeiro (vão para a tabela/lista). Os restantes
 * vêm depois e são guardados na ficha do funcionário (mapa de caracterização).
 */
export const IMPORT_TEMPLATE_HEADERS = [
  'Nome completo',
  'E-mail',
  'Telefone',
  'Departamento',
  'Cargo',
  'Salário base (AOA)',
  'Data de admissão',
  'Estado',
  'NIF',
  'NISS',
  'Data de nascimento',
  'Género',
  'Estado civil',
  'Nacionalidade',
  'Naturalidade',
  'Tipo de documento',
  'N.º do documento',
  'Emissão do documento',
  'Validade do documento',
  'N.º do visto de trabalho',
  'Validade do visto',
  'Província',
  'Município',
  'Morada',
  'Localização',
  'Nível académico',
  'Curso / área',
  'Instituição de ensino',
  'Ano de conclusão',
  'Profissão',
  'Categoria profissional',
  'Centro de trabalho',
  'Situação profissional',
  'Tipo de contrato',
  'Fim do contrato',
  'Horas diárias',
  'Horas semanais',
  'Contacto de emergência',
  'Parentesco do contacto',
  'Telefone de emergência',
  'IBAN',
  'Dependentes',
  'Observações',
] as const;

/** Linha de exemplo do modelo (os dados são fictícios). */
export const IMPORT_TEMPLATE_EXAMPLE = [
  'Ana Manuel Domingos',
  'ana.domingos@empresa.com',
  '+244 923 000 111',
  'Operações',
  'Técnica de Logística',
  '750000',
  '05/01/2026',
  'Ativo',
  '004123456LA041',
  '123456789',
  '18/06/1994',
  'Feminino',
  'Solteiro(a)',
  'Angolana',
  'Luanda',
  'Bilhete de Identidade',
  '004123456LA041',
  '10/06/2018',
  '10/06/2028',
  '',
  '',
  'Luanda',
  'Luanda',
  'Rua da Liberdade, 12, Ingombota',
  'Luanda, Angola',
  'Licenciatura',
  'Engenharia Informática',
  'Universidade Agostinho Neto',
  '2015',
  'Engenheira de Software',
  'Técnico Superior',
  'Sede - Luanda',
  'Ativo',
  'Efetivo',
  '',
  '8',
  '40',
  'Marta Silva',
  'Cônjuge',
  '+244 923 000 222',
  'AO06000600000123456789101',
  '0',
  '',
] as const;

/** Modelo CSV para o utilizador descarregar e preencher. */
export function buildImportTemplate(): string {
  const headers = [...IMPORT_TEMPLATE_HEADERS];
  const example = [...IMPORT_TEMPLATE_EXAMPLE];

  return `\uFEFF${headers.map(escapeCsv).join(';')}\n${example.map(escapeCsv).join(';')}\n`;
}
