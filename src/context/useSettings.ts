import { useCallback, useEffect, useState } from 'react';
import { normalizeSettings, type HiSettings } from '../core/settings';

const BROWSER_KEY = 'hi.settings.v1';

function readBrowserSettings(): HiSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BROWSER_KEY) : null;
    return normalizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeSettings(null);
  }
}

export interface SettingsHandle {
  settings: HiSettings | null;
  desktop: boolean;
  secretStatus: Record<string, boolean>;
  error: string | null;
  refreshSecrets(ids: string[]): Promise<void>;
  update(patch: Partial<HiSettings>): Promise<void>;
  setSecret(id: string, value: string): Promise<void>;
  deleteSecret(id: string): Promise<void>;
}

/** Load and update HI settings; desktop uses the main-process store, preview uses localStorage. */
export function useSettings(): SettingsHandle {
  const desktop = typeof window !== 'undefined' && !!window.hi?.settings;
  const [settings, setSettings] = useState<HiSettings | null>(null);
  const [secretStatus, setSecretStatus] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const refreshSecrets = useCallback(
    async (ids: string[]) => {
      if (!desktop || ids.length === 0) return;
      try {
        const status = await window.hi!.settings.secretsStatus(ids);
        const next: Record<string, boolean> = {};
        for (const item of status) next[item.id] = item.hasKey;
        setSecretStatus(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [desktop],
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const value = desktop ? await window.hi!.settings.get() : readBrowserSettings();
        if (!cancelled) setSettings(value);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  const update = useCallback(
    async (patch: Partial<HiSettings>) => {
      setError(null);
      try {
        if (desktop) {
          setSettings(await window.hi!.settings.update(patch));
        } else {
          const next = normalizeSettings({ ...(settings ?? normalizeSettings(null)), ...patch });
          localStorage.setItem(BROWSER_KEY, JSON.stringify(next));
          setSettings(next);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [desktop, settings],
  );

  const setSecret = useCallback(
    async (id: string, value: string) => {
      if (!desktop) {
        setSecretStatus((prev) => ({ ...prev, [id]: value.length > 0 }));
        return;
      }
      setError(null);
      try {
        await window.hi!.settings.setSecret(id, value);
        setSecretStatus((prev) => ({ ...prev, [id]: true }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [desktop],
  );

  const deleteSecret = useCallback(
    async (id: string) => {
      if (!desktop) {
        setSecretStatus((prev) => ({ ...prev, [id]: false }));
        return;
      }
      setError(null);
      try {
        await window.hi!.settings.deleteSecret(id);
        setSecretStatus((prev) => ({ ...prev, [id]: false }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [desktop],
  );

  return { settings, desktop, secretStatus, error, refreshSecrets, update, setSecret, deleteSecret };
}
