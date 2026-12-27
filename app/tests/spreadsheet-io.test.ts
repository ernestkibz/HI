import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { readWorkbookFromBytes, writeWorkbookBytes, WorkbookFormatError, sheetToCsv } from '../src/lib/office-sheets.ts';
import { writeXlsx, readXlsx } from '../src/lib/spreadsheet/xlsx-io.ts';
import { writeOds, readOds } from '../src/lib/spreadsheet/ods-io.ts';
import { createTableFromRange, type WorkbookData } from '../src/lib/spreadsheet/model.ts';
import { FormulaEngine } from '../src/lib/spreadsheet/formula.ts';

function richWorkbook(): WorkbookData {
  const wb: WorkbookData = {
    format: 'xlsx',
    activeSheet: 0,
    definedNames: [{ name: 'SalesAmount', refersTo: 'Sales!B2:B4', sheet: 'Sales' }],
    sheets: [
      {
        name: 'Sales',
        rows: [
          ['Item', 'Amount', 'Date', 'Region'],
          ['Pen', '10', '=DATE(2026,1,15)', 'East'],
          ['Lamp', '40', '2026-02-20', 'West'],
          ['Ink', '25', '2026-03-05', 'East'],
          ['Total', '=SUM(B2:B4)', '', ''],
          ['Merged note', '', '', ''],
        ],
        frozenRows: 1,
        frozenColumns: 1,
        color: '#00AA00',
        rowHeights: { 0: 24 },
        colWidths: { 0: 140, 1: 90 },
        mergedCells: ['A6:D6'],
        cellFormats: {
          '0:0': { bold: true, fill: '#FFF2CC', hAlign: 'center', borders: { bottom: { style: 'thin', color: '#000000' } } },
          '1:1': { numFmt: '#,##0.00' },
          '1:2': { numFmt: 'DD-MMM-YYYY' },
          '4:1': { bold: true, italic: true, color: '#FF0000', numFmt: '#,##0.00' },
        },
        conditionalFormats: [
          { id: 'cf-1', type: 'colorScale', range: 'B2:B4', colorScale: { colors: ['F8696B', 'FFEB84', '63BE7B'] }, priority: 1 },
          { id: 'cf-2', type: 'dataBar', range: 'B2:B4', dataBar: { color: '638EC6', gradient: true }, priority: 2 },
          { id: 'cf-3', type: 'iconSet', range: 'B2:B4', iconSet: { set: '3TrafficLights' }, priority: 3 },
          { id: 'cf-4', type: 'greaterThan', range: 'B2:B4', value1: '20', style: { fill: '#FFC7CE', bold: true }, priority: 4 },
          { id: 'cf-5', type: 'duplicate', range: 'D2:D4', style: { textColor: '#9C0006' }, priority: 5 },
        ],
        validations: [
          { id: 'dv-1', range: 'D2:D4', type: 'list', formula1: 'East,West,North', allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Region', errorMessage: 'Pick a region' },
          { id: 'dv-2', range: 'B2:B4', type: 'whole', operator: 'between', formula1: '0', formula2: '100', showErrorMessage: true },
        ],
        charts: [
          {
            id: 'chart-1',
            name: 'Combo Chart',
            sheet: 'Sales',
            anchor: 'F2',
            type: 'combo',
            title: 'Sales by item',
            legend: 'bottom',
            series: [
              { name: 'Amount', categories: 'Sales!A2:A4', valuesRange: 'Sales!B2:B4', type: 'column', color: '3B82F6', dataLabels: true, trendline: { type: 'linear' } },
              { name: 'Mirror', categories: 'Sales!A2:A4', valuesRange: 'Sales!B2:B4', type: 'line', axis: 'secondary' },
            ],
          },
        ],
        pivots: [
          {
            id: 'pivot-1',
            name: 'Sales pivot',
            sheet: 'Sales',
            sourceSheet: 'Sales',
            sourceRange: 'A1:D4',
            rows: [{ field: 'Region' }],
            columns: [{ field: 'Date', group: 'month' }],
            values: [{ field: 'Amount', aggregate: 'sum', showAs: 'value', numberFormat: '#,##0.00' }],
            filters: [{ field: 'Item', values: ['Pen', 'Lamp', 'Ink'] }],
            anchor: 'F20',
          },
        ],
        sparklines: [
          { id: 'spark-1', sheet: 'Sales', cell: 'E2', range: 'B2:B4', type: 'line', markers: { high: true, low: true }, color: '#2563EB' },
        ],
        print: {
          printArea: 'A1:D6',
          orientation: 'landscape',
          pageSize: 'letter',
          fitToWidth: 1,
          header: '&A Sales',
          footer: 'Page &P of &N',
          pageBreaks: [5],
          showGridlines: true,
          showRowColHeadings: true,
        },
      },
      {
        name: 'Summary',
        rows: [
          ['Total', '=SUM(Sales!B2:B4)'],
          ['Named', '=SUM(SalesAmount)'],
          ['Spark', 'Batch'],
        ],
      },
      {
        name: 'Notes',
        rows: [['Line one\nLine two', 'Special: <tag> & "quotes" \'single\''], ['', '']],
        hidden: true,
      },
    ],
  };
  createTableFromRange(wb, 0, 'A1:D4', 'SalesTable');
  return wb;
}

for (const format of ['xlsx', 'ods'] as const) {
  test(`OF-11/OF-13..17: ${format.toUpperCase()} round-trip keeps sheets, formulas, formats, tables, CF, validation, charts, pivots, sparklines and print settings`, async () => {
    const original = richWorkbook();
    const bytes = await writeWorkbookBytes(original, format);
    assert.ok(bytes.length > 100);
    const reopened = await readWorkbookFromBytes(`book.${format}`, bytes);
    assert.equal(reopened.sheets.length, 3);
    assert.deepEqual(reopened.sheets.map((s) => s.name), ['Sales', 'Summary', 'Notes']);
    assert.equal(reopened.sheets[2].hidden, true);
    assert.equal(reopened.sheets[0].frozenRows, 1);
    assert.equal(reopened.sheets[0].frozenColumns, 1);
    assert.ok(['FF00AA00', '#00AA00'].includes(reopened.sheets[0].color || ''), `tab color kept, got ${reopened.sheets[0].color}`);
    assert.deepEqual(reopened.sheets[0].mergedCells, ['A6:D6']);
    assert.equal(reopened.sheets[0].colWidths?.[0], 140);
    assert.equal(reopened.sheets[0].rowHeights?.[0], 24);
    assert.ok(reopened.definedNames?.some((n) => n.name === 'SalesAmount' && n.refersTo.includes('B2:B4')));

    // Formats and number formats.
    const fmtHeader = reopened.sheets[0].cellFormats?.['0:0'];
    assert.equal(fmtHeader?.bold, true);
    assert.equal(fmtHeader?.hAlign, 'center');
    assert.ok(fmtHeader?.fill?.endsWith('FFF2CC'));
    assert.equal(fmtHeader?.borders?.bottom?.style, 'thin');
    assert.equal(reopened.sheets[0].cellFormats?.['1:1']?.numFmt, '#,##0.00');
    assert.equal(reopened.sheets[0].cellFormats?.['1:2']?.numFmt, 'DD-MMM-YYYY');
    assert.equal(reopened.sheets[0].cellFormats?.['4:1']?.italic, true);

    // Formula values survive.
    const engine = new FormulaEngine(reopened);
    engine.recalc();
    assert.equal(engine.getDisplay(0, 4, 1), '75.00', 'formatted SUM result after round-trip');
    assert.equal(engine.getDisplay(1, 0, 1), '75');
    assert.equal(engine.getDisplay(1, 1, 1), '75', 'defined name survives');
    assert.equal(engine.getDisplay(0, 1, 2), '15-Jan-2026', 'custom date format applied after round-trip');
    assert.equal(reopened.sheets[2].rows[0][0], 'Line one\nLine two');
    assert.equal(reopened.sheets[2].rows[0][1], 'Special: <tag> & "quotes" \'single\'');

    // Conditional formatting.
    const cf = reopened.sheets[0].conditionalFormats || [];
    assert.ok(cf.length >= 4, `expected conditional formats, got ${cf.length}`);
    const types = new Set(cf.map((rule) => rule.type));
    for (const needed of ['greaterThan', 'duplicate', 'dataBar', 'iconSet'] as const) assert.ok(types.has(needed), `missing CF ${needed}`);
    const cs = cf.find((rule) => rule.type === 'colorScale');
    assert.ok(cs === undefined || (cs.colorScale?.colors.length ?? 0) >= 2, 'color scale kept or downgraded safely');
    const gt = cf.find((rule) => rule.type === 'greaterThan');
    assert.equal(gt?.value1, '20');
    assert.ok(gt?.style?.fill?.endsWith('FFC7CE'));
    assert.equal(gt?.style?.bold, true);

    // Validations.
    const validations = reopened.sheets[0].validations || [];
    assert.ok(validations.some((v) => v.type === 'list' && v.formula1?.includes('East') && v.errorTitle === 'Region'));
    assert.ok(validations.some((v) => v.type === 'whole' && v.operator === 'between' && v.formula2 === '100'));

    // Table + structured ref evaluation in reopened workbook.
    const table = reopened.sheets[0].tables?.[0];
    assert.ok(table, 'table part should round-trip');
    assert.equal(table?.name, 'SalesTable');
    assert.equal(table?.range, 'A1:D4');
    assert.deepEqual(table?.columns.map((c) => c.name), ['Item', 'Amount', 'Date', 'Region']);

    // Charts.
    const charts = reopened.sheets[0].charts || [];
    assert.ok(charts.length >= 1, 'chart spec should round-trip');
    const chart = charts[0];
    assert.equal(chart.type, 'combo');
    assert.equal(chart.anchor, 'F2');
    assert.equal(chart.series.length, 2);
    assert.equal(chart.series[0].dataLabels, true);
    assert.equal(chart.series[0].trendline?.type, 'linear');
    assert.equal(chart.series[1].axis, 'secondary');
    assert.equal(chart.legend, 'bottom');

    // Sparklines.
    const spark = reopened.sheets[0].sparklines?.[0];
    assert.ok(spark, 'sparkline spec should round-trip');
    assert.equal(spark?.cell, 'E2');
    assert.equal(spark?.range, 'B2:B4');
    assert.equal(spark?.markers?.high, true);

    // Pivot specs (refresh after reopen).
    const pivot = reopened.sheets[0].pivots?.[0];
    assert.ok(pivot, 'pivot spec should round-trip');
    assert.equal(pivot?.sourceRange, 'A1:D4');
    assert.deepEqual(pivot?.rows, [{ field: 'Region' }]);
    assert.equal(pivot?.columns?.[0]?.group, 'month');
    assert.equal(pivot?.values?.[0]?.aggregate, 'sum');
    assert.equal(pivot?.filters?.[0]?.field, 'Item');

    // Print settings.
    const print = reopened.sheets[0].print || {};
    assert.equal(print.orientation, 'landscape');
    assert.equal(print.pageSize, 'letter');
    assert.equal(print.printArea, 'A1:D6');
    assert.equal(print.header, '&A Sales');
    assert.equal(print.footer, 'Page &P of &N');
    assert.deepEqual(print.pageBreaks, [5]);
    assert.equal(print.fitToWidth, 1);
    assert.equal(print.showGridlines, true);
    assert.equal(print.showRowColHeadings, true);
    assert.equal(reopened.activeSheet, 0);

    if (format === 'xlsx') {
      // Color scales survive in XLSX specifically.
      const csXlsx = cf.find((rule) => rule.type === 'colorScale');
      assert.ok(csXlsx, 'XLSX keeps color scale rules');
      assert.equal(csXlsx?.colorScale?.colors.length, 3);
      const icon = cf.find((rule) => rule.type === 'iconSet');
      assert.equal(icon?.iconSet?.set, '3TrafficLights');
    }
  });
}

test('OF-11: CSV import/export round-trip handles quotes, commas and newlines', async () => {
  const wb: WorkbookData = {
    format: 'csv',
    sheets: [{ name: 'Sheet1', rows: [['Name', 'Note', 'Value'], ['Alice, A.', 'Said "hi"', '10'], ['Bob', 'Line one\nLine two', '20.5']] }],
  };
  const bytes = await writeWorkbookBytes(wb, 'csv');
  const csv = new TextDecoder().decode(bytes);
  assert.ok(csv.includes('"Alice, A."'));
  const back = await readWorkbookFromBytes('data.csv', bytes);
  assert.deepEqual(back.sheets[0].rows, wb.sheets[0].rows);
  // TSV import.
  const tsv = new TextEncoder().encode('A\tB\n1\t2\n');
  const fromTsv = await readWorkbookFromBytes('data.tsv', tsv);
  assert.deepEqual(fromTsv.sheets[0].rows, [['A', 'B'], ['1', '2'], ['']]);
  assert.ok(sheetToCsv(wb.sheets[0]).includes('Line one'));
});

test('OF-11: direct writeXlsx/writeOds plus readXlsx/readOds accept minimal workbooks', async () => {
  const wb: WorkbookData = { format: 'xlsx', sheets: [{ name: 'Sheet1', rows: [['Hello', '42', '=B1*2'], ['=C1+1', '=SUM(B1:B1)', '']] }], definedNames: [], activeSheet: 0 };
  const xlsx = await writeXlsx(wb);
  const x = await readXlsx(xlsx);
  const ex = new FormulaEngine(x);
  ex.recalc();
  assert.equal(ex.getDisplay(0, 0, 0), 'Hello');
  assert.equal(ex.getDisplay(0, 0, 2), '84');
  assert.equal(ex.getDisplay(0, 1, 0), '85');
  assert.equal(ex.getDisplay(0, 1, 1), '42');
  const ods = await writeOds(wb);
  const o = await readOds(ods);
  const eo = new FormulaEngine(o);
  eo.recalc();
  assert.equal(eo.getDisplay(0, 0, 0), 'Hello');
  assert.equal(eo.getDisplay(0, 0, 2), '84');
  assert.equal(eo.getDisplay(0, 1, 0), '85');
  assert.equal(eo.getDisplay(0, 1, 1), '42');
});

test('OF-11: malformed and unsupported files are rejected with safe errors', async () => {
  const garbage = new Uint8Array([0x50, 0x4b, 0x00, 0x01, 0xff, 0xfe, 0x13, 0x37]);
  await assert.rejects(() => readWorkbookFromBytes('broken.xlsx', garbage), WorkbookFormatError);
  await assert.rejects(() => readXlsx(garbage), WorkbookFormatError);
  await assert.rejects(() => readOds(garbage), WorkbookFormatError);

  // A valid zip that is not a workbook.
  const notBook = new JSZip();
  notBook.file('hello.txt', 'not a workbook');
  const notBookBytes = await notBook.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => readXlsx(notBookBytes), WorkbookFormatError);
  await assert.rejects(() => readOds(notBookBytes), WorkbookFormatError);

  // XLSX missing its worksheet part.
  const partial = new JSZip();
  partial.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  partial.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>');
  partial.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  const partialBytes = await partial.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => readXlsx(partialBytes), WorkbookFormatError);

  // Malformed XML inside an otherwise valid package.
  const badXml = new JSZip();
  badXml.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  badXml.file('xl/workbook.xml', '<workbook><sheets><sheet name="Sheet1" r:id="rId1"/></sheets>');
  badXml.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  badXml.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row><c><v>1</v></c></row>');
  const badXmlBytes = await badXml.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => readXlsx(badXmlBytes), WorkbookFormatError);

  // ODS without content.xml.
  const odsMissing = new JSZip();
  odsMissing.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet');
  const odsMissingBytes = await odsMissing.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => readOds(odsMissingBytes), WorkbookFormatError);

  // Unsupported extensions.
  await assert.rejects(() => readWorkbookFromBytes('legacy.xls', new Uint8Array([1, 2, 3])), (err: unknown) => err instanceof WorkbookFormatError && /Legacy \.xls/.test(err.message));
  await assert.rejects(() => readWorkbookFromBytes('document.pdf', new Uint8Array([1, 2, 3])), WorkbookFormatError);
  // Empty XLSX bytes.
  await assert.rejects(() => readWorkbookFromBytes('empty.xlsx', new Uint8Array(0)), WorkbookFormatError);
});

test('OF-11: XLSX package size limit rejects oversized files before decompression', async () => {
  // Craft a Uint8Array larger than 100 MB; readXlsx should reject before attempting to parse.
  const big = new Uint8Array(101 * 1024 * 1024);
  await assert.rejects(
    () => readXlsx(big),
    (err: unknown) => err instanceof WorkbookFormatError && /100 MB/.test((err as WorkbookFormatError).message),
  );
});

test('OF-11: ODS package size limit rejects oversized files before decompression', async () => {
  const big = new Uint8Array(101 * 1024 * 1024);
  await assert.rejects(
    () => readOds(big),
    (err: unknown) => err instanceof WorkbookFormatError && /100 MB/.test((err as WorkbookFormatError).message),
  );
});
