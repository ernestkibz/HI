import assert from 'node:assert/strict';
import test from 'node:test';
import { tokenizeLine } from './syntaxHighlight';

test('tokenizes TypeScript keywords, strings, and comments', () => {
  const tokens = tokenizeLine('const label = "hi"; // note', 'typescript');
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.value === 'const'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value === '"hi"'));
  assert.ok(tokens.some((t) => t.type === 'comment' && t.value.includes('note')));
});

test('preserves exact line text when rejoining tokens', () => {
  const line = 'export function compute(x: number): number { return x * 42; }';
  const joined = tokenizeLine(line, 'typescript').map((t) => t.value).join('');
  assert.equal(joined, line);
});

test('tokenizes SQL keywords and comments', () => {
  const line = 'SELECT id FROM users -- fetch ids';
  const tokens = tokenizeLine(line, 'sql');
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.value === 'SELECT'));
  assert.ok(tokens.some((t) => t.type === 'comment' && t.value.includes('fetch ids')));
  assert.equal(tokens.map((t) => t.value).join(''), line);
});
