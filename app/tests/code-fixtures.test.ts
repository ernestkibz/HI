import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeLine } from '../src/lib/code-highlight.ts';
import { hasUnmergedChanges } from '../src/lib/git-diff.ts';

function kinds(line: string, language: string): string[] {
  return tokenizeLine(line, language, { inBlockComment: false })
    .filter((token) => token.kind !== 'plain')
    .map((token) => `${token.kind}:${token.text.trim()}`);
}

test('multi-language fixtures highlight their own syntax', () => {
  assert.deepEqual(kinds('def run(value):  # note', 'python'), ['keyword:def', 'comment:# note']);
  assert.deepEqual(kinds('fn main() { // entry', 'rust'), ['keyword:fn', 'comment:// entry']);
  assert.deepEqual(kinds('SELECT id FROM users -- all', 'sql'), [
    'keyword:SELECT',
    'keyword:FROM',
    'comment:-- all',
  ]);
  assert.deepEqual(kinds('echo "ready" # greeting', 'shell'), ['keyword:echo', 'string:"ready"', 'comment:# greeting']);
  assert.deepEqual(kinds('const total = 0x1F;', 'javascript'), ['keyword:const', 'number:0x1F']);
  assert.deepEqual(kinds('public static string Name = "HI";', 'csharp'), [
    'keyword:public',
    'keyword:static',
    'keyword:string',
    'type:Name',
    'string:"HI"',
  ]);
  assert.deepEqual(kinds('{"name": "HI", "ok": true}', 'json'), ['string:"name"', 'string:"HI"', 'string:"ok"', 'literal:true']);
  // Unknown languages stay plain text rather than being mis-coloured.
  assert.deepEqual(kinds('def run(value):', 'unknown-lang'), []);
});

test('unmerged git statuses are recognised for conflict recovery', () => {
  assert.equal(hasUnmergedChanges([{ status: 'UU' }]), true);
  assert.equal(hasUnmergedChanges([{ status: 'AA' }]), true);
  assert.equal(hasUnmergedChanges([{ status: 'DU' }]), true);
  assert.equal(hasUnmergedChanges([{ status: 'M' }]), false);
  assert.equal(hasUnmergedChanges([{ status: '??' }]), false);
  assert.equal(hasUnmergedChanges([]), false);
});
