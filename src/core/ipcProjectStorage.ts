/**
 * ProjectStorage implementation for the sandboxed renderer.
 *
 * Talks to the Electron main process through the preload bridge. No Node
 * imports here: the renderer never touches the filesystem directly.
 */

import type { ProjectStorage } from './projectStorage';
import type { StoredDocument } from './projectStore';

function bridge() {
  const api = typeof window !== 'undefined' ? window.hi?.project : undefined;
  if (!api) {
    throw new Error('Project file access is only available in the HI desktop app');
  }
  return api;
}

export const ipcProjectStorage: ProjectStorage = {
  createProject: (root, input) => bridge().create(root, input),
  openProject: (root) => bridge().open(root),
  saveDocument: (root, document) => bridge().saveDocument(root, document),
  loadDocument: <TState>(root: string, id: string) =>
    bridge().loadDocument(root, id) as Promise<StoredDocument<TState> | null>,
  appendJournalEntry: (root, documentId, entry) =>
    bridge().appendJournalEntry(root, documentId, entry),
  readJournal: (root, documentId) => bridge().readJournal(root, documentId),
  inspectRecovery: (root) => bridge().inspectRecovery(root),
  listDocuments: (root) => bridge().listDocuments(root),
  setWorkMode: (root, mode) => bridge().setWorkMode(root, mode),
  saveAutopilotRun: (root, snapshot) => bridge().saveAutopilot(root, snapshot),
  loadAutopilotRun: (root) =>
    bridge().loadAutopilot(root) as Promise<import('./autopilot').AutopilotRunSnapshot | null>,
};
