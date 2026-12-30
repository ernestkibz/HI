import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WORK_MODE,
  changeWorkMode,
  createWorkSession,
  resolveWorkMode,
  transferOwnership,
  type WorkSession,
} from './hwp';
import { HiCoreError, type Actor } from './documentHost';

const human: Actor = { id: 'human-1', kind: 'human' };
const ai: Actor = { id: 'ai-1', kind: 'ai' };

function makeSession(): WorkSession {
  return createWorkSession({
    id: 'session-1',
    projectId: 'project-1',
    title: 'Draft report',
    human: { id: 'human-1', kind: 'human', label: 'Owner' },
    ai: { id: 'ai-1', kind: 'ai', label: 'Assistant' },
    now: '2026-01-01T00:00:00.000Z',
  });
}

test('the global default work mode is Human-led', () => {
  assert.equal(DEFAULT_WORK_MODE, 'human-led');
  assert.equal(resolveWorkMode(), 'human-led');
});

test('mode resolution is session → project → global → Human-led', () => {
  assert.equal(resolveWorkMode({ session: 'ai-led', project: 'collaborative' }), 'ai-led');
  assert.equal(resolveWorkMode({ project: 'collaborative' }), 'collaborative');
  assert.equal(resolveWorkMode({ global: 'collaborative', project: 'autopilot-review' }), 'autopilot-review');
  assert.equal(resolveWorkMode({}), 'human-led');
});

test('a new work session starts in Human-led owned by its human principal', () => {
  const session = makeSession();

  assert.equal(session.mode, 'human-led');
  assert.equal(session.ownerId, 'human-1');
  assert.equal(session.participants.length, 2);
  assert.equal(session.phase, 'planning');
});

test('a human may change the work mode', () => {
  const session = makeSession();
  const updated = changeWorkMode(session, 'collaborative', human, '2026-01-02T00:00:00.000Z');

  assert.equal(updated.mode, 'collaborative');
  assert.equal(updated.updatedAt, '2026-01-02T00:00:00.000Z');
  assert.notEqual(updated, session);
});

test('the AI cannot change its own work mode', () => {
  const session = makeSession();

  assert.throws(() => changeWorkMode(session, 'ai-led', ai), HiCoreError);
  assert.equal(session.mode, 'human-led');
});

test('ownership transfers only to a registered participant', () => {
  const session = makeSession();

  const handedOff = transferOwnership(session, 'ai-1');
  assert.equal(handedOff.ownerId, 'ai-1');

  assert.throws(() => transferOwnership(session, 'ghost'), HiCoreError);
});
