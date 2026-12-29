import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DIMENSION_STYLE,
  formatDimensionBase,
  formatDimensionLabel,
  normalizeDimensionStyle,
} from '../src/lib/cad-dimension.ts';
import {
  addDimStyle, addEntity, createDrawing, setCurrentDimStyle, setDimStyle, writeDxf,
} from '../src/lib/drawing.ts';
import { parseDxf } from '../src/lib/dxf.ts';

test('decimal and scientific formats respect precision', () => {
  const style = { ...DEFAULT_DIMENSION_STYLE, precision: 3 };
  assert.equal(formatDimensionBase(12.3456, style), '12.346');
  assert.equal(formatDimensionBase(12.3456, { ...style, precision: 0 }), '12');
  assert.equal(formatDimensionBase(1234.5, { ...style, unitFormat: 'scientific' }), '1.235e+3');
});

test('architectural, engineering and fractional formats convert millimetres to imperial', () => {
  const base = { ...DEFAULT_DIMENSION_STYLE, precision: 2 };
  assert.equal(formatDimensionBase(304.8, { ...base, unitFormat: 'architectural' }), `1'-0"`);
  assert.equal(formatDimensionBase(317.5, { ...base, unitFormat: 'architectural' }), `1'-0 1/2"`);
  assert.equal(formatDimensionBase(304.8, { ...base, unitFormat: 'engineering' }), `1'-0.00"`);
  assert.equal(formatDimensionBase(317.5, { ...base, unitFormat: 'fractional' }), `12 1/2"`);
});

test('tolerance and alternate units are appended to the label', () => {
  const style = { ...DEFAULT_DIMENSION_STYLE, precision: 2, tolerance: 'symmetrical' as const, toleranceValue: 0.25 };
  assert.equal(formatDimensionLabel(100, style), '100.00 +/-0.25');
  const alternate = { ...DEFAULT_DIMENSION_STYLE, precision: 1, alternateUnits: true };
  assert.equal(formatDimensionLabel(254, alternate), '254.0 [10.000 in]');
});

test('style normalisation clamps precision and rejects unknown formats', () => {
  const style = normalizeDimensionStyle({ name: 'site', precision: 20, unitFormat: 'bogus' as never, toleranceValue: -1 });
  assert.equal(style.name, 'SITE');
  assert.equal(style.precision, 8);
  assert.equal(style.unitFormat, 'decimal');
  assert.equal(style.toleranceValue, 0);
  assert.equal(normalizeDimensionStyle({ name: '  ' }).name, 'STANDARD');
});

test('dimension styles add, patch and export with a DIMSTYLE table', () => {
  let drawing = createDrawing();
  assert.ok(drawing.dimStyles?.STANDARD);
  drawing = addDimStyle(drawing, 'site');
  assert.ok(drawing.dimStyles?.SITE);
  drawing = addDimStyle(drawing, 'SITE');
  assert.equal(Object.keys(drawing.dimStyles ?? {}).length, 2);
  drawing = setDimStyle(drawing, 'SITE', { precision: 1, unitFormat: 'engineering', alternateUnits: true });
  assert.equal(drawing.dimStyles?.SITE.precision, 1);
  assert.equal(drawing.dimStyles?.SITE.unitFormat, 'engineering');
  assert.equal(setCurrentDimStyle(drawing, 'SITE').currentDimStyle, 'SITE');
  assert.equal(setCurrentDimStyle(drawing, 'MISSING').currentDimStyle, 'STANDARD');

  drawing = addEntity(drawing, {
    type: 'dimension', layer: '0', points: [[0, 0], [304.8, 0]], offset: 5, text: '', dimStyle: 'SITE',
  });
  const text = writeDxf(drawing);
  assert.match(text, /\n2\nDIMSTYLE\n/);
  assert.match(text, /\n2\nSITE\n/);
  assert.match(text, /\n3\nSITE\n/);
  const parsed = parseDxf(text);
  const dimension = parsed.entities.find((entity) => entity.type === 'DIMENSION');
  assert.ok(dimension);
  assert.equal(dimension?.dimStyleName, 'SITE');
  assert.equal(dimension?.text, `1'-0.0" [12.000 in]`);
});

test('explicit dimension text overrides the style label', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, {
    type: 'dimension', layer: '0', points: [[0, 0], [10, 0]], offset: 2, text: 'CUSTOM',
  });
  const parsed = parseDxf(writeDxf(drawing));
  assert.equal(parsed.entities[0].text, 'CUSTOM');
});

test('radius and diameter dimensions measure and label from a centre and curve point', async () => {
  const { dimensionShape } = await import('../src/lib/cad-dimension.ts');
  const radius = dimensionShape({ kind: 'radius', points: [[0, 0], [30, 40]], offset: 0 });
  assert.ok(radius);
  assert.equal(radius.value, 50);
  assert.equal(radius.label, 'R50.00');
  assert.equal(radius.segments.length, 1);
  assert.deepEqual(radius.segments[0].from, [0, 0]);
  assert.deepEqual(radius.segments[0].to, [30, 40]);
  assert.deepEqual(radius.labelAt, [15, 20]);

  const diameter = dimensionShape({ kind: 'diameter', points: [[0, 0], [30, 40]], offset: 0 });
  assert.ok(diameter);
  assert.equal(diameter.value, 50);
  assert.equal(diameter.label, 'D50.00');
  assert.deepEqual(diameter.segments[0].from, [-30, -40]);
});

test('angular dimensions sweeps the shorter arc between two rays and reports degrees', async () => {
  const { dimensionShape, arcPoint } = await import('../src/lib/cad-dimension.ts');
  const shape = dimensionShape({ kind: 'angular', points: [[0, 0], [100, 0], [0, 100]], offset: 25 });
  assert.ok(shape);
  assert.ok(Math.abs(shape.value - Math.PI / 2) < 1e-9);
  assert.equal(shape.label, '90.00 deg');
  assert.ok(shape.arc);
  assert.equal(shape.arc.radius, 25);
  assert.equal(Math.round(shape.arc.startAngle * 1000) / 1000, 0);
  assert.equal(Math.round(shape.arc.endAngle * 1000) / 1000, Math.round((Math.PI / 2) * 1000) / 1000);
  const mid = arcPoint(shape.arc, Math.PI / 4);
  assert.ok(Math.abs(mid[0] - 17.6777) < 0.01);
  assert.ok(Math.abs(mid[1] - 17.6777) < 0.01);
  // clockwise sweep is measured positive as well
  const flipped = dimensionShape({ kind: 'angular', points: [[0, 0], [0, 100], [100, 0]], offset: 25 });
  assert.ok(flipped);
  assert.ok(Math.abs(flipped.value - Math.PI / 2) < 1e-9);
  assert.ok(flipped.arc && flipped.arc.startAngle < flipped.arc.endAngle);
  assert.equal(dimensionShape({ kind: 'angular', points: [[0, 0], [10, 0], [20, 0]], offset: 5 }), null);
});

test('ordinate dimensions report the axis offset and label the measured leg', async () => {
  const { dimensionShape } = await import('../src/lib/cad-dimension.ts');
  const y = dimensionShape({ kind: 'ordinate', points: [[10, 5], [40, 25]], offset: 0, axis: 'y' });
  assert.ok(y);
  assert.equal(y.value, 20);
  assert.equal(y.label, '20.00');
  assert.deepEqual(y.segments[0].to, [10, 25]);
  const x = dimensionShape({ kind: 'ordinate', points: [[10, 5], [40, 25]], offset: 0, axis: 'x' });
  assert.ok(x);
  assert.equal(x.value, 30);
  assert.deepEqual(x.segments[1].from, [40, 5]);
});

test('dimension kinds round-trip through DXF group 70 and render SVG labels', async () => {
  const { createDrawing, addEntity, writeDxf, importDrawing, previewDrawing } = await import('../src/lib/drawing.ts');
  const { parseDxf, renderDxfSvg } = await import('../src/lib/dxf.ts');
  const { dimensionKindFromDxf, DIMENSION_DXF_TYPE } = await import('../src/lib/cad-dimension.ts');
  assert.equal(dimensionKindFromDxf(4), 'radius');
  assert.equal(dimensionKindFromDxf(3), 'diameter');
  assert.equal(dimensionKindFromDxf(5), 'angular');
  assert.equal(dimensionKindFromDxf(6), 'ordinate');
  assert.equal(dimensionKindFromDxf(64 | 6), 'ordinate');
  assert.equal(DIMENSION_DXF_TYPE.angular, 2);

  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'dimension', layer: '0', points: [[0, 0], [30, 40]], offset: 0, dimKind: 'radius' });
  drawing = addEntity(drawing, { type: 'dimension', layer: '0', points: [[0, 0], [100, 0], [0, 100]], offset: 25, dimKind: 'angular' });
  drawing = addEntity(drawing, { type: 'dimension', layer: '0', points: [[10, 5], [40, 25]], offset: 0, dimKind: 'ordinate', dimAxis: 'x' });
  const dxf = writeDxf(drawing);
  const roundTripped = importDrawing(parseDxf(dxf));
  assert.deepEqual(roundTripped.entities.map((item) => item.dimKind), ['radius', 'angular', 'ordinate']);
  assert.deepEqual(roundTripped.entities[1].points, [[0, 0], [100, 0], [0, 100]]);
  assert.equal(roundTripped.entities[1].offset, 25);
  assert.equal(roundTripped.entities[2].dimAxis, 'x');

  const svg = renderDxfSvg(previewDrawing(drawing));
  assert.match(svg, /R50\.00/);
  assert.match(svg, /90\.00 deg/);
  assert.match(svg, />30\.00</);
});
