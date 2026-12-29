import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeGif, gifLzwEncode } from '../src/lib/gif.ts';

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

test('GIF header, global palette, frames and trailer are emitted', () => {
  const frame = {
    width: 2,
    height: 2,
    data: Uint8ClampedArray.from([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 255, 255, 255, 255, 255,
    ]),
  };
  const gif = encodeGif([frame, frame], 120, 0);
  assert.equal(ascii(gif, 0, 6), 'GIF89a');
  assert.deepEqual(Array.from(gif.slice(6, 10)), [2, 0, 2, 0]);
  assert.equal(gif[10], 0xf7);
  assert.equal(ascii(gif, 6 + 7 + 768 + 3, 11), 'NETSCAPE2.0');
  const frameMarkers = Array.from(gif).filter((byte) => byte === 0x2c).length;
  assert.ok(frameMarkers >= 2);
  assert.equal(gif.at(-1), 0x3b);
  // Graphic control extension delay is in centiseconds.
  const gce = 6 + 7 + 768 + 19;
  assert.equal(gif[gce], 0x21);
  assert.equal(gif[gce + 1], 0xf9);
  assert.equal(gif[gce + 4], 12);
});

test('LZW encoder emits clear and end codes for tiny inputs', () => {
  const encoded = gifLzwEncode(Uint8Array.from([0]));
  assert.ok(encoded.length >= 3);
  assert.equal(gifLzwEncode(new Uint8Array()).length >= 2, true);
});

test('GIF encoder rejects empty or mismatched frames', () => {
  assert.throws(() => encodeGif([], 100));
  assert.throws(() =>
    encodeGif(
      [
        { width: 1, height: 1, data: new Uint8ClampedArray(4) },
        { width: 2, height: 1, data: new Uint8ClampedArray(8) },
      ],
      100,
    ),
  );
  assert.throws(() => encodeGif([{ width: 0, height: 1, data: new Uint8ClampedArray(0) }], 100));
});
