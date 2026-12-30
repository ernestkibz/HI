/**
 * Minimal XLSX writer (original HI-authored code, no third-party library).
 *
 * Produces a valid .xlsx package: a stored (uncompressed) ZIP container with
 * the workbook, one worksheet per Hi Sheets sheet, the evaluated cell values
 * and formulas, the workbook title and any native charts.
 */

import type {
  CellFormat,
  CellNumberFormat,
  SheetDocumentState,
  SheetTab,
} from './sheetsDocument';
import { normalizeSheetState, sheetResolver } from './sheetsDocument';
import { evaluateCell, formatCellValue, type SheetResolver } from '../utils/spreadsheetEngine';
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

export interface StyleIndexer {
  indexFor(format?: CellFormat): number;
}

export interface WorkbookStyles extends StyleIndexer {
  readonly used: boolean;
  stylesXml(): string;
}

const NUMBER_FORMAT_CODES: Record<Exclude<CellNumberFormat, 'general'>, string> = {
  currency: '$#,##0.00',
  percent: '0.0%',
  number: '#,##0.00',
};
const NUMBER_FORMAT_IDS: Record<CellNumberFormat, number> = {
  general: 0,
  currency: 164,
  percent: 165,
  number: 166,
};

/** Collects the fonts, number formats and cell formats used by a workbook. */
class WorkbookStyleRegistry implements WorkbookStyles {
  private readonly fonts: Array<{ bold: boolean; italic: boolean }> = [{ bold: false, italic: false }];
  private readonly fontIndex = new Map<string, number>([['0:0', 0]]);
  private readonly xfs: Array<{ numFmtId: number; fontId: number }> = [{ numFmtId: 0, fontId: 0 }];
  private readonly xfIndex = new Map<string, number>([['0:0', 0]]);

  get used(): boolean {
    return this.xfs.length > 1;
  }

  indexFor(format?: CellFormat): number {
    if (!format) return 0;
    const bold = format.bold === true;
    const italic = format.italic === true;
    const numFmtId = NUMBER_FORMAT_IDS[format.format ?? 'general'];
    if (!bold && !italic && numFmtId === 0) return 0;
    const fontKey = `${bold ? 1 : 0}:${italic ? 1 : 0}`;
    let fontId = this.fontIndex.get(fontKey);
    if (fontId === undefined) {
      fontId = this.fonts.length;
      this.fonts.push({ bold, italic });
      this.fontIndex.set(fontKey, fontId);
    }
    const xfKey = `${numFmtId}:${fontId}`;
    let index = this.xfIndex.get(xfKey);
    if (index === undefined) {
      index = this.xfs.length;
      this.xfs.push({ numFmtId, fontId });
      this.xfIndex.set(xfKey, index);
    }
    return index;
  }

  stylesXml(): string {
    const numFmts =
      `<numFmts count="${Object.keys(NUMBER_FORMAT_CODES).length}">` +
      (
        Object.entries(NUMBER_FORMAT_CODES) as Array<
          [Exclude<CellNumberFormat, 'general'>, string]
        >
      )
        .map(
          ([kind, code]) =>
            `<numFmt numFmtId="${NUMBER_FORMAT_IDS[kind]}" formatCode="${xmlEscape(code)}"/>`,
        )
        .join('') +
      '</numFmts>';
    const fonts = this.fonts
      .map((font) => {
        let inner = '';
        if (font.bold) inner += '<b/>';
        if (font.italic) inner += '<i/>';
        inner += '<sz val="11"/><name val="Calibri"/>';
        return `<font>${inner}</font>`;
      })
      .join('');
    const xfs = this.xfs
      .map((xf) => {
        let attrs = `numFmtId="${xf.numFmtId}" fontId="${xf.fontId}" fillId="0" borderId="0" xfId="0"`;
        if (xf.numFmtId !== 0) attrs += ' applyNumberFormat="1"';
        if (xf.fontId !== 0) attrs += ' applyFont="1"';
        return `<xf ${attrs}/>`;
      })
      .join('');
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmts +
      `<fonts count="${this.fonts.length}">${fonts}</fonts>` +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${xfs}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

export function createWorkbookStyles(): WorkbookStyles {
  return new WorkbookStyleRegistry();
}

/** Build the worksheet XML body for one sheet's evaluated values and formulas. */
export function sheetToWorksheetXml(
  sheet: Pick<SheetTab, 'grid'> & { formats?: Record<string, CellFormat> },
  options: { hasDrawing?: boolean; resolver?: SheetResolver; styles?: StyleIndexer } = {},
): string {
  const grid = sheet.grid ?? {};
  const formats = sheet.formats ?? {};
  const styles = options.styles ?? createWorkbookStyles();
  interface RowCell {
    column: number;
    ref: string;
    value: string;
    formula: string | null;
    format?: CellFormat;
  }
  const rows = new Map<number, RowCell[]>();
  const present = new Set<string>();
  for (const ref of Object.keys(grid)) {
    const position = splitCellRef(ref);
    if (!position) continue;
    present.add(ref.toUpperCase());
    const raw = String(grid[ref] ?? '');
    const formula = raw.startsWith('=') && raw.length > 1 ? raw.slice(1) : null;
    const value = String(
      formatCellValue(evaluateCell(ref, grid, new Set(), options.resolver), 'general'),
    );
    if (value === '' && formula === null) continue;
    const list = rows.get(position.row) ?? [];
    list.push({
      column: position.column,
      ref,
      value,
      formula,
      format: formats[ref.toUpperCase()],
    });
    rows.set(position.row, list);
  }
  // A formatted cell with no value still exports its style.
  for (const ref of Object.keys(formats)) {
    if (present.has(ref.toUpperCase())) continue;
    const position = splitCellRef(ref);
    if (!position) continue;
    const list = rows.get(position.row) ?? [];
    list.push({ column: position.column, ref, value: '', formula: null, format: formats[ref] });
    rows.set(position.row, list);
  }

  const rowNumbers = [...rows.keys()].sort((a, b) => a - b);
  const rowXml: string[] = [];
  for (const rowNumber of rowNumbers) {
    const cells = rows.get(rowNumber)!.sort((a, b) => a.column - b.column);
    const cellXml = cells
      .map((cell) => {
        const styleIndex = styles.indexFor(cell.format);
        const s = styleIndex > 0 ? ` s="${styleIndex}"` : '';
        const numeric = /^-?\d+(\.\d+)?$/.test(cell.value.trim());
        if (cell.formula !== null) {
          const formulaXml = `<f>${xmlEscape(cell.formula)}</f>`;
          if (numeric) return `<c r="${cell.ref}"${s}>${formulaXml}<v>${cell.value.trim()}</v></c>`;
          return `<c r="${cell.ref}"${s} t="str">${formulaXml}<v>${xmlEscape(cell.value)}</v></c>`;
        }
        if (cell.value === '') return `<c r="${cell.ref}"${s}/>`;
        if (numeric) return `<c r="${cell.ref}"${s}><v>${cell.value.trim()}</v></c>`;
        return `<c r="${cell.ref}"${s} t="inlineStr"><is><t>${xmlEscape(cell.value)}</t></is></c>`;
      })
      .join('');
    rowXml.push(`<row r="${rowNumber}">${cellXml}</row>`);
  }

  const drawing = options.hasDrawing ? '<drawing r:id="rId1"/>' : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheetData>${rowXml.join('')}</sheetData>${drawing}</worksheet>`
  );
}

function contentTypesXml(
  sheetCount: number,
  drawingCount: number,
  chartCount: number,
  withStyles: boolean,
): string {
  let sheetOverrides = '';
  for (let index = 1; index <= sheetCount; index += 1) {
    sheetOverrides += `<Override PartName="/xl/worksheets/sheet${index}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
  }
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheetOverrides +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    (withStyles
      ? '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      : '') +
    chartContentTypeOverrides(drawingCount, chartCount) +
    '</Types>'
  );
}

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '</Relationships>';

function coreXml(title: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    `<dc:title>${xmlEscape(title)}</dc:title>` +
    '</cp:coreProperties>'
  );
}

function workbookXml(sheets: SheetTab[]): string {
  const items = sheets
    .map(
      (sheet, index) =>
        `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${items}</sheets></workbook>`
  );
}

function workbookRelsXml(sheetCount: number, withStyles: boolean): string {
  let rels = '';
  for (let index = 1; index <= sheetCount; index += 1) {
    rels += `<Relationship Id="rId${index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index}.xml"/>`;
  }
  if (withStyles) {
    rels += `<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;
  }
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rels +
    '</Relationships>'
  );
}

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

/** Export a Hi Sheets workbook as .xlsx bytes. */
export function sheetToXlsx(state: SheetDocumentState): Uint8Array {
  const workbook = normalizeSheetState(state);
  const chartParts = buildChartParts(workbook);
  const resolver = sheetResolver(workbook);
  const styles = createWorkbookStyles();
  const drawingBySheet = new Map(chartParts.drawings.map((drawing) => [drawing.sheetIndex, drawing]));
  const worksheetEntries: ZipEntry[] = [];

  workbook.sheets.forEach((sheet, index) => {
    const sheetIndex = index + 1;
    const drawing = drawingBySheet.get(sheetIndex);
    worksheetEntries.push({
      name: `xl/worksheets/sheet${sheetIndex}.xml`,
      data: utf8(sheetToWorksheetXml(sheet, { hasDrawing: Boolean(drawing), resolver, styles })),
    });
    if (drawing) {
      worksheetEntries.push({
        name: `xl/worksheets/_rels/sheet${sheetIndex}.xml.rels`,
        data: utf8(drawing.sheetRelsXml),
      });
    }
  });

  const entries: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      data: utf8(
        contentTypesXml(
          workbook.sheets.length,
          chartParts.drawings.length,
          chartParts.charts.length,
          styles.used,
        ),
      ),
    },
    { name: '_rels/.rels', data: utf8(ROOT_RELS) },
    { name: 'docProps/core.xml', data: utf8(coreXml(workbook.title)) },
    { name: 'xl/workbook.xml', data: utf8(workbookXml(workbook.sheets)) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8(workbookRelsXml(workbook.sheets.length, styles.used)) },
    ...worksheetEntries,
  ];
  if (styles.used) {
    entries.push({ name: 'xl/styles.xml', data: utf8(styles.stylesXml()) });
  }

  for (const drawing of chartParts.drawings) {
    entries.push({
      name: `xl/drawings/drawing${drawing.drawingIndex}.xml`,
      data: utf8(drawing.drawingXml),
    });
    entries.push({
      name: `xl/drawings/_rels/drawing${drawing.drawingIndex}.xml.rels`,
      data: utf8(drawing.drawingRelsXml),
    });
  }

  chartParts.charts.forEach((xml, index) => {
    entries.push({ name: `xl/charts/chart${index + 1}.xml`, data: utf8(xml) });
  });

  return buildZip(entries);
}
