import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BRUSH_CONFIG_PATH,
  DEFAULT_BRUSHES,
  brushDabsAt,
  jitterColor,
  mulberry32,
  normalizeBrushPreset,
  parseBrushPresets,
  serializeBrushPresets,
  stabilizePoint,
  stampPoints,
  strokeDabs,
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

test('dynamics fields round-trip and are clamped', () => {
  const custom = {
    ...DEFAULT_BRUSHES[0],
    id: 'dyn',
    flow: 5,
    angle: 999,
    roundness: 0,
    tip: 'fan',
    scatter: 0.5,
    scatterCount: 99,
    opacityJitter: -1,
    hueJitter: 2,
    brightnessJitter: 0.3,
    stabilizer: 1,
  };
  const parsed = parseBrushPresets(serializeBrushPresets([custom]))[0];
  assert.equal(parsed.flow, 1);
  assert.equal(parsed.angle, 180);
  assert.equal(parsed.roundness, 0.05);
  assert.equal(parsed.tip, 'fan');
  assert.equal(parsed.scatter, 0.5);
  assert.equal(parsed.scatterCount, 8);
  assert.equal(parsed.opacityJitter, 0);
  assert.equal(parsed.hueJitter, 1);
  assert.equal(parsed.brightnessJitter, 0.3);
  assert.equal(parsed.stabilizer, 0.95);
  assert.equal(normalizeBrushPreset({ tip: 'nope' }, DEFAULT_BRUSHES[0]).tip, 'round-hard');
});

test('scatter produces the configured dab count around the point', () => {
  const preset = { ...DEFAULT_BRUSHES[4] };
  const rng = mulberry32(7);
  const dabs = brushDabsAt(preset, { x: 100, y: 100 }, rng);
  assert.equal(dabs.length, preset.scatterCount);
  const reach = preset.scatter * preset.size;
  for (const dab of dabs) {
    assert.ok(Math.hypot(dab.x - 100, dab.y - 100) <= reach + 1e-9);
    assert.equal(dab.tip, 'round-soft');
    assert.ok(dab.alpha >= 0.01 && dab.alpha <= preset.opacity);
    assert.match(dab.color, /^#[0-9a-f]{6}$/);
  }
  const single = brushDabsAt({ ...DEFAULT_BRUSHES[0], scatter: 0, scatterCount: 5 }, { x: 1, y: 2 }, rng);
  assert.equal(single.length, 1);
  assert.deepEqual([single[0].x, single[0].y], [1, 2]);
});

test('stroke dabs are deterministic for a seed and follow the segment', () => {
  const preset = { ...DEFAULT_BRUSHES[2] };
  const a = strokeDabs(preset, { x: 0, y: 0 }, { x: 40, y: 0 }, mulberry32(11));
  const b = strokeDabs(preset, { x: 0, y: 0 }, { x: 40, y: 0 }, mulberry32(11));
  assert.deepEqual(a, b);
  assert.ok(a.length >= 2);
  assert.ok(a.every((dab) => dab.y === 0 && dab.x >= 0 && dab.x <= 40));
  assert.ok(a.at(-1)!.x === 40);
});

test('colour jitter stays within the hex gamut and honours zero jitter', () => {
  const rng = mulberry32(3);
  assert.equal(jitterColor('#336699', { hue: 0, brightness: 0 }, rng), '#336699');
  for (let index = 0; index < 20; index += 1) {
    const colour = jitterColor('#336699', { hue: 0.2, brightness: 0.2 }, rng);
    assert.match(colour, /^#[0-9a-f]{6}$/);
  }
  assert.equal(jitterColor('bad', { hue: 0.2, brightness: 0.2 }, rng), 'bad');
});

test('stabilizer applies a weighted moving average', () => {
  const previous = { x: 0, y: 0 };
  assert.deepEqual(stabilizePoint(null, { x: 5, y: 5 }, 0.5), { x: 5, y: 5 });
  assert.deepEqual(stabilizePoint(previous, { x: 10, y: 0 }, 0.5), { x: 5, y: 0 });
  assert.deepEqual(stabilizePoint(previous, { x: 10, y: 0 }, 0), { x: 10, y: 0 });
  const heavy = stabilizePoint(previous, { x: 100, y: 0 }, 5);
  assert.ok(Math.abs(heavy.x - 5) < 1e-9 && heavy.y === 0);
});
