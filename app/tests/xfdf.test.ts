import assert from 'node:assert/strict';
import test from 'node:test';
import { parseXfdf, toXfdf } from '../src/lib/xfdf.ts';

const note = { id: 'a1', file: 'paper.pdf', page: 3, note: 'A <mark> & note', created: 1700000000000 };

test('XFDF export and import preserve page and note text', () => {
  const xml = toXfdf([note]);
  assert.match(xml, /<xfdf xmlns="http:\/\/ns.adobe.com\/xfdf\/"/);
  assert.match(xml, /page="2"/);
  assert.match(xml, /A &lt;mark&gt; &amp; note/);
  const parsed = parseXfdf(xml, 'paper.pdf');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'a1');
  assert.equal(parsed[0].page, 3);
  assert.equal(parsed[0].note, note.note);
});

test('XFDF imports and deduplicates annotation names', () => {
  const xml = `<xfdf xmlns="http://ns.adobe.com/xfdf/"><annots><text page="0" name="same"><contents>one</contents></text><text page="1" name="same"><contents>two</contents></text></annots></xfdf>`;
  const parsed = parseXfdf(xml, 'a.pdf');
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((item) => item.id), ['same', 'same-2']);
  assert.deepEqual(parsed.map((item) => item.page), [1, 2]);
});

test('XFDF rejects malformed input and skips notes without text', () => {
  assert.throws(() => parseXfdf('<xfdf><annots>', 'a.pdf'));
  const parsed = parseXfdf('<xfdf><annots><text page="0"><contents>  </contents></text></annots></xfdf>', 'a.pdf');
  assert.deepEqual(parsed, []);
});
