import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colIndexToLetter,
  evaluateCell,
  expandRange,
  formatCellValue,
  gridToCsv,
} from './spreadsheetEngine';

test('converts column indices to Excel letters', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');
});

test('expands cell ranges accurately', () => {
  assert.deepEqual(expandRange('A1', 'B2'), ['A1', 'B1', 'A2', 'B2']);
});

test('evaluates SUM, AVERAGE, MIN, MAX, COUNT, and arithmetic', () => {
  const grid = {
    B2: '10',
    B3: '20',
    B4: '30',
    B5: '40',
    C2: '=SUM(B2:B5)',
    C3: '=AVERAGE(B2:B5)',
    C4: '=MIN(B2:B5)',
    C5: '=MAX(B2:B5)',
    C6: '=COUNT(B2:B5)',
    C7: '=(B2+B3)*2',
  };
  assert.equal(evaluateCell('C2', grid), 100);
  assert.equal(evaluateCell('C3', grid), 25);
  assert.equal(evaluateCell('C4', grid), 10);
  assert.equal(evaluateCell('C5', grid), 40);
  assert.equal(evaluateCell('C6', grid), 4);
  assert.equal(evaluateCell('C7', grid), 60);
});

test('guards against division by zero and circular references', () => {
  assert.equal(evaluateCell('A1', { A1: '=10/0' }), '#DIV/0!');
  assert.equal(evaluateCell('A1', { A1: '=B1', B1: '=A1' }), '#CYCLE!');
});

test('formats currency and exports CSV', () => {
  assert.equal(formatCellValue(1250.5, 'currency'), '$1,250.50');
  const csv = gridToCsv({ A1: 'Item', B1: 'Cost', A2: 'Steel', B2: '=10*5' }, 2, 2);
  assert.equal(csv, 'Item,Cost\nSteel,50');
});
