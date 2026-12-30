/**
 * Storage boundary for a HI project.
 *
 * Node (tests, tools, workers) uses the filesystem implementation in
 * `fsProjectStorage.ts`; the sandboxed renderer uses the Electron IPC
 * implementation in `ipcProjectStorage.ts`. ProjectSession only depends on
 * this surface, so this module stays free of Node imports.
 */

import type { JournalEntry } from './documentHost';
import type { AutopilotRunSnapshot } from './autopilot';
import type { WorkMode } from './hwp';
import type {
  JournalReadResult,
  ProjectManifest,
  RecoveryReport,
  StoredDocument,
} from './projectFormat';

export interface ProjectStorage {
  createProject(
    root: string,
    input: { name: string; id?: string; now?: string },
  ): Promise<ProjectManifest>;
  openProject(root: string): Promise<ProjectManifest>;
  saveDocument<TState>(root: string, document: StoredDocument<TState>): Promise<void>;
  loadDocument<TState>(root: string, id: string): Promise<StoredDocument<TState> | null>;
  appendJournalEntry(root: string, documentId: string, entry: JournalEntry): Promise<void>;
  readJournal(root: string, documentId: string): Promise<JournalReadResult>;
  inspectRecovery(root: string): Promise<RecoveryReport[]>;
  listDocuments(root: string): Promise<StoredDocument<unknown>[]>;
  setWorkMode(root: string, mode: WorkMode): Promise<ProjectManifest>;
  /** Save the Autopilot Review run, or clear it when null. */
  saveAutopilotRun(root: string, snapshot: AutopilotRunSnapshot | null): Promise<void>;
  loadAutopilotRun(root: string): Promise<AutopilotRunSnapshot | null>;
}
