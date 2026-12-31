import test from 'node:test';
import assert from 'node:assert/strict';
import {
  angleDeg,
  applyOrtho,
  cadBounds,
  collectOsnapPoints,
  distance,
  distance2,
  entityLength,
  hitTestCadEntity,
  measureCadEntity,
  mirrorEntity,
  offsetEntity,
  parseProCadCommand,
  polygonArea,
  rotateEntity,
  snapCadPoint,
  solveSnap,
  transformCadEntity,
} from './cadProEngine';
import type { CadEntity } from './cadDocument';

test('move and rotate preserve geometry', () => {
  const line: CadEntity = {
    id: 'l',
    layer: 'A-WALL',
    kind: 'line',
    start: { x: 0, y: 0 },
    end: { x: 100, y: 0 },
  };
  const moved = transformCadEntity(line, { kind: 'move', dx: 50, dy: 60 });
  assert.deepEqual(moved.kind === 'line' && moved.end, { x: 150, y: 60 });
  const rotated = transformCadEntity(line, { kind: 'rotate', angle: 90 });
  assert.ok(rotated.kind === 'line' && Math.abs(rotated.end.x) < 1e-9 && Math.abs(rotated.end.y - 100) < 1e-9);
});

test('mirroring swaps arc winding and reflects its center', () => {
  const arc: CadEntity = {
    id: 'a',
    layer: 'A-WALL',
    kind: 'arc',
    center: { x: 10, y: 0 },
    radius: 5,
    startAngle: 0,
    endAngle: 90,
  };
  const mirrored = transformCadEntity(arc, { kind: 'mirror-x', axis: 0 });
  assert.ok(mirrored.kind === 'arc');
  if (mirrored.kind !== 'arc') return;
  assert.deepEqual(mirrored.center, { x: -10, y: 0 });
  assert.equal(mirrored.startAngle, 90);
  assert.equal(mirrored.endAngle, 180);
});

test('scaling a circle scales radius but keeps its location', () => {
  const circle: CadEntity = { id: 'c', layer: '0', kind: 'circle', center: { x: 5, y: 5 }, radius: 10 };
  const scaled = transformCadEntity(circle, { kind: 'scale', factor: 2, center: { x: 0, y: 0 } });
  assert.ok(scaled.kind === 'circle' && scaled.radius === 20 && scaled.center.x === 10);
});

test('bounds cover circles and closed polylines', () => {
  const bounds = cadBounds([
    { id: 'c', layer: '0', kind: 'circle', center: { x: 0, y: 0 }, radius: 10 },
    {
      id: 'p',
      layer: '0',
      kind: 'polyline',
      closed: true,
      points: [
        { x: 20, y: 10 },
        { x: 30, y: 20 },
        { x: 40, y: 0 },
      ],
    },
  ]);
  assert.equal(bounds.minX, -10);
  assert.equal(bounds.maxX, 40);
  assert.equal(bounds.minY, -10);
  assert.equal(bounds.maxY, 20);
});

test('picking respects tolerance for line and polyline edges', () => {
  const line: CadEntity = {
    id: 'l',
    layer: '0',
    kind: 'line',
    start: { x: 0, y: 0 },
    end: { x: 100, y: 0 },
  };
  assert.equal(hitTestCadEntity(line, { x: 50, y: 2 }, 3), true);
  assert.equal(hitTestCadEntity(line, { x: 50, y: 9 }, 3), false);
  const polyline: CadEntity = {
    id: 'p',
    layer: '0',
    kind: 'polyline',
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
  };
  assert.equal(hitTestCadEntity(polyline, { x: 0, y: 50 }, 3), true);
});

test('snap rounds to grid and ortho locks to the stronger axis', () => {
  assert.deepEqual(snapCadPoint({ x: 23, y: 38 }, { grid: 10, ortho: false }), { x: 20, y: 40 });
  assert.deepEqual(
    snapCadPoint({ x: 31, y: 18 }, { grid: 10, ortho: true, origin: { x: 0, y: 0 } }),
    { x: 30, y: 0 },
  );
  assert.deepEqual(
    snapCadPoint({ x: 8, y: 37 }, { grid: 10, ortho: true, origin: { x: 0, y: 0 } }),
    { x: 0, y: 40 },
  );
});

test('pro CAD geometry helpers measure and constrain precisely', () => {
  assert.equal(distance2({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.equal(angleDeg({ x: 0, y: 0 }, { x: 0, y: 5 }), 90);
  assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]), 25);
  assert.deepEqual(applyOrtho({ x: 0, y: 0 }, { x: 100, y: 20 }), { x: 100, y: 0 });
  assert.equal(entityLength({ id: 'l', layer: '0', kind: 'line', start: { x: 0, y: 0 }, end: { x: 6, y: 8 } }), 10);
});

test('objects snap before grid and ortho', () => {
  const points = collectOsnapPoints([
    { id: 'l', layer: '0', kind: 'line', start: { x: 0, y: 0 }, end: { x: 200, y: 0 } },
  ]);
  const endpoint = solveSnap(
    { x: 3, y: 2 },
    { grid: 100, ortho: true, origin: { x: 0, y: 0 }, osnap: true, tolerance: 10, snapPoints: points },
  );
  assert.equal(endpoint.kind, 'endpoint');
  assert.deepEqual(endpoint.point, { x: 0, y: 0 });
  const grid = solveSnap(
    { x: 43, y: 18 },
    { grid: 100, ortho: true, origin: { x: 0, y: 0 }, osnap: false, tolerance: 10 },
  );
  assert.equal(grid.kind, 'ortho');
  assert.deepEqual(grid.point, { x: 0, y: 0 });
});

test('rotate, mirror and offset return new geometry', () => {
  const line = { id: 'l', layer: '0', kind: 'line' as const, start: { x: 0, y: 0 }, end: { x: 10, y: 0 } };
  const rotated = rotateEntity(line, 45);
  assert.ok(rotated.kind === 'line' && Math.abs(rotated.end.x - 7.071) < 0.01);
  const mirrored = mirrorEntity(line, 'y', 0);
  assert.ok(mirrored.kind === 'line' && mirrored.start.y === 0);
  const offset = offsetEntity(line, 5);
  assert.ok(offset.kind === 'line' && Math.abs(offset.start.y - 5) < 1e-9);
});

test('the command line parses complete, invalid and action commands', () => {
  assert.deepEqual(parseProCadCommand('RECT 400,300 2400,1800'), {
    type: 'rect',
    corner: { x: 400, y: 300 },
    width: 2400,
    height: 1800,
  });
  const circle = parseProCadCommand('CIRCLE 1200,800 350');
  assert.ok(circle.type === 'circle' && circle.radius === 350);
  const pline = parseProCadCommand('PLINE 0,0 100,0 100,100 CLOSE');
  assert.ok(pline.type === 'polyline' && pline.closed && pline.points.length === 3);
  assert.equal(parseProCadCommand('OFFSET 250').type, 'offset');
  assert.equal(parseProCadCommand('HELP').type, 'help');
  assert.equal(parseProCadCommand(''.concat('ROTATE')).type, 'invalid');
  assert.equal(parseProCadCommand('CIRCLE 0,0').type, 'invalid');
});

test('measurements report true length, circle area and polygon closure', () => {
  const line = measureCadEntity({
    id: 'l',
    layer: '0',
    kind: 'line',
    start: { x: 0, y: 0 },
    end: { x: 3, y: 4 },
  });
  assert.equal(line.length, 5);
  const circle = measureCadEntity({ id: 'c', layer: '0', kind: 'circle', center: { x: 0, y: 0 }, radius: 10 });
  assert.ok(circle.area !== null && Math.abs(circle.area - Math.PI * 100) < 1e-6);
  const square = measureCadEntity({
    id: 'p',
    layer: '0',
    kind: 'polyline',
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  });
  assert.equal(square.length, 40);
  assert.equal(square.area, 100);
  assert.ok(distance({ x: 0, y: 0 }, { x: 0, y: 0 }) === 0);
});
