import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  clinicalCommands,
  clinicalToMarkdown,
  initialClinicalState,
  type ClinicalDocumentState,
} from './clinicalDocument';

function newHost() {
  return new DocumentHost<ClinicalDocumentState>('clinical-test', initialClinicalState, clinicalCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('clinical.setSection updates the chosen section only', () => {
  const host = newHost();
  host.execute({
    command: 'clinical.setSection',
    args: { section: 'assessment', text: 'Findings consistent with the evidence' },
    actor: human,
  });
  assert.equal(host.state.assessment, 'Findings consistent with the evidence');
  assert.equal(host.state.plan, '');
  assert.throws(() =>
    host.execute({
      command: 'clinical.setSection',
      args: { section: 'private-notes' as never, text: 'x' },
      actor: human,
    }),
  );
});

test('clinical.addSource trims and removes sources', () => {
  const host = newHost();
  host.execute({
    command: 'clinical.addSource',
    args: { id: 's1', label: '  Guideline  ', citation: 'https://example.org/guideline' },
    actor: human,
  });
  assert.equal(host.state.sources[0].label, 'Guideline');
  assert.throws(() =>
    host.execute({
      command: 'clinical.addSource',
      args: { id: 's2', label: '   ', citation: '' },
      actor: human,
    }),
  );
  host.execute({ command: 'clinical.removeSource', args: { id: 's1' }, actor: human });
  assert.equal(host.state.sources.length, 0);
  assert.throws(() =>
    host.execute({ command: 'clinical.removeSource', args: { id: 's1' }, actor: human }),
  );
});

test('clinicalToMarkdown lists every section and the sources', () => {
  const state: ClinicalDocumentState = {
    ...initialClinicalState,
    title: 'Review note',
    subjective: 'Reported symptoms',
    assessment: 'Assessment text',
    sources: [{ id: 'a', label: 'Trial', citation: 'doi:10.1000/xyz' }],
  };
  const markdown = clinicalToMarkdown(state);
  assert.match(markdown, /^# Review note/);
  assert.match(markdown, /## Subjective\nReported symptoms/);
  assert.match(markdown, /## Plan\n_Not recorded_/);
  assert.match(markdown, /- Trial — doi:10\.1000\/xyz/);
});
