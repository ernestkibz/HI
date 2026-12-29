import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findDuplicateGroups,
  mergeDuplicateGroup,
  mergeReference,
  normaliseDoi,
  normaliseTitle,
  titleSimilarity,
} from '../src/lib/reference-duplicates.ts';
import type { Reference } from '../src/lib/bibtex.ts';

const reference = (key: string, extra: Partial<Reference> = {}): Reference => ({
  key,
  type: 'article',
  title: 'A study of things',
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

test('normaliseDoi strips resolver prefixes and case', () => {
  assert.equal(normaliseDoi('https://doi.org/10.1000/ABC'), '10.1000/abc');
  assert.equal(normaliseDoi('doi: 10.1000/abc'), '10.1000/abc');
  assert.equal(normaliseDoi(' http://dx.doi.org/10.1000/abc '), '10.1000/abc');
});

test('normaliseTitle ignores punctuation and case', () => {
  assert.equal(normaliseTitle('  A Study: of Things! '), 'a study of things');
  assert.equal(normaliseTitle('<i>Hello</i>, World'), 'hello world');
});

test('titleSimilarity reports near-identical titles', () => {
  assert.equal(titleSimilarity('A study of things', 'a study of things.'), 1);
  assert.ok(titleSimilarity('A study of things', 'A study of thingz') > 0.9);
  assert.ok(titleSimilarity('A study of things', 'Completely unrelated paper') < 0.5);
  assert.equal(titleSimilarity('', 'Anything'), 0);
});

test('findDuplicateGroups links references by DOI regardless of form', () => {
  const refs = [
    reference('a', { doi: '10.1000/xyz', title: 'One title' }),
    reference('b', { doi: 'https://doi.org/10.1000/XYZ', title: 'Another title entirely' }),
    reference('c', { title: 'Unique work about penguins' }),
  ];
  const groups = findDuplicateGroups(refs);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].primary, 'a');
  assert.deepEqual(groups[0].duplicates.map((item) => item.key), ['b']);
  assert.equal(groups[0].duplicates[0].reason, 'doi');
});

test('findDuplicateGroups links near-identical titles by the same author and year', () => {
  const refs = [
    reference('a', { title: 'Deep learning for small datasets' }),
    reference('b', { title: 'Deep learning for small dataset', authors: 'Grace Hopper' }),
    reference('c', { title: 'Deep learning for small datasets', authors: 'Ada Lovelace', year: '1999' }),
    reference('d', { title: 'Deep learning for small datasets', authors: 'Ada Lovelace' }),
  ];
  const groups = findDuplicateGroups(refs);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].primary, 'a');
  assert.deepEqual(groups[0].duplicates.map((item) => item.key), ['d']);
  assert.equal(groups[0].duplicates[0].reason, 'title');
});

test('mergeReference fills blanks without overwriting', () => {
  const primary = reference('a', { journal: 'Keep me', doi: '' });
  const other = reference('b', { journal: 'Overwrite?', doi: '10.1/x', abstract: 'Abstract' });
  const merged = mergeReference(primary, other);
  assert.equal(merged.key, 'a');
  assert.equal(merged.journal, 'Keep me');
  assert.equal(merged.doi, '10.1/x');
  assert.equal(merged.abstract, 'Abstract');
});

test('mergeDuplicateGroup keeps the primary and drops its duplicates', () => {
  const refs = [
    reference('a', { doi: '', journal: '' }),
    reference('b', { doi: '10.1/x', journal: 'Journal B' }),
    reference('c', { title: 'Unrelated', doi: '' }),
  ];
  const { refs: next, merged } = mergeDuplicateGroup(refs, 'a', ['b']);
  assert.deepEqual(next.map((item) => item.key), ['a', 'c']);
  assert.equal(merged?.doi, '10.1/x');
  assert.equal(next[0].journal, 'Journal B');
  assert.equal(mergeDuplicateGroup(refs, 'missing', ['b']).merged, null);
});
