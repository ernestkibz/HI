import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from '../core/documentHost';
import {
  activeDocument,
  activeDocumentCommandNames,
  executeOnActiveDocument,
  setActiveDocument,
} from './activeDocument';

interface Counter {
  count: number;
}

function makeHost(): DocumentHost<Counter> {
  return new DocumentHost<Counter>(
    'counter',
    { count: 0 },
    [
      {
        name: 'counter.inc',
        risk: 'write',
        reversible: true,
        apply: (state) => ({ count: state.count + 1 }),
      },
    ],
  );
}

test('an active document exposes its command names and runs accepted commands', async () => {
  const host = makeHost();
  setActiveDocument(host as unknown as DocumentHost<unknown>, async (command, args) => {
    host.execute({ command, args, actor: { id: 'local-human', kind: 'human', label: 'You' } });
  });

  assert.equal(activeDocument(), host as unknown as DocumentHost<unknown>);
  assert.deepEqual(activeDocumentCommandNames(), ['counter.inc']);

  const result = await executeOnActiveDocument('counter.inc', undefined);
  assert.equal(result.ok, true);
  assert.equal(host.state.count, 1);

  setActiveDocument(null, async () => undefined);
});

test('an unknown command on the active document reports a failure', async () => {
  const host = makeHost();
  setActiveDocument(host as unknown as DocumentHost<unknown>, async (command, args) => {
    host.execute({ command, args, actor: { id: 'local-human', kind: 'human', label: 'You' } });
  });

  const result = await executeOnActiveDocument('counter.nope', undefined);
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /counter\.nope/);
  assert.equal(host.state.count, 0);

  setActiveDocument(null, async () => undefined);
});

test('with no active document the suggestion is refused', async () => {
  setActiveDocument(null, async () => undefined);
  assert.equal(activeDocument(), null);
  assert.deepEqual(activeDocumentCommandNames(), []);
  const result = await executeOnActiveDocument('counter.inc', undefined);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'No document is open');
});
