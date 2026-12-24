import { invoke } from '@tauri-apps/api/core';
import type {
  AbsEntry,
  AppPaths,
  BackupResult,
  CommandResult,
  EngineInfo,
  FileEntry,
  GitInfo,
  HistorySnapshot,
  HttpResult,
  ModelCreateResult,
  ModelInspection,
  ModelTakeoff,
  ProbeResult,
  RestoreResult,
  SidecarEngineId,
  ScultaResult,
  SyntheaResult,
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
      '# Welcome to HI Office\n\nThis document lives in the HI Office workspace.\n\n## What is here\n\n- **Documents** for Markdown and plain text work.\n- **Sheets** for CSV tables and formulas such as `=SUM(A1:A4)`.\n- **PDF** for reading and checking documents with PDF.js.\n- **Diagrams** for draw.io diagrams saved in this workspace.\n\n> HI keeps each saved version in history, so you can restore earlier work.\n',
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
    return invoke<FileEntry[]>('list_workspace_files', { workspace });
  },

  async readWorkspaceText(workspace: string, path: string): Promise<string> {
    if (!isTauri) return browserReadText(loadBrowserWs(workspace), path);
    return invoke<string>('read_workspace_text', { workspace, path });
  },

  async readWorkspaceBinary(workspace: string, path: string): Promise<string> {
    if (!isTauri) return browserReadB64(loadBrowserWs(workspace), path);
    return invoke<string>('read_workspace_binary', { workspace, path });
  },

  async writeWorkspaceText(workspace: string, path: string, content: string, snapshot = true): Promise<number> {
    if (!isTauri) return browserWrite(workspace, path, content, undefined, snapshot);
    return invoke<number>('write_workspace_text', { workspace, path, content, snapshot });
  },

  async writeWorkspaceBinary(workspace: string, path: string, dataB64: string, snapshot = true): Promise<number> {
    if (!isTauri) return browserWrite(workspace, path, undefined, dataB64, snapshot);
    return invoke<number>('write_workspace_binary', { workspace, path, dataB64, snapshot });
  },

  async createWorkspaceFolder(workspace: string, path: string): Promise<void> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      const marker = `${path}/.keep`;
      data.files[marker] = { text: '', modified: Date.now() };
      saveBrowserWs(workspace, data);
      return;
    }
    return invoke<void>('create_workspace_folder', { workspace, path });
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
    return invoke<void>('delete_workspace_entry', { workspace, path });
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
    return invoke<void>('rename_workspace_entry', { workspace, from, to });
  },

  async listWorkspaceHistory(workspace: string, path: string): Promise<HistorySnapshot[]> {
    if (!isTauri) {
      const data = loadBrowserWs(workspace);
      return (data.history[path] || []).map(({ id, modified, size }) => ({ id, modified, size }));
    }
    return invoke<HistorySnapshot[]>('list_workspace_history', { workspace, path });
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
    return invoke<void>('restore_workspace_snapshot', { workspace, path, id });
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
    return invoke<string[]>('import_into_workspace', { workspace, destDir, sourcePaths });
  },

  async exportFromWorkspace(workspace: string, path: string, destPath: string): Promise<void> {
    if (!isTauri) return;
    return invoke<void>('export_from_workspace', { workspace, path, destPath });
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
    return invoke<string>('transfer_workspace_file', { fromWorkspace, fromPath, toWorkspace, toPath: toPath ?? null });
  },

  async createBackup(destPath: string): Promise<BackupResult> {
    if (!isTauri) throw new Error('Backup archives are created in the HI desktop app.');
    return invoke<BackupResult>('create_backup', { destPath });
  },

  async restoreBackup(archivePath: string): Promise<RestoreResult> {
    if (!isTauri) throw new Error('Backup restore runs in the HI desktop app.');
    return invoke<RestoreResult>('restore_backup', { archivePath });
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
    return invoke<HttpResult>('http_request', { method, url, headers, body: body ?? null });
  },

  async gitStageAll(path: string): Promise<void> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<void>('git_stage_all', { path });
  },

  async gitCommit(path: string, message: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_commit', { path, message });
  },

  async gitDiff(path: string, staged: boolean): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_diff', { path, staged });
  },

  async gitBranches(path: string): Promise<string[]> {
    if (!isTauri) return ['preview'];
    return invoke<string[]>('git_branches', { path });
  },

  async gitCreateBranch(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_create_branch', { path, name });
  },

  async gitSwitchBranch(path: string, name: string): Promise<string> {
    if (!isTauri) throw new Error('Git actions run in the HI desktop app.');
    return invoke<string>('git_switch_branch', { path, name });
  },

  async createModel(
    workspace: string,
    kind: string,
    path: string,
    spec: Record<string, unknown>,
  ): Promise<ModelCreateResult> {
    if (!isTauri) throw new Error('Model creation uses local Python engines in the HI desktop app.');
    return invoke<ModelCreateResult>('create_model', { workspace, kind, path, spec });
  },

  async modelTakeoff(workspace: string, path: string): Promise<ModelTakeoff> {
    if (!isTauri) throw new Error('Quantity takeoff uses local Python engines in the HI desktop app.');
    return invoke<ModelTakeoff>('model_takeoff', { workspace, path });
  },

  async workspaceFilePath(workspace: string, path: string): Promise<string> {
    if (!isTauri) return path;
    return invoke<string>('workspace_file_path', { workspace, path });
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
    return invoke<AbsEntry[]>('list_abs_dir', { path });
  },

  async readAbsText(path: string): Promise<string> {
    if (!isTauri) return previewRead(path);
    return invoke<string>('read_abs_text', { path });
  },

  async writeAbsText(path: string, content: string): Promise<number> {
    if (!isTauri) {
      const overrides = previewOverrides();
      overrides[path] = content;
      localStorage.setItem('hi.preview.files', JSON.stringify(overrides));
      return Date.now();
    }
    return invoke<number>('write_abs_text', { path, content });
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
    return invoke<GitInfo>('git_info', { path });
  },

  async runCommand(cwd: string, command: string): Promise<CommandResult> {
    if (!isTauri) {
      throw new Error('Terminal commands run in the HI desktop app.');
    }
    return invoke<CommandResult>('run_command', { cwd, command });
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
        base('drawio', 'draw.io', 'jgraph/drawio', 'office', true, 'Served from the pinned draw.io submodule (dev server).'),
        base('pdfjs', 'PDF.js', 'mozilla/pdf.js', 'research', true, 'PDF rendering library (pdfjs-dist) used by Office and Research.'),
        base('monaco', 'Monaco Editor', 'microsoft/vscode', 'code', true, 'Editor component from the VS Code codebase (monaco-editor).'),
        base('synthea', 'Synthea', 'synthetichealth/synthea', 'clinical', false, 'Synthetic patient generation is available in the desktop app.', 'jar'),
        base('ifcopenshell', 'IfcOpenShell', 'IfcOpenShell/IfcOpenShell', 'architecture-drawing', false, 'Model inspection runs in the desktop app with Python.', 'python'),
        base('rhino3dm', 'rhino3dm', 'mcneel/rhino3dm', 'architecture-drawing', false, 'Model inspection runs in the desktop app with Python.', 'python'),
        base('sculta', 'Sculta', 'wrong-nebula/sculta', 'design', false, '3D modelling runs in the desktop app with the Sculta CLI.', 'binary'),
      ];
    }
    return invoke<EngineInfo[]>('detect_engines');
  },

  async probeUrl(url: string): Promise<ProbeResult> {
    if (!isTauri) {
      return { ok: false, status: 0, latencyMs: 0, error: 'Service checks run in the desktop app.' };
    }
    return invoke<ProbeResult>('probe_url', { url });
  },

  async drawioBaseUrl(): Promise<string> {
    if (!isTauri) return '/drawio';
    return invoke<string>('start_drawio_server');
  },

  async inspectModel(workspace: string, path: string): Promise<ModelInspection> {
    if (!isTauri) throw new Error('Model inspection uses local Python engines in the HI desktop app.');
    return invoke<ModelInspection>('inspect_model', { workspace, path });
  },

  async runSynthea(count: number, seed: number | null, folder: string, operationId: string): Promise<SyntheaResult> {
    if (!isTauri) throw new Error('Synthea generation runs in the HI desktop app.');
    return invoke<SyntheaResult>('run_synthea', { count, seed, folder, operationId });
  },

  async runSculta(path: string, operationId: string): Promise<ScultaResult> {
    if (!isTauri) throw new Error('Sculta 3D modelling runs in the HI desktop app.');
    return invoke<ScultaResult>('run_sculta', { path, operationId });
  },

  async cancelEngineOperation(operationId: string): Promise<boolean> {
    if (!isTauri) throw new Error('Engine process controls are available in the HI desktop app.');
    return invoke<boolean>('cancel_engine_operation', { operationId });
  },

  async launchApp(engineId: SidecarEngineId, workspace: string, path: string): Promise<void> {
    if (!isTauri) throw new Error('Starting desktop applications is available in the HI desktop app.');
    return invoke<void>('launch_app', { engineId, workspace, path });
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
    'md', 'txt', 'csv', 'tsv', 'json', 'bib', 'qmd', 'html', 'htm', 'css', 'js', 'ts', 'tsx', 'jsx', 'py', 'rs', 'toml',
    'yml', 'yaml', 'xml', 'drawio', 'svg', 'ifc', 'dxf', '3dm', 'gitignore', 'sql', 'ics', 'xml',
  ].includes(ext) || !ext;
}
