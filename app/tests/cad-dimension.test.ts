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
