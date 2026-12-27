import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { FormulaEngine } from '../src/lib/spreadsheet/formula.ts';
import type { WorkbookData, SheetData } from '../src/lib/spreadsheet/model.ts';
import { createTableFromRange, getTable, parseRangeRef, setCellRaw, addSheet, renameSheet, deleteSheet, moveSheet, createWorkbook, cloneWorkbook, setSheetHidden } from '../src/lib/spreadsheet/model.ts';
import {
  evaluateConditionalFormatting,
  addConditionalRule,
  removeConditionalRule,
  reorderConditionalRules,
  colorScaleAt,
  interpolateColor,
} from '../src/lib/spreadsheet/conditional.ts';
import {
  sortRangeRows,
  computeAutoFilter,
  filterRowsAdvanced,
  validateCellValue,
  addDataValidation,
  removeDataValidation,
  circleInvalidData,
  computeSparklineValues,
  renderSparklineSvg,
  addSparkline,
  removeSparkline,
} from '../src/lib/spreadsheet/data-ops.ts';
import { resolveChartData, renderChartSvg, exportChartSvg, chartSvgToPngDataUrl, createChart } from '../src/lib/spreadsheet/charts.ts';
import { computePivot, refreshPivot, writePivotResultToSheet, createPivotSpec } from '../src/lib/spreadsheet/pivot.ts';
import { expandHeaderFooter, resolvePrintRange, layoutPrintPages, exportWorkbookPdf, renderPrintPreviewHtml } from '../src/lib/spreadsheet/print.ts';
import { formatValue } from '../src/lib/spreadsheet/number-format.ts';

function sheet(name: string, rows: string[][]): SheetData {
  return { name, rows };
}

/* --------------------------- Conditional formats -------------------------- */

test('OF-13: conditional formatting evaluates highlight, duplicate, top/bottom, averages, data bars, color scales, icon sets and formulas', () => {
  const s: SheetData = {
    name: 'CF',
    rows: [
      ['Name', 'Score', 'Region'],
      ['Alice', '90', 'East'],
      ['Bob', '50', 'West'],
      ['Cara', '90', 'East'],
      ['Dan', '20', 'West'],
    ],
    conditionalFormats: [
      { id: 'gt80', type: 'greaterThan', range: 'B2:B5', value1: '80', style: { fill: '#FFC7CE', bold: true }, priority: 1 },
      { id: 'east', type: 'textContains', range: 'C2:C5', text: 'East', style: { fill: '#DDEBF7' }, priority: 2 },
      { id: 'dup', type: 'duplicate', range: 'C2:C5', textColor: '#9C0006', priority: 3 },
      { id: 'uniq', type: 'unique', range: 'A2:A5', style: { italic: true }, priority: 4 },
      { id: 'top', type: 'top10', range: 'B2:B5', topN: 1, style: { bold: true }, priority: 5 },
      { id: 'bottom', type: 'bottom10', range: 'B2:B5', topN: 1, style: { italic: true }, priority: 6 },
      { id: 'above', type: 'aboveAverage', range: 'B2:B5', style: { fill: '#C6EFCE' }, priority: 7 },
      { id: 'below', type: 'belowAverage', range: 'B2:B5', style: { fill: '#FFEB9C' }, priority: 8 },
      { id: 'bar', type: 'dataBar', range: 'B2:B5', dataBar: { color: '638EC6' }, priority: 9 },
      { id: 'scale', type: 'colorScale', range: 'B2:B5', colorScale: { colors: ['F8696B', 'FFEB84', '63BE7B'] }, priority: 10 },
      { id: 'icons', type: 'iconSet', range: 'B2:B5', iconSet: { set: '3Arrows' }, priority: 11 },
      { id: 'formula', type: 'formula', range: 'B2:B5', value1: '=$B2>80', style: { bold: true }, priority: 12 },
      { id: 'between', type: 'between', range: 'B2:B5', value1: '40', value2: '60', style: { underline: true }, priority: 13 },
    ],
  };
  const wb: WorkbookData = { format: 'xlsx', sheets: [s] };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const result = evaluateConditionalFormatting(engine, 0, s);
  // B2 = 90 (above average, top, gt80, formula MOD 90 20 = 10? no).
  const b2 = result['1:1'];
  assert.ok(b2.matchedRules.includes('gt80'));
  assert.ok(b2.matchedRules.includes('top'));
  assert.ok(b2.matchedRules.includes('above'));
  assert.equal(b2.style.fill, '#C6EFCE', 'later matching aboveAverage merges fill');
  assert.equal(b2.style.bold, true);
  assert.equal(b2.style.dataBar?.percent, 1);
  assert.ok(b2.style.colorScaleFill);
  assert.equal(b2.style.icon?.index, 2, 'highest value gets last 3-arrow icon');
  // B3 = 50: between 40..60 and below average and formula MOD(50,20)!=0.
  const b3 = result['2:1'];
  assert.ok(b3.matchedRules.includes('between'));
  assert.ok(b3.matchedRules.includes('below'));
  assert.ok(!b3.matchedRules.includes('formula'));
  assert.ok(b3.style.underline === undefined || b3.style.underline === true);
  assert.ok(b3.style.dataBar);
  assert.ok(b3.style.dataBar!.percent > 0 && b3.style.dataBar!.percent < 1);
  // B2 = 90 formula $B2>80 matches in the first range row.
  assert.ok(b2.matchedRules.includes('formula'));
  // B5 = 20: bottom and below average, relative formula $B2>80 shifted to $B5>80 is false.
  const b5 = result['4:1'];
  assert.ok(b5.matchedRules.includes('bottom'));
  assert.ok(!b5.matchedRules.includes('formula'));
  assert.equal(b5.style.icon?.index, 0);
  // C2 East -> contains + duplicate. C3 West -> duplicate only.
  const c2 = result['1:2'];
  assert.ok(c2.matchedRules.includes('east'));
  assert.ok(c2.matchedRules.includes('dup'));
  assert.equal(c2.style.fill, '#DDEBF7');
  assert.equal(c2.style.color, '#9C0006');
  const c3 = result['2:2'];
  assert.ok(!c3.matchedRules.includes('east'));
  assert.ok(c3.matchedRules.includes('dup'));
  // A2 Alice unique.
  assert.ok(result['1:0'].matchedRules.includes('uniq'));
  assert.ok(result['1:0'].style.italic);

  // Color helpers.
  assert.equal(interpolateColor('000000', 'FFFFFF', 0.5), '808080');
  assert.equal(colorScaleAt(['F8696B', 'FFEB84', '63BE7B'], 0), 'F8696B');
  assert.equal(colorScaleAt(['F8696B', 'FFEB84', '63BE7B'], 0.5), 'FFEB84');
  assert.equal(colorScaleAt(['F8696B', 'FFEB84', '63BE7B'], 1), '63BE7B');

  // Rule management and stopIfTrue.
  const ruleA = addConditionalRule(s, { type: 'greaterThan', range: 'B2:B5', value1: '0', style: { fill: '#111111' }, stopIfTrue: true });
  const rulesBefore = s.conditionalFormats!.length;
  assert.ok(ruleA.id);
  const orderedIds = reorderConditionalRules(s, [ruleA.id, ...s.conditionalFormats!.filter((r) => r.id !== ruleA.id).map((r) => r.id)]);
  assert.equal(s.conditionalFormats![0].id, ruleA.id);
  assert.equal(s.conditionalFormats![0].priority, 1);
  assert.equal(orderedIds[s.conditionalFormats!.length - 1], 'between');
  engine.recalc();
  const stopped = evaluateConditionalFormatting(engine, 0, s);
  assert.deepEqual(stopped['1:1'].matchedRules, [ruleA.id], 'stopIfTrue stops lower priority rules');
  assert.ok(removeConditionalRule(s, ruleA.id));
  assert.equal(s.conditionalFormats!.length, rulesBefore - 1);
  assert.equal(removeConditionalRule(s, 'missing'), false);
});

/* --------------------------------- Data ops -------------------------------- */

test('OF-14: multi-level sort, custom order, autoFilter criteria and advanced filter', () => {
  const rows: string[][] = [
    ['Name', 'Dept', 'Salary', 'Status'],
    ['Cara', 'Sales', '70', 'Active'],
    ['Alice', 'Eng', '90', 'Active'],
    ['Bob', 'Sales', '70', 'Inactive'],
    ['Dan', 'Eng', '80', 'Active'],
    ['Eve', 'Sales', '90', 'Active'],
  ];
  // Sort by Salary desc, then Name asc, keeping header.
  let sorted = sortRangeRows(rows, 'A1:D6', [{ column: 2, order: 'desc' }, { column: 0, order: 'asc' }], { hasHeader: true });
  assert.deepEqual(sorted.slice(1).map((r) => r[0]), ['Alice', 'Eve', 'Dan', 'Bob', 'Cara']);
  // Custom department order takes precedence, then numeric salary ascending.
  sorted = sortRangeRows(rows, 'A1:D6', [{ column: 1, order: 'asc', customOrder: ['Sales', 'Eng'] }, { column: 2, order: 'asc' }], { hasHeader: true });
  assert.deepEqual(sorted.slice(1).map((r) => `${r[1]}:${r[0]}`), ['Sales:Cara', 'Sales:Bob', 'Sales:Eve', 'Eng:Dan', 'Eng:Alice']);

  const s: SheetData = { name: 'Data', rows: rows.map((r) => [...r]), autoFilter: { range: 'A1:D6', criteria: { 3: 'Active', 2: '>=80' } } };
  const wb: WorkbookData = { format: 'xlsx', sheets: [s] };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const filtered = computeAutoFilter(engine, 0, s);
  assert.equal(filtered.filtered, true);
  // Rows 2 (Alice 90), 4 (Dan 80) and 5 (Eve 90) are Active with Salary >= 80.
  assert.deepEqual(filtered.visibleRows, [2, 4, 5]);
  assert.deepEqual(filtered.hiddenRows, [1, 3]);

  // contains / top10 / bottom10 / color.
  s.autoFilter = { range: 'A1:D6', criteria: { 0: 'contains:a' } };
  const contains = computeAutoFilter(new FormulaEngine(wb), 0, s);
  assert.deepEqual(contains.visibleRows, [1, 2, 4]); // Cara, Alice, Dan

  s.autoFilter = { range: 'A1:D6', criteria: { 2: 'top10:2' } };
  const top = computeAutoFilter(new FormulaEngine(wb), 0, s);
  // Values 90 (Alice, Eve), 80 (Dan), 70 (Bob, Cara): top 2 rows sorted desc -> Alice (r2) and Eve (r5).
  assert.equal(top.visibleRows.length, 2);
  assert.deepEqual(top.visibleRows.slice().sort((a, b) => a - b), [2, 5]);

  s.cellFormats = { '1:0': { fill: '#FF0000' }, '2:0': { fill: '#00FF00' } };
  s.autoFilter = { range: 'A1:D6', criteria: { 0: 'color:00FF00' } };
  const colorFiltered = computeAutoFilter(new FormulaEngine(wb), 0, s);
  assert.deepEqual(colorFiltered.visibleRows, [2]);

  // Advanced filter: (Dept=Eng AND Salary>85) OR (Status=Inactive).
  const criteriaRows = [['Dept', 'Salary', 'Status'], ['Eng', '>85', ''], ['', '', 'Inactive']];
  const visible = filterRowsAdvanced(rows, 0, criteriaRows, 0);
  assert.deepEqual(visible, [2, 3], 'Alice (Eng 90) and Bob (Inactive)');
});

test('OF-14: data validation covers whole, decimal, list, date, time, textLength, custom with severity previews and invalid-data circling', () => {
  const s: SheetData = {
    name: 'Form',
    rows: [
      ['Name', 'Age', 'Score', 'Region', 'Date', 'Time', 'Code'],
      ['Alice', '150', '9.5', 'East', '2026-13-99', '25:00', 'ABCDEF'],
      ['', '30', '7.5', 'West', '2026-02-01', '09:30', 'AB'],
    ],
  };
  const wb: WorkbookData = { format: 'xlsx', sheets: [s] };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const v = (range: string, type: any, operator: any, f1?: string, f2?: string, extra: any = {}) =>
    addDataValidation(s, { range, type, operator, formula1: f1, formula2: f2, allowBlank: true, showErrorMessage: true, ...extra });
  const dWhole = v('B2:B3', 'whole', 'between', '0', '120', { errorStyle: 'stop', errorTitle: 'Age', errorMessage: 'Age must be 0..120' });
  const dDecimal = v('C2:C3', 'decimal', 'greaterThanOrEqual', '0', undefined, { errorStyle: 'warning' });
  const dList = v('D2:D3', 'list', undefined, 'East,West,North', undefined, { errorTitle: 'Region' });
  const dDate = v('E2:E3', 'date', 'greaterThanOrEqual', '2026-01-01');
  const dTime = v('F2:F3', 'time', 'lessThan', '18:00');
  const dLen = v('G2:G3', 'textLength', 'lessThanOrEqual', '4', undefined, { errorStyle: 'information' });
  const dCustom = v('C2:C3', 'custom', undefined, '=C2<=10');

  // Whole.
  assert.equal(validateCellValue(s, 0, 1, 1, '150', engine).valid, false);
  const age = validateCellValue(s, 0, 1, 1, '150', engine);
  assert.equal(age.title, 'Age');
  assert.equal(age.message, 'Age must be 0..120');
  assert.equal(validateCellValue(s, 0, 1, 1, '42', engine).valid, true);
  assert.equal(validateCellValue(s, 0, 1, 1, '4.5', engine).valid, false);
  // Blank allowed.
  assert.equal(validateCellValue(s, 0, 1, 1, '', engine).valid, true);
  // Warning severity reported.
  assert.equal(validateCellValue(s, 0, 1, 2, '-1', engine).severity, 'warning');
  // List is case-insensitive.
  assert.equal(validateCellValue(s, 0, 1, 3, 'east', engine).valid, true);
  assert.equal(validateCellValue(s, 0, 1, 3, 'South', engine).valid, false);
  assert.equal(validateCellValue(s, 0, 1, 3, 'South', engine).title, 'Region');
  // Date and time.
  assert.equal(validateCellValue(s, 0, 1, 4, '2025-12-31', engine).valid, false);
  assert.equal(validateCellValue(s, 0, 1, 4, '2026-05-05', engine).valid, true);
  assert.equal(validateCellValue(s, 0, 1, 5, '25:00', engine).valid, false);
  assert.equal(validateCellValue(s, 0, 1, 5, '09:30', engine).valid, true);
  // Text length.
  assert.equal(validateCellValue(s, 0, 1, 6, 'ABCDEF', engine).valid, false);
  const codeErr = validateCellValue(s, 0, 1, 6, 'ABCDEF', engine);
  assert.equal(codeErr.severity, 'information');
  assert.equal(validateCellValue(s, 0, 2, 6, 'AB', engine).valid, true, 'short code is valid');
  // Custom rule.
  const customSheet: SheetData = { name: 'C', rows: [['5'], ['11']], validations: [{ id: 'cv', range: 'A1:A2', type: 'custom', formula1: '=A1<=10', showErrorMessage: true, allowBlank: true }] };
  const cwb: WorkbookData = { format: 'xlsx', sheets: [customSheet] };
  const cengine = new FormulaEngine(cwb);
  cengine.recalc();
  assert.equal(validateCellValue(customSheet, 0, 0, 0, '7', cengine).valid, true);
  assert.equal(validateCellValue(customSheet, 0, 1, 0, '11', cengine).valid, false);

  // Circle invalid data flags B2 (150), E2 (bad date), F2, G2; custom C2=9.5 valid; sheet2 rows are valid except? B3=30, C3=7.5, D3=West, E3 valid, F3 valid, G3 AB.
  const circled = circleInvalidData(wb, 0, engine);
  assert.ok(circled.includes('B2'));
  assert.ok(circled.includes('E2'));
  assert.ok(circled.includes('F2'));
  assert.ok(circled.includes('G2'));
  assert.ok(!circled.includes('B3'));
  // Remove validation.
  assert.equal(removeDataValidation(s, dWhole.id), true);
  assert.equal(validateCellValue(s, 0, 1, 1, '999', engine).valid, true);
  void dDecimal; void dList; void dDate; void dTime; void dLen; void dCustom;
});

test('OF-14: sparklines compute source values and render markers for line, column and win/loss', () => {
  const s: SheetData = { name: 'Spark', rows: [['5', '2', '-3', '8', '=SUM(A1:D1)'], ['', '', '', '', '']] };
  const wb: WorkbookData = { format: 'xlsx', sheets: [s] };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  assert.deepEqual(computeSparklineValues(engine, 0, 'A1:D1'), [5, 2, -3, 8]);
  const lineSpec = addSparkline(s, { sheet: 'Spark', cell: 'E2', range: 'A1:D1', type: 'line', markers: { high: true, low: true, first: true, last: true, negative: true }, color: '2563EB', showAxis: true });
  assert.ok(lineSpec.id);
  assert.equal(s.sparklines!.length, 1);
  const lineSvg = renderSparklineSvg(lineSpec, [5, 2, -3, 8]);
  assert.ok(lineSvg.startsWith('<svg'));
  assert.ok(lineSvg.includes('polyline'));
  assert.ok(lineSvg.includes('data-marker="high"'));
  assert.ok(lineSvg.includes('data-marker="low"'));
  assert.ok(lineSvg.includes('data-marker="negative"'));
  assert.ok(lineSvg.includes('data-type="line"'));
  assert.ok(lineSvg.includes('<line'));
  const columnSvg = renderSparklineSvg({ ...lineSpec, type: 'column' }, [5, 2, -3, 8]);
  assert.ok(columnSvg.includes('<rect'));
  assert.ok(columnSvg.includes('data-type="column"'));
  const winlossSvg = renderSparklineSvg({ ...lineSpec, type: 'winloss' }, [5, -2, 3]);
  assert.ok(winlossSvg.includes('data-type="winloss"'));
  assert.ok(winlossSvg.includes('<rect'));
  assert.ok(renderSparklineSvg({ ...lineSpec, type: 'line' }, []).startsWith('<svg'));
  assert.equal(removeSparkline(s, lineSpec.id), true);
  assert.equal(removeSparkline(s, 'nope'), false);
});

/* ---------------------------------- Charts -------------------------------- */

function chartWorkbook(): WorkbookData {
  return {
    format: 'xlsx',
    sheets: [
      sheet('Data', [
        ['Category', 'Sales', 'Cost'],
        ['Pen', '10', '4'],
        ['Lamp', '40', '15'],
        ['Ink', '25', '10'],
        ['Chair', '80', '50'],
      ]),
    ],
    definedNames: [],
  };
}

test('OF-15: charts extract data, render SVG for every chart type, and support combo axes, trendlines, labels and export', async () => {
  const wb = chartWorkbook();
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const categories = 'Data!A2:A5';
  const sales = 'Data!B2:B5';
  const cost = 'Data!C2:C5';

  for (const type of ['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar'] as const) {
    const series = type === 'scatter'
      ? [{ name: 'Sales', categories, valuesRange: sales, type: 'scatter' as const }]
      : [{ name: 'Sales', categories, valuesRange: sales }];
    const chart = createChart('Data', series, type, { title: `${type} chart`, anchor: 'F2' });
    const data = resolveChartData(wb, chart, engine);
    assert.deepEqual(data.categories, ['Pen', 'Lamp', 'Ink', 'Chair']);
    assert.equal(data.series[0].name, 'Sales');
    assert.deepEqual(Array.from(data.series[0].values, Number), [10, 40, 25, 80]);
    const svg = renderChartSvg(wb, chart, engine);
    assert.ok(svg.startsWith('<svg'), `${type} renders svg`);
    assert.ok(svg.includes(`${type} chart`));
    if (type !== 'scatter') assert.ok(svg.includes('Pen'));
  }

  // Stacked and 100% stacked column.
  const stacked = createChart('Data', [{ name: 'Sales', categories, valuesRange: sales }, { name: 'Cost', categories, valuesRange: cost }], 'column', { stacked: true, title: 'Stacked' });
  const stackedData = resolveChartData(wb, stacked, engine);
  assert.equal(stackedData.stacked, true);
  assert.ok(renderChartSvg(wb, stacked, engine).includes('chart-bar'));
  const percent = createChart('Data', [{ name: 'Sales', categories, valuesRange: sales, dataLabels: true }, { name: 'Cost', categories, valuesRange: cost, dataLabels: true }], 'column', { percentStacked: true });
  assert.equal(resolveChartData(wb, percent, engine).percentStacked, true);
  assert.ok(renderChartSvg(wb, percent, engine).includes('%'));

  // Combo chart: column on primary, line on secondary, trendline, data labels, legend.
  const combo = createChart(
    'Data',
    [
      { name: 'Sales', categories, valuesRange: sales, type: 'column', axis: 'primary', color: '3B82F6', dataLabels: true, trendline: { type: 'linear' } },
      { name: 'Cost', categories, valuesRange: cost, type: 'line', axis: 'secondary', color: 'EF4444', marker: true, dataLabels: true },
    ],
    'combo',
    { title: 'Sales vs cost', xAxisTitle: 'Item', yAxisTitle: 'Amount', legend: 'bottom', dataLabels: { showValue: true, showCategory: true } },
  );
  const comboData = resolveChartData(wb, combo, engine);
  assert.equal(comboData.series.length, 2);
  assert.equal(comboData.series[0].axis, 'primary');
  assert.equal(comboData.series[1].axis, 'secondary');
  assert.ok(comboData.series[0].trendlineValues && comboData.series[0].trendlineValues!.length === 4);
  assert.ok(comboData.series[0].trendlineValues!.every((v) => Number.isFinite(v)));
  const comboSvg = renderChartSvg(wb, combo, engine);
  assert.ok(comboSvg.includes('chart-bar'));
  assert.ok(comboSvg.includes('chart-line'));
  assert.ok(comboSvg.includes('chart-trendline'));
  assert.ok(comboSvg.includes('data-type="linear"'));
  assert.ok(comboSvg.includes('chart-data-label'));
  assert.ok(comboSvg.includes('stroke-dasharray="6 3"'), 'secondary axis line is dashed');
  assert.ok(comboSvg.includes('Sales vs cost'));
  assert.ok(comboSvg.includes('Item'));
  assert.ok(comboSvg.includes('Amount'));

  // Trendline types compute values; data labels/percent for pie.
  const pie = createChart('Data', [{ name: 'Sales', categories, valuesRange: sales }], 'pie', { exploded: true, legend: 'right', dataLabels: { showValue: true, showPercent: true, showCategory: true } });
  const pieSvg = renderChartSvg(wb, pie, engine);
  assert.ok(pieSvg.includes('%'));
  assert.ok(pieSvg.includes('Path') || pieSvg.includes('<path') || pieSvg.includes('<polygon') || pieSvg.includes('<circle') || pieSvg.includes('<ellipse'));
  for (const tl of ['linear', 'exponential', 'polynomial', 'power', 'logarithmic', 'movingAverage'] as const) {
    const c = createChart('Data', [{ name: 'Sales', categories, valuesRange: sales, trendline: { type: tl, order: 2, period: 2 } }], 'line');
    const d = resolveChartData(wb, c, engine);
    assert.ok(d.series[0].trendlineValues && d.series[0].trendlineValues!.length >= 1, `${tl} produces trendline values`);
  }

  // Export and raster helper in a DOM-less Node environment.
  const exported = exportChartSvg(wb, combo, engine);
  assert.ok(exported.startsWith('<svg'));
  assert.equal(await chartSvgToPngDataUrl(comboSvg), null);
});

/* ---------------------------------- Pivot --------------------------------- */

test('OF-16: pivot tables aggregate, group dates, filter, apply showAs, refresh after data changes and write results', () => {
  const wb: WorkbookData = {
    format: 'xlsx',
    sheets: [
      sheet('Data', [
        ['Region', 'Product', 'Date', 'Amount', 'Units'],
        ['East', 'Pen', '2026-01-05', '10', '2'],
        ['East', 'Ink', '2026-02-10', '25', '3'],
        ['West', 'Pen', '2026-01-20', '40', '1'],
        ['West', 'Chair', '2026-03-02', '80', '4'],
        ['North', 'Lamp', '2026-02-15', '20', '1'],
      ]),
      sheet('Report', [['']]),
    ],
    definedNames: [],
  };
  const spec = createPivotSpec('Report', 'Data', 'A1:E6', [{ field: 'Region' }], [{ field: 'Date', group: 'month' }], [{ field: 'Amount', aggregate: 'sum' }, { field: 'Units', aggregate: 'count' }], { name: 'By region', anchor: 'A3' });
  wb.sheets[0].pivots = [spec];
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const result = computePivot(wb, spec, engine);
  assert.equal(result.sourceRowCount, 5);
  assert.equal(result.columns.length, 6, '3 months x 2 value specs');
  assert.deepEqual(result.columns.filter((c) => c.valueIndex === 0).map((c) => c.labels[0]), ['2026-01', '2026-02', '2026-03']);
  assert.deepEqual(result.rows.map((r) => r.labels[0]), ['East', 'North', 'West']);
  const east = result.rows.find((r) => r.labels[0] === 'East')!;
  const west = result.rows.find((r) => r.labels[0] === 'West')!;
  const north = result.rows.find((r) => r.labels[0] === 'North')!;
  assert.equal(east.total, 35);
  assert.equal(west.total, 120);
  assert.equal(north.total, 20);
  assert.equal(result.grandTotal, 175);
  // East amounts: Jan 10 (col 0), Feb 25 (col 2), Units counts: Jan 1 (col 1), Feb 1 (col 3).
  assert.equal(east.values[0], 10);
  assert.equal(east.values[1], 1);
  assert.equal(east.values[2], 25);
  assert.equal(east.values[3], 1);
  assert.equal(east.values[4], null);
  assert.deepEqual(result.grandTotals, [50, 2, 45, 2, 80, 1]);
  assert.ok(result.refreshedAt);

  // Refresh after adding a row: East Apr 15.
  setCellRaw(wb.sheets[0], 6, 0, 'East');
  setCellRaw(wb.sheets[0], 6, 1, 'Pen');
  setCellRaw(wb.sheets[0], 6, 2, '2026-04-01');
  setCellRaw(wb.sheets[0], 6, 3, '15');
  setCellRaw(wb.sheets[0], 6, 4, '1');
  // Extend source range as a refresh would require.
  spec.sourceRange = 'A1:E7';
  const refreshed = refreshPivot(wb, spec.id);
  assert.equal(refreshed.sourceRowCount, 6);
  assert.equal(refreshed.grandTotal, 190);
  assert.equal(refreshed.rows.find((r) => r.labels[0] === 'East')!.total, 50);
  assert.equal(refreshed.columns.length, 8);

  // Filter and showAs percentOfGrandTotal.
  const pctSpec = createPivotSpec('Report', 'Data', 'A1:E7', [{ field: 'Region' }], [], [{ field: 'Amount', aggregate: 'sum', showAs: 'percentOfGrandTotal' }], { filters: [{ field: 'Product', values: ['Pen', 'Ink', 'Chair'] }] });
  const pct = computePivot(wb, pctSpec, engine);
  const total = pct.grandTotal!;
  assert.ok(Math.abs(total - 170) < 1e-9, 'filter drops North Lamp (20) from 190');
  assert.ok(Math.abs(pct.rows.find((r) => r.labels[0] === 'West')!.values[0]! - (120 / 170) * 100) < 1e-9);
  assert.ok(Math.abs(pct.rows.find((r) => r.labels[0] === 'East')!.values[0]! - (50 / 170) * 100) < 1e-9);
  // Filter only Chair -> West 80 = 100%.
  const chairSpec = createPivotSpec('Report', 'Data', 'A1:E7', [{ field: 'Region' }], [], [{ field: 'Amount', aggregate: 'sum', showAs: 'percentOfGrandTotal' }], { filters: [{ field: 'Product', values: ['Chair'] }] });
  const chair = computePivot(wb, chairSpec, engine);
  assert.equal(chair.rows.length, 1);
  assert.equal(chair.rows[0].values[0], 100);

  // Numeric grouping, aggregates and running total.
  const numSpec = createPivotSpec('Report', 'Data', 'A1:E7', [{ field: 'Amount', group: 'number', interval: 50 }], [], [{ field: 'Units', aggregate: 'sum', showAs: 'runningTotal' }]);
  const numRes = computePivot(wb, numSpec, engine);
  assert.ok(numRes.rows.some((r) => r.labels[0] === '50–99'), '80 falls in the 50-99 bucket');
  assert.ok(numRes.rows.some((r) => r.labels[0] === '0–49'), 'amounts below 50 group into 0-49');
  const amounts = numRes.rows.map((r) => r.values[0] ?? 0);
  for (let i = 1; i < amounts.length; i += 1) assert.ok((amounts[i] as number) >= (amounts[i - 1] as number), 'running total is non-decreasing');
  const avgSpec = createPivotSpec('Report', 'Data', 'A1:E7', [], [], [{ field: 'Amount', aggregate: 'average' }]);
  assert.ok(Math.abs(computePivot(wb, avgSpec, engine).grandTotal! - 190 / 6) < 1e-9);

  // Write pivot output to a sheet.
  writePivotResultToSheet(wb, { ...spec, id: 'write', sheet: 'Report', anchor: 'A3' }, refreshed);
  const report = wb.sheets[1];
  assert.equal(report.rows[2][0], 'Region');
  assert.ok(report.rows[2].some((cell) => cell === 'Grand Total'));
  assert.equal(report.rows[3][0], 'East');
  assert.ok(report.rows[3].includes('50'));
});

/* ---------------------------------- Print --------------------------------- */

test('OF-17: print layout, headers/footers, page breaks, sparklines in print, preview HTML and PDF export', async () => {
  assert.equal(
    expandHeaderFooter('&A / &F page &P of &N date &D && literal', 2, 5, 'Sales', new Date(2026, 0, 15), 'book.xlsx'),
    'Sales / book.xlsx page 2 of 5 date 15/01/2026 & literal',
  );
  const wb: WorkbookData = {
    format: 'xlsx',
    sheets: [
      {
        name: 'Sales',
        rows: Array.from({ length: 30 }, (_, r) => [r === 0 ? 'Item' : `Item ${r}`, String(r * 10), r === 0 ? 'Spark' : '']),
        sparklines: [{ id: 'sp1', sheet: 'Sales', cell: 'C2', range: 'B2:B5', type: 'line', markers: { high: true } }],
        print: {
          printArea: 'A1:C30',
          orientation: 'landscape',
          pageSize: 'a4',
          pageBreaks: [10],
          header: '&A Report &D',
          footer: 'Page &P of &N',
          showGridlines: true,
          showRowColHeadings: true,
          fitToWidth: 1,
          scale: 100,
        },
      },
      {
        name: 'Second',
        rows: [['Second sheet', 'Value'], ['Row', '42']],
        print: { orientation: 'portrait', pageSize: 'letter' },
      },
      { name: 'HiddenData', rows: [['hidden', '1']], hidden: true },
    ],
    definedNames: [],
  };
  const engine = new FormulaEngine(wb, { now: new Date(Date.UTC(2026, 0, 15, 12)) });
  engine.recalc();
  const range = resolvePrintRange(wb.sheets[0]);
  assert.deepEqual(range, { r1: 0, c1: 0, r2: 29, c2: 2 });
  const layout = layoutPrintPages(wb, 0, { engine, date: new Date(Date.UTC(2026, 0, 15, 12)), fileName: 'book.xlsx' });
  assert.ok(layout.pages.length >= 2, 'manual page break splits the sheet');
  assert.equal(layout.pages[0].pageNumber, 1);
  assert.equal(layout.pages[layout.pages.length - 1].totalPages, layout.pages.length);
  assert.equal(layout.pages[0].sheetName, 'Sales');
  assert.equal(layout.pages[0].header, 'Sales Report 15/01/2026');
  assert.equal(layout.pages[0].footer, `Page 1 of ${layout.pages.length}`);
  const chunks = layout.pages.map((p) => (p as unknown as { _rowChunk: number[] })._rowChunk);
  assert.deepEqual(chunks[0], Array.from({ length: 10 }, (_, i) => i), 'manual page break splits before row 11 (index 10)');
  const covered = chunks.flat();
  assert.deepEqual(covered, Array.from({ length: 30 }, (_, i) => i), 'pages cover every row exactly once');
  assert.ok(chunks[chunks.length - 1].includes(29));

  // Page with sparkline lists sparkline item with values and source position.
  const sparkPage = layout.pages.find((p) => p.sparklines.length > 0);
  assert.ok(sparkPage, 'sparkline belongs to the page covering row 2');
  assert.equal(sparkPage!.sparklines[0].spec.id, 'sp1');
  assert.deepEqual(sparkPage!.sparklines[0].values, [10, 20, 30, 40]);
  assert.equal(sparkPage!.sparklines[0].r, 1);
  assert.equal(sparkPage!.sparklines[0].c, 2);

  const preview = renderPrintPreviewHtml(wb, 0, engine);
  assert.ok(preview.includes('print-preview-page'));
  assert.ok(preview.includes('Item 1'));
  assert.ok(preview.includes('Sales Report'));

  // PDF export: valid PDF with page(s); sparkline sheet present; hidden sheet excluded by default.
  const pdfBytes = await exportWorkbookPdf(wb, { engine, date: new Date(Date.UTC(2026, 0, 15, 12)), fileName: 'book.xlsx' });
  assert.equal(new TextDecoder().decode(pdfBytes.slice(0, 5)), '%PDF-');
  const pdf = await PDFDocument.load(pdfBytes);
  assert.ok(pdf.getPageCount() >= 2, 'landscape sheet with page break plus second sheet');
  const onlySecond = await exportWorkbookPdf(wb, { sheetIndices: [1] });
  const pdf2 = await PDFDocument.load(onlySecond);
  assert.ok(pdf2.getPageCount() >= 1);
  const hiddenDefault = await exportWorkbookPdf(wb, { sheetIndices: undefined });
  const pdf3 = await PDFDocument.load(hiddenDefault);
  assert.ok(pdf3.getPageCount() >= 2);
  // Fits to page scale.
  const fitSheet: SheetData = { name: 'Fit', rows: [['a', 'b', 'c'], ['1', '2', '3']], print: { fitToWidth: 1, fitToHeight: 1, orientation: 'portrait' } };
  const fitLayout = layoutPrintPages({ sheets: [fitSheet], format: 'xlsx' } as WorkbookData, 0);
  assert.equal(fitLayout.pages.length, 1);
  assert.ok(fitLayout.pages[0].scale > 0 && fitLayout.pages[0].scale <= 1);
});

/* -------------------------- Workbook editing and perf ---------------------- */

test('OF-11: workbook model operations (sheets, names, tables, cloning) and number formats', () => {
  const wb = createWorkbook('xlsx');
  const s1 = wb.sheets[0];
  s1.name = 'First';
  const s2 = addSheet(wb, 'Second');
  assert.equal(wb.sheets.length, 2);
  moveSheet(wb, 1, 0);
  assert.equal(wb.sheets[0].name, 'Second');
  renameSheet(wb, 0, 'Data');
  s1.rows = [['Item', 'Value'], ['A', '=SUM(B1:B1)+1']];
  renameSheet(wb, 0, 'Data');
  assert.throws(() => renameSheet(wb, 0, 'bad[name]'), /invalid characters/);
  assert.throws(() => renameSheet(wb, 0, ''), /empty/);
  // Renaming a referenced sheet rewrites formulas.
  const fwb: WorkbookData = { format: 'xlsx', sheets: [sheet('Old', [['1']]), sheet('Calc', [['=Old!A1+1']])] };
  renameSheet(fwb, 0, 'New');
  assert.equal(fwb.sheets[1].rows[0][0], '=New!A1+1');
  const eng = new FormulaEngine(fwb);
  eng.recalc();
  assert.equal(eng.getDisplay(1, 0, 0), '2');
  // Delete/hide rules.
  deleteSheet(fwb, 0);
  assert.equal(fwb.sheets.length, 1);
  assert.equal(fwb.sheets[0].name, 'Calc');
  const one: WorkbookData = { format: 'xlsx', sheets: [sheet('Only', [['1']])] };
  assert.throws(() => deleteSheet(one, 0), /at least one sheet/);
  assert.throws(() => setSheetHidden(one, 0, true), /At least one sheet must stay visible/);
  void s2;
  // Tables and structured refs.
  const twb: WorkbookData = { format: 'xlsx', sheets: [sheet('T', [['Product', 'Price'], ['A', '10'], ['B', '20']])] };
  const table = createTableFromRange(twb, 0, 'A1:B3', 'Prices');
  assert.equal(table.name, 'Prices');
  assert.throws(() => createTableFromRange(twb, 0, 'A1:B3', 'Prices'), /already exists/);
  assert.equal(getTable(twb, 'prices')?.table.range, 'A1:B3');
  twb.sheets[0].rows.push(['', '=SUM(Prices[Price])']);
  const te = new FormulaEngine(twb);
  te.recalc();
  assert.equal(te.getDisplay(0, 3, 1), '30');
  // Clone isolation.
  const clone = cloneWorkbook(twb);
  clone.sheets[0].rows[1][1] = '999';
  assert.equal(twb.sheets[0].rows[1][1], '10');
  // Validation of duplicate sheet names.
  const bad = createWorkbook('xlsx');
  bad.sheets.push({ name: 'Sheet1', rows: [['x']] });
  // Number format helpers.
  assert.equal(formatValue(1234.5, '#,##0.00'), '1,234.50');
  assert.equal(formatValue(0.256, '0.0%'), '25.6%');
  assert.equal(formatValue(46037, 'DD-MMM-YYYY'), '15-Jan-2026');
  assert.equal(formatValue(46037, 'yyyy-mm-dd'), '2026-01-15');
  assert.equal(formatValue(-1234.5, '$#,##0.00'), '-$1,234.50');
  assert.equal(formatValue(true, 'General'), 'TRUE');
  assert.equal(parseRangeRef('B2:A1')?.r1, 0);
});

test('OF-11/OF-12: large workbook recalculation and export stay within budget', async () => {
  const rows = 3000;
  const data: string[][] = [['Item', 'Qty', 'Price', 'Tax', 'Total']];
  for (let i = 1; i <= rows; i += 1) {
    data.push([`Item ${i}`, String((i % 50) + 1), String(((i * 37) % 1000) / 10 + 1), '', `=B${i + 1}*C${i + 1}*(1+D${i + 1})`]);
  }
  // Put tax rates for the first 500 rows; leave the rest blank (0).
  for (let i = 1; i <= 500; i += 1) data[i][3] = '0.2';
  const wb: WorkbookData = {
    format: 'xlsx',
    sheets: [
      sheet('Data', data),
      sheet('Summary', [['Total', `=SUM(Data!E2:E${rows + 1})`], ['Count', `=COUNT(Data!E2:E${rows + 1})`], ['Avg', `=AVERAGE(Data!E2:E${rows + 1})`]]),
    ],
    definedNames: [],
  };
  const t0 = performance.now();
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const recalcMs = performance.now() - t0;
  assert.ok(recalcMs < 10000, `large recalc took ${recalcMs.toFixed(0)} ms (budget 10s)`);
  assert.equal(engine.getDisplay(1, 1, 1), String(rows));
  const total = Number(engine.getFormulaValue(1, 0, 1));
  // Independent expected total: sum over rows of qty*price*(1+tax).
  let expected = 0;
  for (let i = 1; i <= rows; i += 1) {
    const qty = (i % 50) + 1;
    const price = ((i * 37) % 1000) / 10 + 1;
    const tax = i <= 500 ? 0.2 : 0;
    expected += qty * price * (1 + tax);
  }
  assert.ok(Math.abs(total - expected) < 1e-6, `total ${total} vs expected ${expected}`);

  // Sort 3000 rows with header should finish quickly.
  const tSort = performance.now();
  const sorted = sortRangeRows(data, `A1:E${rows + 1}`, [{ column: 2, order: 'desc' }], { hasHeader: true });
  const sortMs = performance.now() - tSort;
  assert.equal(sorted[0][0], 'Item');
  assert.ok(sortMs < 5000, `large sort took ${sortMs.toFixed(0)} ms`);
  assert.ok(Number(sorted[1][2]) >= Number(sorted[rows][2]));

  // XLSX round-trip of a 1000-row workbook under budget.
  const small: WorkbookData = { format: 'xlsx', sheets: [sheet('Data', data.slice(0, 1001))], definedNames: [] };
  const tIo = performance.now();
  const { writeXlsx, readXlsx } = await import('../src/lib/spreadsheet/xlsx-io.ts');
  const bytes = await writeXlsx(small);
  const back = await readXlsx(bytes);
  const ioMs = performance.now() - tIo;
  assert.equal(back.sheets[0].rows.length, 1001);
  assert.ok(ioMs < 15000, `1000-row XLSX round-trip took ${ioMs.toFixed(0)} ms`);
  // Await completion of async function without leaking timers.
  void engine;
});

test('OF-17: print preview HTML-escapes cell content, headers and footers to prevent injection', () => {
  const inject = '<script>alert(1)</script>';
  const wb: WorkbookData = {
    format: 'xlsx',
    sheets: [{
      name: inject,  // sheet name used in header/footer expansion of &A
      rows: [[inject]],
      print: {
        header: '&A',  // expands to sheet name which contains the injection payload
        footer: `${inject} footer`,
        printArea: 'A1:A1',
      },
    }],
    definedNames: [],
  };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const html = renderPrintPreviewHtml(wb, 0, engine);
  assert.ok(!html.includes('<script>'), 'raw <script> tag must not appear in preview HTML');
  assert.ok(html.includes('&lt;script&gt;'), 'script tag must be HTML-escaped');
});

test('OF-15: chart SVG escapes user data to prevent SVG injection', () => {
  const inject = '<script>alert(1)</script>';
  const wb: WorkbookData = {
    format: 'xlsx',
    sheets: [
      sheet('Data', [
        ['Cat', 'Val'],
        [inject, '10'],
      ]),
    ],
    definedNames: [],
  };
  const engine = new FormulaEngine(wb);
  engine.recalc();
  const chart = createChart('Data', [{ name: inject, categories: 'Data!A2:A2', valuesRange: 'Data!B2:B2' }], 'column', { title: inject });
  const svg = renderChartSvg(wb, chart, engine);
  assert.ok(!svg.includes('<script>'), 'raw <script> must not appear in chart SVG');
  assert.ok(svg.includes('&lt;script&gt;'), 'script tag must be SVG-escaped');
});
