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

test('buildZip ends with an end-of-central-directory record', () => {
  const zip = buildZip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 14, true), 1);
});
