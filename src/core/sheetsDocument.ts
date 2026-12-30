/**
 * Hi Sheets document model — the real, persisted sheet document (M1 slice).
 *
 * State is a plain grid of raw cell strings; formulas are evaluated by the
 * existing deterministic spreadsheet engine. Everything mutates through the
 * document host's registered commands.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import { chartRangeBounds, isSheetChartKind, type SheetChart } from './sheetCharts';

export interface SheetDocumentState {
  title: string;
  grid: Record<string, string>;
  /** Charts bound to cell ranges; absent in documents saved before charts. */
  charts?: SheetChart[];
}

export const SHEET_ROWS = 60;
export const SHEET_COLS = 12;

export const initialSheetState: SheetDocumentState = {
  title: 'Untitled sheet',
  grid: {},
};

const CELL_REF = /^[A-Z]+[1-9][0-9]*$/i;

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sheetCommands: CommandDefinition<SheetDocumentState, any>[] = [
  {
    name: 'sheet.setCell',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { cell: string; value: string }) => {
      if (!CELL_REF.test(args.cell)) throw new Error(`Invalid cell reference: ${args.cell}`);
      if (typeof args.value !== 'string') throw new Error('Cell value must be text');
    },
    apply: (state, args: { cell: string; value: string }) => ({
      ...state,
      grid: { ...state.grid, [args.cell.toUpperCase()]: args.value },
    }),
  },
  {
    name: 'sheet.clearCell',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { cell: string }) => {
      if (!CELL_REF.test(args.cell)) throw new Error(`Invalid cell reference: ${args.cell}`);
    },
    apply: (state, args: { cell: string }) => {
      const grid = { ...state.grid };
      delete grid[args.cell.toUpperCase()];
      return { ...state, grid };
    },
  },
  {
    name: 'sheet.replaceGrid',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { grid: Record<string, string> }) => {
      if (!args || typeof args.grid !== 'object' || args.grid === null) {
        throw new Error('A grid object is required');
      }
      for (const [ref, value] of Object.entries(args.grid)) {
        if (!CELL_REF.test(ref)) throw new Error(`Invalid cell reference: ${ref}`);
        if (typeof value !== 'string') throw new Error(`Cell ${ref} must be text`);
      }
    },
    apply: (state, args: { grid: Record<string, string> }) => ({
      ...state,
      grid: { ...args.grid },
    }),
  },
  {
    name: 'sheet.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Sheet title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
  {
    name: 'sheet.addChart',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; kind: string; title: string; range: string }) => {
      if (!args.id) throw new Error('A chart needs an id');
      if ((state.charts ?? []).some((chart) => chart.id === args.id)) {
        throw new Error(`A chart with id ${args.id} already exists`);
      }
      validateChart({
        id: args.id,
        kind: args.kind as SheetChart['kind'],
        title: args.title,
        range: args.range,
      });
    },
    apply: (state, args: { id: string; kind: SheetChart['kind']; title: string; range: string }) => ({
      ...state,
      charts: [
        ...(state.charts ?? []),
        { id: args.id, kind: args.kind, title: args.title.trim(), range: args.range.toUpperCase() },
      ],
    }),
  },
  {
    name: 'sheet.updateChart',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { chartId: string; kind?: string; title?: string; range?: string },
    ) => {
      const chart = (state.charts ?? []).find((item) => item.id === args.chartId);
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
      args: { chartId: string; kind?: SheetChart['kind']; title?: string; range?: string },
    ) => ({
      ...state,
      charts: (state.charts ?? []).map((chart) =>
        chart.id === args.chartId
          ? {
              ...chart,
              kind: args.kind ?? chart.kind,
              title: args.title !== undefined ? args.title.trim() : chart.title,
              range: args.range !== undefined ? args.range.toUpperCase() : chart.range,
            }
          : chart,
      ),
    }),
  },
  {
    name: 'sheet.removeChart',
    risk: 'write',
    reversible: true,
    validate: (state, args: { chartId: string }) => {
      if (!(state.charts ?? []).some((chart) => chart.id === args.chartId)) {
        throw new Error(`Unknown chart: ${args.chartId}`);
      }
    },
    apply: (state, args: { chartId: string }) => ({
      ...state,
      charts: (state.charts ?? []).filter((chart) => chart.id !== args.chartId),
    }),
  },
  {
    name: 'sheet.replaceContent',
    risk: 'write',
    reversible: true,
    validate: (
      _state,
      args: { title?: string; grid: Record<string, string>; charts?: SheetChart[] },
    ) => {
      if (!args || typeof args.grid !== 'object' || args.grid === null) {
        throw new Error('A grid object is required');
      }
      if (args.title !== undefined) {
        if (typeof args.title !== 'string' || !args.title.trim()) {
          throw new Error('Sheet title cannot be empty');
        }
      }
      for (const [ref, value] of Object.entries(args.grid)) {
        if (!CELL_REF.test(ref)) throw new Error(`Invalid cell reference: ${ref}`);
        if (typeof value !== 'string') throw new Error(`Cell ${ref} must be text`);
      }
      validateChartList(args.charts ?? []);
    },
    apply: (
      state,
      args: { title?: string; grid: Record<string, string>; charts?: SheetChart[] },
    ) => ({
      title: args.title?.trim() || state.title,
      grid: { ...args.grid },
      charts: (args.charts ?? []).map((chart) => ({
        ...chart,
        title: chart.title.trim(),
        range: chart.range.toUpperCase(),
      })),
    }),
  },
];

export const sheetDocumentSpec: DocumentSpec<SheetDocumentState> = {
  id: 'sheet-1',
  app: 'sheets',
  title: 'Untitled sheet',
  initialState: initialSheetState,
  commands: sheetCommands,
};
