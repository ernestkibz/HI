import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppModuleId } from '../types/workspace';
import {
  GHOST_WORKSPACES,
  buildLocalGhostSuggestion,
  ghostFingerprint,
  parseGhostSuggestion,
  type GhostSuggestion,
  type GhostWorkspace,
} from '../core/ghostSketchEngine';
import { useAiWorkspace } from '../context/AiWorkspaceContext';

export type GhostSketchStatus = 'idle' | 'thinking' | 'ready';

export interface UseGhostSketchOptions {
  workspace: AppModuleId;
  prompt: string;
  context: Record<string, unknown>;
  onAccept: (suggestion: GhostSuggestion) => void | Promise<void>;
  enabled?: boolean;
  debounceMs?: number;
}

export interface GhostSketchHandle {
  suggestion: GhostSuggestion | null;
  status: GhostSketchStatus;
  /** True when the suggestion came from the offline local fallback. */
  isLocal: boolean;
  refresh: () => void;
  dismiss: () => void;
  accept: () => Promise<void>;
}

/**
 * One inline ghost per workspace. It debounces typing, aborts stale requests,
 * and accepts exactly one suggestion. When the server is not configured it
 * falls back to a deterministic local proposal instead of leaving dead UI.
 */
export function useGhostSketch({
  workspace,
  prompt,
  context,
  onAccept,
  enabled = true,
  debounceMs = 950,
}: UseGhostSketchOptions): GhostSketchHandle {
  const { settings } = useAiWorkspace();
  const [suggestion, setSuggestion] = useState<GhostSuggestion | null>(null);
  const [status, setStatus] = useState<GhostSketchStatus>('idle');
  const [isLocal, setIsLocal] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [dismissedKey, setDismissedKey] = useState('');
  const acceptRef = useRef(onAccept);
  acceptRef.current = onAccept;
  const contextRef = useRef(context);
  contextRef.current = context;
  const promptRef = useRef(prompt);
  promptRef.current = prompt;

  const contextKey = useMemo(() => {
    try {
      return JSON.stringify({ prompt, context });
    } catch {
      return `${prompt}:${workspace}`;
    }
  }, [prompt, context, workspace]);

  const allowed =
    enabled &&
    settings.autoPredict &&
    settings.ghostMode !== 'hidden' &&
    GHOST_WORKSPACES.includes(workspace as GhostWorkspace);

  useEffect(() => {
    if (!allowed) {
      setSuggestion(null);
      setStatus('idle');
      return;
    }
    if (dismissedKey === `${contextKey}:${refreshCount}`) return;

    const controller = new AbortController();
    let cancelled = false;
    setStatus('thinking');

    const timer = window.setTimeout(() => {
      const run = async () => {
        try {
          const response = await fetch('/api/assistant/ghost', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              workspace,
              prompt: promptRef.current,
              context: contextRef.current,
            }),
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`Ghost backend ${response.status}`);
          const payload = (await response.json()) as { suggestion?: unknown };
          const fromServer = parseGhostSuggestion(workspace as GhostWorkspace, payload.suggestion);
          if (!fromServer) throw new Error('Ghost reply was not usable');
          if (cancelled) return;
          setSuggestion(fromServer);
          setIsLocal(false);
          setStatus('ready');
        } catch (error) {
          if (cancelled || (error instanceof DOMException && error.name === 'AbortError')) return;
          const fallback = buildLocalGhostSuggestion(workspace as GhostWorkspace, {
            ...contextRef.current,
            prompt: promptRef.current,
          });
          setSuggestion(fallback);
          setIsLocal(true);
          setStatus('ready');
        }
      };
      void run();
    }, debounceMs);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [allowed, contextKey, debounceMs, dismissedKey, refreshCount, workspace]);

  const refresh = useCallback(() => {
    setSuggestion(null);
    setDismissedKey('');
    setRefreshCount((value) => value + 1);
  }, []);

  const dismiss = useCallback(() => {
    setSuggestion(null);
    setStatus('idle');
    setDismissedKey(`${contextKey}:${refreshCount}`);
  }, [contextKey, refreshCount]);

  const accept = useCallback(async () => {
    if (!suggestion) return;
    const accepted = suggestion;
    setSuggestion(null);
    setStatus('idle');
    try {
      await acceptRef.current(accepted);
    } catch {
      // The caller owns error reporting; never replay an accepted sketch on failure.
      setDismissedKey(`${contextKey}:${refreshCount}`);
    }
  }, [contextKey, refreshCount, suggestion]);

  const fingerprint = ghostFingerprint(suggestion);
  return {
    suggestion: fingerprint ? suggestion : null,
    status: allowed ? status : 'idle',
    isLocal,
    refresh,
    dismiss,
    accept,
  };
}
