import { useCallback, useEffect, useState } from 'react';
import { resolveWorkMode, type WorkMode } from '../core/hwp';
import type { Actor } from '../core/documentHost';
import { useProject } from './ProjectContext';
import { useSettings } from './useSettings';

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  'human-led': 'Human-led',
  'ai-led': 'AI-led',
  collaborative: 'Collaborative',
  'autopilot-review': 'Autopilot + review',
};

const LOCAL_HUMAN: Actor = { id: 'local-human', kind: 'human', label: 'You' };

export interface WorkModeHandle {
  /** Resolved mode: session override, then the saved global default. */
  mode: WorkMode;
  /** True when the current session overrides the global default. */
  overridden: boolean;
  /** A human changes the mode for this session only. */
  setMode(mode: WorkMode): void;
  reset(): void;
  /** True when the human paused AI/automation writes for this session. */
  paused: boolean;
  /** A human pauses or resumes AI/automation writes (audited). */
  setPaused(paused: boolean): void;
}

/** Session-level work mode: HWP resolution over the user's saved default. */
export function useWorkMode(): WorkModeHandle {
  const settings = useSettings();
  const { session } = useProject();
  const [override, setOverride] = useState<WorkMode | null>(null);
  const [paused, setPausedState] = useState(false);
  const globalDefault = settings.settings?.defaultWorkMode;
  // override (this session) → saved project mode → global default
  const mode = resolveWorkMode({
    session: override ?? undefined,
    project: session?.workMode,
    global: globalDefault,
  });

  // The open project session enforces the mode in the document hosts.
  useEffect(() => {
    session?.setWorkMode(mode);
  }, [session, mode]);

  // The pause flag is enforced in the hosts: no machine actor may write while
  // paused. It lasts for this session only and is audited in the HWP journal.
  useEffect(() => {
    session?.setAiPaused(paused, LOCAL_HUMAN);
  }, [session, paused]);

  const setMode = useCallback((next: WorkMode) => setOverride(next), []);
  const reset = useCallback(() => setOverride(null), []);
  const setPaused = useCallback((next: boolean) => setPausedState(next), []);
  return { mode, overridden: override !== null, setMode, reset, paused, setPaused };
}
