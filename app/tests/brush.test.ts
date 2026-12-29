import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BRUSH_CONFIG_PATH,
  DEFAULT_BRUSHES,
  normalizeBrushPreset,
  parseBrushPresets,
  serializeBrushPresets,
  stampPoints,
} from '../src/lib/brush.ts';

test('brush configuration round-trips and clamps unsafe values', () => {
  const custom = {
    ...DEFAULT_BRUSHES[0],
    id: 'mine',
    label: 'My brush',
    size: 9999,
    hardness: -2,
    opacity: 4,
    spacing: 0.001,
    color: 'not-a-colour',
  };
  const parsed = parseBrushPresets(serializeBrushPresets([custom]));
  assert.equal(parsed[0].id, 'mine');
  assert.equal(parsed[0].size, 400);
  assert.equal(parsed[0].hardness, 0);
  assert.equal(parsed[0].opacity, 1);
  assert.equal(parsed[0].spacing, 0.05);
  assert.equal(parsed[0].color, DEFAULT_BRUSHES[0].color);
  assert.equal(BRUSH_CONFIG_PATH, '.hi/brushes.json');
});

test('malformed brush configuration falls back to defaults', () => {
  assert.equal(parseBrushPresets('not json').length, DEFAULT_BRUSHES.length);
  assert.equal(parseBrushPresets('{"presets":[]}').length, DEFAULT_BRUSHES.length);
  const duplicate = parseBrushPresets(JSON.stringify({ presets: [{ id: 'a' }, { id: 'a' }] }));
  assert.notEqual(duplicate[0].id, duplicate[1].id);
});

test('stamp interpolation ends at the cursor and respects spacing', () => {
  const points = stampPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, 10, 0.5);
  assert.ok(points.length >= 2);
  assert.deepEqual(points.at(-1), { x: 10, y: 0 });
  assert.ok(points[0].x > 0 && points[0].x <= 5);
});

test('normalize preserves a valid preset without mutation', () => {
  const source = { ...DEFAULT_BRUSHES[2] };
  assert.deepEqual(normalizeBrushPreset(source, DEFAULT_BRUSHES[0]), source);
});
