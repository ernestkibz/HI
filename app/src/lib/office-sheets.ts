/** Spreadsheet workbook helpers (CSV, XLSX, ODS) for HI Office Sheets. */
import { parseCSV, toCSV } from './csv.ts';
import type { SheetData, WorkbookData } from './spreadsheet/model.ts';
import { parseCellAddress } from './spreadsheet/model.ts';
import { readXlsx, writeXlsx, WorkbookFormatError } from './spreadsheet/xlsx-io.ts';
import { readOds, writeOds } from './spreadsheet/ods-io.ts';

export type { SheetData, WorkbookData } from './spreadsheet/model.ts';
export { WorkbookFormatError } from './spreadsheet/xlsx-io.ts';

export type SheetFormat = WorkbookData['format'];

const MAX_ROWS = 50000;
const MAX_COLS = 1000;

function normalizeRows(rows: string[][]): string[][] {
  return rows.slice(0, MAX_ROWS).map((row) => row.slice(0, MAX_COLS).map((cell) => (cell == null ? '' : String(cell))));
}

export function extOf(path: string): string {
  const name = path.split('/').pop() || path;
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

/** Read a workbook in CSV/TSV, XLSX or ODS format into the HI workbook model. */
export async function readWorkbookFromBytes(path: string, bytes: Uint8Array, text?: string): Promise<WorkbookData> {
  const ext = extOf(path);
  if (ext === 'csv' || ext === 'tsv') {
    const raw = text ?? new TextDecoder().decode(bytes);
    if (raw.length > 50 * 1024 * 1024) throw new WorkbookFormatError('CSV file exceeds the 50 MB import limit');
    const rows = ext === 'tsv' ? raw.split(/\r?\n/).map((line) => line.split('\t')) : parseCSV(raw);
    return {
      sheets: [{ name: 'Sheet1', rows: normalizeRows(rows.length ? rows : [['']]) }],
      format: 'csv',
      definedNames: [],
      activeSheet: 0,
    };
  }
  if (ext === 'xlsx') {
    try {
      return await readXlsx(bytes);
    } catch (err) {
      if (err instanceof WorkbookFormatError) throw err;
      throw new WorkbookFormatError(`Malformed XLSX: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (ext === 'ods') {
    try {
      return await readOds(bytes);
    } catch (err) {
      if (err instanceof WorkbookFormatError) throw err;
      throw new WorkbookFormatError(`Malformed ODS: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (ext === 'xls') throw new WorkbookFormatError('Legacy .xls is not supported. Convert to .xlsx, .ods or .csv.');
  throw new WorkbookFormatError(`Unsupported workbook format: .${ext}. Use .csv, .xlsx or .ods.`);
}

/** Write a HI workbook model to CSV, XLSX or ODS bytes. */
export async function writeWorkbookBytes(workbook: WorkbookData, format: SheetFormat): Promise<Uint8Array> {
  if (format === 'csv') {
    return new TextEncoder().encode(toCSV(workbook.sheets[0]?.rows || [['']]));
  }
  if (format === 'ods') return writeOds(workbook);
  return writeXlsx(workbook);
}

/** Export a single sheet as CSV text for clipboard/download use. */
export function sheetToCsv(sheet: SheetData): string {
  return toCSV(sheet.rows);
}

/** Convenience helper for formula-bar evaluation in the UI. */
export function cellAt(rows: string[][], ref: string): string {
  const addr = parseCellAddress(ref);
  if (!addr) return '';
  return rows[addr.r]?.[addr.c] ?? '';
}
