import assert from 'node:assert/strict';
import test from 'node:test';
import { assetBasename, assetVersion, linkImageAsset, linkedAssetStale } from '../src/lib/assetLinks.ts';
import { normaliseDeck } from '../src/lib/office-slides.ts';

test('linked image refs identify a path and immutable version', () => {
  const ref = linkImageAsset({ path: 'logo.png', modified: 1700000000123, size: 2048 });
  assert.equal(ref.workspace, 'design');
  assert.equal(ref.id, 'logo.png');
  assert.equal(ref.path, 'logo.png');
  assert.equal(ref.version, '1700000000123:2048');
  assert.equal(assetBasename('brand/logo.png'), 'logo.png');
});

test('asset link staleness detects changes and missing files', () => {
  const ref = linkImageAsset({ path: 'logo.png', modified: 1000, size: 10 });
  assert.equal(linkedAssetStale(ref, { modified: 1000, size: 10 }), false);
  assert.equal(linkedAssetStale(ref, { modified: 1000, size: 11 }), true);
  assert.equal(linkedAssetStale(ref, undefined), true);
  assert.equal(assetVersion({ modified: 1000.4, size: 10 }), '1000:10');
});

test('deck normalisation preserves safe linked refs and rejects traversal', () => {
  const ref = linkImageAsset({ path: 'brand/logo.png', modified: 1000, size: 10 });
  const deck = normaliseDeck({
    title: 'Linked',
    slides: [{ title: 'One', linkedImage: ref, imageCaption: 'Logo' }],
  });
  assert.deepEqual(deck.slides[0].linkedImage, ref);
  assert.equal(deck.slides[0].imageCaption, 'Logo');
  const unsafe = normaliseDeck({
    title: 'Unsafe',
    slides: [{ title: 'Two', linkedImage: { ...ref, path: '../secret.png' } }],
  });
  assert.equal(unsafe.slides[0].linkedImage, undefined);
});
