import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escSvg, safeSvgColor, safeSvgNumber } from '../src/lib/spreadsheet/svg-safety.ts';
import { FormulaEngine } from '../src/lib/spreadsheet/formula.ts';
import type { WorkbookData, SheetData } from '../src/lib/spreadsheet/model.ts';
import { renderChartSvg, createChart } from '../src/lib/spreadsheet/charts.ts';
import { renderSparklineSvg } from '../src/lib/spreadsheet/data-ops.ts';
import { renderBarChartSvg } from '../src/lib/spreadsheet/relational.ts';

function sheet(name: string, rows: string[][]): SheetData {
  return { name, rows };
}

function chartWorkbook(): WorkbookData {
  return {
    format: 'xlsx',
    sheets: [
      sheet('Data', [
        ['Category', 'Sales'],
        ['Pen', '10'],
        ['Lamp', '40'],
      ]),
    ],
    definedNames: [],
  };
}

test('escSvg escapes all XML-significant characters', () => {
  assert.equal(escSvg(`<a href="x" onload='y'>&</a>`), '&lt;a href=&quot;x&quot; onload=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('safeSvgColor accepts valid colors and rejects attribute-breakout payloads', () => {
  assert.equal(safeSvgColor('#3B82F6', '#000000'), '#3B82F6');
  assert.equal(safeSvgColor('#abc', '#000000'), '#abc');
  assert.equal(safeSvgColor('rgb(10, 20, 30)', '#000000'), 'rgb(10, 20, 30)');
  assert.equal(safeSvgColor('steelblue', '#000000'), 'steelblue');
  // Payloads that would break out of a fill="..." attribute fall back.
  assert.equal(safeSvgColor('red" onload="alert(1)', '#000000'), '#000000');
  assert.equal(safeSvgColor('#fff"/><script>alert(1)</script>', '#000000'), '#000000');
  assert.equal(safeSvgColor('url(javascript:alert(1))', '#000000'), '#000000');
});

test('safeSvgNumber coerces numeric strings and rejects injection', () => {
  assert.equal(safeSvgNumber(640, 100), 640);
  assert.equal(safeSvgNumber('320', 100), 320);
  assert.equal(safeSvgNumber('640" onload="alert(1)', 100), 100);
  assert.equal(safeSvgNumber(undefined, 100), 100);
});

test('renderSparklineSvg escapes malicious color and type values', () => {
  const svg = renderSparklineSvg(
    {
      id: 'sp1',
      sheet: 'Data',
      cell: 'C1',
      range: 'Data!B2:B3',
      type: 'column',
      color: 'red" onload="alert(1)',
      highColor: '#fff"/><script>alert(1)</script>',
    },
    [1, 2, 3],
  );
  assert.ok(svg.startsWith('<svg'));
  assert.ok(!svg.includes('onload='), 'no injected onload attribute');
  assert.ok(!svg.includes('<script>'), 'no injected script tag');
  assert.ok(!svg.includes('alert(1)'), 'no injected payload text');
});

test('renderBarChartSvg escapes malicious title and labels', () => {
  const svg = renderBarChartSvg(
    ['<img src=x onerror=alert(1)>', 'A" onload="alert(1)'],
    [3, 5],
    'Title </text><script>alert(1)</script>',
  );
  assert.ok(svg.startsWith('<svg'));
  assert.ok(!svg.includes('<img'), 'label markup escaped');
  assert.ok(!svg.includes('<script>'), 'title markup escaped');
  assert.ok(!svg.includes('onload="alert'), 'attribute breakout escaped');
});

test('renderChartSvg escapes malicious series color and title', () => {
  const wb = chartWorkbook();
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const chart = createChart(
    'Data',
    [{ name: 'Sales', categories: 'Data!A2:A3', valuesRange: 'Data!B2:B3' }],
    'column',
    { title: '</text><script>alert(1)</script>', anchor: 'D2' },
  );
  chart.series[0].color = 'red" onload="alert(1)';
  const svg = renderChartSvg(wb, chart, engine);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(!svg.includes('<script>'), 'title markup escaped');
  assert.ok(!svg.includes('onload="alert'), 'series color breakout escaped');
});
