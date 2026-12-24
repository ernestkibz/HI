/** Spreadsheet workbook helpers (CSV, XLSX, ODS) for HI Office Sheets. */
import { parseCSV, toCSV } from './csv';

export interface SheetData {
  name: string;
  rows: string[][];
}

export interface WorkbookData {
  sheets: SheetData[];
  /** Original file format; CSV stays single-sheet. */
  format: 'csv' | 'xlsx' | 'ods';
}

const MAX_ROWS = 5000;
const MAX_COLS = 200;

function normalizeRows(rows: string[][]): string[][] {
  return rows.slice(0, MAX_ROWS).map((row) => row.slice(0, MAX_COLS).map((cell) => (cell == null ? '' : String(cell))));
}

export function extOf(path: string): string {
  const name = path.split('/').pop() || path;
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export async function readWorkbookFromBytes(path: string, bytes: Uint8Array, text?: string): Promise<WorkbookData> {
  const ext = extOf(path);
  if (ext === 'csv' || ext === 'tsv') {
    const raw = text ?? new TextDecoder().decode(bytes);
    const rows = ext === 'tsv' ? raw.split(/\r?\n/).map((line) => line.split('\t')) : parseCSV(raw);
    return { sheets: [{ name: 'Sheet1', rows: normalizeRows(rows.length ? rows : [['']]) }], format: 'csv' };
  }
  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(bytes, { type: 'array' });
    const sheets: SheetData[] = wb.SheetNames.slice(0, 12).map((name) => {
      const ws = wb.Sheets[name];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true }) as unknown as unknown[][];
      return { name, rows: normalizeRows(rows.map((row) => row.map((cell) => (cell == null ? '' : String(cell))))) };
    });
    return { sheets: sheets.length ? sheets : [{ name: 'Sheet1', rows: [['']] }], format: ext === 'ods' ? 'ods' : 'xlsx' };
  }
  throw new Error(`Unsupported workbook format: .${ext}. Use .csv, .xlsx or .ods.`);
}

export async function writeWorkbookBytes(workbook: WorkbookData, format: 'csv' | 'xlsx' | 'ods'): Promise<Uint8Array> {
  if (format === 'csv') {
    return new TextEncoder().encode(toCSV(workbook.sheets[0]?.rows || [['']]));
  }
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const sheet of workbook.sheets) {
    const rows = sheet.rows.length ? sheet.rows : [['']];
    const ws: Record<string, unknown> = {};
    let maxC = 0;
    rows.forEach((row, r) => {
      maxC = Math.max(maxC, row.length);
      row.forEach((raw, c) => {
        const addr = XLSX.utils.encode_cell({ r, c });
        if (raw.startsWith('=')) {
          ws[addr] = { t: 'n', f: raw.slice(1) };
        } else if (raw === '') {
          // Leave blank cells empty.
        } else {
          ws[addr] = { t: 's', v: raw };
        }
      });
    });
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: Math.max(0, maxC - 1) } });
    XLSX.utils.book_append_sheet(wb, ws as never, sheet.name.slice(0, 31) || 'Sheet');
  }
  const out = XLSX.write(wb, { bookType: format, type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/** Export a single sheet as CSV text for clipboard/download use. */
export function sheetToCsv(sheet: SheetData): string {
  return toCSV(sheet.rows);
}

export type SheetFormat = WorkbookData['format'];
