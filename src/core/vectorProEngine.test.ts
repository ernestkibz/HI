import test from 'node:test';
import assert from 'node:assert/strict';
import type { VectorShape } from './vectorDocument';
import {
  alignShapes,
  distributeShapes,
  resizeShape,
  rotatePoint,
  selectionBounds,
  shapeBounds,
  snapValue,
} from './vectorProEngine';

function shape(id: string, x: number, y: number, w: number, h: number): VectorShape {
  return { id, kind: 'rect', x, y, w, h, fill: '#1d4ed8', stroke: '#0f172a', strokeWidth: 1 };
}

test('shapeBounds reports position and size consistently', () => {
  assert.deepEqual(shapeBounds(shape('a', 2, 3, 7, 5)), { minX: 2, minY: 3, maxX: 9, maxY: 8, width: 7, height: 5 });
});

test('selectionBounds spans every selected shape and handles an empty list', () => {
  assert.equal(selectionBounds([]), null);
  assert.deepEqual(selectionBounds([shape('a', 2, 3, 7, 5), shape('b', 20, 1, 4, 10)]), {
    minX: 2, minY: 1, maxX: 24, maxY: 11, width: 22, height: 10,
  });
});

test('alignShapes aligns left, center and right against selection bounds', () => {
  const shapes = [shape('a', 0, 0, 10, 5), shape('b', 30, 10, 20, 5)];
  assert.deepEqual(alignShapes(shapes, 'left'), { a: { x: 0, y: 0 }, b: { x: 0, y: 10 } });
  assert.deepEqual(alignShapes(shapes, 'right'), { a: { x: 40, y: 0 }, b: { x: 30, y: 10 } });
  assert.deepEqual(alignShapes(shapes, 'center'), { a: { x: 20, y: 0 }, b: { x: 15, y: 10 } });
});

test('alignShapes aligns top, middle and bottom', () => {
  const shapes = [shape('a', 0, 0, 10, 5), shape('b', 30, 10, 20, 20)];
  assert.deepEqual(alignShapes(shapes, 'top'), { a: { x: 0, y: 0 }, b: { x: 30, y: 0 } });
  assert.deepEqual(alignShapes(shapes, 'bottom'), { a: { x: 0, y: 25 }, b: { x: 30, y: 10 } });
  assert.deepEqual(alignShapes(shapes, 'middle'), { a: { x: 0, y: 12.5 }, b: { x: 30, y: 5 } });
});

test('distributeShapes creates equal gaps and refuses fewer than three shapes', () => {
  const shapes = [shape('a', 0, 0, 10, 10), shape('b', 50, 0, 10, 10), shape('c', 20, 0, 10, 10)];
  assert.deepEqual(distributeShapes(shapes, 'horizontal'), {
    a: { x: 0 }, c: { x: 25 }, b: { x: 50 },
  });
  assert.deepEqual(distributeShapes(shapes.slice(0, 2), 'horizontal'), {});
});

test('snapValue snaps to the grid and ignores a non-positive grid', () => {
  assert.equal(snapValue(13.4, 5), 15);
  assert.equal(snapValue(12.1, 5), 10);
  assert.equal(snapValue(13.4, 0), 13.4);
});

test('resizeShape clamps size and can preserve aspect ratio', () => {
  assert.deepEqual(resizeShape(shape('a', 0, 0, 20, 10), 40, 15), { w: 40, h: 15 });
  assert.deepEqual(resizeShape(shape('a', 0, 0, 20, 10), 40, 15, true), { w: 30, h: 15 });
  assert.deepEqual(resizeShape(shape('a', 0, 0, 20, 10), -3, 0), { w: 1, h: 1 });
});

test('rotatePoint rotates around a pivot without mutating inputs', () => {
  assert.deepEqual(rotatePoint(10, 0, 90, 0, 0), { x: 0, y: 10 });
  assert.ok(Math.abs(rotatePoint(10, 0, 45, 0, 0).x - 7.071) < 0.001);
});
