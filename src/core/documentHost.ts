/**
 * Shared document host — the single command path for HI (M1 foundation).
 *
 * Every state mutation, whether it comes from a human UI action or an AI tool
 * call, must flow through a registered command on this host. That gives both
 * participants the same validation, base-revision checking, provenance,
 * journal, and undo behaviour.
 *
 * This is a foundation service, not a UI feature. It owns no screen and is
 * not wired into the prototype workspaces yet.
 */

export type ActorKind = 'human' | 'ai' | 'automation' | 'import' | 'connector';

import type { WorkMode } from './hwp';
import { aiMayExecute, isMachineActor } from './workModePolicy';

export interface Actor {
  id: string;
  kind: ActorKind;
  label?: string;
  /** HWP work session that produced this action, when applicable. */
  sessionId?: string;
  /** HWP task that produced this action, when applicable. */
  taskId?: string;
}

export type CommandRisk = 'read' | 'write' | 'destructive' | 'external' | 'spend' | 'system';

export interface CommandDefinition<TState, TArgs = unknown> {
  /** Namespaced command name, e.g. `sheets.setCellValue`. */
  name: string;
  risk: CommandRisk;
  /** False when the change cannot be reversed by restoring the prior state. */
  reversible: boolean;
  /** Optional precondition check. Throw to refuse the command. */
  validate?: (state: TState, args: TArgs) => void;
  /** Pure state transition: returns the next state, must not mutate `state`. */
  apply: (state: TState, args: TArgs) => TState;
}

export interface JournalEntry {
  id: string;
  command: string;
  args: unknown;
  actor: Actor;
  baseRevision: number;
  revision: number;
  committedAt: string;
  risk: CommandRisk;
  reversible: boolean;
  /** Set when this entry is a compensating undo of an earlier entry. */
  reverts?: string;
}

export interface ChangeProposal {
  id: string;
  command: string;
  args: unknown;
  actor: Actor;
  baseRevision: number;
  createdAt: string;
}

export interface ExecuteRequest {
  command: string;
  args?: unknown;
  actor: Actor;
  /** Revision the caller based its intent on. Defaults to the current revision. */
  baseRevision?: number;
}

export interface ProposalRequest {
  command: string;
  args?: unknown;
  actor: Actor;
}

export class HiCoreError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'HiCoreError';
    this.code = code;
  }
}

export class UnknownCommandError extends HiCoreError {
  constructor(name: string) {
    super('UNKNOWN_COMMAND', `Unknown command: ${name}`);
  }
}

export class StaleRevisionError extends HiCoreError {
  constructor(baseRevision: number, currentRevision: number) {
    super(
      'STALE_REVISION',
      `Base revision ${baseRevision} is stale; current revision is ${currentRevision}`,
    );
  }
}

export class ConflictError extends HiCoreError {
  constructor(message: string) {
    super('CONFLICT', message);
  }
}

export class UnknownProposalError extends HiCoreError {
  constructor(id: string) {
    super('UNKNOWN_PROPOSAL', `Unknown proposal: ${id}`);
  }
}

export interface DocumentHostOptions {
  now?: () => string;
  /** Revision to continue from when a saved document is reopened. */
  startRevision?: number;
  /** Resolved HWP work mode; human-led unless the session says otherwise. */
  workMode?: () => WorkMode;
}

/**
 * Authoritative committer for one document. Commits are serialized: each
 * accepted command advances the revision by one. It never holds a long
 * running lock while an AI thinks or a human pauses.
 */
export class DocumentHost<TState> {
  readonly documentId: string;

  private current: TState;
  private revisionValue = 0;
  private readonly commands = new Map<string, CommandDefinition<TState, unknown>>();
  private readonly entries: JournalEntry[] = [];
  private readonly proposals = new Map<string, ChangeProposal>();
  /** Every reversible commit in order; undo walks this stack. */
  private readonly undoStack: Array<{
    entryId: string;
    command: string;
    args: unknown;
    prior: TState;
  }> = [];
  private readonly redoStack: Array<{ command: string; args: unknown; state: TState }> = [];
  private readonly now: () => string;
  private readonly getWorkMode: () => WorkMode;
  private sequence = 0;

  constructor(
    documentId: string,
    initialState: TState,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    commands: readonly CommandDefinition<TState, any>[],
    options: DocumentHostOptions = {},
  ) {
    this.documentId = documentId;
    this.current = initialState;
    this.revisionValue = options.startRevision ?? 0;
    this.sequence = this.revisionValue;
    this.now = options.now ?? (() => new Date().toISOString());
    this.getWorkMode = options.workMode ?? (() => 'human-led');
    for (const command of commands) {
      if (this.commands.has(command.name)) {
        throw new HiCoreError('DUPLICATE_COMMAND', `Duplicate command: ${command.name}`);
      }
      this.commands.set(command.name, command as CommandDefinition<TState, unknown>);
    }
  }

  get state(): TState {
    return this.current;
  }

  get revision(): number {
    return this.revisionValue;
  }

  journal(): readonly JournalEntry[] {
    return this.entries;
  }

  /** Names of every command this document accepts, in registration order. */
  commandNames(): string[] {
    return [...this.commands.keys()];
  }

  /** Risk class and reversibility of one command, for callers that gate on it. */
  describeCommand(name: string): { name: string; risk: CommandRisk; reversible: boolean } | null {
    const def = this.commands.get(name);
    if (!def) return null;
    return { name, risk: def.risk, reversible: def.reversible };
  }

  /** Apply a command immediately (human edit or an approved AI write). */
  execute(request: ExecuteRequest): JournalEntry {
    const def = this.commands.get(request.command);
    if (!def) throw new UnknownCommandError(request.command);

    const base = request.baseRevision ?? this.revisionValue;
    if (base !== this.revisionValue) {
      throw new StaleRevisionError(base, this.revisionValue);
    }

    this.assertMachineMayWrite(request.actor);

    const next = this.applyCommand(def, this.current, request.args);
    return this.commit({
      command: request.command,
      args: request.args,
      actor: request.actor,
      risk: def.risk,
      reversible: def.reversible,
      next,
    });
  }

  /**
   * Prepare an AI (or staged) change set without touching authoritative state.
   * A proposal only records intent; it has no effect until accepted.
   */
  propose(request: ProposalRequest): ChangeProposal {
    const def = this.commands.get(request.command);
    if (!def) throw new UnknownCommandError(request.command);

    const proposal: ChangeProposal = {
      id: this.nextId('proposal'),
      command: request.command,
      args: request.args,
      actor: request.actor,
      baseRevision: this.revisionValue,
      createdAt: this.now(),
    };
    this.proposals.set(proposal.id, proposal);
    return proposal;
  }

  /**
   * Accept a proposal atomically. A proposal whose base revision is stale is
   * refused rather than silently applied over newer work.
   */
  acceptProposal(proposalId: string, actor: Actor): JournalEntry {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) throw new UnknownProposalError(proposalId);

    const def = this.commands.get(proposal.command);
    if (!def) throw new UnknownCommandError(proposal.command);

    if (proposal.baseRevision !== this.revisionValue) {
      throw new StaleRevisionError(proposal.baseRevision, this.revisionValue);
    }

    if (actor.kind !== 'human') {
      throw new HiCoreError(
        'APPROVAL_REQUIRED',
        'A proposal can only be accepted by a human — the AI cannot approve its own change',
      );
    }

    const next = this.applyCommand(def, this.current, proposal.args);
    const entry = this.commit({
      command: proposal.command,
      args: proposal.args,
      actor,
      risk: def.risk,
      reversible: def.reversible,
      next,
    });
    this.proposals.delete(proposalId);
    return entry;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  /**
   * Undo a committed entry by restoring the state it replaced. Undo is a new
   * journaled entry, not a silent stack pop. It is refused when later changes
   * have been committed, so independent work is never discarded.
   */
  undo(entryId: string, actor: Actor): JournalEntry {
    const entry = this.entries.find((item) => item.id === entryId);
    if (!entry) throw new HiCoreError('UNKNOWN_ENTRY', `Unknown journal entry: ${entryId}`);
    if (!entry.reversible) {
      throw new ConflictError(`Entry ${entryId} (${entry.command}) is not reversible`);
    }

    const top = this.undoStack[this.undoStack.length - 1];
    if (!top || top.entryId !== entryId) {
      throw new ConflictError(
        `Cannot undo ${entryId}: later changes exist. Revert selectively instead.`,
      );
    }

    return this.undoLast(actor)!;
  }

  /**
   * Undo the most recent still-undoable change. Repeated calls walk back
   * through the history one step at a time; every step is a new journaled
   * `history.undo` entry and is redoable.
   */
  undoLast(actor: Actor): JournalEntry | null {
    this.assertMachineMayWrite(actor);
    const item = this.undoStack.pop();
    if (!item) return null;

    // Remember the state being discarded; redo restores it.
    this.redoStack.push({ command: item.command, args: item.args, state: this.current });

    return this.commit({
      command: 'history.undo',
      args: { reverts: item.entryId },
      actor,
      risk: 'write',
      reversible: false,
      next: item.prior,
      reverts: item.entryId,
      history: 'undo',
    });
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Re-apply the most recently undone change as a new journaled entry. */
  redo(actor: Actor): JournalEntry | null {
    this.assertMachineMayWrite(actor);
    const item = this.redoStack.pop();
    if (!item) return null;

    const def = this.commands.get(item.command);
    return this.commit({
      command: item.command,
      args: item.args,
      actor,
      risk: def?.risk ?? 'write',
      reversible: def?.reversible ?? true,
      next: item.state,
      history: 'redo',
    });
  }

  /**
   * HWP non-escalation: in Human-led mode the AI cannot write; its changes
   * stay proposals until a human accepts them. Other modes let a machine actor
   * use the same command path as a human.
   */
  private assertMachineMayWrite(actor: Actor): void {
    if (!isMachineActor(actor.kind)) return;
    const mode = this.getWorkMode();
    if (!aiMayExecute(mode)) {
      throw new HiCoreError(
        'MODE_FORBIDDEN',
        `The AI cannot run commands in ${mode} mode; it must propose instead`,
      );
    }
  }

  private applyCommand(
    def: CommandDefinition<TState, unknown>,
    state: TState,
    args: unknown,
  ): TState {
    def.validate?.(state, args);
    return def.apply(structuredClone(state), args);
  }

  private commit(params: {
    command: string;
    args: unknown;
    actor: Actor;
    risk: CommandRisk;
    reversible: boolean;
    next: TState;
    reverts?: string;
    /** `undo`/`redo` keep the redo branch; `normal` starts a new branch. */
    history?: 'normal' | 'undo' | 'redo';
  }): JournalEntry {
    const baseRevision = this.revisionValue;
    const prior = params.reversible ? this.current : undefined;
    const entry: JournalEntry = {
      id: this.nextId('entry'),
      command: params.command,
      args: params.args,
      actor: params.actor,
      baseRevision,
      revision: baseRevision + 1,
      committedAt: this.now(),
      risk: params.risk,
      reversible: params.reversible,
      reverts: params.reverts,
    };

    this.current = params.next;
    this.revisionValue = entry.revision;
    if (prior !== undefined) {
      this.undoStack.push({
        entryId: entry.id,
        command: entry.command,
        args: entry.args,
        prior,
      });
    }
    this.entries.push(entry);
    // New work discards the redo branch; undo and redo keep it.
    if ((params.history ?? 'normal') === 'normal') this.redoStack.length = 0;
    return entry;
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }
}
