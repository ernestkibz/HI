import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arxivQueryUrl,
  classifyIdentifier,
  crossrefWorkUrl,
  makeReferenceKey,
  parseArxivEntry,
  parseCrossrefWork,
  resolveIdentifier,
} from '../src/lib/reference-resolve.ts';
import { EMPTY_REFERENCE } from '../src/lib/bibtex.ts';

const crossrefPayload = {
  message: {
    title: ['Attention is all you need'],
    author: [
      { given: 'Ashish', family: 'Vaswani' },
      { given: 'Noam', family: 'Shazeer' },
    ],
    issued: { 'date-parts': [[2017, 6, 12]] },
    'container-title': ['NeurIPS'],
    volume: '30',
    page: '5998-6008',
    DOI: '10.48550/arXiv.1706.03762',
    URL: 'https://doi.org/10.48550/arXiv.1706.03762',
    type: 'proceedings-article',
    abstract: '<jats:p>Transformers.</jats:p>',
  },
};

const arxivXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2101.00001v2</id>
    <published>2021-01-01T00:00:00Z</published>
    <title>An Example
      Paper</title>
    <summary>A short abstract.</summary>
    <author><name>Ada Lovelace</name></author>
    <author><name>Grace Hopper</name></author>
    <doi>10.1000/example</doi>
    <journal_ref>Journal of Examples 4 (2021)</journal_ref>
  </entry>
</feed>`;

test('classifyIdentifier recognises DOI and arXiv forms', () => {
  assert.deepEqual(classifyIdentifier('https://doi.org/10.1000/ABC'), { kind: 'doi', value: '10.1000/abc' });
  assert.deepEqual(classifyIdentifier('10.1000/abc'), { kind: 'doi', value: '10.1000/abc' });
  assert.deepEqual(classifyIdentifier('arXiv:2101.00001v2'), { kind: 'arxiv', value: '2101.00001' });
  assert.deepEqual(classifyIdentifier('https://arxiv.org/abs/2101.00001'), { kind: 'arxiv', value: '2101.00001' });
  assert.deepEqual(classifyIdentifier('hep-th/9901001'), { kind: 'arxiv', value: 'hep-th/9901001' });
  assert.equal(classifyIdentifier('not an identifier'), null);
  assert.equal(classifyIdentifier(''), null);
});

test('crossref URLs encode the DOI', () => {
  assert.equal(crossrefWorkUrl('10.1000/a b'), 'https://api.crossref.org/works/10.1000%2Fa%20b');
  assert.equal(arxivQueryUrl('2101.00001'), 'https://export.arxiv.org/api/query?id_list=2101.00001');
});

test('parseCrossrefWork maps fields and types', () => {
  const reference = parseCrossrefWork(crossrefPayload);
  assert.ok(reference);
  assert.equal(reference.title, 'Attention is all you need');
  assert.equal(reference.authors, 'Ashish Vaswani and Noam Shazeer');
  assert.equal(reference.year, '2017');
  assert.equal(reference.journal, 'NeurIPS');
  assert.equal(reference.type, 'inproceedings');
  assert.equal(reference.volume, '30');
  assert.equal(reference.pages, '5998-6008');
  assert.equal(reference.doi, '10.48550/arXiv.1706.03762');
  assert.equal(reference.abstract, 'Transformers.');
  assert.equal(parseCrossrefWork({}), null);
  assert.equal(parseCrossrefWork({ message: { title: [''] } }), null);
});

test('parseArxivEntry maps authors, date, journal and abstract', () => {
  const reference = parseArxivEntry(arxivXml);
  assert.ok(reference);
  assert.equal(reference.title, 'An Example Paper');
  assert.equal(reference.authors, 'Ada Lovelace and Grace Hopper');
  assert.equal(reference.year, '2021');
  assert.equal(reference.journal, 'Journal of Examples 4 (2021)');
  assert.equal(reference.url, 'https://arxiv.org/abs/2101.00001v2');
  assert.equal(reference.abstract, 'A short abstract.');
  assert.equal(parseArxivEntry('<feed></feed>'), null);
  assert.equal(parseArxivEntry('<not xml'), null);
});

test('makeReferenceKey derives a stable citation key', () => {
  assert.equal(
    makeReferenceKey({ ...EMPTY_REFERENCE, authors: 'Ada Lovelace', year: '2021', title: 'Attention is all you need' }),
    'Lovelace2021attention',
  );
});

test('resolveIdentifier uses the supplied fetch and generates a key', async () => {
  const resolved = await resolveIdentifier('10.48550/arXiv.1706.03762', async (url) => {
    assert.equal(url, crossrefWorkUrl('10.48550/arxiv.1706.03762'));
    return JSON.stringify(crossrefPayload);
  });
  assert.equal(resolved.source, 'doi');
  assert.equal(resolved.reference.title, 'Attention is all you need');
  assert.equal(resolved.reference.key, 'Vaswani2017attention');
  await assert.rejects(() => resolveIdentifier('nope', async () => ''), /Enter a DOI/);
  await assert.rejects(
    () => resolveIdentifier('10.1000/missing', async () => '{"message":{}}'),
    /did not return a work/,
  );
  await assert.rejects(
    () => resolveIdentifier('10.1000/bad', async () => 'not json'),
    /not JSON/,
  );
});
