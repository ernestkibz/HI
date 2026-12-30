import test from 'node:test';
import assert from 'node:assert/strict';
import { JobCenter } from './jobs';

function tick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

test('a finishing job moves to succeeded with progress 1', async () => {
  const center = new JobCenter();
  const job = center.start('Work', async (ctx) => {
    ctx.report(0.4, 'almost');
  });
  await tick();
  const record = center.get(job.id)!;
  assert.equal(record.status, 'succeeded');
  assert.equal(record.progress, 1);
});

test('a failing job records the error and fails', async () => {
  const center = new JobCenter();
  const job = center.start('Broken', async () => {
    throw new Error('boom');
  });
  await tick();
  const record = center.get(job.id)!;
  assert.equal(record.status, 'failed');
  assert.equal(record.error, 'boom');
});

test('cancel aborts the signal and marks the job cancelled', async () => {
  const center = new JobCenter();
  let sawAbort = false;
  const job = center.start('Long', async (ctx) => {
    await new Promise<void>((resolve) => {
      ctx.signal.addEventListener('abort', () => {
        sawAbort = true;
        resolve();
      });
    });
  });
  assert.equal(center.cancel(job.id), true);
  await tick();
  assert.equal(sawAbort, true);
  assert.equal(center.get(job.id)!.status, 'cancelled');
  assert.equal(center.cancel(job.id), false);
});

test('list returns copies and clearFinished keeps running jobs', async () => {
  const center = new JobCenter();
  const running = center.start('Running', async (ctx) => {
    await new Promise<void>((resolve) => ctx.signal.addEventListener('abort', () => resolve()));
  });
  const done = center.start('Quick', async () => {});
  await tick();
  const list = center.list();
  assert.equal(list.length, 2);
  list[0].title = 'mutated';
  assert.equal(center.get(running.id)!.title, 'Running');
  center.clearFinished();
  assert.equal(center.list().length, 1);
  assert.equal(center.list()[0].id, running.id);
  assert.ok(done.id);
});

test('subscribers are notified of changes', async () => {
  const center = new JobCenter();
  let calls = 0;
  const unsubscribe = center.subscribe(() => {
    calls += 1;
  });
  center.start('Sub', async () => {});
  await tick();
  unsubscribe();
  assert.ok(calls >= 2);
});
