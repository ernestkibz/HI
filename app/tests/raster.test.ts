import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ADJUSTMENTS,
  applyAdjustments,
  boxBlur,
  compositeLayer,
  emptyImage,
  fillLayer,
  flattenPipeline,
  hexToRgba,
  imageFrom,
  rgbaToHex,
  shapeMask,
  selectionMask,
  invertMask,
  transformImage,
} from '../src/lib/raster.ts';

test('hex colour values round-trip with alpha', () => {
  assert.deepEqual(hexToRgba('#336699'), [51, 102, 153, 255]);
  assert.equal(rgbaToHex(51, 102, 153), '#336699ff');
  assert.deepEqual(hexToRgba('bad'), [0, 0, 0, 255]);
});

test('brightness, grayscale and invert change pixels as expected', () => {
  const image = imageFrom(Uint8ClampedArray.from([100, 150, 200, 255]), 1, 1);
  const bright = applyAdjustments(image, { ...DEFAULT_ADJUSTMENTS, brightness: 20 });
  assert.deepEqual(Array.from(bright.data.slice(0, 3)), [151, 201, 251]);
  const gray = applyAdjustments(image, { ...DEFAULT_ADJUSTMENTS, grayscale: true });
  assert.equal(gray.data[0], gray.data[1]);
  assert.equal(gray.data[1], gray.data[2]);
  const inverted = applyAdjustments(image, { ...DEFAULT_ADJUSTMENTS, invert: true });
  assert.deepEqual(Array.from(inverted.data.slice(0, 3)), [155, 105, 55]);
});

test('clockwise rotation swaps dimensions and moves pixels', () => {
  const image = imageFrom(Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);
  const rotated = transformImage(image, { rotate: 90, flipHorizontal: false, flipVertical: false });
  assert.equal(rotated.width, 1);
  assert.equal(rotated.height, 2);
  assert.deepEqual(Array.from(rotated.data.slice(0, 4)), [255, 0, 0, 255]);
  assert.deepEqual(Array.from(rotated.data.slice(4, 8)), [0, 255, 0, 255]);
  const flipped = transformImage(image, {
    rotate: 0,
    flipHorizontal: true,
    flipVertical: false,
  });
  assert.deepEqual(Array.from(flipped.data.slice(0, 4)), [0, 255, 0, 255]);
});

test('normal and multiply layer compositing honours opacity', () => {
  const base = emptyImage(1, 1);
  base.data.set([100, 100, 100, 255]);
  const overlay = fillLayer(1, 1, '#c86432ff');
  const normal = compositeLayer(base, overlay, { opacity: 1, blend: 'normal' });
  assert.deepEqual(Array.from(normal.data), [200, 100, 50, 255]);
  const half = compositeLayer(base, overlay, { opacity: 0.5, blend: 'normal' });
  assert.deepEqual(Array.from(half.data), [150, 100, 75, 255]);
  const multiplied = compositeLayer(base, overlay, { opacity: 1, blend: 'multiply' });
  assert.deepEqual(Array.from(multiplied.data), [78, 39, 20, 255]);
});

test('radial mask fades toward the edge and gates compositing', () => {
  const mask = shapeMask(3, 3, 'radial');
  assert.equal(mask.data[(1 * 3 + 1) * 4], 255);
  assert.ok(mask.data[0] < 255);
  const base = emptyImage(3, 3);
  const overlay = fillLayer(3, 3, '#ff0000ff');
  const composite = compositeLayer(base, overlay, {
    opacity: 1,
    blend: 'normal',
    mask,
  });
  assert.ok(composite.data[12] > 200);
  assert.ok(composite.data[3] < 10);
});

test('rectangle and ellipse selections carve and feather a mask', () => {
  const rectangle = selectionMask(10, 10, {
    shape: 'rectangle',
    x: 2,
    y: 2,
    width: 6,
    height: 6,
    feather: 0,
  });
  assert.equal(rectangle.data[(5 * 10 + 5) * 4], 255);
  assert.equal(rectangle.data[(0 * 10 + 0) * 4], 0);
  const ellipse = selectionMask(11, 11, {
    shape: 'ellipse',
    x: 2,
    y: 2,
    width: 7,
    height: 7,
    feather: 0,
  });
  assert.equal(ellipse.data[(5 * 11 + 5) * 4], 255);
  assert.equal(ellipse.data[(2 * 11 + 2) * 4], 0);
  const soft = selectionMask(10, 10, {
    shape: 'rectangle',
    x: 2,
    y: 2,
    width: 6,
    height: 6,
    feather: 4,
  });
  const inside = soft.data[(5 * 10 + 5) * 4];
  const edge = soft.data[(2 * 10 + 5) * 4];
  assert.ok(inside > edge && edge > 0);
  assert.equal(invertMask(rectangle).data[0], 255);
});

test('selection constrains the pipeline while leaving the outside unchanged', () => {
  const image = imageFrom(
    Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]),
    2,
    2,
  );
  const result = flattenPipeline(
    image,
    { ...DEFAULT_ADJUSTMENTS, invert: true },
    { rotate: 0, flipHorizontal: false, flipVertical: false },
    null,
    { shape: 'rectangle', x: 0, y: 0, width: 1, height: 2, feather: 0 },
  );
  assert.equal(result.data[0], 255);
  assert.equal(result.data[4], 0);
});

test('box blur and full pipeline return valid images', () => {
  const image = imageFrom(Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1);
  const blurred = boxBlur(image, 1);
  assert.equal(blurred.width, 2);
  assert.ok(blurred.data[0] > 0 && blurred.data[4] < 255);
  const result = flattenPipeline(
    image,
    { ...DEFAULT_ADJUSTMENTS, invert: true, blur: 0 },
    { rotate: 180, flipHorizontal: false, flipVertical: false },
    { enabled: true, color: '#000000ff', opacity: 0.5, blend: 'normal', mask: 'none' },
  );
  assert.equal(result.width, 2);
  assert.equal(result.height, 1);
});
