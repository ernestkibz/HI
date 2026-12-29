import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorFromText, reanchor } from '../src/lib/annotation-anchor.ts';

const pages = ['alpha beta gamma delta', 'first page only', 'A quoted passage with enough text'];

test('anchor records quote, offsets and surrounding context', () => {
  const anchor = anchorFromText(pages[2], 3, 2, 21);
  assert.equal(anchor?.quote, 'quoted passage with');
  assert.equal(anchor?.page, 3);
  assert.equal(anchor?.prefix, 'A ');
  assert.match(anchor?.suffix ?? '', /enough text/);
});

test('re-anchor finds the same text on the original page', () => {
  const anchor = anchorFromText(pages[2], 3, 2, 21)!;
  const result = reanchor(anchor, pages);
  assert.equal(result.status, 'exact');
  assert.equal(result.page, 3);
  assert.equal(result.start, 2);
});

test('re-anchor searches within three pages after page insertion', () => {
  const anchor = anchorFromText('Sentence on moved page', 3, 0, 22)!;
  const inserted = ['new cover', 'new contents', 'alpha', 'first page only', 'Sentence on moved page'];
  const result = reanchor(anchor, inserted);
  assert.equal(result.status, 'normalized');
  assert.equal(result.page, 5);
  assert.equal(result.start, 0);
  assert.equal(result.end, 22);
});

test('re-anchor normalises case and whitespace and reports orphans', () => {
  const anchor = anchorFromText('Quoted  Passage', 2, 0, 15)!;
  const normalized = reanchor(anchor, ['alpha', 'quoted passage']);
  assert.equal(normalized.status, 'normalized');
  assert.equal(normalized.start, 0);
  const orphan = reanchor(anchor, ['alpha', 'nothing remains']);
  assert.equal(orphan.status, 'orphan');
  assert.equal(orphan.page, 2);
});

test('empty selections do not create anchors and bounds are clamped', () => {
  assert.equal(anchorFromText('text', 1, 4, 4), null);
  const anchor = anchorFromText('text', 1, -5, 999)!;
  assert.equal(anchor.quote, 'text');
  assert.equal(anchor.start, 0);
  assert.equal(anchor.end, 4);
});
