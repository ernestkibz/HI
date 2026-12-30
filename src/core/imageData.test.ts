import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToBytes,
  bytesToBase64,
  imageDimensions,
  imageFormat,
  mimeFromFileName,
} from './imageData';

test('base64 round-trips arbitrary bytes', () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 10, 11]);
  assert.equal(bytesToBase64(bytes), 'AAEC+v8KCw==');
  assert.deepEqual([...base64ToBytes('AAEC+v8KCw==')], [...bytes]);
  assert.throws(() => base64ToBytes('not base64 !'));
});

test('imageDimensions reads PNG, GIF and JPEG headers', () => {
  // Minimal PNG signature + IHDR length/type/width/height.
  const png = new Uint8Array(26);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer);
  view.setUint32(16, 320);
  view.setUint32(20, 200);
  assert.deepEqual(imageDimensions(png), { width: 320, height: 200, mime: 'image/png' });

  const gif = new Uint8Array(12);
  gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  gif.set([0x40, 0x01], 6); // 320 little-endian
  gif.set([0xc8, 0x00], 8); // 200 little-endian
  assert.deepEqual(imageDimensions(gif), { width: 320, height: 200, mime: 'image/gif' });

  const jpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xc8, 0x01, 0x40, 0x03, 0, 0, 0, 0, 0,
  ]);
  assert.deepEqual(imageDimensions(jpeg), { width: 320, height: 200, mime: 'image/jpeg' });
});

test('mime helpers map names and formats', () => {
  assert.equal(mimeFromFileName('photo.JPG'), 'image/jpeg');
  assert.equal(mimeFromFileName('icon.gif'), 'image/gif');
  assert.equal(mimeFromFileName('archive.zip'), null);
  assert.deepEqual(imageFormat('image/jpeg'), { extension: 'jpeg', contentType: 'image/jpeg' });
  assert.deepEqual(imageFormat('image/png'), { extension: 'png', contentType: 'image/png' });
});
