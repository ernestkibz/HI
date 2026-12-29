import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arrayEntity,
  filletLines,
  mirrorEntity,
  mirrorPoint,
  offsetEntity,
  rotateEntity,
  rotatePoint,
  scaleEntity,
  scalePoint,
  trimLine,
} from '../src/lib/cad-modify.ts';
import { addEntity, createDrawing } from '../src/lib/drawing.ts';

test('rotate, scale and mirror transform points and entities', () => {
  const rotated = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
  assert.ok(Math.abs(rotated.x) < 1e-9 && Math.abs(rotated.y - 10) < 1e-9);
  const scaled = scalePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 2);
  assert.deepEqual(scaled, { x: 20, y: 0 });
  const mirrored = mirrorPoint({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.deepEqual(mirrored, { x: 3, y: -4 });

  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [10, 0]] });
  const line = drawing.entities[0];
  const rotatedLine = rotateEntity(line, { x: 0, y: 0 }, 90);
  assert.ok(Math.abs(rotatedLine.points[1][0]) < 1e-9 && Math.abs(rotatedLine.points[1][1] - 10) < 1e-9);
  const scaledLine = scaleEntity(line, { x: 0, y: 0 }, 3);
  assert.deepEqual(scaledLine.points[1], [30, 0]);
  const mirroredLine = mirrorEntity(line, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.deepEqual(mirroredLine.points[1], [10, 0]);

  drawing = addEntity(drawing, { type: 'circle', layer: '0', points: [[5, 5]], radius: 2 });
  const circle = drawing.entities[1];
  assert.equal(scaleEntity(circle, { x: 0, y: 0 }, 2).radius, 4);
  assert.equal(mirrorEntity(circle, { x: 0, y: 0 }, { x: 10, y: 0 }).radius, 2);

  drawing = addEntity(drawing, { type: 'text', layer: '0', points: [[0, 0]], text: 'Hi', height: 2 });
  const text = drawing.entities[2];
  assert.equal(rotateEntity(text, { x: 0, y: 0 }, 30).rotation, 30);
  assert.equal(scaleEntity(text, { x: 0, y: 0 }, 2).height, 4);
});

test('offset covers lines, circles and polylines', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [10, 0]] });
  const line = drawing.entities[0];
  const offsetLine = offsetEntity(line, 2);
  assert.deepEqual(offsetLine?.points, [[0, 2], [10, 2]]);

  drawing = addEntity(drawing, { type: 'circle', layer: '0', points: [[0, 0]], radius: 5 });
  const circle = drawing.entities[1];
  assert.equal(offsetEntity(circle, 2)?.radius, 7);
  assert.equal(offsetEntity(circle, -6), null);

  drawing = addEntity(drawing, { type: 'polyline', layer: '0', points: [[0, 0], [10, 0], [10, 10]] });
  const polyline = drawing.entities[2];
  const offsetPolyline = offsetEntity(polyline, 1);
  assert.equal(offsetPolyline?.points.length, 3);
  assert.deepEqual(offsetPolyline!.points[1], [9, 1]);
  assert.equal(offsetEntity({ ...polyline, type: 'text' }, 1), null);
});

test('rectangular arrays produce rows and columns without the original', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'circle', layer: '0', points: [[0, 0]], radius: 1 });
  const copies = arrayEntity(drawing.entities[0], { rows: 2, columns: 3, spacingX: 10, spacingY: 5 });
  assert.equal(copies.length, 5);
  const positions = copies.map((copy) => copy.points[0]);
  assert.deepEqual(positions, [[10, 0], [20, 0], [0, 5], [10, 5], [20, 5]]);
});

test('trim keeps the part opposite the pick point', () => {
  const start = { x: 0, y: 0 };
  const end = { x: 10, y: 0 };
  const cut1 = { x: 4, y: -5 };
  const cut2 = { x: 4, y: 5 };
  const removedRight = trimLine(start, end, cut1, cut2, { x: 8, y: 0 });
  assert.deepEqual(removedRight, [start, { x: 4, y: 0 }]);
  const removedLeft = trimLine(start, end, cut1, cut2, { x: 1, y: 0 });
  assert.deepEqual(removedLeft, [{ x: 4, y: 0 }, end]);
  assert.equal(
    trimLine(start, end, { x: 0, y: 1 }, { x: 10, y: 1 }, { x: 1, y: 0 }),
    null,
  );
});

test('fillet builds a tangent arc between two lines', () => {
  const result = filletLines(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 10 },
    2,
  );
  assert.ok(result);
  assert.ok(Math.abs(result!.center.x - 2) < 1e-9 && Math.abs(result!.center.y - 2) < 1e-9);
  assert.ok(Math.abs(result!.tangent1.x - 2) < 1e-9 && Math.abs(result!.tangent1.y) < 1e-9);
  assert.ok(Math.abs(result!.tangent2.x) < 1e-9 && Math.abs(result!.tangent2.y - 2) < 1e-9);
  assert.ok(result!.arc.length >= 2);
  for (const [x, y] of result!.arc) {
    assert.ok(Math.abs(Math.hypot(x - 2, y - 2) - 2) < 1e-6);
  }
  assert.equal(filletLines({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, 1), null);
  assert.equal(filletLines({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 }, 0), null);
});
