import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { inflateRaw } from './inflate';

const text = (value: string) => new TextEncoder().encode(value);

test('inflate round-trips raw DEFLATE streams at every level', () => {
  const samples = [
    '',
    'a',
    'Hello, world! Hello, world! Hello, world!',
    'The quick brown fox jumps over the lazy dog. '.repeat(50),
    JSON.stringify({ cells: Array.from({ length: 500 }, (_, index) => ['A' + index, index * 3]) }),
  ];

  for (const sample of samples) {
    const source = text(sample);
    for (const level of [0, 1, 6, 9]) {
      const compressed = new Uint8Array(deflateRawSync(source, { level }));
      const result = inflateRaw(compressed, source.length);
      assert.deepEqual(result, source, `level ${level}, length ${source.length}`);
    }
  }
});

test('inflate reads a stream without a size hint', () => {
  const source = text('x'.repeat(5000));
  const result = inflateRaw(new Uint8Array(deflateRawSync(source)));
  assert.equal(result.length, 5000);
  assert.equal(result[4999], 'x'.charCodeAt(0));
});

test('inflate rejects data that is not a DEFLATE stream', () => {
  assert.throws(() => inflateRaw(new Uint8Array([0xff, 0xff, 0xff])));
  const truncated = new Uint8Array(deflateRawSync(text('some text to compress'))).slice(0, 4);
  assert.throws(() => inflateRaw(truncated));
});
