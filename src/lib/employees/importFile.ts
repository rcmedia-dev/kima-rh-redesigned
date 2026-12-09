/**
 * Leitura dos ficheiros aceites pelo importador de funcionários.
 *
 * - `.csv`: leitor próprio (deteta `;`, `,` ou tabulação e respeita aspas).
 * - `.xlsx`: `read-excel-file`, que devolve as células já tipadas.
 *
 * `.xls` (formato antigo) não é suportado; pedimos ao utilizador que converta.
 */

import readXlsxFile from 'read-excel-file';
import { findHeaderRow, type ParsedSheet } from './importRows';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 5000;

export class ImportFileError extends Error {}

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

async function parseSpreadsheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  const extension = name.slice(name.lastIndexOf('.'));

  if (extension === '.xls' || extension === '.xlsm') {
    throw new ImportFileError(
      'O formato .xls não é suportado. Abra o ficheiro no Excel e guarde como .xlsx ou .csv.'
    );
  }

  if (extension === '.csv' || extension === '.txt' || file.type.includes('text')) {
    return parseCsv(await file.text());
  }

  if (extension !== '.xlsx') {
    throw new ImportFileError('Formato não suportado. Use um ficheiro .xlsx ou .csv.');
  }

  const rows = await readXlsxFile(file);
  return rows.map((row) => row.map(cellToString));
}

/**
 * Lê o ficheiro, encontra a linha de cabeçalho e devolve as linhas de dados
 * com o número de linha original (para mensagens de erro).
 */
export async function readImportFile(file: File): Promise<ParsedSheet> {
  if (file.size > MAX_FILE_BYTES) {
    throw new ImportFileError('O ficheiro é demasiado grande (máximo 10 MB).');
  }

  let grid: string[][];
  try {
    grid = await parseSpreadsheet(file);
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw new ImportFileError(
      'Não foi possível ler o ficheiro. Confirme que é um .xlsx ou .csv válido.'
    );
  }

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
  };
}
