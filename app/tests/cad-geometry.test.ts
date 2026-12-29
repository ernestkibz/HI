import assert from 'node:assert/strict';
import test from 'node:test';
import {
  angleBisector,
  arcFromThreePoints,
  circleFromThreePoints,
  circleFromTwoPoints,
  collectSnapCandidates,
  distance,
  lineLineIntersection,
  offsetLine,
  orthoConstrain,
  parsePointInput,
  perpendicularThrough,
  polarConstrain,
  polygonPoints,
  snapPoint,
} from '../src/lib/cad-geometry.ts';
import { addEntity, createDrawing } from '../src/lib/drawing.ts';

test('coordinate entry supports absolute, relative and polar forms', () => {
  assert.deepEqual(parsePointInput('10,20'), { x: 10, y: 20 });
  assert.deepEqual(parsePointInput('@5,-2', { x: 1, y: 1 }), { x: 6, y: -1 });
  const polar = parsePointInput('10<90');
  assert.ok(polar && Math.abs(polar.x) < 1e-9 && Math.abs(polar.y - 10) < 1e-9);
  const relativePolar = parsePointInput('@5<180', { x: 3, y: 4 });
  assert.ok(relativePolar && Math.abs(relativePolar.x - -2) < 1e-9 && Math.abs(relativePolar.y - 4) < 1e-9);
  assert.equal(parsePointInput('nonsense'), null);
});

test('ortho and polar constraints project the point', () => {
  const start = { x: 0, y: 0 };
  assert.deepEqual(orthoConstrain(start, { x: 10, y: 3 }), { x: 10, y: 0 });
  assert.deepEqual(orthoConstrain(start, { x: 2, y: 9 }), { x: 0, y: 9 });
  const polar = polarConstrain(start, { x: 10, y: 1 }, 15);
  assert.ok(Math.abs(polar.y) < 1e-9 && Math.abs(polar.x - Math.hypot(10, 1)) < 1e-9);
});

test('line intersections and parallel/perpendicular construction', () => {
  const crossing = lineLineIntersection({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
  assert.deepEqual(crossing, { x: 5, y: 5 });
  assert.equal(lineLineIntersection({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }), null);
  const [p1, p2] = offsetLine({ x: 0, y: 0 }, { x: 10, y: 0 }, 2);
  assert.deepEqual(p1, { x: 0, y: 2 });
  assert.deepEqual(p2, { x: 10, y: 2 });
  const [from, to] = perpendicularThrough({ x: 4, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.deepEqual(from, { x: 4, y: 5 });
  assert.ok(Math.abs(to.x - 4) < 1e-9 && Math.abs(to.y) < 1e-9);
  const [vertex, tip] = angleBisector({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }, 10);
  assert.deepEqual(vertex, { x: 0, y: 0 });
  assert.ok(Math.abs(tip.x - tip.y) < 1e-9 && tip.x > 0);
});

test('circle and arc constructors', () => {
  const two = circleFromTwoPoints({ x: 0, y: 0 }, { x: 10, y: 0 });
  assert.deepEqual(two.center, { x: 5, y: 0 });
  assert.equal(two.radius, 5);
  const three = circleFromThreePoints({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
  assert.ok(three && Math.abs(three.center.x) < 1e-9 && Math.abs(three.center.y) < 1e-9);
  assert.ok(three && Math.abs(three.radius - 1) < 1e-9);
  assert.equal(circleFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }), null);
  const arc = arcFromThreePoints({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, 8);
  assert.equal(arc?.length, 9);
  assert.ok(arc && Math.abs(distance({ x: arc[4][0], y: arc[4][1] }, { x: 0, y: 0 }) - 1) < 1e-6);
  assert.equal(arcFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }), null);
});

test('polygon points respect sides and circumscription', () => {
  const square = polygonPoints({ x: 0, y: 0 }, 4, 10);
  assert.equal(square.length, 4);
  for (const [x, y] of square) assert.ok(Math.abs(Math.hypot(x, y) - 10) < 1e-9);
  const outer = polygonPoints({ x: 0, y: 0 }, 4, 10, { circumscribed: true });
  const side = distance({ x: outer[0][0], y: outer[0][1] }, { x: outer[1][0], y: outer[1][1] });
  assert.ok(Math.abs(side - 20) < 1e-6);
});

test('object snap picks the nearest endpoint, midpoint, center or intersection', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [10, 0]] });
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[3, -6], [3, 5]] });
  drawing = addEntity(drawing, { type: 'circle', layer: '0', points: [[0, 20]], radius: 2 });
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[30, 10], [34, 10]] });
  const candidates = collectSnapCandidates(drawing);
  const endpoint = snapPoint({ x: 0.2, y: -0.1 }, candidates, { tolerance: 1 });
  assert.equal(endpoint?.kind, 'endpoint');
  assert.deepEqual(endpoint?.point, { x: 0, y: 0 });
  const midpoint = snapPoint({ x: 32.1, y: 10.2 }, candidates, { tolerance: 1 });
  assert.equal(midpoint?.kind, 'midpoint');
  assert.deepEqual(midpoint?.point, { x: 32, y: 10 });
  const center = snapPoint({ x: 0.3, y: 19.8 }, candidates, { tolerance: 1 });
  assert.equal(center?.kind, 'center');
  const crossing = snapPoint({ x: 3.1, y: 0.1 }, candidates, { tolerance: 0.5 });
  assert.equal(crossing?.kind, 'intersection');
  assert.equal(snapPoint({ x: 100, y: 100 }, candidates, { tolerance: 1 }), null);
  const grid = snapPoint({ x: 12.4, y: 7.6 }, candidates, { tolerance: 1, kinds: ['grid'], grid: 5 });
  assert.deepEqual(grid?.point, { x: 10, y: 10 });
});
