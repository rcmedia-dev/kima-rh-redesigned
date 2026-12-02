export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
}

const escapeCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * Exporta CSV compatível com Excel em português (separador `;`, BOM UTF-8).
 * Gera o ficheiro no browser; não depende de backend.
 */
export function exportCsv<T>(filename: string, rows: T[], columns: CsvColumn<T>[]) {
  const header = columns.map((column) => escapeCell(column.header)).join(';');
  const lines = rows.map((row) =>
    columns.map((column) => escapeCell(column.value(row))).join(';')
  );
  const content = `\uFEFF${[header, ...lines].join('\r\n')}`;

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Nome de ficheiro com data: `kima-folha-2026-11-27.csv`. */
export function csvFilename(prefix: string): string {
  return `kima-${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;
}
