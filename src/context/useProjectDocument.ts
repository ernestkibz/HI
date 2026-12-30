import { useCallback, useEffect, useState } from 'react';
import { useProject } from './ProjectContext';
import { setActiveDocument } from './activeDocument';
import type { Actor } from '../core/documentHost';
import type { DocumentHost } from '../core/documentHost';
import type { DocumentSpec } from '../core/projectSession';

export const LOCAL_HUMAN: Actor = { id: 'local-human', kind: 'human', label: 'You' };

export interface ProjectDocumentHandle<TState> {
  host: DocumentHost<TState>;
  state: TState;
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  error: string | null;
  execute(command: string, args?: unknown): Promise<void>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  flush(): Promise<void>;
}

/**
 * Attach a document to the open project and expose its state and command path.
 * Returns null while there is no project or the document is still loading.
 */
export function useProjectDocument<TState>(
  spec: DocumentSpec<TState>,
): ProjectDocumentHandle<TState> | null {
  const { session } = useProject();
  const [host, setHost] = useState<DocumentHost<TState> | null>(null);
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!session) {
      setHost(null);
      return;
    }
    session
      .attachDocument(spec)
      .then((attached) => {
        if (cancelled) return;
        setHost(attached);
        setTick((value) => value + 1);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session, spec]);

  // Let the AI assistant see the document that is open right now.
  useEffect(() => {
    if (!host) return;
    setActiveDocument(host as DocumentHost<unknown>, async (command, args, actor) => {
      if (!session) throw new Error('No project is open');
      // The human clicks Accept, so the commit is the human's — labelled with
      // the AI suggestion it came from. An approved Autopilot action passes the
      // AI actor explicitly and is enforced by the host's work-mode policy.
      await session.execute(spec.id, {
        command,
        args,
        actor: actor ?? { ...LOCAL_HUMAN, label: 'You (accepted AI suggestion)' },
      });
      setTick((value) => value + 1);
    });
    return () => setActiveDocument(null, async () => undefined);
  }, [host, session, spec.id]);

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  const execute = useCallback(
    async (command: string, args?: unknown) => {
      if (!session || !host) return;
      try {
        await session.execute(spec.id, { command, args, actor: LOCAL_HUMAN });
        refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [session, host, spec.id, refresh],
  );

  const undo = useCallback(async () => {
    if (!session || !host) return;
    try {
      await session.undoLast(spec.id, LOCAL_HUMAN);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [session, host, spec.id, refresh]);

  const redo = useCallback(async () => {
    if (!session || !host) return;
    try {
      await session.redo(spec.id, LOCAL_HUMAN);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [session, host, spec.id, refresh]);

  const flush = useCallback(async () => {
    if (!session) return;
    await session.flush();
  }, [session]);

  if (!session || !host) return null;

  return {
    host,
    state: host.state,
    revision: host.revision,
    canUndo: host.canUndo,
    canRedo: host.canRedo,
    error,
    execute,
    undo,
    redo,
    flush,
  };
}
