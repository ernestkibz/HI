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
import { renameSheetRefsInFormula, type SheetResolver } from '../utils/spreadsheetEngine';

export interface SheetTab {
  id: string;
  name: string;
  grid: Record<string, string>;
  charts: SheetChart[];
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
    : [{ id: 'sheet-1', name: 'Sheet1', grid: record.grid, charts: record.charts }];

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
    sheets.push({ id, name, grid: cleanGrid(raw.grid), charts: cleanCharts(raw.charts) });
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

interface SheetRefArgs {
  sheet?: string;
}

interface ReplaceContentArgs {
  title?: string;
  grid?: Record<string, string>;
  charts?: SheetChart[];
  sheets?: Array<{
    id?: string;
    name: string;
    grid: Record<string, string>;
    charts?: SheetChart[];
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
      const index = workbook.sheets.findIndex((item) => item.id === sheet.id);
      const sheets = [...workbook.sheets];
      sheets.splice(index + 1, 0, copy);
      return { ...workbook, sheets };
    },
  },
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
          seen.push({ id, name, grid: raw.grid, charts: [] });
        });
        return;
      }
      void state;
      if (args.grid === undefined) throw new Error('A grid object is required');
      validateGrid(args.grid);
      validateChartList(args.charts ?? []);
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
          sheets.push({
            id,
            name: raw.name.trim(),
            grid: { ...raw.grid },
            charts: normalizeChartList(raw.charts ?? []),
          });
          void index;
        });
        return { title, sheets };
      }
      const [first, ...rest] = base.sheets;
      return {
        title,
        sheets: [
          {
            ...first,
            grid: { ...(args.grid ?? {}) },
            charts: normalizeChartList(args.charts ?? []),
          },
          ...rest,
        ],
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
