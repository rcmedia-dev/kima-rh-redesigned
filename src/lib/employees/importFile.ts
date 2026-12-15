/**
 * Leitura dos ficheiros aceites pelo importador de funcionários.
 *
 * - `.csv`: leitor próprio (deteta `;`, `,` ou tabulação e respeita aspas).
 * - `.xlsx`: `read-excel-file`, que devolve as células já tipadas.
 *
 * `.xls` (formato antigo) não é suportado; pedimos ao utilizador que converta.
 */

import readXlsxFile, { readSheetNames } from 'read-excel-file';
import { zipSync, strFromU8, strToU8, unzipSync } from 'fflate';
import { findHeaderRow, headerMatchScore, type ParsedSheet } from './importRows';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 5000;

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportFileError';
  }
}

/**
 * Reconhece o erro por nome e não só por `instanceof`: com HMR/duplicação de
 * módulos a classe pode deixar de ser a mesma e a mensagem específica perdia-se.
 */
export const isImportFileError = (error: unknown): error is ImportFileError =>
  error instanceof ImportFileError ||
  (error instanceof Error && error.name === 'ImportFileError');

/** Divide uma linha CSV respeitando aspas duplas e aspas escapadas (""). */
const splitCsvLine = (line: string, delimiter: string): string[] => {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  cells.push(current.trim());
  return cells;
};

const detectDelimiter = (line: string) => {
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;

  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char in counts) counts[char] += 1;
  }

  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0
    ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]
    : ';';
};

/** Divide o texto CSV em linhas e células, ignorando linhas vazias. */
export function parseCsv(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, '');
  const lines = content.split(/\r\n|\n|\r/);

  const first = lines.find((line) => line.trim() !== '');
  const delimiter = first ? detectDelimiter(first) : ';';

  return lines
    .map((line) => splitCsvLine(line, delimiter))
    .filter((cells) => cells.some((value) => value.trim() !== ''));
}

/**
 * Decodifica texto de ficheiro.
 *
 * O Excel em Windows exporta CSV em ANSI (Windows-1252) sempre que o utilizador
 * usa «CSV (separado por vírgulas)»; ler isso como UTF-8 transformava "João" em
 * "JoÃ£o" e estragava também os cabeçalhos usados no mapeamento. Tentamos UTF-8
 * estrito e só caímos para Windows-1252 quando o ficheiro não é UTF-8 válido.
 */
export function decodeTextFile(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(bytes);
    } catch {
      return new TextDecoder().decode(bytes);
    }
  }
}

const dateToIso = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const cellToString = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return dateToIso(value);
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') {
    // Datas mexidas em bruto (sem formato) chegam como serial do Excel.
    return String(value);
  }
  return String(value).trim();
};

/** Lê os bytes do ficheiro sem depender de `File.prototype.arrayBuffer`. */
async function readFileBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new ImportFileError('Não foi possível ler o ficheiro.'));
    reader.readAsArrayBuffer(file);
  });
}

const ZIP_SIGNATURE = [0x50, 0x4b]; // "PK"

const shortDetail = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 120 ? `${message.slice(0, 120)}…` : message;
};

/**
 * Células de texto vazio no formato inline: `<c r="A1" t="inlineStr"></c>`.
 * Alguns exportadores escrevem-nas assim e o `read-excel-file` 5.x rejeita-as.
 */
const EMPTY_INLINE_CELL =
  /<c\b([^>]*?)\s+t=("|')inlineStr\2([^>]*?)(?:\/>|>(?:\s*<is\s*\/>|\s*<is>\s*<\/is>)?\s*<\/c>)/g;

/**
 * Remove o tipo às células de texto vazio (passam a célula vazia normal) e
 * volta a comprimir o livro. Devolve `null` quando não há nada a reparar.
 */
export function repairEmptyInlineStrings(buffer: ArrayBuffer): ArrayBuffer | null {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(buffer));
  } catch {
    return null;
  }

  let changed = false;
  for (const name of Object.keys(entries)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) continue;
    const xml = strFromU8(entries[name]);
    const repaired = xml.replace(EMPTY_INLINE_CELL, '<c$1$3/>');
    if (repaired !== xml) {
      entries[name] = strToU8(repaired);
      changed = true;
    }
  }

  if (!changed) return null;

  const zipped = zipSync(entries);
  return zipped.buffer.slice(
    zipped.byteOffset,
    zipped.byteOffset + zipped.byteLength
  ) as ArrayBuffer;
}

interface ParsedGrid {
  grid: string[][];
  sheetName?: string;
}

async function parseSpreadsheet(file: File): Promise<ParsedGrid> {
  const name = file.name.toLowerCase();
  const extension = name.slice(name.lastIndexOf('.'));

  if (extension === '.xls' || extension === '.xlsm') {
    throw new ImportFileError(
      'O formato .xls (Excel 97-2003) já não é suportado. No Excel, use «Ficheiro» → «Guardar como» → «Pasta de trabalho do Excel (.xlsx)» e volte a importar.'
    );
  }

  if (extension === '.csv' || extension === '.txt' || file.type.includes('text')) {
    const text = decodeTextFile(await readFileBytes(file));
    return { grid: parseCsv(text) };
  }

  if (extension !== '.xlsx') {
    throw new ImportFileError('Formato não suportado. Use um ficheiro .xlsx ou .csv.');
  }

  // Passamos os bytes (e não o File) porque é o formato mais estável entre
  // WebViews: evita depender de `instanceof File` dentro da biblioteca.
  const buffer = await readFileBytes(file);

  if (buffer.byteLength === 0) {
    throw new ImportFileError(
      'O ficheiro está vazio (0 bytes). Copie-o para o computador e tente novamente.'
    );
  }

  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  const startsWith = (...signature: number[]) =>
    signature.every((byte, index) => head[index] === byte);

  if (!startsWith(...ZIP_SIGNATURE)) {
    // Um .xlsx é sempre um ZIP. A assinatura permite dizer o que é na verdade.
    if (startsWith(0xd0, 0xcf, 0x11, 0xe0)) {
      throw new ImportFileError(
        'O ficheiro está protegido por palavra-passe (ou é um .xls antigo renomeado). Remova a proteção no Excel e guarde novamente como .xlsx.'
      );
    }
    if (startsWith(0x3c)) {
      throw new ImportFileError(
        'O ficheiro é HTML/XML renomeado para .xlsx. Abra-o no Excel e use «Guardar como» → Pasta de trabalho do Excel (.xlsx).'
      );
    }
    throw new ImportFileError(
      'O ficheiro não é um .xlsx válido (veio como .xls, CSV ou HTML renomeado). Abra-o no Excel e use «Guardar como» → Pasta de trabalho do Excel (.xlsx).'
    );
  }

  /** Lê uma folha e, se o leitor falhar, tenta reparar células inline vazias. */
  const readSheet = async (sheet?: string): Promise<string[][]> => {
    const options = sheet ? { sheet } : undefined;
    try {
      const rows = await readXlsxFile(buffer, options);
      return rows.map((row) => row.map(cellToString));
    } catch (error) {
      const repaired = repairEmptyInlineStrings(buffer);
      if (!repaired) throw error;
      const rows = await readXlsxFile(repaired, options);
      return rows.map((row) => row.map(cellToString));
    }
  };

  // Um livro do RH tem muitas vezes capa, resumo ou histórico antes da aba com
  // os colaboradores. Escolhemos a aba com mais cabeçalhos reconhecidos em vez
  // de assumir a primeira.
  let sheetNames: string[] = [];
  try {
    sheetNames = await readSheetNames(buffer);
  } catch {
    sheetNames = [];
  }

  if (sheetNames.length > 1) {
    let best: { grid: string[][]; sheetName: string; score: number; rows: number } | null = null;

    for (const sheetName of sheetNames) {
      try {
        const grid = await readSheet(sheetName);
        const score = headerMatchScore(grid);
        if (!best || score > best.score || (score === best.score && grid.length > best.rows)) {
          best = { grid, sheetName, score, rows: grid.length };
        }
      } catch {
        // Folha protegida ou com formato inesperado: tenta as restantes.
      }
    }

    // Só escolhe outra aba quando há indício claro; sem isso, mantém a primeira.
    if (best && best.score >= 2) return { grid: best.grid, sheetName: best.sheetName };
  }

  try {
    const grid = await readSheet();
    return { grid, sheetName: sheetNames[0] };
  } catch (error) {
    throw new ImportFileError(
      `Não foi possível interpretar o .xlsx. Confirme que não está protegido por palavra-passe ou corrompido. (${shortDetail(
        error
      )})`
    );
  }
}

/** Índice original de cada linha e deteção do cabeçalho, comum a ficheiro e colagem. */
function toParsedSheet(grid: string[][], sheetName?: string): ParsedSheet {
  // Guardamos o índice original de cada linha para que as mensagens de erro
  // apontem para a linha certa da folha, mesmo com linhas vazias pelo meio.
  const indexed = grid
    .map((values, index) => ({ values, index }))
    .filter((entry) => entry.values.some((cell) => cell.trim() !== ''));

  if (indexed.length < 2) {
    throw new ImportFileError('A folha está vazia ou só tem o cabeçalho.');
  }

  const headerPosition = findHeaderRow(indexed.map((entry) => entry.values));
  const header = indexed[headerPosition];
  const dataRows = indexed.slice(headerPosition + 1, headerPosition + 1 + MAX_ROWS);

  return {
    headers: header.values.map((value) => value.trim()),
    headerIndex: header.index,
    rows: dataRows.map((entry) => ({
      line: entry.index + 1,
      values: entry.values,
    })),
    sheetName,
  };
}

/** Converte texto colado do Excel (ou um CSV) em folha pronta a mapear. */
export function parseImportText(text: string): ParsedSheet {
  if (!text.trim()) throw new ImportFileError('Cole primeiro as células do Excel.');
  return toParsedSheet(parseCsv(text), 'Células coladas');
}

/**
 * Lê o ficheiro, encontra a linha de cabeçalho e devolve as linhas de dados
 * com o número de linha original (para mensagens de erro).
 */
export async function readImportFile(file: File): Promise<ParsedSheet> {
  if (file.size > MAX_FILE_BYTES) {
    throw new ImportFileError('O ficheiro é demasiado grande (máximo 10 MB).');
  }

  let parsed: ParsedGrid;
  try {
    parsed = await parseSpreadsheet(file);
  } catch (error) {
    if (isImportFileError(error)) throw error;
    throw new ImportFileError(
      `Não foi possível ler o ficheiro. Confirme que é um .xlsx ou .csv válido. (${shortDetail(
        error
      )})`
    );
  }

  return toParsedSheet(parsed.grid, parsed.sheetName);
}
