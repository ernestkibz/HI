import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFilter, DEFAULT_FILTER } from '../src/lib/filters.ts';
import { flattenPipeline, imageFrom, DEFAULT_ADJUSTMENTS } from '../src/lib/raster.ts';

function pixels(width: number, height: number, value: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const grey = value(x, y);
      data[index] = grey;
      data[index + 1] = grey;
      data[index + 2] = grey;
      data[index + 3] = 255;
    }
  }
  return imageFrom(data, width, height);
}

test('Gaussian blur spreads a white pixel into its neighbours', () => {
  const source = pixels(5, 5, (x, y) => (x === 2 && y === 2 ? 255 : 0));
  const output = applyFilter(source, { ...DEFAULT_FILTER, kind: 'gaussian', radius: 1.5 });
  const center = output.data[(2 * 5 + 2) * 4];
  const neighbour = output.data[(2 * 5 + 3) * 4];
  assert.ok(center < 255 && center > 0);
  assert.ok(neighbour > 0);
});

test('Unsharp mask sharpens an edge and respects threshold', () => {
  const source = pixels(7, 1, (x) => (x < 3 ? 60 : 180));
  const sharpened = applyFilter(source, {
    ...DEFAULT_FILTER,
    kind: 'unsharp',
    radius: 1,
    amount: 1.5,
    threshold: 0,
  });
  const quiet = applyFilter(source, {
    ...DEFAULT_FILTER,
    kind: 'unsharp',
    radius: 1,
    amount: 1.5,
    threshold: 255,
  });
  const spread = Math.abs(sharpened.data[(2 * 4) + 0] - sharpened.data[(3 * 4) + 0]);
  assert.ok(spread > 120);
  assert.deepEqual(Array.from(quiet.data), Array.from(source.data));
});

test('Motion blur is directional', () => {
  const source = pixels(7, 1, (x) => (x === 3 ? 255 : 0));
  const horizontal = applyFilter(source, { ...DEFAULT_FILTER, kind: 'motion', radius: 2, angle: 0 });
  const vertical = applyFilter(source, { ...DEFAULT_FILTER, kind: 'motion', radius: 2, angle: 90 });
  assert.ok(horizontal.data[(3 * 4) + 0] < 255);
  assert.equal(vertical.data[(3 * 4) + 0], 255);
});

test('Median filter removes a single bright outlier', () => {
  const source = pixels(3, 3, (x, y) => (x === 1 && y === 1 ? 255 : 100));
  const output = applyFilter(source, { ...DEFAULT_FILTER, kind: 'median', radius: 1 });
  assert.equal(output.data[(1 * 3 + 1) * 4], 100);
});

test('Noise is deterministic and changes pixels', () => {
  const source = pixels(4, 4, () => 128);
  const first = applyFilter(source, { ...DEFAULT_FILTER, kind: 'noise', amount: 30, monochrome: true, seed: 7 });
  const second = applyFilter(source, { ...DEFAULT_FILTER, kind: 'noise', amount: 30, monochrome: true, seed: 7 });
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
  assert.notDeepEqual(Array.from(first.data), Array.from(source.data));
});

test('Edge detection, posterize and solarize transform tones', () => {
  const source = pixels(4, 4, (x) => (x < 2 ? 30 : 220));
  const edges = applyFilter(source, { ...DEFAULT_FILTER, kind: 'edge' });
  assert.ok(Array.from(edges.data).some((value, index) => index % 4 === 0 && value > 0));
  const posterized = applyFilter(source, { ...DEFAULT_FILTER, kind: 'posterize', levels: 2 });
  assert.deepEqual(Array.from(new Set(Array.from(posterized.data).filter((_, i) => i % 4 === 0))), [0, 255]);
  const solarized = applyFilter(source, { ...DEFAULT_FILTER, kind: 'solarize', threshold: 100 });
  assert.equal(solarized.data[(0 * 4) + 0], 30);
  assert.equal(solarized.data[(2 * 4) + 0], 35);
});

test('Pipeline applies an active filter without losing the source', () => {
  const source = pixels(5, 5, (x, y) => (x === 2 && y === 2 ? 255 : 0));
  const result = flattenPipeline(
    source,
    DEFAULT_ADJUSTMENTS,
    { rotate: 0, flipHorizontal: false, flipVertical: false },
    null,
    null,
    { ...DEFAULT_FILTER, kind: 'gaussian', radius: 1.5 },
  );
  assert.ok(result.data[(2 * 5 + 2) * 4] < 255);
  assert.equal(source.data[(2 * 5 + 2) * 4], 255);
});
