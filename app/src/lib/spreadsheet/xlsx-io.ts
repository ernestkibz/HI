/**
 * HI-owned OOXML XLSX reader/writer (OF-11..OF-17).
 * Uses jszip for packaging and xml-lite for XML parsing; no spreadsheet
 * application or engine performs serialisation or evaluation.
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
  createWorkbook,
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
import { formatValue } from './number-format.ts';

const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024;
const MAX_ROWS = 50000;
const MAX_COLS = 1000;

export class WorkbookFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkbookFormatError';
  }
}

const X = (value: string): string => escapeXmlAttr(value);
const T = (value: string): string => escapeXmlText(value);

function normalizeColor(color: string | undefined): string | undefined {
  if (!color) return undefined;
  const hex = color.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return `FF${hex.toUpperCase()}`;
  if (/^[0-9a-fA-F]{8}$/.test(hex)) return hex.toUpperCase();
  return undefined;
}

function colorToHex(rgb: string | undefined): string | undefined {
  if (!rgb) return undefined;
  if (rgb.length === 8) return rgb.slice(2);
  return rgb;
}

interface StyleTables {
  numFmts: string[];
  fonts: CellFormat[];
  fills: string[];
  borders: CellFormat['borders'][];
  xfs: { format: CellFormat; numFmtId: number; fontId: number; fillId: number; borderId: number }[];
  dxfs: Partial<CellFormat>[];
}

function buildStyleTables(workbook: WorkbookData): StyleTables {
  const tables: StyleTables = { numFmts: [], fonts: [], fills: [], borders: [], xfs: [], dxfs: [] };
  const numFmtMap = new Map<string, number>();
  const fontMap = new Map<string, number>();
  const fillMap = new Map<string, number>();
  const borderMap = new Map<string, number>();
  const xfMap = new Map<string, number>();
  const dxfMap = new Map<string, number>();

  const numFmtId = (code: string | undefined): number => {
    if (!code || code === 'General') return 0;
    if (numFmtMap.has(code)) return numFmtMap.get(code)!;
    const id = 164 + tables.numFmts.length;
    tables.numFmts.push(code);
    numFmtMap.set(code, id);
    return id;
  };
  const fontId = (format: CellFormat): number => {
    const font: CellFormat = {
      bold: format.bold,
      italic: format.italic,
      underline: format.underline,
      strike: format.strike,
      fontSize: format.fontSize,
      fontFamily: format.fontFamily,
      color: format.color,
    };
    const key = JSON.stringify(font);
    if (fontMap.has(key)) return fontMap.get(key)!;
    const id = tables.fonts.length;
    tables.fonts.push(font);
    fontMap.set(key, id);
    return id;
  };
  const fillId = (fill: string | undefined): number => {
    if (!fill) return 0;
    const key = normalizeColor(fill) || fill;
    if (fillMap.has(key)) return fillMap.get(key)!;
    const id = tables.fills.length + 2; // 0 none, 1 gray125 are reserved
    tables.fills.push(key);
    fillMap.set(key, id);
    return id;
  };
  const borderId = (borders: CellFormat['borders']): number => {
    const key = JSON.stringify(borders || {});
    if (borderMap.has(key)) return borderMap.get(key)!;
    const id = tables.borders.length;
    tables.borders.push(borders);
    borderMap.set(key, id);
    return id;
  };
  const xfId = (format: CellFormat): number => {
    const key = JSON.stringify(format);
    if (xfMap.has(key)) return xfMap.get(key)!;
    const xf = {
      format,
      numFmtId: numFmtId(format.numFmt),
      fontId: fontId(format),
      fillId: fillId(format.fill),
      borderId: borderId(format.borders),
    };
    const id = tables.xfs.length + 1; // 0 is default
    tables.xfs.push(xf);
    xfMap.set(key, id);
    return id;
  };

  for (const sheet of workbook.sheets) {
    for (const format of Object.values(sheet.cellFormats || {})) xfId(format);
    for (const rule of sheet.conditionalFormats || []) {
      const style = rule.style || {};
      const merged: Partial<CellFormat> = {
        ...style,
        color: style.color ?? rule.textColor,
        fill: style.fill ?? rule.fill,
      };
      const key = JSON.stringify(merged);
      if (!dxfMap.has(key)) {
        dxfMap.set(key, tables.dxfs.length);
        tables.dxfs.push(merged);
      }
    }
  }
  return tables;
}

function styleKey(format: CellFormat): string {
  return JSON.stringify(format);
}

function buildStylesXml(tables: StyleTables): string {
  const fonts = [
    '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>',
    ...tables.fonts.map((f) => {
      const color = normalizeColor(f.color) || 'FF000000';
      const name = f.fontFamily || 'Calibri';
      const size = f.fontSize || 11;
      return `<font>${f.bold ? '<b/>' : ''}${f.italic ? '<i/>' : ''}${f.underline ? '<u/>' : ''}${f.strike ? '<strike/>' : ''}<sz val="${size}"/><color rgb="${color}"/><name val="${X(name)}"/><family val="2"/></font>`;
    }),
  ];
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    ...tables.fills.map((color) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`),
  ];
  const borderSide = (name: string, side: { style: string; color?: string } | undefined): string => {
    if (!side) return '';
    const map: Record<string, string> = { thin: 'thin', medium: 'medium', thick: 'thick', dashed: 'dashed', dotted: 'dotted', double: 'double', hair: 'hair' };
    const style = map[side.style] || 'thin';
    return `<${name} style="${style}"><color rgb="${normalizeColor(side.color) || 'FF000000'}"/></${name}>`;
  };
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    ...tables.borders.map((b) => {
      const borders = b || {};
      return `<border>${borderSide('left', borders.left)}${borderSide('right', borders.right)}${borderSide('top', borders.top)}${borderSide('bottom', borders.bottom)}${borderSide('diagonal', borders.diagonal)}<diagonal/></border>`;
    }),
  ];
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    ...tables.xfs.map((xf) => {
      const f = xf.format;
      const attrs = [
        `numFmtId="${xf.numFmtId}"`,
        `fontId="${xf.fontId + 1}"`,
        `fillId="${xf.fillId}"`,
        `borderId="${xf.borderId + 1}"`,
        'xfId="0"',
        xf.numFmtId ? 'applyNumberFormat="1"' : '',
        xf.fontId !== 0 || f.bold || f.italic || f.underline || f.strike || f.color || f.fontSize || f.fontFamily ? 'applyFont="1"' : '',
        xf.fillId ? 'applyFill="1"' : '',
        f.borders ? 'applyBorder="1"' : '',
        f.hAlign || f.vAlign || f.wrapText || f.shrinkToFit || f.textDirection ? 'applyAlignment="1"' : '',
      ].filter(Boolean).join(' ');
      let alignment = '';
      if (f.hAlign || f.vAlign || f.wrapText || f.shrinkToFit || f.textDirection) {
        const parts = [
          f.hAlign ? `horizontal="${f.hAlign === 'justify' ? 'justify' : f.hAlign}"` : '',
          f.vAlign ? `vertical="${f.vAlign === 'center' ? 'center' : f.vAlign}"` : '',
          f.wrapText ? 'wrapText="1"' : '',
          f.shrinkToFit ? 'shrinkToFit="1"' : '',
          f.textDirection ? `textDirection="${f.textDirection}"` : '',
        ].filter(Boolean);
        alignment = `<alignment ${parts.join(' ')}/>`;
      }
      return `<xf ${attrs}>${alignment}</xf>`;
    }),
  ];
  const dxfs = [
    ...tables.dxfs.map((style) => {
      const fontColor = normalizeColor(style.color);
      const fillColor = normalizeColor(style.fill);
      return `<dxf>${fontColor || style.bold || style.italic || style.underline || style.strike ? `<font>${style.bold ? '<b/>' : ''}${style.italic ? '<i/>' : ''}${style.underline ? '<u/>' : ''}${style.strike ? '<strike/>' : ''}${fontColor ? `<color rgb="${fontColor}"/>` : ''}</font>` : ''}${fillColor ? `<fill><patternFill patternType="solid"><fgColor rgb="${fillColor}"/><bgColor indexed="64"/></patternFill></fill>` : ''}</dxf>`;
    }),
  ];
  const numFmts = tables.numFmts.length
    ? `<numFmts count="${tables.numFmts.length}">${tables.numFmts.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(code)}"/>`).join('')}</numFmts>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` : '<dxfs count="0"/>'}</styleSheet>`;
}

function quoteSheetPrefix(sheetName: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(sheetName) ? sheetName : `'${sheetName.replace(/'/g, "''")}'`;
}

function convertRefsToAbsolute(expression: string): string {
  // Quote bare cell ranges for defined names: A1:C10 -> $A$1:$C$10
  const ref = parseRangeRef(expression);
  if (ref) return `$${addressOf(ref.r1, ref.c1)}:$${addressOf(ref.r2, ref.c2)}`.replace(/\$/g, '$');
  return expression;
}

function definedNameXml(workbook: WorkbookData): string {
  const entries: string[] = [];
  for (const name of workbook.definedNames || []) {
    const sheetIdx = name.sheet ? workbook.sheets.findIndex((s) => s.name === name.sheet) : -1;
    let refersTo = name.refersTo.replace(/^=/, '');
    const localIdx = sheetIdx >= 0 && !refersTo.includes('!') ? sheetIdx : -1;
    if (!refersTo.includes('!')) {
      const sheetName = name.sheet || workbook.sheets[0]?.name || 'Sheet1';
      const range = parseRangeRef(refersTo);
      if (range) refersTo = `${quoteSheetPrefix(sheetName)}!$${addressOf(range.r1, range.c1)}:$${addressOf(range.r2, range.c2)}`;
    }
    if (localIdx >= 0) entries.push(`<definedName name="${X(name.name)}" localSheetId="${localIdx}">${T(refersTo)}</definedName>`);
    else entries.push(`<definedName name="${X(name.name)}">${T(refersTo)}</definedName>`);
  }
  return entries.length ? `<definedNames>${entries.join('')}</definedNames>` : '';
}

function cfRuleXml(rule: ConditionalFormatRule, dxfIndex: number, row1: number, col1: number, sheetName: string): string {
  const priority = rule.priority + 1;
  const typeMap: Record<string, string> = {
    duplicate: 'duplicateValues',
    unique: 'uniqueValues',
    formula: 'expression',
    top10: 'top10',
    bottom10: 'top10',
    aboveAverage: 'aboveAverage',
    belowAverage: 'aboveAverage',
  };
  const ooxmlType = rule.type === 'greaterThan' || rule.type === 'lessThan' || rule.type === 'equalTo' || rule.type === 'notEqual' || rule.type === 'between' ? 'cellIs' : (typeMap[rule.type] || rule.type);
  const attrs: string[] = [`priority="${priority}"`, `type="${ooxmlType}"`];
  if (rule.stopIfTrue) attrs.push('stopIfTrue="1"');
  let inner = '';
  const styleAttr = dxfIndex >= 0 ? ` dxfId="${dxfIndex}"` : '';
  const firstCell = `$${addressOf(row1, col1).replace(/\d+/, '').replace('$', '') && addressOf(row1, col1)}`;
  const cellRef = `${addressOf(row1, col1)}`;
  switch (rule.type) {
    case 'greaterThan':
    case 'lessThan':
    case 'equalTo':
    case 'notEqual':
    case 'between': {
      const op = rule.type === 'equalTo' ? 'equal' : rule.type === 'notEqual' ? 'notEqual' : rule.type;
      const finalAttrs = attrs.filter((a) => !a.startsWith('type='));
      finalAttrs.push('type="cellIs"', `operator="${op}"`);
      inner = `<formula>${T(rule.value1 ?? '0')}</formula>${rule.type === 'between' ? `<formula>${T(rule.value2 ?? '0')}</formula>` : ''}`;
      return `<cfRule ${finalAttrs.join(' ')}${styleAttr}>${inner}</cfRule>`;
    }
    case 'textContains': {
      const finalAttrs = attrs.filter((a) => !a.startsWith('type='));
      finalAttrs.push('type="containsText"', 'operator="containsText"', `text="${X(rule.text ?? rule.value1 ?? '')}"`);
      inner = `<formula>NOT(ISERROR(SEARCH("${T(rule.text ?? rule.value1 ?? '')}",${cellRef})))</formula>`;
      return `<cfRule ${finalAttrs.join(' ')}${styleAttr}>${inner}</cfRule>`;
    }
    case 'duplicate': {
      const colLetter = addressOf(row1, col1).replace(/\d+/g, '');
      return `<cfRule ${attrs.join(' ')}${styleAttr}><formula>COUNTIF($${colLetter}:$${colLetter},${cellRef})&gt;1</formula></cfRule>`;
    }
    case 'unique': {
      const colLetter = addressOf(row1, col1).replace(/\d+/g, '');
      return `<cfRule ${attrs.join(' ')}${styleAttr}><formula>COUNTIF($${colLetter}:$${colLetter},${cellRef})=1</formula></cfRule>`;
    }
    case 'top10':
      return `<cfRule ${attrs.join(' ')}${styleAttr} rank="${rule.topN ?? 10}" bottom="0"><formula>${rule.topN ?? 10}</formula></cfRule>`;
    case 'bottom10':
      return `<cfRule ${attrs.join(' ')}${styleAttr} rank="${rule.topN ?? 10}" bottom="1"><formula>${rule.topN ?? 10}</formula></cfRule>`;
    case 'aboveAverage':
      return `<cfRule ${attrs.join(' ')}${styleAttr} aboveAverage="1"><formula>0</formula></cfRule>`;
    case 'belowAverage':
      return `<cfRule ${attrs.join(' ')}${styleAttr} aboveAverage="0"><formula>0</formula></cfRule>`;
    case 'formula':
      return `<cfRule ${attrs.join(' ')}${styleAttr}><formula>${T(rule.value1 ?? 'TRUE')}</formula></cfRule>`;
    case 'dataBar': {
      const color = normalizeColor(rule.dataBar?.color || rule.color) || 'FF638EC6';
      return `<cfRule ${attrs.join(' ')}><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${color}"/></dataBar></cfRule>`;
    }
    case 'colorScale': {
      const colors = (rule.colorScale?.colors || ['F8696B', 'FFEB84', '63BE7B']).map((c) => normalizeColor(c) || `FF${c}`);
      const count = Math.min(3, Math.max(2, colors.length));
      if (count === 2) {
        return `<cfRule ${attrs.join(' ')}><colorScale><cfvo type="min"/><cfvo type="max"/><color rgb="${colors[0]}"/><color rgb="${colors[1]}"/></colorScale></cfRule>`;
      }
      return `<cfRule ${attrs.join(' ')}><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/><color rgb="${colors[0]}"/><color rgb="${colors[1]}"/><color rgb="${colors[2]}"/></colorScale></cfRule>`;
    }
    case 'iconSet': {
      const map: Record<string, string> = {
        '3Arrows': '3Arrows',
        '3TrafficLights': '3TrafficLights1',
        '4Rating': '4Rating',
        '5Rating': '5Rating',
        '3Symbols': '3Symbols',
      };
      const set = map[rule.iconSet?.set || '3TrafficLights'] || '3TrafficLights1';
      return `<cfRule ${attrs.join(' ')}><iconSet iconSet="${set}"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet></cfRule>`;
    }
    default:
      return '';
  }
  void firstCell;
  void sheetName;
}

function validationXml(validation: DataValidation): string {
  const attrs = [
    `type="${validation.type === 'date' ? 'date' : validation.type === 'time' ? 'time' : validation.type === 'whole' ? 'whole' : validation.type === 'decimal' ? 'decimal' : validation.type === 'list' ? 'list' : validation.type === 'textLength' ? 'textLength' : 'custom'}"`,
    validation.operator ? `operator="${validation.operator}"` : '',
    `sqref="${X(validation.range)}"`,
    validation.allowBlank ? 'allowBlank="1"' : '',
    validation.showErrorMessage === false ? 'showErrorMessage="0"' : 'showErrorMessage="1"',
    validation.errorStyle ? `errorStyle="${validation.errorStyle}"` : '',
    validation.errorTitle ? `errorTitle="${X(validation.errorTitle)}"` : '',
    validation.errorMessage ? `error="${X(validation.errorMessage)}"` : '',
    validation.showInputMessage ? `showInputMessage="1"${validation.promptTitle ? ` promptTitle="${X(validation.promptTitle)}"` : ''}${validation.promptMessage ? ` prompt="${X(validation.promptMessage)}"` : ''}` : '',
  ].filter(Boolean).join(' ');
  const f1 = validation.formula1 !== undefined ? `<formula1>${T(validation.formula1)}</formula1>` : '';
  const f2 = validation.formula2 !== undefined ? `<formula2>${T(validation.formula2)}</formula2>` : '';
  return `<dataValidation ${attrs}>${f1}${f2}</dataValidation>`;
}

function formulaCellBody(raw: string): { type: string; body: string } {
  if (raw.startsWith('=')) {
    return { type: '', body: `<f>${T(raw.slice(1))}</f>` };
  }
  const trimmed = raw.trim();
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return { type: '', body: `<v>${trimmed}</v>` };
  }
  if (/^(TRUE|FALSE)$/i.test(trimmed)) {
    return { type: ' t="b"', body: `<v>${trimmed.toUpperCase() === 'TRUE' ? 1 : 0}</v>` };
  }
  return { type: ' t="inlineStr"', body: `<is><t xml:space="preserve">${T(raw)}</t></is>` };
}

function sheetXml(
  workbook: WorkbookData,
  sheet: SheetData,
  sheetIndex: number,
  tables: StyleTables,
  tableIdStart: number,
  dxfIndexByStyle: Map<string, number>,
): { xml: string; rels: { id: string; target: string }[]; tableFiles: { id: number; xml: string }[] } {
  const rowCount = Math.max(1, sheet.rows.length);
  let colCount = 1;
  for (const row of sheet.rows) colCount = Math.max(colCount, row.length);
  const dimension = `A1:${addressOf(Math.max(0, rowCount - 1), Math.max(0, colCount - 1))}`;

  let sheetPr = '';
  if (sheet.color) {
    const color = normalizeColor(sheet.color);
    if (color) sheetPr = `<sheetPr><tabColor rgb="${color}"/></sheetPr>`;
  }

  const spans: string[] = [];
  if (sheet.frozenRows || sheet.frozenColumns) {
    const ySplit = sheet.frozenRows || 0;
    const xSplit = sheet.frozenColumns || 0;
    const topLeft = `${addressOf(ySplit, xSplit)}`;
    const activePane = ySplit && xSplit ? 'bottomRight' : ySplit ? 'bottomLeft' : 'topRight';
    spans.push(`<pane ${xSplit ? `xSplit="${xSplit}" ` : ''}${ySplit ? `ySplit="${ySplit}" ` : ''}topLeftCell="${topLeft}" activePane="${activePane}" state="frozen"/>`);
    if (xSplit && ySplit) {
      spans.push(`<selection pane="topRight" activeCell="${addressOf(0, xSplit)}" sqref="${addressOf(0, xSplit)}"/>`);
      spans.push(`<selection pane="bottomLeft" activeCell="${addressOf(ySplit, 0)}" sqref="${addressOf(ySplit, 0)}"/>`);
    }
    spans.push(`<selection pane="${activePane}" activeCell="${topLeft}" sqref="${topLeft}"/>`);
  } else {
    spans.push('<selection activeCell="A1" sqref="A1"/>');
  }
  const sheetViews = `<sheetViews><sheetView workbookViewId="0">${spans.join('')}</sheetView></sheetViews>`;

  const cols: string[] = [];
  for (const [idx, width] of Object.entries(sheet.colWidths || {}).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    cols.push(`<col min="${Number(idx) + 1}" max="${Number(idx) + 1}" width="${width}" customWidth="1"/>`);
  }
  const colsXml = cols.length ? `<cols>${cols.join('')}</cols>` : '';

  // Map format JSON -> xf index (1-based). Default 0.
  const xfIndexByFormat = new Map<string, number>();
  const xfIndexFor = (format: CellFormat): number => {
    if (!format || Object.keys(format).length === 0) return 0;
    const key = styleKey(format);
    if (xfIndexByFormat.has(key)) return xfIndexByFormat.get(key)!;
    // Find in tables.xfs
    const idx = tables.xfs.findIndex((xf) => styleKey(xf.format) === key);
    const result = idx === -1 ? 0 : idx + 1;
    xfIndexByFormat.set(key, result);
    return result;
  };

  const rowXml: string[] = [];
  for (let r = 0; r < rowCount; r += 1) {
    const row = sheet.rows[r] || [];
    const height = sheet.rowHeights?.[r];
    const width = Math.max(row.length, 1);
    const cells: string[] = [];
    // Include cells that have a format but no raw value.
    const formattedCols = Object.keys(sheet.cellFormats || {})
      .filter((key) => key.startsWith(`${r}:`))
      .map((key) => Number(key.split(':')[1]));
    const maxCol = Math.max(width - 1, ...formattedCols);
    let wroteAny = false;
    for (let c = 0; c <= maxCol; c += 1) {
      const raw = row[c] ?? '';
      const format = sheet.cellFormats?.[cellKey(r, c)] || {};
      const xf = xfIndexFor(format);
      if (raw === '' && xf === 0) continue;
      wroteAny = true;
      if (raw === '') {
        cells.push(`<c r="${addressOf(r, c)}" s="${xf}"/>`);
      } else {
        const { type, body } = formulaCellBody(raw);
        cells.push(`<c r="${addressOf(r, c)}"${type}${xf ? ` s="${xf}"` : ''}>${body}</c>`);
      }
    }
    if (wroteAny || height) {
      rowXml.push(`<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`);
    }
  }
  const sheetData = `<sheetData>${rowXml.join('')}</sheetData>`;

  const merged = (sheet.mergedCells || []).length
    ? `<mergeCells count="${sheet.mergedCells!.length}">${sheet.mergedCells!.map((range) => `<mergeCell ref="${X(range)}"/>`).join('')}</mergeCells>`
    : '';

  const cfXml: string[] = [];
  for (const rule of [...(sheet.conditionalFormats || [])].sort((a, b) => a.priority - b.priority)) {
    const ref = parseRangeRef(rule.range);
    let dxf = -1;
    if (rule.style || rule.textColor || rule.fill) {
      const mergedStyle: Partial<CellFormat> = { ...(rule.style || {}), color: rule.style?.color ?? rule.textColor, fill: rule.style?.fill ?? rule.fill };
      dxf = dxfIndexByStyle.get(JSON.stringify(mergedStyle)) ?? -1;
    }
    const priority = rule.priority + 1;
    let ruleXml = '';
    // Reconstruct with correct priority.
    const base = cfRuleXml({ ...rule, priority: priority - 1 }, dxf, ref?.r1 ?? 0, ref?.c1 ?? 0, sheet.name);
    ruleXml = base;
    if (ruleXml) cfXml.push(`<conditionalFormatting sqref="${X(rule.range)}">${ruleXml}</conditionalFormatting>`);
  }

  let validationXmlStr = '';
  if ((sheet.validations || []).length) {
    validationXmlStr = `<dataValidations count="${sheet.validations!.length}">${sheet.validations!.map(validationXml).join('')}</dataValidations>`;
  }

  let autoFilterXml = '';
  if (sheet.autoFilter?.range) autoFilterXml = `<autoFilter ref="${X(sheet.autoFilter.range)}"/>`;

  const print = sheet.print || {};
  const pageSetup = `<pageSetup paperSize="${print.pageSize === 'letter' ? 1 : print.pageSize === 'legal' ? 5 : print.pageSize === 'a3' ? 8 : 9}" orientation="${print.orientation === 'landscape' ? 'landscape' : 'portrait'}"${print.scale ? ` scale="${print.scale}"` : ''}${print.fitToWidth ? ` fitToWidth="${print.fitToWidth}"` : ''}${print.fitToHeight ? ` fitToHeight="${print.fitToHeight}"` : ''}/>`;
  const printOptions = `<printOptions${print.showGridlines ? ' gridLines="1"' : ''}${print.showRowColHeadings ? ' headings="1"' : ''}/>`;
  const headerFooter = print.header || print.footer
    ? `<headerFooter>${print.header ? `<oddHeader>${T(print.header)}</oddHeader>` : ''}${print.footer ? `<oddFooter>${T(print.footer)}</oddFooter>` : ''}</headerFooter>`
    : '';
  const rowBreaks = (print.pageBreaks || []).length
    ? `<rowBreaks count="${print.pageBreaks!.length}" manualBreakCount="${print.pageBreaks!.length}">${print.pageBreaks!.map((br) => `<brk id="${br}" max="16383" man="1"/>`).join('')}</rowBreaks>`
    : '';

  // Tables.
  const rels: { id: string; target: string }[] = [];
  const tableFiles: { id: number; xml: string }[] = [];
  let nextTableId = tableIdStart;
  for (const table of sheet.tables || []) {
    const id = nextTableId;
    nextTableId += 1;
    rels.push({ id: `rId${rels.length + 1}`, target: `../tables/table${id}.xml` });
    const cols = table.columns.map((col, index) => `<tableColumn id="${index + 1}" name="${X(col.name)}"/>`).join('');
    const tableXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="${X(table.name)}" displayName="${X(table.name)}" ref="${X(table.range)}" headerRowCount="${table.headerRow ? 1 : 0}" totalsRowCount="${table.totalsRow ? 1 : 0}" totalsRowShown="${table.totalsRow ? 1 : 0}"><autoFilter ref="${X(table.range)}"/><tableColumns count="${table.columns.length}">${cols}</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="${table.bandedRows ? 1 : 0}" showColumnStripes="0"/></table>`;
    tableFiles.push({ id, xml: tableXml });
  }
  const tableParts = rels.length
    ? `<tableParts count="${rels.length}">${rels.map((rel, i) => `<tablePart r:id="${rel.id}"/></tableParts>`).join('').replace(/<\/tableParts><\/tableParts>/g, '</tableParts>')}</tableParts>`
    : '';
  const fixedTableParts = rels.length
    ? `<tableParts count="${rels.length}">${rels.map((rel) => `<tablePart r:id="${rel.id}"/>`).join('')}</tableParts>`
    : '';

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">${sheetPr}<dimension ref="${dimension}"/>${sheetViews}<sheetFormatPr defaultRowHeight="15"/>${colsXml}${sheetData}${merged}${autoFilterXml}${cfXml.join('')}${validationXmlStr}${printOptions}${pageSetup}${headerFooter}${rowBreaks}${fixedTableParts}</worksheet>`;
  void tableParts;
  return { xml, rels, tableFiles };
}

function extrasFor(workbook: WorkbookData): Record<string, unknown> {
  return {
    version: 1,
    activeSheet: workbook.activeSheet ?? 0,
    sheets: workbook.sheets.map((sheet) => ({
      name: sheet.name,
      charts: sheet.charts || [],
      pivots: sheet.pivots || [],
      sparklines: sheet.sparklines || [],
      print: sheet.print || {},
      splitRows: sheet.splitRows,
      splitColumns: sheet.splitColumns,
      autoFilterCriteria: sheet.autoFilter?.criteria,
      tableFlags: (sheet.tables || []).map((t) => ({ name: t.name, totalsRowFunctions: t.totalsRowFunctions })),
    })),
  };
}

export async function writeXlsx(workbook: WorkbookData): Promise<Uint8Array> {
  const zip = new JSZip();
  const tables = buildStyleTables(workbook);
  const dxfIndexByStyle = new Map<string, number>();
  tables.dxfs.forEach((style, i) => dxfIndexByStyle.set(JSON.stringify(style), i));

  const sheetFiles: { xml: string; rels: { id: string; target: string }[]; tableFiles: { id: number; xml: string }[]; name: string; hidden: boolean }[] = [];
  let tableCounter = 1;
  workbook.sheets.forEach((sheet, i) => {
    const built = sheetXml(workbook, sheet, i, tables, tableCounter, dxfIndexByStyle);
    tableCounter += built.tableFiles.length;
    sheetFiles.push({ ...built, name: sheet.name || `Sheet${i + 1}`, hidden: Boolean(sheet.hidden) });
  });

  const sheetEntries = sheetFiles.map((file, i) => `<sheet name="${X(file.name.slice(0, 31))}" sheetId="${i + 1}"${file.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('');
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="${workbook.activeSheet ?? 0}"/></bookViews><sheets>${sheetEntries}</sheets>${definedNameXml(workbook)}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;

  const workbookRels = sheetFiles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  const stylesRelId = `rId${sheetFiles.length + 1}`;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRels}<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="json" ContentType="application/json"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheetFiles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${sheetFiles.flatMap((f) => f.tableFiles.map((t) => `<Override PartName="/xl/tables/table${t.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`)).join('')}<Override PartName="/xl/hi/extras.json" ContentType="application/json"/></Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('xl/workbook.xml', workbookXml);
  zip.file('xl/_rels/workbook.xml.rels', workbookRelsXml);
  zip.file('xl/styles.xml', buildStylesXml(tables));
  sheetFiles.forEach((file, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, file.xml);
    if (file.rels.length) {
      zip.file(
        `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${file.rels.map((rel) => `<Relationship Id="${rel.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="${rel.target}"/>`).join('')}</Relationships>`,
      );
    }
    for (const table of file.tableFiles) zip.file(`xl/tables/table${table.id}.xml`, table.xml);
  });
  zip.file('xl/hi/extras.json', JSON.stringify(extrasFor(workbook)));

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

/* --------------------------------- Reader -------------------------------- */

interface ReadStyle {
  numFmt: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  fill?: string;
  hAlign?: CellFormat['hAlign'];
  vAlign?: CellFormat['vAlign'];
  wrapText?: boolean;
  shrinkToFit?: boolean;
  textDirection?: CellFormat['textDirection'];
  borders?: CellFormat['borders'];
}

function parseStyles(root: XmlElement | undefined): { xfs: ReadStyle[]; dxfs: Partial<CellFormat>[] } {
  if (!root) return { xfs: [], dxfs: [] };
  const numFmts = new Map<number, string>();
  const builtin: Record<number, string> = {
    0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
    14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM',
    20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)',
    39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0',
    49: '@',
  };
  for (const [id, code] of Object.entries(builtin)) numFmts.set(Number(id), code);
  for (const nf of descendants(root, 'numFmt')) {
    const id = Number(attr(nf, 'numFmtId'));
    const code = attr(nf, 'formatCode');
    if (Number.isFinite(id) && code) numFmts.set(id, code);
  }
  const fonts: CellFormat[] = [];
  const fontsEl = firstChild(root, 'fonts');
  if (fontsEl) {
    for (const font of childElements(fontsEl, 'font')) {
      const colorEl = firstChild(font, 'color');
      fonts.push({
        bold: Boolean(firstChild(font, 'b')),
        italic: Boolean(firstChild(font, 'i')),
        underline: Boolean(firstChild(font, 'u')),
        strike: Boolean(firstChild(font, 'strike')),
        fontSize: Number(attr(firstChild(font, 'sz'), 'val')) || undefined,
        fontFamily: attr(firstChild(font, 'name'), 'val'),
        color: colorToHex(attr(colorEl, 'rgb')) || (attr(colorEl, 'theme') !== undefined ? undefined : undefined),
      });
    }
  }
  const fills: (string | undefined)[] = [];
  const fillsEl = firstChild(root, 'fills');
  if (fillsEl) {
    for (const fill of childElements(fillsEl, 'fill')) {
      const pattern = firstChild(fill, 'patternFill');
      const fg = attr(firstChild(pattern, 'fgColor'), 'rgb');
      const patternType = attr(pattern, 'patternType');
      fills.push(patternType && patternType !== 'none' && patternType !== 'gray125' ? colorToHex(fg) || fg : undefined);
    }
  }
  const borders: (CellFormat['borders'] | undefined)[] = [];
  const bordersEl = firstChild(root, 'borders');
  if (bordersEl) {
    for (const border of childElements(bordersEl, 'border')) {
      const parsed: NonNullable<CellFormat['borders']> = {};
      let any = false;
      for (const side of ['top', 'bottom', 'left', 'right', 'diagonal'] as const) {
        const el = firstChild(border, side);
        const style = attr(el, 'style');
        if (el && style) {
          any = true;
          parsed[side] = {
            style: (style as NonNullable<NonNullable<CellFormat['borders']>['top']>['style']) || 'thin',
            color: colorToHex(attr(firstChild(el, 'color'), 'rgb')) || '000000',
          };
        }
      }
      borders.push(any ? parsed : undefined);
    }
  }
  const xfs: ReadStyle[] = [];
  const xfsEl = firstChild(root, 'cellXfs');
  if (xfsEl) {
    for (const xf of childElements(xfsEl, 'xf')) {
      const fontIdx = Number(attr(xf, 'fontId')) || 0;
      const fillIdx = Number(attr(xf, 'fillId')) || 0;
      const borderIdx = Number(attr(xf, 'borderId')) || 0;
      const numFmtId = Number(attr(xf, 'numFmtId')) || 0;
      const font = fonts[fontIdx] || {};
      const alignment = firstChild(xf, 'alignment');
      const hRaw = attr(alignment, 'horizontal');
      const vRaw = attr(alignment, 'vertical');
      xfs.push({
        numFmt: numFmts.get(numFmtId) || 'General',
        bold: Boolean(font.bold),
        italic: Boolean(font.italic),
        underline: Boolean(font.underline),
        strike: Boolean(font.strike),
        fontSize: font.fontSize,
        fontFamily: font.fontFamily,
        color: font.color,
        fill: fills[fillIdx],
        hAlign: hRaw === 'center' || hRaw === 'right' || hRaw === 'justify' || hRaw === 'left' ? hRaw : undefined,
        vAlign: vRaw === 'center' || vRaw === 'top' || vRaw === 'bottom' ? vRaw : undefined,
        wrapText: attr(alignment, 'wrapText') === '1' || attr(alignment, 'wrapText') === 'true',
        shrinkToFit: attr(alignment, 'shrinkToFit') === '1',
        textDirection: attr(alignment, 'textDirection') === 'rtl' ? 'rtl' : undefined,
        borders: borders[borderIdx],
      });
    }
  }
  const dxfs: Partial<CellFormat>[] = [];
  const dxfsEl = firstChild(root, 'dxfs');
  if (dxfsEl) {
    for (const dxf of childElements(dxfsEl, 'dxf')) {
      const style: Partial<CellFormat> = {};
      const font = firstChild(dxf, 'font');
      if (font) {
        if (firstChild(font, 'b')) style.bold = true;
        if (firstChild(font, 'i')) style.italic = true;
        if (firstChild(font, 'u')) style.underline = true;
        if (firstChild(font, 'strike')) style.strike = true;
        const color = colorToHex(attr(firstChild(font, 'color'), 'rgb'));
        if (color) style.color = color;
      }
      const fill = firstChild(dxf, 'fill');
      if (fill) {
        const color = colorToHex(attr(firstChild(firstChild(fill, 'patternFill'), 'fgColor'), 'rgb'));
        if (color) style.fill = color;
      }
      dxfs.push(style);
    }
  }
  return { xfs, dxfs };
}

function styleToFormat(style: ReadStyle | undefined): CellFormat | undefined {
  if (!style) return undefined;
  const format: CellFormat = {};
  if (style.numFmt && style.numFmt !== 'General') format.numFmt = style.numFmt;
  if (style.bold) format.bold = true;
  if (style.italic) format.italic = true;
  if (style.underline) format.underline = true;
  if (style.strike) format.strike = true;
  if (style.fontSize && style.fontSize !== 11) format.fontSize = style.fontSize;
  if (style.fontFamily && style.fontFamily !== 'Calibri') format.fontFamily = style.fontFamily;
  if (style.color && style.color !== '000000') format.color = style.color;
  if (style.fill) format.fill = style.fill;
  if (style.hAlign) format.hAlign = style.hAlign;
  if (style.vAlign) format.vAlign = style.vAlign;
  if (style.wrapText) format.wrapText = true;
  if (style.shrinkToFit) format.shrinkToFit = true;
  if (style.textDirection) format.textDirection = style.textDirection;
  if (style.borders) format.borders = style.borders;
  return Object.keys(format).length ? format : undefined;
}

function parseFormulaReferences(formula: string): string {
  return formula.startsWith('=') ? formula : `=${formula}`;
}

function parseCfRule(rule: XmlElement, dxfs: Partial<CellFormat>[]): { rule: Omit<ConditionalFormatRule, 'id' | 'range' | 'priority'>; dxfId?: number } | null {
  const type = attr(rule, 'type') || '';
  const operator = attr(rule, 'operator');
  const formulas = childElements(rule, 'formula').map((f) => textOf(f));
  const dxfIdRaw = attr(rule, 'dxfId');
  const dxfId = dxfIdRaw !== undefined ? Number(dxfIdRaw) : undefined;
  const base: Omit<ConditionalFormatRule, 'id' | 'range' | 'priority'> = {
    type: 'greaterThan',
    stopIfTrue: attr(rule, 'stopIfTrue') === '1' || undefined,
    style: dxfId !== undefined && dxfs[dxfId] ? dxfs[dxfId] : undefined,
  };
  switch (type) {
    case 'cellIs': {
      const map: Record<string, ConditionalFormatRule['type']> = { greaterThan: 'greaterThan', lessThan: 'lessThan', equal: 'equalTo', notEqual: 'notEqual', between: 'between' };
      base.type = map[operator || ''] || 'greaterThan';
      base.value1 = formulas[0];
      base.value2 = formulas[1];
      return { rule: base, dxfId };
    }
    case 'containsText':
      base.type = 'textContains';
      base.text = attr(rule, 'text') || '';
      base.value1 = base.text;
      return { rule: base, dxfId };
    case 'duplicateValues':
      base.type = 'duplicate';
      return { rule: base, dxfId };
    case 'uniqueValues':
      base.type = 'unique';
      return { rule: base, dxfId };
    case 'top10':
      base.type = attr(rule, 'bottom') === '1' ? 'bottom10' : 'top10';
      base.topN = Number(attr(rule, 'rank')) || 10;
      return { rule: base, dxfId };
    case 'aboveAverage':
      base.type = attr(rule, 'aboveAverage') === '0' ? 'belowAverage' : 'aboveAverage';
      return { rule: base, dxfId };
    case 'expression':
      base.type = 'formula';
      base.value1 = formulas[0];
      return { rule: base, dxfId };
    case 'dataBar': {
      const bar = firstChild(rule, 'dataBar');
      base.type = 'dataBar';
      base.dataBar = { color: colorToHex(attr(firstChild(bar, 'color'), 'rgb')) || '638EC6', gradient: true };
      return { rule: base };
    }
    case 'colorScale': {
      const scale = firstChild(rule, 'colorScale');
      const colors = (scale ? childElements(scale, 'color') : []).map((c) => colorToHex(attr(c, 'rgb')) || attr(c, 'rgb') || 'FFFFFF');
      base.type = 'colorScale';
      base.colorScale = { colors: colors.length ? colors : ['F8696B', '63BE7B'] };
      return { rule: base };
    }
    case 'iconSet': {
      const iconEl = firstChild(rule, 'iconSet');
      const raw = attr(iconEl, 'iconSet') || '3TrafficLights1';
      const set: NonNullable<ConditionalFormatRule['iconSet']>['set'] = raw.startsWith('3Arrows')
        ? '3Arrows'
        : raw.startsWith('4')
          ? '4Rating'
          : raw.startsWith('5')
            ? '5Rating'
            : raw.startsWith('3Symbols')
              ? '3Symbols'
              : '3TrafficLights';
      base.type = 'iconSet';
      base.iconSet = { set };
      return { rule: base };
    }
    default:
      return null;
  }
}

function parseSheet(
  root: XmlElement,
  sheetName: string,
  sharedStrings: string[],
  styles: { xfs: ReadStyle[]; dxfs: Partial<CellFormat>[] },
  tables: SpreadsheetTable[],
): SheetData {
  const sheet: SheetData = { name: sheetName, rows: [['']] };
  const sheetPr = firstChild(root, 'sheetPr');
  const tabColor = normalizeColor(attr(firstChild(sheetPr, 'tabColor'), 'rgb'));
  if (tabColor) sheet.color = tabColor;

  const sheetViews = firstChild(root, 'sheetViews');
  const sheetView = firstChild(sheetViews, 'sheetView');
  const pane = firstChild(sheetView, 'pane');
  if (pane) {
    const state = attr(pane, 'state');
    const ySplit = Number(attr(pane, 'ySplit')) || 0;
    const xSplit = Number(attr(pane, 'xSplit')) || 0;
    if (state === 'frozen' || state === 'frozenSplit') {
      if (ySplit > 0) sheet.frozenRows = ySplit;
      if (xSplit > 0) sheet.frozenColumns = xSplit;
    } else if (state === 'split') {
      if (ySplit > 0) sheet.splitRows = ySplit;
      if (xSplit > 0) sheet.splitColumns = xSplit;
    }
  }

  const colsEl = firstChild(root, 'cols');
  if (colsEl) {
    for (const col of childElements(colsEl, 'col')) {
      const min = Math.max(1, Number(attr(col, 'min')) || 1);
      const max = Math.min(MAX_COLS, Number(attr(col, 'max')) || min);
      const width = Number(attr(col, 'width'));
      if (Number.isFinite(width)) {
        if (!sheet.colWidths) sheet.colWidths = {};
        for (let c = min; c <= Math.min(max, min + 200); c += 1) sheet.colWidths[c - 1] = width;
      }
    }
  }

  const rows: string[][] = [];
  let cellFormats: Record<string, CellFormat> | undefined;
  const sheetData = firstChild(root, 'sheetData');
  if (!sheetData) throw new WorkbookFormatError(`Sheet ${sheetName} has no sheetData`);
  for (const rowEl of childElements(sheetData, 'row')) {
    const r = Number(attr(rowEl, 'r')) - 1;
    if (!Number.isFinite(r) || r < 0) continue;
    if (r >= MAX_ROWS) throw new WorkbookFormatError(`Sheet ${sheetName} exceeds the ${MAX_ROWS} row import limit`);
    const height = Number(attr(rowEl, 'ht'));
    if (attr(rowEl, 'customHeight') === '1' && Number.isFinite(height)) {
      if (!sheet.rowHeights) sheet.rowHeights = {};
      sheet.rowHeights[r] = height;
    }
    while (rows.length <= r) rows.push([]);
    const row = rows[r];
    for (const cellEl of childElements(rowEl, 'c')) {
      const ref = attr(cellEl, 'r');
      const addr = ref ? parseCellAddress(ref) : null;
      if (!addr) continue;
      if (addr.c >= MAX_COLS) throw new WorkbookFormatError(`Sheet ${sheetName} exceeds the ${MAX_COLS} column import limit`);
      while (row.length <= addr.c) row.push('');
      const t = attr(cellEl, 't') || '';
      const formulaEl = firstChild(cellEl, 'f');
      const vEl = firstChild(cellEl, 'v');
      let raw = '';
      if (formulaEl && textOf(formulaEl).length) {
        raw = parseFormulaReferences(textOf(formulaEl));
      } else if (t === 's') {
        const idx = Number(textOf(vEl));
        raw = sharedStrings[idx] ?? '';
      } else if (t === 'inlineStr') {
        const is = firstChild(cellEl, 'is');
        raw = textOf(is);
      } else if (t === 'b') {
        raw = textOf(vEl) === '1' ? 'TRUE' : 'FALSE';
      } else if (t === 'str') {
        raw = textOf(vEl);
      } else if (t === 'e') {
        raw = textOf(vEl);
      } else if (vEl) {
        raw = textOf(vEl);
      }
      row[addr.c] = raw;
      const sIdx = Number(attr(cellEl, 's'));
      if (Number.isFinite(sIdx) && sIdx > 0) {
        const format = styleToFormat(styles.xfs[sIdx]);
        if (format) {
          if (!cellFormats) cellFormats = {};
          cellFormats[cellKey(addr.r, addr.c)] = format;
        }
      }
    }
  }
  sheet.rows = rows.length ? rows : [['']];
  if (cellFormats) sheet.cellFormats = cellFormats;

  const mergeCells = firstChild(root, 'mergeCells');
  if (mergeCells) {
    const merged = childElements(mergeCells, 'mergeCell').map((el) => attr(el, 'ref')).filter((v): v is string => Boolean(v));
    if (merged.length) sheet.mergedCells = merged;
  }

  const cfEls = childElements(root, 'conditionalFormatting');
  if (cfEls.length) {
    const rules: ConditionalFormatRule[] = [];
    let priority = 0;
    for (const cf of cfEls) {
      const sqref = attr(cf, 'sqref') || '';
      for (const ruleEl of childElements(cf, 'cfRule')) {
        const parsed = parseCfRule(ruleEl, styles.dxfs);
        if (!parsed) continue;
        const rawPriority = Number(attr(ruleEl, 'priority'));
        rules.push({
          id: `cf-${sheetName}-${rules.length + 1}`,
          range: sqref,
          ...parsed.rule,
          priority: Number.isFinite(rawPriority) && rawPriority > 0 ? rawPriority - 1 : priority,
        });
        priority += 1;
      }
    }
    rules.sort((a, b) => a.priority - b.priority);
    rules.forEach((rule, i) => {
      rule.priority = i;
    });
    if (rules.length) sheet.conditionalFormats = rules;
  }

  const dvEls = firstChild(root, 'dataValidations');
  if (dvEls) {
    const validations: DataValidation[] = [];
    for (const dv of childElements(dvEls, 'dataValidation')) {
      const typeRaw = attr(dv, 'type') || 'custom';
      const type: DataValidation['type'] = ['whole', 'decimal', 'list', 'date', 'time', 'textLength', 'custom'].includes(typeRaw)
        ? (typeRaw as DataValidation['type'])
        : 'custom';
      const op = attr(dv, 'operator') as DataValidation['operator'] | undefined;
      validations.push({
        id: `dv-${sheetName}-${validations.length + 1}`,
        range: attr(dv, 'sqref') || 'A1',
        type,
        operator: op,
        formula1: textOf(firstChild(dv, 'formula1')) || undefined,
        formula2: textOf(firstChild(dv, 'formula2')) || undefined,
        allowBlank: attr(dv, 'allowBlank') === '1',
        showErrorMessage: attr(dv, 'showErrorMessage') !== '0',
        errorStyle: (attr(dv, 'errorStyle') as DataValidation['errorStyle']) || undefined,
        errorTitle: attr(dv, 'errorTitle'),
        errorMessage: attr(dv, 'error'),
        showInputMessage: attr(dv, 'showInputMessage') === '1',
        promptTitle: attr(dv, 'promptTitle'),
        promptMessage: attr(dv, 'prompt'),
      });
    }
    if (validations.length) sheet.validations = validations;
  }

  const autoFilter = firstChild(root, 'autoFilter');
  const autoRef = attr(autoFilter, 'ref');
  if (autoRef) sheet.autoFilter = { range: autoRef };
  if (tables.length) sheet.tables = tables;

  const print: PrintSettings = {};
  const pageSetup = firstChild(root, 'pageSetup');
  if (pageSetup) {
    const paper = Number(attr(pageSetup, 'paperSize'));
    if (paper === 1) print.pageSize = 'letter';
    else if (paper === 5) print.pageSize = 'legal';
    else if (paper === 8) print.pageSize = 'a3';
    else if (paper === 9) print.pageSize = 'a4';
    const orientation = attr(pageSetup, 'orientation');
    if (orientation) print.orientation = orientation === 'landscape' ? 'landscape' : 'portrait';
    const scale = Number(attr(pageSetup, 'scale'));
    if (Number.isFinite(scale) && scale > 0) print.scale = scale;
    const fitW = Number(attr(pageSetup, 'fitToWidth'));
    if (Number.isFinite(fitW) && fitW > 0) print.fitToWidth = fitW;
    const fitH = Number(attr(pageSetup, 'fitToHeight'));
    if (Number.isFinite(fitH) && fitH > 0) print.fitToHeight = fitH;
  }
  const printOptions = firstChild(root, 'printOptions');
  if (printOptions) {
    if (attr(printOptions, 'gridLines') === '1') print.showGridlines = true;
    if (attr(printOptions, 'headings') === '1') print.showRowColHeadings = true;
  }
  const headerFooter = firstChild(root, 'headerFooter');
  if (headerFooter) {
    const oddHeader = textOf(firstChild(headerFooter, 'oddHeader'));
    const oddFooter = textOf(firstChild(headerFooter, 'oddFooter'));
    if (oddHeader) print.header = oddHeader;
    if (oddFooter) print.footer = oddFooter;
  }
  const rowBreaks = firstChild(root, 'rowBreaks');
  if (rowBreaks) {
    const breaks = childElements(rowBreaks, 'brk').map((el) => Number(attr(el, 'id'))).filter((n) => Number.isFinite(n));
    if (breaks.length) print.pageBreaks = breaks;
  }
  if (Object.keys(print).length) sheet.print = print;
  return sheet;
}

export async function readXlsx(bytes: Uint8Array): Promise<WorkbookData> {
  if (!bytes || bytes.length < 4) throw new WorkbookFormatError('Malformed XLSX: file is empty');
  if (bytes.length > MAX_PACKAGE_BYTES) throw new WorkbookFormatError('XLSX package exceeds the 100 MB limit');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    throw new WorkbookFormatError(`Malformed XLSX: cannot open package (${err instanceof Error ? err.message : String(err)})`);
  }
  // Aggregate uncompressed size guard (zip bomb protection).
  let totalUncompressed = 0;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (name.includes('..') || name.startsWith('/')) throw new WorkbookFormatError('Malformed XLSX: unsafe package path');
    const data = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
    totalUncompressed += data?.uncompressedSize ?? 0;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) throw new WorkbookFormatError('XLSX package exceeds the 300 MB decompressed limit');
  }
  const workbookEntry = zip.file('xl/workbook.xml');
  if (!workbookEntry) throw new WorkbookFormatError('Malformed XLSX: missing xl/workbook.xml');
  const parse = (text: string, label: string): XmlElement => {
    try {
      return parseXml(text);
    } catch (err) {
      throw new WorkbookFormatError(`Malformed XLSX: invalid XML in ${label}`);
    }
  };
  const workbookRoot = parse(await workbookEntry.async('string'), 'xl/workbook.xml');
  const records = firstChild(workbookRoot, 'sheets');
  const sheetEls = records ? childElements(records, 'sheet') : [];
  if (!sheetEls.length) throw new WorkbookFormatError('Malformed XLSX: workbook has no sheets');
  if (sheetEls.length > 100) throw new WorkbookFormatError('XLSX workbook has more than 100 sheets');

  // Relationships map rId -> target.
  const relTargets = new Map<string, string>();
  const relsEntry = zip.file('xl/_rels/workbook.xml.rels');
  if (relsEntry) {
    const relsRoot = parse(await relsEntry.async('string'), 'xl/_rels/workbook.xml.rels');
    for (const rel of descendants(relsRoot, 'Relationship')) {
      const id = attr(rel, 'Id');
      const target = attr(rel, 'Target');
      if (id && target) relTargets.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`);
    }
  }

  // Shared strings.
  const sharedStrings: string[] = [];
  const ssEntry = zip.file('xl/sharedStrings.xml');
  if (ssEntry) {
    const ssRoot = parse(await ssEntry.async('string'), 'xl/sharedStrings.xml');
    for (const si of childElements(ssRoot, 'si')) sharedStrings.push(textOf(si));
  }

  // Styles.
  const stylesEntry = zip.file('xl/styles.xml');
  const styles = parseStyles(stylesEntry ? parse(await stylesEntry.async('string'), 'xl/styles.xml') : undefined);

  // Workbook extras and defined names.
  let extras: Record<string, unknown> | null = null;
  const extrasEntry = zip.file('xl/hi/extras.json');
  if (extrasEntry) {
    try {
      extras = JSON.parse(await extrasEntry.async('string')) as Record<string, unknown>;
    } catch {
      extras = null;
    }
  }

  const workbook: WorkbookData = { sheets: [], format: 'xlsx', definedNames: [] };
  const definedNamesEl = firstChild(workbookRoot, 'definedNames');
  if (definedNamesEl) {
    for (const dn of childElements(definedNamesEl, 'definedName')) {
      const name = attr(dn, 'name');
      const refersTo = textOf(dn).trim();
      if (!name || !refersTo) continue;
      if (name.startsWith('_xlnm.')) continue;
      let refers = refersTo.replace(/^=/, '');
      let sheet: string | undefined;
      const match = /^'?((?:[^']|'')+)'?!/.exec(refers);
      if (match) {
        sheet = match[1].replace(/''/g, "'");
        const localIdx = attr(dn, 'localSheetId');
        if (localIdx !== undefined && workbook.sheets[Number(localIdx)]) sheet = workbook.sheets[Number(localIdx)].name;
        refers = refers.replace(/^.*?!/, '');
      } else {
        const localIdx = attr(dn, 'localSheetId');
        if (localIdx !== undefined && workbook.sheets[Number(localIdx)]) sheet = workbook.sheets[Number(localIdx)].name;
      }
      refers = refers.replace(/\$/g, '');
      workbook.definedNames!.push({ name, refersTo: refers, sheet });
    }
  }

  const bookViews = firstChild(workbookRoot, 'bookViews');
  const workbookView = firstChild(bookViews, 'workbookView');
  const activeTab = Number(attr(workbookView, 'activeTab'));
  if (Number.isFinite(activeTab)) workbook.activeSheet = activeTab;

  const extrasSheets = ((extras?.sheets as Array<Record<string, unknown>>) || []);
  const extrasByName = new Map<string, Record<string, unknown>>();
  for (const item of extrasSheets) {
    if (typeof item.name === 'string') extrasByName.set(item.name, item);
  }

  for (let i = 0; i < sheetEls.length; i += 1) {
    const sheetEl = sheetEls[i];
    const name = attr(sheetEl, 'name') || `Sheet${i + 1}`;
    const relId = attr(sheetEl, 'id');
    const target = (relId && relTargets.get(relId)) || `xl/worksheets/sheet${i + 1}.xml`;
    const entry = zip.file(target);
    if (!entry) throw new WorkbookFormatError(`Malformed XLSX: missing worksheet ${target}`);
    const sheetRoot = parse(await entry.async('string'), target);
    if (sheetRoot.name !== 'worksheet' && !sheetRoot.name.endsWith(':worksheet')) {
      throw new WorkbookFormatError(`Malformed XLSX: ${target} is not a worksheet`);
    }
    // Tables for this sheet.
    const tables: SpreadsheetTable[] = [];
    const tableParts = firstChild(sheetRoot, 'tableParts');
    if (tableParts) {
      const sheetRelEntry = zip.file(target.replace('worksheets/', 'worksheets/_rels/') + '.rels');
      const sheetRels = new Map<string, string>();
      if (sheetRelEntry) {
        const relRoot = parse(await sheetRelEntry.async('string'), 'worksheet rels');
        for (const rel of descendants(relRoot, 'Relationship')) {
          const id = attr(rel, 'Id');
          const relTarget = attr(rel, 'Target');
          if (id && relTarget) sheetRels.set(id, `xl/${relTarget.replace(/^\.\.\//, '').replace(/^\.\//, '')}`);
        }
      }
      for (const part of childElements(tableParts, 'tablePart')) {
        const rid = attr(part, 'id');
        const tTarget = rid ? sheetRels.get(rid) : undefined;
        if (!tTarget) continue;
        const tEntry = zip.file(tTarget);
        if (!tEntry) continue;
        const tRoot = parse(await tEntry.async('string'), tTarget);
        const tName = attr(tRoot, 'name') || attr(tRoot, 'displayName');
        const tRef = attr(tRoot, 'ref');
        if (!tName || !tRef) continue;
        const columnsNode = firstChild(tRoot, 'tableColumns');
        const columns = (columnsNode ? childElements(columnsNode, 'tableColumn') : []).map((col, idx) => ({
          id: `col-${idx + 1}`,
          name: attr(col, 'name') || `Column${idx + 1}`,
        }));
        const styleInfo = firstChild(tRoot, 'tableStyleInfo');
        tables.push({
          id: attr(tRoot, 'id') || `table-${i}-${tables.length + 1}`,
          name: tName,
          sheet: name,
          range: tRef,
          columns,
          headerRow: attr(tRoot, 'headerRowCount') !== '0',
          totalsRow: Number(attr(tRoot, 'totalsRowCount')) > 0 || attr(tRoot, 'totalsRowShown') === '1',
          bandedRows: attr(styleInfo, 'showRowStripes') !== '0',
          filterButton: Boolean(firstChild(tRoot, 'autoFilter')),
        });
      }
    }
    let sheet = parseSheet(sheetRoot, name, sharedStrings, styles, tables);
    const extrasSheet = extrasByName.get(name);
    if (extrasSheet) {
      if (Array.isArray(extrasSheet.charts)) sheet.charts = extrasSheet.charts as ChartSpec[];
      if (Array.isArray(extrasSheet.pivots)) sheet.pivots = extrasSheet.pivots as SheetData['pivots'];
      if (Array.isArray(extrasSheet.sparklines)) sheet.sparklines = extrasSheet.sparklines as SparklineSpec[];
      if (extrasSheet.print && typeof extrasSheet.print === 'object') {
        const extPrint = extrasSheet.print as Partial<PrintSettings>;
        sheet.print = { ...extPrint, ...(sheet.print || {}) };
        if (extPrint.printArea) sheet.print.printArea = extPrint.printArea;
        if (extPrint.pageOrder) sheet.print.pageOrder = extPrint.pageOrder;
        if (extPrint.margins) sheet.print.margins = extPrint.margins;
      }
      if (typeof extrasSheet.splitRows === 'number') sheet.splitRows = extrasSheet.splitRows;
      if (typeof extrasSheet.splitColumns === 'number') sheet.splitColumns = extrasSheet.splitColumns;
      if (extrasSheet.autoFilterCriteria && typeof extrasSheet.autoFilterCriteria === 'object') {
        sheet.autoFilter = { range: sheet.autoFilter?.range || '', criteria: extrasSheet.autoFilterCriteria as Record<number, string> };
      }
      const flags = extrasSheet.tableFlags;
      if (Array.isArray(flags)) {
        for (const flag of flags as Array<{ name?: string; totalsRowFunctions?: Record<string, string> }>) {
          const table = (sheet.tables || []).find((t) => t.name === flag.name);
          if (table && flag.totalsRowFunctions) table.totalsRowFunctions = flag.totalsRowFunctions;
        }
      }
    }
    const hidden = attr(sheetEl, 'state') === 'hidden' || attr(sheetEl, 'state') === 'veryHidden';
    if (hidden) sheet.hidden = true;
    workbook.sheets.push(sheet);
    void sheet;
  }
  if (extras && typeof extras.activeSheet === 'number') workbook.activeSheet = extras.activeSheet;
  if (!workbook.sheets.length) throw new WorkbookFormatError('Malformed XLSX: no readable sheets');
  return workbook;
}

/** Format a value using the sheet's cell format for previews and PDF export. */
export function formatCellDisplay(engine: FormulaEngine, sheetIndex: number, row: number, col: number): string {
  return engine.getDisplay(sheetIndex, row, col);
}

export { formatValue };
