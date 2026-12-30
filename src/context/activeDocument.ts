/**
 * The document currently open in the page, so the AI assistant can propose
 * actions against its real commands. Registered by `useProjectDocument`.
 */

import type { Actor, DocumentHost } from '../core/documentHost';

interface ActiveDocument {
  host: DocumentHost<unknown>;
  /** Run a command through the session so it is journaled and persisted. */
  execute: (command: string, args: unknown, actor?: Actor) => Promise<void>;
}

export interface ActiveDocumentTarget {
  host: DocumentHost<unknown>;
  execute: ActiveDocument['execute'];
}

let active: ActiveDocument | null = null;
const listeners = new Set<() => void>();

/** Called when the open document changes (workspace switch, project open/close). */
export function onActiveDocumentChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setActiveDocument(host: DocumentHost<unknown> | null, execute: ActiveDocument['execute']): void {
  active = host ? { host, execute } : null;
  for (const listener of listeners) listener();
}

export function activeDocument(): DocumentHost<unknown> | null {
  return active?.host ?? null;
}

/**
 * The open document together with the executor bound to it, so a long-running
 * run keeps writing to its own document if the user switches workspaces.
 */
export function activeDocumentTarget(): ActiveDocumentTarget | null {
  if (!active) return null;
  return { host: active.host, execute: active.execute };
}

export function activeDocumentCommandNames(): string[] {
  return active ? active.host.commandNames() : [];
}

export interface ActiveExecuteResult {
  ok: boolean;
  error?: string;
}

/**
 * Run an accepted suggestion against the open document and repaint it. The
 * actor defaults to the human who accepted the suggestion; an approved
 * Autopilot action passes the AI actor instead.
 */
export async function executeOnActiveDocument(
  command: string,
  args: unknown,
  actor?: Actor,
): Promise<ActiveExecuteResult> {
  if (!active) return { ok: false, error: 'No document is open' };
  try {
    await active.execute(command, args, actor);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
