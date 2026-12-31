import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustPixel,
  applyToneToRgba,
  clampChannel,
  clampGrade,
  clampRectToCanvas,
  clampTone,
  exportScale,
  fitWithin,
  gradePixel,
  histogram48,
  luminance,
  NEUTRAL_GRADE,
  NEUTRAL_TONE,
  rotatedSize,
} from './rasterProEngine';

test('clampChannel rounds and clamps bytes', () => {
  assert.equal(clampChannel(-20), 0);
  assert.equal(clampChannel(300), 255);
  assert.equal(clampChannel(127.6), 128);
  assert.equal(clampChannel(Number.NaN), 0);
});

test('clampTone bounds every control', () => {
  assert.deepEqual(clampTone({ brightness: 400, contrast: -400, saturation: 21.4 }), {
    brightness: 100, contrast: -100, saturation: 21.4,
  });
  assert.deepEqual(clampTone({}), NEUTRAL_TONE);
});

test('neutral tone leaves RGB untouched', () => {
  assert.deepEqual(adjustPixel(12, 34, 56, NEUTRAL_TONE), [12, 34, 56]);
});

test('brightness raises and contrast expands around mid-gray', () => {
  assert.deepEqual(adjustPixel(100, 100, 100, { brightness: 10 }), [126, 126, 126]);
  assert.deepEqual(adjustPixel(100, 100, 100, { contrast: 50 }), [86, 86, 86]);
  assert.deepEqual(adjustPixel(200, 200, 200, { contrast: 50 }), [236, 236, 236]);
});

test('negative saturation collapses toward luminance', () => {
  assert.deepEqual(adjustPixel(240, 20, 20, { saturation: -100 }), [67, 67, 67]);
});

test('luminance uses the standard sRGB weights', () => {
  assert.equal(luminance(255, 0, 0), 54);
  assert.equal(luminance(0, 255, 0), 182);
});

test('applyToneToRgba mutates RGB and preserves alpha', () => {
  const pixels = new Uint8ClampedArray([10, 20, 30, 77, 200, 150, 100, 12]);
  applyToneToRgba(pixels, { brightness: 10 });
  assert.deepEqual([...pixels], [36, 46, 56, 77, 226, 176, 126, 12]);
});

test('clampRectToCanvas keeps a crop inside the image', () => {
  assert.deepEqual(clampRectToCanvas({ x: -10, y: 40, width: 100, height: 100 }, 80, 100), {
    x: 0, y: 40, width: 80, height: 60,
  });
});

test('fitWithin preserves aspect ratio and does not upscale', () => {
  assert.deepEqual(fitWithin(400, 200, 200, 200), { width: 200, height: 100 });
  assert.deepEqual(fitWithin(100, 50, 200, 200), { width: 100, height: 50 });
  assert.deepEqual(fitWithin(0, 50, 200, 200), { width: 0, height: 0 });
});

test('rotatedSize swaps dimensions for quarter turns', () => {
  assert.deepEqual(rotatedSize(400, 200, 1), { width: 200, height: 400 });
  assert.deepEqual(rotatedSize(400, 200, 2), { width: 400, height: 200 });
  assert.deepEqual(rotatedSize(400, 200, -1), { width: 200, height: 400 });
});

test('exportScale caps the longest edge', () => {
  assert.equal(exportScale(4000, 2000, 2000), 0.5);
  assert.equal(exportScale(1000, 500, 2000), 1);
  assert.equal(exportScale(0, 0, 2000), 1);
});

test('grade controls clamp to the supported range', () => {
  assert.deepEqual(clampGrade({ exposure: 300, temperature: -300, shadows: 30 }), {
    exposure: 100, contrast: 0, saturation: 0, temperature: -100, highlights: 0, shadows: 30,
  });
  assert.deepEqual(clampGrade({}), NEUTRAL_GRADE);
});

test('warm grade raises red and lowers blue without touching alpha inputs', () => {
  const [r, g, b] = gradePixel(100, 100, 100, { temperature: 50 });
  assert.ok(r > 100);
  assert.equal(g, 100);
  assert.ok(b < 100);
});

test('histogram48 has 48 bins and counts opaque pixels', () => {
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 120, 120, 120, 0]);
  const bins = histogram48(pixels);
  assert.equal(bins.r.length, 48);
  assert.equal(bins.luma.length, 48);
  assert.equal(bins.r.reduce((total, count) => total + count, 0), 2);
  assert.equal(bins.r[0], 1);
  assert.equal(bins.r[47], 1);
});
