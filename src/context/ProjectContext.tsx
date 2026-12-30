import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ProjectSession } from '../core/projectSession';
import { ipcProjectStorage } from '../core/ipcProjectStorage';
import { localProjectStorage } from '../core/localProjectStorage';

export interface ProjectContextValue {
  session: ProjectSession | null;
  root: string | null;
  canUseDesktopProject: boolean;
  busy: boolean;
  error: string | null;
  createProject(): Promise<void>;
  openProject(): Promise<void>;
  closeProject(): void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ProjectSession | null>(null);
  const [root, setRoot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const desktopAvailable = typeof window !== 'undefined' && !!window.hi?.project;

  const createProject = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (desktopAvailable) {
        const picked = await window.hi!.project.pickCreate();
        if (!picked.ok) {
          if (!picked.canceled) setError(picked.error ?? 'Could not create the project');
          return;
        }
        setSession(
          ProjectSession.hydrate(picked.root!, picked.manifest!, [], {
            storage: ipcProjectStorage,
          }),
        );
        setRoot(picked.root!);
        return;
      }

      const name = window.prompt('Project name', 'My HI project');
      if (!name) return;
      const projectRoot = `browser://${name.trim()}`;
      const created = await ProjectSession.create(projectRoot, name.trim(), {
        storage: localProjectStorage,
      });
      setSession(created);
      setRoot(projectRoot);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }, [desktopAvailable]);

  const openProject = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (desktopAvailable) {
        const picked = await window.hi!.project.pickOpen();
        if (!picked.ok) {
          if (!picked.canceled) setError(picked.error ?? 'Could not open the project');
          return;
        }
        setSession(
          ProjectSession.hydrate(picked.root!, picked.manifest!, picked.recovery ?? [], {
            storage: ipcProjectStorage,
          }),
        );
        setRoot(picked.root!);
        return;
      }

      const name = window.prompt('Project name to open', 'My HI project');
      if (!name) return;
      const projectRoot = `browser://${name.trim()}`;
      const opened = await ProjectSession.open(projectRoot, {
        storage: localProjectStorage,
      });
      setSession(opened);
      setRoot(projectRoot);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }, [desktopAvailable]);

  const closeProject = useCallback(() => {
    setSession(null);
    setRoot(null);
    setError(null);
  }, []);

  const value = useMemo<ProjectContextValue>(
    () => ({
      session,
      root,
      canUseDesktopProject: desktopAvailable,
      busy,
      error,
      createProject,
      openProject,
      closeProject,
    }),
    [session, root, desktopAvailable, busy, error, createProject, openProject, closeProject],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const context = useContext(ProjectContext);
  if (!context) throw new Error('useProject must be used inside ProjectProvider');
  return context;
}
