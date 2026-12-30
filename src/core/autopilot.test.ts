import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost, type Actor, type CommandDefinition } from './documentHost';
import type { WorkMode } from './hwp';
import {
  AutopilotError,
  AutopilotRun,
  autopilotPlanFromActions,
  type AutopilotPlan,
  type AutopilotRunSnapshot,
} from './autopilot';

type Fields = Record<string, string>;

type SetArgs = { key: string; value: string };
type ClearArgs = { key: string };

const setCommand: CommandDefinition<Fields, SetArgs> = {
  name: 'doc.set',
  risk: 'write',
  reversible: true,
  apply: (state, args) => ({ ...state, [args.key]: args.value }),
};

const failCommand: CommandDefinition<Fields, SetArgs> = {
  name: 'doc.fail',
  risk: 'write',
  reversible: true,
  validate: (_state, args) => {
    if (args.value === 'bad') throw new Error('value is not allowed');
  },
  apply: (state, args) => ({ ...state, [args.key]: args.value }),
};

const clearCommand: CommandDefinition<Fields, ClearArgs> = {
  name: 'doc.clear',
  risk: 'destructive',
  reversible: false,
  apply: (state, args) => {
    const next = { ...state };
    delete next[args.key];
    return next;
  },
};

// The host accepts commands with any argument type; each command above keeps its own.
const commands = [setCommand, failCommand, clearCommand] as CommandDefinition<Fields>[];

const ai: Actor = { id: 'ai-1', kind: 'ai', label: 'Hi AI' };
const human: Actor = { id: 'human-1', kind: 'human', label: 'You' };

function makeHost(mode: WorkMode = 'autopilot-review'): DocumentHost<Fields> {
  return new DocumentHost<Fields>('doc-1', {}, commands, {
    workMode: () => mode,
    now: () => '2026-01-01T00:00:00.000Z',
  });
}

const plan: AutopilotPlan = {
  id: 'plan-1',
  title: 'Fill in the sheet',
  goal: 'Add the header row',
  phases: [
    {
      id: 'phase-1',
      title: 'Header',
      actions: [
        { command: 'doc.set', args: { key: 'A1', value: 'Name' }, summary: 'Set A1 to Name' },
        { command: 'doc.set', args: { key: 'B1', value: 'Total' }, summary: 'Set B1 to Total' },
      ],
    },
    {
      id: 'phase-2',
      title: 'Body',
      actions: [{ command: 'doc.set', args: { key: 'A2', value: 'Rent' }, summary: 'Set A2 to Rent' }],
    },
  ],
};

function run(host: DocumentHost<Fields>, custom: AutopilotPlan = plan): AutopilotRun<Fields> {
  return new AutopilotRun(host, custom, { ai, now: () => '2026-01-01T00:00:00.000Z' });
}

test('an autopilot run starts awaiting approval — nothing has run yet', () => {
  const host = makeHost();
  const autopilot = run(host);

  assert.equal(autopilot.status, 'awaiting-approval');
  assert.equal(host.revision, 0);
  assert.equal(autopilot.phases().length, 2);
  assert.equal(autopilot.currentPhaseIndex(), 0);
});

test('only a human approves a phase, and only the current one', () => {
  const autopilot = run(makeHost());

  assert.throws(() => autopilot.approvePhase(0, ai), AutopilotError);
  assert.throws(() => autopilot.approvePhase(1, human), AutopilotError);
  autopilot.approvePhase(0, human);
  assert.equal(autopilot.status, 'ready');
  assert.equal(autopilot.phases()[0].status, 'approved');
});

test('running an approved phase journals each action as the AI and creates a checkpoint', async () => {
  const host = makeHost();
  const autopilot = run(host);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total' });
  assert.equal(host.revision, 2);
  assert.ok(host.journal().every((entry) => entry.actor.kind === 'ai'));
  assert.equal(autopilot.status, 'awaiting-review');
  const phase = autopilot.phases()[0];
  assert.equal(phase.status, 'awaiting-review');
  assert.equal(phase.appliedActions, 2);
  assert.equal(phase.checkpointRevision, 2);
  assert.deepEqual(
    autopilot.events().map((event) => event.kind),
    ['phase-approved', 'phase-started', 'action-applied', 'action-applied', 'checkpoint'],
  );
});

test('the next phase waits for a human to acknowledge the checkpoint', async () => {
  const host = makeHost();
  const autopilot = run(host);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.throws(() => autopilot.approvePhase(1, human), AutopilotError);
  assert.throws(() => autopilot.acknowledgeCheckpoint(0, ai), AutopilotError);
  autopilot.acknowledgeCheckpoint(0, human);

  assert.equal(autopilot.phases()[0].status, 'done');
  assert.equal(autopilot.phases()[0].acknowledgedBy, 'You');
  assert.equal(autopilot.status, 'awaiting-approval');
  autopilot.approvePhase(1, human);
  await autopilot.runPhase();
  autopilot.acknowledgeCheckpoint(1, human);

  assert.equal(autopilot.status, 'completed');
  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total', A2: 'Rent' });
});

test('a high-risk action pauses the phase until a human approves that action', async () => {
  const host = makeHost();
  const risky: AutopilotPlan = {
    ...plan,
    phases: [
      {
        id: 'phase-1',
        title: 'Danger',
        actions: [
          { command: 'doc.set', args: { key: 'A1', value: 'kept' } },
          { command: 'doc.clear', args: { key: 'A1' } },
        ],
      },
    ],
  };
  const autopilot = run(host, risky);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  // The low-risk action ran; the destructive one waits for its own approval.
  assert.deepEqual(host.state, { A1: 'kept' });
  assert.equal(host.revision, 1);
  assert.equal(autopilot.status, 'awaiting-action-approval');
  assert.equal(autopilot.phases()[0].status, 'awaiting-action-approval');
  assert.deepEqual(autopilot.phases()[0].pendingAction, {
    index: 1,
    command: 'doc.clear',
  });
  assert.throws(() => autopilot.approveAction(ai), AutopilotError);
  await assert.rejects(() => autopilot.runPhase(), AutopilotError);

  autopilot.approveAction(human);
  assert.equal(autopilot.status, 'ready');
  await autopilot.runPhase();

  assert.deepEqual(host.state, {});
  assert.equal(autopilot.status, 'awaiting-review');
  assert.ok(
    autopilot.events().some((event) => event.kind === 'action-approval-requested'),
  );
  assert.ok(autopilot.events().some((event) => event.kind === 'action-approved'));
  // The approval was consumed by the action it covered.
  assert.deepEqual(autopilot.phases()[0].approvedActions, []);
  assert.equal(autopilot.phases()[0].pendingAction, null);
});

test('approval of one high-risk action does not carry over to the next', async () => {
  const host = makeHost();
  const risky: AutopilotPlan = {
    ...plan,
    phases: [
      {
        id: 'phase-1',
        title: 'Two dangers',
        actions: [
          { command: 'doc.clear', args: { key: 'A1' } },
          { command: 'doc.clear', args: { key: 'B1' } },
        ],
      },
    ],
  };
  const autopilot = run(host, risky);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();
  assert.equal(autopilot.phases()[0].pendingAction?.index, 0);
  autopilot.approveAction(human);
  await autopilot.runPhase();

  assert.equal(autopilot.phases()[0].pendingAction?.index, 1);
  assert.equal(autopilot.status, 'awaiting-action-approval');
  assert.throws(() => autopilot.approveAction(ai), AutopilotError);
  autopilot.approveAction(human);
  await autopilot.runPhase();
  assert.equal(autopilot.status, 'awaiting-review');
});

test('a paused high-risk approval survives a snapshot and keeps waiting', async () => {
  const host = makeHost();
  const risky: AutopilotPlan = {
    ...plan,
    phases: [
      {
        id: 'phase-1',
        title: 'Danger',
        actions: [{ command: 'doc.clear', args: { key: 'A1' } }],
      },
    ],
  };
  const autopilot = run(host, risky);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  const snapshot = JSON.parse(JSON.stringify(autopilot.snapshot())) as AutopilotRunSnapshot;
  assert.equal(snapshot.phases[0].pendingAction?.command, 'doc.clear');
  const restored = AutopilotRun.restore(host, snapshot, { ai });
  assert.equal(restored.status, 'awaiting-action-approval');
  assert.equal(restored.phases()[0].pendingAction?.index, 0);
  restored.approveAction(human);
  await restored.runPhase();
  assert.equal(restored.status, 'awaiting-review');
});

test('a verification failure blocks the phase after the actions committed', async () => {
  const host = makeHost();
  const autopilot = new AutopilotRun(host, plan, {
    ai,
    verify: () => {
      throw new Error('A1 is empty');
    },
  });
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total' });
  assert.equal(autopilot.status, 'blocked');
  assert.match(autopilot.phases()[0].blockedReason ?? '', /Verification failed: A1 is empty/);
  assert.ok(autopilot.events().some((event) => event.kind === 'verification-failed'));
});

test('a passing verification reaches the checkpoint', async () => {
  const host = makeHost();
  const phases: string[] = [];
  const autopilot = new AutopilotRun(host, plan, {
    ai,
    verify: (phase) => {
      phases.push(phase.id);
    },
  });
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(phases, ['phase-1']);
  assert.equal(autopilot.status, 'awaiting-review');
});

test('a human edit made between phases is preserved when the run resumes', async () => {
  const host = makeHost();
  const autopilot = run(host);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();
  autopilot.acknowledgeCheckpoint(0, human);

  // The human edits directly while the run is paused for review.
  host.execute({ command: 'doc.set', args: { key: 'C3', value: 'mine' }, actor: human });

  autopilot.approvePhase(1, human);
  await autopilot.runPhase();

  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total', C3: 'mine', A2: 'Rent' });
});

test('a run cannot execute while the project is Human-led', async () => {
  const host = makeHost('human-led');
  const autopilot = run(host);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(host.state, {});
  assert.equal(host.revision, 0);
  assert.equal(autopilot.status, 'blocked');
  assert.match(autopilot.phases()[0].blockedReason ?? '', /cannot run commands in human-led mode/);
  assert.equal(autopilot.phases()[0].appliedActions, 0);
});

test('a failing validation blocks the phase and keeps what already committed', async () => {
  const host = makeHost();
  const failing: AutopilotPlan = {
    ...plan,
    phases: [
      {
        id: 'phase-1',
        title: 'Bad value',
        actions: [
          { command: 'doc.set', args: { key: 'A1', value: 'ok' } },
          { command: 'doc.fail', args: { key: 'A2', value: 'bad' } },
        ],
      },
    ],
  };
  const autopilot = run(host, failing);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(host.state, { A1: 'ok' });
  assert.equal(autopilot.status, 'blocked');
  assert.match(autopilot.phases()[0].blockedReason ?? '', /not allowed/);
});

test('an unknown command blocks the phase before anything runs', async () => {
  const host = makeHost();
  const unknown: AutopilotPlan = {
    ...plan,
    phases: [
      {
        id: 'phase-1',
        title: 'Mystery',
        actions: [{ command: 'doc.missing', args: {} }],
      },
    ],
  };
  const autopilot = run(host, unknown);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.equal(host.revision, 0);
  assert.equal(autopilot.status, 'blocked');
  assert.match(autopilot.phases()[0].blockedReason ?? '', /Unknown command/);
});

test('an approved phase cannot run twice and an unapproved one cannot run at all', async () => {
  const host = makeHost();
  const autopilot = run(host);

  await assert.rejects(() => autopilot.runPhase(), AutopilotError);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();
  await assert.rejects(() => autopilot.runPhase(), AutopilotError);
  assert.equal(host.revision, 2);
});

test('an injected executor is used for each approved action', async () => {
  const host = makeHost();
  const seen: Array<{ command: string; actor: string }> = [];
  const autopilot = new AutopilotRun(host, plan, {
    ai,
    execute: (change) => {
      seen.push({ command: change.command, actor: change.actor.kind });
      host.execute({ command: change.command, args: change.args, actor: change.actor });
    },
  });
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  assert.deepEqual(seen, [
    { command: 'doc.set', actor: 'ai' },
    { command: 'doc.set', actor: 'ai' },
  ]);
  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total' });
});

test('a snapshot restores the run at the same phase and can carry on', async () => {
  const host = makeHost();
  const autopilot = run(host);
  autopilot.approvePhase(0, human);
  await autopilot.runPhase();

  const snapshot = JSON.parse(JSON.stringify(autopilot.snapshot())) as AutopilotRunSnapshot;
  assert.equal(snapshot.documentId, 'doc-1');
  assert.equal(snapshot.phases[0].status, 'awaiting-review');

  const restored = AutopilotRun.restore(host, snapshot, {
    ai,
    now: () => '2026-01-01T00:00:00.000Z',
  });
  assert.equal(restored.status, 'awaiting-review');
  assert.equal(restored.phases()[0].appliedActions, 2);
  assert.equal(restored.phases()[0].checkpointRevision, 2);
  assert.equal(restored.events().length, autopilot.events().length);
  assert.equal(restored.phases()[1].status, 'pending');

  restored.acknowledgeCheckpoint(0, human);
  restored.approvePhase(1, human);
  await restored.runPhase();
  assert.deepEqual(host.state, { A1: 'Name', B1: 'Total', A2: 'Rent' });
});

test('a snapshot with an unknown version is refused and a bad status falls back to pending', () => {
  const host = makeHost();
  const source = run(host).snapshot();

  assert.throws(
    () => AutopilotRun.restore(host, { ...source, version: 99 as never }, { ai }),
    AutopilotError,
  );

  const odd = JSON.parse(JSON.stringify(source)) as AutopilotRunSnapshot;
  odd.phases[0].status = 'mystery' as never;
  const restored = AutopilotRun.restore(host, odd, { ai });
  assert.equal(restored.phases()[0].status, 'pending');
});

test('a flat action list becomes a multi-phase plan in bounded batches', () => {
  const actions = Array.from({ length: 9 }, (_, index) => ({
    command: 'doc.set',
    args: { key: `A${index + 1}`, value: String(index) },
    summary: `Set A${index + 1}`,
  }));
  const built = autopilotPlanFromActions({
    id: 'plan-x',
    title: 'Batch',
    goal: 'Apply nine suggestions',
    actions,
    phaseSize: 4,
  });

  assert.equal(built.phases.length, 3);
  assert.deepEqual(
    built.phases.map((phase) => phase.actions.length),
    [4, 4, 1],
  );
  assert.equal(built.phases[0].title, 'Suggestions 1–4 of 9');
  assert.equal(built.phases[2].title, 'Suggestions 9–9 of 9');
  assert.deepEqual(built.phases[1].actions[0], actions[4]);
  assert.throws(
    () => autopilotPlanFromActions({ id: 'x', title: 'x', goal: 'x', actions: [] }),
    AutopilotError,
  );
});

test('an empty plan or a phase with no actions is refused', () => {
  assert.throws(() => run(makeHost(), { ...plan, phases: [] }), AutopilotError);
  assert.throws(
    () =>
      run(makeHost(), {
        ...plan,
        phases: [{ id: 'p', title: 'Empty', actions: [] }],
      }),
    AutopilotError,
  );
});
