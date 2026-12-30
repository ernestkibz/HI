import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ProjectSession, type DocumentSpec } from './projectSession';
import { loadDocument } from './projectStore';
import type { Actor } from './documentHost';

interface SheetState {
  title: string;
  cells: Record<string, string>;
}

const human: Actor = { id: 'human-1', kind: 'human' };
const now = () => '2026-01-01T00:00:00.000Z';

const sheetSpec: DocumentSpec<SheetState> = {
  id: 'sheet-1',
  app: 'sheets',
  title: 'Budget',
  initialState: { title: 'Untitled', cells: {} },
  commands: [
    {
      name: 'sheets.setCell',
      risk: 'write',
      reversible: true,
      apply: (state: SheetState, args: { cell: string; value: string }) => ({
        ...state,
        cells: { ...state.cells, [args.cell]: args.value },
      }),
    },
  ],
};

async function withRoot(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), 'hi-session-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }).catch(() => {});
  }
}

test('a session creates a project and attaches a document', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    const host = await session.attachDocument(sheetSpec);

    assert.equal(session.manifest.id, 'p-1');
    assert.equal(host.documentId, 'sheet-1');
    assert.equal(host.revision, 0);
    assert.equal(session.documents().length, 1);
  });
});

test('execute autosaves the document and its journal', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);

    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: '42' },
      actor: human,
    });
    await session.flush();

    const stored = await loadDocument<SheetState>(root, 'sheet-1');
    assert.equal(stored?.revision, 1);
    assert.equal(stored?.state.cells.A1, '42');
    assert.equal(session.lastSaveError, null);
  });
});

test('a reopened project restores state and continues the revision', async () => {
  await withRoot(async (root) => {
    const first = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await first.attachDocument(sheetSpec);
    await first.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: '42' },
      actor: human,
    });
    await first.flush();

    const second = await ProjectSession.open(root, { now });
    const host = await second.attachDocument(sheetSpec);

    assert.equal(host.state.cells.A1, '42');
    assert.equal(host.revision, 1);

    const next = await second.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'B2', value: '99' },
      actor: human,
    });
    assert.equal(next.revision, 2);
    await second.flush();
  });
});

test('undo and redo autosave through the session', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);

    const entry = await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: '42' },
      actor: human,
    });
    await session.undo('sheet-1', entry.id, human);
    await session.flush();
    assert.equal(session.host<SheetState>('sheet-1').state.cells.A1, undefined);

    await session.redo('sheet-1', human);
    await session.flush();

    const stored = await loadDocument<SheetState>(root, 'sheet-1');
    assert.equal(stored?.state.cells.A1, '42');
    assert.equal(stored?.revision, 3);
  });
});

test('an unknown document is refused', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await assert.rejects(() => session.execute('ghost', { command: 'x', actor: human }));
  });
});
