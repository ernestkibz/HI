/**
 * Browser-safe project format definitions (M1 foundation).
 *
 * Constants, plain-data interfaces and errors shared by the Node store, the
 * Electron IPC bridge and the sandboxed renderer. This module must never
 * import Node APIs — the renderer loads it directly.
 */

import type { JournalEntry } from './documentHost';

export const PROJECT_FORMAT_VERSION = 1;

export const HI_DIR = '.hi';
export const DOCUMENTS_DIR = 'documents';
export const JOURNAL_DIR = 'journal';
export const AUTOPILOT_FILE = 'autopilot.json';

export interface ProjectManifest {
  formatVersion: number;
  id: string;
  name: string;
  createdAt: string;
  /** Resolved HWP work mode for the project; Human-led unless changed. */
  workMode: import('./hwp').WorkMode;
}

export interface StoredDocument<TState = unknown> {
  formatVersion: number;
  id: string;
  /** HI app that owns this document, e.g. `sheets`. */
  app?: string;
  /** Human-readable document title. */
  title?: string;
  revision: number;
  state: TState;
  savedAt: string;
}

export interface JournalReadResult {
  entries: JournalEntry[];
  /** True when a torn or unparseable trailing line was discarded. */
  discardedTrailingLine: boolean;
}

export type RecoveryIssue = 'ok' | 'journal-ahead' | 'document-ahead' | 'journal-missing';

export interface RecoveryReport {
  documentId: string;
  documentRevision: number;
  journalRevision: number | null;
  issue: RecoveryIssue;
}

export class ProjectStoreError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ProjectStoreError';
    this.code = code;
  }
}

/** Document ids are file names; keep them to a safe slug. */
export function assertSafeDocumentId(id: string): string {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id) || id.includes('..')) {
    throw new ProjectStoreError(
      'INVALID_DOCUMENT_ID',
      `Document id must be a simple slug: ${JSON.stringify(id)}`,
    );
  }
  return id;
}
