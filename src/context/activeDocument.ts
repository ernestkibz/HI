/**
 * The document currently open in the page, so the AI assistant can propose
 * actions against its real commands. Registered by `useProjectDocument`.
 */

import type { DocumentHost } from '../core/documentHost';

interface ActiveDocument {
  host: DocumentHost<unknown>;
  /** Run a command through the session so it is journaled and persisted. */
  execute: (command: string, args: unknown) => Promise<void>;
}

let active: ActiveDocument | null = null;

export function setActiveDocument(host: DocumentHost<unknown> | null, execute: ActiveDocument['execute']): void {
  active = host ? { host, execute } : null;
}

export function activeDocument(): DocumentHost<unknown> | null {
  return active?.host ?? null;
}

export function activeDocumentCommandNames(): string[] {
  return active ? active.host.commandNames() : [];
}

export interface ActiveExecuteResult {
  ok: boolean;
  error?: string;
}

/** Run an accepted suggestion against the open document and repaint it. */
export async function executeOnActiveDocument(
  command: string,
  args: unknown,
): Promise<ActiveExecuteResult> {
  if (!active) return { ok: false, error: 'No document is open' };
  try {
    await active.execute(command, args);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
