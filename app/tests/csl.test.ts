import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILT_IN_STYLES,
  applyCitations,
  getCslStyle,
  importCslStyle,
  listCslStyles,
  parseCslStyle,
  referenceToCslItem,
  renderBibliography,
  renderCitation,
  type CslItem,
} from '../src/lib/csl.ts';
import type { Reference } from '../src/lib/bibtex.ts';

const ref = (key: string, authors: string, year: string, title: string, journal = ''): Reference => ({
  key,
  type: 'article',
  title,
  authors,
  year,
  journal,
  volume: '',
  pages: '',
  doi: '',
  url: '',
  abstract: '',
});

const items: CslItem[] = [
  referenceToCslItem(ref('a', 'Smith, Jane', '2020', 'First study', 'Journal of Tests')),
  referenceToCslItem(ref('b', 'Lovelace, Ada and Babbage, Charles', '2019', 'Analytical engines', 'Computing Review')),
  referenceToCslItem(ref('c', 'Johnson, Mary and Lee, Sam and Kim, Pat', '2021', 'Third paper')),
  referenceToCslItem(ref('d', 'Brown, Bob', '2018', 'Fourth paper')),
  referenceToCslItem(ref('e', 'White, Wendy', '2022', 'Fifth paper')),
];

test('built-in CSL styles include the required set', () => {
  const ids = listCslStyles().map((style) => style.id);
  for (const id of [
    'hi-apa-7',
    'hi-vancouver',
    'hi-ieee',
    'hi-chicago-author-date',
    'hi-mla-9',
    'hi-harvard',
    'hi-ama',
    'hi-acs',
    'hi-nature',
    'hi-lancet',
  ]) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(BUILT_IN_STYLES.length, 10);
  assert.equal(getCslStyle('hi-vancouver')?.category, 'numeric');
  assert.equal(getCslStyle('hi-apa-7')?.category, 'author-date');
});

test('APA and Vancouver render the same five-item bibliography differently', () => {
  const apa = renderBibliography(getCslStyle('hi-apa-7')!, items).map((entry) => entry.text);
  const vancouver = renderBibliography(getCslStyle('hi-vancouver')!, items).map((entry) => entry.text);
  assert.equal(apa.length, 5);
  assert.equal(vancouver.length, 5);
  assert.match(apa[0], /^Brown, Bob \(2018\)\. Fourth paper\./);
  assert.match(vancouver[0], /^\[1\]\. Smith, Jane\. First study\./);
  assert.ok(apa.some((entry) => entry.includes('(2020). First study.')));
});

test('in-text citations, suppress-author and locators', () => {
  const apa = getCslStyle('hi-apa-7')!;
  assert.equal(renderCitation(apa, items, ['a']), '(Smith, 2020)');
  assert.equal(renderCitation(apa, items, ['a'], { suppressAuthor: true }), '(2020)');
  assert.equal(renderCitation(apa, items, ['a'], { locator: '42' }), '(Smith, 2020, p. 42)');
  const vancouver = getCslStyle('hi-vancouver')!;
  const numbers = new Map([
    ['a', 1],
    ['b', 2],
  ]);
  assert.equal(renderCitation(vancouver, items, ['a', 'b'], { numbers }), '[1, 2]');
  assert.equal(renderCitation(apa, items, ['missing']), '');
});

test('applyCitations replaces markers with in-text citations and records cited keys', () => {
  const apa = getCslStyle('hi-apa-7')!;
  const result = applyCitations(apa, items, 'Text [@a] and more [@b; @a] end.');
  assert.equal(result.text, 'Text (Smith, 2020) and more (Lovelace & Babbage, 2019; Smith, 2020) end.');
  assert.deepEqual(result.cited, ['a', 'b']);

  const numeric = applyCitations(getCslStyle('hi-ieee')!, items, 'One [@b], two [@a], again [@b].');
  assert.equal(numeric.text, 'One [1], two [2], again [1].');
  assert.deepEqual([...numeric.numbers.entries()], [
    ['b', 1],
    ['a', 2],
  ]);
  assert.equal(applyCitations(apa, items, 'No refs [@unknown]').cited.length, 0);
});

test('custom CSL styles can be parsed and imported', () => {
  const xml =
    '<style xmlns="http://purl.org/net/xbiblio/csl" hi-id="custom-1"><info><title>My Style</title></info>' +
    '<citation><layout prefix="(" suffix=")"><names variable="author"><name form="short"/></names></layout></citation>' +
    '<bibliography><layout suffix="."><text variable="title"/></layout></bibliography></style>';
  const style = parseCslStyle(xml, 'fallback');
  assert.equal(style.title, 'My Style');
  assert.equal(renderCitation(style, items, ['a']), '(Smith)');
  assert.deepEqual(renderBibliography(style, items).map((entry) => entry.text), [
    'First study.',
    'Analytical engines.',
    'Third paper.',
    'Fourth paper.',
    'Fifth paper.',
  ]);
  const imported = importCslStyle(xml, 'custom-1');
  assert.equal(imported.id, 'custom-1');
  assert.ok(listCslStyles().some((item) => item.id === 'custom-1'));
  assert.throws(() => parseCslStyle('<not-a-style/>'));
  assert.throws(() => parseCslStyle('<style><info/></style>'));
});
