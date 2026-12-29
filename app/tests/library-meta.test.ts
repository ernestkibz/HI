import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCollection,
  addSavedSearch,
  allTags,
  deleteCollection,
  deleteSavedSearch,
  EMPTY_LIBRARY_META,
  filterReferences,
  normaliseLibraryMeta,
  orphanedMeta,
  setReferenceTags,
  toggleCollectionReference,
} from '../src/lib/library-meta.ts';
import type { Reference } from '../src/lib/bibtex.ts';

const reference = (key: string, title: string, extra: Partial<Reference> = {}): Reference => ({
  key,
  type: 'article',
  title,
  authors: 'Ada Lovelace',
  year: '2020',
  journal: 'Journal',
  volume: '',
  pages: '',
  doi: '',
  url: '',
  abstract: '',
  ...extra,
});

test('normaliseLibraryMeta bounds and deduplicates untrusted input', () => {
  const meta = normaliseLibraryMeta({
    collections: [
      { id: 'c1', name: '  Reading ', keys: ['a', 'A', ' ', 'b', 'b'] },
      { name: 'Reading', keys: [] },
      null,
    ],
    tags: { a: ['x', 'X', '', 'y'], b: 'nope', ' ': ['z'] },
    savedSearches: [
      { name: 'Recent', query: ' cite ', tag: '  ', collectionId: 'c1' },
      { name: '', query: 'ignored' },
      { name: 'Empty' },
    ],
  });
  assert.deepEqual(meta.collections.map((item) => item.name), ['Reading', 'Reading']);
  assert.deepEqual(meta.collections[0].keys, ['a', 'b']);
  assert.deepEqual(meta.tags, { a: ['x', 'y'] });
  assert.equal(meta.savedSearches.length, 1);
  assert.equal(meta.savedSearches[0].query, 'cite');
  assert.equal(meta.savedSearches[0].collectionId, 'c1');
});

test('normaliseLibraryMeta rejects non-objects', () => {
  assert.deepEqual(normaliseLibraryMeta(null), EMPTY_LIBRARY_META);
  assert.deepEqual(normaliseLibraryMeta('text'), EMPTY_LIBRARY_META);
});

test('collections add, toggle and delete references', () => {
  let meta = addCollection(EMPTY_LIBRARY_META, 'Methods');
  meta = addCollection(meta, 'methods');
  assert.equal(meta.collections.length, 1);
  const id = meta.collections[0].id;
  meta = toggleCollectionReference(meta, id, 'a');
  meta = toggleCollectionReference(meta, id, 'b');
  assert.deepEqual(meta.collections[0].keys, ['a', 'b']);
  meta = toggleCollectionReference(meta, id, 'a');
  assert.deepEqual(meta.collections[0].keys, ['b']);
  meta = addSavedSearch(meta, 'In methods', { query: '', tag: '', collectionId: id });
  meta = deleteCollection(meta, id);
  assert.equal(meta.collections.length, 0);
  assert.equal(meta.savedSearches[0].collectionId, null);
});

test('tags are unique per reference and searchable', () => {
  let meta = setReferenceTags(EMPTY_LIBRARY_META, 'a', ['To read', 'to read', ' Methods ']);
  meta = setReferenceTags(meta, 'b', ['methods', 'data']);
  assert.deepEqual(meta.tags.a, ['To read', 'Methods']);
  assert.deepEqual(allTags(meta), ['data', 'Methods', 'To read']);
  meta = setReferenceTags(meta, 'a', []);
  assert.equal(meta.tags.a, undefined);
});

test('filterReferences searches fields and narrows by collection and tag', () => {
  const refs = [
    reference('a', 'Graph theory', { abstract: 'Networks and nodes' }),
    reference('b', 'Field study', { authors: 'Grace Hopper' }),
    reference('c', 'Another paper', { journal: 'Methods Quarterly' }),
  ];
  let meta = addCollection(EMPTY_LIBRARY_META, 'Keep');
  const id = meta.collections[0].id;
  meta = toggleCollectionReference(meta, id, 'a');
  meta = toggleCollectionReference(meta, id, 'b');
  meta = setReferenceTags(meta, 'a', ['graph']);
  assert.deepEqual(filterReferences(refs, meta, { query: '', tag: '', collectionId: null }).length, 3);
  assert.deepEqual(filterReferences(refs, meta, { query: 'nodes', tag: '', collectionId: null }).map((r) => r.key), ['a']);
  assert.deepEqual(filterReferences(refs, meta, { query: 'hopper', tag: '', collectionId: null }).map((r) => r.key), ['b']);
  assert.deepEqual(filterReferences(refs, meta, { query: '', tag: 'GRAPH', collectionId: null }).map((r) => r.key), ['a']);
  assert.deepEqual(filterReferences(refs, meta, { query: '', tag: '', collectionId: id }).map((r) => r.key), ['a', 'b']);
  assert.deepEqual(filterReferences(refs, meta, { query: 'methods', tag: '', collectionId: null }).map((r) => r.key), ['c']);
  assert.deepEqual(filterReferences(refs, meta, { query: '', tag: '', collectionId: 'missing' }), []);
});

test('saved searches reject empty filters and delete by id', () => {
  let meta = addSavedSearch(EMPTY_LIBRARY_META, 'Nothing', { query: '', tag: '', collectionId: null });
  assert.equal(meta.savedSearches.length, 0);
  meta = addSavedSearch(meta, 'Graph', { query: 'graph', tag: '', collectionId: null });
  assert.equal(meta.savedSearches.length, 1);
  meta = deleteSavedSearch(meta, meta.savedSearches[0].id);
  assert.equal(meta.savedSearches.length, 0);
});

test('orphanedMeta reports metadata pointing at removed references', () => {
  let meta = addCollection(EMPTY_LIBRARY_META, 'Keep');
  const id = meta.collections[0].id;
  meta = toggleCollectionReference(meta, id, 'gone');
  meta = setReferenceTags(meta, 'missing', ['x']);
  const orphans = orphanedMeta(meta, [reference('present', 'Here')]);
  assert.deepEqual(orphans.tags, ['missing']);
  assert.deepEqual(orphans.collectionKeys, ['gone']);
});
