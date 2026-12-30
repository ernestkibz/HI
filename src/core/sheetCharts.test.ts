import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chartData,
  chartRangeBounds,
  chartRangeLayout,
  nextChartId,
  sheetChartSvg,
} from './sheetCharts';

const grid: Record<string, string> = {
  A1: 'Month',
  B1: 'Sales',
  C1: 'Cost',
  A2: 'Jan',
  B2: '10',
  C2: '4',
  A3: 'Feb',
  B3: '20',
  C3: '=B2*2',
};

test('chartRangeBounds parses a range regardless of corner order', () => {
  assert.deepEqual(chartRangeBounds('A1:B6'), { c0: 0, c1: 1, r0: 0, r1: 5 });
  assert.deepEqual(chartRangeBounds('b6:a1'), { c0: 0, c1: 1, r0: 0, r1: 5 });
  assert.equal(chartRangeBounds('A1'), null);
  assert.equal(chartRangeBounds('nope:B2'), null);
  assert.equal(chartRangeBounds('A0:B2'), null);
});

test('nextChartId chooses the first free generated id', () => {
  assert.equal(nextChartId([]), 'chart-1');
  assert.equal(
    nextChartId([
      { id: 'chart-1', kind: 'bar', title: 'A', range: 'A1:B2' },
      { id: 'chart-3', kind: 'bar', title: 'C', range: 'A1:B2' },
    ]),
    'chart-2',
  );
  assert.equal(
    nextChartId([
      { id: 'chart-1', kind: 'bar', title: 'A', range: 'A1:B2' },
      { id: 'chart-2', kind: 'line', title: 'B', range: 'A1:B2' },
    ]),
    'chart-3',
  );
});

test('chartRangeLayout reports the header row and series columns', () => {
  const layout = chartRangeLayout(grid, 'A1:C3');
  assert.ok(layout);
  assert.equal(layout.hasHeaderRow, true);
  assert.equal(layout.firstDataRow, 1);
  assert.equal(layout.categoryColumn, 0);
  assert.deepEqual(layout.seriesColumns, [1, 2]);
});

test('chartData reads a header row, categories and evaluated series', () => {
  const data = chartData(grid, 'A1:C3');
  assert.ok(data);
  assert.deepEqual(data.categories, ['Jan', 'Feb']);
  assert.deepEqual(
    data.series.map((series) => series.name),
    ['Sales', 'Cost'],
  );
  assert.deepEqual(data.series[0].values, [10, 20]);
  assert.deepEqual(data.series[1].values, [4, 20]);
});

test('a numeric first row is data, not a header, and text cells become gaps', () => {
  const data = chartData(
    {
      A1: 'Q1',
      B1: '5',
      A2: 'Q2',
      B2: 'n/a',
      A3: 'Q3',
      B3: '7',
    },
    'A1:B3',
  );
  assert.ok(data);
  assert.deepEqual(data.categories, ['Q1', 'Q2', 'Q3']);
  assert.deepEqual(data.series[0].values, [5, null, 7]);
  assert.equal(data.series[0].name, 'Series B');
});

test('chartData returns null for a malformed range', () => {
  assert.equal(chartData(grid, 'A1'), null);
  assert.equal(chartData(grid, 'A1:'), null);
});

test('bar, line and pie charts render SVG with escaped text', () => {
  const data = chartData(grid, 'A1:C3');
  assert.ok(data);
  const bar = sheetChartSvg({ kind: 'bar', title: 'Sales <2026>' }, data);
  assert.ok(bar.startsWith('<svg'));
  assert.ok(bar.includes('Sales &lt;2026&gt;'));
  // 4 bars (2 categories x 2 series) plus 2 legend swatches.
  assert.equal((bar.match(/<rect x=/g) ?? []).length, 6);
  assert.ok(bar.includes('Jan'));
  const line = sheetChartSvg({ kind: 'line', title: 'Trend' }, data);
  assert.equal((line.match(/<polyline/g) ?? []).length, 2);
  assert.equal((line.match(/<circle/g) ?? []).length, 4);
  const pie = sheetChartSvg({ kind: 'pie', title: 'Share' }, { categories: ['A', 'B'], series: [{ name: 'S', values: [1, 3] }] });
  assert.equal((pie.match(/<path /g) ?? []).length, 2);
});

test('empty or non-numeric chart data renders an honest message', () => {
  const empty = sheetChartSvg(
    { kind: 'bar', title: 'Empty' },
    { categories: [], series: [{ name: 'S', values: [] }] },
  );
  assert.ok(empty.includes('No chart data'));
  const text = sheetChartSvg(
    { kind: 'line', title: 'Text only' },
    { categories: ['Jan'], series: [{ name: 'S', values: [null] }] },
  );
  assert.ok(text.includes('No numeric data in range'));
  assert.equal((text.match(/<line /g) ?? []).length, 0);
});
