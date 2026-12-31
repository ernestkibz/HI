import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  codeCommands,
  codeLanguageFromFileName,
  findCodeMatches,
  initialCodeState,
  replaceCodeMatches,
  type CodeDocumentState,
} from './codeDocument';

function newHost() {
  return new DocumentHost<CodeDocumentState>('code-test', initialCodeState, codeCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('code.createFile creates a persisted tab and links the top-level buffer', () => {
  const host = newHost();
  host.execute({ command: 'code.createFile', args: { id: 'file-2', fileName: 'util.py', language: 'python' }, actor: human });
  assert.equal(host.state.fileName, 'util.py');
  assert.equal(host.state.language, 'python');
  assert.equal(host.state.files?.length, 2);
  assert.equal(host.state.files?.[1].id, 'file-2');
});

test('code.selectFile saves the active buffer before switching tabs', () => {
  const host = newHost();
  host.execute({ command: 'code.createFile', args: { id: 'file-2', fileName: 'util.py', language: 'python' }, actor: human });
  host.execute({ command: 'code.setContent', args: { content: 'print("tab two")' }, actor: human });
  host.execute({ command: 'code.selectFile', args: { id: 'file-1' }, actor: human });
  assert.equal(host.state.fileName, 'main.ts');
  assert.equal(host.state.files?.find((file) => file.id === 'file-2')?.content, 'print("tab two")');
  host.execute({ command: 'code.selectFile', args: { id: 'file-2' }, actor: human });
  assert.equal(host.state.content, 'print("tab two")');
});

test('code.removeFile keeps at least one tab and activates a survivor', () => {
  const host = newHost();
  host.execute({ command: 'code.createFile', args: { id: 'file-2', fileName: 'util.py', language: 'python' }, actor: human });
  host.execute({ command: 'code.removeFile', args: { id: 'file-2' }, actor: human });
  assert.equal(host.state.files?.length, 1);
  assert.equal(host.state.fileName, 'main.ts');
  assert.throws(
    () => host.execute({ command: 'code.removeFile', args: { id: 'file-1' }, actor: human }),
    /at least one file/,
  );
});

test('file tab commands are reversible with the document history', () => {
  const host = newHost();
  const entry = host.execute({ command: 'code.createFile', args: { id: 'file-2', fileName: 'util.py', language: 'python' }, actor: human });
  assert.equal(host.state.files?.length, 2);
  host.undo(entry.id, human);
  assert.equal(host.state.files?.length, 1);
  assert.equal(host.state.fileName, 'main.ts');
});

test('code.setContent replaces the buffer and is undoable', () => {
  const host = newHost();
  const entry = host.execute({ command: 'code.setContent', args: { content: 'const x = 1;' }, actor: human });
  assert.equal(host.state.content, 'const x = 1;');
  host.undo(entry.id, human);
  assert.equal(host.state.content, initialCodeState.content);
});

test('code.rename trims and rejects empty or illegal names', () => {
  const host = newHost();
  host.execute({ command: 'code.rename', args: { fileName: '  index.ts  ' }, actor: human });
  assert.equal(host.state.fileName, 'index.ts');
  assert.throws(() => host.execute({ command: 'code.rename', args: { fileName: ' ' }, actor: human }));
  assert.throws(() =>
    host.execute({ command: 'code.rename', args: { fileName: 'a/b.ts' }, actor: human }),
  );
});

test('code.setLanguage accepts known languages and rejects unknown ones', () => {
  const host = newHost();
  host.execute({ command: 'code.setLanguage', args: { language: 'python' }, actor: human });
  assert.equal(host.state.language, 'python');
  assert.throws(() =>
    host.execute({ command: 'code.setLanguage', args: { language: 'cobol' as never }, actor: human }),
  );
});

test('codeLanguageFromFileName maps common extensions and falls back to plaintext', () => {
  assert.equal(codeLanguageFromFileName('main.ts'), 'typescript');
  assert.equal(codeLanguageFromFileName('App.tsx'), 'tsx');
  assert.equal(codeLanguageFromFileName('script.js'), 'javascript');
  assert.equal(codeLanguageFromFileName('README.MD'), 'markdown');
  assert.equal(codeLanguageFromFileName('query.sql'), 'sql');
  assert.equal(codeLanguageFromFileName('Makefile'), 'plaintext');
  assert.equal(codeLanguageFromFileName('data.xyz'), 'plaintext');
});

test('findCodeMatches reports positions and replaceCodeMatches handles case and all', () => {
  const content = 'let Foo = 1;\nfoo += Foo;';
  const matches = findCodeMatches(content, 'foo', { matchCase: false });
  assert.deepEqual(
    matches.map((match) => [match.line, match.column]),
    [
      [1, 5],
      [2, 1],
      [2, 8],
    ],
  );
  assert.equal(findCodeMatches(content, 'foo', { matchCase: true }).length, 1);
  assert.deepEqual(replaceCodeMatches(content, 'Foo', 'bar', { matchCase: true, all: false }), {
    content: 'let bar = 1;\nfoo += Foo;',
    replaced: 1,
  });
  assert.deepEqual(replaceCodeMatches(content, 'foo', 'x', { matchCase: false, all: true }), {
    content: 'let x = 1;\nx += x;',
    replaced: 3,
  });
  assert.deepEqual(replaceCodeMatches(content, 'none', 'x'), { content, replaced: 0 });
});

test('code.replaceText and code.replaceFile are reversible commands', () => {
  const host = newHost();
  host.execute({
    command: 'code.replaceFile',
    args: { fileName: ' data.json ', language: 'json', content: '{"a": "old"}' },
    actor: human,
  });
  assert.equal(host.state.fileName, 'data.json');
  assert.equal(host.state.language, 'json');

  const replaced = host.execute({
    command: 'code.replaceText',
    args: { query: 'old', replacement: 'new', all: true },
    actor: human,
  });
  assert.equal(host.state.content, '{"a": "new"}');
  host.undo(replaced.id, human);
  assert.equal(host.state.content, '{"a": "old"}');

  assert.throws(() =>
    host.execute({
      command: 'code.replaceText',
      args: { query: 'missing', replacement: 'x' },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'code.replaceFile',
      args: { fileName: 'a/b.ts', language: 'typescript', content: '' },
      actor: human,
    }),
  );
});
