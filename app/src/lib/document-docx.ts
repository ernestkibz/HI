/**
 * HI-owned DOCX adapter for the HI document model (OF-1..OF-10).
 * Write uses the general-purpose `docx` package and JSZip (both already in
 * HI's dependency ledger). Read parses OOXML with JSZip and the HI XML
 * reader so comments, tracked changes, layout and footnotes are preserved.
 */
import {
  AlignmentType,
  BorderStyle,
  Bookmark,
  Comment,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  DeletedTextRun,
  Document as DocxDocument,
  EndnoteReferenceRun,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  InsertedTextRun,
  InternalHyperlink,
  LeaderType,
  LevelFormat,
  MultiplePagesType,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  SimpleField,
  Table,
  TableCell,
  TableRow,
  TableOfContents,
  TabStopType,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalAlign,
  VerticalAlignSection,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
  WidthType,
  convertMillimetersToTwip,
  type IParagraphOptions,
  type IRunOptions,
  type ISectionOptions,
  type ParagraphChild,
} from 'docx';
import JSZip from 'jszip';
import {
  tableColumnCount,
  tableVisualGrid,
  resolveStyle,
  resolvedRunMarks,
  runsPlainText,
  splitRunsAt,
  runTextLength,
  visibleDocumentText,
  type Alignment,
  type ChangeInfo,
  type DocComment,
  type DocStyle,
  type HiDocument,
  type ImageBlock,
  type Note,
  type ParagraphBlock,
  type Run,
  type RunMarks,
  type TableBlock,
  type WrapKind,
} from './document-model.ts';
import { importDocxBytes, type DocxImportResult } from './document-docx-read.ts';

export type { DocxImportResult };

function hexColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.replace(/^#/, '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(clean) ? clean.toUpperCase() : undefined;
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const match = /^data:(image\/(?:png|jpeg|jpg|gif));base64,(.+)$/i.exec(dataUrl);
  if (!match) throw new Error('DOCX images must be PNG, JPEG or GIF.');
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { bytes, mime: match[1].toLowerCase() };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function alignmentToDocx(value: Alignment | undefined) {
  switch (value) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    case 'left':
      return AlignmentType.LEFT;
    default:
      return undefined;
  }
}

function alignmentFromDocx(value: string | undefined): Alignment | undefined {
  switch (value) {
    case 'center':
      return 'center';
    case 'right':
    case 'end':
      return 'right';
    case 'both':
    case 'justify':
      return 'justify';
    case 'left':
    case 'start':
      return 'left';
    default:
      return undefined;
  }
}

type MutableOptions<T> = { -readonly [K in keyof T]: T[K] };

function markRunOptions(marks: RunMarks): IRunOptions {
  const options: MutableOptions<IRunOptions> = {};
  if (marks.bold !== undefined) options.bold = marks.bold;
  if (marks.italic !== undefined) options.italics = marks.italic;
  if (marks.underline !== undefined) options.underline = marks.underline ? { type: UnderlineType.SINGLE } : undefined;
  if (marks.strike !== undefined) options.strike = marks.strike;
  if (marks.superscript !== undefined) options.superScript = marks.superscript;
  if (marks.subscript !== undefined) options.subScript = marks.subscript;
  const color = hexColor(marks.color);
  if (color) options.color = color;
  if (marks.highlight) {
    const fill = hexColor(marks.highlight);
    if (fill) options.shading = { type: ShadingType.CLEAR, color: 'auto', fill };
  }
  if (marks.font) options.font = marks.font;
  if (marks.sizePt) options.size = Math.round(marks.sizePt * 2);
  return options;
}

function borderFromCell(border: { style?: string; color?: string; widthPt?: number } | undefined, fallbackColor = '999999') {
  if (!border) return undefined;
  if (border.style === 'none') return { style: BorderStyle.NONE } as const;
  const style =
    border.style === 'double'
      ? BorderStyle.DOUBLE
      : border.style === 'dashed'
        ? BorderStyle.DASHED
        : border.style === 'dotted'
          ? BorderStyle.DOTTED
          : BorderStyle.SINGLE;
  return {
    style,
    color: hexColor(border.color) || fallbackColor,
    size: Math.max(1, Math.round((border.widthPt || 0.75) * 8)),
  };
}

interface ExportContext {
  doc: HiDocument;
  commentIds: number;
  commentIdsMap: Map<string, number>;
  revisionIds: number;
  footnoteIds: Map<string, number>;
  endnoteIds: Map<string, number>;
  usedNumbering: Set<string>;
}

function fillShading(color: string | undefined) {
  const fill = hexColor(color);
  return fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined;
}

function listReference(list: { kind: 'ordered' | 'unordered'; style?: string }): string {
  if (list.kind === 'unordered') return 'HI-Bullet';
  const style = list.style || 'decimal';
  const map: Record<string, string> = {
    decimal: 'HI-Decimal',
    lowerAlpha: 'HI-LowerAlpha',
    upperAlpha: 'HI-UpperAlpha',
    lowerRoman: 'HI-LowerRoman',
    upperRoman: 'HI-UpperRoman',
  };
  return map[style] || 'HI-Decimal';
}

function levelFormatFor(reference: string) {
  if (reference === 'HI-Bullet') return LevelFormat.BULLET;
  if (reference === 'HI-LowerAlpha') return LevelFormat.LOWER_LETTER;
  if (reference === 'HI-UpperAlpha') return LevelFormat.UPPER_LETTER;
  if (reference === 'HI-LowerRoman') return LevelFormat.LOWER_ROMAN;
  if (reference === 'HI-UpperRoman') return LevelFormat.UPPER_ROMAN;
  return LevelFormat.DECIMAL;
}

function numberingDefinitions(references: Set<string>) {
  const definitions = [];
  for (const reference of references) {
    const format = levelFormatFor(reference);
    const levels = Array.from({ length: 9 }, (_, level) => ({
      level,
      format,
      text: reference === 'HI-Bullet' ? (level === 0 ? '\u2022' : level === 1 ? '\u25e6' : '\u25aa') : `%${level + 1}.`,
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 360 } } },
    }));
    definitions.push({ reference, levels });
  }
  return definitions;
}

function splitAtOffsets(runs: Run[], boundaries: number[]): Array<{ offset: number; runs: Run[] }> {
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

function runToDocxChildren(
  run: Run,
  doc: HiDocument,
  paragraphStyle: string | undefined,
  ctx: ExportContext,
): ParagraphChild[] {
  if (run.type === 'note') {
    if (run.noteKind === 'footnote') {
      const id = ctx.footnoteIds.get(run.noteId);
      if (id !== undefined) return [new FootnoteReferenceRun(id)];
      return [];
    }
    const id = ctx.endnoteIds.get(run.noteId);
    if (id !== undefined) return [new EndnoteReferenceRun(id)];
    return [];
  }
  if (run.type === 'bookmark') {
    return [new Bookmark({ id: run.name, children: [] })];
  }
  if (run.type === 'indexMark') {
    return [new SimpleField(`XE "${run.term}${run.subterm ? `:${run.subterm}` : ''}"`)];
  }
  if (run.type === 'break') {
    if (run.breakKind === 'page') return [new PageBreak()];
    return [new TextRun({ text: '', break: 1 })];
  }
  const marks = resolvedRunMarks(doc, run, paragraphStyle || 'Normal');
  const options = markRunOptions(marks);
  if (run.type === 'field') {
    const instruction =
      run.kind === 'page'
        ? 'PAGE'
        : run.kind === 'pages'
          ? 'NUMPAGES'
          : run.kind === 'date'
            ? 'DATE'
            : run.kind === 'author'
              ? 'AUTHOR'
              : run.kind === 'filename'
                ? 'FILENAME'
                : run.kind === 'wordcount'
                  ? 'NUMWORDS'
                  : `SEQ ${run.seqName || 'SEQ'}`;
    return [new SimpleField(instruction, run.text || '1')];
  }
  if (run.type === 'xref') {
    return [new TextRun({ text: run.text, ...options })];
  }
  if (run.type === 'hyperlink') {
    const linkOptions = markRunOptions(marks);
    if (run.url) {
      return [
        new ExternalHyperlink({
          link: run.url,
          children: [new TextRun({ text: run.text, style: 'Hyperlink', ...linkOptions })],
        }),
      ];
    }
    if (run.bookmark) {
      return [
        new InternalHyperlink({
          anchor: run.bookmark,
          children: [new TextRun({ text: run.text, style: 'Hyperlink', ...linkOptions })],
        }),
      ];
    }
    return [new TextRun({ text: run.text, ...options })];
  }
  if (run.change && (run.change.kind === 'insert' || run.change.kind === 'delete')) {
    ctx.revisionIds += 1;
    const changeOptions = {
      id: ctx.revisionIds,
      author: run.change.author || 'Author',
      date: run.change.date || new Date().toISOString(),
      text: run.text,
      ...options,
    };
    if (run.change.kind === 'insert') return [new InsertedTextRun(changeOptions)];
    return [new DeletedTextRun(changeOptions)];
  }
  return [new TextRun({ text: run.text, ...options })];
}

function paragraphChildren(doc: HiDocument, block: ParagraphBlock, ctx: ExportContext, extra: ParagraphChild[] = []): ParagraphChild[] {
  const children: ParagraphChild[] = [...extra];
  const rootComments = doc.comments.filter((comment) => comment.blockId === block.id && !comment.parentId);
  const boundaries: number[] = [];
  for (const comment of rootComments) {
    boundaries.push(comment.start, comment.end);
  }
  const pieces = splitAtOffsets(block.runs, boundaries);
  const emitCommentsAt = (offset: number, phase: 'start' | 'end') => {
    for (const comment of rootComments) {
      const id = ctx.commentIdsMap.get(comment.id) ?? 0;
      if (phase === 'start' && comment.start === offset) children.push(new CommentRangeStart(id));
      if (phase === 'end' && comment.end === offset) {
        children.push(new CommentRangeEnd(id));
        children.push(new CommentReference(id));
      }
    }
  };
  for (const piece of pieces) {
    emitCommentsAt(piece.offset, 'start');
    for (const run of piece.runs) children.push(...runToDocxChildren(run, doc, block.style, ctx));
    emitCommentsAt(piece.offset + piece.runs.reduce((sum, run) => sum + runTextLength(run), 0), 'end');
  }
  if (!pieces.length) {
    emitCommentsAt(0, 'start');
    emitCommentsAt(0, 'end');
  }
  return children;
}

function paragraphOptionsForBlock(doc: HiDocument, block: ParagraphBlock, ctx: ExportContext): IParagraphOptions {
  const style = resolveStyle(doc, block.style);
  const options: MutableOptions<IParagraphOptions> = {};
  if (block.style && /^Heading[1-6]$/.test(block.style)) {
    const level = Number(block.style.slice(-1));
    options.heading = ([
      HeadingLevel.HEADING_1,
      HeadingLevel.HEADING_2,
      HeadingLevel.HEADING_3,
      HeadingLevel.HEADING_4,
      HeadingLevel.HEADING_5,
      HeadingLevel.HEADING_6,
    ] as const)[level - 1];
  } else if (block.style && block.style !== 'Normal') {
    options.style = block.style;
  }
  const alignment = alignmentToDocx(block.alignment ?? style.alignment);
  if (alignment) options.alignment = alignment;
  const indentLeft = block.indentLeft ?? style.indentLeft;
  const indentRight = block.indentRight ?? style.indentRight;
  if (indentLeft || indentRight || block.indentFirst) {
    options.indent = {
      left: indentLeft || undefined,
      right: indentRight || undefined,
      firstLine: block.indentFirst || undefined,
    };
  }
  const before = block.spaceBefore ?? style.spaceBefore;
  const after = block.spaceAfter ?? style.spaceAfter;
  const line = block.lineSpacing ?? style.lineSpacing;
  if (before !== undefined || after !== undefined || line !== undefined) {
    options.spacing = {
      before: before !== undefined ? before : undefined,
      after: after !== undefined ? after : undefined,
      line: line !== undefined ? Math.round(line * 240) : undefined,
    };
  }
  if (block.pageBreakBefore) options.pageBreakBefore = true;
  if (block.keepWithNext ?? style.keepWithNext) options.keepNext = true;
  if (block.shading) options.shading = fillShading(block.shading);
  if (block.list) {
    const reference = listReference(block.list);
    ctx.usedNumbering.add(reference);
    options.numbering = {
      reference,
      level: Math.max(0, Math.min(8, block.list.level)),
      ...(block.list.restart ? { restart: true } : {}),
    };
  }
  return options;
}

function blockToDocx(doc: HiDocument, block: HiDocument['blocks'][number], ctx: ExportContext): Array<Paragraph | Table> {
  if (block.type === 'paragraph') {
    const options = paragraphOptionsForBlock(doc, block, ctx);
    const children = paragraphChildren(doc, block, ctx);
    // Heading bookmarks make TOC entries clickable in DOCX readers.
    const style = resolveStyle(doc, block.style);
    if (style.outlineLevel !== undefined) {
      children.unshift(new Bookmark({ id: `_Toc_${block.id}`, children: [] }));
    }
    return [new Paragraph({ ...options, children: children.length ? children : undefined })];
  }
  if (block.type === 'table') {
    const table = tableBlockToDocx(doc, block, ctx);
    const out: Array<Paragraph | Table> = [table];
    if (block.caption) {
      out.push(
        new Paragraph({
          style: 'Caption',
          children: [new TextRun({ text: `Table ${block.captionNumber || 1}: ${block.caption}`, ...markRunOptions(resolveStyle(doc, 'Caption').marks || {}) })],
        }),
      );
    }
    return out;
  }
  if (block.type === 'image') {
    return imageBlockToDocx(doc, block);
  }
  if (block.type === 'shape') {
    // Shapes and text boxes are exported as a framed paragraph with their text.
    return [
      new Paragraph({
        border: {
          top: { style: BorderStyle.SINGLE, size: 6, color: '888888' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: '888888' },
          left: { style: BorderStyle.SINGLE, size: 6, color: '888888' },
          right: { style: BorderStyle.SINGLE, size: 6, color: '888888' },
        },
        shading: block.fill ? fillShading(block.fill) : undefined,
        children: [new TextRun({ text: block.text || `[${block.shape}]` })],
      }),
    ];
  }
  if (block.type === 'toc') {
    const children = [
      new Paragraph({ style: 'TOCHeading', children: [new TextRun({ text: block.title, bold: true })] }),
      new TableOfContents(block.title, {
        hyperlink: true,
        headingStyleRange: `1-${block.levels}`,
        cachedEntries: block.entries.map((entry) => ({
          title: entry.text,
          level: entry.level,
          page: entry.page,
          href: entry.bookmark,
        })),
      }),
    ];
    return children as unknown as Array<Paragraph | Table>;
  }
  if (block.type === 'index') {
    const out: Array<Paragraph | Table> = [
      new Paragraph({ children: [new TextRun({ text: block.title, bold: true, size: 28 })] }),
    ];
    for (const entry of block.entries) {
      out.push(
        new Paragraph({
          tabStops: [{ type: TabStopType.RIGHT, position: 9000, leader: LeaderType.DOT }],
          indent: entry.subterm ? { left: 360 } : undefined,
          children: [new TextRun({ text: entry.subterm ? `${entry.term}, ${entry.subterm}` : entry.term }), new TextRun(`\t${entry.page}`)],
        }),
      );
    }
    return out;
  }
  // pageBreak
  return [new Paragraph({ children: [new PageBreak()] })];
}

function tableBlockToDocx(doc: HiDocument, table: TableBlock, ctx: ExportContext): Table {
  const grid = tableVisualGrid(table);
  const rows = table.rows.map((row, r) => {
    const rowNumber = r;
    const cells: TableCell[] = [];
    const seenInRow = new Set<unknown>();
    for (let c = 0; c < Math.max(1, row.cells.length); c += 1) {
      const cell = row.cells[c];
      if (!cell || seenInRow.has(cell)) continue;
      seenInRow.add(cell);
      const cellParagraphs = cell.runs.length
        ? [
            new Paragraph({
              alignment: alignmentToDocx(cell.align),
              children: cell.runs.flatMap((run) => runToDocxChildren(run, doc, 'Normal', ctx)),
            }),
          ]
        : [new Paragraph({ alignment: alignmentToDocx(cell.align), children: [] })];
      cells.push(
        new TableCell({
          children: cellParagraphs,
          columnSpan: cell.colSpan && cell.colSpan > 1 ? cell.colSpan : undefined,
          rowSpan: cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined,
          shading: fillShading(cell.shading),
          verticalAlign:
            cell.verticalAlign === 'middle'
              ? VerticalAlign.CENTER
              : cell.verticalAlign === 'bottom'
                ? VerticalAlign.BOTTOM
                : cell.verticalAlign === 'top'
                  ? VerticalAlign.TOP
                  : undefined,
          borders: cell.borders
            ? {
                top: borderFromCell(cell.borders.top),
                bottom: borderFromCell(cell.borders.bottom),
                left: borderFromCell(cell.borders.left),
                right: borderFromCell(cell.borders.right),
              }
            : undefined,
        }),
      );
    }
    if (!cells.length) cells.push(new TableCell({ children: [new Paragraph('')] }));
    const rowOptions: ConstructorParameters<typeof TableRow>[0] = {
      children: cells,
      tableHeader: row.header || (table.headerRepeat && rowNumber === 0) ? true : undefined,
      height: row.height ? { value: row.height, rule: 'atLeast' as never } : undefined,
    };
    return new TableRow(rowOptions);
  });
  const colCount = Math.max(1, tableColumnCount(table));
  const tableOptions: ConstructorParameters<typeof Table>[0] = {
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: table.widths && table.widths.length === colCount ? table.widths.map((px) => Math.round(px * 15)) : undefined,
  };
  void grid;
  return new Table(tableOptions);
}

function imageBlockToDocx(doc: HiDocument, block: ImageBlock): Paragraph[] {
  const { bytes, mime } = dataUrlToBytes(block.dataUrl);
  const type: 'png' | 'jpg' | 'gif' = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : 'jpg';
  const floating =
    block.wrap === 'inline'
      ? undefined
      : {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.COLUMN,
            align:
              block.align === 'right'
                ? HorizontalPositionAlign.RIGHT
                : block.align === 'center'
                  ? HorizontalPositionAlign.CENTER
                  : HorizontalPositionAlign.LEFT,
            offset: Math.round((block.offsetXMm || 0) * 36000),
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PARAGRAPH,
            align: VerticalPositionAlign.TOP,
            offset: Math.round((block.offsetYMm || 0) * 36000),
          },
          behindDocument: block.wrap === 'behind',
          wrap:
            block.wrap === 'square'
              ? { type: TextWrappingType.SQUARE }
              : block.wrap === 'tight'
                ? { type: TextWrappingType.TIGHT }
                : block.wrap === 'through'
                  ? { type: TextWrappingType.THROUGH }
                  : block.wrap === 'topBottom'
                    ? { type: TextWrappingType.TOP_AND_BOTTOM }
                    : { type: TextWrappingType.NONE },
        };
  const imageOptions: ConstructorParameters<typeof ImageRun>[0] = {
    data: bytes,
    transformation: { width: block.widthPx, height: block.heightPx },
    type,
    altText: { name: block.fileName || 'Image', description: block.alt || block.caption || '', title: block.fileName || 'Image' },
    floating,
    crop: block.crop
      ? {
          top: block.crop.top || 0,
          bottom: block.crop.bottom || 0,
          left: block.crop.left || 0,
          right: block.crop.right || 0,
        }
      : undefined,
    outline: block.border
      ? {
          type: 'solidFill',
          solidFillType: 'rgb',
          value: hexColor(block.border.color) || '888888',
          width: Math.max(1, Math.round((block.border.widthPt || 1) * 12700)),
        }
      : undefined,
  };
  const out: Paragraph[] = [
    new Paragraph({
      alignment: block.align === 'center' ? AlignmentType.CENTER : block.align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT,
      children: [new ImageRun(imageOptions as never)],
    }),
  ];
  if (block.caption) {
    out.push(
      new Paragraph({
        style: 'Caption',
        children: [new TextRun({ text: `Figure ${block.captionNumber || 1}: ${block.caption}`, ...markRunOptions(resolveStyle(doc, 'Caption').marks || {}) })],
      }),
    );
  }
  return out;
}

function headerFooterOptions(doc: HiDocument, kind: 'header' | 'footer'): ISectionOptions['headers'] | ISectionOptions['footers'] {
  const layout = doc.layout;
  const textFor = (value: string) => (value || '').trim();
  const defaultText = textFor(kind === 'header' ? layout.header : layout.footer);
  const firstText = textFor(kind === 'header' ? layout.firstPageHeader : layout.firstPageFooter);
  const evenText = textFor(kind === 'header' ? layout.evenHeader : layout.evenFooter);
  if (!defaultText && !firstText && !evenText) return undefined;
  const make = (text: string) => {
    const tokens: Array<string | (typeof PageNumber)[keyof typeof PageNumber]> = [];
    if (text) {
      const parts = text.split(/(\{page\}|\{pages\})/g);
      for (const part of parts) {
        if (!part) continue;
        if (part === '{page}') tokens.push(PageNumber.CURRENT);
        else if (part === '{pages}') tokens.push(PageNumber.TOTAL_PAGES);
        else tokens.push(part);
      }
    }
    return new Paragraph({ children: [new TextRun({ children: tokens as never })] });
  };
  if (kind === 'header') {
    return {
      default: defaultText ? new Header({ children: [make(defaultText)] }) : undefined,
      first: firstText ? new Header({ children: [make(firstText)] }) : undefined,
      even: evenText ? new Header({ children: [make(evenText)] }) : undefined,
    } as ISectionOptions['headers'];
  }
  return {
    default: defaultText ? new Footer({ children: [make(defaultText)] }) : undefined,
    first: firstText ? new Footer({ children: [make(firstText)] }) : undefined,
    even: evenText ? new Footer({ children: [make(evenText)] }) : undefined,
  } as ISectionOptions['footers'];
}

function sectionPropertiesFor(doc: HiDocument): NonNullable<ISectionOptions['properties']> {
  const layout = doc.layout;
  const pageW = layout.orientation === 'landscape' ? layout.pageHeightMm : layout.pageWidthMm;
  const pageH = layout.orientation === 'landscape' ? layout.pageWidthMm : layout.pageHeightMm;
  const borders = layout.pageBorder
    ? {
        pageBorders: { display: 'allPages' as never, offsetFrom: 'page' as never },
        pageBorderTop: { style: layout.pageBorder.style === 'double' ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: Math.max(1, Math.round(layout.pageBorder.widthPt * 8)), color: hexColor(layout.pageBorder.color) || '000000' },
        pageBorderRight: { style: layout.pageBorder.style === 'double' ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: Math.max(1, Math.round(layout.pageBorder.widthPt * 8)), color: hexColor(layout.pageBorder.color) || '000000' },
        pageBorderBottom: { style: layout.pageBorder.style === 'double' ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: Math.max(1, Math.round(layout.pageBorder.widthPt * 8)), color: hexColor(layout.pageBorder.color) || '000000' },
        pageBorderLeft: { style: layout.pageBorder.style === 'double' ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: Math.max(1, Math.round(layout.pageBorder.widthPt * 8)), color: hexColor(layout.pageBorder.color) || '000000' },
      }
    : undefined;
  return {
    page: {
      size: {
        width: convertMillimetersToTwip(pageW),
        height: convertMillimetersToTwip(pageH),
        orientation: layout.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
      },
      margin: {
        top: convertMillimetersToTwip(layout.margins.top),
        bottom: convertMillimetersToTwip(layout.margins.bottom),
        left: convertMillimetersToTwip(layout.mirrored ? layout.margins.left + layout.margins.gutter : layout.margins.left),
        right: convertMillimetersToTwip(layout.margins.right),
        header: 720,
        footer: 720,
        gutter: layout.mirrored ? 0 : convertMillimetersToTwip(layout.margins.gutter),
      },
      borders,
    },
    titlePage: layout.differentFirstPage || undefined,
    verticalAlign:
      layout.verticalAlign === 'center'
        ? VerticalAlignSection.CENTER
        : layout.verticalAlign === 'bottom'
          ? VerticalAlignSection.BOTTOM
          : layout.verticalAlign === 'both'
            ? VerticalAlignSection.BOTH
            : layout.verticalAlign === 'top'
              ? VerticalAlignSection.TOP
              : undefined,
    column: layout.columns > 1
      ? { count: layout.columns, space: convertMillimetersToTwip(layout.columnGutterMm), equalWidth: true }
      : undefined,
  };
}

/* ------------------------------ import helpers ----------------------------- */


function docxStyles(doc: HiDocument): { paragraphStyles: unknown[]; characterStyles: unknown[] } {
  const paragraphStyles = doc.styles
    .filter((style) => style.type === 'paragraph')
    .map((style) => ({
      id: style.id,
      name: style.name,
      basedOn: style.basedOn,
      next: style.next,
      quickFormat: true,
      run: markRunOptions(style.marks || {}),
      paragraph: {
        alignment: alignmentToDocx(style.alignment),
        spacing: {
          before: style.spaceBefore,
          after: style.spaceAfter,
          line: style.lineSpacing !== undefined ? Math.round(style.lineSpacing * 240) : undefined,
        },
        indent: style.indentLeft ? { left: style.indentLeft } : undefined,
      },
    }));
  paragraphStyles.push({
    id: 'TOCHeading',
    name: 'TOC Heading',
    basedOn: 'Normal',
    quickFormat: true,
    run: { bold: true, size: 28 },
  } as never);
  const characterStyles = doc.styles
    .filter((style) => style.type === 'character')
    .map((style) => ({
      id: style.id,
      name: style.name,
      basedOn: style.basedOn,
      quickFormat: true,
      run: markRunOptions(style.marks || {}),
    }));
  return { paragraphStyles, characterStyles };
}

export async function exportDocxFromModel(doc: HiDocument): Promise<Uint8Array> {
  const newest = visibleDocumentText(doc);
  void newest;
  const ctx: ExportContext = {
    doc,
    commentIds: 0,
    revisionIds: 0,
    footnoteIds: new Map(),
    endnoteIds: new Map(),
    usedNumbering: new Set(),
    commentIdsMap: new Map(),
  };

  // Assign stable numeric ids for comments and notes.
  for (const comment of doc.comments) {
    ctx.commentIds += 1;
    ctx.commentIdsMap.set(comment.id, ctx.commentIds);
  }
  const footnoteOrder = new Set<string>();
  const endnoteOrder = new Set<string>();
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') {
      for (const run of block.runs) {
        if (run.type === 'note') (run.noteKind === 'footnote' ? footnoteOrder : endnoteOrder).add(run.noteId);
      }
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          for (const run of cell.runs) {
            if (run.type === 'note') (run.noteKind === 'footnote' ? footnoteOrder : endnoteOrder).add(run.noteId);
          }
        }
      }
    }
  }
  let fnCounter = 0;
  for (const id of footnoteOrder) {
    fnCounter += 1;
    ctx.footnoteIds.set(id, fnCounter);
  }
  let enCounter = 0;
  for (const id of endnoteOrder) {
    enCounter += 1;
    ctx.endnoteIds.set(id, enCounter);
  }

  const bodyChildren: Array<Paragraph | Table> = [];
  for (const block of doc.blocks) {
    bodyChildren.push(...blockToDocx(doc, block, ctx));
  }
  if (!bodyChildren.length) bodyChildren.push(new Paragraph(''));

  const headers = headerFooterOptions(doc, 'header');
  const footers = headerFooterOptions(doc, 'footer');
  const sections: ISectionOptions[] = [
    {
      properties: sectionPropertiesFor(doc),
      headers,
      footers,
      children: bodyChildren,
    },
  ];

  const comments =
    doc.comments.length > 0
      ? {
          children: doc.comments.map((comment) => ({
            id: ctx.commentIdsMap.get(comment.id) || 1,
            author: comment.author || 'Author',
            initials: (comment.author || 'A').slice(0, 2).toUpperCase(),
            date: new Date(comment.date || Date.now()),
            resolved: comment.resolved,
            parentId: comment.parentId ? ctx.commentIdsMap.get(comment.parentId) : undefined,
            children: [new Paragraph(comment.text)],
          })),
        }
      : undefined;

  const footnoteMap: Record<string, { children: Paragraph[] }> = {};
  for (const [id, number] of ctx.footnoteIds) {
    const note = doc.footnotes.find((item) => item.id === id);
    const runs = note?.runs.length ? note.runs : [{ type: 'text' as const, text: '' }];
    footnoteMap[String(number)] = {
      children: [new Paragraph({ children: runs.flatMap((run) => runToDocxChildren(run, doc, 'Normal', ctx)) })],
    };
  }
  const endnoteMap: Record<string, { children: Paragraph[] }> = {};
  for (const [id, number] of ctx.endnoteIds) {
    const note = doc.endnotes.find((item) => item.id === id);
    const runs = note?.runs.length ? note.runs : [{ type: 'text' as const, text: '' }];
    endnoteMap[String(number)] = {
      children: [new Paragraph({ children: runs.flatMap((run) => runToDocxChildren(run, doc, 'Normal', ctx)) })],
    };
  }

  const styles = docxStyles(doc);
  const numbering = ctx.usedNumbering.size ? { config: numberingDefinitions(ctx.usedNumbering) } : undefined;
  const docxDocument = new DocxDocument({
    title: doc.title || 'Untitled',
    creator: doc.author || 'HI Office',
    description: 'Created with HI Office',
    features: { trackRevisions: doc.settings.trackChanges },
    evenAndOddHeaderAndFooters: doc.layout.differentOddEven || undefined,
    multiplePages: doc.layout.mirrored ? { type: MultiplePagesType.MIRROR_MARGINS } : undefined,
    styles: styles as never,
    numbering: numbering as never,
    comments: comments as never,
    footnotes: Object.keys(footnoteMap).length ? footnoteMap : undefined,
    endnotes: Object.keys(endnoteMap).length ? endnoteMap : undefined,
    sections,
  });
  const bytes = await Packer.pack(docxDocument, 'uint8array');
  return bytes as Uint8Array;
}

/* ---------------------------------- read ---------------------------------- */

export async function importDocxToModel(bytes: Uint8Array): Promise<DocxImportResult> {
  return importDocxBytes(bytes);
}
