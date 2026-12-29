import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCitationGraph, layoutCitationGraph } from '../src/lib/citation-graph.ts';
import { parseBibtex } from '../src/lib/bibtex.ts';
import { EMPTY_LIBRARY_META, addCollection, toggleCollectionReference } from '../src/lib/library-meta.ts';
import type { Reference } from '../src/lib/bibtex.ts';

const reference = (key: string, extra: Partial<Reference> = {}): Reference => ({
  key,
  type: 'article',
  title: `Title ${key}`,
  authors: 'Ada Lovelace',
  year: '2020',
  journal: '',
  volume: '',
  pages: '',
  doi: '',
  url: '',
  abstract: '',
  ...extra,
});

test('buildCitationGraph makes direct edges from crossref and co-citation edges from collections', () => {
  const refs = [
    reference('a', { crossref: 'b' }),
    reference('b'),
    reference('c', { crossref: 'missing' }),
    reference('d'),
  ];
  let meta = addCollection(EMPTY_LIBRARY_META, 'Keep');
  const id = meta.collections[0].id;
  for (const key of ['a', 'b', 'd']) meta = toggleCollectionReference(meta, id, key);
  const graph = buildCitationGraph(refs, meta);
  assert.deepEqual(graph.nodes.map((node) => node.key), ['a', 'b', 'c', 'd']);
  const direct = graph.edges.filter((edge) => edge.kind === 'cites');
  assert.deepEqual(direct, [{ source: 'a', target: 'b', kind: 'cites' }]);
  const coCitation = graph.edges.filter((edge) => edge.kind === 'co-citation');
  assert.equal(coCitation.length, 3);
  assert.ok(coCitation.every((edge) => edge.source !== edge.target));
  assert.deepEqual(graph.nodes.find((node) => node.key === 'a')?.collections, ['Keep']);
});

test('parseBibtex keeps the crossref field for direct citation edges', () => {
  const [ref] = parseBibtex('@incollection{k, title={Chapter}, crossref={book2020}}');
  assert.equal(ref.crossref, 'book2020');
  const [plain] = parseBibtex('@article{p, title={Plain}}');
  assert.equal('crossref' in plain, false);
});

test('layoutCitationGraph returns bounded deterministic positions', () => {
  const refs = [reference('a'), reference('b'), reference('c')];
  const graph = buildCitationGraph(refs, EMPTY_LIBRARY_META);
  const first = layoutCitationGraph(graph, 600, 400);
  const second = layoutCitationGraph(graph, 600, 400);
  assert.deepEqual(first, second);
  assert.equal(first.length, 3);
  for (const node of first) {
    assert.ok(node.x >= 28 && node.x <= 572, `${node.key} x ${node.x}`);
    assert.ok(node.y >= 28 && node.y <= 372, `${node.key} y ${node.y}`);
  }
  assert.deepEqual(layoutCitationGraph({ nodes: [], edges: [] }, 600, 400), []);
});
