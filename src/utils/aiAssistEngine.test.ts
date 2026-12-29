import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_PROPOSALS,
  DEFAULT_AI_SETTINGS,
  DEFAULT_PRIVACY_CONTROLS,
  computeHudTelemetry,
  clampGhostOpacity,
  buildAssistantEndpointLabel,
  generateContextualPreviewReply,
  summarizePrivacyScope,
} from './aiAssistEngine';

test('every workspace ships at least two ghost proposals', () => {
  const expectedApps = [
    'overview',
    'code',
    'vector',
    'raster',
    'arch',
    'cad',
    'struct',
    'render',
    'writer',
    'sheets',
    'slides',
    'clinical',
  ] as const;

  for (const app of expectedApps) {
    assert.ok(
      WORKSPACE_PROPOSALS[app] && WORKSPACE_PROPOSALS[app].length >= 2,
      `Expected >=2 proposals for ${app}`,
    );
  }
});

test('computeHudTelemetry advances phase deterministically as user reviews proposals', () => {
  const proposals = WORKSPACE_PROPOSALS.code;
  const concept = computeHudTelemetry(proposals, {});
  assert.equal(concept.phase, 'Concept');
  assert.equal(concept.progressPct, 0);
  assert.equal(concept.pendingCount, 3);

  const drafting = computeHudTelemetry(proposals, { 'code-1': 'accepted' });
  assert.equal(drafting.phase, 'Drafting');
  assert.equal(drafting.acceptedCount, 1);
  assert.equal(drafting.progressPct, 33);

  const refining = computeHudTelemetry(proposals, {
    'code-1': 'accepted',
    'code-2': 'rejected',
  });
  assert.equal(refining.phase, 'Refining');
  assert.equal(refining.rejectedCount, 1);
  assert.equal(refining.progressPct, 67);

  const finalState = computeHudTelemetry(proposals, {
    'code-1': 'accepted',
    'code-2': 'rejected',
    'code-3': 'accepted',
  });
  assert.equal(finalState.phase, 'Final');
  assert.equal(finalState.progressPct, 100);
  assert.equal(finalState.pendingCount, 0);
  assert.ok(finalState.ringSegments > concept.ringSegments);
});

test('clampGhostOpacity enforces safe visible bounds', () => {
  assert.equal(clampGhostOpacity(0.02), 0.15);
  assert.equal(clampGhostOpacity(1.4), 0.9);
  assert.equal(clampGhostOpacity(0.543), 0.54);
  assert.equal(clampGhostOpacity(Number.NaN), DEFAULT_AI_SETTINGS.ghostOpacity);
});

test('buildAssistantEndpointLabel formats backend proxy and local Hugging Face modes', () => {
  assert.equal(
    buildAssistantEndpointLabel(DEFAULT_AI_SETTINGS),
    'Proxy · GEMINI_API_KEY',
  );
  assert.equal(
    buildAssistantEndpointLabel({
      ...DEFAULT_AI_SETTINGS,
      provider: 'local-hf',
      hfModelRepo: 'BioMistral/BioMistral-7B',
    }),
    'HF · BioMistral-7B',
  );
});

test('generateContextualPreviewReply references active workspace proposal honestly', () => {
  const reply = generateContextualPreviewReply(
    'clinical',
    'Summarize ECG findings',
    DEFAULT_AI_SETTINGS,
  );
  assert.match(reply, /Simulated UI preview/);
  assert.match(reply, /3 shared · 1 local-only/);
  assert.match(reply, /Review, edit, accept, or reject/);
  assert.match(reply, /ACS Rule-Out SOAP assessment draft/);
});

test('summarizePrivacyScope reports shared vs local-only counts accurately', () => {
  const defaults = summarizePrivacyScope(DEFAULT_PRIVACY_CONTROLS);
  assert.equal(defaults.sharedCount, 3);
  assert.equal(defaults.privateCount, 1);
  assert.match(defaults.summary, /3 shared · 1 local-only/);

  const strict = summarizePrivacyScope({
    shareSelection: false,
    shareActiveLayer: false,
    shareFileMetadata: false,
    shareSensitiveRecords: false,
  });
  assert.equal(strict.sharedCount, 0);
  assert.equal(strict.privateCount, 4);
  assert.match(strict.summary, /0 shared · 4 local-only/);
});
