import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hexDump,
  parseDapConfig,
  pickDapAdapter,
  sourceBreakpoints,
} from '../src/lib/dap-client.ts';

test('parseDapConfig keeps complete local adapters and skips malformed entries', () => {
  const adapters = parseDapConfig(
    JSON.stringify({
      adapters: [
        {
          language: 'csharp',
          type: 'coreclr',
          command: 'vsdbg',
          args: ['--interpreter=vscode'],
          extensions: ['.cs', '.csx'],
          program: 'bin/Debug/net8.0/App.dll',
        },
        { language: 'python', type: 'debugpy', command: '' },
      ],
    }),
  );
  assert.equal(adapters.length, 1);
  assert.equal(adapters[0].type, 'coreclr');
  assert.equal(pickDapAdapter(adapters, 'C:/work/Program.cs')?.language, 'csharp');
  assert.equal(pickDapAdapter(adapters, 'C:/work/app.py'), null);
});

test('sourceBreakpoints includes conditions only when non-empty', () => {
  assert.deepEqual(
    sourceBreakpoints([
      { line: 3 },
      { line: 7, condition: 'count > 3' },
      { line: 9, condition: '   ' },
    ]),
    [{ line: 3 }, { line: 7, condition: 'count > 3' }, { line: 9 }],
  );
});

test('hexDump prints addresses, hex bytes and ascii for base64 memory', () => {
  const bytes = Uint8Array.from({ length: 18 }, (_, index) => index + 64);
  const base64 = Buffer.from(bytes).toString('base64');
  const dump = hexDump(base64, 0x1000);
  const lines = dump.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('00001000  40 41 42'));
  assert.ok(lines[0].endsWith('@ABCDEFGHIJKLMNO'));
  assert.ok(lines[1].startsWith('00001010  50 51'));
  assert.equal(hexDump('***', 0), '');
});
