import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildZip } from './xlsxWriter';
import { readZip, ZipReadError } from './zipReader';

const utf8 = (value: string) => new TextEncoder().encode(value);

test('a stored ZIP written by the HI writer reads back member for member', () => {
  const packageBytes = buildZip([
    { name: 'a.txt', data: utf8('alpha') },
    { name: 'dir/b.bin', data: new Uint8Array([0, 1, 2, 255]) },
  ]);

  const members = readZip(packageBytes);
  assert.deepEqual([...members.keys()], ['a.txt', 'dir/b.bin']);
  assert.equal(new TextDecoder().decode(members.get('a.txt')), 'alpha');
  assert.deepEqual([...(members.get('dir/b.bin') ?? [])], [0, 1, 2, 255]);
});

test('a deflate-compressed XLSX package written by another tool is read', () => {
  const bytes = new Uint8Array(readFileSync('test-fixtures/openpyxl-sample.xlsx'));
  const members = readZip(bytes);

  assert.ok(members.has('xl/workbook.xml'));
  assert.ok(members.has('xl/worksheets/sheet1.xml'));
  const sheet = new TextDecoder().decode(members.get('xl/worksheets/sheet1.xml'));
  assert.match(sheet, /<worksheet/);
  assert.match(sheet, /Budget|Item|Rent/);
});

test('a file that is not a ZIP archive is refused with a clear error', () => {
  assert.throws(() => readZip(utf8('this is not a zip file at all, just some text text text')), ZipReadError);
});
