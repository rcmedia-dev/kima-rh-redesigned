import * as XLSX from 'xlsx';
import type { PunchDay, PunchEmployee, PunchFile } from './types';

/** Converte um valor de data do Excel/folha para AAAA-MM-DD. */
export function normDate(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'number') {
    const code = XLSX.SSF.parse_date_code(value);
    if (code) {
      return `${code.y}-${String(code.m).padStart(2, '0')}-${String(code.d).padStart(2, '0')}`;
    }
  }
  const text = String(value).trim();
  let match = text.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  match = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (match) return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return null;
}

/** Lê uma célula do relógio: "08:02 17:05" (pode ter várias linhas). */
export function parsePunchCell(value: unknown): PunchDay | null {
  if (value == null) return null;
  const first = String(value).split('\n')[0].trim();
  if (!first) return null;
  const parts = first.split(/\s+/);
  const isTime = (token: string | undefined) => !!token && /^\d{1,2}:\d{2}$/.test(token);
  const tin = isTime(parts[0]) ? parts[0].padStart(5, '0') : null;
  const tout = isTime(parts[1]) ? parts[1].padStart(5, '0') : null;
  if (!tin && !tout) return null;
  return { in: tin, out: tout };
}

/** Converte uma folha já lida para o formato da importação. */
export function parsePunchWorkbook(workbook: XLSX.WorkBook, fileName: string): PunchFile {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('O ficheiro não tem folhas.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });

  let headerIndex = -1;
  for (let index = 0; index < rows.length; index += 1) {
    const cells = rows[index].map((cell) => String(cell).trim().toLowerCase());
    const hasId = cells.some((cell) => cell === 'employee id' || cell === 'employeeid');
    const hasName = cells.some((cell) => cell === 'name');
    if (hasId && hasName) {
      headerIndex = index;
      break;
    }
  }
  if (headerIndex < 0) {
    throw new Error('Não encontrei as colunas "Employee ID" e "Name".');
  }

  const header = rows[headerIndex];
  let idCol = -1;
  let nameCol = -1;
  const dateCols: Array<{ idx: number; date: string }> = [];
  header.forEach((cell, index) => {
    const text = String(cell).trim().toLowerCase();
    if (text === 'employee id' || text === 'employeeid') {
      idCol = index;
      return;
    }
    if (text === 'name') {
      nameCol = index;
      return;
    }
    const date = normDate(cell);
    if (date) dateCols.push({ idx: index, date });
  });
  dateCols.sort((a, b) => a.date.localeCompare(b.date));

  if (idCol < 0 || nameCol < 0 || dateCols.length === 0) {
    throw new Error('Faltam colunas de ID, Nome ou datas.');
  }

  const dates = dateCols.map((col) => col.date);
  const employees: PunchEmployee[] = [];

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index];
    const id = String(row[idCol] ?? '').trim();
    const name = String(row[nameCol] ?? '').trim();
    if (!id && !name) continue;
    if (/^employee id$/i.test(id)) continue;

    const days: Record<string, PunchDay> = {};
    dateCols.forEach((col) => {
      const parsed = parsePunchCell(row[col.idx]);
      if (parsed) days[col.date] = parsed;
    });
    employees.push({ id: id || '—', name: name || 'Sem nome', days });
  }

  if (employees.length === 0) {
    throw new Error('Não encontrei pessoas por baixo do cabeçalho.');
  }

  return { fileName, dates, employees };
}

/** Lê um ficheiro .xls ou .xlsx (ArrayBuffer) do relógio de ponto. */
export function parsePunchFile(data: ArrayBuffer, fileName: string): PunchFile {
  const workbook = XLSX.read(data, { type: 'array' });
  return parsePunchWorkbook(workbook, fileName);
}
