import React, { useEffect, useState } from 'react';
import { useSettings } from '../context/useSettings';
import { useJobs } from '../context/JobsContext';
import { WORK_MODES, type ProviderConfig } from '../core/settings';
import type { WorkMode } from '../core/hwp';

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Settings modal: work-mode default, theme, model providers and their API keys.
 * Keys go to the OS keychain via the Electron main process and are never read
 * back into the page. No telemetry, ever.
 */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ open, onClose }) => {
  const handle = useSettings();
  const jobs = useJobs();
  const [form, setForm] = useState<Omit<ProviderConfig, 'id'>>({
    label: '',
    kind: 'local',
    endpoint: '',
    model: '',
  });
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [modelLists, setModelLists] = useState<
    Record<string, { status: 'loading' | 'error' | 'ready'; models: string[]; error?: string }>
  >({});

  useEffect(() => {
    if (!handle.settings) return;
    void handle.refreshSecrets(handle.settings.providers.map((provider) => provider.id));
  }, [handle.settings, handle.refreshSecrets]);

  if (!open) return null;
  if (!handle.settings) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
        <div className="bg-[#0b1324] text-white p-6 text-sm">Loading settings…</div>
      </div>
    );
  }

  const settings = handle.settings;

  const listModels = async (provider: ProviderConfig) => {
    if (!window.hi?.ai?.listModels) return;
    setModelLists((prev) => ({ ...prev, [provider.id]: { status: 'loading', models: [] } }));
    const result = await window.hi.ai.listModels(provider.id);
    const failure = result.ok === false ? (result as { ok: false; error: string }).error : null;
    setModelLists((prev) => ({
      ...prev,
      [provider.id]: result.ok
        ? { status: 'ready', models: result.models }
        : { status: 'error', models: [], error: failure ?? 'Provider failed' },
    }));
  };

  const chooseModel = (provider: ProviderConfig, model: string) => {
    void handle.update({
      providers: settings.providers.map((item) =>
        item.id === provider.id ? { ...item, model } : item,
      ),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="HI settings"
    >
      <div className="w-full max-w-2xl max-h-[85vh] overflow-auto bg-[#f8fafd] dark:bg-[#0b1324] border border-[#c9d5e6] dark:border-[#1b2a47] p-5 text-xs text-[#081224] dark:text-[#edf2fa]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold uppercase tracking-[0.12em]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          <label className="flex flex-col gap-1">
            <span className="font-bold uppercase tracking-[0.1em] text-[10px] opacity-70">
              Default work mode
            </span>
            <select
              value={settings.defaultWorkMode}
              onChange={(event) =>
                void handle.update({ defaultWorkMode: event.target.value as WorkMode })
              }
              className="px-2 py-1.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#070b14]"
            >
              {WORK_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold uppercase tracking-[0.1em] text-[10px] opacity-70">
              Theme
            </span>
            <span className="opacity-60">Use the sun/moon button in the top bar to switch themes.</span>
          </label>
        </div>

        <h3 className="font-bold uppercase tracking-[0.1em] text-[10px] opacity-70 mb-2">
          Model providers (local or cloud, your endpoints)
        </h3>

        {settings.providers.length === 0 && (
          <p className="opacity-60 mb-3">No providers yet. Add a local or cloud endpoint below.</p>
        )}

        <div className="space-y-2 mb-4">
          {settings.providers.map((provider) => (
            <div
              key={provider.id}
              className="p-2.5 border border-[#c9d5e6] dark:border-[#1b2a47] space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="font-bold">{provider.label}</span>
                <span className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] opacity-70">
                  {provider.kind}
                </span>
                {provider.kind === 'cloud' && (
                  <span
                    className="px-1.5 py-0.5 border border-amber-500 text-amber-600 dark:text-amber-400"
                    title="Cloud endpoints send your prompt to that provider"
                  >
                    sends data off-device
                  </span>
                )}
                <button
                  type="button"
                  className="ml-auto px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                  onClick={() =>
                    void handle.update({
                      providers: settings.providers.filter((item) => item.id !== provider.id),
                    })
                  }
                >
                  Remove
                </button>
              </div>
              <div className="opacity-70 font-mono break-all">
                {provider.endpoint}
                {provider.model ? ` · ${provider.model}` : ''}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={handle.desktop === false}
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
                  onClick={() => {
                    if (!window.hi?.ai) return;
                    const requestId = `ai-test-${provider.id}-${Date.now()}`;
                    setTestResults((prev) => ({ ...prev, [provider.id]: 'Testing…' }));
                    jobs.start(`Test provider: ${provider.label}`, async (ctx) => {
                      ctx.report(0.2, 'Contacting provider…');
                      ctx.signal.addEventListener('abort', () => {
                        void window.hi!.ai.cancel(requestId);
                      });
                      const result = await window.hi!.ai.chat(
                        provider.id,
                        [{ role: 'user', content: 'Reply with OK.' }],
                        requestId,
                      );
                      if (ctx.signal.aborted) return;
                      ctx.report(0.9, result.ok ? 'Reply received' : 'Failed');
                      const failure = result.ok === false ? (result as { ok: false; error: string }).error : null;
                      setTestResults((prev) => ({
                        ...prev,
                        [provider.id]: result.ok
                          ? `Reply: ${result.text.slice(0, 80)}`
                          : `Failed: ${failure ?? 'Provider failed'}`,
                      }));
                      if (failure !== null) throw new Error(failure);
                    });
                  }}
                >
                  Test
                </button>
                {testResults[provider.id] && (
                  <span className="opacity-70 truncate">{testResults[provider.id]}</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={handle.desktop === false}
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
                  onClick={() => void listModels(provider)}
                  title="Ask this endpoint for its model list and pick one"
                >
                  List models
                </button>
                {modelLists[provider.id]?.status === 'loading' && (
                  <span className="opacity-70">Contacting endpoint…</span>
                )}
                {modelLists[provider.id]?.status === 'error' && (
                  <span className="text-red-500">Failed: {modelLists[provider.id].error}</span>
                )}
                {modelLists[provider.id]?.status === 'ready' && (
                  <span className="opacity-70">
                    {modelLists[provider.id].models.length} model(s){' '}
                    {modelLists[provider.id].models.length === 0 && '— this endpoint listed none'}
                  </span>
                )}
              </div>
              {modelLists[provider.id]?.status === 'ready' &&
                modelLists[provider.id].models.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {modelLists[provider.id].models.slice(0, 40).map((model) => (
                      <button
                        key={model}
                        type="button"
                        onClick={() => chooseModel(provider, model)}
                        className={`px-1.5 py-0.5 border text-[10px] font-mono ${
                          provider.model === model
                            ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                            : 'border-[#c9d5e6] dark:border-[#1b2a47]'
                        }`}
                        title="Use this model for this provider"
                      >
                        {model}
                      </button>
                    ))}
                  </div>
                )}
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={handle.secretStatus[provider.id] ? 'Key saved — enter to replace' : 'API key (optional)'}
                  value={keyDrafts[provider.id] ?? ''}
                  onChange={(event) =>
                    setKeyDrafts((prev) => ({ ...prev, [provider.id]: event.target.value }))
                  }
                  className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                />
                <button
                  type="button"
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
                  onClick={async () => {
                    const value = keyDrafts[provider.id] ?? '';
                    if (!value) return;
                    await handle.setSecret(provider.id, value);
                    setKeyDrafts((prev) => ({ ...prev, [provider.id]: '' }));
                  }}
                >
                  Save key
                </button>
                <button
                  type="button"
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
                  disabled={!handle.secretStatus[provider.id]}
                  onClick={() => void handle.deleteSecret(provider.id)}
                >
                  Remove key
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="p-2.5 border border-dashed border-[#c9d5e6] dark:border-[#1b2a47] space-y-2">
          <div className="font-bold">Add provider</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder="Label (e.g. Ollama local)"
              value={form.label}
              onChange={(event) => setForm((prev) => ({ ...prev, label: event.target.value }))}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
            />
            <select
              value={form.kind}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, kind: event.target.value as 'local' | 'cloud' }))
              }
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#070b14]"
            >
              <option value="local">local</option>
              <option value="cloud">cloud</option>
            </select>
            <input
              placeholder="Endpoint (e.g. http://localhost:11434)"
              value={form.endpoint}
              onChange={(event) => setForm((prev) => ({ ...prev, endpoint: event.target.value }))}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
            />
            <input
              placeholder="Model id"
              value={form.model}
              onChange={(event) => setForm((prev) => ({ ...prev, model: event.target.value }))}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
            />
          </div>
          <button
            type="button"
            disabled={!form.label.trim() || !form.endpoint.trim()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
            onClick={async () => {
              const id = `${form.kind}-${form.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
              await handle.update({
                providers: [...settings.providers, { id, ...form, label: form.label.trim(), endpoint: form.endpoint.trim() }],
              });
              setForm({ label: '', kind: 'local', endpoint: '', model: '' });
            }}
          >
            Add provider
          </button>
        </div>

        <p className="mt-4 opacity-60">
          HI never sends telemetry. API keys are stored by your operating system's keychain with
          Electron safeStorage when the desktop app is used.
        </p>
        {!handle.desktop && (
          <p className="mt-1 opacity-60">
            Preview mode: settings live in this browser and keys are not persisted.
          </p>
        )}
        {handle.error && <p className="mt-2 text-red-500">{handle.error}</p>}
      </div>
    </div>
  );
};
