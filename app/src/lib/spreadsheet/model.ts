/**
 * HI-owned spreadsheet workbook model (OF-11..OF-17).
 * Pure TypeScript: no DOM dependency, so it runs in the renderer and in Node tests.
 */

export interface BorderSide {
  style: 'thin' | 'medium' | 'thick' | 'dashed' | 'dotted' | 'double' | 'hair';
  color?: string;
}

export interface CellFormat {
  numFmt?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  fill?: string;
  hAlign?: 'left' | 'center' | 'right' | 'justify';
  vAlign?: 'top' | 'center' | 'bottom';
  wrapText?: boolean;
  shrinkToFit?: boolean;
  textDirection?: 'ltr' | 'rtl';
  borders?: {
    top?: BorderSide;
    right?: BorderSide;
    bottom?: BorderSide;
    left?: BorderSide;
    diagonal?: BorderSide;
  };
}

export type ConditionalRuleType =
  | 'greaterThan'
  | 'lessThan'
  | 'between'
  | 'equalTo'
  | 'notEqual'
  | 'textContains'
  | 'dateOccurring'
  | 'duplicate'
  | 'unique'
  | 'top10'
  | 'bottom10'
  | 'aboveAverage'
  | 'belowAverage'
  | 'dataBar'
  | 'colorScale'
  | 'iconSet'
  | 'formula';

export interface ConditionalFormatRule {
  id: string;
  range: string;
  type: ConditionalRuleType;
  /** Comparison value (number or text) or formula for type=formula. */
  value1?: string;
  value2?: string;
  operator?: string;
  text?: string;
  topN?: number;
  color?: string;
  fill?: string;
  textColor?: string;
  style?: Partial<CellFormat>;
  dataBar?: { color: string; gradient?: boolean; showValue?: boolean };
  colorScale?: { colors: string[] };
  iconSet?: { set: '3Arrows' | '3TrafficLights' | '4Rating' | '5Rating' | '3Symbols'; showValue?: boolean };
  stopIfTrue?: boolean;
  priority: number;
}

export type ValidationType = 'whole' | 'decimal' | 'list' | 'date' | 'time' | 'textLength' | 'custom';
export type ValidationOperator =
  | 'between'
  | 'notBetween'
  | 'equal'
  | 'notEqual'
  | 'greaterThan'
  | 'lessThan'
  | 'greaterThanOrEqual'
  | 'lessThanOrEqual';

export interface DataValidation {
  id: string;
  range: string;
  type: ValidationType;
  operator?: ValidationOperator;
  formula1?: string;
  formula2?: string;
  allowBlank?: boolean;
  showErrorMessage?: boolean;
  errorStyle?: 'stop' | 'warning' | 'information';
  errorTitle?: string;
  errorMessage?: string;
  showInputMessage?: boolean;
  promptTitle?: string;
  promptMessage?: string;
}

export interface TableColumn {
  id: string;
  name: string;
}

export interface SpreadsheetTable {
  id: string;
  name: string;
  sheet: string;
  range: string;
  columns: TableColumn[];
  headerRow: boolean;
  totalsRow: boolean;
  bandedRows: boolean;
  filterButton: boolean;
  totalsRowFunctions?: Record<string, string>;
}

export type ChartType =
  | 'column'
  | 'bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'doughnut'
  | 'scatter'
  | 'radar'
  | 'combo';

export type TrendlineType = 'linear' | 'exponential' | 'polynomial' | 'power' | 'logarithmic' | 'movingAverage';

export interface ChartSeries {
  name: string;
  categories?: string;
  valuesRange: string;
  type?: 'column' | 'bar' | 'line' | 'area' | 'scatter' | 'pie';
  axis?: 'primary' | 'secondary';
  color?: string;
  marker?: boolean;
  dataLabels?: boolean;
  trendline?: { type: TrendlineType; order?: number; period?: number };
}

export interface ChartSpec {
  id: string;
  name: string;
  sheet: string;
  anchor: string;
  type: ChartType;
  stacked?: boolean;
  percentStacked?: boolean;
  title?: string;
  xAxisTitle?: string;
  yAxisTitle?: string;
  legend?: 'right' | 'bottom' | 'top' | 'left' | 'none';
  dataLabels?: {
    showValue?: boolean;
    showPercent?: boolean;
    showCategory?: boolean;
    showSeriesName?: boolean;
  };
  trendline?: { type: TrendlineType; order?: number; period?: number };
  exploded?: boolean;
  markers?: boolean;
  series: ChartSeries[];
  width?: number;
  height?: number;
}

export type PivotAggregate = 'sum' | 'count' | 'average' | 'min' | 'max' | 'counta' | 'product' | 'stdev' | 'var';
export type PivotShowAs =
  | 'value'
  | 'percentOfGrandTotal'
  | 'percentOfRow'
  | 'percentOfColumn'
  | 'differenceFrom'
  | 'runningTotal'
  | 'rank';

export interface PivotFieldSpec {
  field: string;
  group?: 'year' | 'quarter' | 'month' | 'day' | 'number';
  interval?: number;
}

export interface PivotValueSpec {
  field: string;
  aggregate: PivotAggregate;
  showAs?: PivotShowAs;
  numberFormat?: string;
}

export interface PivotSpec {
  id: string;
  name: string;
  sheet: string;
  sourceSheet: string;
  sourceRange: string;
  rows: PivotFieldSpec[];
  columns: PivotFieldSpec[];
  values: PivotValueSpec[];
  filters?: { field: string; values: string[] }[];
  anchor?: string;
}

export interface SparklineSpec {
  id: string;
  sheet: string;
  cell: string;
  range: string;
  type: 'line' | 'column' | 'winloss';
  markers?: { high?: boolean; low?: boolean; first?: boolean; last?: boolean; negative?: boolean };
  color?: string;
  highColor?: string;
  lowColor?: string;
  negativeColor?: string;
  showAxis?: boolean;
}

export interface PrintSettings {
  printArea?: string;
  orientation?: 'portrait' | 'landscape';
  pageSize?: 'a4' | 'letter' | 'a3' | 'legal';
  pageBreaks?: number[];
  pageOrder?: 'downThenOver' | 'overThenDown';
  header?: string;
  footer?: string;
  showRowColHeadings?: boolean;
  showGridlines?: boolean;
  fitToWidth?: number;
  fitToHeight?: number;
  scale?: number;
  margins?: { top: number; right: number; bottom: number; left: number };
}

export interface DefinedName {
  name: string;
  /** A1 reference or expression; sheet-qualified refs use Sheet!A1 format. */
  refersTo: string;
  sheet?: string;
}

export interface SheetData {
  name: string;
  rows: string[][];
  id?: string;
  color?: string;
  hidden?: boolean;
  frozenRows?: number;
  frozenColumns?: number;
  rowHeights?: Record<number, number>;
  colWidths?: Record<number, number>;
  /** Sparse cell formats keyed by "row:col". */
  cellFormats?: Record<string, CellFormat>;
  mergedCells?: string[];
  conditionalFormats?: ConditionalFormatRule[];
  validations?: DataValidation[];
  tables?: SpreadsheetTable[];
  charts?: ChartSpec[];
  pivots?: PivotSpec[];
  sparklines?: SparklineSpec[];
  print?: PrintSettings;
  splitRows?: number;
  splitColumns?: number;
  /** Autofilter state for this sheet. */
  autoFilter?: {
    range: string;
    criteria?: Record<number, string>;
  };
}

export interface WorkbookData {
  sheets: SheetData[];
  format: 'csv' | 'xlsx' | 'ods';
  definedNames?: DefinedName[];
  activeSheet?: number;
}

export const DEFAULT_NUM_FORMAT = 'General';

export function createId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;
}

export function columnIndex(letters: string): number {
  let col = 0;
  for (const ch of letters.toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) return -1;
    col = col * 26 + (code - 64);
  }
  return col - 1;
}

export function parseCellAddress(ref: string): { r: number; c: number } | null {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref.trim());
  if (!match) return null;
  const c = columnIndex(match[1]);
  const r = Number(match[2]) - 1;
  if (c < 0 || r < 0 || !Number.isFinite(r)) return null;
  return { r, c };
}

export function addressOf(r: number, c: number, abs = false): string {
  let n = c;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return abs ? `$${letters}$${r + 1}` : `${letters}${r + 1}`;
}

export function parseRangeRef(range: string): { r1: number; c1: number; r2: number; c2: number } | null {
  const parts = range.trim().replace(/\$/g, '').split(':');
  const start = parseCellAddress(parts[0]);
  const end = parseCellAddress(parts[1] || parts[0]);
  if (!start || !end) return null;
  return {
    r1: Math.min(start.r, end.r),
    c1: Math.min(start.c, end.c),
    r2: Math.max(start.r, end.r),
    c2: Math.max(start.c, end.c),
  };
}

export function rangeFromCells(r1: number, c1: number, r2: number, c2: number): string {
  return `${addressOf(Math.min(r1, r2), Math.min(c1, c2))}:${addressOf(Math.max(r1, r2), Math.max(c1, c2))}`;
}

export function cellKey(r: number, c: number): string {
  return `${r}:${c}`;
}

export function createSheet(name = 'Sheet1'): SheetData {
  return { id: createId('sheet'), name, rows: [['']] };
}

export function createWorkbook(format: WorkbookData['format'] = 'xlsx'): WorkbookData {
  return {
    sheets: [createSheet('Sheet1')],
    format,
    definedNames: [],
    activeSheet: 0,
  };
}

export function cloneWorkbook(workbook: WorkbookData): WorkbookData {
  return JSON.parse(JSON.stringify(workbook)) as WorkbookData;
}

export function getSheet(workbook: WorkbookData, index: number): SheetData {
  return workbook.sheets[Math.max(0, Math.min(workbook.sheets.length - 1, index))] ?? createSheet('Sheet1');
}

export function uniqueSheetName(workbook: WorkbookData, base = 'Sheet'): string {
  const names = new Set(workbook.sheets.map((s) => s.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 10000; i += 1) {
    const candidate = `${base}${i}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export function addSheet(workbook: WorkbookData, name?: string, at?: number): SheetData {
  const sheet = createSheet(name || uniqueSheetName(workbook));
  if (at === undefined || at < 0 || at >= workbook.sheets.length) workbook.sheets.push(sheet);
  else workbook.sheets.splice(at, 0, sheet);
  return sheet;
}

function rewriteSheetRefsInFormula(formula: string, oldName: string, newName: string): string {
  const quotedOld = `'${oldName.replace(/'/g, "''")}'!`;
  const quotedNew = `'${newName.replace(/'/g, "''")}'!`;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return formula
    .split(quotedOld).join(quotedNew)
    .replace(new RegExp(`(^|[^A-Za-z0-9_'])${escaped}!`, 'gi'), (_m, p1) => `${p1}${newName}!`);
}

export function renameSheet(workbook: WorkbookData, index: number, newName: string): void {
  const sheet = workbook.sheets[index];
  if (!sheet) throw new Error('Sheet does not exist');
  const cleaned = newName.trim().slice(0, 31);
  if (!cleaned) throw new Error('Sheet name cannot be empty');
  if (/[\\/?*[\]:]/.test(cleaned)) throw new Error('Sheet name has invalid characters');
  if (workbook.sheets.some((s, i) => i !== index && s.name.toLowerCase() === cleaned.toLowerCase())) {
    throw new Error(`Sheet name "${cleaned}" already exists`);
  }
  const oldName = sheet.name;
  sheet.name = cleaned;
  for (const s of workbook.sheets) {
    for (const table of s.tables || []) if (table.sheet === oldName) table.sheet = cleaned;
    for (const chart of s.charts || []) if (chart.sheet === oldName) chart.sheet = cleaned;
    for (const pivot of s.pivots || []) {
      if (pivot.sheet === oldName) pivot.sheet = cleaned;
      if (pivot.sourceSheet === oldName) pivot.sourceSheet = cleaned;
    }
    for (const spark of s.sparklines || []) if (spark.sheet === oldName) spark.sheet = cleaned;
    for (const row of s.rows) {
      for (let c = 0; c < row.length; c += 1) {
        if (typeof row[c] === 'string' && row[c].startsWith('=')) {
          row[c] = rewriteSheetRefsInFormula(row[c], oldName, cleaned);
        }
      }
    }
  }
  for (const name of workbook.definedNames || []) {
    name.refersTo = rewriteSheetRefsInFormula(name.refersTo, oldName, cleaned);
    if (name.sheet === oldName) name.sheet = cleaned;
  }
}

export function deleteSheet(workbook: WorkbookData, index: number): void {
  if (workbook.sheets.length <= 1) throw new Error('A workbook must keep at least one sheet');
  const [removed] = workbook.sheets.splice(index, 1);
  workbook.definedNames = (workbook.definedNames || []).filter((n) => n.sheet !== removed.name);
}

export function moveSheet(workbook: WorkbookData, from: number, to: number): void {
  if (from < 0 || from >= workbook.sheets.length) throw new Error('Sheet does not exist');
  const clamped = Math.max(0, Math.min(workbook.sheets.length - 1, to));
  const [sheet] = workbook.sheets.splice(from, 1);
  workbook.sheets.splice(clamped, 0, sheet);
}

export function setSheetColor(workbook: WorkbookData, index: number, color: string | undefined): void {
  if (workbook.sheets[index]) workbook.sheets[index].color = color;
}

export function setSheetHidden(workbook: WorkbookData, index: number, hidden: boolean): void {
  const sheet = workbook.sheets[index];
  if (!sheet) return;
  if (hidden && workbook.sheets.filter((s) => !s.hidden).length <= 1) {
    throw new Error('At least one sheet must stay visible');
  }
  sheet.hidden = hidden;
}

export function setCellRaw(sheet: SheetData, r: number, c: number, raw: string): void {
  while (sheet.rows.length <= r) sheet.rows.push([]);
  const row = sheet.rows[r];
  while (row.length <= c) row.push('');
  row[c] = raw;
}

export function getCellRaw(sheet: SheetData, r: number, c: number): string {
  return sheet.rows[r]?.[c] ?? '';
}

export function trimTrailingEmpty(rows: string[][], keepRows = 1, keepCols = 1): string[][] {
  let lastRow = keepRows - 1;
  let lastCol = keepCols - 1;
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== '' && row[c] !== undefined) {
        if (r > lastRow) lastRow = r;
        if (c > lastCol) lastCol = c;
      }
    }
  }
  const out: string[][] = [];
  for (let r = 0; r <= lastRow; r += 1) {
    const row = rows[r] || [];
    const next: string[] = [];
    for (let c = 0; c <= lastCol; c += 1) next.push(row[c] ?? '');
    out.push(next);
  }
  return out;
}

export function getDefinedName(workbook: WorkbookData, name: string): DefinedName | undefined {
  const needle = name.trim().toLowerCase();
  return (workbook.definedNames || []).find((n) => n.name.toLowerCase() === needle);
}

export function setDefinedName(workbook: WorkbookData, name: string, refersTo: string, sheet?: string): DefinedName {
  const cleaned = name.trim();
  if (!cleaned) throw new Error('Name cannot be empty');
  if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(cleaned)) throw new Error('Name must start with a letter or underscore and contain only letters, digits, dots and underscores');
  if (parseCellAddress(cleaned)) throw new Error('Name cannot look like a cell reference');
  const existing = getDefinedName(workbook, cleaned);
  if (existing) {
    existing.name = cleaned;
    existing.refersTo = refersTo;
    existing.sheet = sheet;
    return existing;
  }
  const created: DefinedName = { name: cleaned, refersTo, sheet };
  workbook.definedNames = [...(workbook.definedNames || []), created];
  return created;
}

export function deleteDefinedName(workbook: WorkbookData, name: string): void {
  const needle = name.trim().toLowerCase();
  workbook.definedNames = (workbook.definedNames || []).filter((n) => n.name.toLowerCase() !== needle);
}

export function getCellFormat(sheet: SheetData, r: number, c: number): CellFormat {
  return sheet.cellFormats?.[cellKey(r, c)] || {};
}

export function setCellFormat(sheet: SheetData, r: number, c: number, format: CellFormat | null): void {
  if (!sheet.cellFormats) sheet.cellFormats = {};
  const key = cellKey(r, c);
  if (!format || Object.keys(format).length === 0) delete sheet.cellFormats[key];
  else sheet.cellFormats[key] = format;
}

export function patchCellFormat(sheet: SheetData, range: string, patch: Partial<CellFormat>): void {
  const ref = parseRangeRef(range);
  if (!ref) return;
  for (let r = ref.r1; r <= ref.r2; r += 1) {
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const current = getCellFormat(sheet, r, c);
      setCellFormat(sheet, r, c, { ...current, ...patch });
    }
  }
}

export function uniqueTableName(workbook: WorkbookData): string {
  const names = new Set<string>();
  for (const sheet of workbook.sheets) for (const t of sheet.tables || []) names.add(t.name.toLowerCase());
  for (let i = 1; i < 10000; i += 1) {
    const candidate = `Table${i}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `Table${Date.now()}`;
}

export function headersFromRange(sheet: SheetData, range: string): string[] {
  const ref = parseRangeRef(range);
  if (!ref) return [];
  const headers: string[] = [];
  for (let c = ref.c1; c <= ref.c2; c += 1) {
    const raw = (sheet.rows[ref.r1]?.[c] ?? '').trim();
    headers.push(raw || `Column${c - ref.c1 + 1}`);
  }
  return headers;
}

export function createTableFromRange(
  workbook: WorkbookData,
  sheetIndex: number,
  range: string,
  name?: string,
  options: Partial<SpreadsheetTable> = {},
): SpreadsheetTable {
  const sheet = workbook.sheets[sheetIndex];
  if (!sheet) throw new Error('Sheet does not exist');
  const ref = parseRangeRef(range);
  if (!ref) throw new Error('Invalid table range');
  if (ref.r2 <= ref.r1) throw new Error('Table range must include a header row and at least one data row');
  const table: SpreadsheetTable = {
    id: createId('table'),
    name: name || uniqueTableName(workbook),
    sheet: sheet.name,
    range: rangeFromCells(ref.r1, ref.c1, ref.r2, ref.c2),
    columns: headersFromRange(sheet, range).map((colName, index) => ({ id: `col-${index + 1}`, name: colName })),
    headerRow: true,
    totalsRow: false,
    bandedRows: true,
    filterButton: true,
    ...options,
  };
  if (workbook.sheets.some((s) => (s.tables || []).some((t) => t.name.toLowerCase() === table.name.toLowerCase()))) {
    throw new Error(`Table "${table.name}" already exists`);
  }
  sheet.tables = [...(sheet.tables || []), table];
  return table;
}

export function getTable(workbook: WorkbookData, name: string, sheetName?: string): { table: SpreadsheetTable; sheet: SheetData; sheetIndex: number } | null {
  const needle = name.toLowerCase();
  const order = workbook.sheets.map((s, i) => ({ s, i })).sort((a, b) => {
    if (sheetName) {
      const aMatch = a.s.name.toLowerCase() === sheetName.toLowerCase() ? 0 : 1;
      const bMatch = b.s.name.toLowerCase() === sheetName.toLowerCase() ? 0 : 1;
      return aMatch - bMatch;
    }
    return 0;
  });
  for (const { s, i } of order) {
    const table = (s.tables || []).find((t) => t.name.toLowerCase() === needle);
    if (table) return { table, sheet: s, sheetIndex: i };
  }
  return null;
}

export function validateWorkbook(workbook: WorkbookData): string[] {
  const errors: string[] = [];
  if (!workbook || !Array.isArray(workbook.sheets) || workbook.sheets.length === 0) {
    errors.push('Workbook has no sheets');
    return errors;
  }
  const names = new Set<string>();
  for (const sheet of workbook.sheets) {
    if (!sheet.name) errors.push('Sheet has no name');
    if (names.has(sheet.name.toLowerCase())) errors.push(`Duplicate sheet name: ${sheet.name}`);
    names.add(sheet.name.toLowerCase());
    if (sheet.name.length > 31) errors.push(`Sheet name too long: ${sheet.name}`);
    if (!Array.isArray(sheet.rows)) errors.push(`Sheet ${sheet.name} has invalid rows`);
  }
  return errors;
}
