import test from 'node:test';
import assert from 'node:assert/strict';
import type { JournalEntry } from './documentHost';
import { auditRecordsFromJournal, describeAuditEntry, sortAuditRecords } from './audit';

function entry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: 'e-1',
    command: 'doc.rename',
    args: {},
    actor: { id: 'human-1', kind: 'human', label: 'You' },
    baseRevision: 0,
    revision: 1,
    committedAt: '2026-01-01T00:00:00.000Z',
    risk: 'write',
    reversible: true,
    ...overrides,
  };
}

test('hwp journal commands read as short sentences', () => {
  assert.match(
    describeAuditEntry('hwp.mode.change', { previous: 'human-led', next: 'collaborative' }),
    /human-led → collaborative/,
  );
  assert.equal(describeAuditEntry('hwp.pause', {}), 'AI work paused');
  assert.equal(describeAuditEntry('hwp.resume', {}), 'AI work resumed');
  assert.match(
    describeAuditEntry('hwp.handoff.offer', { baseRevision: 3, summary: 'Pick a currency' }),
    /revision 3.*Pick a currency/,
  );
  assert.match(describeAuditEntry('hwp.handoff.stale', { summary: 'Take over' }), /stale/);
  assert.equal(describeAuditEntry('hwp.handoff.takeover', {}), 'Human took over the work');
  assert.equal(describeAuditEntry('sheets.setCell', {}), '');
});

test('document command arguments are summarized for the audit trail', () => {
  assert.equal(
    describeAuditEntry('sheets.setCell', { cell: 'A1', value: 'Check total' }),
    '{"cell":"A1","value":"Check total"}',
  );
  assert.equal(describeAuditEntry('doc.rename', { title: 'Budget' }), '{"title":"Budget"}');
  const long = describeAuditEntry('code.setContent', { content: 'x'.repeat(500) });
  assert.equal(long.length, 180);
  assert.ok(long.endsWith('…'));
});

test('a document journal becomes audit records with actor and revision', () => {
  const records = auditRecordsFromJournal(
    [
      entry({ id: 'd-1', command: 'sheets.setCell', actor: { id: 'ai-1', kind: 'ai' } }),
      entry({ id: 'd-2', committedAt: '2026-01-01T00:01:00.000Z', revision: 2 }),
    ],
    'document',
    'sheet-1',
  );

  assert.equal(records.length, 2);
  assert.equal(records[0].source, 'document');
  assert.equal(records[0].documentId, 'sheet-1');
  assert.equal(records[0].documentTitle, null);
  assert.equal(records[0].actor, 'ai-1');
  assert.equal(records[0].actorKind, 'ai');
  assert.equal(records[0].revision, 1);
  assert.equal(records[1].actor, 'You');
});

test('hwp journal entries have no revision and keep the hwp source', () => {
  const records = auditRecordsFromJournal(
    [entry({ id: 'h-1', command: 'hwp.pause', actor: { id: 'local-human', kind: 'human', label: 'You' } })],
    'hwp',
    null,
  );
  assert.equal(records[0].source, 'hwp');
  assert.equal(records[0].documentId, null);
  assert.equal(records[0].revision, null);
  assert.equal(records[0].detail, 'AI work paused');
});

test('document titles label records when known', () => {
  const records = auditRecordsFromJournal(
    [entry({ id: 'd-1', command: 'sheets.setCell' })],
    'document',
    'sheet-1',
    'Budget',
  );
  assert.equal(records[0].documentTitle, 'Budget');
});

test('records sort newest first and keep order for equal times', () => {
  const sorted = sortAuditRecords([
    { ...auditRecordsFromJournal([entry({ id: 'a', committedAt: '2026-01-01T00:00:00.000Z' })], 'hwp', null)[0] },
    { ...auditRecordsFromJournal([entry({ id: 'b', committedAt: '2026-01-02T00:00:00.000Z' })], 'hwp', null)[0] },
    { ...auditRecordsFromJournal([entry({ id: 'c', committedAt: '2026-01-02T00:00:00.000Z' })], 'hwp', null)[0] },
  ]);
  assert.deepEqual(
    sorted.map((record) => record.id.split(':').pop()),
    ['b', 'c', 'a'],
  );
});
