import writeExcelFile from 'write-excel-file/browser';
import type { Row, SheetData } from 'write-excel-file/browser';
import { isDesktop } from './db/client';

export interface ExcelColumn<T> {
  header: string;
  width?: number;
  format?: string;
  value: (row: T) => string | number | null | undefined;
}

interface ExportExcelOptions<T> {
  filename: string;
  sheetName: string;
  rows: T[];
  columns: ExcelColumn<T>[];
}

export async function saveBlob(filename: string, blob: Blob): Promise<boolean> {
  if (isDesktop()) {
    const [{ save }, { invoke }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/api/core'),
    ]);

    const path = await save({
      defaultPath: filename,
      filters: [{ name: 'Excel', extensions: ['xlsx'] }],
    });
    if (!path) return false;

    const target = path.toLowerCase().endsWith('.xlsx') ? path : `${path}.xlsx`;
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    await invoke('write_file', { path: target, data: bytes });
    return true;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

export async function exportExcel<T>({
  filename,
  sheetName,
  rows,
  columns,
}: ExportExcelOptions<T>): Promise<boolean> {
  const header: Row = columns.map((column) => ({
    value: column.header,
    fontWeight: 'bold',
    textColor: '#FFFFFF',
    backgroundColor: '#6750A4',
    align: 'left',
    alignVertical: 'center',
    height: 22,
  }));

  const dataRows: Row[] = rows.map((row) =>
    columns.map((column) => {
      const value = column.value(row);
      if (typeof value === 'number' && Number.isFinite(value)) {
        return {
          value,
          type: Number,
          format: column.format ?? '#,##0.00',
          align: 'right',
        };
      }
      return { value: value ?? '' };
    })
  );

  const sheetData: SheetData = [header, ...dataRows];
  const blob = await writeExcelFile(sheetData, {
    sheet: sheetName,
    stickyRowsCount: 1,
    columns: columns.map((column) => ({ width: column.width })),
  }).toBlob();

  return saveBlob(filename, blob);
}
