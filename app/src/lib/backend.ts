import { invoke } from '@tauri-apps/api/core';
import { CAPABILITY_MANIFEST } from './capabilityRegistry';
import type {
  AbsEntry,
  AbsReadResponse,
  AbsWriteResponse,
  AppPaths,
  AuditEntry,
  AuditVerification,
  BackupResult,
  CommandResult,
  CommandRunOptions,
  EngineCancelResponse,
  TerminalReadResponse,
  TerminalSessionInfo,
  LspReadResponse,
  LspSessionInfo,
  DapSessionInfo,
  EngineDiscoveryResponse,
  EngineInfo,
  EnginePreflightResponse,
  FileEntry,
  GitInfo,
  GitStashEntry,
  HistorySnapshot,
  HttpResult,
  PaletteExtractResponse,
  ProbeResult,
  ProfileBackupResult,
  ProfileCreated,
  ProfileRestoreResult,
  ProfileSummary,
  ProfileUnlocked,
  RestoreResult,
  VersionInfo,
  WorkspaceAckResponse,
  WorkspaceFilePathResponse,
  WorkspaceHistoryResponse,
  WorkspaceImportResponse,
  WorkspaceListResponse,
  WorkspaceReadBinaryResponse,
  WorkspaceReadTextResponse,
  WorkspaceTransferResponse,
  WorkspaceWriteResponse,
} from './types';

export const isTauri =
  typeof window !== 'undefined' && Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');

/* ------------------------------------------------------------------ */
/* Browser preview fallback (used only when the UI runs in a browser)  */
/* ------------------------------------------------------------------ */

interface BrowserFile {
  text?: string;
  b64?: string;
  modified: number;
}
interface BrowserSnapshot {
  id: string;
  modified: number;
  size: number;
  b64: string;
}
interface BrowserWs {
  seeded: boolean;
  files: Record<string, BrowserFile>;
  history: Record<string, BrowserSnapshot[]>;
}

function b64EncodeUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

function b64DecodeUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const BROWSER_SEEDS: Record<string, Record<string, string>> = {
  office: {
    'Welcome.md':
      '# Welcome to HI Office\n\nThis document lives in the HI Office workspace.\n\n## What is here\n\n- **Documents** for Markdown and plain text work.\n- **Sheets** for CSV tables and formulas such as `=SUM(A1:A4)`.\n- **PDF** files stored in this workspace (HI-owned viewer planned).\n- **Diagrams** stored in this workspace (HI-owned diagram engine planned).\n\n> HI keeps each saved version in history, so you can restore earlier work.\n',
    'Budget.csv': 'Item,Units,Unit cost,Total\nPaper reams,12,4.5,=B2*C2\nInk cartridges,3,28,=B3*C3\nFolders,40,0.8,=B4*C4\nTotal,,,=SUM(D2:D4)\n',
  },
  research: {
    'references.bib':
      '@article{smith2024,\n  author = {Smith, Jane and Okafor, Chidi},\n  title = {Open Research Workflows in Local Environments},\n  journal = {Journal of Reproducible Methods},\n  year = {2024},\n  volume = {12},\n  pages = {45--67},\n  doi = {10.1000/jrm.2024.12}\n}\n\n@book{lee2022,\n  author = {Lee, Amara},\n  title = {Evidence and Archives},\n  publisher = {Cedar Press},\n  year = {2022}\n}\n',
    'notes/Literature review.md':
      '# Literature review\n\n## Scope\n\nLocal-first research tools and reproducible writing.\n\n## Notes\n\n- Smith and Okafor (2024) describe offline-first workflows.\n- Lee (2022) covers evidence archives.\n',
  },
  design: {
    'Study palette.svg':
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300">\n  <rect width="480" height="300" fill="#f6efe2"/>\n  <rect x="36" y="40" width="408" height="150" rx="18" fill="#2f4a43"/>\n  <circle cx="120" cy="115" r="46" fill="#d9a25f"/>\n  <rect x="200" y="80" width="200" height="18" rx="9" fill="#f4ead9"/>\n  <rect x="200" y="112" width="140" height="14" rx="7" fill="#cfc2ad"/>\n  <text x="36" y="240" font-family="Georgia, serif" font-size="24" fill="#2f2a22">HI Folio study</text>\n  <text x="36" y="268" font-family="Segoe UI, sans-serif" font-size="14" fill="#7a7264">Morning · Afternoon · Evening · Night</text>\n</svg>\n',
  },
  clinical: {},
  'architecture-drawing': {},
  'shared-infrastructure': {
    'services.json':
      '[\n  { "id": "nextcloud", "name": "Nextcloud", "project": "Nextcloud", "url": "http://localhost:8080", "note": "Files, calendars, contacts and collaboration." },\n  { "id": "keycloak", "name": "Keycloak", "project": "Keycloak", "url": "http://localhost:8090", "note": "Accounts, roles and single sign-on." },\n  { "id": "node-red", "name": "Node-RED", "project": "Node-RED", "url": "http://localhost:1880", "note": "Workflow automation and integrations." },\n  { "id": "syncthing", "name": "Syncthing", "project": "Syncthing", "url": "http://localhost:8384", "note": "Device-to-device sync." },\n  { "id": "orthanc", "name": "Orthanc", "project": "Orthanc", "url": "http://localhost:8042", "note": "Medical imaging and DICOM." },\n  { "id": "gitea", "name": "Gitea", "project": "Gitea", "url": "http://localhost:3000", "note": "Repositories, issues and review." },\n  { "id": "onlyoffice", "name": "ONLYOFFICE DocumentServer", "project": "ONLYOFFICE", "url": "http://localhost:8000", "note": "Collaborative document editing." },\n  { "id": "grist", "name": "Grist", "project": "Grist", "url": "http://localhost:8484", "note": "Relational spreadsheets and reporting." }\n]\n',
  },
};

function loadBrowserWs(ws: string): BrowserWs {
  const key = `hi.browser.ws.${ws}`;
  let data: BrowserWs | null = null;
  try {
    data = JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    data = null;
  }
  if (!data) data = { seeded: false, files: {}, history: {} };
  if (!data.seeded) {
    data.seeded = true;
    const seeds = BROWSER_SEEDS[ws] || {};
    for (const [path, text] of Object.entries(seeds)) {
      data.files[path] = { text, modified: Date.now() };
    }
    saveBrowserWs(ws, data);
  }
  return data;
}

function saveBrowserWs(ws: string, data: BrowserWs) {
  try {
    localStorage.setItem(`hi.browser.ws.${ws}`, JSON.stringify(data));
  } catch {
    // Storage can be full; the preview still works for the current session
    // only through this in-memory object, but we cannot recover here.
  }
}

function browserEntries(wsData: BrowserWs): FileEntry[] {
  const dirs = new Set<string>();
  for (const path of Object.keys(wsData.files)) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) dirs.add(parts.slice(0, i).join('/'));
  }
  const entries: FileEntry[] = [];
  for (const dir of dirs) {
    entries.push({
      path: dir,
      name: dir.split('/').pop() || dir,
      isDir: true,
      size: 0,
      modified: 0,
    });
  }
  for (const [path, file] of Object.entries(wsData.files)) {
    entries.push({
      path,
      name: path.split('/').pop() || path,
      isDir: false,
      size: file.b64 ? Math.floor((file.b64.length * 3) / 4) : (file.text || '').length,
      modified: file.modified,
    });
  }
  entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.path.localeCompare(b.path));
  return entries;
}

function browserReadText(wsData: BrowserWs, path: string): string {
  const file = wsData.files[path];
  if (!file) throw new Error(`File not found: ${path}`);
  if (file.text !== undefined) return file.text;
  if (file.b64 !== undefined) return b64DecodeUtf8(file.b64);
  return '';
}

function browserReadB64(wsData: BrowserWs, path: string): string {
  const file = wsData.files[path];
  if (!file) throw new Error(`File not found: ${path}`);
  if (file.b64 !== undefined) return file.b64;
  return b64EncodeUtf8(file.text || '');
}

function browserWrite(ws: string, path: string, text: string | undefined, b64: string | undefined, snapshot: boolean) {
  const data = loadBrowserWs(ws);
  const existing = data.files[path];
  if (snapshot && existing) {
    const list = data.history[path] || [];
    list.unshift({
      id: String(Date.now()),
      modified: existing.modified,
      size: existing.b64 ? existing.b64.length : (existing.text || '').length,
      b64: browserReadB64(data, path),
    });
    data.history[path] = list.slice(0, 30);
  }
  data.files[path] = { text, b64, modified: Date.now() };
  // Create parent folders implicitly; entries derive them from paths.
  const folders = path.split('/').slice(0, -1);
  for (let i = 1; i <= folders.length; i += 1) {
    const dir = folders.slice(0, i).join('/');
    if (!Object.values(data.files).some((f) => f.text?.startsWith(`__dir__:${dir}`))) {
      // No explicit folder markers are needed: browserEntries derives them.
    }
  }
  saveBrowserWs(ws, data);
  return Date.now();
}

const PREVIEW_FILES: Record<string, string> = {
  '/preview/README.md': '# Preview project\n\nThis is a sample project shown in browser preview mode.\nOpen a real folder in the HI desktop app.\n',
  '/preview/src/main.ts':
    'interface Task {\n  title: string;\n  done: boolean;\n}\n\nexport function summarize(tasks: Task[]): string {\n  const open = tasks.filter((task) => !task.done).length;\n  return `${open} of ${tasks.length} tasks are still open`;\n}\n',
  '/preview/src/model.py':
    'def normalise(text: str) -> str:\n    """Collapse whitespace in a label."""\n    return " ".join(text.split())\n',
};

function previewOverrides(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem('hi.preview.files') || '{}');
  } catch {
    return {};
  }
}

function previewRead(path: string): string {
  const overrides = previewOverrides();
  if (path in overrides) return overrides[path];
  if (path in PREVIEW_FILES) return PREVIEW_FILES[path];
  throw new Error(`Preview file not found: ${path}`);
}

/* ------------------------------------------------------------------ */
/* Public backend API                                                 */
/* ------------------------------------------------------------------ */

async function pickFilesNative(): Promise<string[]> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const result = await dialog.open({ multiple: true, title: 'Import files' });
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

async function pickDirectoryNative(): Promise<string | null> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const result = await dialog.open({ directory: true, multiple: false, title: 'Open folder' });
  if (!result) return null;
  return Array.isArray(result) ? result[0] : (result as string);
}

async function pickArchiveNative(): Promise<string | null> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const result = await dialog.open({
    multiple: false,
    title: 'Choose an HI backup',
    filters: [{ name: 'HI backup archive', extensions: ['zip'] }],
  });
  if (!result) return null;
  return Array.isArray(result) ? result[0] : (result as string);
}

async function saveFileNative(defaultPath: string): Promise<string | null> {
  const dialog = await import('@tauri-apps/plugin-dialog');
  const result = await dialog.save({ defaultPath, title: 'Export file' });
  return result || null;
}

export const backend = {
  isDesktop: isTauri,

  async appPaths(): Promise<AppPaths> {
    if (!isTauri) {
      return { dataDir: 'browser-local-storage', repoRoot: '.', platform: 'browser', desktop: false };
    }
    return invoke<AppPaths>('app_paths');
  },

  async listWorkspaceFiles(workspace: string): Promise<FileEntry[]> {
    if (!isTauri) return browserEntries(loadBrowserWs(workspace));
    const response = await invoke<WorkspaceListResponse>('list_workspace_files', { request: { workspace } });
    return response.entries;
  },

  async readWorkspaceText(workspace: string, path: string): Promise<string> {
    if (!isTauri) return browserReadText(loadBrowserWs(workspace), path);
    const response = await invoke<WorkspaceReadTextResponse>('read_workspace_text', { request: { workspace, path } });
    return response.content;
  },

  async readWorkspaceBinary(workspace: string, path: string): Promise<string> {
    if (!isTauri) return browserReadB64(loadBrowserWs(workspace), path);
    const response = await invoke<WorkspaceReadBinaryResponse>('read_workspace_binary', { request: { workspace, path } });
    return response.dataB64;
  },

  /** DS-14: quantise an image palette in the HI Rust engine (desktop only). */
  async extractImagePalette(workspace: string, path: string, swatches = 8): Promise<PaletteExtractResponse> {
    return invoke<PaletteExtractResponse>('extract_image_palette', {
      request: { workspace, path, swatches },
    });
  },

  async writeWorkspaceText(workspace: string, path: string, content: string, snapshot = true): Promise<number> {
    if (!isTauri) return browserWrite(workspace, path, content, undefined, snapshot);
    const response = await invoke<WorkspaceWriteResponse>('write_workspace_text', {
      request: { workspace, path, content, snapshot },
    });
    return response.modified;
  },

  async writeWorkspaceBinary(workspace: string, path: string, dataB64: string, snapshot = true): Promise<number> {
    if (!isTauri) return browserWrite(workspace, path, undefined, dataB64, snapshot);
    const response = await invoke<WorkspaceWriteResponse>('write_workspace_binary', {
      request: { workspace, path, dataB64, snapshot },
    });
    return response.modified;
  },

  async createWorkspaceFolder(workspace: string, path: string): Promise<void> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      const marker = `${path}/.keep`;
      data.files[marker] = { text: '', modified: Date.now() };
      saveBrowserWs(workspace, data);
      return;
    }
    await invoke<WorkspaceAckResponse>('create_workspace_folder', { request: { workspace, path } });
  },

  async deleteWorkspaceEntry(workspace: string, path: string): Promise<void> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      for (const key of Object.keys(data.files)) {
        if (key === path || key.startsWith(`${path}/`)) delete data.files[key];
      }
      saveBrowserWs(workspace, data);
      return;
    }
    await invoke<WorkspaceAckResponse>('delete_workspace_entry', { request: { workspace, path } });
  },

  async renameWorkspaceEntry(workspace: string, from: string, to: string): Promise<void> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      for (const key of Object.keys(data.files)) {
        if (key === from) {
          data.files[to] = data.files[key];
          delete data.files[key];
        } else if (key.startsWith(`${from}/`)) {
          data.files[`${to}${key.slice(from.length)}`] = data.files[key];
          delete data.files[key];
        }
      }
      saveBrowserWs(workspace, data);
      return;
    }
    await invoke<WorkspaceAckResponse>('rename_workspace_entry', { request: { workspace, from, to } });
  },

  async listWorkspaceHistory(workspace: string, path: string): Promise<HistorySnapshot[]> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      return (data.history[path] || []).map(({ id, modified, size }) => ({ id, modified, size }));
    }
    const response = await invoke<WorkspaceHistoryResponse>('list_workspace_history', { request: { workspace, path } });
    return response.snapshots;
  },

  async restoreWorkspaceSnapshot(workspace: string, path: string, id: string): Promise<void> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      const snap = (data.history[path] || []).find((item) => item.id === id);
      if (!snap) throw new Error('Snapshot not found.');
      const current = data.files[path];
      if (current) browserWrite(workspace, path, undefined, browserReadB64(data, path), true);
      const text = b64DecodeUtf8(snap.b64);
      browserWrite(workspace, path, text, undefined, false);
      return;
    }
    await invoke<WorkspaceAckResponse>('restore_workspace_snapshot', { request: { workspace, path, id } });
  },

  async pickFiles(): Promise<string[]> {
    if (!isTauri) return [];
    return pickFilesNative();
  },

  async pickDirectory(): Promise<string | null> {
    if (!isTauri) return null;
    return pickDirectoryNative();
  },

  async importIntoWorkspace(workspace: string, destDir: string, sourcePaths: string[]): Promise<string[]> {
    if (!isTauri) return [];
    const response = await invoke<WorkspaceImportResponse>('import_into_workspace', {
      request: { workspace, destDir, sourcePaths },
    });
    return response.imported;
  },

  async exportFromWorkspace(workspace: string, path: string, destPath: string): Promise<void> {
    if (!isTauri) return;
    await invoke<WorkspaceAckResponse>('export_from_workspace', { request: { workspace, path, destPath } });
  },

  async saveDialog(defaultPath: string): Promise<string | null> {
    if (!isTauri) return null;
    return saveFileNative(defaultPath);
  },

  async pickArchive(): Promise<string | null> {
    if (!isTauri) return null;
    return pickArchiveNative();
  },

  async transferWorkspaceFile(
    fromWorkspace: string,
    fromPath: string,
    toWorkspace: string,
    toPath?: string,
  ): Promise<string> {
    if (!isTauri) {
      const source = loadBrowserWs(fromWorkspace);
      const file = source.files[fromPath];
      if (!file) throw new Error(`File not found: ${fromPath}`);
      const data = loadBrowserWs(toWorkspace);
      let name = toPath || fromPath.split('/').pop() || fromPath;
      if (data.files[name]) {
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let i = 2;
        while (data.files[`${stem}-${i}${ext}`]) i += 1;
        name = `${stem}-${i}${ext}`;
      }
      data.files[name] = { ...file, modified: Date.now() };
      saveBrowserWs(toWorkspace, data);
      return name;
    }
    const response = await invoke<WorkspaceTransferResponse>('transfer_workspace_file', {
      request: { fromWorkspace, fromPath, toWorkspace, toPath: toPath ?? null },
    });
    return response.path;
  },

  async createBackup(destPath: string): Promise<BackupResult> {
    if (!isTauri) throw new Error('Backup archives are created in the HI desktop app.');
    return invoke<BackupResult>('create_backup', { request: { destPath } });
  },

  async restoreBackup(archivePath: string): Promise<RestoreResult> {
    if (!isTauri) throw new Error('Backup restore runs in the HI desktop app.');
    return invoke<RestoreResult>('restore_backup', { request: { archivePath } });
  },

  async httpRequest(
    method: string,
    url: string,
    headers: { name: string; value: string }[],
    body?: string,
  ): Promise<HttpResult> {
    if (!isTauri) {
      const started = performance.now();
      const response = await fetch(url, {
        method,
        headers: Object.fromEntries(headers.map((h) => [h.name, h.value])),
        body: ['GET', 'HEAD'].includes(method.toUpperCase()) ? undefined : body,
      });
      const text = await response.text();
      return {
        status: response.status,
        headers: Array.from(response.headers.entries()).map(([name, value]) => ({ name, value })),
        body: text.slice(0, 2_000_000),
        truncated: text.length > 2_000_000,
        durationMs: Math.round(performance.now() - started),
      };
    }
    return invoke<HttpResult>('http_request', { request: { method, url, headers, body: body ?? null } });
  },

  async httpRequestBinary(
    method: string,
    url: string,
    headers: { name: string; value: string }[],
    bodyBase64: string,
  ): Promise<HttpResult> {
    if (!isTauri) {
      const started = performance.now();
      const binary = atob(bodyBase64);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const response = await fetch(url, {
        method,
        headers: Object.fromEntries(headers.map((h) => [h.name, h.value])),
        body: bytes,
      });
      const text = await response.text();
      return {
        status: response.status,
        headers: Array.from(response.headers.entries()).map(([name, value]) => ({ name, value })),
        body: text.slice(0, 2_000_000),
        truncated: text.length > 2_000_000,
        durationMs: Math.round(performance.now() - started),
      };
    }
    return invoke<HttpResult>('http_request', {
      request: { method, url, headers, body: null, bodyBase64 },
    });
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!isTauri) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    await invoke('open_external_url', { url });
  },

  async gitStageAll(path: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_stage_all', { request: { path } });
  },

  async gitCommit(path: string, message: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_commit', { request: { path, message } });
  },

  async gitDiff(path: string, staged: boolean): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_diff', { request: { path, staged } });
  },

  async gitBranches(path: string): Promise<string[]> {
    if (!isTauri) return ['preview'];
    return invoke<string[]>('git_branches', { request: { path } });
  },

  async gitApplyPatch(path: string, patch: string, reverse: boolean): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_apply_patch', { request: { path, patch, reverse } });
  },

  async gitStashPush(path: string, message: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_stash_push', { request: { path, message } });
  },

  async gitStashList(path: string): Promise<GitStashEntry[]> {
    if (!isTauri) return [];
    return invoke<GitStashEntry[]>('git_stash_list', { request: { path } });
  },

  async gitStashApply(path: string, reference: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_stash_apply', { request: { path, reference } });
  },

  async gitStashPop(path: string, reference: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_stash_pop', { request: { path, reference } });
  },

  async gitStashDrop(path: string, reference: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_stash_drop', { request: { path, reference } });
  },

  async gitMerge(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_merge', { request: { path, name } });
  },

  async gitRebase(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_rebase', { request: { path, name } });
  },

  async gitMergeAbort(path: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_merge_abort', { request: { path } });
  },

  async gitRebaseAbort(path: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    await invoke<WorkspaceAckResponse>('git_rebase_abort', { request: { path } });
  },

  async gitCreateBranch(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_create_branch', { request: { path, name } });
  },

  async gitSwitchBranch(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_switch_branch', { request: { path, name } });
  },

  async workspaceFilePath(workspace: string, path: string): Promise<string> {
    if (!isTauri) return path;
    const response = await invoke<WorkspaceFilePathResponse>('workspace_file_path', { request: { workspace, path } });
    return response.path;
  },

  async listAbsDir(path: string): Promise<AbsEntry[]> {
    if (!isTauri) {
      const base = '/preview';
      if (path === base) {
        return [
          { path: '/preview/src', name: 'src', isDir: true, size: 0, modified: 0 },
          { path: '/preview/README.md', name: 'README.md', isDir: false, size: 120, modified: 0 },
        ];
      }
      if (path === '/preview/src') {
        return [
          { path: '/preview/src/main.ts', name: 'main.ts', isDir: false, size: 260, modified: 0 },
          { path: '/preview/src/model.py', name: 'model.py', isDir: false, size: 120, modified: 0 },
        ];
      }
      return [];
    }
    return invoke<AbsEntry[]>('list_abs_dir', { request: { path } });
  },

  async readAbsText(path: string): Promise<string> {
    if (!isTauri) return previewRead(path);
    const response = await invoke<AbsReadResponse>('read_abs_text', { request: { path } });
    return response.content;
  },

  async writeAbsText(path: string, content: string): Promise<number> {
    if (!isTauri) {
      const overrides = previewOverrides();
      overrides[path] = content;
      localStorage.setItem('hi.preview.files', JSON.stringify(overrides));
      return Date.now();
    }
    const response = await invoke<AbsWriteResponse>('write_abs_text', { request: { path, content } });
    return response.modified;
  },

  async gitInfo(path: string): Promise<GitInfo> {
    if (!isTauri) {
      return {
        isRepo: true,
        branch: 'preview',
        changes: [{ status: 'M', path: 'src/main.ts' }],
        commits: [{ hash: 'preview', subject: 'Preview repository (desktop app reads real Git data)', date: 'today' }],
      };
    }
    return invoke<GitInfo>('git_info', { request: { path } });
  },

  async runCommand(cwd: string, command: string, options?: CommandRunOptions): Promise<CommandResult> {
    if (!isTauri) {
      throw new Error('Terminal commands are unavailable in the browser preview.');
    }
    return invoke<CommandResult>('run_command', {
      request: {
        cwd,
        command,
        timeoutMs: options?.timeoutMs ?? null,
        operationId: options?.operationId ?? null,
      },
    });
  },

  async cancelOperation(operationId: string): Promise<boolean> {
    if (!isTauri) {
      throw new Error('Command cancellation is unavailable in the browser preview.');
    }
    const response = await invoke<EngineCancelResponse>('cancel_operation', { request: { operationId } });
    return response.requested;
  },

  /* Terminal sessions (S7 CD-6). Each session is a live shell process. */
  async terminalOpen(cwd: string | null, shell: string): Promise<TerminalSessionInfo> {
    if (!isTauri) throw new Error('Terminal sessions run in the HI desktop app.');
    return invoke<TerminalSessionInfo>('terminal_open', { request: { cwd, shell } });
  },

  /* Language Server Protocol sessions (S8 CD-3). */
  async lspOpen(cwd: string, command: string, args: string[]): Promise<LspSessionInfo> {
    if (!isTauri) throw new Error('Language servers run in the HI desktop app.');
    return invoke<LspSessionInfo>('lsp_open', { request: { cwd, command, args } });
  },

  async lspWrite(id: string, message: string): Promise<void> {
    if (!isTauri) throw new Error('Language servers run in the HI desktop app.');
    await invoke<void>('lsp_write', { request: { id, message } });
  },

  async lspRead(id: string): Promise<LspReadResponse> {
    if (!isTauri) throw new Error('Language servers run in the HI desktop app.');
    return invoke<LspReadResponse>('lsp_read', { request: { id } });
  },

  async lspClose(id: string): Promise<void> {
    if (!isTauri) throw new Error('Language servers run in the HI desktop app.');
    await invoke<void>('lsp_close', { request: { id } });
  },

  /* Debug Adapter Protocol sessions (S8 CD-8). */
  async dapOpen(cwd: string, command: string, args: string[]): Promise<DapSessionInfo> {
    if (!isTauri) throw new Error('Debug adapters run in the HI desktop app.');
    return invoke<DapSessionInfo>('dap_open', { request: { cwd, command, args } });
  },

  async dapWrite(id: string, message: string): Promise<void> {
    if (!isTauri) throw new Error('Debug adapters run in the HI desktop app.');
    await invoke<void>('dap_write', { request: { id, message } });
  },

  async dapRead(id: string): Promise<LspReadResponse> {
    if (!isTauri) throw new Error('Debug adapters run in the HI desktop app.');
    return invoke<LspReadResponse>('dap_read', { request: { id } });
  },

  async dapClose(id: string): Promise<void> {
    if (!isTauri) throw new Error('Debug adapters run in the HI desktop app.');
    await invoke<void>('dap_close', { request: { id } });
  },

  async terminalWrite(id: string, data: string): Promise<void> {
    if (!isTauri) throw new Error('Terminal sessions run in the HI desktop app.');
    await invoke<void>('terminal_write', { request: { id, data } });
  },

  async terminalRead(id: string): Promise<TerminalReadResponse> {
    if (!isTauri) throw new Error('Terminal sessions run in the HI desktop app.');
    return invoke<TerminalReadResponse>('terminal_read', { request: { id } });
  },

  async terminalClose(id: string): Promise<void> {
    if (!isTauri) throw new Error('Terminal sessions run in the HI desktop app.');
    await invoke<void>('terminal_close', { request: { id } });
  },

  async enginePreflight(engineId: string, capability?: string): Promise<EnginePreflightResponse> {
    if (!isTauri) {
      const error = new Error(`Engine '${engineId}' is not available in the browser preview.`) as Error & {
        code: string;
        operation: string;
        retryable: boolean;
      };
      error.code = 'missing-capability';
      error.operation = 'engine.preflight';
      error.retryable = false;
      throw error;
    }
    return invoke<EnginePreflightResponse>('engine_preflight', {
      request: { engineId, capability: capability ?? null },
    });
  },

  async versionInfo(): Promise<VersionInfo> {
    if (!isTauri) {
      return {
        product: 'Human Intelligence',
        appVersion: CAPABILITY_MANIFEST.productVersion,
        contractsVersion: CAPABILITY_MANIFEST.contractsVersion,
        platform: 'browser',
        capabilities: CAPABILITY_MANIFEST,
      };
    }
    return invoke<VersionInfo>('version_info');
  },

  async detectEngines(): Promise<EngineInfo[]> {
    if (!isTauri) {
      const base = (id: string, name: string, project: string, workspace: string, available: boolean, detail: string, kind = 'bundled'): EngineInfo => ({
        id,
        name,
        project,
        workspace,
        kind,
        available,
        version: '',
        command: available ? 'bundled' : '',
        detail,
      });
      return [
        base('dotnet', '.NET SDK', 'dotnet/sdk', 'code', false, 'Install the .NET SDK for C# builds.', 'binary'),
      ];
    }
    const response = await invoke<EngineDiscoveryResponse>('detect_engines');
    return response.engines;
  },

  async probeUrl(url: string): Promise<ProbeResult> {
    if (!isTauri) {
      return { ok: false, status: 0, latencyMs: 0, error: 'Service checks run in the desktop app.' };
    }
    return invoke<ProbeResult>('probe_url', { request: { url } });
  },

  /* ------------------------- S2 profile vault ------------------------- */

  async profileList(): Promise<ProfileSummary[]> {
    if (!isTauri) return [];
    const response = await invoke<{ profiles: ProfileSummary[] }>('profile_list');
    return response.profiles;
  },

  async profileCreate(profileId: string, displayName: string, password: string): Promise<ProfileCreated> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<ProfileCreated>('profile_create', { request: { profileId, displayName, password } });
  },

  async profileUnlock(profileId: string, password: string): Promise<ProfileUnlocked> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<ProfileUnlocked>('profile_unlock', { request: { profileId, password } });
  },

  async profileUnlockRecovery(profileId: string, recoveryKey: string): Promise<ProfileUnlocked> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<ProfileUnlocked>('profile_unlock_recovery', { request: { profileId, recoveryKey } });
  },

  async profileResetPassword(profileId: string, recoveryKey: string, newPassword: string): Promise<void> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    await invoke<WorkspaceAckResponse>('profile_reset_password', {
      request: { profileId, recoveryKey, newPassword },
    });
  },

  async profileLock(profileId: string): Promise<void> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    await invoke<WorkspaceAckResponse>('profile_lock', { request: { profileId } });
  },

  async vaultWriteFile(profileId: string, path: string, dataB64: string): Promise<number> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    const response = await invoke<{ bytes: number }>('vault_write_file', {
      request: { profileId, path, dataB64 },
    });
    return response.bytes;
  },

  async vaultReadFile(profileId: string, path: string): Promise<string> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    const response = await invoke<{ dataB64: string }>('vault_read_file', { request: { profileId, path } });
    return response.dataB64;
  },

  async vaultListFiles(profileId: string): Promise<string[]> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    const response = await invoke<{ files: string[] }>('vault_list_files', { request: { profileId } });
    return response.files;
  },

  async vaultDeleteFile(profileId: string, path: string): Promise<void> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    await invoke<WorkspaceAckResponse>('vault_delete_file', { request: { profileId, path } });
  },

  async vaultAppendAudit(profileId: string, event: string, detail: string): Promise<AuditEntry> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<AuditEntry>('vault_append_audit', { request: { profileId, event, detail } });
  },

  async vaultVerifyAudit(profileId: string): Promise<AuditVerification> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<AuditVerification>('vault_verify_audit', { request: { profileId } });
  },

  async profileBackup(profileId: string, destPath: string): Promise<ProfileBackupResult> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<ProfileBackupResult>('profile_backup', { request: { profileId, destPath } });
  },

  async profileRestoreBackup(archivePath: string): Promise<ProfileRestoreResult> {
    if (!isTauri) throw new Error('Profiles are unavailable in the browser preview.');
    return invoke<ProfileRestoreResult>('profile_restore_backup', { request: { archivePath } });
  },
};

export function fileBaseName(path: string): string {
  return path.split('/').pop() || path;
}

export function fileExt(path: string): string {
  const name = fileBaseName(path);
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function isTextFile(path: string): boolean {
  const ext = fileExt(path);
  return [
    'md', 'txt', 'csv', 'tsv', 'json', 'bib', 'html', 'htm', 'css', 'js', 'ts', 'tsx', 'jsx', 'py', 'rs', 'toml',
    'yml', 'yaml', 'xml', 'drawio', 'svg', 'ifc', 'dxf', '3dm', 'gitignore', 'sql', 'ics', 'xml',
  ].includes(ext) || !ext;
}
