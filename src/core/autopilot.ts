/**
 * Autopilot Review (M2 seed) — human-approved phases over a document host.
 *
 * A run is a plan of phases, each a list of document commands. Nothing runs
 * until a human approves a phase; after a phase runs, its result is a
 * checkpoint the human acknowledges before the next phase may be approved.
 * High-risk commands (destructive, external, spend, system) pause the phase
 * and need their own explicit human approval before they run.
 *
 * The run is headless and testable without Electron. Its events are an
 * in-memory audit trail; durable storage of runs is not built yet.
 */

import type { Actor, DocumentHost } from './documentHost';
import { isHighRisk } from './workModePolicy';

export interface AutopilotAction {
  command: string;
  args?: unknown;
  summary?: string;
}

export interface AutopilotPhase {
  id: string;
  title: string;
  actions: AutopilotAction[];
}

export interface AutopilotPlan {
  id: string;
  title: string;
  goal: string;
  phases: AutopilotPhase[];
}

/**
 * Split a flat list of proposed actions into a multi-phase plan. Each phase is
 * reviewed at its own checkpoint, so a long list of suggestions is applied in
 * bounded batches instead of one all-or-nothing phase.
 */
export function autopilotPlanFromActions(options: {
  id: string;
  title: string;
  goal: string;
  actions: AutopilotAction[];
  phaseSize?: number;
}): AutopilotPlan {
  const phaseSize = Math.max(1, Math.floor(options.phaseSize ?? 4));
  if (options.actions.length === 0) {
    throw new AutopilotError('An autopilot plan needs at least one action');
  }
  const phases: AutopilotPhase[] = [];
  for (let start = 0; start < options.actions.length; start += phaseSize) {
    const batch = options.actions.slice(start, start + phaseSize);
    const number = phases.length + 1;
    phases.push({
      id: `phase-${number}`,
      title: `Suggestions ${start + 1}–${start + batch.length} of ${options.actions.length}`,
      actions: batch.map((action) => ({ ...action })),
    });
  }
  return { id: options.id, title: options.title, goal: options.goal, phases };
}

export type AutopilotPhaseStatus =
  | 'pending'
  | 'approved'
  | 'awaiting-action-approval'
  | 'awaiting-review'
  | 'done'
  | 'blocked';

export type AutopilotRunStatus =
  | 'awaiting-approval'
  | 'ready'
  | 'awaiting-action-approval'
  | 'awaiting-review'
  | 'completed'
  | 'blocked';

export interface AutopilotPhaseState {
  id: string;
  title: string;
  actions: AutopilotAction[];
  status: AutopilotPhaseStatus;
  /** How many of this phase's actions have committed. */
  appliedActions: number;
  /** Revision recorded when the phase finished, before human review. */
  checkpointRevision: number | null;
  /** Human who acknowledged the checkpoint, or null. */
  acknowledgedBy: string | null;
  /** Reason a phase was blocked, or null. */
  blockedReason: string | null;
  /** The high-risk action waiting for its own human approval, or null. */
  pendingAction: { index: number; command: string; summary?: string } | null;
  /** High-risk action indices the human approved individually. */
  approvedActions: number[];
}

export interface AutopilotEvent {
  at: string;
  kind:
    | 'phase-approved'
    | 'phase-started'
    | 'action-applied'
    | 'action-approval-requested'
    | 'action-approved'
    | 'verification-failed'
    | 'phase-blocked'
    | 'checkpoint'
    | 'checkpoint-acknowledged'
    | 'run-completed';
  phaseId: string;
  message: string;
  revision?: number;
}

/** What is saved in the project so a run survives an app restart. */
export interface AutopilotRunSnapshot {
  version: 1;
  /** The project document the run writes to. */
  documentId: string;
  plan: AutopilotPlan;
  phases: Array<{
    id: string;
    status: AutopilotPhaseStatus;
    appliedActions: number;
    checkpointRevision: number | null;
    acknowledgedBy: string | null;
    blockedReason: string | null;
    /** High-risk action awaiting its own approval, and indices already approved. */
    pendingAction?: { index: number; command: string; summary?: string } | null;
    approvedActions?: number[];
  }>;
  events: AutopilotEvent[];
  savedAt: string;
}

const PHASE_STATUSES: readonly AutopilotPhaseStatus[] = [
  'pending',
  'approved',
  'awaiting-action-approval',
  'awaiting-review',
  'done',
  'blocked',
];

export interface AutopilotRunOptions {
  /** The AI actor that executes approved, permitted actions. */
  ai: Actor;
  now?: () => string;
  /**
   * How an approved action is committed. Defaults to the host's own command
   * path; the desktop app passes an executor that goes through the project
   * session so the change is journaled and persisted.
   */
  execute?: (change: { command: string; args?: unknown; actor: Actor }) => void | Promise<void>;
  /**
   * Optional check run after every action of a phase has committed and before
   * the checkpoint is created. Throwing (or rejecting) blocks the phase with
   * the thrown message, so a phase never reports success unverified.
   */
  verify?: (phase: AutopilotPhase) => void | Promise<void>;
}

export class AutopilotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AutopilotError';
  }
}

export class AutopilotRun<TState = unknown> {
  readonly plan: AutopilotPlan;
  private readonly host: DocumentHost<TState>;
  private readonly ai: Actor;
  private readonly now: () => string;
  private readonly execute?: AutopilotRunOptions['execute'];
  private readonly verify?: AutopilotRunOptions['verify'];
  private readonly phasesState: AutopilotPhaseState[];
  private readonly eventLog: AutopilotEvent[] = [];

  constructor(host: DocumentHost<TState>, plan: AutopilotPlan, options: AutopilotRunOptions) {
    if (plan.phases.length === 0) throw new AutopilotError('An autopilot plan needs at least one phase');
    const ids = new Set<string>();
    for (const phase of plan.phases) {
      if (!phase.id || ids.has(phase.id)) throw new AutopilotError('Autopilot phase ids must be unique');
      ids.add(phase.id);
      if (phase.actions.length === 0) {
        throw new AutopilotError(`Autopilot phase ${phase.id} has no actions`);
      }
    }
    this.host = host;
    this.plan = plan;
    this.ai = options.ai;
    this.now = options.now ?? (() => new Date().toISOString());
    this.execute = options.execute;
    this.verify = options.verify;
    this.phasesState = plan.phases.map((phase) => ({
      id: phase.id,
      title: phase.title,
      actions: phase.actions.map((action) => ({ ...action })),
      status: 'pending' as const,
      appliedActions: 0,
      checkpointRevision: null,
      acknowledgedBy: null,
      blockedReason: null,
      pendingAction: null,
      approvedActions: [],
    }));
  }

  get status(): AutopilotRunStatus {
    const index = this.currentPhaseIndex();
    if (index < 0) return 'completed';
    const phase = this.phasesState[index];
    if (phase.status === 'approved') return 'ready';
    if (phase.status === 'awaiting-action-approval') return 'awaiting-action-approval';
    if (phase.status === 'awaiting-review') return 'awaiting-review';
    if (phase.status === 'blocked') return 'blocked';
    return 'awaiting-approval';
  }

  /** The first phase that is not finished (done); -1 when every phase is done. */
  currentPhaseIndex(): number {
    return this.phasesState.findIndex((phase) => phase.status !== 'done');
  }

  phases(): AutopilotPhaseState[] {
    return this.phasesState.map((phase) => ({
      ...phase,
      actions: [...phase.actions],
      approvedActions: [...phase.approvedActions],
      pendingAction: phase.pendingAction ? { ...phase.pendingAction } : null,
    }));
  }

  events(): readonly AutopilotEvent[] {
    return this.eventLog;
  }

  /** A plain-data copy of the run, safe to write to the project. */
  snapshot(): AutopilotRunSnapshot {
    return {
      version: 1,
      documentId: this.host.documentId,
      plan: {
        ...this.plan,
        phases: this.plan.phases.map((phase) => ({
          ...phase,
          actions: phase.actions.map((action) => ({ ...action })),
        })),
      },
      phases: this.phasesState.map((phase) => ({
        id: phase.id,
        status: phase.status,
        appliedActions: phase.appliedActions,
        checkpointRevision: phase.checkpointRevision,
        acknowledgedBy: phase.acknowledgedBy,
        blockedReason: phase.blockedReason,
        pendingAction: phase.pendingAction ? { ...phase.pendingAction } : null,
        approvedActions: [...phase.approvedActions],
      })),
      events: this.eventLog.map((event) => ({ ...event })),
      savedAt: this.now(),
    };
  }

  /**
   * Rebuild a run from a saved snapshot. Phase statuses are restored as they
   * were, so a run that was waiting for approval or review continues there.
   * Unknown phase status values fall back to `pending`.
   */
  static restore<TState>(
    host: DocumentHost<TState>,
    snapshot: AutopilotRunSnapshot,
    options: AutopilotRunOptions,
  ): AutopilotRun<TState> {
    if (snapshot.version !== 1) {
      throw new AutopilotError(`Autopilot snapshot version ${String(snapshot.version)} is not supported`);
    }
    const run = new AutopilotRun<TState>(host, snapshot.plan, options);
    for (const saved of snapshot.phases) {
      const phase = run.phasesState.find((candidate) => candidate.id === saved.id);
      if (!phase) continue;
      phase.status = PHASE_STATUSES.includes(saved.status) ? saved.status : 'pending';
      phase.appliedActions = Math.max(0, Math.min(saved.appliedActions, phase.actions.length));
      phase.checkpointRevision = saved.checkpointRevision;
      phase.acknowledgedBy = saved.acknowledgedBy;
      phase.blockedReason = saved.blockedReason;
      phase.pendingAction = saved.pendingAction ? { ...saved.pendingAction } : null;
      phase.approvedActions = Array.isArray(saved.approvedActions)
        ? saved.approvedActions.filter(
            (index) => Number.isInteger(index) && index >= 0 && index < phase.actions.length,
          )
        : [];
    }
    run.eventLog.push(...snapshot.events.map((event) => ({ ...event })));
    return run;
  }

  /**
   * A human approves the current pending phase, bound to that phase only.
   * Phases are approved in order and only after the previous checkpoint was
   * acknowledged, so an approval never carries over to another phase.
   */
  approvePhase(index: number, approver: Actor): void {
    if (approver.kind !== 'human') {
      throw new AutopilotError('Only a human can approve an autopilot phase');
    }
    const phase = this.phasesState[index];
    if (!phase) throw new AutopilotError(`There is no autopilot phase ${index}`);
    if (index !== this.currentPhaseIndex()) {
      throw new AutopilotError('Phases must be approved in order, after the previous checkpoint');
    }
    if (phase.status !== 'pending') {
      throw new AutopilotError(`Phase "${phase.title}" is not waiting for approval`);
    }
    phase.status = 'approved';
    phase.blockedReason = null;
    this.record('phase-approved', phase, `Approved by ${approver.label ?? approver.id}`);
  }

  /**
   * A human approves the one high-risk action a phase is paused on. Approval is
   * recorded against that exact action index and is consumed when it runs, so
   * it never carries over to another action or phase.
   */
  approveAction(approver: Actor): void {
    if (approver.kind !== 'human') {
      throw new AutopilotError('Only a human can approve a high-risk autopilot action');
    }
    const index = this.currentPhaseIndex();
    if (index < 0) throw new AutopilotError('This autopilot run is complete');
    const phase = this.phasesState[index];
    if (phase.status !== 'awaiting-action-approval' || !phase.pendingAction) {
      throw new AutopilotError('There is no high-risk action waiting for approval');
    }
    const pendingIndex = phase.pendingAction.index;
    if (!phase.approvedActions.includes(pendingIndex)) phase.approvedActions.push(pendingIndex);
    phase.pendingAction = null;
    phase.status = 'approved';
    this.record(
      'action-approved',
      phase,
      `High-risk action ${phase.actions[pendingIndex]?.command ?? '?'} approved by ${
        approver.label ?? approver.id
      }`,
    );
  }

  /**
   * Execute the approved current phase. Each action runs through the same
   * command path as a human edit, in the AI's name, and is journaled. A
   * high-risk command pauses the phase until a human approves that action; a
   * failing command or a failed verification blocks the phase. Earlier commits
   * of the phase remain (they are ordinary reversible revisions).
   */
  async runPhase(): Promise<void> {
    const index = this.currentPhaseIndex();
    if (index < 0) throw new AutopilotError('This autopilot run is complete');
    const phase = this.phasesState[index];
    if (phase.status === 'awaiting-action-approval') {
      throw new AutopilotError(
        `High-risk action ${phase.pendingAction?.command ?? '?'} needs its own human approval before it can run`,
      );
    }
    if (phase.status !== 'approved') {
      throw new AutopilotError(`Approve phase "${phase.title}" before running it`);
    }
    this.record('phase-started', phase, `Running ${phase.actions.length} action(s)`);

    for (let actionIndex = phase.appliedActions; actionIndex < phase.actions.length; actionIndex += 1) {
      const action = phase.actions[actionIndex];
      const info = this.host.describeCommand(action.command);
      if (!info) {
        this.blockPhase(phase, `Unknown command: ${action.command}`);
        return;
      }
      if (isHighRisk(info.risk) && !phase.approvedActions.includes(actionIndex)) {
        phase.pendingAction = {
          index: actionIndex,
          command: action.command,
          ...(action.summary ? { summary: action.summary } : {}),
        };
        phase.status = 'awaiting-action-approval';
        this.record(
          'action-approval-requested',
          phase,
          `${action.command} is a ${info.risk}-risk action and needs explicit approval of its own: ${
            action.summary ?? action.command
          }`,
          this.host.revision,
        );
        return;
      }
      try {
        if (this.execute) {
          await this.execute({ command: action.command, args: action.args, actor: this.ai });
        } else {
          this.host.execute({ command: action.command, args: action.args, actor: this.ai });
        }
      } catch (error) {
        this.blockPhase(phase, error instanceof Error ? error.message : String(error));
        return;
      }
      phase.approvedActions = phase.approvedActions.filter((approved) => approved !== actionIndex);
      phase.pendingAction = null;
      phase.appliedActions = actionIndex + 1;
      this.record('action-applied', phase, action.summary ?? action.command, this.host.revision);
    }

    if (this.verify) {
      try {
        await this.verify({
          id: phase.id,
          title: phase.title,
          actions: phase.actions.map((action) => ({ ...action })),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.record('verification-failed', phase, message, this.host.revision);
        this.blockPhase(phase, `Verification failed: ${message}`);
        return;
      }
    }

    phase.status = 'awaiting-review';
    phase.checkpointRevision = this.host.revision;
    this.record('checkpoint', phase, `Checkpoint at revision ${this.host.revision}`, this.host.revision);
  }

  /**
   * A human acknowledges the checkpoint after reviewing the result. Only then
   * may the next phase be approved; the next phase runs against whatever the
   * document state is at that time, so human edits made at the pause are kept.
   */
  acknowledgeCheckpoint(index: number, reviewer: Actor): void {
    if (reviewer.kind !== 'human') {
      throw new AutopilotError('Only a human can acknowledge an autopilot checkpoint');
    }
    const phase = this.phasesState[index];
    if (!phase) throw new AutopilotError(`There is no autopilot phase ${index}`);
    if (index !== this.currentPhaseIndex() || phase.status !== 'awaiting-review') {
      throw new AutopilotError('There is no checkpoint waiting for review in that phase');
    }
    phase.status = 'done';
    phase.acknowledgedBy = reviewer.label ?? reviewer.id;
    this.record('checkpoint-acknowledged', phase, `Checkpoint acknowledged by ${phase.acknowledgedBy}`);
    if (this.currentPhaseIndex() < 0) {
      this.record('run-completed', phase, 'Every phase is done; the run is complete', this.host.revision);
    }
  }

  private blockPhase(phase: AutopilotPhaseState, reason: string): void {
    phase.status = 'blocked';
    phase.blockedReason = reason;
    this.record('phase-blocked', phase, reason, this.host.revision);
  }

  private record(
    kind: AutopilotEvent['kind'],
    phase: AutopilotPhaseState,
    message: string,
    revision?: number,
  ): void {
    this.eventLog.push({
      at: this.now(),
      kind,
      phaseId: phase.id,
      message,
      ...(revision === undefined ? {} : { revision }),
    });
  }
}
