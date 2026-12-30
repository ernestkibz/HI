/**
 * HI desktop shell — preload bridge.
 *
 * Exposes a tiny, explicit surface to the renderer. No Node APIs, no
 * arbitrary IPC. Channel names live here, not in page code.
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { JournalEntry } from '../src/core/documentHost';
import type { ProjectManifest, RecoveryReport, StoredDocument } from '../src/core/projectStore';
import type { JournalReadResult } from '../src/core/projectStore';

interface HiAppInfo {
  name: string;
  version: string;
  platform: string;
  electron: string;
}

interface PickCreateResult {
  ok: boolean;
  canceled?: boolean;
  root?: string;
  manifest?: ProjectManifest;
  error?: string;
}

interface PickOpenResult {
  ok: boolean;
  canceled?: boolean;
  root?: string;
  manifest?: ProjectManifest;
  recovery?: RecoveryReport[];
  documents?: StoredDocument<unknown>[];
  error?: string;
}

const project = {
  pickCreate: (): Promise<PickCreateResult> => ipcRenderer.invoke('hi:project:pick-create'),
  pickOpen: (): Promise<PickOpenResult> => ipcRenderer.invoke('hi:project:pick-open'),
  create: (root: string, input: { name: string; id?: string }): Promise<ProjectManifest> =>
    ipcRenderer.invoke('hi:project:create', { root, input }),
  open: (root: string): Promise<ProjectManifest> =>
    ipcRenderer.invoke('hi:project:open', { root }),
  saveDocument: (root: string, document: StoredDocument<unknown>): Promise<void> =>
    ipcRenderer.invoke('hi:project:save-document', { root, document }),
  loadDocument: (root: string, id: string): Promise<StoredDocument<unknown> | null> =>
    ipcRenderer.invoke('hi:project:load-document', { root, id }),
  appendJournalEntry: (root: string, documentId: string, entry: JournalEntry): Promise<void> =>
    ipcRenderer.invoke('hi:project:append-journal', { root, documentId, entry }),
  readJournal: (root: string, documentId: string): Promise<JournalReadResult> =>
    ipcRenderer.invoke('hi:project:read-journal', { root, documentId }),
  inspectRecovery: (root: string): Promise<RecoveryReport[]> =>
    ipcRenderer.invoke('hi:project:recovery', { root }),
  listDocuments: (root: string): Promise<StoredDocument<unknown>[]> =>
    ipcRenderer.invoke('hi:project:list-documents', { root }),
};

contextBridge.exposeInMainWorld('hi', {
  appInfo: (): Promise<HiAppInfo> => ipcRenderer.invoke('hi:app-info'),
  isDesktop: true as const,
  project,
});
