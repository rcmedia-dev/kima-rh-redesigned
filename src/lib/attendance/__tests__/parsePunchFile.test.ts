import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { parsePunchWorkbook } from '../parsePunchFile';

const sampleFile = resolve(process.cwd(), 'docs/records-attendance/05AttendanceRecord ASSINUIDADE RC-GP.xls');

describe('parsePunchWorkbook', () => {
  it('lê o ficheiro de exemplo com 19 dias e 29 pessoas', () => {
    const buffer = readFileSync(sampleFile);
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const parsed = parsePunchWorkbook(workbook, 'exemplo.xls');

    expect(parsed.dates).toHaveLength(19);
    expect(parsed.dates[0]).toBe('2026-10-01');
    expect(parsed.dates[18]).toBe('2026-10-27');
    expect(parsed.employees).toHaveLength(29);

    const candido = parsed.employees.find((employee) => employee.name.includes('CÂNDIDO'));
    expect(candido).toBeDefined();
    expect(candido?.days['2026-10-01']).toEqual({ in: '08:15', out: '17:33' });
  });

  it('dá erro quando faltam as colunas obrigatórias', () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Nome', 'Data'], ['Ana', '2026-10-01']]);
    XLSX.utils.book_append_sheet(workbook, sheet, 'Folha');
    expect(() => parsePunchWorkbook(workbook, 'errado.xls')).toThrow(
      'Não encontrei as colunas "Employee ID" e "Name".'
    );
  });
});
