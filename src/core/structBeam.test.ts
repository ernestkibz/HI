import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBeam } from './structBeam';
import { DocumentHost } from './documentHost';
import {
  initialStructState,
  structCommands,
  beamInputsOf,
  type StructDocumentState,
} from './structDocument';

const base = {
  span: 6,
  udl: 12,
  elasticModulus: 210000,
  inertia: 85000000,
  sectionModulus: 1100000,
  yieldStrength: 275,
  deflectionLimit: 250,
};

test('computeBeam derives moment, stress and deflection for the initial beam', () => {
  const results = computeBeam(base);
  assert.ok(Math.abs(results.moment - 54) < 1e-6);
  assert.ok(Math.abs(results.stress - 49.0909) < 0.01);
  assert.ok(Math.abs(results.deflection - 11.344) < 0.05);
  assert.ok(Math.abs(results.allowedDeflection - 24) < 1e-9);
  assert.equal(results.ok, true);
  assert.equal(results.momentOk, true);
  assert.equal(results.deflectionOk, true);
});

test('computeBeam reports a failing section', () => {
  const results = computeBeam({ ...base, sectionModulus: 100000 });
  assert.ok(results.stress > 275);
  assert.equal(results.momentOk, false);
  assert.equal(results.ok, false);
});

test('computeBeam rejects invalid inputs', () => {
  assert.throws(() => computeBeam({ ...base, span: 0 }));
  assert.throws(() => computeBeam({ ...base, inertia: -1 }));
  assert.throws(() => computeBeam({ ...base, udl: -5 }));
});

test('struct.setField validates fields and applies valid values', () => {
  const host = new DocumentHost<StructDocumentState>('struct-test', initialStructState, structCommands);
  host.execute({ command: 'struct.setField', args: { field: 'span', value: 8 }, actor: { id: 'u1', kind: 'human' } });
  assert.equal(host.state.span, 8);
  assert.throws(() =>
    host.execute({ command: 'struct.setField', args: { field: 'span', value: 0 }, actor: { id: 'u1', kind: 'human' } }),
  );
  assert.throws(() =>
    host.execute({ command: 'struct.setField', args: { field: 'unknown', value: 1 }, actor: { id: 'u1', kind: 'human' } }),
  );
});

test('beamInputsOf strips the document title', () => {
  const inputs = beamInputsOf(initialStructState);
  assert.equal('title' in inputs, false);
  assert.equal(inputs.span, 6);
});
