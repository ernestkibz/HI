import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ProjectSession, type DocumentSpec } from './projectSession';
import { loadDocument, readJournal } from './projectStore';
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

test('a session starts Human-led and the AI must propose there', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    const host = await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai' };

    assert.equal(session.workMode, 'human-led');
    assert.throws(
      () => host.execute({ command: 'sheets.setCell', args: { cell: 'A1', value: '1' }, actor: ai }),
      /human-led/,
    );
    assert.equal(host.state.cells.A1, undefined);
  });
});

test('changing the work mode makes AI execution possible and is audited', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    const host = await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai' };

    session.setWorkMode('collaborative');
    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: '9' },
      actor: ai,
    });
    assert.equal(host.state.cells.A1, '9');

    await session.flush();
    const journal = await readJournal(root, 'hwp');
    const entry = journal.entries.find((item) => item.command === 'hwp.mode.change');
    assert.ok(entry, 'mode change entry is written');
    assert.deepEqual(entry!.args, { scope: 'session', previous: 'human-led', next: 'collaborative' });
    assert.equal(entry!.actor.kind, 'human');
  });
});

test('the project work mode is saved and restored when the project is reopened', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    session.setWorkMode('collaborative');
    await session.flush();

    const reopened = await ProjectSession.open(root, { now });
    assert.equal(reopened.workMode, 'collaborative');

    // A reopened session keeps the AI's write access it had before closing.
    const host = await reopened.attachDocument(sheetSpec);
    reopened.setWorkMode('collaborative');
    host.execute({
      command: 'sheets.setCell',
      args: { cell: 'B2', value: '7' },
      actor: { id: 'ai-1', kind: 'ai' },
    });
    assert.equal(host.state.cells.B2, '7');
  });
});

test('a handoff is recorded, accepted by the recipient, and survives reopening', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai', label: 'Hi AI' };

    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: 'x' },
      actor: human,
    });
    const offer = session.offerHandoff(
      { scope: 'sheets', documentId: 'sheet-1', summary: 'Needs your decision' },
      ai,
    );
    assert.equal(offer.from, 'ai');
    assert.equal(offer.to, 'human');
    assert.equal(offer.baseRevision, 1);
    assert.equal(session.pendingHandoffs().length, 1);

    const accepted = session.acceptHandoff(offer.id, human);
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.decidedBy, human.id);
    await session.flush();

    const reopened = await ProjectSession.open(root, { now });
    assert.equal(reopened.handoffs.length, 1);
    assert.equal(reopened.handoffs[0].status, 'accepted');
    assert.equal(reopened.handoffs[0].summary, 'Needs your decision');
  });
});

test('a human can delegate to the AI and the AI side accepts at the same revision', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai', label: 'Hi AI' };

    const offer = session.offerHandoff(
      { scope: 'sheets', documentId: 'sheet-1', summary: 'Fill in the totals' },
      human,
    );
    assert.equal(offer.from, 'human');
    assert.equal(offer.to, 'ai');
    assert.equal(offer.baseRevision, 0);
    assert.throws(() => session.acceptHandoff(offer.id, human), /offered to/);

    const accepted = session.acceptHandoff(offer.id, ai);
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.decidedBy, 'Hi AI');
    // Acceptance is accountability, not permission: the work mode is unchanged.
    assert.equal(session.workMode, 'human-led');
  });
});

test('accepting a handoff after the document changed is refused as stale', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai' };

    const offer = session.offerHandoff(
      { scope: 'sheets', documentId: 'sheet-1', summary: 'Take over' },
      ai,
    );
    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: 'changed' },
      actor: human,
    });

    assert.throws(() => session.acceptHandoff(offer.id, human), /reread/);
    assert.equal(session.handoffs[0].status, 'stale');
  });
});

test('a human takeover returns the session to Human-led and is journaled', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);
    session.setWorkMode('ai-led');

    const record = session.takeover('sheets', 'sheet-1', human);
    assert.equal(record.to, 'human');
    assert.equal(record.status, 'accepted');
    assert.equal(session.workMode, 'human-led');

    await session.flush();
    const journal = await readJournal(root, 'hwp');
    assert.ok(journal.entries.some((entry) => entry.command === 'hwp.handoff.takeover'));
    assert.ok(journal.entries.some((entry) => entry.command === 'hwp.mode.change'));
  });
});

test('the audit trail merges HWP and document journals newest first with titles', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai', label: 'Hi AI' };

    session.setWorkMode('collaborative');
    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: '42' },
      actor: human,
    });
    const offer = session.offerHandoff(
      { scope: 'sheets', documentId: 'sheet-1', summary: 'Check the total' },
      ai,
    );
    session.acceptHandoff(offer.id, human);

    // No explicit flush: reading the trail must include the pending writes.
    const trail = await session.auditTrail();
    const commands = trail.map((record) => record.command);
    assert.ok(commands.includes('sheets.setCell'));
    assert.ok(commands.includes('hwp.mode.change'));
    assert.ok(commands.includes('hwp.handoff.offer'));
    assert.ok(commands.includes('hwp.handoff.accept'));

    const cell = trail.find((record) => record.command === 'sheets.setCell');
    assert.equal(cell?.source, 'document');
    assert.equal(cell?.documentId, 'sheet-1');
    assert.equal(cell?.documentTitle, 'Budget');
    assert.equal(cell?.actor, human.id);
    assert.equal(cell?.revision, 1);

    const mode = trail.find((record) => record.command === 'hwp.mode.change');
    assert.equal(mode?.source, 'hwp');
    assert.equal(mode?.documentId, null);
    assert.equal(mode?.revision, null);
    assert.match(mode?.detail ?? '', /human-led → collaborative/);

    const offerRecord = trail.find((record) => record.command === 'hwp.handoff.offer');
    assert.match(offerRecord?.detail ?? '', /Check the total/);
  });
});

test('the audit trail survives closing and reopening the project', async () => {
  await withRoot(async (root) => {
    const first = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    await first.attachDocument(sheetSpec);
    first.setWorkMode('collaborative');
    await first.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: 'kept' },
      actor: human,
    });
    await first.auditTrail();

    const reopened = await ProjectSession.open(root, { now: () => '2026-01-02T00:00:00.000Z' });
    const trail = await reopened.auditTrail();
    const cell = trail.find((record) => record.command === 'sheets.setCell');
    assert.equal(cell?.documentTitle, 'Budget');
    assert.equal(cell?.actor, human.id);
    assert.equal(cell?.revision, 1);
    assert.ok(trail.some((record) => record.command === 'hwp.mode.change'));
  });
});

test('a human pause stops AI writes until resumed, and the human can still edit', async () => {
  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'My project', { id: 'p-1', now });
    const host = await session.attachDocument(sheetSpec);
    const ai: Actor = { id: 'ai-1', kind: 'ai' };
    session.setWorkMode('collaborative');

    assert.equal(session.aiPaused, false);
    assert.throws(() => session.setAiPaused(true, ai), /human can pause/);

    session.setAiPaused(true, human);
    assert.equal(session.aiPaused, true);
    assert.throws(
      () => host.execute({ command: 'sheets.setCell', args: { cell: 'A1', value: 'ai' }, actor: ai }),
      /human-led/,
    );
    assert.equal(host.state.cells.A1, undefined);

    // The human can still edit while the AI is paused.
    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'A1', value: 'human' },
      actor: human,
    });
    assert.equal(host.state.cells.A1, 'human');

    session.setAiPaused(false, human);
    await session.execute('sheet-1', {
      command: 'sheets.setCell',
      args: { cell: 'B1', value: 'ai' },
      actor: ai,
    });
    assert.equal(host.state.cells.B1, 'ai');

    await session.flush();
    const journal = await readJournal(root, 'hwp');
    const pause = journal.entries.find((item) => item.command === 'hwp.pause');
    const resume = journal.entries.find((item) => item.command === 'hwp.resume');
    assert.ok(pause, 'pause is audited');
    assert.ok(resume, 'resume is audited');
    assert.equal(pause!.actor.kind, 'human');
  });
});
