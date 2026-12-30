/**
 * Original HI PDF writer for Hi Writer documents.
 *
 * Emits a plain PDF 1.4 file with the standard Helvetica font family, wrapped
 * text, tables and page numbering. No third-party PDF library is used.
 * Image blocks are not embedded yet and are reported in the export result.
 */

import type { WriterBlock, WriterBlockStyle, WriterDocumentState } from './writerDocument';
import { writerPageSetup } from './writerDocument';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;
const POINTS_PER_MM = 72 / 25.4;

interface PdfLayout {
  width: number;
  height: number;
  margin: number;
  contentWidth: number;
  header: string;
  footer: string;
}

interface FontSpec {
  resource: 'F1' | 'F2' | 'F3';
  base: 'Helvetica' | 'Helvetica-Bold' | 'Helvetica-Oblique';
  size: number;
  leading: number;
}

const STYLE_FONT: Record<WriterBlockStyle, FontSpec> = {
  title: { resource: 'F2', base: 'Helvetica-Bold', size: 24, leading: 30 },
  subtitle: { resource: 'F2', base: 'Helvetica-Bold', size: 16, leading: 22 },
  h1: { resource: 'F2', base: 'Helvetica-Bold', size: 20, leading: 26 },
  h2: { resource: 'F2', base: 'Helvetica-Bold', size: 16, leading: 22 },
  h3: { resource: 'F2', base: 'Helvetica-Bold', size: 13, leading: 18 },
  normal: { resource: 'F1', base: 'Helvetica', size: 11, leading: 15 },
  quote: { resource: 'F3', base: 'Helvetica-Oblique', size: 11, leading: 15 },
  bullet: { resource: 'F1', base: 'Helvetica', size: 11, leading: 15 },
  numbered: { resource: 'F1', base: 'Helvetica', size: 11, leading: 15 },
};

export interface PdfExportReport {
  /** Number of pages written. */
  pages: number;
  /** Image blocks that were not embedded (not supported yet). */
  skippedImages: number;
  /** Characters that are not representable in WinAnsiEncoding and became '?'. */
  replacedCharacters: number;
  /** Review comments listed in the Comments section at the end of the PDF. */
  comments: number;
}

export interface PdfExportResult {
  bytes: Uint8Array;
  report: PdfExportReport;
}

/** Approximate Helvetica advance width: good enough for wrapping and tables. */
function estimatedWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.5;
}

/** Break a paragraph into lines that fit `maxWidth` at `fontSize`. */
export function wrapPdfText(text: string, fontSize: number, maxWidth: number): string[] {
  const maxChars = Math.max(1, Math.floor(maxWidth / (fontSize * 0.5)));
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph.length <= maxChars) {
      lines.push(paragraph);
      continue;
    }
    let current = '';
    for (const word of paragraph.split(/\s+/)) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

/** Escape a text string for a PDF literal string operand. */
export function pdfString(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[\r\n]/g, ' ');
}

/** Convert a JS string to WinAnsi-ish single-byte characters, counting '?' replacements. */
export function toWinAnsi(text: string): { value: string; replaced: number } {
  let value = '';
  let replaced = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0x3f;
    if (code < 256) {
      value += character;
    } else {
      value += '?';
      replaced += 1;
    }
  }
  return { value, replaced };
}

/** Encode a single-byte string into bytes (each char code is one PDF byte). */
function latin1Bytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index) & 0xff;
  }
  return bytes;
}

class PdfAssembler {
  private readonly content: string[][] = [];
  private y = 0;
  private lines: string[] = [];
  replacedCharacters = 0;

  constructor(private readonly layout: PdfLayout) {
    this.newPage();
  }

  newPage(): void {
    this.lines = [];
    this.content.push(this.lines);
    this.y = this.layout.height - this.layout.margin;
    if (this.layout.header) {
      this.drawLineAt(this.layout.header, STYLE_FONT.normal, this.layout.margin, this.layout.height - this.layout.margin + 12);
    }
  }

  ensureSpace(height: number): void {
    if (this.y - height < this.layout.margin) this.newPage();
  }

  /** Draw one line at an explicit baseline without moving the cursor. */
  private drawLineAt(line: string, font: FontSpec, x: number, y: number): void {
    const saved = this.y;
    this.y = y;
    this.text(line, font, x);
    this.y = saved;
  }

  text(line: string, font: FontSpec, x = this.layout.margin): void {
    const encoded = toWinAnsi(line);
    this.replacedCharacters += encoded.replaced;
    this.lines.push(
      `BT /${font.resource} ${font.size} Tf 1 0 0 1 ${x} ${this.y} Tm (${pdfString(encoded.value)}) Tj ET`,
    );
  }

  paragraph(text: string, font: FontSpec): void {
    for (const line of wrapPdfText(text, font.size, this.layout.contentWidth)) {
      this.ensureSpace(font.leading);
      this.text(line, font);
      this.y -= font.leading;
    }
    this.y -= 6;
  }

  table(rows: string[][]): void {
    const columns = rows[0]?.length ?? 0;
    if (columns === 0) return;
    const cellFont = STYLE_FONT.normal;
    const cellWidth = this.layout.contentWidth / columns;
    const padding = 4;

    for (const row of rows) {
      const cellLines = row.map((cell) =>
        wrapPdfText(cell, cellFont.size, cellWidth - padding * 2),
      );
      const height = Math.max(...cellLines.map((list) => list.length)) * cellFont.leading + padding * 2;
      if (this.y - height < this.layout.margin) this.newPage();
      const top = this.y;
      for (let column = 0; column < row.length; column += 1) {
        const x = this.layout.margin + column * cellWidth;
        this.lines.push(
          `0 0 0 RG 0.5 w ${x} ${top - height} ${cellWidth} ${height} re S`,
        );
        let lineY = top - padding - cellFont.size;
        for (const line of cellLines[column]) {
          if (line) {
            const saved = this.y;
            this.y = lineY;
            this.text(line, cellFont, x + padding);
            this.y = saved;
          }
          lineY -= cellFont.leading;
        }
      }
      this.y -= height;
    }
    this.y -= 10;
  }

  addPageNumbers(): void {
    const baseline = Math.max(12, this.layout.margin / 2);
    this.content.forEach((lines, index) => {
      const label = `${index + 1} / ${this.content.length}`;
      const x = this.layout.width / 2 - estimatedWidth(label, 9) / 2;
      lines.push(`BT /F1 9 Tf 1 0 0 1 ${x} ${baseline} Tm (${pdfString(label)}) Tj ET`);
      if (this.layout.footer) {
        const encoded = toWinAnsi(this.layout.footer);
        this.replacedCharacters += encoded.replaced;
        lines.push(
          `BT /F1 9 Tf 1 0 0 1 ${this.layout.margin} ${baseline} Tm (${pdfString(encoded.value)}) Tj ET`,
        );
      }
    });
  }

  pages(): string[][] {
    return this.content;
  }

  pageCount(): number {
    return this.content.length;
  }
}

/** Assemble a PDF file from raw page content streams. */
export function assemblePdf(pageStreams: string[], width: number, height: number): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = 1;
  const pagesId = 2;
  const fontIds: Record<string, number> = {};
  // Reserve ids for the catalog and the page tree; fonts follow.
  objects.push('');
  objects.push('');

  for (const [resource, base] of [
    ['F1', 'Helvetica'],
    ['F2', 'Helvetica-Bold'],
    ['F3', 'Helvetica-Oblique'],
  ] as const) {
    fontIds[resource] = add(
      `<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`,
    );
  }

  const pageIds: number[] = [];
  const fontDictionary = `<< ${Object.entries(fontIds)
    .map(([resource, id]) => `/${resource} ${id} 0 R`)
    .join(' ')} >>`;

  for (const stream of pageStreams) {
    const contentId = add(`<< /Length ${latin1Bytes(stream).length} >>\nstream\n${stream}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] ` +
        `/Resources << /Font ${fontDictionary} >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageIds.length} >>`;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let position = 0;
  const push = (value: string): void => {
    const encoded = latin1Bytes(value);
    chunks.push(encoded);
    position += encoded.length;
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objects.forEach((body, index) => {
    offsets.push(position);
    push(`${index + 1} 0 obj\n${body}\nendobj\n`);
  });

  const xrefOffset = position;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    xref += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  push(xref);
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const out = new Uint8Array(position);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

/** Render a Hi Writer document as PDF bytes plus a truthful report. */
export function writerToPdf(state: WriterDocumentState): PdfExportResult {
  const page = writerPageSetup(state);
  const shortSide = page.size === 'letter' ? 612 : PAGE_WIDTH;
  const longSide = page.size === 'letter' ? 792 : PAGE_HEIGHT;
  const landscape = page.orientation === 'landscape';
  const width = landscape ? longSide : shortSide;
  const height = landscape ? shortSide : longSide;
  const margin = Math.round(page.marginMm * POINTS_PER_MM);
  const layout: PdfLayout = {
    width,
    height,
    margin,
    contentWidth: width - margin * 2,
    header: (state.header ?? '').trim(),
    footer: (state.footer ?? '').trim(),
  };
  const assembler = new PdfAssembler(layout);
  let skippedImages = 0;

  for (const block of state.blocks) {
    if (block.image) {
      skippedImages += 1;
      continue;
    }
    if (block.table) {
      assembler.table(block.table.rows);
      continue;
    }
    if (block.style === 'bullet' || block.style === 'numbered') {
      const listText = block.text
        .split('\n')
        .map((line, index) =>
          block.style === 'bullet' ? `\u2022 ${line}` : `${index + 1}. ${line}`,
        )
        .join('\n');
      assembler.paragraph(listText, STYLE_FONT.normal);
      continue;
    }
    assembler.paragraph(block.text, STYLE_FONT[block.style]);
  }

  const comments = (state.comments ?? []).filter((comment) =>
    state.blocks.some((block) => block.id === comment.blockId),
  );
  if (comments.length > 0) {
    assembler.paragraph('Comments', STYLE_FONT.h1);
    comments.forEach((comment, index) => {
      const block = state.blocks.find((item) => item.id === comment.blockId)!;
      assembler.paragraph(
        `${index + 1}. ${comment.author}${comment.resolved ? ' (resolved)' : ''} - ${writerCommentTarget(block)}`,
        STYLE_FONT.h3,
      );
      assembler.paragraph(comment.text, STYLE_FONT.normal);
    });
  }

  assembler.addPageNumbers();
  const streams = assembler.pages().map((lines) => lines.join('\n'));
  const bytes = assemblePdf(streams, width, height);

  return {
    bytes,
    report: {
      pages: assembler.pageCount(),
      skippedImages,
      replacedCharacters: assembler.replacedCharacters,
      comments: comments.length,
    },
  };
}

/** Human-readable label for the block a PDF comment refers to. */
function writerCommentTarget(block: WriterBlock): string {
  if (block.table) return `Table (${block.table.rows.length} rows)`;
  if (block.image) return block.image.alt ? `Image: ${block.image.alt}` : 'Image';
  const excerpt = block.text.replace(/\s+/g, ' ').trim();
  const label = `${block.style} paragraph`;
  return excerpt ? `${label} "${excerpt.slice(0, 60)}${excerpt.length > 60 ? '...' : ''}"` : label;
}
