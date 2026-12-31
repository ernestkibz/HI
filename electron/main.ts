/**
 * HI desktop shell — Electron main process.
 *
 * Hardening: context isolation on, Node integration off, sandboxed renderer,
 * navigation confined to the app, new windows denied (external https links
 * open in the system browser). IPC is limited to explicit channels.
 *
 * Project file I/O lives here (main process) and is exposed to the renderer
 * through the preload bridge; the renderer never touches the filesystem.
 */

import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as projectStore from '../src/core/projectStore';
import type { JournalEntry } from '../src/core/documentHost';
import type { WorkMode } from '../src/core/hwp';
import {
  mergeSettings,
  normalizeSettings,
  type HiSettings,
  type ProviderConfig,
} from '../src/core/settings';
import {
  buildChatRequest,
  parseChatCompletion,
  parseModelList,
  providerModelsUrl,
  streamChatCompletion,
  type ChatMessage,
  type ChatTool,
} from '../src/core/aiGateway';

const devServerUrl = process.env.HI_DEV_SERVER_URL;
const isDev = !app.isPackaged && !!devServerUrl;

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0b0d12',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  // External links open in the system browser; nothing opens a new window.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Keep the window on the app itself.
  window.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith(devServerUrl) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (isDev) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return window;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Validate that a renderer-supplied project root is an absolute path string. */
function assertRoot(root: unknown): string {
  if (typeof root !== 'string' || root.length === 0 || !path.isAbsolute(root)) {
    throw new Error('Project root must be an absolute folder path');
  }
  return root;
}

function registerProjectIpc(): void {
  ipcMain.handle('hi:project:pick-create', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Choose a folder for the new HI project',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) return { ok: false, canceled: true };
    const root = picked.filePaths[0];
    try {
      const manifest = await projectStore.createProject(root, { name: path.basename(root) });
      return { ok: true, root, manifest };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle('hi:project:pick-open', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Open an HI project folder',
      properties: ['openDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) return { ok: false, canceled: true };
    const root = picked.filePaths[0];
    try {
      const manifest = await projectStore.openProject(root);
      const recovery = await projectStore.inspectRecovery(root);
      const documents = await projectStore.listDocuments(root);
      return { ok: true, root, manifest, recovery, documents };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle('hi:project:create', async (_event, payload: { root: string; input: { name: string; id?: string } }) => {
    return projectStore.createProject(assertRoot(payload.root), payload.input);
  });

  ipcMain.handle('hi:project:open', async (_event, payload: { root: string }) => {
    return projectStore.openProject(assertRoot(payload.root));
  });

  ipcMain.handle(
    'hi:project:save-document',
    async (_event, payload: { root: string; document: { id: string } & Record<string, unknown> }) => {
      await projectStore.saveDocument(assertRoot(payload.root), payload.document as never);
    },
  );

  ipcMain.handle('hi:project:load-document', async (_event, payload: { root: string; id: string }) => {
    return projectStore.loadDocument(assertRoot(payload.root), payload.id);
  });

  ipcMain.handle(
    'hi:project:append-journal',
    async (_event, payload: { root: string; documentId: string; entry: JournalEntry }) => {
      await projectStore.appendJournalEntry(
        assertRoot(payload.root),
        payload.documentId,
        payload.entry,
      );
    },
  );

  ipcMain.handle('hi:project:read-journal', async (_event, payload: { root: string; documentId: string }) => {
    return projectStore.readJournal(assertRoot(payload.root), payload.documentId);
  });

  ipcMain.handle('hi:project:recovery', async (_event, payload: { root: string }) => {
    return projectStore.inspectRecovery(assertRoot(payload.root));
  });

  ipcMain.handle('hi:project:list-documents', async (_event, payload: { root: string }) => {
    return projectStore.listDocuments(assertRoot(payload.root));
  });

  ipcMain.handle(
    'hi:project:set-work-mode',
    async (_event, payload: { root: string; mode: WorkMode }) => {
      return projectStore.setProjectWorkMode(assertRoot(payload.root), payload.mode);
    },
  );

  ipcMain.handle(
    'hi:project:save-autopilot',
    async (_event, payload: { root: string; snapshot: unknown }) => {
      await projectStore.saveAutopilotRun(assertRoot(payload.root), payload.snapshot as never);
    },
  );

  ipcMain.handle('hi:project:load-autopilot', async (_event, payload: { root: string }) => {
    return projectStore.loadAutopilotRun(assertRoot(payload.root));
  });
}

// ---------------------------------------------------------------------------
// Settings + secrets (local only, no telemetry)
// ---------------------------------------------------------------------------

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function secretsFile(): string {
  return path.join(app.getPath('userData'), 'secrets.json');
}

async function readSettings(): Promise<HiSettings> {
  try {
    const raw = await readFile(settingsFile(), 'utf8');
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return normalizeSettings(null);
  }
}

async function writeSettings(settings: HiSettings): Promise<void> {
  await mkdir(path.dirname(settingsFile()), { recursive: true });
  await writeFile(settingsFile(), JSON.stringify(settings, null, 2), 'utf8');
}

async function readSecrets(): Promise<Record<string, string>> {
  try {
    const raw = await readFile(secretsFile(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function writeSecrets(secrets: Record<string, string>): Promise<void> {
  await mkdir(path.dirname(secretsFile()), { recursive: true });
  await writeFile(secretsFile(), JSON.stringify(secrets), { encoding: 'utf8', mode: 0o600 });
}

function registerSettingsIpc(): void {
  ipcMain.handle('hi:settings:get', () => readSettings());

  ipcMain.handle('hi:settings:update', async (_event, patch: Partial<HiSettings>) => {
    const next = mergeSettings(await readSettings(), patch);
    await writeSettings(next);
    return next;
  });

  ipcMain.handle('hi:secrets:status', async (_event, ids: string[]) => {
    const secrets = await readSecrets();
    return ids.map((id) => ({ id, hasKey: Object.prototype.hasOwnProperty.call(secrets, id) }));
  });

  ipcMain.handle('hi:secrets:set', async (_event, payload: { id: string; value: string }) => {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS keychain encryption is unavailable on this machine');
    }
    if (!payload.id || typeof payload.value !== 'string' || payload.value.length === 0) {
      throw new Error('A provider id and a non-empty key are required');
    }
    const secrets = await readSecrets();
    secrets[payload.id] = safeStorage.encryptString(payload.value).toString('base64');
    await writeSecrets(secrets);
  });

  ipcMain.handle('hi:secrets:delete', async (_event, id: string) => {
    const secrets = await readSecrets();
    delete secrets[id];
    await writeSecrets(secrets);
  });
}

registerSettingsIpc();

// ---------------------------------------------------------------------------
// AI gateway (M2 seed): OpenAI-compatible chat, requests made from main so the
// API key never enters the renderer.
// ---------------------------------------------------------------------------

const inFlightAi = new Map<string, AbortController>();

type ResolvedProvider =
  | { ok: true; provider: ProviderConfig; apiKey: string | null }
  | { ok: false; error: string };

async function resolveProvider(providerId: string): Promise<ResolvedProvider> {
  const settings = await readSettings();
  const provider = settings.providers.find((item) => item.id === providerId);
  if (!provider) return { ok: false, error: 'Unknown provider' };
  if (!provider.model) return { ok: false, error: 'Provider has no model id configured' };

  let apiKey: string | null = null;
  const encrypted = (await readSecrets())[provider.id];
  if (encrypted) {
    try {
      apiKey = safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    } catch {
      return { ok: false, error: 'Could not read the saved key for this provider' };
    }
  }
  if (provider.kind === 'cloud' && !apiKey) {
    return { ok: false, error: 'This cloud provider needs an API key' };
  }
  return { ok: true, provider, apiKey };
}

function registerAiIpc(): void {
  ipcMain.handle('hi:ai:cancel', (_event, requestId: string) => {
    inFlightAi.get(requestId)?.abort();
    inFlightAi.delete(requestId);
  });

  // List the models a user-configured endpoint offers, so the user can pick
  // one for the provider instead of typing an id from memory. The bearer key
  // stays in the main process.
  ipcMain.handle('hi:ai:list-models', async (_event, payload: { providerId: string }) => {
    try {
      const resolved = await resolveProvider(payload.providerId);
      if (resolved.ok === false) return { ok: false, error: (resolved as { ok: false; error: string }).error };
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (resolved.apiKey) headers.Authorization = `Bearer ${resolved.apiKey}`;
      const response = await fetch(providerModelsUrl(resolved.provider), { headers });
      if (!response.ok) {
        return { ok: false, error: `Provider answered HTTP ${response.status}` };
      }
      return { ok: true, models: parseModelList(await response.json()) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(
    'hi:ai:chat',
    async (
      _event,
      payload: {
        providerId: string;
        messages: ChatMessage[];
        requestId?: string;
        tools?: ChatTool[];
      },
    ) => {
      const controller = new AbortController();
      if (payload.requestId) inFlightAi.set(payload.requestId, controller);
      try {
        const resolved = await resolveProvider(payload.providerId);
        if (resolved.ok === false) return { ok: false, error: (resolved as { ok: false; error: string }).error };

        const request = buildChatRequest(resolved.provider, resolved.apiKey, payload.messages, {
          tools: payload.tools,
        });
        const response = await fetch(request.url, {
          method: 'POST',
          headers: request.headers,
          body: request.body,
          signal: controller.signal,
        });
        if (!response.ok) {
          return { ok: false, error: `Provider answered HTTP ${response.status}` };
        }
        const completion = parseChatCompletion(await response.json());
        return { ok: true, text: completion.text, toolCalls: completion.toolCalls };
      } catch (error) {
        if (controller.signal.aborted) return { ok: false, error: 'Request cancelled' };
        return { ok: false, error: errorMessage(error) };
      } finally {
        if (payload.requestId) inFlightAi.delete(payload.requestId);
      }
    },
  );

  // Streaming chat: deltas are pushed to the requesting window as they arrive.
  ipcMain.handle(
    'hi:ai:chat-stream',
    async (
      event,
      payload: {
        providerId: string;
        messages: ChatMessage[];
        requestId: string;
        tools?: ChatTool[];
      },
    ) => {
      const controller = new AbortController();
      inFlightAi.set(payload.requestId, controller);
      try {
        const resolved = await resolveProvider(payload.providerId);
        if (resolved.ok === false) return { ok: false, error: (resolved as { ok: false; error: string }).error };

        const request = buildChatRequest(resolved.provider, resolved.apiKey, payload.messages, {
          stream: true,
          tools: payload.tools,
        });
        const response = await fetch(request.url, {
          method: 'POST',
          headers: request.headers,
          body: request.body,
          signal: controller.signal,
        });
        if (!response.ok) {
          return { ok: false, error: `Provider answered HTTP ${response.status}` };
        }
        const completion = await streamChatCompletion(response, (delta) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('hi:ai:delta', { requestId: payload.requestId, delta });
          }
        });
        return { ok: true, text: completion.text, toolCalls: completion.toolCalls };
      } catch (error) {
        if (controller.signal.aborted) return { ok: false, error: 'Request cancelled' };
        return { ok: false, error: errorMessage(error) };
      } finally {
        inFlightAi.delete(payload.requestId);
      }
    },
  );
}

registerAiIpc();

ipcMain.handle('hi:app-info', () => ({
  name: app.getName(),
  version: app.getVersion(),
  platform: process.platform,
  electron: process.versions.electron,
}));

registerProjectIpc();

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
