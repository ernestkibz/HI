import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDictionary,
  defaultDictionary,
  findSpellingIssues,
  parseWordList,
  suggestSpellings,
  tokenizeWords,
} from './spellcheck';
import type { WriterDocumentState } from './writerDocument';

test('tokenizeWords finds words with positions and strips possessives', () => {
  const words = tokenizeWords("Hello, the world's best co-op!");
  assert.deepEqual(
    words.map((word) => word.word),
    ['Hello', 'the', 'world', 'best', 'co-op'],
  );
  assert.equal(words[0].start, 0);
  assert.equal(words[0].end, 5);
  assert.equal(words[1].start, 7);
});

test('the built-in dictionary knows common words and rejects gibberish', () => {
  const dictionary = defaultDictionary();
  assert.ok(dictionary.has('document'));
  assert.ok(dictionary.has('the'));
  assert.equal(dictionary.has('xqzvbn'), false);
});

test('parseWordList reads one word per line and ignores comments', () => {
  assert.deepEqual(parseWordList('alpha\n# note\nbeta  \n\ngamma # tail\n'), [
    'alpha',
    'beta',
    'gamma',
  ]);
});

test('plurals and simple inflections are accepted', () => {
  const dictionary = createDictionary(['book', 'city', 'box']);
  const words = tokenizeWords('books cities boxes');
  const state: WriterDocumentState = {
    title: 't',
    blocks: [{ id: 'b1', style: 'normal', text: 'books cities boxes' }],
  };
  assert.equal(findSpellingIssues(state, dictionary).length, 0);
  assert.equal(words.length, 3);
});

test('findSpellingIssues reports paragraph and table-cell words', () => {
  const dictionary = createDictionary(['the', 'table', 'cell', 'word']);
  const state: WriterDocumentState = {
    title: 't',
    blocks: [
      { id: 'b1', style: 'normal', text: 'The wrod table' },
      { id: 't1', style: 'normal', text: '', table: { rows: [['cell', 'celll']] } },
      { id: 'i1', style: 'normal', text: '', image: { mime: 'image/png', data: 'iVBORw0KGgo=', alt: '', widthPx: 1, heightPx: 1 } },
    ],
  };
  const issues = findSpellingIssues(state, dictionary);
  assert.equal(issues.length, 2);
  assert.equal(issues[0].word, 'wrod');
  assert.equal(issues[0].blockId, 'b1');
  assert.equal(issues[1].word, 'celll');
  assert.deepEqual(issues[1].cell, { row: 0, column: 1 });
  assert.ok(issues[0].suggestions.includes('word'));
});

test('suggestSpellings returns the nearest words first', () => {
  const dictionary = createDictionary(['word', 'world', 'ward', 'wore', 'zzzz']);
  const suggestions = suggestSpellings('wrod', dictionary);
  assert.ok(suggestions.includes('word'));
  assert.equal(suggestions.includes('zzzz'), false);
  assert.ok(suggestions.length <= 5);
});
