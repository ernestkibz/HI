/**
 * HI-owned ODF ODS reader/writer (OF-11..OF-17).
 * Uses jszip + xml-lite. Cell values and formulas are stored in standard
 * ODF content.xml; HI-specific metadata (charts, pivots, sparklines, print,
 * full formats) is stored in hi/extras.json alongside the standard parts.
 */
import JSZip from 'jszip';
import {
  attr,
  childElements,
  descendants,
  escapeXmlAttr,
  escapeXmlText,
  firstChild,
  parseXml,
  textOf,
  type XmlElement,
} from '../xml-lite.ts';
import {
  addressOf,
  cellKey,
  parseCellAddress,
  parseRangeRef,
  type CellFormat,
  type ChartSpec,
  type ConditionalFormatRule,
  type DataValidation,
  type PrintSettings,
  type SheetData,
  type SparklineSpec,
  type SpreadsheetTable,
  type WorkbookData,
} from './model.ts';
import { FormulaEngine } from './formula.ts';
import { FormulaError } from './formula-types.ts';
import { WorkbookFormatError } from './xlsx-io.ts';

const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024;
const MAX_ROWS = 50000;
const MAX_COLS = 1000;
const T = (v: string): string => escapeXmlText(v);
const X = (v: string): string => escapeXmlAttr(v);

function hexColor(color: string | undefined): string | undefined {
  if (!color) return undefined;
  const hex = color.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return `#${hex.toUpperCase()}`;
  if (/^[0-9a-fA-F]{8}$/.test(hex)) return `#${hex.slice(2).toUpperCase()}`;
  return undefined;
}

/* ----------------------------- Formula syntax ---------------------------- */

/** Convert a HI formula body (without "=") to ODF OpenFormula syntax. */
export function hiFormulaToOds(body: string): string {
  // Anchored at the current position so prefix characters such as '(' or ':' are never consumed.
  const refAt = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?(?![A-Za-z0-9_$(])/;
  let out = '';
  let i = 0;
  let inString = false;
  while (i < body.length) {
    const ch = body[i];
    if (ch === '"') {
      inString = !inString;
      out += ch;
      i += 1;
      continue;
    }
    if (inString) {
      out += ch;
      i += 1;
      continue;
    }
    const prev = i > 0 ? body[i - 1] : '';
    const boundaryOk = !prev || !/[A-Za-z0-9_$.]/.test(prev);
    if (boundaryOk && /[A-Za-z_$']/.test(ch)) {
      const match = refAt.exec(body.slice(i));
      if (match) {
        const sheetQuoted = match[1];
        const sheetPlain = match[2];
        const start = match[3].replace(/\$/g, '');
        const end = match[4]?.replace(/\$/g, '');
        const sheet = sheetQuoted !== undefined ? `'${sheetQuoted.replace(/''/g, "'")}'` : sheetPlain;
        const prefix = sheet ? `${sheet}.` : '.';
        if (end) out += `[${prefix}${start}:.${end}]`;
        else out += `[${prefix}${start}]`;
        i += match[0].length;
        continue;
      }
    }
    // Convert argument separator commas to semicolons outside strings.
    if (ch === ',') out += ';';
    else out += ch;
    i += 1;
  }
  return `of:=${out}`;
}

/** Convert an ODF OpenFormula string to HI formula syntax. */
export function odsFormulaToHi(raw: string): string {
  let formula = raw;
  const prefixMatch = /^([A-Za-z][A-Za-z0-9_.]*:)?=/.exec(formula);
  if (prefixMatch) formula = formula.slice(prefixMatch[0].length);
  // Replace bracketed references.
  formula = formula.replace(/\[([^\]]+)\]/g, (_whole, inner: string) => {
    const parts = inner.split(':');
    const convertPart = (part: string, first: boolean): string => {
      let text = part.trim();
      const sheetSep = text.indexOf('.');
      let sheet = '';
      let cell = text;
      if (sheetSep >= 0) {
        sheet = text.slice(0, sheetSep);
        cell = text.slice(sheetSep + 1);
      }
      cell = cell.replace(/\$/g, '');
      if (sheet === '' && first) return cell;
      const sheetText = sheet ? (sheet.startsWith("'") && sheet.endsWith("'") ? sheet : /^[A-Za-z_][A-Za-z0-9_]*$/.test(sheet) ? sheet : `'${sheet.replace(/'/g, "''")}'`) : '';
      if (!first) return sheetText ? `${sheetText}!${cell}` : cell;
      return sheetText ? `${sheetText}!${cell}` : cell;
    };
    if (parts.length === 2) {
      const firstPart = convertPart(parts[0], true);
      const secondRaw = parts[1].trim();
      const secondSheetSep = secondRaw.indexOf('.');
      const secondCell = (secondSheetSep >= 0 ? secondRaw.slice(secondSheetSep + 1) : secondRaw).replace(/\$/g, '');
      return `${firstPart}:${secondCell}`;
    }
    return convertPart(parts[0], true);
  });
  // ODF uses ; as argument separator; convert outside double-quoted strings.
  let out = '';
  let inString = false;
  for (let i = 0; i < formula.length; i += 1) {
    const ch = formula[i];
    if (ch === '"') inString = !inString;
    if (!inString && ch === ';') out += ',';
    else out += ch;
  }
  // Strip implementation-specific function prefixes.
  out = out.replace(/COM\.MICROSOFT\./gi, '');
  return `=${out}`;
}

/* --------------------------------- Writer -------------------------------- */

interface OdsExtras {
  version: number;
  activeSheet: number;
  sheets: Record<string, Record<string, unknown>>;
  definedNames?: { name: string; refersTo: string; sheet?: string }[];
}

function buildContentXml(workbook: WorkbookData): string {
  const engine = new FormulaEngine(workbook);
  engine.recalc();
  const styleMap = new Map<string, { name: string; xml: string }>();
  let styleCounter = 1;
  const styleFor = (format: CellFormat | undefined): string | undefined => {
    if (!format || Object.keys(format).length === 0) return undefined;
    const key = JSON.stringify(format);
    if (styleMap.has(key)) return styleMap.get(key)!.name;
    const name = `ce${styleCounter}`;
    styleCounter += 1;
    const props: string[] = [];
    if (format.fill) props.push(`fo:background-color="${hexColor(format.fill) || '#FFFFFF'}"`);
    const textProps: string[] = [];
    if (format.bold) textProps.push('fo:font-weight="bold"');
    if (format.italic) textProps.push('fo:font-style="italic"');
    if (format.underline) textProps.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (format.strike) textProps.push('style:text-line-through-style="solid"');
    if (format.color) textProps.push(`fo:color="${hexColor(format.color) || '#000000'}"`);
    if (format.fontSize) textProps.push(`fo:font-size="${format.fontSize}pt"`);
    if (format.fontFamily) textProps.push(`style:font-name="${X(format.fontFamily)}"`);
    const alignment: string[] = [];
    if (format.wrapText) alignment.push('fo:wrap-option="wrap"');
    if (format.hAlign) alignment.push(`style:horizontal-pos="${format.hAlign === 'justify' ? 'justify' : format.hAlign}"`);
    if (format.vAlign) alignment.push(`style:vertical-align="${format.vAlign === 'center' ? 'middle' : format.vAlign}"`);
    const xml = `<style:style style:name="${name}" style:family="table-cell"${alignment.length ? ` ${alignment.join(' ')}` : ''}${props.length ? ` ${props.join(' ')}` : ''}>${textProps.length ? `<style:text-properties ${textProps.join(' ')}/>` : ''}</style:style>`;
    styleMap.set(key, { name, xml });
    return name;
  };

  const tablesXml: string[] = [];
  workbook.sheets.forEach((sheet, sheetIndex) => {
    const rowCount = Math.max(1, sheet.rows.length);
    let colCount = 1;
    for (const row of sheet.rows) colCount = Math.max(colCount, row.length);
    const rowsXml: string[] = [];
    for (let r = 0; r < rowCount; r += 1) {
      const row = sheet.rows[r] || [];
      const height = sheet.rowHeights?.[r];
      const cells: string[] = [];
      const maxCol = Math.max(row.length - 1, 0);
      let pendingEmpty = 0;
      const flushEmpty = () => {
        if (pendingEmpty > 0) {
          cells.push(`<table:table-cell table:number-columns-repeated="${pendingEmpty}"/>`);
          pendingEmpty = 0;
        }
      };
      for (let c = 0; c <= maxCol; c += 1) {
        const raw = row[c] ?? '';
        const format = sheet.cellFormats?.[cellKey(r, c)];
        const styleName = styleFor(format);
        if (raw === '' && !styleName) {
          pendingEmpty += 1;
          continue;
        }
        flushEmpty();
        const commonAttrs = `${styleName ? ` table:style-name="${styleName}"` : ''}`;
        if (raw.startsWith('=')) {
          const formula = hiFormulaToOds(raw.slice(1));
          const computed = engine.getFormulaValue(sheetIndex, r, c);
          let valueAttrs = '';
          let display = '';
          if (computed instanceof FormulaError) {
            valueAttrs = ' office:value-type="string"';
            display = computed.code;
          } else if (typeof computed === 'number') {
            valueAttrs = ` office:value-type="float" office:value="${computed}"`;
            display = String(computed);
          } else if (typeof computed === 'boolean') {
            valueAttrs = ` office:value-type="boolean" office:boolean-value="${computed ? 'true' : 'false'}"`;
            display = computed ? 'TRUE' : 'FALSE';
          } else {
            valueAttrs = ` office:value-type="string" office:string-value="${X(computed)}"`;
            display = String(computed);
          }
          cells.push(`<table:table-cell table:formula="${X(formula)}"${commonAttrs}${valueAttrs}><text:p>${T(display)}</text:p></table:table-cell>`);
        } else if (raw === '') {
          cells.push(`<table:table-cell${commonAttrs}/>`);
        } else {
          const trimmed = raw.trim();
          if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
            cells.push(`<table:table-cell${commonAttrs} office:value-type="float" office:value="${trimmed}"><text:p>${T(raw)}</text:p></table:table-cell>`);
          } else if (/^(TRUE|FALSE)$/i.test(trimmed)) {
            const b = trimmed.toUpperCase() === 'TRUE';
            cells.push(`<table:table-cell${commonAttrs} office:value-type="boolean" office:boolean-value="${b ? 'true' : 'false'}"><text:p>${b ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`);
          } else {
            const paragraphs = raw.split(/\r?\n/).map((line) => `<text:p>${T(line)}</text:p>`).join('');
            cells.push(`<table:table-cell${commonAttrs} office:value-type="string" office:string-value="${X(raw)}">${paragraphs}</table:table-cell>`);
          }
        }
      }
      flushEmpty();
      const rowAttrs = height ? ` table:style-name="roH${r}"` : '';
      rowsXml.push(`<table:table-row${rowAttrs}>${cells.join('')}</table:table-row>`);
    }
    const columnsXml = `<table:table-column table:style-name="co1" table:number-columns-repeated="${Math.min(1024, colCount + 1)}"/>`;
    tablesXml.push(`<table:table table:name="${X(sheet.name)}" table:style-name="ta1">${columnsXml}${rowsXml.join('')}</table:table>`);
  });

  // Named ranges / expressions.
  const named: string[] = [];
  for (const name of workbook.definedNames || []) {
    const refers = name.refersTo.replace(/^=/, '').trim();
    const qualified = /^(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!(.+)$/.exec(refers);
    const sheetName = qualified ? (qualified[1] !== undefined ? qualified[1].replace(/''/g, "'") : qualified[2]) : name.sheet;
    const rangePart = qualified ? qualified[3] : refers;
    const range = parseRangeRef(rangePart);
    if (range) {
      const quotedSheet = sheetName ? (/^[A-Za-z_][A-Za-z0-9_]*$/.test(sheetName) ? sheetName : `'${sheetName.replace(/'/g, "''")}'`) : '';
      const prefix = quotedSheet ? `${quotedSheet}.` : '.';
      const address = `[${prefix}${addressOf(range.r1, range.c1, true)}:.${addressOf(range.r2, range.c2, true)}]`;
      named.push(`<table:named-range table:name="${X(name.name)}" table:base-cell-address="$A1" table:cell-range-address="${X(address)}"/>`);
    } else {
      named.push(`<table:named-expression table:name="${X(name.name)}" table:expression="${X(hiFormulaToOds(refers))}" table:base-cell-address="$A1"/>`);
    }
  }
  const namedXml = named.length ? `<table:named-expressions>${named.join('')}</table:named-expressions>` : '';

  const autoStyles = [...styleMap.values()].map((s) => s.xml).join('');
  const rowStyles = workbook.sheets
    .map((sheet) => Object.entries(sheet.rowHeights || {}).map(([row, height]) => `<style:style style:name="roH${row}" style:family="table-row"><style:table-row-properties style:row-height="${Number(height) * 0.0352778}cm"/></style:style>`).join(''))
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" office:version="1.2"><office:automatic-styles><style:style style:name="ta1" style:family="table"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style><style:style style:name="co1" style:family="table-column"><style:table-column-properties style:column-width="2.5cm"/></style:style>${rowStyles}${autoStyles}</office:automatic-styles><office:body><office:spreadsheet>${tablesXml.join('')}${namedXml}</office:spreadsheet></office:body></office:document-content>`;
}

function extrasFor(workbook: WorkbookData): OdsExtras {
  const sheets: Record<string, Record<string, unknown>> = {};
  for (const sheet of workbook.sheets) {
    sheets[sheet.name] = {
      cellFormats: sheet.cellFormats || {},
      conditionalFormats: sheet.conditionalFormats || [],
      validations: sheet.validations || [],
      tables: sheet.tables || [],
      charts: sheet.charts || [],
      pivots: sheet.pivots || [],
      sparklines: sheet.sparklines || [],
      print: sheet.print || {},
      frozenRows: sheet.frozenRows,
      frozenColumns: sheet.frozenColumns,
      splitRows: sheet.splitRows,
      splitColumns: sheet.splitColumns,
      rowHeights: sheet.rowHeights,
      colWidths: sheet.colWidths,
      mergedCells: sheet.mergedCells,
      color: sheet.color,
      hidden: sheet.hidden,
      autoFilter: sheet.autoFilter,
    };
  }
  return { version: 1, activeSheet: workbook.activeSheet ?? 0, sheets, definedNames: workbook.definedNames || [] };
}

export async function writeOds(workbook: WorkbookData): Promise<Uint8Array> {
  const zip = new JSZip();
  const content = buildContentXml(workbook);
  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="hi/extras.json" manifest:media-type="application/json"/></manifest:manifest>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2"><office:styles/></office:document-styles>`;
  const meta = `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2"><office:meta><meta:generator>HI Spreadsheets</meta:generator></office:meta></office:document-meta>`;
  const settings = `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-settings xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2"><office:settings/></office:document-settings>`;
  zip.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
  zip.file('content.xml', content);
  zip.file('styles.xml', styles);
  zip.file('meta.xml', meta);
  zip.file('settings.xml', settings);
  zip.file('META-INF/manifest.xml', manifest);
  zip.file('hi/extras.json', JSON.stringify(extrasFor(workbook)));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

/* --------------------------------- Reader -------------------------------- */

interface AutomaticStyle {
  format: CellFormat;
}

function parseAutomaticStyles(root: XmlElement): Map<string, AutomaticStyle> {
  const map = new Map<string, AutomaticStyle>();
  for (const styleEl of descendants(root, 'style')) {
    const family = attr(styleEl, 'family');
    if (family !== 'table-cell') continue;
    const name = attr(styleEl, 'name');
    if (!name) continue;
    const format: CellFormat = {};
    const bg = attr(styleEl, 'background-color');
    if (bg) format.fill = hexColor(bg);
    const textProps = firstChild(styleEl, 'text-properties');
    if (textProps) {
      if (attr(textProps, 'font-weight') === 'bold') format.bold = true;
      if (attr(textProps, 'font-style') === 'italic') format.italic = true;
      if (attr(textProps, 'underline-style') && attr(textProps, 'underline-style') !== 'none') format.underline = true;
      if (attr(textProps, 'line-through-style') && attr(textProps, 'line-through-style') !== 'none') format.strike = true;
      const color = attr(textProps, 'color');
      if (color) format.color = hexColor(color);
      const size = attr(textProps, 'font-size');
      if (size) {
        const m = /([\d.]+)pt/.exec(size);
        if (m) format.fontSize = Number(m[1]);
      }
      const font = attr(textProps, 'font-name');
      if (font) format.fontFamily = font;
    }
    const hPos = attr(styleEl, 'horizontal-pos');
    if (hPos === 'left' || hPos === 'center' || hPos === 'right' || hPos === 'justify') format.hAlign = hPos;
    const vPos = attr(styleEl, 'vertical-align');
    if (vPos === 'top' || vPos === 'middle' || vPos === 'bottom') format.vAlign = vPos === 'middle' ? 'center' : vPos;
    if (attr(styleEl, 'wrap-option') === 'wrap') format.wrapText = true;
    map.set(name, { format });
  }
  return map;
}

function namedRangeToRef(address: string): { refersTo: string; sheet?: string } | null {
  const inner = /^\[([^\]]+)\]$/.exec(address.trim());
  if (!inner) return null;
  const parts = inner[1].split(':');
  const parsePart = (part: string, index: number): { sheet?: string; cell: string } => {
    const dot = part.indexOf('.');
    const sheet = dot >= 0 ? part.slice(0, dot).replace(/^'|'$/g, '').replace(/''/g, "'") : undefined;
    const cell = (dot >= 0 ? part.slice(dot + 1) : part).replace(/\$/g, '');
    return { sheet: sheet === '' ? undefined : sheet, cell };
  };
  const first = parsePart(parts[0], 0);
  const second = parts[1] ? parsePart(parts[1], 1) : null;
  const sheet = first.sheet;
  if (!first.cell || !parseCellAddress(first.cell)) return null;
  const refers = second ? `${first.cell}:${second.cell}` : first.cell;
  return { refersTo: refers, sheet };
}

export async function readOds(bytes: Uint8Array): Promise<WorkbookData> {
  if (!bytes || bytes.length < 4) throw new WorkbookFormatError('Malformed ODS: file is empty');
  if (bytes.length > MAX_PACKAGE_BYTES) throw new WorkbookFormatError('ODS package exceeds the 100 MB limit');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    throw new WorkbookFormatError(`Malformed ODS: cannot open package (${err instanceof Error ? err.message : String(err)})`);
  }
  let total = 0;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (name.includes('..') || name.startsWith('/')) throw new WorkbookFormatError('Malformed ODS: unsafe package path');
    const data = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
    total += data?.uncompressedSize ?? 0;
    if (total > MAX_UNCOMPRESSED_BYTES) throw new WorkbookFormatError('ODS package exceeds the 300 MB decompressed limit');
  }
  const contentEntry = zip.file('content.xml');
  if (!contentEntry) throw new WorkbookFormatError('Malformed ODS: missing content.xml');
  let contentRoot: XmlElement;
  try {
    contentRoot = parseXml(await contentEntry.async('string'));
  } catch {
    throw new WorkbookFormatError('Malformed ODS: invalid XML in content.xml');
  }
  const styleEntry = zip.file('styles.xml');
  let styleRoot: XmlElement | undefined;
  if (styleEntry) {
    try {
      styleRoot = parseXml(await styleEntry.async('string'));
    } catch {
      throw new WorkbookFormatError('Malformed ODS: invalid XML in styles.xml');
    }
  }
  const autoStyles = new Map<string, AutomaticStyle>();
  if (styleRoot) for (const [k, v] of parseAutomaticStyles(styleRoot)) autoStyles.set(k, v);
  for (const [k, v] of parseAutomaticStyles(contentRoot)) autoStyles.set(k, v);

  let extras: OdsExtras | null = null;
  const extrasEntry = zip.file('hi/extras.json');
  if (extrasEntry) {
    try {
      extras = JSON.parse(await extrasEntry.async('string')) as OdsExtras;
    } catch {
      extras = null;
    }
  }

  const spreadsheet = descendants(contentRoot, 'spreadsheet')[0];
  if (!spreadsheet) throw new WorkbookFormatError('Malformed ODS: missing office:spreadsheet body');
  const tableEls = childElements(spreadsheet, 'table').filter((el) => attr(el, 'name') !== undefined);
  if (!tableEls.length) throw new WorkbookFormatError('Malformed ODS: workbook has no tables');
  if (tableEls.length > 100) throw new WorkbookFormatError('ODS workbook has more than 100 sheets');

  const workbook: WorkbookData = { sheets: [], format: 'ods', definedNames: [], activeSheet: 0 };
  for (const tableEl of tableEls) {
    const name = attr(tableEl, 'name') || `Sheet${workbook.sheets.length + 1}`;
    const sheet: SheetData = { name, rows: [['']] };
    const rows: string[][] = [];
    let cellFormats: Record<string, CellFormat> | undefined;
    for (const rowEl of childElements(tableEl, 'table-row')) {
      const rowRepeat = Math.min(MAX_ROWS, Math.max(1, Number(attr(rowEl, 'number-rows-repeated')) || 1));
      const cells: string[] = [];
      const cellEls = childElements(rowEl, 'table-cell').concat(childElements(rowEl, 'covered-table-cell'));
      for (const cellEl of cellEls) {
        const repeat = Math.min(MAX_COLS, Math.max(1, Number(attr(cellEl, 'number-columns-repeated')) || 1));
        const formula = attr(cellEl, 'formula');
        const valueType = attr(cellEl, 'value-type') || '';
        let raw = '';
        if (formula) {
          raw = odsFormulaToHi(formula);
        } else if (valueType === 'float' || valueType === 'currency' || valueType === 'percentage') {
          raw = attr(cellEl, 'value') ?? textOf(firstChild(cellEl, 'p'));
        } else if (valueType === 'boolean') {
          raw = attr(cellEl, 'boolean-value') === 'true' ? 'TRUE' : 'FALSE';
        } else if (valueType === 'date') {
          raw = attr(cellEl, 'date-value') ?? '';
        } else if (valueType === 'time') {
          raw = attr(cellEl, 'time-value') ?? '';
        } else {
          const paragraphs = childElements(cellEl, 'p').map((p) => textOf(p));
          raw = paragraphs.length ? paragraphs.join('\n') : textOf(cellEl);
        }
        const styleName = attr(cellEl, 'style-name');
        for (let rep = 0; rep < repeat && cells.length < MAX_COLS; rep += 1) {
          if (styleName && autoStyles.has(styleName) && raw !== '') {
            // Style attached to the first repeated cell; empty repeats carry no value.
            if (!cellFormats) cellFormats = {};
            cellFormats[cellKey(rows.length, cells.length)] = autoStyles.get(styleName)!.format;
          } else if (styleName && autoStyles.has(styleName)) {
            if (!cellFormats) cellFormats = {};
            cellFormats[cellKey(rows.length, cells.length)] = autoStyles.get(styleName)!.format;
          }
          cells.push(raw);
        }
      }
      while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
      if (rows.length + rowRepeat > MAX_ROWS) throw new WorkbookFormatError(`Sheet ${name} exceeds the ${MAX_ROWS} row import limit`);
      for (let rep = 0; rep < rowRepeat; rep += 1) rows.push([...cells]);
    }
    sheet.rows = rows.length ? rows : [['']];
    if (cellFormats) sheet.cellFormats = cellFormats;
    workbook.sheets.push(sheet);
  }

  // Named ranges and named expressions.
  for (const nr of descendants(contentRoot, 'named-range')) {
    const name = attr(nr, 'name');
    const addr = attr(nr, 'cell-range-address') || '';
    if (!name) continue;
    const parsed = namedRangeToRef(addr);
    if (parsed) workbook.definedNames!.push({ name, refersTo: parsed.refersTo, sheet: parsed.sheet });
  }
  for (const ne of descendants(contentRoot, 'named-expression')) {
    const name = attr(ne, 'name');
    const expr = attr(ne, 'expression') || '';
    if (!name || !expr) continue;
    workbook.definedNames!.push({ name, refersTo: odsFormulaToHi(expr).replace(/^=/, '') });
  }
  if (Array.isArray(extras?.definedNames)) {
    // HI-written workbooks keep the full name metadata in extras (sheet scope, expression form).
    workbook.definedNames = extras.definedNames;
  }

  if (extras?.sheets) {
    for (const sheet of workbook.sheets) {
      const ext = extras.sheets[sheet.name];
      if (!ext) continue;
      const assign = <K extends keyof SheetData>(key: K): void => {
        if (ext[key as string] !== undefined && ext[key as string] !== null) sheet[key] = ext[key as string] as SheetData[K];
      };
      assign('cellFormats');
      assign('conditionalFormats');
      assign('validations');
      assign('tables');
      assign('charts');
      assign('pivots');
      assign('sparklines');
      assign('print');
      assign('frozenRows');
      assign('frozenColumns');
      assign('splitRows');
      assign('splitColumns');
      assign('rowHeights');
      assign('colWidths');
      assign('mergedCells');
      assign('color');
      assign('hidden');
      assign('autoFilter');
      // Standard named range sheet may be null when HI stored it in extras.
    }
  }
  // Resolve defined names that were written by HI without a sheet prefix.
  for (const dn of workbook.definedNames || []) {
    if (!dn.sheet) {
      const local = /^'?((?:[^']|'')+)'?!/.exec(dn.refersTo);
      if (local) dn.sheet = local[1].replace(/''/g, "'");
    }
  }
  workbook.activeSheet = extras?.activeSheet ?? 0;
  return workbook;
}

export type { ChartSpec, ConditionalFormatRule, DataValidation, PrintSettings, SparklineSpec, SpreadsheetTable };
