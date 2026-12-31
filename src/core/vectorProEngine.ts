import type { VectorShape } from './vectorDocument';

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface ShapeBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export function shapeBounds(shape: VectorShape): ShapeBounds {
  return {
    minX: shape.x,
    minY: shape.y,
    maxX: shape.x + shape.w,
    maxY: shape.y + shape.h,
    width: shape.w,
    height: shape.h,
  };
}

export function selectionBounds(shapes: readonly VectorShape[]): ShapeBounds | null {
  if (shapes.length === 0) return null;
  const bounds = shapes.map(shapeBounds);
  const minX = Math.min(...bounds.map((item) => item.minX));
  const minY = Math.min(...bounds.map((item) => item.minY));
  const maxX = Math.max(...bounds.map((item) => item.maxX));
  const maxY = Math.max(...bounds.map((item) => item.maxY));
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function alignShapes(
  shapes: readonly VectorShape[],
  mode: AlignMode,
): Record<string, Partial<Pick<VectorShape, 'x' | 'y'>>> {
  const bounds = selectionBounds(shapes);
  if (!bounds) return {};
  return Object.fromEntries(
    shapes.map((shape) => {
      let x = shape.x;
      let y = shape.y;
      if (mode === 'left') x = bounds.minX;
      if (mode === 'right') x = bounds.maxX - shape.w;
      if (mode === 'center') x = bounds.minX + (bounds.width - shape.w) / 2;
      if (mode === 'top') y = bounds.minY;
      if (mode === 'bottom') y = bounds.maxY - shape.h;
      if (mode === 'middle') y = bounds.minY + (bounds.height - shape.h) / 2;
      return [shape.id, { x: round(x), y: round(y) }];
    }),
  );
}

export function distributeShapes(
  shapes: readonly VectorShape[],
  axis: 'horizontal' | 'vertical',
): Record<string, Partial<Pick<VectorShape, 'x' | 'y'>>> {
  if (shapes.length < 3) return {};
  const bounds = selectionBounds(shapes)!;
  const sorted = [...shapes].sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));
  const totalSize = sorted.reduce((sum, shape) => sum + (axis === 'horizontal' ? shape.w : shape.h), 0);
  const gap = ((axis === 'horizontal' ? bounds.width : bounds.height) - totalSize) / (sorted.length - 1);
  let cursor = axis === 'horizontal' ? bounds.minX : bounds.minY;
  return Object.fromEntries(
    sorted.map((shape) => {
      const patch = axis === 'horizontal' ? { x: round(cursor) } : { y: round(cursor) };
      cursor += (axis === 'horizontal' ? shape.w : shape.h) + gap;
      return [shape.id, patch];
    }),
  );
}

export function snapValue(value: number, grid: number): number {
  if (!(grid > 0)) return value;
  return round(Math.round(value / grid) * grid);
}

export function resizeShape(
  shape: VectorShape,
  width: number,
  height: number,
  preserveAspect = false,
): Pick<VectorShape, 'w' | 'h'> {
  const safeWidth = Math.max(1, Math.min(10000, width));
  const safeHeight = Math.max(1, Math.min(10000, height));
  if (!preserveAspect || shape.w <= 0 || shape.h <= 0) return { w: round(safeWidth), h: round(safeHeight) };
  const ratio = shape.w / shape.h;
  return safeWidth / ratio <= safeHeight
    ? { w: round(safeWidth), h: round(safeWidth / ratio) }
    : { w: round(safeHeight * ratio), h: round(safeHeight) };
}

export function rotatePoint(x: number, y: number, degrees: number, cx: number, cy: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: round(cx + dx * Math.cos(radians) - dy * Math.sin(radians)),
    y: round(cy + dx * Math.sin(radians) + dy * Math.cos(radians)),
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
