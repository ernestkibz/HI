/**
 * Hi Sheets document model — the real, persisted workbook document.
 *
 * A workbook holds ordered sheets. Each sheet has a grid of raw cell strings
 * and optional charts. Formulas are evaluated by the deterministic spreadsheet
 * engine, including cross-sheet references such as `=Sheet2!A1`. Everything
 * mutates through the document host's registered commands.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import { chartRangeBounds, isSheetChartKind, type SheetChart } from './sheetCharts';
import {
  colIndexToLetter,
  expandRange,
  parseCellRef,
  renameSheetRefsInFormula,
  shiftFormulaReferences,
  shiftRangeBounds,
  type GridAxis,
  type SheetResolver,
  type ShiftFormulaOptions,
} from '../utils/spreadsheetEngine';

export type CellNumberFormat = 'general' | 'currency' | 'percent' | 'number';
export const CELL_NUMBER_FORMATS: readonly CellNumberFormat[] = [
  'general',
  'currency',
  'percent',
  'number',
];

/** Per-cell formatting: bold, italic and a display number format. */
export interface CellFormat {
  bold?: boolean;
  italic?: boolean;
  format?: CellNumberFormat;
}

export interface SheetTab {
  id: string;
  name: string;
  grid: Record<string, string>;
  charts: SheetChart[];
  /** Cell formatting keyed by cell reference; absent when no cell is formatted. */
  formats?: Record<string, CellFormat>;
}

export interface SheetDocumentState {
  /** Workbook (document) title. */
  title: string;
  /** Ordered sheets; always at least one. */
  sheets: SheetTab[];
}

export const SHEET_ROWS = 60;
export const SHEET_COLS = 12;
export const MAX_SHEET_NAME_LENGTH = 31;

const CELL_REF = /^[A-Z]+[1-9][0-9]*$/i;

export function defaultSheet(id = 'sheet-1', name = 'Sheet1'): SheetTab {
  return { id, name, grid: {}, charts: [] };
}

export const initialSheetState: SheetDocumentState = {
  title: 'Untitled sheet',
  sheets: [defaultSheet()],
};

function cleanGrid(raw: unknown): Record<string, string> {
  const grid: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return grid;
  for (const [ref, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = ref.toUpperCase();
    if (!CELL_REF.test(key)) continue;
    if (typeof value === 'string') grid[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) grid[key] = String(value);
  }
  return grid;
}

function cleanFormats(raw: unknown): Record<string, CellFormat> {
  const formats: Record<string, CellFormat> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return formats;
  for (const [ref, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = ref.toUpperCase();
    if (!CELL_REF.test(key)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const record = value as Record<string, unknown>;
    const format: CellFormat = {};
    if (record.bold === true) format.bold = true;
    if (record.italic === true) format.italic = true;
    if (
      CELL_NUMBER_FORMATS.includes(record.format as CellNumberFormat) &&
      record.format !== 'general'
    ) {
      format.format = record.format as CellNumberFormat;
    }
    if (Object.keys(format).length > 0) formats[key] = format;
  }
  return formats;
}

function withFormats(sheet: SheetTab, formats: Record<string, CellFormat>): SheetTab {
  const { formats: _old, ...rest } = sheet;
  return Object.keys(formats).length > 0 ? { ...rest, formats } : rest;
}

function cleanCharts(raw: unknown): SheetChart[] {
  if (!Array.isArray(raw)) return [];
  const charts: SheetChart[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== 'string' || !record.id.trim() || ids.has(record.id)) continue;
    if (!isSheetChartKind(record.kind)) continue;
    if (typeof record.title !== 'string') continue;
    if (typeof record.range !== 'string' || !chartRangeBounds(record.range)) continue;
    ids.add(record.id);
    charts.push({
      id: record.id,
      kind: record.kind,
      title: record.title,
      range: record.range.toUpperCase(),
    });
  }
  return charts;
}

/**
 * Bring any saved or older document shape to the current workbook shape.
 * Documents saved before multi-sheet support hold a single top-level `grid`
 * and `charts`; they load as one sheet named `Sheet1`.
 */
export function normalizeSheetState(state: unknown): SheetDocumentState {
  const record = (state && typeof state === 'object' ? state : {}) as Record<string, unknown>;
  const title =
    typeof record.title === 'string' && record.title.trim() ? record.title : 'Untitled sheet';
  const rawSheets: unknown[] = Array.isArray(record.sheets)
    ? record.sheets
    : [
        {
          id: 'sheet-1',
          name: 'Sheet1',
          grid: record.grid,
          charts: record.charts,
          formats: record.formats,
        },
      ];

  const sheets: SheetTab[] = [];
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  rawSheets.forEach((item, index) => {
    const raw = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    let baseId =
      typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `sheet-${index + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    let baseName =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, MAX_SHEET_NAME_LENGTH)
        : `Sheet${index + 1}`;
    baseName = baseName.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!baseName) baseName = `Sheet${index + 1}`;
    let name = baseName;
    let nameSuffix = 2;
    while (usedNames.has(name.toLowerCase())) {
      name = `${baseName.slice(0, MAX_SHEET_NAME_LENGTH - 5)} (${nameSuffix})`;
      nameSuffix += 1;
    }
    usedNames.add(name.toLowerCase());
    const sheet = { id, name, grid: cleanGrid(raw.grid), charts: cleanCharts(raw.charts) } as SheetTab;
    const formats = cleanFormats(raw.formats);
    if (Object.keys(formats).length > 0) sheet.formats = formats;
    sheets.push(sheet);
  });
  if (sheets.length === 0) sheets.push(defaultSheet());
  return { title, sheets };
}

/** Look up the grid of a named sheet, for cross-sheet formulas. */
export function sheetResolver(state: SheetDocumentState): SheetResolver {
  const workbook = normalizeSheetState(state);
  const byName = new Map(
    workbook.sheets.map((sheet) => [sheet.name.toLowerCase(), sheet.grid] as const),
  );
  return (name: string) => byName.get(name.toLowerCase()) ?? null;
}

/** Find a sheet by id or (case-insensitive) name; no reference means the first. */
export function findSheet(state: SheetDocumentState, ref?: string): SheetTab | undefined {
  const sheets = state.sheets ?? [];
  if (ref === undefined || ref === null || ref === '') return sheets[0];
  return (
    sheets.find((sheet) => sheet.id === ref) ??
    sheets.find((sheet) => sheet.name.toLowerCase() === String(ref).toLowerCase())
  );
}

/** First free generated sheet id (`sheet-1`, `sheet-2`, ...). */
export function nextSheetId(sheets: readonly SheetTab[]): string {
  const used = new Set(sheets.map((sheet) => sheet.id));
  let index = 1;
  while (used.has(`sheet-${index}`)) index += 1;
  return `sheet-${index}`;
}

/** First free default sheet name (`Sheet1`, `Sheet2`, ...). */
export function nextSheetName(sheets: readonly SheetTab[]): string {
  const used = new Set(sheets.map((sheet) => sheet.name.toLowerCase()));
  let index = 1;
  while (used.has(`sheet${index}`)) index += 1;
  return `Sheet${index}`;
}

/** Next free copy name such as `Sheet1 (2)`. */
export function nextSheetCopyName(sheets: readonly SheetTab[], base: string): string {
  const used = new Set(sheets.map((sheet) => sheet.name.toLowerCase()));
  let index = 2;
  let candidate = `${base} (${index})`;
  while (used.has(candidate.toLowerCase())) {
    index += 1;
    candidate = `${base} (${index})`;
  }
  return candidate.slice(0, MAX_SHEET_NAME_LENGTH);
}

function validateSheetName(name: unknown, sheets: readonly SheetTab[], exceptId?: string): string {
  if (typeof name !== 'string') throw new Error('Sheet name must be text');
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Sheet name cannot be empty');
  if (trimmed.length > MAX_SHEET_NAME_LENGTH) {
    throw new Error(`Sheet name cannot be longer than ${MAX_SHEET_NAME_LENGTH} characters`);
  }
  if (/[\\/?*[\]:]/.test(trimmed)) {
    throw new Error('Sheet name cannot contain any of \\ / ? * [ ] :');
  }
  if (trimmed.startsWith("'") || trimmed.endsWith("'")) {
    throw new Error('Sheet name cannot start or end with an apostrophe');
  }
  if (
    sheets.some(
      (sheet) => sheet.id !== exceptId && sheet.name.toLowerCase() === trimmed.toLowerCase(),
    )
  ) {
    throw new Error(`A sheet named "${trimmed}" already exists`);
  }
  return trimmed;
}

function validateGrid(grid: unknown): asserts grid is Record<string, string> {
  if (!grid || typeof grid !== 'object' || Array.isArray(grid)) {
    throw new Error('A grid object is required');
  }
  for (const [ref, value] of Object.entries(grid as Record<string, unknown>)) {
    if (!CELL_REF.test(ref)) throw new Error(`Invalid cell reference: ${ref}`);
    if (typeof value !== 'string') throw new Error(`Cell ${ref} must be text`);
  }
}

function validateChartRange(range: string): void {
  const bounds = chartRangeBounds(range);
  if (!bounds) throw new Error(`Invalid chart range: ${range}`);
  if (bounds.c1 >= SHEET_COLS || bounds.r1 >= SHEET_ROWS) {
    throw new Error(
      `Chart range ${range.toUpperCase()} is outside the sheet (${SHEET_COLS} columns, ${SHEET_ROWS} rows)`,
    );
  }
}

function validateCellRange(range: unknown): { c0: number; c1: number; r0: number; r1: number } {
  if (typeof range !== 'string') throw new Error('A cell range is required');
  const text = range.trim();
  let bounds = chartRangeBounds(text);
  if (!bounds && !text.includes(':')) {
    const single = parseCellRef(text);
    if (single && single.row >= 0 && single.col >= 0) {
      bounds = { c0: single.col, c1: single.col, r0: single.row, r1: single.row };
    }
  }
  if (!bounds) throw new Error(`Invalid cell range: ${range}`);
  if (bounds.c1 >= SHEET_COLS || bounds.r1 >= SHEET_ROWS) {
    throw new Error(
      `Cell range ${range.toUpperCase()} is outside the sheet (${SHEET_COLS} columns, ${SHEET_ROWS} rows)`,
    );
  }
  return bounds;
}

function cellRangeRefs(bounds: { c0: number; c1: number; r0: number; r1: number }): string[] {
  return expandRange(
    `${colIndexToLetter(bounds.c0)}${bounds.r0 + 1}`,
    `${colIndexToLetter(bounds.c1)}${bounds.r1 + 1}`,
  );
}

function validateCellFormat(format: unknown): asserts format is CellFormat {
  if (!format || typeof format !== 'object' || Array.isArray(format)) {
    throw new Error('A cell format object is required');
  }
  for (const [key, value] of Object.entries(format as Record<string, unknown>)) {
    if (key === 'bold' || key === 'italic') {
      if (typeof value !== 'boolean') throw new Error(`Format ${key} must be true or false`);
    } else if (key === 'format') {
      if (!CELL_NUMBER_FORMATS.includes(value as CellNumberFormat)) {
        throw new Error(`Unknown number format: ${String(value)}`);
      }
    } else {
      throw new Error(`Unknown cell format property: ${key}`);
    }
  }
}

function validateFormatsMap(map: unknown): asserts map is Record<string, CellFormat> {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new Error('Cell formats must be an object keyed by cell reference');
  }
  for (const [ref, format] of Object.entries(map as Record<string, unknown>)) {
    if (!CELL_REF.test(ref)) throw new Error(`Invalid cell reference in formats: ${ref}`);
    validateCellFormat(format);
  }
}

function mergeFormat(current: CellFormat | undefined, patch: CellFormat): CellFormat | null {
  const next: CellFormat = { ...(current ?? {}) };
  if (patch.bold !== undefined) {
    if (patch.bold) next.bold = true;
    else delete next.bold;
  }
  if (patch.italic !== undefined) {
    if (patch.italic) next.italic = true;
    else delete next.italic;
  }
  if (patch.format !== undefined) {
    if (patch.format === 'general') delete next.format;
    else next.format = patch.format;
  }
  return Object.keys(next).length > 0 ? next : null;
}

function validateChart(chart: SheetChart): void {
  if (!chart || typeof chart !== 'object') throw new Error('A chart object is required');
  if (typeof chart.id !== 'string' || !chart.id.trim()) throw new Error('A chart needs an id');
  if (!isSheetChartKind(chart.kind)) throw new Error(`Unknown chart kind: ${String(chart.kind)}`);
  if (typeof chart.title !== 'string') throw new Error('Chart title must be text');
  validateChartRange(String(chart.range));
}

function validateChartList(charts: unknown): asserts charts is SheetChart[] {
  if (!Array.isArray(charts)) throw new Error('Charts must be a list');
  const ids = new Set<string>();
  for (const chart of charts) {
    validateChart(chart);
    if (ids.has(chart.id)) throw new Error(`A chart with id ${chart.id} already exists`);
    ids.add(chart.id);
  }
}

function normalizeChartList(charts: readonly SheetChart[]): SheetChart[] {
  return charts.map((chart) => ({
    id: chart.id,
    kind: chart.kind,
    title: chart.title.trim(),
    range: chart.range.toUpperCase(),
  }));
}

/** Normalize state and resolve the target sheet for a command. */
function targetSheet(
  state: SheetDocumentState,
  ref?: string,
): { workbook: SheetDocumentState; sheet: SheetTab } {
  const workbook = normalizeSheetState(state);
  const sheet = findSheet(workbook, ref);
  if (!sheet) throw new Error(`Unknown sheet: ${String(ref)}`);
  return { workbook, sheet };
}

function updateSheet(
  workbook: SheetDocumentState,
  sheetId: string,
  update: (sheet: SheetTab) => SheetTab,
): SheetDocumentState {
  return {
    ...workbook,
    sheets: workbook.sheets.map((sheet) => (sheet.id === sheetId ? update(sheet) : sheet)),
  };
}

function rewriteGridFormulas(
  grid: Record<string, string>,
  oldName: string,
  newName: string,
): Record<string, string> {
  let changed = false;
  const next: Record<string, string> = {};
  for (const [ref, value] of Object.entries(grid)) {
    const rewritten = renameSheetRefsInFormula(value, oldName, newName);
    if (rewritten !== value) changed = true;
    next[ref] = rewritten;
  }
  return changed ? next : grid;
}

function shiftCellKey(
  ref: string,
  axis: GridAxis,
  at: number,
  delta: 1 | -1,
): string | null {
  const position = parseCellRef(ref);
  if (!position) return null;
  const index = axis === 'row' ? position.row + 1 : position.col + 1;
  const max = axis === 'row' ? SHEET_ROWS : SHEET_COLS;
  let next = index;
  if (delta === 1) {
    if (index >= at) next = index + 1;
    if (next > max) return null;
  } else {
    if (index === at) return null;
    if (index > at) next = index - 1;
  }
  return axis === 'row'
    ? `${colIndexToLetter(position.col)}${next}`
    : `${colIndexToLetter(next - 1)}${position.row + 1}`;
}

function shiftRecord<T>(
  record: Record<string, T>,
  axis: GridAxis,
  at: number,
  delta: 1 | -1,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [ref, value] of Object.entries(record)) {
    const shifted = shiftCellKey(ref, axis, at, delta);
    if (shifted) out[shifted] = value;
  }
  return out;
}

function shiftCharts(
  charts: SheetChart[],
  axis: GridAxis,
  at: number,
  delta: 1 | -1,
): SheetChart[] {
  return charts.map((chart) => {
    const bounds = chartRangeBounds(chart.range);
    if (!bounds) return chart;
    const shifted = shiftRangeBounds(bounds, axis, at, delta, SHEET_ROWS, SHEET_COLS);
    if (!shifted) return chart;
    const range = `${colIndexToLetter(shifted.c0)}${shifted.r0 + 1}:${colIndexToLetter(shifted.c1)}${shifted.r1 + 1}`;
    return range === chart.range ? chart : { ...chart, range };
  });
}

function shiftGridFormulas(
  grid: Record<string, string>,
  options: ShiftFormulaOptions,
): Record<string, string> {
  let changed = false;
  const next: Record<string, string> = {};
  for (const [ref, value] of Object.entries(grid)) {
    const rewritten = shiftFormulaReferences(value, options);
    if (rewritten !== value) changed = true;
    next[ref] = rewritten;
  }
  return changed ? next : grid;
}

function shiftWorkbookFormulas(
  sheets: SheetTab[],
  targetName: string,
  axis: GridAxis,
  at: number,
  delta: 1 | -1,
): SheetTab[] {
  const target = targetName.toLowerCase();
  return sheets.map((sheet) => {
    const local = sheet.name.toLowerCase();
    const grid = shiftGridFormulas(sheet.grid, {
      axis,
      at,
      delta,
      maxRows: SHEET_ROWS,
      maxCols: SHEET_COLS,
      appliesTo: (name) => (name === null ? local === target : name.toLowerCase() === target),
    });
    return grid === sheet.grid ? sheet : { ...sheet, grid };
  });
}

interface SheetRefArgs {
  sheet?: string;
}

interface AxisOpArgs {
  sheet?: string;
  row?: number;
  column?: number;
}

function makeAxisCommand(
  axis: GridAxis,
  delta: 1 | -1,
  name: string,
): CommandDefinition<SheetDocumentState, AxisOpArgs> {
  const key = axis === 'row' ? 'row' : 'column';
  const max = axis === 'row' ? SHEET_ROWS : SHEET_COLS;
  const label = axis === 'row' ? 'Row' : 'Column';
  return {
    name,
    risk: 'write',
    reversible: true,
    validate: (state, args) => {
      targetSheet(state, args?.sheet);
      const index = (args as Record<string, unknown> | undefined)?.[key];
      if (!Number.isInteger(index) || (index as number) < 1 || (index as number) > max) {
        throw new Error(`${label} index out of range: ${String(index)}`);
      }
    },
    apply: (state, args) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      const at = (axis === 'row' ? args.row : args.column) as number;
      const grid = shiftRecord(sheet.grid, axis, at, delta);
      const formats = sheet.formats ? shiftRecord(sheet.formats, axis, at, delta) : {};
      const charts = shiftCharts(sheet.charts, axis, at, delta);
      const sheets = workbook.sheets.map((item) =>
        item.id === sheet.id ? withFormats({ ...item, grid, charts }, formats) : item,
      );
      return { ...workbook, sheets: shiftWorkbookFormulas(sheets, sheet.name, axis, at, delta) };
    },
  };
}

interface ReplaceContentArgs {
  title?: string;
  grid?: Record<string, string>;
  charts?: SheetChart[];
  formats?: Record<string, CellFormat>;
  sheets?: Array<{
    id?: string;
    name: string;
    grid: Record<string, string>;
    charts?: SheetChart[];
    formats?: Record<string, CellFormat>;
  }>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sheetCommands: CommandDefinition<SheetDocumentState, any>[] = [
  {
    name: 'sheet.setCell',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: SheetRefArgs & { cell: string; value: string },
    ) => {
      targetSheet(state, args.sheet);
      if (typeof args.cell !== 'string' || !CELL_REF.test(args.cell)) {
        throw new Error(`Invalid cell reference: ${args.cell}`);
      }
      if (typeof args.value !== 'string') throw new Error('Cell value must be text');
    },
    apply: (state, args: SheetRefArgs & { cell: string; value: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => ({
        ...target,
        grid: { ...target.grid, [args.cell.toUpperCase()]: args.value },
      }));
    },
  },
  {
    name: 'sheet.clearCell',
    risk: 'write',
    reversible: true,
    validate: (state, args: SheetRefArgs & { cell: string }) => {
      targetSheet(state, args.sheet);
      if (typeof args.cell !== 'string' || !CELL_REF.test(args.cell)) {
        throw new Error(`Invalid cell reference: ${args.cell}`);
      }
    },
    apply: (state, args: SheetRefArgs & { cell: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => {
        const grid = { ...target.grid };
        delete grid[args.cell.toUpperCase()];
        return { ...target, grid };
      });
    },
  },
  {
    name: 'sheet.replaceGrid',
    risk: 'write',
    reversible: true,
    validate: (state, args: SheetRefArgs & { grid: Record<string, string> }) => {
      targetSheet(state, args.sheet);
      if (!args || typeof args !== 'object') throw new Error('A grid object is required');
      validateGrid(args.grid);
    },
    apply: (state, args: SheetRefArgs & { grid: Record<string, string> }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => ({
        ...target,
        grid: { ...args.grid },
      }));
    },
  },
  {
    name: 'sheet.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (typeof args.title !== 'string' || !args.title.trim()) {
        throw new Error('Sheet title cannot be empty');
      }
    },
    apply: (state, args: { title: string }) => ({
      ...normalizeSheetState(state),
      title: args.title.trim(),
    }),
  },
  {
    name: 'sheet.addSheet',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id?: string; name?: string }) => {
      const workbook = normalizeSheetState(state);
      if (args.id !== undefined) {
        if (typeof args.id !== 'string' || !args.id.trim()) throw new Error('Sheet id must be text');
        if (workbook.sheets.some((sheet) => sheet.id === args.id!.trim())) {
          throw new Error(`A sheet with id ${args.id} already exists`);
        }
      }
      if (args.name !== undefined) validateSheetName(args.name, workbook.sheets);
    },
    apply: (state, args: { id?: string; name?: string }) => {
      const workbook = normalizeSheetState(state);
      const id = args.id?.trim() || nextSheetId(workbook.sheets);
      const name =
        args.name !== undefined ? args.name.trim() : nextSheetName(workbook.sheets);
      return {
        ...workbook,
        sheets: [...workbook.sheets, { id, name, grid: {}, charts: [] }],
      };
    },
  },
  {
    name: 'sheet.renameSheet',
    risk: 'write',
    reversible: true,
    validate: (state, args: { sheetId: string; name: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheetId);
      validateSheetName(args.name, workbook.sheets, sheet.id);
    },
    apply: (state, args: { sheetId: string; name: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheetId);
      const newName = args.name.trim();
      const oldName = sheet.name;
      return {
        ...workbook,
        sheets: workbook.sheets.map((item) => ({
          ...item,
          name: item.id === sheet.id ? newName : item.name,
          grid: rewriteGridFormulas(item.grid, oldName, newName),
        })),
      };
    },
  },
  {
    name: 'sheet.removeSheet',
    risk: 'write',
    reversible: true,
    validate: (state, args: { sheetId: string }) => {
      const { workbook } = targetSheet(state, args.sheetId);
      if (workbook.sheets.length <= 1) {
        throw new Error('A workbook must keep at least one sheet');
      }
    },
    apply: (state, args: { sheetId: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheetId);
      if (workbook.sheets.length <= 1) return workbook;
      return {
        ...workbook,
        sheets: workbook.sheets.filter((item) => item.id !== sheet.id),
      };
    },
  },
  {
    name: 'sheet.moveSheet',
    risk: 'write',
    reversible: true,
    validate: (state, args: { sheetId: string; toIndex: number }) => {
      const { workbook } = targetSheet(state, args.sheetId);
      if (!Number.isInteger(args.toIndex) || args.toIndex < 0 || args.toIndex >= workbook.sheets.length) {
        throw new Error(`Sheet index out of range: ${String(args.toIndex)}`);
      }
    },
    apply: (state, args: { sheetId: string; toIndex: number }) => {
      const { workbook, sheet } = targetSheet(state, args.sheetId);
      const sheets = [...workbook.sheets];
      const from = sheets.findIndex((item) => item.id === sheet.id);
      const [item] = sheets.splice(from, 1);
      sheets.splice(args.toIndex, 0, item);
      return { ...workbook, sheets };
    },
  },
  {
    name: 'sheet.duplicateSheet',
    risk: 'write',
    reversible: true,
    validate: (state, args: { sheetId: string; id?: string; name?: string }) => {
      const { workbook } = targetSheet(state, args.sheetId);
      if (args.id !== undefined) {
        if (typeof args.id !== 'string' || !args.id.trim()) throw new Error('Sheet id must be text');
        const id = args.id.trim();
        if (workbook.sheets.some((sheet) => sheet.id === id)) {
          throw new Error(`A sheet with id ${id} already exists`);
        }
      }
      if (args.name !== undefined) validateSheetName(args.name, workbook.sheets);
    },
    apply: (state, args: { sheetId: string; id?: string; name?: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheetId);
      const id = args.id?.trim() || nextSheetId(workbook.sheets);
      const name =
        args.name !== undefined ? args.name.trim() : nextSheetCopyName(workbook.sheets, sheet.name);
      const copy: SheetTab = {
        id,
        name,
        grid: { ...sheet.grid },
        charts: normalizeChartList(sheet.charts),
      };
      if (sheet.formats && Object.keys(sheet.formats).length > 0) {
        copy.formats = { ...sheet.formats };
      }
      const index = workbook.sheets.findIndex((item) => item.id === sheet.id);
      const sheets = [...workbook.sheets];
      sheets.splice(index + 1, 0, copy);
      return { ...workbook, sheets };
    },
  },
  {
    name: 'sheet.formatCells',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: SheetRefArgs & { range: string; patch: CellFormat },
    ) => {
      targetSheet(state, args.sheet);
      if (!args || typeof args !== 'object') throw new Error('A format change is required');
      validateCellRange(args.range);
      validateCellFormat(args.patch);
    },
    apply: (state, args: SheetRefArgs & { range: string; patch: CellFormat }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      const refs = cellRangeRefs(validateCellRange(args.range));
      const formats: Record<string, CellFormat> = { ...(sheet.formats ?? {}) };
      for (const ref of refs) {
        const merged = mergeFormat(formats[ref], args.patch);
        if (merged) formats[ref] = merged;
        else delete formats[ref];
      }
      return updateSheet(workbook, sheet.id, (target) => withFormats(target, formats));
    },
  },
  {
    name: 'sheet.clearCellFormat',
    risk: 'write',
    reversible: true,
    validate: (state, args: SheetRefArgs & { range: string }) => {
      targetSheet(state, args.sheet);
      validateCellRange(args.range);
    },
    apply: (state, args: SheetRefArgs & { range: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      const refs = cellRangeRefs(validateCellRange(args.range));
      const formats: Record<string, CellFormat> = { ...(sheet.formats ?? {}) };
      for (const ref of refs) delete formats[ref];
      return updateSheet(workbook, sheet.id, (target) => withFormats(target, formats));
    },
  },
  makeAxisCommand('row', 1, 'sheet.insertRow'),
  makeAxisCommand('row', -1, 'sheet.deleteRow'),
  makeAxisCommand('column', 1, 'sheet.insertColumn'),
  makeAxisCommand('column', -1, 'sheet.deleteColumn'),
  {
    name: 'sheet.addChart',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: SheetRefArgs & { id: string; kind: string; title: string; range: string },
    ) => {
      const { sheet } = targetSheet(state, args.sheet);
      if (!args.id) throw new Error('A chart needs an id');
      if (sheet.charts.some((chart) => chart.id === args.id)) {
        throw new Error(`A chart with id ${args.id} already exists`);
      }
      validateChart({
        id: args.id,
        kind: args.kind as SheetChart['kind'],
        title: args.title,
        range: args.range,
      });
    },
    apply: (
      state,
      args: SheetRefArgs & { id: string; kind: SheetChart['kind']; title: string; range: string },
    ) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => ({
        ...target,
        charts: [
          ...target.charts,
          { id: args.id, kind: args.kind, title: args.title.trim(), range: args.range.toUpperCase() },
        ],
      }));
    },
  },
  {
    name: 'sheet.updateChart',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: SheetRefArgs & { chartId: string; kind?: string; title?: string; range?: string },
    ) => {
      const { sheet } = targetSheet(state, args.sheet);
      const chart = sheet.charts.find((item) => item.id === args.chartId);
      if (!chart) throw new Error(`Unknown chart: ${args.chartId}`);
      if (args.kind !== undefined && !isSheetChartKind(args.kind)) {
        throw new Error(`Unknown chart kind: ${args.kind}`);
      }
      if (args.title !== undefined && typeof args.title !== 'string') {
        throw new Error('Chart title must be text');
      }
      if (args.range !== undefined) validateChartRange(args.range);
    },
    apply: (
      state,
      args: SheetRefArgs & { chartId: string; kind?: SheetChart['kind']; title?: string; range?: string },
    ) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => ({
        ...target,
        charts: target.charts.map((chart) =>
          chart.id === args.chartId
            ? {
                ...chart,
                kind: args.kind ?? chart.kind,
                title: args.title !== undefined ? args.title.trim() : chart.title,
                range: args.range !== undefined ? args.range.toUpperCase() : chart.range,
              }
            : chart,
        ),
      }));
    },
  },
  {
    name: 'sheet.removeChart',
    risk: 'write',
    reversible: true,
    validate: (state, args: SheetRefArgs & { chartId: string }) => {
      const { sheet } = targetSheet(state, args.sheet);
      if (!sheet.charts.some((chart) => chart.id === args.chartId)) {
        throw new Error(`Unknown chart: ${args.chartId}`);
      }
    },
    apply: (state, args: SheetRefArgs & { chartId: string }) => {
      const { workbook, sheet } = targetSheet(state, args.sheet);
      return updateSheet(workbook, sheet.id, (target) => ({
        ...target,
        charts: target.charts.filter((chart) => chart.id !== args.chartId),
      }));
    },
  },
  {
    name: 'sheet.replaceContent',
    risk: 'write',
    reversible: true,
    validate: (state, args: ReplaceContentArgs) => {
      if (!args || typeof args !== 'object') throw new Error('Sheet content is required');
      if (args.title !== undefined) {
        if (typeof args.title !== 'string' || !args.title.trim()) {
          throw new Error('Sheet title cannot be empty');
        }
      }
      if (args.sheets !== undefined) {
        if (!Array.isArray(args.sheets) || args.sheets.length === 0) {
          throw new Error('A list of at least one sheet is required');
        }
        const seen: SheetTab[] = [];
        const ids = new Set<string>();
        args.sheets.forEach((raw, index) => {
          if (!raw || typeof raw !== 'object') throw new Error(`Sheet ${index + 1} is invalid`);
          const name = validateSheetName(raw.name, seen);
          let id: string;
          if (raw.id !== undefined) {
            if (typeof raw.id !== 'string' || !raw.id.trim()) throw new Error('Sheet id must be text');
            id = raw.id.trim();
            if (ids.has(id)) throw new Error(`Duplicate sheet id: ${id}`);
          } else {
            id = nextSheetId(seen);
          }
          ids.add(id);
          validateGrid(raw.grid);
          validateChartList(raw.charts ?? []);
          validateFormatsMap(raw.formats ?? {});
          seen.push({ id, name, grid: raw.grid, charts: [] });
        });
        return;
      }
      void state;
      if (args.grid === undefined) throw new Error('A grid object is required');
      validateGrid(args.grid);
      validateChartList(args.charts ?? []);
      validateFormatsMap(args.formats ?? {});
    },
    apply: (state, args: ReplaceContentArgs) => {
      const base = normalizeSheetState(state);
      const title = args.title?.trim() || base.title;
      if (args.sheets) {
        const sheets: SheetTab[] = [];
        const ids = new Set<string>();
        args.sheets.forEach((raw, index) => {
          let id: string;
          if (raw.id !== undefined && raw.id.trim()) {
            id = raw.id.trim();
            if (ids.has(id)) throw new Error(`Duplicate sheet id: ${id}`);
          } else {
            id = nextSheetId(sheets);
          }
          ids.add(id);
          const sheet: SheetTab = {
            id,
            name: raw.name.trim(),
            grid: { ...raw.grid },
            charts: normalizeChartList(raw.charts ?? []),
          };
          const formats = cleanFormats(raw.formats ?? {});
          if (Object.keys(formats).length > 0) sheet.formats = formats;
          sheets.push(sheet);
          void index;
        });
        return { title, sheets };
      }
      const [first, ...rest] = base.sheets;
      const firstSheet: SheetTab = {
        ...first,
        grid: { ...(args.grid ?? {}) },
        charts: normalizeChartList(args.charts ?? []),
      };
      const firstFormats = cleanFormats(args.formats ?? {});
      if (Object.keys(firstFormats).length > 0) firstSheet.formats = firstFormats;
      else delete firstSheet.formats;
      return {
        title,
        sheets: [firstSheet, ...rest],
      };
    },
  },
];

export const sheetDocumentSpec: DocumentSpec<SheetDocumentState> = {
  id: 'sheet-1',
  app: 'sheets',
  title: 'Untitled sheet',
  initialState: initialSheetState,
  commands: sheetCommands,
  migrate: (saved) => normalizeSheetState(saved),
};
