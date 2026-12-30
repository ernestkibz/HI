/**
 * HI settings model (M1).
 *
 * Stored locally in the user data folder. No telemetry, no analytics, no
 * network calls: the settings store never sends anything anywhere.
 */

import { DEFAULT_WORK_MODE, type WorkMode } from './hwp';

export const SETTINGS_VERSION = 1;

export const WORK_MODES: readonly WorkMode[] = [
  'human-led',
  'ai-led',
  'collaborative',
  'autopilot-review',
];

export interface ProviderConfig {
  id: string;
  label: string;
  kind: 'local' | 'cloud';
  /** Base URL for the model endpoint, e.g. http://localhost:11434 */
  endpoint: string;
  /** Default model id served at that endpoint. */
  model: string;
}

export interface HiSettings {
  version: number;
  defaultWorkMode: WorkMode;
  providers: ProviderConfig[];
  /** Hard-coded off: HI never collects telemetry. */
  telemetry: false;
  /** Global UI preference. */
  theme: 'dark' | 'light';
}

export const DEFAULT_SETTINGS: HiSettings = {
  version: SETTINGS_VERSION,
  defaultWorkMode: DEFAULT_WORK_MODE,
  providers: [],
  telemetry: false,
  theme: 'dark',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeProvider(value: unknown): ProviderConfig | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const label = typeof value.label === 'string' ? value.label.trim() : '';
  const endpoint = typeof value.endpoint === 'string' ? value.endpoint.trim() : '';
  const model = typeof value.model === 'string' ? value.model.trim() : '';
  const kind = value.kind === 'cloud' ? 'cloud' : 'local';
  if (!id || !label || !endpoint) return null;
  return { id, label, kind, endpoint, model };
}

/** Coerce stored or partially-typed input into a valid settings object. */
export function normalizeSettings(input: unknown): HiSettings {
  if (!isRecord(input)) return { ...DEFAULT_SETTINGS, providers: [] };

  const defaultWorkMode = WORK_MODES.includes(input.defaultWorkMode as WorkMode)
    ? (input.defaultWorkMode as WorkMode)
    : DEFAULT_SETTINGS.defaultWorkMode;

  const providers = Array.isArray(input.providers)
    ? input.providers
        .map(normalizeProvider)
        .filter((provider): provider is ProviderConfig => provider !== null)
    : [];

  const theme = input.theme === 'light' ? 'light' : 'dark';

  return {
    version: SETTINGS_VERSION,
    defaultWorkMode,
    providers,
    telemetry: false,
    theme,
  };
}

/** Apply a partial update and return a normalized settings object. */
export function mergeSettings(current: HiSettings, patch: Partial<HiSettings>): HiSettings {
  return normalizeSettings({ ...current, ...patch });
}

/** Which secret ids exist (values are never returned to the renderer). */
export interface SecretStatus {
  id: string;
  hasKey: boolean;
}
