/**
 * HWP mode policy (M1/M2) — who may run a command in each work mode.
 *
 * Human-led: the AI assists, it does not execute; its changes stay proposals
 * until a human accepts them. In AI-led, Collaborative and Autopilot Review the
 * AI may execute through the same command path as a human, with the same
 * validators, revision checks, journal and risk rules.
 */

import type { ActorKind, CommandRisk } from './documentHost';
import type { WorkMode } from './hwp';

/** Risks that always need a human approval, in every mode. */
export const HIGH_RISK: readonly CommandRisk[] = ['destructive', 'external', 'spend', 'system'];

export function isMachineActor(kind: ActorKind): boolean {
  return kind === 'ai' || kind === 'automation';
}

/** True when the mode lets an AI or automation actor execute a command directly. */
export function aiMayExecute(mode: WorkMode): boolean {
  return mode !== 'human-led';
}

export function isHighRisk(risk: CommandRisk): boolean {
  return HIGH_RISK.includes(risk);
}
