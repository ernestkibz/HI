import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import { initialCodeState, codeCommands, type CodeDocumentState } from './codeDocument';

function newHost() {
  return new DocumentHost<CodeDocumentState>('code-test', initialCodeState, codeCommands);
}

const human = { id: 'u1', kind: 'human' as const };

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
