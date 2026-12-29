import assert from 'node:assert/strict';
import test from 'node:test';
import { hatchPatternLines } from '../src/lib/cad-hatch.ts';
import { addEntity, createDrawing, importDrawing, writeDxf } from '../src/lib/drawing.ts';
import { parseDxf, renderDxfSvg } from '../src/lib/dxf.ts';

const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];

test('solid hatches produce no pattern lines', () => {
  assert.deepEqual(hatchPatternLines(square, 'SOLID'), []);
  assert.deepEqual(hatchPatternLines([[0, 0], [1, 0]], 'ANSI31'), []);
});

test('ANSI31 lines stay inside the boundary and run at 45 degrees', () => {
  const lines = hatchPatternLines(square, 'ANSI31');
  assert.ok(lines.length > 0);
  for (const line of lines) {
    for (const [x, y] of [line.from, line.to]) {
      assert.ok(x >= -1e-9 && x <= 10 + 1e-9 && y >= -1e-9 && y <= 10 + 1e-9, `point ${x},${y} outside`);
    }
    const angle = (Math.atan2(line.to[1] - line.from[1], line.to[0] - line.from[0]) * 180) / Math.PI;
    assert.ok(Math.abs(Math.abs(angle) - 45) < 1e-6, `angle ${angle}`);
  }
});

test('ANGLE and SCALE change the pattern; ANSI37 adds a second family', () => {
  const lines = hatchPatternLines(square, 'ANSI31', { angle: 30 });
  const expected = 75;
  for (const line of lines) {
    const angle = (Math.atan2(line.to[1] - line.from[1], line.to[0] - line.from[0]) * 180) / Math.PI;
    const normalised = ((angle % 180) + 180) % 180;
    assert.ok(Math.abs(normalised - expected) < 1e-6 || Math.abs(normalised - (expected - 180)) < 1e-6);
  }
  const normal = hatchPatternLines(square, 'ANSI31', { scale: 1 });
  const scaled = hatchPatternLines(square, 'ANSI31', { scale: 2 });
  assert.ok(scaled.length < normal.length);
  const cross = hatchPatternLines(square, 'ANSI37');
  assert.ok(cross.length > normal.length);
  const grid = hatchPatternLines(square, 'GRID');
  assert.ok(grid.some((line) => Math.abs(line.from[1] - line.to[1]) < 1e-9));
  assert.ok(grid.some((line) => Math.abs(line.from[0] - line.to[0]) < 1e-9));
  const dots = hatchPatternLines(square, 'DOTS');
  assert.ok(dots.length > 0);
  for (const line of dots) {
    const length = Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]);
    assert.ok(length < 1);
  }
});

test('hatch pattern, scale and angle round-trip through DXF and render', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, {
    type: 'hatch', layer: '0', points: square, closed: true, pattern: 'ANSI31', patternScale: 2, patternAngle: 30,
  });
  const text = writeDxf(drawing);
  assert.match(text, /\n2\nANSI31\n/);
  const parsed = parseDxf(text);
  const hatch = parsed.entities[0];
  assert.equal(hatch.pattern, 'ANSI31');
  assert.equal(hatch.patternScale, 2);
  assert.equal(hatch.patternAngle, 30);
  const imported = importDrawing(parsed);
  assert.equal(imported.entities[0].pattern, 'ANSI31');
  assert.equal(imported.entities[0].patternScale, 2);
  const svg = renderDxfSvg(parsed);
  assert.match(svg, /<path d="M/);
  assert.match(svg, /fill="none"/);
});
