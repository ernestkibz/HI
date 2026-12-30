import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  normalizeSettings,
  SETTINGS_VERSION,
} from './settings';

test('default settings: human-led, dark, no telemetry, no providers', () => {
  assert.equal(DEFAULT_SETTINGS.defaultWorkMode, 'human-led');
  assert.equal(DEFAULT_SETTINGS.theme, 'dark');
  assert.equal(DEFAULT_SETTINGS.telemetry, false);
  assert.deepEqual(DEFAULT_SETTINGS.providers, []);
  assert.equal(DEFAULT_SETTINGS.version, SETTINGS_VERSION);
});

test('normalizeSettings falls back to defaults for garbage input', () => {
  assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings('nope'), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings({ defaultWorkMode: 'yolo' }).defaultWorkMode, 'human-led');
});

test('normalizeSettings drops invalid providers and keeps valid ones', () => {
  const settings = normalizeSettings({
    providers: [
      { id: 'ollama', label: 'Ollama', kind: 'local', endpoint: 'http://localhost:11434', model: 'llama3' },
      { id: '', label: 'broken', endpoint: 'x' },
      { id: 'cloud', label: 'Cloud', kind: 'cloud', endpoint: 'https://api.example.com', model: 'm' },
      'not-an-object',
    ],
  });
  assert.equal(settings.providers.length, 2);
  assert.equal(settings.providers[0].id, 'ollama');
  assert.equal(settings.providers[1].kind, 'cloud');
});

test('normalizeSettings forces telemetry off even when stored true', () => {
  const settings = normalizeSettings({ telemetry: true });
  assert.equal(settings.telemetry, false);
});

test('mergeSettings applies a partial update without losing other fields', () => {
  const start = normalizeSettings({
    providers: [{ id: 'ollama', label: 'Ollama', endpoint: 'http://localhost:11434', model: 'llama3' }],
    theme: 'dark',
  });
  const next = mergeSettings(start, { theme: 'light' });
  assert.equal(next.theme, 'light');
  assert.equal(next.defaultWorkMode, 'human-led');
  assert.equal(next.providers.length, 1);
});

test('mergeSettings rejects an invalid work mode and keeps the previous one', () => {
  const start = mergeSettings(DEFAULT_SETTINGS, { defaultWorkMode: 'ai-led' });
  assert.equal(start.defaultWorkMode, 'ai-led');
  const bad = normalizeSettings({ ...start, defaultWorkMode: 'robot-overlord' });
  assert.equal(bad.defaultWorkMode, 'human-led');
});
