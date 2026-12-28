import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { backend, isTextFile } from './backend';
import { engineAdapter, workspaceStore } from './platform';
import { WORKSPACES, type AppPaths, type EngineDescriptor, type FileEntry, type ThemeId, type VersionInfo, type WorkspaceId } from './types';

export interface Prefs {
  theme: ThemeId;
  fontSize: number;
  showStatusBar: boolean;
  autoSave: boolean;
  trainingNoticeAccepted: boolean;
}

export interface Notification {
  id: string;
  kind: 'info' | 'success' | 'error';
  title: string;
  message?: string;
}

export interface RecentFile {
  workspace: WorkspaceId;
  path: string;
  name: string;
  at: number;
}

export interface OpenRequest {
  workspace: WorkspaceId;
  path?: string;
  tool?: string;
  nonce: number;
}

export interface SearchHit {
  path: string;
  name: string;
  line: number;
  snippet: string;
}

export type OverlayName = 'palette' | 'help' | 'settings' | 'engines' | 'services' | null;

export interface GlobalSearchHit extends SearchHit {
  workspace: WorkspaceId;
}

interface AppState {
  workspace: WorkspaceId;
  prefs: Prefs;
  notifications: Notification[];
  recent: RecentFile[];
  engines: EngineDescriptor[];
  enginesLoading: boolean;
  versionInfo: VersionInfo | null;
  paths: AppPaths | null;
  filesByWorkspace: Partial<Record<string, FileEntry[]>>;
  openRequest: OpenRequest | null;
  overlay: OverlayName;
}

interface AppContextValue extends AppState {
  setWorkspace: (id: WorkspaceId) => void;
  updatePrefs: (patch: Partial<Prefs>) => void;
  setTheme: (theme: ThemeId) => void;
  notify: (kind: Notification['kind'], title: string, message?: string) => void;
  dismissNotification: (id: string) => void;
  refreshEngines: () => Promise<void>;
  openOverlay: (overlay: OverlayName) => void;
  openFile: (workspace: WorkspaceId, path?: string, tool?: string) => void;
  consumeOpenRequest: () => void;
  refreshWorkspaceFiles: (workspace: string) => Promise<FileEntry[]>;
  setWorkspaceFiles: (workspace: string, files: FileEntry[]) => void;
  searchWorkspace: (workspace: string, query: string) => Promise<SearchHit[]>;
  searchAllWorkspaces: (query: string) => Promise<GlobalSearchHit[]>;
  addRecent: (workspace: WorkspaceId, path: string) => void;
}

const DEFAULT_PREFS: Prefs = {
  theme: 'obsidian',
  fontSize: 14,
  showStatusBar: true,
  autoSave: true,
  trainingNoticeAccepted: false,
};

const AppContext = createContext<AppContextValue | null>(null);

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

let notificationSeq = 0;

export function AppProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspaceState] = useState<WorkspaceId>('home');
  const [prefs, setPrefs] = useState<Prefs>(() => loadStored('hi.prefs.v1', DEFAULT_PREFS));
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [recent, setRecent] = useState<RecentFile[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('hi.recent.v1') || '[]');
    } catch {
      return [];
    }
  });
  const [engines, setEngines] = useState<EngineDescriptor[]>([]);
  const [enginesLoading, setEnginesLoading] = useState(true);
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [filesByWorkspace, setFilesByWorkspace] = useState<Partial<Record<string, FileEntry[]>>>({});
  const [openRequest, setOpenRequest] = useState<OpenRequest | null>(null);
  const [overlay, setOverlay] = useState<OverlayName>(null);
  const timers = useRef<Record<string, number>>({});

  // Apply theme and typography to the document root.
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.setProperty('--editor-font-size', `${prefs.fontSize}px`);
    try {
      localStorage.setItem('hi.prefs.v1', JSON.stringify(prefs));
    } catch {
      /* ignore quota errors */
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem('hi.recent.v1', JSON.stringify(recent.slice(0, 12)));
    } catch {
      /* ignore */
    }
  }, [recent]);

  const refreshEngines = useCallback(async () => {
    setEnginesLoading(true);
    try {
      const list = await engineAdapter.discover();
      setEngines(list);
      try {
        setVersionInfo(await engineAdapter.versionInfo());
      } catch {
        setVersionInfo(null);
      }
    } catch (err) {
      setEngines([]);
      setNotifications((list) => [
        ...list,
        {
          id: `n-${++notificationSeq}`,
          kind: 'error',
          title: 'Engine detection failed',
          message: String(err),
        },
      ]);
    } finally {
      setEnginesLoading(false);
    }
  }, []);

  useEffect(() => {
    backend.appPaths().then(setPaths).catch(() => setPaths(null));
    refreshEngines();
    // Initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const notify = useCallback((kind: Notification['kind'], title: string, message?: string) => {
    const id = `n-${++notificationSeq}`;
    setNotifications((list) => [...list.slice(-3), { id, kind, title, message }]);
    window.setTimeout(() => {
      setNotifications((list) => list.filter((item) => item.id !== id));
      delete timers.current[id];
    }, kind === 'error' ? 7000 : 4000);
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((list) => list.filter((item) => item.id !== id));
  }, []);

  const updatePrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((current) => ({ ...current, ...patch }));
  }, []);

  const setTheme = useCallback((theme: ThemeId) => {
    setPrefs((current) => ({ ...current, theme }));
  }, []);

  const addRecent = useCallback((ws: WorkspaceId, path: string) => {
    const name = path.split('/').pop() || path;
    setRecent((list) => {
      const filtered = list.filter((item) => !(item.workspace === ws && item.path === path));
      return [{ workspace: ws, path, name, at: Date.now() }, ...filtered].slice(0, 12);
    });
  }, []);

  const setWorkspace = useCallback((id: WorkspaceId) => {
    setWorkspaceState(id);
    setOverlay(null);
  }, []);

  const openFile = useCallback(
    (ws: WorkspaceId, path?: string, tool?: string) => {
      if (path) addRecent(ws, path);
      setWorkspaceState(ws);
      setOpenRequest({ workspace: ws, path, tool, nonce: Date.now() });
      setOverlay(null);
    },
    [addRecent],
  );

  const consumeOpenRequest = useCallback(() => setOpenRequest(null), []);

  const openOverlay = useCallback((next: OverlayName) => setOverlay(next), []);

  const refreshWorkspaceFiles = useCallback(async (ws: string): Promise<FileEntry[]> => {
    const files = await workspaceStore.list(ws);
    setFilesByWorkspace((current) => ({ ...current, [ws]: files }));
    return files;
  }, []);

  const setWorkspaceFiles = useCallback((ws: string, files: FileEntry[]) => {
    setFilesByWorkspace((current) => ({ ...current, [ws]: files }));
  }, []);

  const searchWorkspace = useCallback(async (ws: string, query: string): Promise<SearchHit[]> => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 2) return [];
    const files = (await workspaceStore.list(ws)).filter((f) => !f.isDir && isTextFile(f.path) && f.size < 800_000);
    const hits: SearchHit[] = [];
    for (const file of files.slice(0, 120)) {
      if (hits.length >= 40) break;
      let text = '';
      try {
        text = await workspaceStore.readText(ws, file.path);
      } catch {
        continue;
      }
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (line.toLowerCase().includes(trimmed)) {
          hits.push({
            path: file.path,
            name: file.name,
            line: i + 1,
            snippet: line.trim().slice(0, 140),
          });
          if (hits.length >= 40) break;
        }
      }
    }
    return hits;
  }, []);

  const searchAllWorkspaces = useCallback(async (query: string): Promise<GlobalSearchHit[]> => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 2) return [];
    const all: GlobalSearchHit[] = [];
    for (const ws of WORKSPACES) {
      let files: FileEntry[] = [];
      try {
        files = (await workspaceStore.list(ws.id)).filter(
          (f) => !f.isDir && isTextFile(f.path) && f.size < 600_000,
        );
      } catch {
        continue;
      }
      for (const file of files.slice(0, 80)) {
        if (all.length >= 30) break;
        let text = '';
        try {
          text = await workspaceStore.readText(ws.id, file.path);
        } catch {
          continue;
        }
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i += 1) {
          if (lines[i].toLowerCase().includes(trimmed)) {
            all.push({
              workspace: ws.id,
              path: file.path,
              name: file.name,
              line: i + 1,
              snippet: lines[i].trim().slice(0, 120),
            });
            break;
          }
          if (all.length >= 30) break;
        }
      }
    }
    return all.slice(0, 30);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      workspace,
      prefs,
      notifications,
      recent,
      engines,
      enginesLoading,
      versionInfo,
      paths,
      filesByWorkspace,
      openRequest,
      overlay,
      setWorkspace,
      updatePrefs,
      setTheme,
      notify,
      dismissNotification,
      refreshEngines,
      openOverlay,
      openFile,
      consumeOpenRequest,
      refreshWorkspaceFiles,
      setWorkspaceFiles,
      searchWorkspace,
      searchAllWorkspaces,
      addRecent,
    }),
    [
      workspace,
      prefs,
      notifications,
      recent,
      engines,
      enginesLoading,
      versionInfo,
      paths,
      filesByWorkspace,
      openRequest,
      overlay,
      setWorkspace,
      updatePrefs,
      setTheme,
      notify,
      dismissNotification,
      refreshEngines,
      openOverlay,
      openFile,
      consumeOpenRequest,
      refreshWorkspaceFiles,
      setWorkspaceFiles,
      searchWorkspace,
      searchAllWorkspaces,
      addRecent,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
