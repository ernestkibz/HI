/**
 * Filesystem ProjectStorage implementation, for Node only (tests, tools and
 * the Electron main process). The renderer must not import this module; it
 * talks to the project files through the preload IPC bridge instead.
 */

import * as store from './projectStore';
import type { ProjectStorage } from './projectStorage';

export const fsProjectStorage: ProjectStorage = {
  createProject: store.createProject,
  openProject: store.openProject,
  saveDocument: store.saveDocument,
  loadDocument: store.loadDocument,
  appendJournalEntry: store.appendJournalEntry,
  readJournal: store.readJournal,
  inspectRecovery: store.inspectRecovery,
  listDocuments: store.listDocuments,
  setWorkMode: store.setProjectWorkMode,
  saveAutopilotRun: store.saveAutopilotRun,
  loadAutopilotRun: store.loadAutopilotRun,
};
