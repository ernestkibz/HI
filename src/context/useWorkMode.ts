import { useCallback, useEffect, useState } from 'react';
import { resolveWorkMode, type WorkMode } from '../core/hwp';
import { useProject } from './ProjectContext';
import { useSettings } from './useSettings';

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  'human-led': 'Human-led',
  'ai-led': 'AI-led',
  collaborative: 'Collaborative',
  'autopilot-review': 'Autopilot + review',
};

export interface WorkModeHandle {
  /** Resolved mode: session override, then the saved global default. */
  mode: WorkMode;
  /** True when the current session overrides the global default. */
  overridden: boolean;
  /** A human changes the mode for this session only. */
  setMode(mode: WorkMode): void;
  reset(): void;
}

/** Session-level work mode: HWP resolution over the user's saved default. */
export function useWorkMode(): WorkModeHandle {
  const settings = useSettings();
  const { session } = useProject();
  const [override, setOverride] = useState<WorkMode | null>(null);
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

  const setMode = useCallback((next: WorkMode) => setOverride(next), []);
  const reset = useCallback(() => setOverride(null), []);
  return { mode, overridden: override !== null, setMode, reset };
}
