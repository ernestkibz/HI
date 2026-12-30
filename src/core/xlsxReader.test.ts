import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readXlsx, XlsxReadError } from './xlsxReader';
import { sheetToXlsx } from './xlsxWriter';

const fixture = (name: string) => new Uint8Array(readFileSync(`test-fixtures/${name}`));

test('reads strings, numbers, booleans and formulas from an openpyxl workbook', () => {
  const { state, sheetName } = readXlsx(fixture('openpyxl-sample.xlsx'));

  assert.equal(sheetName, 'Budget');
  assert.equal(state.title, 'Budget');
  assert.equal(state.grid.A1, 'Item');
  assert.equal(state.grid.A2, 'Rent');
  assert.equal(state.grid.B2, '1200.5');
  assert.equal(state.grid.B3, '-3');
  assert.equal(state.grid.B4, 'TRUE');
  assert.equal(state.grid.C1, 'a < b');
});

test('reads shared strings and the formula itself from an xlsxwriter workbook', () => {
  const { state } = readXlsx(fixture('xlsxwriter-sample.xlsx'));

  assert.equal(state.grid.A1, 'Hello');
  assert.equal(state.grid.A2, 'World');
  assert.equal(state.grid.B1, '42');
  // The formula is kept; its cached result is not needed.
  assert.equal(state.grid.B2, '=B1*2');
  assert.equal(state.grid.C1, 'FALSE');
});

test('a formula written by HI imports back as the same formula', () => {
  const original = { title: 'Sheet1', grid: { A1: '2', B1: '=A1*3', C1: '=SUM(A1:B1)', D1: '=A1&"x"' } };
  const { state } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(state.grid, original.grid);
});

test('a sheet written by the HI xlsx writer imports back with the same values', () => {
  const original = { title: 'Sheet1', grid: { A1: 'Hello', B2: '42', C3: 'a < b & c' } };
  const { state } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(state.grid, original.grid);
});

test('a file that is not a workbook is refused', () => {
  assert.throws(() => readXlsx(new Uint8Array([1, 2, 3])), XlsxReadError);
  assert.throws(() => readXlsx(new TextEncoder().encode('plain text, not a workbook')), XlsxReadError);
});

test('native charts survive an xlsx export/import round trip', () => {
  const charts = [
    { id: 'a', kind: 'bar' as const, title: 'Sales', range: 'A1:C3' },
    { id: 'b', kind: 'line' as const, title: 'Trend', range: 'A1:C3' },
    { id: 'c', kind: 'pie' as const, title: 'Share', range: 'A1:C3' },
  ];
  const original = {
    title: 'Sheet1',
    grid: {
      A1: 'Month',
      B1: 'Sales',
      C1: 'Cost',
      A2: 'Jan',
      B2: '10',
      C2: '4',
      A3: 'Feb',
      B3: '20',
      C3: '8',
    },
    charts,
  };
  const { state, warnings } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(warnings, []);
  assert.deepEqual(state.grid, original.grid);
  assert.deepEqual(
    state.charts?.map((chart) => ({
      kind: chart.kind,
      title: chart.title,
      range: chart.range,
    })),
    [
      { kind: 'bar', title: 'Sales', range: 'A1:C3' },
      { kind: 'line', title: 'Trend', range: 'A1:C3' },
      { kind: 'pie', title: 'Share', range: 'A1:C3' },
    ],
  );
  assert.deepEqual(
    state.charts?.map((chart) => chart.id),
    ['chart-1', 'chart-2', 'chart-3'],
  );
});
