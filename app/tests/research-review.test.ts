import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_REVIEW_STATE,
  addEvidenceColumn,
  addEvidenceRow,
  addReadingQueueItem,
  bulkMarkRead,
  deleteEvidenceColumn,
  deleteEvidenceRow,
  evidenceCsv,
  filterQueue,
  normaliseReviewState,
  queueCounts,
  removeReadingQueueItem,
  setEvidenceCell,
  setReadingNote,
  setReadingPriority,
  setReadingStatus,
} from '../src/lib/research-review.ts';

test('normaliseReviewState bounds and filters untrusted input', () => {
  const state = normaliseReviewState({
    evidence: {
      columns: [
        { id: 'study', name: 'Study', type: 'reference' },
        { id: 'bad', name: 'Bad', type: 'nonsense' },
        { id: 'study', name: 'Duplicate', type: 'text' },
        { name: 'No id' },
      ],
      rows: [{ id: 'row-1', values: { study: 'a1', bad: 'x', unknown: 'y' } }, { values: {} }],
    },
    queue: [
      { key: 'a1', priority: 'high', status: 'reading', note: ' n ', added: 5 },
      { key: 'a1', priority: 'low' },
      { key: 'b2', priority: 'urgent', status: 'done' },
    ],
  });
  assert.deepEqual(state.evidence.columns.map((c) => c.id), ['study', 'bad']);
  assert.equal(state.evidence.columns[1].type, 'text');
  assert.deepEqual(state.evidence.rows, [{ id: 'row-1', values: { study: 'a1', bad: 'x' } }]);
  assert.equal(state.queue.length, 2);
  assert.deepEqual(state.queue[0], { key: 'a1', priority: 'high', status: 'reading', note: 'n', added: 5 });
  assert.equal(state.queue[1].priority, 'medium');
  assert.equal(state.queue[1].status, 'unread');
  assert.deepEqual(normaliseReviewState(null), EMPTY_REVIEW_STATE);
});

test('evidence columns and rows can be added, edited and deleted', () => {
  let state = addEvidenceColumn(EMPTY_REVIEW_STATE, 'Study', 'reference');
  state = addEvidenceColumn(state, 'Sample Size', 'text');
  assert.deepEqual(state.evidence.columns.map((c) => c.id), ['study', 'sample-size']);
  state = addEvidenceRow(state, 'a1');
  state = addEvidenceRow(state);
  assert.deepEqual(state.evidence.rows.map((r) => r.id), ['row-1', 'row-2']);
  assert.equal(state.evidence.rows[0].values.study, 'a1');
  state = setEvidenceCell(state, 'row-1', 'sample-size', '120');
  assert.equal(state.evidence.rows[0].values['sample-size'], '120');
  state = deleteEvidenceColumn(state, 'sample-size');
  assert.equal(state.evidence.rows[0].values['sample-size'], undefined);
  state = deleteEvidenceRow(state, 'row-2');
  assert.equal(state.evidence.rows.length, 1);
});

test('evidenceCsv escapes commas, quotes and newlines', () => {
  let state = addEvidenceColumn(EMPTY_REVIEW_STATE, 'Study', 'reference');
  state = addEvidenceColumn(state, 'Note', 'notes');
  state = addEvidenceRow(state, 'a1');
  state = setEvidenceCell(state, 'row-1', 'note', 'line one, "quoted"\nline two');
  const csv = evidenceCsv(state.evidence);
  assert.equal(csv, 'Study,Note\r\na1,"line one, ""quoted""\nline two"\r\n');
});

test('reading queue adds unique items, changes status/priority/note and removes', () => {
  let state = addReadingQueueItem(EMPTY_REVIEW_STATE, 'a1', 'high');
  state = addReadingQueueItem(state, 'a1', 'low');
  state = addReadingQueueItem(state, 'b2');
  assert.equal(state.queue.length, 2);
  state = setReadingStatus(state, 'a1', 'read');
  state = setReadingPriority(state, 'b2', 'low');
  state = setReadingNote(state, 'b2', 'check methods');
  assert.deepEqual(state.queue[0].status, 'read');
  assert.equal(state.queue[1].priority, 'low');
  assert.equal(state.queue[1].note, 'check methods');
  assert.deepEqual(queueCounts(state.queue), { unread: 1, reading: 0, read: 1, skipped: 0 });
  state = removeReadingQueueItem(state, 'a1');
  assert.deepEqual(state.queue.map((item) => item.key), ['b2']);
});

test('bulkMarkRead only touches visible keys and filterQueue sorts', () => {
  let state = addReadingQueueItem(EMPTY_REVIEW_STATE, 'a1', 'low');
  state = addReadingQueueItem(state, 'b2', 'high');
  state = addReadingQueueItem(state, 'c3', 'medium');
  state = bulkMarkRead(state, ['a1', 'c3']);
  assert.deepEqual(state.queue.map((item) => item.status), ['read', 'unread', 'read']);
  assert.deepEqual(filterQueue(state.queue, { status: 'all', sort: 'priority' }).map((item) => item.key), ['b2', 'c3', 'a1']);
  assert.deepEqual(filterQueue(state.queue, { status: 'read', sort: 'priority' }).map((item) => item.key), ['c3', 'a1']);
});
