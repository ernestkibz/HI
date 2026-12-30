/**
 * Minimal XLSX writer (M1, original HI-authored code, no third-party library).
 *
 * Produces a valid .xlsx package: a stored (uncompressed) ZIP container with
 * the four required parts and one worksheet holding the evaluated cell values
 * of a Hi Sheets document.
 */

import type { SheetDocumentState } from './sheetsDocument';
import { evaluateCell, formatCellValue } from '../utils/spreadsheetEngine';
import { buildChartParts, chartContentTypeOverrides } from './xlsxCharts';

export function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Split a cell reference like `AB12` into a 1-based column and row. */
export function splitCellRef(ref: string): { column: number; row: number } | null {
  const match = /^([A-Z]+)([1-9][0-9]*)$/.exec(ref.toUpperCase());
  if (!match) return null;
  let column = 0;
  for (const char of match[1]) column = column * 26 + (char.charCodeAt(0) - 64);
  return { column, row: Number(match[2]) };
}

/** Build the worksheet XML body for a document's evaluated values. */
export function sheetToWorksheetXml(state: SheetDocumentState): string {
  const rows = new Map<
    number,
    Array<{ column: number; ref: string; value: string; formula: string | null }>
  >();
  for (const ref of Object.keys(state.grid)) {
    const position = splitCellRef(ref);
    if (!position) continue;
    const raw = String(state.grid[ref] ?? '');
    const formula = raw.startsWith('=') && raw.length > 1 ? raw.slice(1) : null;
    const value = String(formatCellValue(evaluateCell(ref, state.grid), 'general'));
    if (value === '' && formula === null) continue;
    const list = rows.get(position.row) ?? [];
    list.push({ column: position.column, ref, value, formula });
    rows.set(position.row, list);
  }

  const rowNumbers = [...rows.keys()].sort((a, b) => a - b);
  const rowXml: string[] = [];
  for (const rowNumber of rowNumbers) {
    const cells = rows.get(rowNumber)!.sort((a, b) => a.column - b.column);
    const cellXml = cells
      .map((cell) => {
        const numeric = /^-?\d+(\.\d+)?$/.test(cell.value.trim());
        if (cell.formula !== null) {
          const formulaXml = `<f>${xmlEscape(cell.formula)}</f>`;
          if (numeric) return `<c r="${cell.ref}">${formulaXml}<v>${cell.value.trim()}</v></c>`;
          return `<c r="${cell.ref}" t="str">${formulaXml}<v>${xmlEscape(cell.value)}</v></c>`;
        }
        if (numeric) return `<c r="${cell.ref}"><v>${cell.value.trim()}</v></c>`;
        return `<c r="${cell.ref}" t="inlineStr"><is><t>${xmlEscape(cell.value)}</t></is></c>`;
      })
      .join('');
    rowXml.push(`<row r="${rowNumber}">${cellXml}</row>`);
  }

  const drawing = (state.charts?.length ?? 0) > 0 ? '<drawing r:id="rId1"/>' : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheetData>${rowXml.join('')}</sheetData>${drawing}</worksheet>`
  );
}

function contentTypesXml(chartCount: number): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    chartContentTypeOverrides(chartCount) +
    '</Types>'
  );
}

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '</Relationships>';

const WORKBOOK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
  '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';

const WORKBOOK_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
  '</Relationships>';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Build a stored (method 0) ZIP archive from named parts. */
export function buildZip(entries: ZipEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true); // stored
    view.setUint16(10, 0, true); // time
    view.setUint16(12, 0x21, true); // date: 1980-01-01
    view.setUint32(14, crc, true);
    view.setUint32(18, entry.data.length, true);
    view.setUint32(22, entry.data.length, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, entry.data);

    const centralRecord = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralRecord.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, entry.data.length, true);
    centralView.setUint32(24, entry.data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralRecord.set(nameBytes, 46);
    central.push(centralRecord);

    offset += local.length + entry.data.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);

  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let position = 0;
  for (const part of [...chunks, ...central, end]) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

/** Export a Hi Sheets document as .xlsx bytes. */
export function sheetToXlsx(state: SheetDocumentState): Uint8Array {
  const chartParts = buildChartParts(state);
  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: utf8(contentTypesXml(chartParts?.chartXmls.length ?? 0)) },
    { name: '_rels/.rels', data: utf8(ROOT_RELS) },
    { name: 'xl/workbook.xml', data: utf8(WORKBOOK) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8(WORKBOOK_RELS) },
    { name: 'xl/worksheets/sheet1.xml', data: utf8(sheetToWorksheetXml(state)) },
  ];
  if (chartParts) {
    entries.push(
      { name: 'xl/worksheets/_rels/sheet1.xml.rels', data: utf8(chartParts.sheetRelsXml) },
      { name: 'xl/drawings/drawing1.xml', data: utf8(chartParts.drawingXml) },
      { name: 'xl/drawings/_rels/drawing1.xml.rels', data: utf8(chartParts.drawingRelsXml) },
      ...chartParts.chartXmls.map((xml, index) => ({
        name: `xl/charts/chart${index + 1}.xml`,
        data: utf8(xml),
      })),
    );
  }
  return buildZip(entries);
}
