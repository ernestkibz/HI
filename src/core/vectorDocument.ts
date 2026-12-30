/**
 * Hi Vector document (M1 vertical slice): a flat list of shapes on a canvas.
 * Shapes are plain data so they save, undo and render to SVG deterministically.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export type VectorShapeKind = 'rect' | 'ellipse' | 'line' | 'text';

export const VECTOR_SHAPE_KINDS: readonly VectorShapeKind[] = ['rect', 'ellipse', 'line', 'text'];

export interface VectorShape {
  id: string;
  kind: VectorShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  text?: string;
}

export interface VectorDocumentState {
  title: string;
  width: number;
  height: number;
  shapes: VectorShape[];
}

export const initialVectorState: VectorDocumentState = {
  title: 'Untitled vector document',
  width: 800,
  height: 600,
  shapes: [
    {
      id: 'shape-1',
      kind: 'rect',
      x: 120,
      y: 120,
      w: 260,
      h: 160,
      fill: '#1d4ed8',
      stroke: '#0b1a33',
      strokeWidth: 2,
    },
    {
      id: 'shape-2',
      kind: 'text',
      x: 140,
      y: 160,
      w: 200,
      h: 32,
      fill: '#ffffff',
      stroke: 'none',
      strokeWidth: 0,
      text: 'Hi Vector',
    },
  ],
};

export function makeShape(kind: VectorShapeKind, id: string, index: number): VectorShape {
  const offset = 40 + (index % 6) * 30;
  const base = { id, kind, x: offset, y: offset, fill: '#1d4ed8', stroke: '#0b1a33', strokeWidth: 2 };
  if (kind === 'text') {
    return { ...base, w: 160, h: 28, fill: '#081224', stroke: 'none', strokeWidth: 0, text: 'Text' };
  }
  if (kind === 'line') {
    return { ...base, w: 160, h: 0, fill: 'none', stroke: '#0b1a33', strokeWidth: 2 };
  }
  return { ...base, w: 180, h: 120 };
}

function findShape(state: VectorDocumentState, id: string): VectorShape {
  const shape = state.shapes.find((item) => item.id === id);
  if (!shape) throw new Error(`Unknown shape: ${id}`);
  return shape;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const vectorCommands: CommandDefinition<VectorDocumentState, any>[] = [
  {
    name: 'vector.addShape',
    risk: 'write',
    reversible: true,
    validate: (state, args: { shape: VectorShape }) => {
      if (!args.shape?.id) throw new Error('A shape id is required');
      if (state.shapes.some((shape) => shape.id === args.shape.id)) {
        throw new Error(`Duplicate shape id: ${args.shape.id}`);
      }
      if (!VECTOR_SHAPE_KINDS.includes(args.shape.kind)) {
        throw new Error(`Unknown shape kind: ${String(args.shape.kind)}`);
      }
    },
    apply: (state, args: { shape: VectorShape }) => ({
      ...state,
      shapes: [...state.shapes, args.shape],
    }),
  },
  {
    name: 'vector.removeShape',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findShape(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      shapes: state.shapes.filter((shape) => shape.id !== args.id),
    }),
  },
  {
    name: 'vector.updateShape',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: Partial<VectorShape> }) => {
      const shape = findShape(state, args.id);
      const next = { ...shape, ...args.patch };
      for (const key of ['x', 'y', 'w', 'h', 'strokeWidth'] as const) {
        if (typeof next[key] !== 'number' || !Number.isFinite(next[key])) {
          throw new Error(`${key} must be a finite number`);
        }
      }
      if (next.w < 0 || next.h < 0) throw new Error('Width and height cannot be negative');
      if (next.strokeWidth < 0) throw new Error('Stroke width cannot be negative');
    },
    apply: (state, args: { id: string; patch: Partial<VectorShape> }) => ({
      ...state,
      shapes: state.shapes.map((shape) =>
        shape.id === args.id ? { ...shape, ...args.patch, id: shape.id } : shape,
      ),
    }),
  },
  {
    name: 'vector.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
];

export const vectorDocumentSpec: DocumentSpec<VectorDocumentState> = {
  id: 'vector-1',
  app: 'vector',
  title: 'Untitled vector document',
  initialState: initialVectorState,
  commands: vectorCommands,
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render the document to an SVG string (used for on-screen preview and export). */
export function vectorToSvg(state: VectorDocumentState): string {
  const parts: string[] = [];
  for (const shape of state.shapes) {
    if (shape.kind === 'rect') {
      parts.push(
        `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" />`,
      );
    } else if (shape.kind === 'ellipse') {
      parts.push(
        `<ellipse cx="${shape.x + shape.w / 2}" cy="${shape.y + shape.h / 2}" rx="${shape.w / 2}" ry="${shape.h / 2}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" />`,
      );
    } else if (shape.kind === 'line') {
      parts.push(
        `<line x1="${shape.x}" y1="${shape.y}" x2="${shape.x + shape.w}" y2="${shape.y + shape.h}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" />`,
      );
    } else {
      parts.push(
        `<text x="${shape.x}" y="${shape.y + shape.h}" fill="${shape.fill}" font-family="sans-serif" font-size="${shape.h}">${escapeXml(shape.text ?? '')}</text>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${state.width}" height="${state.height}" viewBox="0 0 ${state.width} ${state.height}">${parts.join('')}</svg>`;
}
