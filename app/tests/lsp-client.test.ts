import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTextEdits,
  completionLabels,
  filePathFromUri,
  hoverText,
  locationList,
  lspFileUri,
  offsetAtPosition,
  parseLspConfig,
  pickServerForFile,
  positionAtOffset,
  workspaceEditChanges,
} from '../src/lib/lsp-client.ts';

test('parseLspConfig and pickServerForFile match extensions', () => {
  const configs = parseLspConfig(
    JSON.stringify({
      servers: [
        { language: 'typescript', command: 'typescript-language-server', args: ['--stdio'], extensions: ['.ts', '.tsx'] },
        { language: 'broken' },
      ],
    }),
  );
  assert.equal(configs.length, 1);
  assert.equal(pickServerForFile(configs, 'C:/work/src/App.tsx')?.language, 'typescript');
  assert.equal(pickServerForFile(configs, 'C:/work/app.py'), null);
});

test('file URIs round-trip Windows and POSIX paths', () => {
  assert.equal(lspFileUri('C:\\work\\src\\App.ts'), 'file:///C:/work/src/App.ts');
  assert.equal(filePathFromUri('file:///C:/work/src/App.ts'), 'C:\\work\\src\\App.ts');
  assert.equal(filePathFromUri('file:///work/src/App.ts'), '/work/src/App.ts');
});

test('positions and offsets agree across line endings', () => {
  const text = 'one\ntwo\nthree';
  assert.equal(offsetAtPosition(text, { line: 1, character: 2 }), 6);
  assert.deepEqual(positionAtOffset(text, 6), { line: 1, character: 2 });
  assert.equal(offsetAtPosition(text, { line: 99, character: 0 }), text.length);
});

test('applyTextEdits applies overlapping-safe edits from the end', () => {
  const text = 'const oldName = oldName + 1;\n';
  const result = applyTextEdits(text, [
    { range: { start: { line: 0, character: 6 }, end: { line: 0, character: 13 } }, newText: 'newName' },
    { range: { start: { line: 0, character: 16 }, end: { line: 0, character: 23 } }, newText: 'newName' },
  ]);
  assert.equal(result, 'const newName = newName + 1;\n');
});

test('completion, hover and location replies normalise', () => {
  assert.deepEqual(
    completionLabels({ items: [{ label: 'print', detail: 'builtin' }, { label: '' }] }),
    [{ label: 'print', detail: 'builtin' }],
  );
  assert.equal(hoverText({ contents: { kind: 'markdown', value: 'function print' } }), 'function print');
  assert.deepEqual(
    locationList([
      { uri: 'file:///C:/work/a.ts', range: { start: { line: 2, character: 4 } } },
      { targetUri: 'file:///C:/work/b.ts', targetSelectionRange: { start: { line: 0, character: 0 } } },
    ]),
    [
      { file: 'C:\\work\\a.ts', line: 3, column: 5 },
      { file: 'C:\\work\\b.ts', line: 1, column: 1 },
    ],
  );
});

test('workspaceEditChanges extracts valid edits', () => {
  const changes = workspaceEditChanges({
    changes: {
      'file:///C:/work/a.ts': [
        { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }, newText: 'x' },
        { range: {}, newText: 3 },
      ],
    },
  });
  assert.equal(changes.length, 1);
  assert.equal(changes[0].file, 'C:\\work\\a.ts');
  assert.equal(changes[0].edits.length, 1);
});
