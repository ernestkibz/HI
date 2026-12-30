import test from 'node:test';
import assert from 'node:assert/strict';
import type { Actor } from './documentHost';
import { HandoffError, HwpHandoffLog, handoffParty } from './hwpHandoff';

const human: Actor = { id: 'local-human', kind: 'human', label: 'You' };
const ai: Actor = { id: 'hi-ai', kind: 'ai', label: 'Hi AI' };
const automation: Actor = { id: 'auto-1', kind: 'automation', label: 'Scheduled task' };

function log(): HwpHandoffLog {
  return new HwpHandoffLog({ now: () => '2026-01-01T00:00:00.000Z' });
}

test('human and AI map to the two handoff parties', () => {
  assert.equal(handoffParty(human), 'human');
  assert.equal(handoffParty(ai), 'ai');
  assert.equal(handoffParty(automation), 'ai');
});

test('a handoff offered by the human is accepted by the AI at the same revision', () => {
  const handoffs = log();
  const record = handoffs.offer({
    from: 'human',
    to: 'ai',
    scope: 'sheets',
    documentId: 'sheets',
    baseRevision: 3,
    summary: 'Fill the header row',
  });

  assert.equal(record.status, 'offered');
  assert.equal(handoffs.pending().length, 1);

  const accepted = handoffs.accept(record.id, ai, 3);
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.decidedBy, 'Hi AI');
  assert.equal(accepted.acceptedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(handoffs.pending().length, 0);
});

test('an AI handoff request is accepted by the human', () => {
  const handoffs = log();
  const record = handoffs.offer({
    from: 'ai',
    to: 'human',
    scope: 'writer',
    documentId: 'writer',
    baseRevision: 5,
    checkpointRevision: 5,
    summary: 'Chapter one is drafted; needs a decision',
    openDecisions: ['Keep the heading numbering?'],
  });

  const accepted = handoffs.accept(record.id, human, 5);
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.decidedBy, 'You');
  assert.equal(accepted.checkpointRevision, 5);
  assert.deepEqual(accepted.openDecisions, ['Keep the heading numbering?']);
});

test('only the recipient can accept or decline', () => {
  const handoffs = log();
  const record = handoffs.offer({
    from: 'human',
    to: 'ai',
    scope: 'sheets',
    documentId: 'sheets',
    baseRevision: 0,
    summary: 'take it',
  });

  assert.throws(() => handoffs.accept(record.id, human, 0), HandoffError);
  assert.throws(() => handoffs.decline(record.id, human), HandoffError);
  assert.equal(record.status, 'offered');
});

test('a handoff accepted after the document moved is stale and refused', () => {
  const handoffs = log();
  const record = handoffs.offer({
    from: 'ai',
    to: 'human',
    scope: 'sheets',
    documentId: 'sheets',
    baseRevision: 4,
    summary: 'Ready for review',
  });

  assert.throws(() => handoffs.accept(record.id, human, 6), HandoffError);
  assert.equal(record.status, 'stale');
  assert.throws(() => handoffs.accept(record.id, human, 4), HandoffError);
});

test('the recipient can decline a handoff', () => {
  const handoffs = log();
  const record = handoffs.offer({
    from: 'ai',
    to: 'human',
    scope: 'sheets',
    documentId: 'sheets',
    baseRevision: 1,
    summary: 'Please take over',
  });

  const declined = handoffs.decline(record.id, human);
  assert.equal(declined.status, 'declined');
  assert.equal(declined.decidedBy, 'You');
});

test('a human takes over immediately; an AI cannot take over on its own', () => {
  const handoffs = log();

  assert.throws(
    () => handoffs.takeover(ai, { scope: 'sheets', documentId: 'sheets', baseRevision: 2 }),
    HandoffError,
  );

  const record = handoffs.takeover(human, { scope: 'sheets', documentId: 'sheets', baseRevision: 2 });
  assert.equal(record.from, 'ai');
  assert.equal(record.to, 'human');
  assert.equal(record.status, 'accepted');
  assert.equal(record.decidedBy, 'You');
});

test('a handoff must be between the two parties and name a revision', () => {
  const handoffs = log();

  assert.throws(
    () =>
      handoffs.offer({
        from: 'human',
        to: 'human',
        scope: 'sheets',
        documentId: 'sheets',
        baseRevision: 0,
        summary: 'self',
      }),
    HandoffError,
  );
  assert.throws(
    () =>
      handoffs.offer({
        from: 'human',
        to: 'ai',
        scope: 'sheets',
        documentId: 'sheets',
        baseRevision: -1,
        summary: 'negative',
      }),
    HandoffError,
  );
  assert.throws(() => handoffs.accept('handoff-nope', ai, 0), HandoffError);
  assert.throws(() => handoffs.decline('handoff-nope', human), HandoffError);
});
