/** HI-owned print layout and PDF export (OF-17). */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { FormulaEngine } from './formula.ts';
import { FormulaError } from './formula-types.ts';
import {
  addressOf,
  getCellFormat,
  parseRangeRef,
  type PrintSettings,
  type SheetData,
  type SparklineSpec,
  type WorkbookData,
} from './model.ts';
import { evaluateConditionalFormatting } from './conditional.ts';
import { computeSparklineValues } from './data-ops.ts';

const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a3: [841.89, 1190.55],
};

/** Escape text for safe insertion into an HTML context. */
function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PrintRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface PrintSparklineItem {
  spec: SparklineSpec;
  values: number[];
  r: number;
  c: number;
}

export interface PrintPage {
  pageNumber: number;
  totalPages: number;
  sheetName: string;
  range: PrintRange;
  header: string;
  footer: string;
  showGridlines: boolean;
  showRowColHeadings: boolean;
  scale: number;
  colWidths: number[];
  rowHeights: number[];
  sparklines: PrintSparklineItem[];
}

export interface PrintLayout {
  pages: PrintPage[];
  settings: PrintSettings;
  headerText: string;
  footerText: string;
}

export function expandHeaderFooter(
  template: string,
  page: number,
  totalPages: number,
  sheetName: string,
  date: Date,
  fileName: string,
): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const dateText = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return template
    .replace(/&&/g, '\u0000')
    .replace(/&\[Page\]/gi, String(page))
    .replace(/&P/gi, String(page))
    .replace(/&\[Pages\]/gi, String(totalPages))
    .replace(/&N/gi, String(totalPages))
    .replace(/&\[Tab\]/gi, sheetName)
    .replace(/&A/gi, sheetName)
    .replace(/&\[Date\]/gi, dateText)
    .replace(/&D/gi, dateText)
    .replace(/&\[File\]/gi, fileName)
    .replace(/&F/gi, fileName)
    .replace(/&"([^"]*)"\s*,?/g, '')
    .replace(/&(\d+)/g, '')
    .replace(/\u0000/g, '&');
}

function usedRange(sheet: SheetData): PrintRange {
  let maxR = 0;
  let maxC = 0;
  for (let r = 0; r < sheet.rows.length; r += 1) {
    const row = sheet.rows[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== '') {
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
  }
  return { r1: 0, c1: 0, r2: Math.max(0, maxR), c2: Math.max(0, maxC) };
}

export function resolvePrintRange(sheet: SheetData): PrintRange {
  const print = sheet.print || {};
  if (print.printArea) {
    const ref = parseRangeRef(print.printArea);
    if (ref) return ref;
  }
  return usedRange(sheet);
}

function defaultMargins(): NonNullable<PrintSettings['margins']> {
  return { top: 36, right: 36, bottom: 36, left: 36 };
}

/** Lay out print pages for one sheet using page size, orientation, scale, fit, breaks and page order. */
export function layoutPrintPages(
  workbook: WorkbookData,
  sheetIndex: number,
  options: { engine?: FormulaEngine; date?: Date; fileName?: string } = {},
): PrintLayout {
  const sheet = workbook.sheets[sheetIndex];
  if (!sheet) return { pages: [], settings: {}, headerText: '', footerText: '' };
  const print: PrintSettings = sheet.print || {};
  const engine = options.engine || new FormulaEngine(workbook);
  const [baseW, baseH] = PAGE_SIZES[print.pageSize || 'a4'] || PAGE_SIZES.a4;
  const landscape = print.orientation === 'landscape';
  const pageW = landscape ? baseH : baseW;
  const pageH = landscape ? baseW : baseH;
  const margins = { ...defaultMargins(), ...(print.margins || {}) };
  const range = resolvePrintRange(sheet);
  const cols = range.c2 - range.c1 + 1;
  const rows = range.r2 - range.r1 + 1;

  // Column widths and row heights in points.
  const rawColWidths: number[] = [];
  for (let c = range.c1; c <= range.c2; c += 1) rawColWidths.push((sheet.colWidths?.[c] ?? 10) * 7);
  const rawRowHeights: number[] = [];
  for (let r = range.r1; r <= range.r2; r += 1) rawRowHeights.push(sheet.rowHeights?.[r] ?? 18);

  let scale = (print.scale && print.scale > 0 ? print.scale : 100) / 100;
  const usableW = pageW - margins.left - margins.right;
  const usableH = pageH - margins.top - margins.bottom;
  const fitW = print.fitToWidth && print.fitToWidth > 0 ? print.fitToWidth : 0;
  const fitH = print.fitToHeight && print.fitToHeight > 0 ? print.fitToHeight : 0;
  if (fitW) {
    const totalW = rawColWidths.reduce((a, b) => a + b, 0);
    const target = usableW * fitW;
    if (totalW * scale > target) scale = target / totalW;
  }
  if (fitH) {
    const totalH = rawRowHeights.reduce((a, b) => a + b, 0);
    const target = usableH * fitH;
    if (totalH * scale > target) scale = Math.min(scale, target / totalH);
  }
  const colWidths = rawColWidths.map((w) => w * scale);
  const rowHeights = rawRowHeights.map((h) => h * scale);

  // Horizontal chunks (columns) and vertical chunks (rows) with manual page breaks.
  const colChunks: number[][] = [];
  {
    let current: number[] = [];
    let width = 0;
    for (let i = 0; i < cols; i += 1) {
      if (current.length && width + colWidths[i] > usableW + 0.01) {
        colChunks.push(current);
        current = [];
        width = 0;
      }
      current.push(i);
      width += colWidths[i];
    }
    if (current.length) colChunks.push(current);
  }
  const breakSet = new Set((print.pageBreaks || []).map((br) => br - 1));
  const rowChunks: number[][] = [];
  {
    let current: number[] = [];
    let height = 0;
    for (let i = 0; i < rows; i += 1) {
      const globalRow = range.r1 + i;
      if (current.length && (height + rowHeights[i] > usableH + 0.01 || breakSet.has(globalRow - 1))) {
        rowChunks.push(current);
        current = [];
        height = 0;
      }
      current.push(i);
      height += rowHeights[i];
    }
    if (current.length) rowChunks.push(current);
  }

  const pageOrder = print.pageOrder || 'downThenOver';
  const combinations: { colChunk: number[]; rowChunk: number[] }[] = [];
  if (pageOrder === 'overThenDown') {
    for (const rowChunk of rowChunks) for (const colChunk of colChunks) combinations.push({ colChunk, rowChunk });
  } else {
    for (const colChunk of colChunks) for (const rowChunk of rowChunks) combinations.push({ colChunk, rowChunk });
  }
  const totalPages = combinations.length;
  const date = options.date || new Date();
  const fileName = options.fileName || 'workbook';
  const sparklines: PrintSparklineItem[] = [];
  for (const spark of sheet.sparklines || []) {
    const addr = parseRangeRef(spark.cell);
    if (!addr) continue;
    const sparkSheetIndex = workbook.sheets.findIndex((s) => s.name === (spark.sheet || sheet.name));
    const idx = sparkSheetIndex >= 0 ? sparkSheetIndex : sheetIndex;
    sparklines.push({ spec: spark, values: computeSparklineValues(engine, idx, spark.range), r: addr.r1, c: addr.c1 });
  }

  const pages: PrintPage[] = combinations.map((combo, i) => {
    const pageNumber = i + 1;
    return {
      pageNumber,
      totalPages,
      sheetName: sheet.name,
      range: { r1: range.r1, c1: range.c1, r2: range.r2, c2: range.c2 },
      header: expandHeaderFooter(print.header || '', pageNumber, totalPages, sheet.name, date, fileName),
      footer: expandHeaderFooter(print.footer || '', pageNumber, totalPages, sheet.name, date, fileName),
      showGridlines: Boolean(print.showGridlines),
      showRowColHeadings: Boolean(print.showRowColHeadings),
      scale,
      colWidths,
      rowHeights,
      sparklines: sparklines.filter((item) => {
        const rOff = item.r - range.r1;
        const cOff = item.c - range.c1;
        return combo.rowChunk.includes(rOff) && combo.colChunk.includes(cOff);
      }),
    };
  });
  // Store chunk membership for rendering without widening the public type too much.
  (pages as (PrintPage & { _rowChunk: number[]; _colChunk: number[] })[]).forEach((page, i) => {
    page._rowChunk = combinations[i].rowChunk;
    page._colChunk = combinations[i].colChunk;
  });
  return {
    pages,
    settings: print,
    headerText: expandHeaderFooter(print.header || '', 1, totalPages, sheet.name, date, fileName),
    footerText: expandHeaderFooter(print.footer || '', 1, totalPages, sheet.name, date, fileName),
  };
}

function hexToRgb01(hex: string | undefined): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.slice(-6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return null;
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function pdfColor(hex: string | undefined): ReturnType<typeof rgb> | null {
  const parsed = hexToRgb01(hex);
  if (!parsed) return null;
  return rgb(parsed[0], parsed[1], parsed[2]);
}

function safePdfText(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
  const clean = safePdfText(text);
  if (maxWidth <= 0) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}…`, size) > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

/** Export a workbook (or selected sheets) to a PDF document. */
export async function exportWorkbookPdf(
  workbook: WorkbookData,
  options: { sheetIndices?: number[]; engine?: FormulaEngine; fileName?: string; date?: Date } = {},
): Promise<Uint8Array> {
  const engine = options.engine || new FormulaEngine(workbook, { now: options.date });
  engine.recalc();
  const pdf = await PDFDocument.create();
  pdf.setTitle('HI Spreadsheet Export');
  pdf.setProducer('HI Spreadsheets');
  pdf.setCreator('HI');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const indices = options.sheetIndices && options.sheetIndices.length
    ? options.sheetIndices
    : workbook.sheets.map((_, i) => i).filter((i) => !workbook.sheets[i].hidden);

  for (const sheetIndex of indices) {
    const sheet = workbook.sheets[sheetIndex];
    if (!sheet) continue;
    const layout = layoutPrintPages(workbook, sheetIndex, { engine, fileName: options.fileName, date: options.date });
    const print = sheet.print || {};
    const [baseW, baseH] = PAGE_SIZES[print.pageSize || 'a4'] || PAGE_SIZES.a4;
    const pageW = print.orientation === 'landscape' ? baseH : baseW;
    const pageH = print.orientation === 'landscape' ? baseW : baseH;
    const margins = { ...defaultMargins(), ...(print.margins || {}) };
    const cf = evaluateConditionalFormatting(engine, sheetIndex, sheet);
    for (const pageInfo of layout.pages) {
      const page = pdf.addPage([pageW, pageH]);
      const rowChunk = (pageInfo as PrintPage & { _rowChunk?: number[] })._rowChunk || [];
      const colChunk = (pageInfo as PrintPage & { _colChunk?: number[] })._colChunk || [];
      const showHeadings = pageInfo.showRowColHeadings;
      const headingW = showHeadings ? 24 : 0;
      const headingH = showHeadings ? 16 : 0;
      const headerY = pageH - margins.top;
      const bodyTop = headerY - (pageInfo.header ? 14 : 0) - headingH;
      const left = margins.left + headingW;
      if (pageInfo.header) {
        page.drawText(safePdfText(pageInfo.header), { x: margins.left, y: headerY - 6, size: 8, font, color: rgb(0.3, 0.3, 0.3) });
      }
      if (showHeadings) {
        // Column letters.
        let x = left;
        for (const cOff of colChunk) {
          const width = pageInfo.colWidths[cOff];
          const letter = addressOf(0, pageInfo.range.c1 + cOff).replace(/\d+/g, '');
          page.drawText(letter, { x: x + 2, y: bodyTop + 4, size: 7, font, color: rgb(0.35, 0.35, 0.35) });
          x += width;
        }
      }
      // Build y positions for rows.
      let yTop = bodyTop;
      const rowPositions = new Map<number, { y: number; height: number }>();
      for (const rOff of rowChunk) {
        const height = pageInfo.rowHeights[rOff];
        rowPositions.set(rOff, { y: yTop, height });
        if (showHeadings) {
          page.drawText(String(pageInfo.range.r1 + rOff + 1), { x: margins.left + 2, y: yTop - height + 4, size: 7, font, color: rgb(0.35, 0.35, 0.35) });
        }
        yTop -= height;
      }
      const cellX = new Map<number, number>();
      {
        let x = left;
        for (const cOff of colChunk) {
          cellX.set(cOff, x);
          x += pageInfo.colWidths[cOff];
        }
      }
      // Cell fills and text.
      for (const rOff of rowChunk) {
        const pos = rowPositions.get(rOff)!;
        const globalRow = pageInfo.range.r1 + rOff;
        for (const cOff of colChunk) {
          const globalCol = pageInfo.range.c1 + cOff;
          const x = cellX.get(cOff)!;
          const width = pageInfo.colWidths[cOff];
          const format = getCellFormat(sheet, globalRow, globalCol);
          const cfStyle = cf[`${globalRow}:${globalCol}`]?.style;
          const fillHex = cfStyle?.colorScaleFill || cfStyle?.fill || format.fill;
          const fillColor = pdfColor(fillHex);
          if (fillColor) {
            page.drawRectangle({ x, y: pos.y - pos.height, width, height: pos.height, color: fillColor });
          }
          if (cfStyle?.dataBar) {
            const barColor = pdfColor(cfStyle.dataBar.color);
            if (barColor) {
              page.drawRectangle({ x, y: pos.y - pos.height + 1, width: width * cfStyle.dataBar.percent, height: pos.height - 2, color: barColor, opacity: 0.55 });
            }
          }
          if (pageInfo.showGridlines) {
            page.drawLine({ start: { x, y: pos.y - pos.height }, end: { x: x + width, y: pos.y - pos.height }, thickness: 0.4, color: rgb(0.82, 0.82, 0.82) });
            page.drawLine({ start: { x, y: pos.y - pos.height }, end: { x, y: pos.y }, thickness: 0.4, color: rgb(0.82, 0.82, 0.82) });
          }
          // Skip cells that are sparkline cells (drawn as graphics below).
          const isSpark = pageInfo.sparklines.some((item) => item.r === globalRow && item.c === globalCol);
          if (isSpark) continue;
          const display = engine.getDisplay(sheetIndex, globalRow, globalCol);
          if (display === '') continue;
          const fontSize = Math.max(5, Math.min(10, 9 * pageInfo.scale * (format.fontSize ? format.fontSize / 11 : 1)));
          const textColor = pdfColor(format.color) || rgb(0.05, 0.05, 0.05);
          const useFont = format.bold ? bold : font;
          const text = fitText(useFont, display, fontSize, width - 4);
          if (!text) continue;
          const textY = pos.y - pos.height + Math.max(2, (pos.height - fontSize) / 2);
          page.drawText(text, { x: x + 2, y: textY, size: fontSize, font: useFont, color: textColor });
        }
      }
      // Sparklines as vector PDF graphics.
      for (const item of pageInfo.sparklines) {
        const rOff = item.r - pageInfo.range.r1;
        const cOff = item.c - pageInfo.range.c1;
        const pos = rowPositions.get(rOff);
        const x = cellX.get(cOff);
        if (!pos || x === undefined) continue;
        const width = pageInfo.colWidths[cOff];
        const height = pos.height;
        const values = item.values;
        if (!values.length) continue;
        const min = Math.min(...values);
        const max = Math.max(...values);
        const range = max - min || 1;
        const padX = 2;
        const padY = 2;
        const baseY = pos.y - height;
        const xFor = (i: number): number => x + padX + (values.length === 1 ? (width - padX * 2) / 2 : (i / (values.length - 1)) * (width - padX * 2));
        const yFor = (v: number): number => baseY + padY + ((v - min) / range) * (height - padY * 2);
        const stroke = pdfColor(item.spec.color || '2563EB') || rgb(0.15, 0.39, 0.92);
        if (item.spec.type === 'line') {
          for (let i = 0; i < values.length - 1; i += 1) {
            page.drawLine({
              start: { x: xFor(i), y: yFor(values[i]) },
              end: { x: xFor(i + 1), y: yFor(values[i + 1]) },
              thickness: 1,
              color: stroke,
            });
          }
        } else {
          const slot = (width - padX * 2) / values.length;
          for (let i = 0; i < values.length; i += 1) {
            const barW = Math.max(0.8, slot * 0.7);
            const bx = x + padX + i * slot + (slot - barW) / 2;
            const barColor = values[i] < 0 ? pdfColor(item.spec.negativeColor || 'DC2626') || stroke : stroke;
            if (item.spec.type === 'winloss') {
              const mid = baseY + height / 2;
              const barH = (Math.abs(values[i]) / Math.max(Math.abs(min), Math.abs(max), 1)) * (height / 2 - padY);
              page.drawRectangle({ x: bx, y: values[i] >= 0 ? mid : mid - barH, width: barW, height: Math.max(0.8, barH), color: barColor });
            } else {
              const y = yFor(values[i]);
              page.drawRectangle({ x: bx, y: baseY + padY, width: barW, height: Math.max(0.8, y - (baseY + padY)), color: barColor });
            }
          }
        }
        const markers = item.spec.markers || {};
        if (markers.high) {
          const idx = values.indexOf(Math.max(...values));
          page.drawCircle({ x: xFor(idx), y: yFor(values[idx]), size: 1.2, color: pdfColor(item.spec.highColor || '15803D') || rgb(0.08, 0.5, 0.24) });
        }
        if (markers.low) {
          const idx = values.indexOf(Math.min(...values));
          page.drawCircle({ x: xFor(idx), y: yFor(values[idx]), size: 1.2, color: pdfColor(item.spec.lowColor || 'B91C1C') || rgb(0.73, 0.11, 0.11) });
        }
      }
      if (pageInfo.footer) {
        page.drawText(safePdfText(pageInfo.footer), { x: margins.left, y: margins.bottom - 14, size: 8, font, color: rgb(0.3, 0.3, 0.3) });
      }
    }
  }
  if (pdf.getPageCount() === 0) pdf.addPage([595.28, 841.89]);
  return pdf.save();
}

/** Build an HTML preview string for the print preview panel. */
export function renderPrintPreviewHtml(workbook: WorkbookData, sheetIndex: number, engine: FormulaEngine): string {
  const sheet = workbook.sheets[sheetIndex];
  if (!sheet) return '';
  const layout = layoutPrintPages(workbook, sheetIndex, { engine });
  const pages = layout.pages.map((page) => {
    const chunk = page as PrintPage & { _rowChunk?: number[]; _colChunk?: number[] };
    const rowChunk = chunk._rowChunk || [];
    const colChunk = chunk._colChunk || [];
    const rowsHtml = rowChunk.map((rOff) => {
      const globalRow = page.range.r1 + rOff;
      const cells = colChunk.map((cOff) => {
        const globalCol = page.range.c1 + cOff;
        const display = engine.getDisplay(sheetIndex, globalRow, globalCol);
        return `<td style="height:${page.rowHeights[rOff]}px;width:${page.colWidths[cOff]}px;font-size:${Math.max(6, 10 * page.scale)}px">${escHtml(display)}</td>`;
      }).join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    return `<div class="print-preview-page"><div class="print-preview-header">${escHtml(page.header || '')}</div><table class="print-preview-table"><tbody>${rowsHtml}</tbody></table><div class="print-preview-footer">${escHtml(page.footer || '')}</div></div>`;
  }).join('');
  return `<div class="print-preview-pages">${pages}</div>`;
}

export { FormulaError };
