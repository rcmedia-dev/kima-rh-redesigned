/**
 * Memória dos mapeamentos de colunas do importador de funcionários.
 *
 * O RH reutiliza a mesma folha todos os meses. Guardar o mapeamento por
 * assinatura de cabeçalhos faz com que a segunda importação seja só escolher o
 * ficheiro e confirmar, em vez de repetir a associação coluna a coluna.
 */

import { normalizeKey, type ImportField, type ImportMapping } from './importRows';

const STORAGE_KEY = 'kima.import.funcionarios.mapeamentos.v1';
const MAX_PROFILES = 20;
/** Menos do que isto não vale a pena memorizar (ex.: só "Nome"). */
const MIN_MAPPED_FIELDS = 2;

interface SavedProfile {
  /** Cabeçalhos normalizados, pela ordem original. */
  headers: string[];
  /** Campo associado a cada posição (`'ignore'` quando não interessa). */
  fields: ImportField[];
  savedAt: string;
}

const normalizeHeaders = (headers: string[]): string[] =>
  headers.map((header) => normalizeKey(header ?? ''));

export const mappingSignature = (headers: string[]): string =>
  normalizeHeaders(headers).join('|');

const readProfiles = (): SavedProfile[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedProfile =>
        Boolean(item) &&
        Array.isArray((item as SavedProfile).headers) &&
        Array.isArray((item as SavedProfile).fields)
    );
  } catch {
    return [];
  }
};

const writeProfiles = (profiles: SavedProfile[]) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles.slice(0, MAX_PROFILES)));
  } catch {
    // Sem localStorage (modo privado, quota cheia): a memória é só uma ajuda.
  }
};

/** Mapeamento memorizado para esta estrutura de cabeçalhos, se existir. */
export function loadSavedMapping(headers: string[]): ImportMapping | null {
  const signature = mappingSignature(headers);
  if (!signature) return null;

  const profile = readProfiles().find(
    (item) => item.headers.join('|') === signature && item.fields.length === headers.length
  );
  if (!profile) return null;

  const mapping: ImportMapping = {};
  profile.fields.forEach((field, column) => {
    mapping[column] = field ?? 'ignore';
  });
  return mapping;
}

/** Guarda (ou atualiza) o mapeamento desta estrutura de colunas. */
export function saveMapping(headers: string[], mapping: ImportMapping): void {
  const mappedFields = Object.values(mapping).filter((field) => field !== 'ignore').length;
  if (mappedFields < MIN_MAPPED_FIELDS) return;

  const signature = mappingSignature(headers);
  if (!signature) return;

  const fields: ImportField[] = headers.map((_, column) => mapping[column] ?? 'ignore');
  const profile: SavedProfile = {
    headers: normalizeHeaders(headers),
    fields,
    savedAt: new Date().toISOString(),
  };

  const rest = readProfiles().filter((item) => item.headers.join('|') !== signature);
  writeProfiles([profile, ...rest]);
}

/** Esquece o mapeamento desta estrutura de colunas. */
export function forgetSavedMapping(headers: string[]): void {
  const signature = mappingSignature(headers);
  if (!signature) return;
  writeProfiles(readProfiles().filter((item) => item.headers.join('|') !== signature));
}
