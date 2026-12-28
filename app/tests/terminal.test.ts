import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPERATION_ID_PATTERN,
  newTerminalOperationId,
  terminalErrorMessage,
} from '../src/lib/terminal.ts';

test('terminal operation ids satisfy the Rust validation rule', () => {
  const first = newTerminalOperationId(1_700_000_000_000);
  const second = newTerminalOperationId(1_700_000_000_000);
  assert.match(first, OPERATION_ID_PATTERN);
  assert.ok(first.length <= 64);
  assert.notEqual(first, second, 'ids stay unique within the same millisecond');
  assert.match(newTerminalOperationId(), OPERATION_ID_PATTERN);
});

test('terminalErrorMessage extracts readable text from errors', () => {
  assert.equal(terminalErrorMessage(new Error('boom')), 'boom');
  assert.equal(terminalErrorMessage('plain'), 'plain');
  assert.equal(terminalErrorMessage({ message: 'structured' }), 'structured');
  assert.equal(terminalErrorMessage({ userMessage: 'friendly' }), 'friendly');
  assert.equal(terminalErrorMessage(null), 'The command could not be completed.');
});
