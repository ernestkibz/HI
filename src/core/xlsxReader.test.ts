import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readXlsx, XlsxReadError } from './xlsxReader';
import { sheetToXlsx } from './xlsxWriter';
import type { SheetDocumentState } from './sheetsDocument';

const fixture = (name: string) => new Uint8Array(readFileSync(`test-fixtures/${name}`));

test('reads strings, numbers, booleans and formulas from an openpyxl workbook', () => {
  const { state, sheetName, sheetNames } = readXlsx(fixture('openpyxl-sample.xlsx'));

  assert.equal(sheetName, 'Budget');
  assert.deepEqual(sheetNames, ['Budget']);
  assert.equal(state.title, 'Budget');
  assert.equal(state.sheets.length, 1);
  const grid = state.sheets[0].grid;
  assert.equal(grid.A1, 'Item');
  assert.equal(grid.A2, 'Rent');
  assert.equal(grid.B2, '1200.5');
  assert.equal(grid.B3, '-3');
  assert.equal(grid.B4, 'TRUE');
  assert.equal(grid.C1, 'a < b');
});

test('reads shared strings and the formula itself from an xlsxwriter workbook', () => {
  const { state } = readXlsx(fixture('xlsxwriter-sample.xlsx'));
  const grid = state.sheets[0].grid;

  assert.equal(grid.A1, 'Hello');
  assert.equal(grid.A2, 'World');
  assert.equal(grid.B1, '42');
  // The formula is kept; its cached result is not needed.
  assert.equal(grid.B2, '=B1*2');
  assert.equal(grid.C1, 'FALSE');
});

test('a formula written by HI imports back as the same formula', () => {
  const original: SheetDocumentState = {
    title: 'Sheet1',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: { A1: '2', B1: '=A1*3', C1: '=SUM(A1:B1)', D1: '=A1&"x"' },
        charts: [],
      },
    ],
  };
  const { state } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(state.sheets[0].grid, original.sheets[0].grid);
});

test('a sheet written by the HI xlsx writer imports back with the same values', () => {
  const original: SheetDocumentState = {
    title: 'Sheet1',
    sheets: [
      { id: 'sheet-1', name: 'Sheet1', grid: { A1: 'Hello', B2: '42', C3: 'a < b & c' }, charts: [] },
    ],
  };
  const { state } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(state.sheets[0].grid, original.sheets[0].grid);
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
  const original: SheetDocumentState = {
    title: 'Sheet1',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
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
      },
    ],
  };
  const { state, warnings } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(warnings, []);
  assert.deepEqual(state.sheets[0].grid, original.sheets[0].grid);
  assert.deepEqual(
    state.sheets[0].charts.map((chart) => ({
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
    state.sheets[0].charts.map((chart) => chart.id),
    ['chart-1', 'chart-2', 'chart-3'],
  );
});

test('a multi-sheet workbook with cross-sheet formulas and charts round-trips through xlsx', () => {
  const original: SheetDocumentState = {
    title: 'Annual',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sales',
        grid: { A1: 'Month', B1: 'Amount', A2: 'Jan', B2: '10' },
        charts: [{ id: 'chart-1', kind: 'bar', title: 'Sales chart', range: 'A1:B2' }],
      },
      {
        id: 'sheet-2',
        name: 'Summary',
        grid: { A1: '=Sales!B2*3', A2: "=SUM('Sales'!B2:B2)+1" },
        charts: [{ id: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:B2' }],
      },
    ],
  };
  const { state, warnings, sheetNames } = readXlsx(sheetToXlsx(original));

  assert.deepEqual(warnings, []);
  assert.equal(state.title, 'Annual');
  assert.deepEqual(sheetNames, ['Sales', 'Summary']);
  assert.equal(state.sheets[1].name, 'Summary');
  assert.equal(state.sheets[1].grid.A1, '=Sales!B2*3');
  assert.equal(state.sheets[1].grid.A2, "=SUM('Sales'!B2:B2)+1");
  assert.deepEqual(
    state.sheets.map((sheet) => sheet.charts.map((chart) => `${chart.kind}:${chart.title}`)),
    [['bar:Sales chart'], ['line:Trend']],
  );
});

test('cell formats survive a round trip through the HI xlsx writer and reader', () => {
  const original: SheetDocumentState = {
    title: 'Styled',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: { A1: 'Item', B1: '12.5' },
        charts: [],
        formats: {
          A1: { bold: true },
          B1: { italic: true, format: 'currency' },
          C1: { bold: true, italic: true, format: 'percent' },
          D1: { format: 'number' },
        },
      },
    ],
  };
  const { state } = readXlsx(sheetToXlsx(original));
  assert.deepEqual(state.sheets[0].formats, original.sheets[0].formats);
  assert.deepEqual(state.sheets[0].grid, original.sheets[0].grid);
});

test('imports styles and number formats from a third-party styled workbook', () => {
  const { state, warnings } = readXlsx(fixture('openpyxl-styled.xlsx'));
  assert.deepEqual(warnings, []);
  const sheet = state.sheets[0];
  assert.equal(sheet.grid.A1, 'Item');
  assert.equal(sheet.grid.B1, 'Amount');
  assert.deepEqual(sheet.formats?.A1, { bold: true });
  assert.deepEqual(sheet.formats?.A2, { italic: true });
  assert.deepEqual(sheet.formats?.B2, { format: 'currency' });
  assert.deepEqual(sheet.formats?.C2, { format: 'percent' });
  assert.deepEqual(sheet.formats?.D2, { format: 'number' });
  assert.deepEqual(sheet.formats?.A3, { bold: true, italic: true });
});

test('imports every sheet and a per-sheet chart from a third-party multi-sheet workbook', () => {
  const { state, warnings, sheetNames } = readXlsx(fixture('openpyxl-multisheet.xlsx'));

  assert.equal(state.title, 'Multi sample');
  assert.deepEqual(sheetNames, ['Summary', 'Data']);
  const summary = state.sheets[0];
  const data = state.sheets[1];
  assert.equal(summary.name, 'Summary');
  assert.equal(summary.grid.A1, 'Total');
  assert.equal(summary.grid.B1, '=SUM(Data!B2:B3)');
  assert.equal(summary.grid.B2, '=Data!B2*2');
  assert.equal(data.name, 'Data');
  assert.equal(data.grid.A2, 'Rent');
  assert.equal(data.grid.B2, '100');
  assert.equal(data.grid.B3, '50');
  assert.deepEqual(summary.charts, []);
  assert.deepEqual(warnings, []);
  assert.equal(data.charts.length, 1);
  assert.equal(data.charts[0].kind, 'bar');
  assert.equal(data.charts[0].title, 'Amount by item');
  assert.equal(data.charts[0].range, 'A2:B3');
});
