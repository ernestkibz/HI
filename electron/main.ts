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

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import * as projectStore from '../src/core/projectStore';
import type { JournalEntry } from '../src/core/documentHost';

const devServerUrl = process.env.HI_DEV_SERVER_URL;
const isDev = !app.isPackaged && !!devServerUrl;

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0b0d12',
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
}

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
