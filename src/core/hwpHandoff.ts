/**
 * HWP handoff records (M2, headless core).
 *
 * A handoff is an explicit, auditable transfer of accountability between the
 * human and the AI for a scope of work. It is not a new source of permission:
 * the document host's work-mode policy still decides what the AI may execute.
 * Either side may offer; only the named recipient may accept, and only after
 * the document is still at the revision the offer was made against ("reread
 * the actual state; a stale summary never substitutes for it"). A human may
 * take over at any time; an AI cannot take over on its own.
 */

import type { Actor } from './documentHost';

export type HandoffParty = 'human' | 'ai';
export type HandoffStatus = 'offered' | 'accepted' | 'declined' | 'stale';

export interface HandoffRecord {
  id: string;
  from: HandoffParty;
  to: HandoffParty;
  /** What the handoff covers, e.g. `sheets` or a task name. */
  scope: string;
  documentId: string;
  /** Document revision the offer was made against. */
  baseRevision: number;
  /** Checkpoint the recipient is being handed, when there is one. */
  checkpointRevision: number | null;
  summary: string;
  openDecisions: string[];
  status: HandoffStatus;
  createdAt: string;
  acceptedAt: string | null;
  /** Who accepted or declined, as a label. */
  decidedBy: string | null;
}

export class HandoffError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'HandoffError';
    this.code = code;
  }
}

export function handoffParty(actor: Actor): HandoffParty {
  return actor.kind === 'human' ? 'human' : 'ai';
}

export interface HandoffOfferInput {
  from: HandoffParty;
  to: HandoffParty;
  scope: string;
  documentId: string;
  baseRevision: number;
  checkpointRevision?: number | null;
  summary: string;
  openDecisions?: string[];
}

export class HwpHandoffLog {
  private readonly recordsList: HandoffRecord[] = [];
  private readonly now: () => string;
  private sequence = 0;

  constructor(options: { now?: () => string } = {}) {
    this.now = options.now ?? (() => new Date().toISOString());
  }

  all(): readonly HandoffRecord[] {
    return this.recordsList;
  }

  /** Replace the log with records read back from the project journal. */
  restore(records: readonly HandoffRecord[]): void {
    this.recordsList.length = 0;
    let highest = 0;
    for (const record of records) {
      const copy: HandoffRecord = { ...record, openDecisions: [...(record.openDecisions ?? [])] };
      this.recordsList.push(copy);
      const match = /^handoff-(\d+)$/.exec(copy.id);
      if (match) highest = Math.max(highest, Number(match[1]));
    }
    this.sequence = Math.max(this.sequence, highest);
  }

  /** Handoffs offered and not yet accepted, declined or stale. */
  pending(): HandoffRecord[] {
    return this.recordsList.filter((record) => record.status === 'offered');
  }

  find(id: string): HandoffRecord | null {
    return this.recordsList.find((record) => record.id === id) ?? null;
  }

  offer(input: HandoffOfferInput): HandoffRecord {
    if (input.from === input.to) {
      throw new HandoffError('SAME_PARTY', 'A handoff must be between the human and the AI');
    }
    if (!Number.isInteger(input.baseRevision) || input.baseRevision < 0) {
      throw new HandoffError('INVALID_REVISION', 'A handoff needs the document revision it was offered against');
    }
    this.sequence += 1;
    const record: HandoffRecord = {
      id: `handoff-${this.sequence}`,
      from: input.from,
      to: input.to,
      scope: input.scope,
      documentId: input.documentId,
      baseRevision: input.baseRevision,
      checkpointRevision: input.checkpointRevision ?? null,
      summary: input.summary,
      openDecisions: [...(input.openDecisions ?? [])],
      status: 'offered',
      createdAt: this.now(),
      acceptedAt: null,
      decidedBy: null,
    };
    this.recordsList.push(record);
    return record;
  }

  /**
   * Accept a handoff as the named recipient. The document must still be at
   * the revision the offer was made against; otherwise the offer is marked
   * stale and refused, and a fresh offer must be made after rereading state.
   */
  accept(id: string, actor: Actor, currentRevision: number): HandoffRecord {
    const record = this.require(id);
    if (record.status !== 'offered') {
      throw new HandoffError('NOT_OPEN', `This handoff is already ${record.status}`);
    }
    if (handoffParty(actor) !== record.to) {
      throw new HandoffError('NOT_RECIPIENT', 'Only the participant this handoff was offered to can accept it');
    }
    if (currentRevision !== record.baseRevision) {
      record.status = 'stale';
      throw new HandoffError(
        'STALE',
        `The document moved from revision ${record.baseRevision} to ${currentRevision} after this handoff was offered — reread the state and offer it again`,
      );
    }
    record.status = 'accepted';
    record.acceptedAt = this.now();
    record.decidedBy = actor.label ?? actor.id;
    return record;
  }

  decline(id: string, actor: Actor): HandoffRecord {
    const record = this.require(id);
    if (record.status !== 'offered') {
      throw new HandoffError('NOT_OPEN', `This handoff is already ${record.status}`);
    }
    if (handoffParty(actor) !== record.to) {
      throw new HandoffError('NOT_RECIPIENT', 'Only the participant this handoff was offered to can decline it');
    }
    record.status = 'declined';
    record.decidedBy = actor.label ?? actor.id;
    return record;
  }

  /**
   * A human takes over immediately. This is always available and does not
   * depend on the AI cooperating. An AI cannot take over without an explicit
   * handoff offer being accepted by the human.
   */
  takeover(actor: Actor, input: { scope: string; documentId: string; baseRevision: number }): HandoffRecord {
    if (handoffParty(actor) !== 'human') {
      throw new HandoffError(
        'NOT_ALLOWED',
        'Only a human can take over the work — an AI needs an offered and accepted handoff',
      );
    }
    this.sequence += 1;
    const record: HandoffRecord = {
      id: `handoff-${this.sequence}`,
      from: 'ai',
      to: 'human',
      scope: input.scope,
      documentId: input.documentId,
      baseRevision: input.baseRevision,
      checkpointRevision: null,
      summary: `${actor.label ?? actor.id} took over the work`,
      openDecisions: [],
      status: 'accepted',
      createdAt: this.now(),
      acceptedAt: this.now(),
      decidedBy: actor.label ?? actor.id,
    };
    this.recordsList.push(record);
    return record;
  }

  private require(id: string): HandoffRecord {
    const record = this.recordsList.find((candidate) => candidate.id === id);
    if (!record) throw new HandoffError('UNKNOWN_HANDOFF', `No handoff with id ${id}`);
    return record;
  }
}
