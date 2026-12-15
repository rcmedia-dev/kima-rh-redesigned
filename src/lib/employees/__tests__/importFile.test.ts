import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  parseCsv,
  parseImportText,
  readImportFile,
  repairEmptyInlineStrings,
} from '../importFile';

/** Bytes como o Excel em Windows grava um CSV «ANSI» (Windows-1252). */
const ansi = (text: string) =>
  Uint8Array.from([...text].map((char) => char.charCodeAt(0)));

const toBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

const workbookWith = (sheetXml: string): ArrayBuffer =>
  toBuffer(zipSync({ 'xl/worksheets/sheet1.xml': strToU8(sheetXml) }));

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

describe('repairEmptyInlineStrings', () => {
  it('remove o tipo das células inline vazias e mantém as preenchidas', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet><sheetData><row r="6">
<c r="AD6" s="9" t="inlineStr"></c>
<c r="AE6" t="inlineStr"><is><t>Ana</t></is></c>
<c r="AF6" t="inlineStr"/>
</row></sheetData></worksheet>`;

    const repaired = repairEmptyInlineStrings(workbookWith(xml));
    expect(repaired).not.toBeNull();

    const entries = unzipSync(new Uint8Array(repaired!));
    const output = strFromU8(entries['xl/worksheets/sheet1.xml']);

    expect(output).toContain('<c r="AD6" s="9"/>');
    expect(output).toContain('<c r="AF6"/>');
    expect(output).toContain('<c r="AE6" t="inlineStr"><is><t>Ana</t></is></c>');
  });

  it('devolve null quando o livro já está correto', () => {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Nome</t></is></c></row></sheetData></worksheet>';

    expect(repairEmptyInlineStrings(workbookWith(xml))).toBeNull();
  });
});

describe('readImportFile', () => {
  it('lê um CSV normal', async () => {
    const file = new File(['Nome;E-mail\nAna;ana@empresa.com\n'], 'folha.csv');
    const sheet = await readImportFile(file);

    expect(sheet.headers).toEqual(['Nome', 'E-mail']);
    expect(sheet.rows[0].values[0]).toBe('Ana');
  });

  it('lê CSV «ANSI» do Excel sem estragar acentos', async () => {
    const file = new File(
      [ansi('Nome;E-mail\nJoão;joao@empresa.com\n')],
      'folha-ansi.csv'
    );
    const sheet = await readImportFile(file);

    expect(sheet.rows[0].values[0]).toBe('João');
  });

  it('aceita células coladas do Excel separadas por tabulação', () => {
    const sheet = parseImportText(
      'Nome completo\tE-mail\nAna Manuel\tana@empresa.com\n'
    );

    expect(sheet.headers).toEqual(['Nome completo', 'E-mail']);
    expect(sheet.rows[0].values).toEqual(['Ana Manuel', 'ana@empresa.com']);
    expect(sheet.sheetName).toBe('Células coladas');
  });

  it('orienta a conversão de um .xls antigo', async () => {
    const file = new File(['qualquer'], 'antigo.xls');

    await expect(readImportFile(file)).rejects.toThrow(/Guardar como/);
  });

  it('explica que um .xlsx renomeado não é válido', async () => {
    const file = new File(['Nome;E-mail\nAna;ana@empresa.com'], 'folha.xlsx');

    await expect(readImportFile(file)).rejects.toMatchObject({ name: 'ImportFileError' });
    await expect(readImportFile(file)).rejects.toThrow(/não é um \.xlsx válido/);
  });

  it('deteta um ficheiro vazio', async () => {
    const file = new File([], 'vazia.xlsx');

    await expect(readImportFile(file)).rejects.toThrow(/vazio/);
  });

  it('reconhece um .xlsx protegido por palavra-passe (OLE)', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const file = new File([ole], 'protegida.xlsx');

    await expect(readImportFile(file)).rejects.toThrow(/palavra-passe/);
  });
});
