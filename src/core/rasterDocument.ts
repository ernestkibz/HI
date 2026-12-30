/**
 * Hi Raster document (M1 vertical slice).
 *
 * The document is a compact paint program: a background plus an ordered list
 * of flat fill operations. Preview and export both come from the same op list,
 * so what you see is what the PNG contains.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export type RasterOpKind = 'rect' | 'ellipse';

export const RASTER_OP_KINDS: readonly RasterOpKind[] = ['rect', 'ellipse'];

export interface RasterOp {
  id: string;
  kind: RasterOpKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export interface RasterDocumentState {
  title: string;
  width: number;
  height: number;
  background: string;
  ops: RasterOp[];
}

export const initialRasterState: RasterDocumentState = {
  title: 'Untitled raster document',
  width: 640,
  height: 480,
  background: '#0b1a33',
  ops: [
    { id: 'op-1', kind: 'ellipse', x: 170, y: 90, w: 300, h: 300, color: '#1d4ed8' },
    { id: 'op-2', kind: 'rect', x: 60, y: 360, w: 520, h: 60, color: '#38bdf8' },
  ],
};

export function makeRasterOp(kind: RasterOpKind, id: string, index: number): RasterOp {
  const offset = 40 + (index % 5) * 28;
  return {
    id,
    kind,
    x: offset,
    y: offset,
    w: 160,
    h: 120,
    color: index % 2 === 0 ? '#38bdf8' : '#f97316',
  };
}

function findOp(state: RasterDocumentState, id: string): RasterOp {
  const op = state.ops.find((item) => item.id === id);
  if (!op) throw new Error(`Unknown paint operation: ${id}`);
  return op;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rasterCommands: CommandDefinition<RasterDocumentState, any>[] = [
  {
    name: 'raster.addOp',
    risk: 'write',
    reversible: true,
    validate: (state, args: { op: RasterOp }) => {
      if (!args.op?.id) throw new Error('An operation id is required');
      if (state.ops.some((op) => op.id === args.op.id)) {
        throw new Error(`Duplicate operation id: ${args.op.id}`);
      }
      if (!RASTER_OP_KINDS.includes(args.op.kind)) {
        throw new Error(`Unknown operation kind: ${String(args.op.kind)}`);
      }
    },
    apply: (state, args: { op: RasterOp }) => ({ ...state, ops: [...state.ops, args.op] }),
  },
  {
    name: 'raster.removeOp',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findOp(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      ops: state.ops.filter((op) => op.id !== args.id),
    }),
  },
  {
    name: 'raster.updateOp',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: Partial<RasterOp> }) => {
      const op = findOp(state, args.id);
      const next = { ...op, ...args.patch };
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        if (typeof next[key] !== 'number' || !Number.isFinite(next[key])) {
          throw new Error(`${key} must be a finite number`);
        }
      }
      if (next.w <= 0 || next.h <= 0) throw new Error('Width and height must be greater than 0');
    },
    apply: (state, args: { id: string; patch: Partial<RasterOp> }) => ({
      ...state,
      ops: state.ops.map((op) => (op.id === args.id ? { ...op, ...args.patch, id: op.id } : op)),
    }),
  },
  {
    name: 'raster.setBackground',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { color: string }) => {
      if (!args.color.trim()) throw new Error('Background colour cannot be empty');
    },
    apply: (state, args: { color: string }) => ({ ...state, background: args.color }),
  },
  {
    name: 'raster.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
];

export const rasterDocumentSpec: DocumentSpec<RasterDocumentState> = {
  id: 'raster-1',
  app: 'raster',
  title: 'Untitled raster document',
  initialState: initialRasterState,
  commands: rasterCommands,
};

export interface RasterContext2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number): void;
  fill(): void;
}

/** Draw the whole document into a 2D context (shared by preview and PNG export). */
export function drawRasterDocument(state: RasterDocumentState, ctx: RasterContext2D): void {
  ctx.fillStyle = state.background;
  ctx.fillRect(0, 0, state.width, state.height);
  for (const op of state.ops) {
    ctx.fillStyle = op.color;
    if (op.kind === 'rect') {
      ctx.fillRect(op.x, op.y, op.w, op.h);
    } else {
      ctx.beginPath();
      ctx.ellipse(op.x + op.w / 2, op.y + op.h / 2, op.w / 2, op.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
