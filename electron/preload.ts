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
import type { HiSettings, SecretStatus } from '../src/core/settings';
import type { ChatMessage, ChatTool, ToolCall } from '../src/core/aiGateway';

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
  setWorkMode: (root: string, mode: string): Promise<ProjectManifest> =>
    ipcRenderer.invoke('hi:project:set-work-mode', { root, mode }),
  saveAutopilot: (root: string, snapshot: unknown): Promise<void> =>
    ipcRenderer.invoke('hi:project:save-autopilot', { root, snapshot }),
  loadAutopilot: (root: string): Promise<unknown> =>
    ipcRenderer.invoke('hi:project:load-autopilot', { root }),
};

const settings = {
  get: (): Promise<HiSettings> => ipcRenderer.invoke('hi:settings:get'),
  update: (patch: Partial<HiSettings>): Promise<HiSettings> =>
    ipcRenderer.invoke('hi:settings:update', patch),
  secretsStatus: (ids: string[]): Promise<SecretStatus[]> =>
    ipcRenderer.invoke('hi:secrets:status', ids),
  setSecret: (id: string, value: string): Promise<void> =>
    ipcRenderer.invoke('hi:secrets:set', { id, value }),
  deleteSecret: (id: string): Promise<void> => ipcRenderer.invoke('hi:secrets:delete', id),
};

type AiReply = { ok: true; text: string; toolCalls: ToolCall[] } | { ok: false; error: string };
type AiModelsReply = { ok: true; models: string[] } | { ok: false; error: string };

const ai = {
  chat: (
    providerId: string,
    messages: ChatMessage[],
    requestId?: string,
    tools?: ChatTool[],
  ): Promise<AiReply> =>
    ipcRenderer.invoke('hi:ai:chat', { providerId, messages, requestId, tools }),
  /** Chat with streamed deltas. `onDelta` fires for each text fragment. */
  chatStream: (
    providerId: string,
    messages: ChatMessage[],
    requestId: string,
    onDelta: (delta: string) => void,
    tools?: ChatTool[],
  ): Promise<AiReply> => {
    const handler = (_event: unknown, payload: { requestId: string; delta: string }) => {
      if (payload.requestId === requestId) onDelta(payload.delta);
    };
    ipcRenderer.on('hi:ai:delta', handler);
    return ipcRenderer
      .invoke('hi:ai:chat-stream', { providerId, messages, requestId, tools })
      .finally(() => ipcRenderer.removeListener('hi:ai:delta', handler));
  },
  cancel: (requestId: string): Promise<void> => ipcRenderer.invoke('hi:ai:cancel', requestId),
  listModels: (providerId: string): Promise<AiModelsReply> =>
    ipcRenderer.invoke('hi:ai:list-models', { providerId }),
};

contextBridge.exposeInMainWorld('hi', {
  appInfo: (): Promise<HiAppInfo> => ipcRenderer.invoke('hi:app-info'),
  isDesktop: true as const,
  project,
  settings,
  ai,
});
