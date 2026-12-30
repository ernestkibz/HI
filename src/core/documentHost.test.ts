import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConflictError,
  DocumentHost,
  StaleRevisionError,
  UnknownCommandError,
  type Actor,
  type CommandDefinition,
} from './documentHost';
import type { WorkMode } from './hwp';

interface DocState {
  title: string;
  items: string[];
}

const human: Actor = { id: 'human-1', kind: 'human' };
const ai: Actor = { id: 'ai-1', kind: 'ai' };

const renameCommand: CommandDefinition<DocState, { title: string }> = {
  name: 'doc.rename',
  risk: 'write',
  reversible: true,
  validate: (_state: DocState, args: { title: string }) => {
    if (!args.title.trim()) throw new Error('Title cannot be empty');
  },
  apply: (state: DocState, args: { title: string }) => ({ ...state, title: args.title }),
};

const addItemCommand: CommandDefinition<DocState, { item: string }> = {
  name: 'doc.addItem',
  risk: 'write',
  reversible: true,
  apply: (state: DocState, args: { item: string }) => ({
    ...state,
    items: [...state.items, args.item],
  }),
};

const commands = [renameCommand, addItemCommand];

function makeHost(): DocumentHost<DocState> {
  let tick = 0;
  return new DocumentHost<DocState>(
    'doc-1',
    { title: 'Untitled', items: [] },
    commands,
    { now: () => `2026-01-01T00:00:0${tick++}.000Z` },
  );
}

test('execute commits a revision and records provenance', () => {
  const host = makeHost();

  const entry = host.execute({
    command: 'doc.rename',
    args: { title: 'Report' },
    actor: human,
    baseRevision: 0,
  });

  assert.equal(entry.revision, 1);
  assert.equal(entry.baseRevision, 0);
  assert.equal(entry.actor.id, 'human-1');
  assert.equal(entry.command, 'doc.rename');
  assert.equal(host.revision, 1);
  assert.equal(host.state.title, 'Report');
  assert.equal(host.journal().length, 1);
});

test('a stale base revision is refused without changing state', () => {
  const host = makeHost();
  host.execute({ command: 'doc.rename', args: { title: 'Report' }, actor: human, baseRevision: 0 });

  assert.throws(
    () =>
      host.execute({
        command: 'doc.rename',
        args: { title: 'Different' },
        actor: ai,
        baseRevision: 0,
      }),
    StaleRevisionError,
  );
  assert.equal(host.state.title, 'Report');
  assert.equal(host.revision, 1);
});

test('an unknown command is refused', () => {
  const host = makeHost();
  assert.throws(
    () => host.execute({ command: 'doc.nope', actor: human }),
    UnknownCommandError,
  );
  assert.equal(host.revision, 0);
});

test('a proposal has no effect until it is accepted', () => {
  const host = makeHost();

  const proposal = host.propose({
    command: 'doc.addItem',
    args: { item: 'First' },
    actor: ai,
  });

  assert.equal(host.state.items.length, 0);
  assert.equal(host.revision, 0);

  const entry = host.acceptProposal(proposal.id, human);

  assert.equal(entry.revision, 1);
  assert.equal(entry.baseRevision, 0);
  assert.deepEqual(host.state.items, ['First']);
});

test('a proposal whose base revision is stale is refused', () => {
  const host = makeHost();
  const proposal = host.propose({
    command: 'doc.addItem',
    args: { item: 'AI item' },
    actor: ai,
  });

  host.execute({ command: 'doc.addItem', args: { item: 'Human item' }, actor: human });

  assert.throws(() => host.acceptProposal(proposal.id, human), StaleRevisionError);
  assert.deepEqual(host.state.items, ['Human item']);
  assert.equal(host.revision, 1);
});

test('undo restores the previous state as a new journaled entry', () => {
  const host = makeHost();
  const entry = host.execute({
    command: 'doc.rename',
    args: { title: 'Report' },
    actor: human,
  });

  const undoEntry = host.undo(entry.id, human);

  assert.equal(host.state.title, 'Untitled');
  assert.equal(host.revision, 2);
  assert.equal(undoEntry.reverts, entry.id);
  assert.equal(undoEntry.command, 'history.undo');
});

test('undo is refused when later changes exist', () => {
  const host = makeHost();
  const first = host.execute({ command: 'doc.rename', args: { title: 'One' }, actor: human });
  host.execute({ command: 'doc.addItem', args: { item: 'Later' }, actor: human });

  assert.throws(() => host.undo(first.id, human), ConflictError);
  assert.equal(host.state.title, 'One');
  assert.deepEqual(host.state.items, ['Later']);
});

test('redo re-applies the most recent undo as a new entry', () => {
  const host = makeHost();
  const entry = host.execute({ command: 'doc.rename', args: { title: 'Report' }, actor: human });
  host.undo(entry.id, human);
  assert.equal(host.state.title, 'Untitled');
  assert.equal(host.canRedo, true);

  const redone = host.redo(human);

  assert.equal(redone?.command, 'doc.rename');
  assert.equal(host.state.title, 'Report');
  assert.equal(host.revision, 3);
  assert.equal(host.canRedo, false);
});

test('a new commit after an undo clears the redo branch', () => {
  const host = makeHost();
  const entry = host.execute({ command: 'doc.rename', args: { title: 'Report' }, actor: human });
  host.undo(entry.id, human);
  host.execute({ command: 'doc.addItem', args: { item: 'Fresh work' }, actor: human });

  assert.equal(host.canRedo, false);
  assert.equal(host.redo(human), null);
  assert.equal(host.state.title, 'Untitled');
});

test('a reopened host continues from the saved revision', () => {
  const host = new DocumentHost<DocState>(
    'doc-1',
    { title: 'Saved', items: [] },
    commands,
    { startRevision: 7 },
  );

  assert.equal(host.revision, 7);
  const entry = host.execute({ command: 'doc.addItem', args: { item: 'Next' }, actor: human });
  assert.equal(entry.revision, 8);
  assert.equal(entry.baseRevision, 7);
  assert.equal(entry.id, 'entry-8');
});

test('a command precondition failure is refused', () => {
  const host = makeHost();
  assert.throws(
    () => host.execute({ command: 'doc.rename', args: { title: '   ' }, actor: human }),
    /Title cannot be empty/,
  );
  assert.equal(host.revision, 0);
});

test('undoLast walks back several commits in order', () => {
  const host = makeHost();
  host.execute({ command: 'doc.rename', args: { title: 'One' }, actor: human });
  host.execute({ command: 'doc.addItem', args: { item: 'A' }, actor: human });

  const firstUndo = host.undoLast(human);
  assert.equal(firstUndo?.command, 'history.undo');
  assert.equal(host.state.title, 'One');
  assert.deepEqual(host.state.items, []);

  host.undoLast(human);
  assert.equal(host.state.title, 'Untitled');
  assert.equal(host.canUndo, false);
  assert.equal(host.undoLast(human), null);
});

test('redo walks forward through several undone steps and re-enables undo', () => {
  const host = makeHost();
  host.execute({ command: 'doc.rename', args: { title: 'One' }, actor: human });
  host.execute({ command: 'doc.addItem', args: { item: 'A' }, actor: human });
  host.undoLast(human);
  host.undoLast(human);

  assert.equal(host.state.title, 'Untitled');
  assert.equal(host.canRedo, true);

  host.redo(human);
  assert.equal(host.state.title, 'One');
  assert.equal(host.canRedo, true);
  assert.equal(host.canUndo, true);

  host.redo(human);
  assert.deepEqual(host.state.items, ['A']);
  assert.equal(host.canRedo, false);
});

test('a new commit clears the whole redo branch', () => {
  const host = makeHost();
  host.execute({ command: 'doc.rename', args: { title: 'One' }, actor: human });
  host.execute({ command: 'doc.addItem', args: { item: 'A' }, actor: human });
  host.undoLast(human);
  host.undoLast(human);
  host.execute({ command: 'doc.rename', args: { title: 'Two' }, actor: human });

  assert.equal(host.canRedo, false);
  assert.equal(host.redo(human), null);
  assert.equal(host.state.title, 'Two');
});

function makeHostInMode(mode: WorkMode): DocumentHost<DocState> {
  return new DocumentHost<DocState>('doc-1', { title: 'Untitled', items: [] }, commands, {
    workMode: () => mode,
  });
}

test('Human-led refuses an AI execute but still accepts its proposals', () => {
  const host = makeHostInMode('human-led');

  assert.throws(
    () => host.execute({ command: 'doc.rename', args: { title: 'AI' }, actor: ai }),
    /cannot run commands in human-led mode/,
  );
  assert.equal(host.revision, 0);

  const proposal = host.propose({ command: 'doc.rename', args: { title: 'AI' }, actor: ai });
  assert.equal(host.state.title, 'Untitled');

  host.acceptProposal(proposal.id, human);
  assert.equal(host.state.title, 'AI');
  assert.equal(host.revision, 1);
});

test('AI-led and Collaborative let the AI write through the same command path', () => {
  for (const mode of ['ai-led', 'collaborative', 'autopilot-review'] as const) {
    const host = makeHostInMode(mode);
    host.execute({ command: 'doc.addItem', args: { item: `in ${mode}` }, actor: ai });
    assert.deepEqual(host.state.items, [`in ${mode}`]);
    assert.equal(host.journal()[0].actor.kind, 'ai');
  }
});

test('only a human can accept a proposal', () => {
  const host = makeHostInMode('ai-led');
  const proposal = host.propose({ command: 'doc.addItem', args: { item: 'x' }, actor: ai });

  assert.throws(() => host.acceptProposal(proposal.id, ai), /only be accepted by a human/);
  assert.deepEqual(host.state.items, []);
  assert.equal(host.revision, 0);

  host.acceptProposal(proposal.id, human);
  assert.deepEqual(host.state.items, ['x']);
});

test('Human-led refuses AI undo and redo', () => {
  const host = makeHostInMode('human-led');
  host.execute({ command: 'doc.rename', args: { title: 'One' }, actor: human });
  host.undoLast(human);

  assert.throws(() => host.redo(ai), /cannot run commands in human-led mode/);
  assert.throws(() => host.undoLast(ai), /cannot run commands in human-led mode/);
  assert.equal(host.revision, 2);
});
