import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  ProjectStoreError,
  appendJournalEntry,
  assertSafeDocumentId,
  createProject,
  inspectRecovery,
  loadAutopilotRun,
  loadDocument,
  openProject,
  projectPaths,
  readJournal,
  saveAutopilotRun,
  saveDocument,
  setProjectWorkMode,
  type StoredDocument,
} from './projectStore';
import type { JournalEntry } from './documentHost';
import type { AutopilotRunSnapshot } from './autopilot';

const actor = { id: 'human-1', kind: 'human' as const };

async function withProject(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), 'hi-store-'));
  try {
    await createProject(root, { name: 'Test project', id: 'p-1' });
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function entry(revision: number): JournalEntry {
  return {
    id: `entry-${revision}`,
    command: 'doc.rename',
    args: { revision },
    actor,
    baseRevision: revision - 1,
    revision,
    committedAt: '2026-01-01T00:00:00.000Z',
    risk: 'write',
    reversible: true,
  };
}

function doc<T>(id: string, state: T, revision: number): StoredDocument<T> {
  return {
    formatVersion: 1,
    id,
    revision,
    state,
    savedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('createProject writes a manifest that openProject reads', async () => {
  await withProject(async (root) => {
    const manifest = await openProject(root);
    assert.equal(manifest.id, 'p-1');
    assert.equal(manifest.name, 'Test project');
    assert.equal(manifest.formatVersion, 1);
  });
});

test('documents round-trip through the project folder', async () => {
  await withProject(async (root) => {
    await saveDocument(root, doc('main', { title: 'Hello' }, 3));

    const loaded = await loadDocument<{ title: string }>(root, 'main');
    assert.equal(loaded?.revision, 3);
    assert.equal(loaded?.state.title, 'Hello');
  });
});

test('a missing document loads as null', async () => {
  await withProject(async (root) => {
    assert.equal(await loadDocument(root, 'nope'), null);
  });
});

test('unsafe document ids are rejected', async () => {
  assert.throws(() => assertSafeDocumentId('../escape'), ProjectStoreError);
  assert.throws(() => assertSafeDocumentId('a/b'), ProjectStoreError);
  assert.equal(assertSafeDocumentId('doc-1'), 'doc-1');
});

test('journal entries append and read back in order', async () => {
  await withProject(async (root) => {
    await appendJournalEntry(root, 'main', entry(1));
    await appendJournalEntry(root, 'main', entry(2));

    const result = await readJournal(root, 'main');
    assert.equal(result.discardedTrailingLine, false);
    assert.deepEqual(
      result.entries.map((item) => item.revision),
      [1, 2],
    );
  });
});

test('a torn final journal line is discarded, not fatal', async () => {
  await withProject(async (root) => {
    await appendJournalEntry(root, 'main', entry(1));
    const file = projectPaths(root).journalFile('main');
    const existing = await readJournal(root, 'main');
    assert.equal(existing.entries.length, 1);
    // Simulate a crash mid-append: a partial JSON object with no newline.
    await writeFile(file, `${JSON.stringify(entry(1))}\n{"revision":2,"comm`, 'utf8');

    const result = await readJournal(root, 'main');
    assert.equal(result.discardedTrailingLine, true);
    assert.equal(result.entries.length, 1);
  });
});

test('recovery reports a matching document and journal as ok', async () => {
  await withProject(async (root) => {
    await saveDocument(root, doc('main', { title: 'x' }, 1));
    await appendJournalEntry(root, 'main', entry(1));

    const reports = await inspectRecovery(root);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].issue, 'ok');
  });
});

test('recovery flags a journal ahead of the saved document', async () => {
  await withProject(async (root) => {
    await saveDocument(root, doc('main', { title: 'x' }, 1));
    await appendJournalEntry(root, 'main', entry(1));
    await appendJournalEntry(root, 'main', entry(2));

    const reports = await inspectRecovery(root);
    assert.equal(reports[0].issue, 'journal-ahead');
    assert.equal(reports[0].journalRevision, 2);
    assert.equal(reports[0].documentRevision, 1);
  });
});

test('recovery flags a document ahead of the journal', async () => {
  await withProject(async (root) => {
    await saveDocument(root, doc('main', { title: 'x' }, 2));
    await appendJournalEntry(root, 'main', entry(1));

    const reports = await inspectRecovery(root);
    assert.equal(reports[0].issue, 'document-ahead');
  });
});

test('recovery flags a document with no journal', async () => {
  await withProject(async (root) => {
    await saveDocument(root, doc('main', { title: 'x' }, 1));

    const reports = await inspectRecovery(root);
    assert.equal(reports[0].issue, 'journal-missing');
  });
});

test('a new project is Human-led and the work mode survives a reload', async () => {
  await withProject(async (root) => {
    assert.equal((await openProject(root)).workMode, 'human-led');

    await setProjectWorkMode(root, 'collaborative');
    assert.equal((await openProject(root)).workMode, 'collaborative');

    await assert.rejects(() => setProjectWorkMode(root, 'yolo' as never), ProjectStoreError);
  });
});

test('a manifest with no work mode reads as Human-led', async () => {
  await withProject(async (root) => {
    const file = projectPaths(root).manifest;
    await writeFile(file, JSON.stringify({ formatVersion: 1, id: 'p-1', name: 'Old', createdAt: 'x' }));
    assert.equal((await openProject(root)).workMode, 'human-led');
  });
});

const snapshot: AutopilotRunSnapshot = {
  version: 1,
  documentId: 'doc-1',
  plan: {
    id: 'plan-1',
    title: 'Fill the sheet',
    goal: 'Header row',
    phases: [
      {
        id: 'phase-1',
        title: 'Header',
        actions: [{ command: 'doc.set', args: { key: 'A1', value: 'Name' }, summary: 'Set A1' }],
      },
    ],
  },
  phases: [
    {
      id: 'phase-1',
      status: 'awaiting-review',
      appliedActions: 1,
      checkpointRevision: 1,
      acknowledgedBy: null,
      blockedReason: null,
    },
  ],
  events: [
    {
      at: '2026-01-01T00:00:00.000Z',
      kind: 'checkpoint',
      phaseId: 'phase-1',
      message: 'Checkpoint at revision 1',
      revision: 1,
    },
  ],
  savedAt: '2026-01-01T00:00:00.000Z',
};

test('an Autopilot run snapshot is saved in the project and can be cleared', async () => {
  await withProject(async (root) => {
    assert.equal(await loadAutopilotRun(root), null);

    await saveAutopilotRun(root, snapshot);
    assert.deepEqual(await loadAutopilotRun(root), snapshot);

    await saveAutopilotRun(root, null);
    assert.equal(await loadAutopilotRun(root), null);
  });
});

test('a malformed Autopilot snapshot file reads as no run', async () => {
  await withProject(async (root) => {
    await writeFile(projectPaths(root).autopilot, '{not json');
    assert.equal(await loadAutopilotRun(root), null);
  });
});
