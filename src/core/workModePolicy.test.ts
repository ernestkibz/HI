import test from 'node:test';
import assert from 'node:assert/strict';
import { aiMayExecute, isHighRisk, isMachineActor } from './workModePolicy';

test('human-led blocks AI execution, the other three modes allow it', () => {
  assert.equal(aiMayExecute('human-led'), false);
  assert.equal(aiMayExecute('ai-led'), true);
  assert.equal(aiMayExecute('collaborative'), true);
  assert.equal(aiMayExecute('autopilot-review'), true);
});

test('AI and automation actors count as machine actors', () => {
  assert.equal(isMachineActor('ai'), true);
  assert.equal(isMachineActor('automation'), true);
  assert.equal(isMachineActor('human'), false);
  assert.equal(isMachineActor('import'), false);
  assert.equal(isMachineActor('connector'), false);
});

test('high-risk classes are destructive, external, spend and system', () => {
  assert.equal(isHighRisk('destructive'), true);
  assert.equal(isHighRisk('external'), true);
  assert.equal(isHighRisk('spend'), true);
  assert.equal(isHighRisk('system'), true);
  assert.equal(isHighRisk('write'), false);
  assert.equal(isHighRisk('read'), false);
});
