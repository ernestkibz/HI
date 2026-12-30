import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZip,
  crc32,
  sheetToWorksheetXml,
  sheetToXlsx,
  splitCellRef,
} from './xlsxWriter';
import type { SheetDocumentState } from './sheetsDocument';

const state: SheetDocumentState = {
  title: 'Budget',
  grid: { A1: 'Item', B1: 'Cost', A2: 'Tea', B2: '=2*3', A3: 'a<b & "c"' },
};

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
  const xml = sheetToWorksheetXml(state);
  assert.match(xml, /<c r="A1" t="inlineStr"><is><t>Item<\/t><\/is><\/c>/);
  assert.match(xml, /<c r="B2"><f>2\*3<\/f><v>6<\/v><\/c>/);
  assert.match(xml, /a&lt;b &amp; &quot;c&quot;/);
  assert.match(xml, /<row r="1">.*<\/row><row r="2">/);
});

test('sheetToXlsx contains the five required parts', () => {
  const parts = readZip(sheetToXlsx(state));
  assert.deepEqual(Object.keys(parts).sort(), [
    '[Content_Types].xml',
    '_rels/.rels',
    'xl/_rels/workbook.xml.rels',
    'xl/workbook.xml',
    'xl/worksheets/sheet1.xml',
  ]);
  const sheet = new TextDecoder().decode(parts['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /Tea/);
  assert.match(sheet, /<v>6<\/v>/);
  assert.match(new TextDecoder().decode(parts['xl/workbook.xml']), /Sheet1/);
});

test('charts add native DrawingML parts with cached data and relationships', () => {
  const withCharts: SheetDocumentState = {
    title: 'Budget',
    grid: { A1: 'Month', B1: 'Sales', A2: 'Jan', B2: '10', A3: 'Feb', B3: '20' },
    charts: [{ id: 'chart-1', kind: 'bar', title: 'Sales <2026>', range: 'A1:B3' }],
  };
  const parts = readZip(sheetToXlsx(withCharts));
  assert.ok(parts['xl/charts/chart1.xml']);
  assert.ok(parts['xl/drawings/drawing1.xml']);
  assert.ok(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.ok(parts['xl/worksheets/_rels/sheet1.xml.rels']);

  const chart = new TextDecoder().decode(parts['xl/charts/chart1.xml']);
  assert.match(chart, /<c:barChart>/);
  assert.match(chart, /<a:t>Sales &lt;2026&gt;<\/a:t>/);
  assert.match(chart, /'Sheet1'!\$A\$2:\$A\$3/);
  assert.match(chart, /'Sheet1'!\$B\$2:\$B\$3/);
  assert.match(chart, /<c:numCache>.*<c:ptCount val="2"\/>.*<c:v>10<\/c:v>.*<c:v>20<\/c:v>/);
  assert.match(chart, /<c:f>'Sheet1'!\$B\$1<\/c:f>/);

  const sheet = new TextDecoder().decode(parts['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<drawing r:id="rId1"\/>/);
  const drawing = new TextDecoder().decode(parts['xl/drawings/drawing1.xml']);
  assert.match(drawing, /r:id="rId1"/);
  const rels = new TextDecoder().decode(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.match(rels, /Target="\.\.\/charts\/chart1\.xml"/);
  const contentTypes = new TextDecoder().decode(parts['[Content_Types].xml']);
  assert.match(contentTypes, /PartName="\/xl\/charts\/chart1\.xml"/);
  assert.match(contentTypes, /PartName="\/xl\/drawings\/drawing1\.xml"/);
});

test('pie charts emit one series and line charts emit line chart markup', () => {
  const base = { title: 'Budget', grid: { A1: 'K', B1: 'V', C1: 'W', A2: 'a', B2: '1', C2: '2', A3: 'b', B3: '3', C3: '4' } };
  const parts = readZip(
    sheetToXlsx({
      ...base,
      charts: [
        { id: 'c1', kind: 'pie', title: 'Share', range: 'A1:C3' },
        { id: 'c2', kind: 'line', title: 'Trend', range: 'A1:C3' },
      ],
    }),
  );
  const pie = new TextDecoder().decode(parts['xl/charts/chart1.xml']);
  assert.match(pie, /<c:pieChart>/);
  assert.equal((pie.match(/<c:ser>/g) ?? []).length, 1);
  assert.match(pie, /<c:legend>/);
  const line = new TextDecoder().decode(parts['xl/charts/chart2.xml']);
  assert.match(line, /<c:lineChart>/);
  assert.equal((line.match(/<c:ser>/g) ?? []).length, 2);
  assert.match(line, /<c:catAx>/);
  const drawing = new TextDecoder().decode(parts['xl/drawings/drawing1.xml']);
  assert.equal((drawing.match(/<xdr:twoCellAnchor /g) ?? []).length, 2);
  const rels = new TextDecoder().decode(parts['xl/drawings/_rels/drawing1.xml.rels']);
  assert.match(rels, /chart2\.xml/);
});

test('buildZip ends with an end-of-central-directory record', () => {
  const zip = buildZip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 14, true), 1);
});
