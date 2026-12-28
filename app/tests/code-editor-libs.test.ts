import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highlightCode, tokenizeLine } from '../src/lib/code-highlight.ts';
import { findAllMatches, replaceAllMatches, replaceMatchAt } from '../src/lib/code-search.ts';
import { expandSnippet, snippetsFor } from '../src/lib/code-snippets.ts';
import { diffSummary, lineDiff } from '../src/lib/line-diff.ts';

test('tokenizeLine marks keywords, strings, numbers and comments', () => {
  const state = { inBlockComment: false };
  const tokens = tokenizeLine('const total = count + 42; // add', 'typescript', state);
  assert.ok(tokens.some((token) => token.kind === 'keyword' && token.text === 'const'));
  assert.ok(tokens.some((token) => token.kind === 'number' && token.text === '42'));
  assert.ok(tokens.some((token) => token.kind === 'comment' && token.text === '// add'));

  const quoted = tokenizeLine('const name = "HI \\"editor\\"";', 'typescript', state);
  assert.ok(quoted.some((token) => token.kind === 'string' && token.text === '"HI \\"editor\\""'));
});

test('block comments carry across lines and HTML is escaped', () => {
  const state = { inBlockComment: false };
  const first = tokenizeLine('/* start', 'typescript', state);
  assert.equal(first[0].kind, 'comment');
  assert.equal(state.inBlockComment, true);
  const second = tokenizeLine('still inside */ const x = 1;', 'typescript', state);
  assert.equal(second[0].kind, 'comment');
  assert.equal(state.inBlockComment, false);

  const html = highlightCode('const x = "<b>&";', 'typescript');
  assert.match(html, /tok-keyword/);
  assert.match(html, /&lt;b&gt;&amp;/);
  assert.doesNotMatch(html, /<b>/);
  assert.equal(highlightCode('<div>', 'plaintext'), '&lt;div&gt;\n');
});

test('findAllMatches honours case and word options', () => {
  const text = 'foo Foo foo food foo';
  assert.equal(findAllMatches(text, 'foo').length, 5);
  assert.deepEqual(findAllMatches(text, 'Foo', { matchCase: true }), [4]);
  assert.equal(findAllMatches(text, 'foo', { wholeWord: true }).length, 4);
  assert.equal(findAllMatches(text, '').length, 0);
  assert.deepEqual(findAllMatches('a.b aXb', 'a.b'), [0]);
});

test('replace helpers rewrite the intended matches', () => {
  const changed = replaceAllMatches('one two one', 'one', '1');
  assert.equal(changed.text, '1 two 1');
  assert.equal(changed.replaced, 2);

  const single = replaceMatchAt('one two one', 'one', '1', 8);
  assert.equal(single.text, 'one two 1');
  assert.equal(single.replaced, 1);
  // A stale offset that is no longer a match changes nothing.
  assert.equal(replaceMatchAt('one two one', 'one', '1', 3).replaced, 0);
});

test('snippet expansion replaces the prefix and positions the caret', () => {
  const snippets = snippetsFor('typescript');
  const expansion = expandSnippet('clg', 3, 'typescript', snippets);
  assert.equal(expansion.expanded, true);
  assert.equal(expansion.value, 'console.log();');
  assert.equal(expansion.caret, 'console.log('.length);

  // Mid-word prefixes do not expand.
  assert.equal(expandSnippet('clg', 2, 'typescript', snippets).expanded, false);
  assert.equal(expandSnippet('zzz', 3, 'typescript', snippets).expanded, false);
  assert.equal(expandSnippet('x clg', 5, 'typescript', snippets).value, 'x console.log();');
});

test('lineDiff reports unchanged, removed and added lines with numbering', () => {
  const rows = lineDiff('a\nb\nc\n', 'a\nB\nc\nd\n');
  assert.deepEqual(
    rows.map((row) => `${row.kind}:${row.text}:${row.oldLine ?? '-'}:${row.newLine ?? '-'}`),
    ['same:a:1:1', 'del:b:2:-', 'add:B:-:2', 'same:c:3:3', 'add:d:-:4'],
  );
  assert.deepEqual(diffSummary(rows), { added: 2, removed: 1 });

  const identical = lineDiff('same\n', 'same\n');
  assert.deepEqual(diffSummary(identical), { added: 0, removed: 0 });
});
