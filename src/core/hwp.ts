/**
 * HI Hybrid Work Protocol (HWP) — work-mode and session contracts (M1 foundation).
 *
 * Modes are policy configurations of one shared system, not separate AI
 * engines. The global default is Human-led; a project or a task/session may
 * override it, and only a human may change the resolved mode.
 */

import { HiCoreError, type Actor } from './documentHost';

export type WorkMode = 'human-led' | 'ai-led' | 'collaborative' | 'autopilot-review';

export const WORK_MODES: readonly WorkMode[] = [
  'human-led',
  'ai-led',
  'collaborative',
  'autopilot-review',
];

/** Final owner decision: the global default working mode is Human-led. */
export const DEFAULT_WORK_MODE: WorkMode = 'human-led';

export interface WorkModeResolution {
  /** Task- or session-level override. */
  session?: WorkMode;
  /** Project-level override. */
  project?: WorkMode;
  /** Global default; falls back to DEFAULT_WORK_MODE. */
  global?: WorkMode;
}

/** Resolution order: session override → project override → global default. */
export function resolveWorkMode(resolution: WorkModeResolution = {}): WorkMode {
  return resolution.session ?? resolution.project ?? resolution.global ?? DEFAULT_WORK_MODE;
}

export interface Participant {
  id: string;
  kind: 'human' | 'ai';
  label?: string;
}

export interface WorkSession {
  readonly id: string;
  readonly projectId: string;
  readonly title?: string;
  mode: WorkMode;
  ownerId: string;
  phase: string;
  participants: Participant[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateWorkSessionInput {
  id: string;
  projectId: string;
  title?: string;
  /** Human principal that starts the session and initially owns the phase. */
  human: Participant;
  /** Optional AI participant registered for the session. */
  ai?: Participant;
  resolution?: WorkModeResolution;
  now?: string;
}

export function createWorkSession(input: CreateWorkSessionInput): WorkSession {
  if (input.human.kind !== 'human') {
    throw new HiCoreError('INVALID_PARTICIPANT', 'A work session needs a human principal');
  }
  const timestamp = input.now ?? new Date().toISOString();
  return {
    id: input.id,
    projectId: input.projectId,
    title: input.title,
    mode: resolveWorkMode(input.resolution),
    ownerId: input.human.id,
    phase: 'planning',
    participants: input.ai ? [input.human, input.ai] : [input.human],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/**
 * Change the resolved mode of a session. Only a human may change a mode; the
 * AI can never raise its own mode or permissions (non-escalation rule).
 */
export function changeWorkMode(
  session: WorkSession,
  mode: WorkMode,
  actor: Actor,
  now: string = new Date().toISOString(),
): WorkSession {
  if (actor.kind !== 'human') {
    throw new HiCoreError(
      'MODE_CHANGE_FORBIDDEN',
      'Only a human participant may change the work mode',
    );
  }
  return { ...session, mode, updatedAt: now };
}

/** Transfer the owner of the current phase to a registered participant. */
export function transferOwnership(
  session: WorkSession,
  toParticipantId: string,
  now: string = new Date().toISOString(),
): WorkSession {
  if (!session.participants.some((p) => p.id === toParticipantId)) {
    throw new HiCoreError('INVALID_HANDOFF', `Unknown participant: ${toParticipantId}`);
  }
  return { ...session, ownerId: toParticipantId, updatedAt: now };
}
