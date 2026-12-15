/**
 * Modelo de importação em Excel (.xlsx).
 *
 * O CSV era o formato mais rápido de gerar, mas o RH vive no Excel: um modelo
 * com as abas «Funcionários», «Instruções» e «Listas» evita a dança de abrir o
 * ficheiro, converter formatos e adivinhar os valores aceites.
 */

import writeExcelFile from 'write-excel-file/browser';
import type { CellObject, Row, Sheet, SheetData } from 'write-excel-file/browser';
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  GENDERS,
  MARITAL_STATUSES,
  PROVINCES,
} from '../../mockData';
import { saveBlob } from '../excel';
import { IMPORT_TEMPLATE_EXAMPLE, IMPORT_TEMPLATE_HEADERS, buildRejectedRowsTable, type ImportPreviewRow } from './importRows';

export interface ImportTemplateOptions {
  departments: string[];
  roles: string[];
}

const BRAND = '#6750A4';
const HEADER_FILL = '#6750A4';

const headerCell = (value: string) => ({
  value,
  fontWeight: 'bold' as const,
  textColor: '#FFFFFF',
  backgroundColor: HEADER_FILL,
  align: 'left' as const,
  alignVertical: 'center' as const,
  height: 24,
  wrap: true,
});

const COLUMN_WIDTHS = Array.from({ length: 43 }, () => 18);
COLUMN_WIDTHS[0] = 32;
COLUMN_WIDTHS[1] = 30;

/** Colunas além da 8.ª vão para a ficha do funcionário, não para a tabela. */
const FICHA_START_INDEX = 8;

const EMPLOYEE_HEADER: Row =
  IMPORT_TEMPLATE_HEADERS.map((header, index) =>
    index < FICHA_START_INDEX
      ? headerCell(header)
      : {
          ...headerCell(header),
          backgroundColor: '#EDE9F5',
          textColor: '#4F3890',
        }
  );


/** Linha de exemplo: o utilizador substitui-a pelos dados reais. */
const EXAMPLE_ROW: Row = IMPORT_TEMPLATE_EXAMPLE.map((value, index) =>
  index === 5 ? { value: 750000, type: Number, format: '#,##0' } : { value }
);

const text = (value: string, extra: Partial<CellObject> = {}): CellObject => ({
  value,
  ...extra,
});

const INSTRUCTIONS: SheetData = [
  [text('Modelo de importação de funcionários', { fontWeight: 'bold', fontSize: 16, textColor: BRAND })],
  [text('Kima RH', { textColor: '#6B7280' })],
  [],
  [text('Como usar', { fontWeight: 'bold', fontSize: 12 })],
  [text('1. Preencha a aba «Funcionários». Só o nome completo é obrigatório; as restantes colunas podem ficar vazias.')],
  [text('2. Pode manter as suas próprias colunas. O Kima reconhece cabeçalhos como Nome, NIF, Vencimento, Admissão, Telemóvel, etc.')],
  [text('3. Datas no formato DD/MM/AAAA. Salário apenas com números (ex.: 750000), sem símbolos nem espaços.')],
  [text('4. Os valores aceites para género, estado civil, contrato, província e nível académico estão na aba «Listas».')],
  [text('5. Pode apagar a linha de exemplo e colar os seus dados a partir da linha 2, sem mexer no cabeçalho.')],
  [text('6. Ao importar, o Kima lembra-se do mapeamento destas colunas para as próximas importações.')],
  [text('7. Funcionários com e-mail já existente podem ser ignorados ou atualizados: escolhe na pré-visualização.')],
  [],
  [text('Importante', { fontWeight: 'bold', fontSize: 12 })],
  [text('• Não junte duas linhas na mesma célula e não use células unidas no cabeçalho.')],
  [text('• Se a folha tiver várias abas, o Kima escolhe a que tiver mais cabeçalhos reconhecidos.')],
  [text('• O ficheiro tem de ser .xlsx. Se tiver um .xls antigo, guarde primeiro como «Pasta de trabalho do Excel (.xlsx)».')],
];

const listColumn = (title: string, values: readonly string[]): Row[] => {
  const rows: Row[] = [[headerCell(title)]];
  values.forEach((value) => rows.push([{ value }]));
  return rows;
};

const buildLists = ({ departments, roles }: ImportTemplateOptions): SheetData => {
  const columns = [
    listColumn('Tipo de contrato', CONTRACT_TYPES),
    listColumn('Género', GENDERS),
    listColumn('Estado civil', MARITAL_STATUSES),
    listColumn('Nível académico', EDUCATION_LEVELS),
    listColumn('Província', PROVINCES),
    listColumn('Tipo de documento', DOCUMENT_TYPES),
    listColumn('Departamentos existentes', departments),
    listColumn('Cargos existentes', roles),
  ];

  const height = Math.max(...columns.map((column) => column.length));
  const rows: SheetData = [];

  for (let index = 0; index < height; index += 1) {
    const row: Row = [];
    columns.forEach((column) => {
      const cell = column[index]?.[0];
      row.push(cell ?? null);
    });
    rows.push(row);
  }

  return rows;
};

/** Gera o modelo .xlsx e pede ao utilizador onde guardar. */
export async function downloadImportTemplate(
  options: ImportTemplateOptions
): Promise<boolean> {
  const employeesSheet: Sheet<Blob> = {
    data: [EMPLOYEE_HEADER, EXAMPLE_ROW],
    sheet: 'Funcionários',
    stickyRowsCount: 1,
    columns: COLUMN_WIDTHS.map((width) => ({ width })),
  };

  const instructionsSheet: Sheet<Blob> = {
    data: INSTRUCTIONS,
    sheet: 'Instruções',
    columns: [{ width: 110 }],
  };

  const hasOrgLists = options.departments.length > 0 || options.roles.length > 0;
  const listsSheet: Sheet<Blob> = {
    data: buildLists(options),
    sheet: hasOrgLists ? 'Listas' : 'Valores aceites',
    columns: Array.from({ length: 8 }, () => ({ width: 28 })),
  };

  const blob = await writeExcelFile([employeesSheet, instructionsSheet, listsSheet]).toBlob();

  return saveBlob('kima-modelo-funcionarios.xlsx', blob);
}

/**
 * Gera o Excel com as linhas que falharam, para corrigir e reimportar.
 * Usa `saveBlob`: no desktop abre o diálogo nativo (a ligação `<a download>`
 * não descarrega ficheiros na WebView Tauri); na web descarrega normalmente.
 * Devolve false se o utilizador cancelar o diálogo de guardar.
 */
export async function downloadRejectedRowsExcel(
  headers: string[],
  rows: ImportPreviewRow[]
): Promise<boolean> {
  const table = buildRejectedRowsTable(headers, rows);
  const headerRow: Row = table.headers.map((h) => headerCell(h));
  const dataRows: Row[] = table.lines.map((line) => line.map((value) => ({ value })));
  const sheet: Sheet<Blob> = {
    data: [headerRow, ...dataRows],
    sheet: 'Com erro',
    stickyRowsCount: 1,
    columns: table.headers.map((_h, i) => ({ width: i === table.headers.length - 1 ? 60 : 20 })),
  };
  const blob = await writeExcelFile([sheet]).toBlob();
  return saveBlob('kima-linhas-com-erro.xlsx', blob);
}
