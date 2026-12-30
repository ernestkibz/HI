import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZip,
  crc32,
  sheetToWorksheetXml,
  sheetToXlsx,
  splitCellRef,
} from './xlsxWriter';
import { defaultSheet, type SheetDocumentState } from './sheetsDocument';

const state: SheetDocumentState = {
  title: 'Budget',
  sheets: [
    {
      ...defaultSheet(),
      grid: { A1: 'Item', B1: 'Cost', A2: 'Tea', B2: '=2*3', A3: 'a<b & "c"' },
    },
  ],
};

function singleSheet(
  grid: Record<string, string>,
  charts: SheetDocumentState['sheets'][number]['charts'] = [],
): SheetDocumentState {
  return {
    title: 'Budget',
    sheets: [{ id: 'sheet-1', name: 'Sheet1', grid, charts }],
  };
}

function readZip(bytes: Uint8Array): Record<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Record<string, Uint8Array> = {};
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const crc = view.getUint32(offset + 14, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    assert.equal(method, 0, 'entries are stored, not compressed');
    assert.equal(crc32(data), crc, `crc mismatch for ${name}`);
    out[name] = data;
    offset = start + size;
  }
  return out;
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test('splitCellRef maps references to 1-based columns and rows', () => {
  assert.deepEqual(splitCellRef('A1'), { column: 1, row: 1 });
  assert.deepEqual(splitCellRef('Z9'), { column: 26, row: 9 });
  assert.deepEqual(splitCellRef('AB12'), { column: 28, row: 12 });
  assert.equal(splitCellRef('not-a-cell'), null);
});

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('sheetToWorksheetXml writes inline strings, numbers and escaped text', () => {
  const xml = sheetToWorksheetXml(state.sheets[0]);
  assert.match(xml, /<c r="A1" t="inlineStr"><is><t>Item<\/t><\/is><\/c>/);
  assert.match(xml, /<c r="B2"><f>2\*3<\/f><v>6<\/v><\/c>/);
  assert.match(xml, /a&lt;b &amp; &quot;c&quot;/);
  assert.match(xml, /<row r="1">.*<\/row><row r="2">/);
  assert.doesNotMatch(xml, /<drawing/);
});

test('sheetToXlsx contains the required parts and the workbook title', () => {
  const parts = readZip(sheetToXlsx(state));
  assert.deepEqual(Object.keys(parts).sort(), [
    '[Content_Types].xml',
    '_rels/.rels',
    'docProps/core.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/workbook.xml',
    'xl/worksheets/sheet1.xml',
  ]);
  const sheet = decode(parts['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /Tea/);
  assert.match(sheet, /<v>6<\/v>/);
  assert.match(decode(parts['xl/workbook.xml']), /<sheet name="Sheet1" sheetId="1" r:id="rId1"\/>/);
  assert.match(decode(parts['docProps/core.xml']), /<dc:title>Budget<\/dc:title>/);
});

test('a multi-sheet workbook writes every sheet, evaluates cross-sheet formulas and escapes names', () => {
  const workbook: SheetDocumentState = {
    title: 'Annual & budget',
    sheets: [
      { id: 'sheet-1', name: 'Sales', grid: { A1: 'Jan', B1: '10' }, charts: [] },
      {
        id: 'sheet-2',
        name: "Q1's Data",
        grid: { A1: '=Sales!B1*2', A2: "=SUM('Q1''s Data'!B1:B2)+1", B1: '4', B2: '6' },
        charts: [],
      },
      { id: 'sheet-3', name: 'Notes', grid: { A1: 'Plain' }, charts: [] },
    ],
  };
  const parts = readZip(sheetToXlsx(workbook));
  const workbookXml = decode(parts['xl/workbook.xml']);
  assert.match(workbookXml, /<sheet name="Sales" sheetId="1" r:id="rId1"\/>/);
  assert.match(workbookXml, /<sheet name="Q1's Data" sheetId="2" r:id="rId2"\/>/);
  assert.match(workbookXml, /<sheet name="Notes" sheetId="3" r:id="rId3"\/>/);

  const rels = decode(parts['xl/_rels/workbook.xml.rels']);
  assert.match(rels, /Id="rId1"[^>]*Target="worksheets\/sheet1\.xml"/);
  assert.match(rels, /Id="rId2"[^>]*Target="worksheets\/sheet2\.xml"/);
  assert.match(rels, /Id="rId3"[^>]*Target="worksheets\/sheet3\.xml"/);

  const contentTypes = decode(parts['[Content_Types].xml']);
  assert.match(contentTypes, /\/xl\/worksheets\/sheet3\.xml/);

  const second = decode(parts['xl/worksheets/sheet2.xml']);
  // Cross-sheet references evaluate to cached values.
  assert.match(second, /<c r="A1"><f>Sales!B1\*2<\/f><v>20<\/v><\/c>/);
  assert.match(second, /<c r="A2"><f>SUM\('Q1''s Data'!B1:B2\)\+1<\/f><v>11<\/v><\/c>/);
  assert.match(decode(parts['xl/worksheets/sheet3.xml']), /Plain/);
  assert.match(decode(parts['docProps/core.xml']), /<dc:title>Annual &amp; budget<\/dc:title>/);
});

test('charts add native DrawingML parts with cached data and relationships', () => {
  const withCharts = singleSheet(
    { A1: 'Month', B1: 'Sales', A2: 'Jan', B2: '10', A3: 'Feb', B3: '20' },
    [{ id: 'chart-1', kind: 'bar', title: 'Sales <2026>', range: 'A1:B3' }],
  );
  const parts = readZip(sheetToXlsx(withCharts));
  assert.ok(parts['xl/charts/chart1.xml']);
  assert.ok(parts['xl/drawings/drawing1.xml']);
  assert.ok(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.ok(parts['xl/worksheets/_rels/sheet1.xml.rels']);

  const chart = decode(parts['xl/charts/chart1.xml']);
  assert.match(chart, /<c:barChart>/);
  assert.match(chart, /<a:t>Sales &lt;2026&gt;<\/a:t>/);
  assert.match(chart, /'Sheet1'!\$A\$2:\$A\$3/);
  assert.match(chart, /'Sheet1'!\$B\$2:\$B\$3/);
  assert.match(chart, /<c:numCache>.*<c:ptCount val="2"\/>.*<c:v>10<\/c:v>.*<c:v>20<\/c:v>/);
  assert.match(chart, /<c:f>'Sheet1'!\$B\$1<\/c:f>/);

  const sheet = decode(parts['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<drawing r:id="rId1"\/>/);
  const drawing = decode(parts['xl/drawings/drawing1.xml']);
  assert.match(drawing, /r:id="rId1"/);
  const rels = decode(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.match(rels, /Target="\.\.\/charts\/chart1\.xml"/);
  const contentTypes = decode(parts['[Content_Types].xml']);
  assert.match(contentTypes, /PartName="\/xl\/charts\/chart1\.xml"/);
  assert.match(contentTypes, /PartName="\/xl\/drawings\/drawing1\.xml"/);
});

test('pie charts emit one series and line charts emit line chart markup', () => {
  const parts = readZip(
    sheetToXlsx(
      singleSheet(
        { A1: 'K', B1: 'V', C1: 'W', A2: 'a', B2: '1', C2: '2', A3: 'b', B3: '3', C3: '4' },
        [
          { id: 'c1', kind: 'pie', title: 'Share', range: 'A1:C3' },
          { id: 'c2', kind: 'line', title: 'Trend', range: 'A1:C3' },
        ],
      ),
    ),
  );
  const pie = decode(parts['xl/charts/chart1.xml']);
  assert.match(pie, /<c:pieChart>/);
  assert.equal((pie.match(/<c:ser>/g) ?? []).length, 1);
  assert.match(pie, /<c:legend>/);
  const line = decode(parts['xl/charts/chart2.xml']);
  assert.match(line, /<c:lineChart>/);
  assert.equal((line.match(/<c:ser>/g) ?? []).length, 2);
  assert.match(line, /<c:catAx>/);
  const drawing = decode(parts['xl/drawings/drawing1.xml']);
  assert.equal((drawing.match(/<xdr:twoCellAnchor /g) ?? []).length, 2);
  const rels = decode(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.match(rels, /chart2\.xml/);
});

test('charts on multiple sheets get their own drawings and global chart numbers', () => {
  const workbook: SheetDocumentState = {
    title: 'Charts',
    sheets: [
      {
        id: 'sheet-1',
        name: 'One',
        grid: { A1: 'K', B1: 'V', A2: 'a', B2: '1' },
        charts: [{ id: 'chart-1', kind: 'bar', title: 'First', range: 'A1:B2' }],
      },
      {
        id: 'sheet-2',
        name: 'Two',
        grid: { A1: 'K', B1: 'V', A2: 'b', B2: '2' },
        charts: [{ id: 'chart-1', kind: 'pie', title: 'Second', range: 'A1:B2' }],
      },
    ],
  };
  const parts = readZip(sheetToXlsx(workbook));
  assert.ok(parts['xl/drawings/drawing1.xml']);
  assert.ok(parts['xl/drawings/drawing2.xml']);
  assert.ok(parts['xl/charts/chart1.xml']);
  assert.ok(parts['xl/charts/chart2.xml']);
  assert.ok(parts['xl/worksheets/_rels/sheet1.xml.rels']);
  const sheet2Rels = decode(parts['xl/worksheets/_rels/sheet2.xml.rels']);
  assert.match(sheet2Rels, /Target="\.\.\/drawings\/drawing2\.xml"/);
  const drawing2Rels = decode(parts['xl/drawings/_rels/drawing2.xml.rels']);
  assert.match(drawing2Rels, /Target="\.\.\/charts\/chart2\.xml"/);
  const chart2 = decode(parts['xl/charts/chart2.xml']);
  assert.match(chart2, /'Two'!\$A\$2:\$A\$2/);
  assert.match(chart2, /<c:pieChart>/);
  const contentTypes = decode(parts['[Content_Types].xml']);
  assert.match(contentTypes, /PartName="\/xl\/drawings\/drawing2\.xml"/);
  assert.match(contentTypes, /PartName="\/xl\/charts\/chart2\.xml"/);
});

test('cell formats write xl/styles.xml, fonts, number formats and styled cells', () => {
  const workbook: SheetDocumentState = {
    title: 'Styled',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: { A1: 'Item', B1: '12.5', C1: '=B1*2' },
        charts: [],
        formats: {
          A1: { bold: true },
          B1: { italic: true, format: 'currency' },
          C1: { bold: true, italic: true, format: 'percent' },
          D1: { italic: true, format: 'number' },
        },
      },
    ],
  };
  const parts = readZip(sheetToXlsx(workbook));
  assert.ok(parts['xl/styles.xml']);
  const styles = decode(parts['xl/styles.xml']);
  assert.match(styles, /<numFmt numFmtId="164" formatCode="\$#,##0\.00"\/>/);
  assert.match(styles, /<numFmt numFmtId="165" formatCode="0\.0%"\/>/);
  assert.match(styles, /<numFmt numFmtId="166" formatCode="#,##0\.00"\/>/);
  assert.match(styles, /<font><b\/><sz val="11"\/><name val="Calibri"\/><\/font>/);
  assert.match(styles, /<font><i\/><sz val="11"\/><name val="Calibri"\/><\/font>/);
  assert.match(styles, /<font><b\/><i\/><sz val="11"\/><name val="Calibri"\/><\/font>/);
  const xfs = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(styles);
  assert.equal(xfs?.[1], '5');

  const sheet = decode(parts['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<c r="A1" s="1" t="inlineStr"><is><t>Item<\/t><\/is><\/c>/);
  assert.match(sheet, /<c r="B1" s="2"><v>12\.5<\/v><\/c>/);
  assert.match(sheet, /<c r="C1" s="3"><f>B1\*2<\/f><v>25<\/v><\/c>/);
  assert.match(sheet, /<c r="D1" s="4"\/>/);

  const contentTypes = decode(parts['[Content_Types].xml']);
  assert.match(
    contentTypes,
    /<Override PartName="\/xl\/styles\.xml" ContentType="application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.styles\+xml"\/>/,
  );
  const rels = decode(parts['xl/_rels/workbook.xml.rels']);
  assert.match(rels, /Id="rId2"[^>]*Target="styles\.xml"/);
});

test('buildZip ends with an end-of-central-directory record', () => {
  const zip = buildZip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 14, true), 1);
});
