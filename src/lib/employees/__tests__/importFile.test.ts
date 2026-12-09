import { describe, expect, it } from 'vitest';
import { parseCsv } from '../importFile';

describe('parseCsv', () => {
  it('deteta o ponto e vírgula e remove células vazias', () => {
    const rows = parseCsv('Nome;E-mail\r\nAna;ana@empresa.com\r\n\r\n');
    expect(rows).toEqual([
      ['Nome', 'E-mail'],
      ['Ana', 'ana@empresa.com'],
    ]);
  });

  it('deteta a vírgula quando é o separador dominante', () => {
    const rows = parseCsv('Nome,E-mail\nAna,ana@empresa.com');
    expect(rows[1]).toEqual(['Ana', 'ana@empresa.com']);
  });

  it('respeita aspas, separadores e aspas escapadas', () => {
    const rows = parseCsv('Nome;Cargo\n"Silva, Ana";"Técnica ""Sénior"""');
    expect(rows[1]).toEqual(['Silva, Ana', 'Técnica "Sénior"']);
  });

  it('ignora o BOM inicial', () => {
    const rows = parseCsv('\uFEFFNome;E-mail\nAna;ana@empresa.com');
    expect(rows[0][0]).toBe('Nome');
  });
});
