/**
 * Hi Sheets document model — the real, persisted sheet document (M1 slice).
 *
 * State is a plain grid of raw cell strings; formulas are evaluated by the
 * existing deterministic spreadsheet engine. Everything mutates through the
 * document host's registered commands.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export interface SheetDocumentState {
  title: string;
  grid: Record<string, string>;
}

export const SHEET_ROWS = 60;
export const SHEET_COLS = 12;

export const initialSheetState: SheetDocumentState = {
  title: 'Untitled sheet',
  grid: {},
};

const CELL_REF = /^[A-Z]+[1-9][0-9]*$/;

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
];

export const sheetDocumentSpec: DocumentSpec<SheetDocumentState> = {
  id: 'sheet-1',
  app: 'sheets',
  title: 'Untitled sheet',
  initialState: initialSheetState,
  commands: sheetCommands,
};
