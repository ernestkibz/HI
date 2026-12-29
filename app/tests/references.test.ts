import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBibtex } from '../src/lib/bibtex.ts';
import { parseCslJson, parseRis, toCslJson, toRis } from '../src/lib/references.ts';

const RIS = [
  'TY  - JOUR', 'AU  - Ada Lovelace', 'AU  - Grace Hopper', 'TI  - Notes on the engine',
  'PY  - 1843', 'JO  - Scientific Memoirs', 'VL  - 3', 'SP  - 10', 'EP  - 24',
  'DO  - 10.1000/example', 'UR  - https://example.org/a', 'AB  - A first note.', 'ER  - ', '',
  'TY  - BOOK', 'AU  - Alan Turing', 'TI  - Computing Machinery', 'PY  - 1950', 'ER  - ', '',
].join('\n');

test('RIS import reads types, authors, pages and identifiers', () => {
  const refs = parseRis(RIS);
  assert.equal(refs.length, 2);
  assert.equal(refs[0].type, 'article');
  assert.equal(refs[0].authors, 'Ada Lovelace and Grace Hopper');
  assert.equal(refs[0].pages, '10-24');
  assert.equal(refs[0].doi, '10.1000/example');
  assert.equal(refs[1].type, 'book');
});

test('RIS export round-trips through the parser', () => {
  const refs = parseRis(RIS);
  const back = parseRis(toRis(refs));
  assert.equal(back.length, 2);
  assert.equal(back[0].title, refs[0].title);
  assert.equal(back[0].abstract, 'A first note.');
  assert.equal(back[1].journal, '');
});

test('CSL JSON import and export preserve author and date fields', () => {
  const json = JSON.stringify([{
    id: 'lovelace1843', type: 'article-journal', title: 'Notes on the engine',
    author: [{ given: 'Ada', family: 'Lovelace' }], issued: { 'date-parts': [['1843']] },
    'container-title': 'Scientific Memoirs', volume: '3', page: '10-24', DOI: '10.1000/example',
  }]);
  const refs = parseCslJson(json);
  assert.equal(refs[0].key, 'lovelace1843');
  assert.equal(refs[0].authors, 'Ada Lovelace');
  assert.equal(refs[0].year, '1843');
  assert.equal(refs[0].journal, 'Scientific Memoirs');
  const exported = JSON.parse(toCslJson(refs));
  assert.equal(exported[0].author[0].family, 'Lovelace');
  assert.equal(exported[0].issued['date-parts'][0][0], 1843);
});

test('CSL JSON rejects malformed input and skips entries without titles', () => {
  assert.throws(() => parseCslJson('{not json'));
  assert.deepEqual(parseCslJson(JSON.stringify([{ id: 'x', author: [] }])), []);
  assert.equal(parseBibtex('').length, 0);
});
