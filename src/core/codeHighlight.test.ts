import test from 'node:test';
import assert from 'node:assert/strict';
import { caretPosition, highlightCodeHtml, highlightLanguageFor } from './codeHighlight';

test('highlightLanguageFor maps editor languages to tokenizer languages', () => {
  assert.equal(highlightLanguageFor('typescript'), 'typescript');
  assert.equal(highlightLanguageFor('tsx'), 'typescript');
  assert.equal(highlightLanguageFor('javascript'), 'typescript');
  assert.equal(highlightLanguageFor('sql'), 'sql');
  assert.equal(highlightLanguageFor('python'), null);
  assert.equal(highlightLanguageFor('plaintext'), null);
});

test('highlightCodeHtml colors tokens and escapes markup', () => {
  const html = highlightCodeHtml('<script>alert(1)</script>', 'typescript');
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;'));
  assert.ok(html.includes('script'));
  assert.ok(html.includes('&gt;'));
  const code = highlightCodeHtml('const x = "a<b";', 'typescript');
  assert.ok(code.includes('color:#569cd6'));
  assert.ok(code.includes('&lt;'));
  assert.ok(code.includes('const'));
  assert.equal(highlightCodeHtml('<b>x</b>', 'python'), '&lt;b&gt;x&lt;/b&gt;');
});

test('caretPosition reports 1-based line and column', () => {
  assert.deepEqual(caretPosition('abc\ndef', 0), { line: 1, column: 1 });
  assert.deepEqual(caretPosition('abc\ndef', 4), { line: 2, column: 1 });
  assert.deepEqual(caretPosition('abc\ndef', 6), { line: 2, column: 3 });
});
