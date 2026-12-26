/**
 * HI-owned ODT adapter for the HI document model (OF-1..OF-10).
 * Write and read use JSZip (general-purpose MIT library) plus HI XML helpers.
 * ODT supports the document structure, styles, lists, tables, images,
 * layout, comments, footnotes, bookmarks, links, fields, TOC and tracked changes.
 * Tracked changes use ODF 1.2 text:tracked-changes regions with
 * text:change-start/text:change-end markers around inserted and deleted text,
 * so insertions, deletions, authors and change dates round-trip.
 */
import JSZip from 'jszip';
import {
  tableColumnCount,
  tableVisualGrid,
  resolveStyle,
  runsPlainText,
  splitRunsAt,
  runTextLength,
  noteNumber,
  noteReferenceOrder,
  getBlock,
  updateFields,
  newId,
  nowIso,
  createBlankDocument,
  type Alignment,
  type ChangeInfo,
  type DocComment,
  type DocStyle,
  type HiDocument,
  type ImageBlock,
  type ListNumberStyle,
  type Note,
  type ParagraphBlock,
  type Run,
  type RunMarks,
  type TableBlock,
  type TableCell,
  type WrapKind,
} from './document-model.ts';
import { escapeXmlAttr, escapeXmlText, parseXml, localName, childElements, firstChild, textOf, attr, type XmlElement } from './xml-lite.ts';
import { importOdtBytes, type OdtImportResult } from './document-odt-read.ts';

export type { OdtImportResult };

export async function importOdtToModel(bytes: Uint8Array): Promise<OdtImportResult> {
  return importOdtBytes(bytes);
}

type LengthUnit = 'cm' | 'mm' | 'in' | 'pt' | 'px';

function toPtFromTwips(value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return `${Math.round(value / 20 * 100) / 100}pt`;
}

function mmToCm(mm: number): string {
  return `${Math.round((mm / 10) * 1000) / 1000}cm`;
}

function pxToCm(px: number): string {
  return `${Math.round((px * 2.54 / 96) * 1000) / 1000}cm`;
}

function parseLengthToCm(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^(-?[\d.]+)\s*(cm|mm|in|pt|px|%)?$/i.exec(value.trim());
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  switch ((match[2] || 'cm').toLowerCase()) {
    case 'cm':
      return num;
    case 'mm':
      return num / 10;
    case 'in':
      return num * 2.54;
    case 'pt':
      return (num * 2.54) / 72;
    case 'px':
      return (num * 2.54) / 96;
    default:
      return num;
  }
}

function odtColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.replace(/^#/, '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(clean) ? `#${clean.toUpperCase()}` : undefined;
}

function listStyleName(kind: 'ordered' | 'unordered', style?: string, baseLevel = 0): string {
  const base = kind === 'unordered' ? 'HIListBullet' : {
    decimal: 'HIListDecimal',
    lowerAlpha: 'HIListLowerAlpha',
    upperAlpha: 'HIListUpperAlpha',
    lowerRoman: 'HIListLowerRoman',
    upperRoman: 'HIListUpperRoman',
  }[style || 'decimal'] || 'HIListDecimal';
  return `${base}_L${Math.max(0, Math.min(5, baseLevel))}`;
}

function numFormatForList(style?: string): string {
  switch (style) {
    case 'lowerAlpha':
      return 'a';
    case 'upperAlpha':
      return 'A';
    case 'lowerRoman':
      return 'i';
    case 'upperRoman':
      return 'I';
    default:
      return '1';
  }
}

function marksTextProperties(marks: RunMarks): string {
  const attrs: string[] = [];
  if (marks.bold) attrs.push('fo:font-weight="bold"');
  if (marks.italic) attrs.push('fo:font-style="italic"');
  if (marks.underline) attrs.push('style:text-underline-style="solid"');
  if (marks.strike) attrs.push('style:text-line-through-style="solid"');
  if (marks.superscript) attrs.push('style:text-position="super 58%"');
  if (marks.subscript) attrs.push('style:text-position="sub 58%"');
  const color = odtColor(marks.color);
  if (color) attrs.push(`fo:color="${color}"`);
  const highlight = odtColor(marks.highlight);
  if (highlight) attrs.push(`fo:background-color="${highlight}"`);
  if (marks.font) attrs.push(`style:font-name="${escapeXmlAttr(marks.font)}"`, `fo:font-family="${escapeXmlAttr(marks.font)}"`);
  if (marks.sizePt) attrs.push(`fo:font-size="${marks.sizePt}pt"`);
  return attrs.join(' ');
}

function marksKey(marks: RunMarks): string {
  return JSON.stringify(Object.entries(marks).filter(([, value]) => value !== undefined && value !== false).sort());
}

interface OdtExportContext {
  doc: HiDocument;
  autoStyles: string[];
  charStyleNames: Map<string, string>;
  paraStyleNames: Map<string, string>;
  cellStyleNames: Map<string, string>;
  graphicStyleNames: Map<string, string>;
  counter: number;
  pictures: Array<{ path: string; bytes: Uint8Array; mime: string }>;
  commentNames: Map<string, string>;
}

function addAutoStyle(ctx: OdtExportContext, family: string, props: string, cache: Map<string, string>, parent?: string): string {
  const key = `${family}|${parent || ''}|${props}`;
  const existing = cache.get(key);
  if (existing) return existing;
  ctx.counter += 1;
  const name = `${family === 'paragraph' ? 'P' : family === 'text' ? 'T' : family === 'table-cell' ? 'Cell' : 'G'}${ctx.counter}`;
  const parentAttr = parent ? ` style:parent-style-name="${escapeXmlAttr(parent)}"` : '';
  ctx.autoStyles.push(`<style:style style:name="${name}" style:family="${family}"${parentAttr}><style:${family}-properties ${props}/></style:style>`);
  cache.set(key, name);
  return name;
}

function odtStyleId(doc: HiDocument, id: string | undefined): string {
  if (id && doc.styles.some((style) => style.id === id)) return id;
  if (id && doc.styles.some((style) => style.name.toLowerCase() === id.toLowerCase())) {
    return doc.styles.find((style) => style.name.toLowerCase() === id.toLowerCase())!.id;
  }
  return 'Normal';
}

function paragraphPropsString(block: ParagraphBlock, doc: HiDocument): string {
  const style = resolveStyle(doc, block.style);
  const attrs: string[] = [];
  const alignment = block.alignment ?? style.alignment;
  if (alignment) {
    const map: Record<Alignment, string> = { left: 'left', center: 'center', right: 'right', justify: 'justify' };
    attrs.push(`fo:text-align="${map[alignment]}"`);
  }
  const left = block.indentLeft ?? style.indentLeft;
  const right = block.indentRight;
  if (left) attrs.push(`fo:margin-left="${toPtFromTwips(left)}"`);
  if (right) attrs.push(`fo:margin-right="${toPtFromTwips(right)}"`);
  if (block.indentFirst) attrs.push(`fo:text-indent="${toPtFromTwips(block.indentFirst)}"`);
  const before = block.spaceBefore ?? style.spaceBefore;
  const after = block.spaceAfter ?? style.spaceAfter;
  if (before) attrs.push(`fo:margin-top="${toPtFromTwips(before)}"`);
  if (after) attrs.push(`fo:margin-bottom="${toPtFromTwips(after)}"`);
  const line = block.lineSpacing ?? style.lineSpacing;
  if (line) attrs.push(`fo:line-height="${Math.round(line * 100)}%"`);
  if (block.pageBreakBefore) attrs.push('fo:break-before="page"');
  if (block.keepWithNext ?? style.keepWithNext) attrs.push('fo:keep-with-next="always"');
  const shading = odtColor(block.shading);
  if (shading) attrs.push(`fo:background-color="${shading}"`);
  return attrs.join(' ');
}

function textStyleNameForRun(run: Run, doc: HiDocument, paragraphStyle: string | undefined, ctx: OdtExportContext): string | undefined {
  if (run.type === 'note' || run.type === 'bookmark' || run.type === 'indexMark' || run.type === 'break') return undefined;
  const marks: RunMarks = { ...(run.marks || {}) };
  if (run.type === 'hyperlink' && !marks.style) {
    marks.color = marks.color || '1A5FB4';
    marks.underline = true;
  }
  if (Object.keys(marks).filter((key) => key !== 'style').length === 0) return undefined;
  const props = marksTextProperties(marks);
  if (!props) return undefined;
  // Character styles referenced by id are defined in styles.xml; combine direct marks in an automatic style.
  const directMarks = { ...marks };
  delete directMarks.style;
  const directProps = marksTextProperties(directMarks);
  if (!directProps) return undefined;
  const name = addAutoStyle(ctx, 'text', directProps, ctx.charStyleNames);
  return name;
}

function fieldOdtXml(run: Extract<Run, { type: 'field' }>): string {
  const value = escapeXmlText(run.text || '1');
  switch (run.kind) {
    case 'page':
      return `<text:page-number text:select-page="current">${value}</text:page-number>`;
    case 'pages':
      return `<text:page-count>${value}</text:page-count>`;
    case 'date':
      return `<text:date text:date-value="${escapeXmlAttr(run.text || nowIso().slice(0, 10))}">${value}</text:date>`;
    case 'author':
      return `<text:author-name>${value}</text:author-name>`;
    case 'filename':
      return `<text:title>${value}</text:title>`;
    case 'wordcount':
      return `<text:word-count>${value}</text:word-count>`;
    case 'seq':
      return `<text:sequence text:ref-name="${escapeXmlAttr(run.seqName || 'SEQ')}">${value}</text:sequence>`;
    default:
      return value;
  }
}

function renderRunsInline(
  runs: Run[],
  doc: HiDocument,
  paragraphStyle: string | undefined,
  ctx: OdtExportContext,
): string {
  let out = '';
  for (const run of runs) {
    if (run.type === 'text') {
      const isDelete = run.change?.kind === 'delete';
      const isInsert = run.change?.kind === 'insert';
      const styleName = textStyleNameForRun(run, doc, paragraphStyle, ctx);
      const escaped = escapeXmlText(run.text).replace(/\t/g, '<text:tab/>').replace(/\n/g, '<text:line-break/>');
      const content = styleName ? `<text:span text:style-name="${styleName}">${escaped}</text:span>` : escaped;
      if (isInsert) {
        // ODF 1.2: inserted text is wrapped in change-start/change-end markers.
        out += `<text:change-start text:change-id="${escapeXmlAttr(run.change!.id)}"/>${content}<text:change-end text:change-id="${escapeXmlAttr(run.change!.id)}"/>`;
      } else if (isDelete) {
        // ODF 1.2: deleted text is retained in the body between change markers
        // so the deletion round-trips (readers reconstruct ChangeInfo runs).
        out += `<text:change-start text:change-id="${escapeXmlAttr(run.change!.id)}"/>${content}<text:change-end text:change-id="${escapeXmlAttr(run.change!.id)}"/>`;
      } else {
        out += content;
      }
    } else if (run.type === 'field') {
      out += fieldOdtXml(run);
    } else if (run.type === 'xref') {
      const displayText = escapeXmlText(run.text ?? run.targetKey ?? '');
      // ODF 1.2 cross-reference elements:
      // sequence fields (Figure/Table captions) → text:sequence-ref
      // bookmark/heading/other refs → text:bookmark-ref
      if (run.targetKind === 'figure' || run.targetKind === 'table') {
        const seqName = run.targetKind === 'figure' ? 'Figure' : 'Table';
        const refName = `${seqName}_${run.targetKey ?? ''}`;
        out += `<text:sequence-ref text:ref-name="${escapeXmlAttr(refName)}" text:reference-format="value">${displayText}</text:sequence-ref>`;
      } else {
        out += `<text:bookmark-ref text:ref-name="${escapeXmlAttr(run.targetKey ?? '')}" text:reference-format="text">${displayText}</text:bookmark-ref>`;
      }
    } else if (run.type === 'hyperlink') {
      const href = run.url ? run.url : run.bookmark ? `#${run.bookmark}` : '';
      const styleName = textStyleNameForRun(run, doc, paragraphStyle, ctx);
      const styleAttr = styleName ? ` text:style-name="${styleName}"` : '';
      out += `<text:a xlink:type="simple" xlink:href="${escapeXmlAttr(href)}"${styleAttr}>${escapeXmlText(run.text)}</text:a>`;
    } else if (run.type === 'bookmark') {
      out += `<text:bookmark text:name="${escapeXmlAttr(run.name)}"/>`;
    } else if (run.type === 'indexMark') {
      const sub = run.subterm ? ` text:key1="${escapeXmlAttr(run.subterm)}"` : '';
      out += `<text:alphabetical-index-mark text:string-value="${escapeXmlAttr(run.term)}"${sub}/>`;
    } else if (run.type === 'note') {
      const isFootnote = run.noteKind === 'footnote';
      const note = (isFootnote ? doc.footnotes : doc.endnotes).find((item) => item.id === run.noteId);
      const number = noteNumber(doc, run.noteKind, run.noteId);
      const body = note ? renderRunsInline(note.runs, doc, 'Normal', ctx) : '';
      out += `<text:note text:id="${escapeXmlAttr(run.noteId)}" text:note-class="${isFootnote ? 'footnote' : 'endnote'}"><text:note-citation>${number}</text:note-citation><text:note-body><text:p>${body}</text:p></text:note-body></text:note>`;
    } else if (run.type === 'break') {
      if (run.breakKind === 'line') out += '<text:line-break/>';
      else if (run.breakKind === 'page') out += '<text:soft-page-break/>';
      else out += '<text:line-break/>';
    }
  }
  return out;
}

function splitAtBoundaries(runs: Run[], boundaries: number[]): Array<{ offset: number; runs: Run[] }> {
  const total = runs.reduce((sum, run) => sum + runTextLength(run), 0);
  const sorted = [...new Set(boundaries.filter((value) => value > 0 && value < total))].sort((a, b) => a - b);
  const pieces: Array<{ offset: number; runs: Run[] }> = [];
  let working = runs;
  let consumed = 0;
  for (const boundary of [...sorted, total]) {
    const [head, tail] = splitRunsAt(working, boundary - consumed);
    pieces.push({ offset: consumed, runs: head });
    working = tail;
    consumed = boundary;
  }
  if (working.length) pieces.push({ offset: consumed, runs: working });
  return pieces;
}

function renderParagraphXml(block: ParagraphBlock, doc: HiDocument, ctx: OdtExportContext, headingLevel?: number): string {
  const baseStyle = odtStyleId(doc, block.style || 'Normal');
  const propsBase = paragraphPropsString(block, doc);
  const baseResolved = resolveStyle(doc, baseStyle);
  // Only use an automatic style when direct properties differ from the named style.
  const overrideKeys: string[] = [];
  if (block.alignment && block.alignment !== baseResolved.alignment) overrideKeys.push(block.alignment);
  if (block.indentLeft !== undefined) overrideKeys.push('l');
  if (block.indentRight !== undefined) overrideKeys.push('r');
  if (block.indentFirst !== undefined) overrideKeys.push('f');
  if (block.spaceBefore !== undefined || block.spaceAfter !== undefined) overrideKeys.push('s');
  if (block.lineSpacing !== undefined) overrideKeys.push('line');
  if (block.pageBreakBefore) overrideKeys.push('pb');
  if (block.keepWithNext) overrideKeys.push('keep');
  if (block.shading) overrideKeys.push('sh');
  const styleAttr = overrideKeys.length && propsBase
    ? ` text:style-name="${addAutoStyle(ctx, 'paragraph', propsBase, ctx.paraStyleNames, baseStyle)}"`
    : ` text:style-name="${escapeXmlAttr(baseStyle)}"`;
  const outlineAttr = headingLevel ? ` text:outline-level="${headingLevel}"` : '';
  const tag = headingLevel ? 'text:h' : 'text:p';

  const rootComments = doc.comments.filter((comment) => comment.blockId === block.id && !comment.parentId);
  const boundaries: number[] = [];
  for (const comment of rootComments) boundaries.push(comment.start, comment.end);
  const pieces = splitAtBoundaries(block.runs, boundaries);
  let inner = '';
  const emitAnnotations = (offset: number, phase: 'start' | 'end') => {
    for (const comment of rootComments) {
      if (phase === 'start' && comment.start === offset) {
        const replies = doc.comments.filter((item) => item.parentId === comment.id);
        const bodyParagraphs = [
          `<text:p>${escapeXmlText(comment.text)}</text:p>`,
          ...replies.map((reply) => `<text:p>${escapeXmlText(`Reply (${reply.author}): ${reply.text}`)}</text:p>`),
        ].join('');
        inner += `<office:annotation office:name="${escapeXmlAttr(comment.id)}"><dc:creator>${escapeXmlText(comment.author)}</dc:creator><dc:date>${escapeXmlText(comment.date)}</dc:date>${bodyParagraphs}</office:annotation>`;
      }
      if (phase === 'end' && comment.end === offset) {
        inner += `<office:annotation-end office:name="${escapeXmlAttr(comment.id)}"/>`;
      }
    }
  };
  for (const piece of pieces) {
    emitAnnotations(piece.offset, 'start');
    inner += renderRunsInline(piece.runs, doc, baseStyle, ctx);
    emitAnnotations(piece.offset + piece.runs.reduce((sum, run) => sum + runTextLength(run), 0), 'end');
  }
  if (!pieces.length) {
    emitAnnotations(0, 'start');
    emitAnnotations(0, 'end');
  }
  return `<${tag}${styleAttr}${outlineAttr}>${inner}</${tag}>`;
}

function cellXmlStyle(cell: TableCell, ctx: OdtExportContext): string | undefined {
  const attrs: string[] = [];
  if (cell.verticalAlign === 'middle') attrs.push('style:vertical-align="middle"');
  else if (cell.verticalAlign === 'bottom') attrs.push('style:vertical-align="bottom"');
  else if (cell.verticalAlign === 'top') attrs.push('style:vertical-align="top"');
  const shading = odtColor(cell.shading);
  if (shading) attrs.push(`fo:background-color="${shading}"`);
  const borderSide = (name: 'top' | 'bottom' | 'left' | 'right', border: { style?: string; color?: string; widthPt?: number } | undefined, foName: string) => {
    if (!border) return;
    if (border.style === 'none') {
      attrs.push(`fo:border-${foName}="none"`);
      return;
    }
    const width = border.widthPt || 0.75;
    const style = border.style === 'double' ? 'double' : border.style === 'dashed' ? 'dashed' : border.style === 'dotted' ? 'dotted' : 'solid';
    attrs.push(`fo:border-${foName}="${width}pt ${style} ${odtColor(border.color) || '#000000'}"`);
  };
  borderSide('top', cell.borders?.top, 'top');
  borderSide('bottom', cell.borders?.bottom, 'bottom');
  borderSide('left', cell.borders?.left, 'left');
  borderSide('right', cell.borders?.right, 'right');
  if (!attrs.length) return undefined;
  return addAutoStyle(ctx, 'table-cell', attrs.join(' '), ctx.cellStyleNames);
}

function renderTableXml(table: TableBlock, doc: HiDocument, ctx: OdtExportContext): string {
  const grid = tableVisualGrid(table);
  const colCount = Math.max(1, tableColumnCount(table));
  let xml = `<table:table table:name="${escapeXmlAttr(table.id)}">`;
  for (let c = 0; c < colCount; c += 1) xml += '<table:table-column/>';
  for (let r = 0; r < table.rows.length; r += 1) {
    xml += '<table:table-row>';
    for (let c = 0; c < colCount; c += 1) {
      const cell = grid[r]?.[c];
      if (!cell) {
        xml += '<table:table-cell/>';
        continue;
      }
      const isOrigin = !grid[r]?.[c - 1] || grid[r][c - 1] !== cell;
      const isVerticalCovered = r > 0 && grid[r - 1]?.[c] === cell;
      if (isVerticalCovered) {
        xml += '<table:covered-table-cell/>';
        continue;
      }
      if (!isOrigin) continue;
      const colSpan = Math.max(1, cell.colSpan || 1);
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      const styleName = cellXmlStyle(cell, ctx);
      const styleAttr = styleName ? ` table:style-name="${styleName}"` : '';
      const spanAttr = colSpan > 1 ? ` table:number-columns-spanned="${colSpan}"` : '';
      const rowSpanAttr = rowSpan > 1 ? ` table:number-rows-spanned="${rowSpan}"` : '';
      const content = renderRunsInline(cell.runs, doc, 'Normal', ctx);
      xml += `<table:table-cell${styleAttr}${spanAttr}${rowSpanAttr} office:value-type="string"><text:p>${content}</text:p></table:table-cell>`;
    }
    xml += '</table:table-row>';
  }
  xml += '</table:table>';
  if (table.caption) {
    xml += `<text:p text:style-name="Caption">${escapeXmlText(`Table ${table.captionNumber || 1}: ${table.caption}`)}</text:p>`;
  }
  return xml;
}

function renderImageXml(image: ImageBlock, doc: HiDocument, ctx: OdtExportContext): string {
  const match = /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,(.+)$/i.exec(image.dataUrl);
  if (!match) throw new Error('ODT images must be PNG, JPEG, GIF or WebP.');
  const mime = match[1].toLowerCase();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : 'jpg';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const path = `Pictures/image${ctx.pictures.length + 1}.${ext}`;
  ctx.pictures.push({ path, bytes, mime });
  const widthCm = (image.widthPx * 2.54) / 96;
  const heightCm = (image.heightPx * 2.54) / 96;
  const attrs: string[] = [];
  const wrapMap: Record<WrapKind, string> = {
    inline: 'none',
    square: 'parallel',
    tight: 'dynamic',
    through: 'run-through',
    topBottom: 'top-bottom',
    behind: 'behind',
    inFront: 'front',
  };
  attrs.push(`style:wrap="${wrapMap[image.wrap] || 'none'}"`);
  if (image.crop) {
    const clipSide = (percent: number | undefined, totalCm: number) => `${Math.round(((percent || 0) / 100) * totalCm * 1000) / 1000}cm`;
    attrs.push(`fo:clip="rect(${clipSide(image.crop.top, heightCm)} ${clipSide(image.crop.right, widthCm)} ${clipSide(image.crop.bottom, heightCm)} ${clipSide(image.crop.left, widthCm)})"`);
  }
  if (image.border) {
    attrs.push(`draw:stroke="solid" svg:stroke-color="${odtColor(image.border.color) || '#888888'}" svg:stroke-width="${image.border.widthPt || 1}pt"`);
  } else {
    attrs.push('draw:stroke="none"');
  }
  const styleName = addAutoStyle(ctx, 'graphic', attrs.join(' '), ctx.graphicStyleNames);
  const title = image.alt ? `<svg:title>${escapeXmlText(image.alt)}</svg:title>` : '';
  const frame = `<text:p><draw:frame draw:style-name="${styleName}" draw:name="${escapeXmlAttr(image.fileName || 'Image')}" svg:width="${pxToCm(image.widthPx)}" svg:height="${pxToCm(image.heightPx)}"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${title}</draw:frame></text:p>`;
  const caption = image.caption
    ? `<text:p text:style-name="Caption">${escapeXmlText(`Figure ${image.captionNumber || 1}: ${image.caption}`)}</text:p>`
    : '';
  return frame + caption;
}

function renderTocXml(block: Extract<HiDocument['blocks'][number], { type: 'toc' }>): string {
  const entries = block.entries
    .map(
      (entry) =>
        `<text:p text:style-name="TOC${Math.max(1, Math.min(9, entry.level))}">${escapeXmlText(entry.text)}\t${entry.page}</text:p>`,
    )
    .join('');
  return `<text:table-of-content text:name="${escapeXmlAttr(block.title)}"><text:table-of-content-source text:outline-level="${block.levels}"/><text:index-body>${entries}</text:index-body></text:table-of-content>`;
}

function renderIndexXml(block: Extract<HiDocument['blocks'][number], { type: 'index' }>): string {
  let xml = `<text:p text:style-name="TOCHeading">${escapeXmlText(block.title)}</text:p>`;
  for (const entry of block.entries) {
    const label = entry.subterm ? `${entry.term}, ${entry.subterm}` : entry.term;
    xml += `<text:p>${escapeXmlText(label)}\t${entry.page}</text:p>`;
  }
  return xml;
}

interface ListNode {
  block: ParagraphBlock;
  children: ListTreeNode[];
}
type ListTreeNode = { block: ParagraphBlock; children: ListTreeNode[] };

function renderListTree(node: ListTreeNode, doc: HiDocument, ctx: OdtExportContext, depth: number, baseLevel = 0): string {
  const list = node.block.list || { kind: 'unordered', level: depth, style: 'bullet' };
  const styleName = listStyleName(list.kind, list.style, depth === 0 ? baseLevel : 0);
  let xml = `<text:list text:style-name="${styleName}">`;
  xml += `<text:list-item>${renderParagraphXml(node.block, doc, ctx)}`;
  if (node.children.length) {
    for (const child of node.children) xml += renderListTree(child, doc, ctx, depth + 1, 0);
  }
  xml += '</text:list-item></text:list>';
  return xml;
}

function renderBlocks(doc: HiDocument, ctx: OdtExportContext): string {
  let out = '';
  let i = 0;
  while (i < doc.blocks.length) {
    const block = doc.blocks[i];
    if (block.type === 'paragraph' && block.list) {
      const nodes: ListTreeNode[] = [];
      const stack: ListTreeNode[] = [];
      while (i < doc.blocks.length) {
        const candidate = doc.blocks[i];
        if (candidate.type !== 'paragraph' || !candidate.list) break;
        const level = Math.max(0, Math.min(5, candidate.list.level));
        const item: ListTreeNode = { block: candidate, children: [] };
        while (stack.length > level) stack.pop();
        if (stack.length === level && stack.length) {
          stack[stack.length - 1].children.push(item);
        } else if (level === 0 || !stack.length) {
          nodes.push(item);
        } else {
          stack[stack.length - 1].children.push(item);
        }
        stack.push(item);
        i += 1;
      }
      for (const node of nodes) {
        const baseLevel = Math.max(0, Math.min(5, node.block.list?.level ?? 0));
        out += renderListTree(node, doc, ctx, 0, baseLevel);
      }
      continue;
    }
    if (block.type === 'paragraph') {
      const styleObj = resolveStyle(doc, block.style);
      const headingLevel = block.list ? undefined : styleObj.outlineLevel !== undefined ? Math.max(1, Math.min(10, styleObj.outlineLevel + 1)) : undefined;
      out += renderParagraphXml(block, doc, ctx, headingLevel);
    }
    else if (block.type === 'table') out += renderTableXml(block, doc, ctx);
    else if (block.type === 'image') out += renderImageXml(block, doc, ctx);
    else if (block.type === 'shape') {
      out += `<text:p>${escapeXmlText(block.text || `[${block.shape}]`)}</text:p>`;
    } else if (block.type === 'toc') out += renderTocXml(block);
    else if (block.type === 'index') out += renderIndexXml(block);
    else if (block.type === 'pageBreak') out += '<text:p text:style-name="PageBreak"><text:soft-page-break/></text:p>';
    i += 1;
  }
  return out;
}

function layoutHeaderFooterXml(text: string): string {
  if (!text.trim()) return '';
  const parts = text.split(/(\{page\}|\{pages\})/g);
  let inner = '';
  for (const part of parts) {
    if (!part) continue;
    if (part === '{page}') inner += '<text:page-number text:select-page="current">1</text:page-number>';
    else if (part === '{pages}') inner += '<text:page-count>1</text:page-count>';
    else inner += escapeXmlText(part);
  }
  return `<text:p>${inner}</text:p>`;
}

function stylesXmlFor(doc: HiDocument): string {
  const paragraphStyles = doc.styles
    .filter((style) => style.type === 'paragraph')
    .map((style) => {
      const paragraphAttrs: string[] = [];
      if (style.alignment) {
        const map: Record<Alignment, string> = { left: 'left', center: 'center', right: 'right', justify: 'justify' };
        paragraphAttrs.push(`fo:text-align="${map[style.alignment]}"`);
      }
      if (style.indentLeft) paragraphAttrs.push(`fo:margin-left="${toPtFromTwips(style.indentLeft)}"`);
      if (style.spaceBefore) paragraphAttrs.push(`fo:margin-top="${toPtFromTwips(style.spaceBefore)}"`);
      if (style.spaceAfter) paragraphAttrs.push(`fo:margin-bottom="${toPtFromTwips(style.spaceAfter)}"`);
      if (style.lineSpacing) paragraphAttrs.push(`fo:line-height="${Math.round(style.lineSpacing * 100)}%"`);
      if (style.outlineLevel !== undefined) paragraphAttrs.push(`style:default-outline-level="${style.outlineLevel + 1}"`);
      const textProps = marksTextProperties(style.marks || {});
      const parent = style.basedOn ? ` style:parent-style-name="${escapeXmlAttr(style.basedOn)}"` : '';
      const next = style.next ? ` style:next-style-name="${escapeXmlAttr(style.next)}"` : '';
      return `<style:style style:name="${escapeXmlAttr(style.id)}" style:display-name="${escapeXmlAttr(style.name)}" style:family="paragraph"${parent}${next}>${paragraphAttrs.length ? `<style:paragraph-properties ${paragraphAttrs.join(' ')}/>` : ''}${textProps ? `<style:text-properties ${textProps}/>` : ''}</style:style>`;
    })
    .join('');
  const characterStyles = doc.styles
    .filter((style) => style.type === 'character')
    .map((style) => {
      const props = marksTextProperties(style.marks || {});
      return `<style:style style:name="${escapeXmlAttr(style.id)}" style:display-name="${escapeXmlAttr(style.name)}" style:family="text"><style:text-properties ${props}/></style:style>`;
    })
    .join('');
  const listPrefixes: Array<{ name: string; kind: 'bullet' | ListNumberStyle }> = [
    { name: 'HIListBullet', kind: 'bullet' },
    { name: 'HIListDecimal', kind: 'decimal' },
    { name: 'HIListLowerAlpha', kind: 'lowerAlpha' },
    { name: 'HIListUpperAlpha', kind: 'upperAlpha' },
    { name: 'HIListLowerRoman', kind: 'lowerRoman' },
    { name: 'HIListUpperRoman', kind: 'upperRoman' },
  ];
  const listStyles: string[] = [];
  for (const prefix of listPrefixes) {
    for (let baseLevel = 0; baseLevel <= 5; baseLevel += 1) {
      const levels = Array.from({ length: 6 }, (_, level) =>
        prefix.kind === 'bullet'
          ? `<text:list-level-style-bullet text:level="${level + 1}" text:bullet-char="\u2022"/>`
          : `<text:list-level-style-number text:level="${level + 1}" style:num-format="${numFormatForList(prefix.kind)}" style:num-suffix="."/>`,
      ).join('');
      listStyles.push(`<text:list-style style:name="${prefix.name}_L${baseLevel}">${levels}</text:list-style>`);
    }
  }
  const layout = doc.layout;
  const pageW = layout.orientation === 'landscape' ? layout.pageHeightMm : layout.pageWidthMm;
  const pageH = layout.orientation === 'landscape' ? layout.pageWidthMm : layout.pageHeightMm;
  const pageAttrs = [
    `fo:page-width="${mmToCm(pageW)}"`,
    `fo:page-height="${mmToCm(pageH)}"`,
    `style:print-orientation="${layout.orientation}"`,
    `fo:margin-top="${mmToCm(layout.margins.top)}"`,
    `fo:margin-bottom="${mmToCm(layout.margins.bottom)}"`,
    `fo:margin-left="${mmToCm(layout.margins.left)}"`,
    `fo:margin-right="${mmToCm(layout.margins.right)}"`,
  ];
  if (layout.pageBorder) {
    pageAttrs.push(`fo:border="${layout.pageBorder.widthPt}pt ${layout.pageBorder.style} ${odtColor(layout.pageBorder.color) || '#000000'}"`);
  }
  if (layout.verticalAlign !== 'top') {
    pageAttrs.push(`style:vertical-align="${{ center: 'middle', bottom: 'bottom', both: 'middle', top: 'top' }[layout.verticalAlign] || 'top'}"`);
  }
  const columns =
    layout.columns > 1
      ? `<style:columns fo:column-count="${layout.columns}" fo:column-gap="${mmToCm(layout.columnGutterMm)}"/>`
      : '';
  const header = layout.header.trim() ? `<style:header>${layoutHeaderFooterXml(layout.header)}</style:header>` : '';
  const footer = layout.footer.trim() ? `<style:footer>${layoutHeaderFooterXml(layout.footer)}</style:footer>` : '';
  const firstHeader = layout.firstPageHeader.trim() ? `<style:header>${layoutHeaderFooterXml(layout.firstPageHeader)}</style:header>` : '';
  const firstFooter = layout.firstPageFooter.trim() ? `<style:footer>${layoutHeaderFooterXml(layout.firstPageFooter)}</style:footer>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">
<office:styles>
<style:default-style style:family="paragraph"><style:paragraph-properties fo:line-height="115%"/><style:text-properties fo:font-size="11pt" style:font-name="Calibri" fo:font-family="Calibri"/></style:default-style>
${paragraphStyles}
${characterStyles}
${listStyles.join('\n')}
</office:styles>
<office:automatic-styles>
<style:page-layout style:name="pm1"><style:page-layout-properties ${pageAttrs.join(' ')}>${columns}</style:page-layout-properties></style:page-layout>
</office:automatic-styles>
<office:master-styles>
<style:master-page style:name="Standard" style:page-layout-name="pm1">${header}${footer}</style:master-page>
${firstHeader || firstFooter ? `<style:master-page style:name="First_20_Page" style:page-layout-name="pm1">${firstHeader}${firstFooter}</style:master-page>` : ''}
</office:master-styles>
</office:document-styles>`;
}

/** Collect all tracked-change IDs and their metadata from the document body. */
function collectTrackedChanges(doc: HiDocument): Map<string, ChangeInfo> {
  const changes = new Map<string, ChangeInfo>();
  for (const block of doc.blocks) {
    if (block.type !== 'paragraph') continue;
    for (const run of block.runs) {
      if ('change' in run && run.change && run.change.id) {
        changes.set(run.change.id, run.change);
      }
    }
  }
  return changes;
}

/**
 * Build an ODF 1.2 `<text:tracked-changes>` section from the collected
 * change map.  Each change ID gets one `<text:changed-region>` element
 * containing either `<text:insertion>` or `<text:deletion>` with
 * `<office:change-info>` metadata.
 */
function buildTrackedChangesXml(changes: Map<string, ChangeInfo>): string {
  if (changes.size === 0) return '';
  let xml = '<text:tracked-changes>';
  for (const [id, c] of changes) {
    const changeType = c.kind === 'insert' ? 'text:insertion' : 'text:deletion';
    const author = escapeXmlText(c.author ?? 'Unknown');
    const date = escapeXmlText(c.date ?? nowIso());
    xml +=
      `<text:changed-region text:id="${escapeXmlAttr(id)}">` +
      `<${changeType}>` +
      `<office:change-info>` +
      `<dc:creator>${author}</dc:creator>` +
      `<dc:date>${date}</dc:date>` +
      `</office:change-info>` +
      `</${changeType}>` +
      `</text:changed-region>`;
  }
  xml += '</text:tracked-changes>';
  return xml;
}

export async function exportOdtFromModel(doc: HiDocument): Promise<Uint8Array> {
  const ctx: OdtExportContext = {
    doc,
    autoStyles: [],
    charStyleNames: new Map(),
    paraStyleNames: new Map(),
    cellStyleNames: new Map(),
    graphicStyleNames: new Map(),
    counter: 0,
    pictures: [],
    commentNames: new Map(),
  };
  const bodyXml = renderBlocks(doc, ctx);
  const trackedChanges = collectTrackedChanges(doc);
  const trackedChangesXml = buildTrackedChangesXml(trackedChanges);
  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
<office:automatic-styles>
${ctx.autoStyles.join('\n')}
</office:automatic-styles>
<office:body><office:text>${trackedChangesXml}${bodyXml}</office:text></office:body>
</office:document-content>`;
  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
<meta:meta><meta:generator>HI Office</meta:generator><dc:title>${escapeXmlText(doc.title)}</dc:title><dc:creator>${escapeXmlText(doc.author)}</dc:creator><meta:creation-date>${escapeXmlText(doc.createdAt)}</meta:creation-date><dc:date>${escapeXmlText(doc.modifiedAt)}</dc:date></meta:meta>
</office:document-meta>`;
  const manifestEntries = [
    `<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>`,
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>`,
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>`,
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>`,
    ...ctx.pictures.map(
      (picture) => `<manifest:file-entry manifest:full-path="${picture.path}" manifest:media-type="${picture.mime}"/>`,
    ),
  ];
  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
${manifestEntries.join('\n')}
</manifest:manifest>`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('content.xml', contentXml);
  zip.file('styles.xml', stylesXmlFor(doc));
  zip.file('meta.xml', meta);
  zip.file('META-INF/manifest.xml', manifest);
  for (const picture of ctx.pictures) zip.file(picture.path, picture.bytes);
  return zip.generateAsync({ type: 'uint8array', mimeType: 'application/vnd.oasis.opendocument.text' });
}
