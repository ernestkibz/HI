/**
 * HI-owned document model for Office Documents (OF-1..OF-10).
 * Pure TypeScript, no DOM dependency, so the same model drives the editor,
 * the DOCX/ODT adapters, mail merge, templates, and Node-based tests.
 */

export type Alignment = 'left' | 'center' | 'right' | 'justify';
export type ListNumberStyle = 'decimal' | 'lowerAlpha' | 'upperAlpha' | 'lowerRoman' | 'upperRoman' | 'bullet';

export interface RunMarks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  color?: string;
  highlight?: string;
  font?: string;
  sizePt?: number;
  style?: string;
}

export interface ChangeInfo {
  id: string;
  kind: 'insert' | 'delete' | 'format' | 'move';
  author: string;
  date: string;
  previousMarks?: RunMarks;
}

export interface TextRun {
  type: 'text';
  text: string;
  marks?: RunMarks;
  change?: ChangeInfo;
}

export interface NoteRefRun {
  type: 'note';
  noteKind: 'footnote' | 'endnote';
  noteId: string;
}

export interface BookmarkRun {
  type: 'bookmark';
  name: string;
}

export type FieldKind = 'page' | 'pages' | 'date' | 'author' | 'filename' | 'wordcount' | 'seq';

export interface FieldRun {
  type: 'field';
  kind: FieldKind;
  text: string;
  seqName?: string;
  marks?: RunMarks;
}

export type XrefTargetKind = 'heading' | 'figure' | 'table' | 'footnote' | 'bookmark';

export interface XrefRun {
  type: 'xref';
  targetKind: XrefTargetKind;
  targetKey: string;
  format: 'text' | 'number' | 'page';
  text: string;
  marks?: RunMarks;
}

export interface HyperlinkRun {
  type: 'hyperlink';
  text: string;
  url?: string;
  bookmark?: string;
  marks?: RunMarks;
}

export interface IndexMarkRun {
  type: 'indexMark';
  term: string;
  subterm?: string;
  crossRef?: string;
}

export interface BreakRun {
  type: 'break';
  breakKind: 'line' | 'page' | 'column';
}

export type Run =
  | TextRun
  | NoteRefRun
  | BookmarkRun
  | FieldRun
  | XrefRun
  | HyperlinkRun
  | IndexMarkRun
  | BreakRun;

export interface ListProps {
  kind: 'ordered' | 'unordered';
  level: number;
  style?: ListNumberStyle;
  restart?: boolean;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  style?: string;
  alignment?: Alignment;
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  list?: ListProps;
  pageBreakBefore?: boolean;
  keepWithNext?: boolean;
  shading?: string;
  runs: Run[];
}

export interface CellBorder {
  style?: 'single' | 'double' | 'dashed' | 'dotted' | 'none';
  color?: string;
  widthPt?: number;
}

export interface TableCell {
  runs: Run[];
  rowSpan?: number;
  colSpan?: number;
  align?: Alignment;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  shading?: string;
  borders?: { top?: CellBorder; bottom?: CellBorder; left?: CellBorder; right?: CellBorder };
  formula?: string;
}

export interface TableRow {
  cells: TableCell[];
  height?: number;
  header?: boolean;
}

export interface TableBlock {
  id: string;
  type: 'table';
  rows: TableRow[];
  widths?: number[];
  headerRepeat?: boolean;
  caption?: string;
  captionNumber?: number;
  borders?: CellBorder;
  style?: string;
}

export type WrapKind = 'inline' | 'square' | 'tight' | 'through' | 'topBottom' | 'behind' | 'inFront';

export interface ImageBlock {
  id: string;
  type: 'image';
  dataUrl: string;
  fileName?: string;
  alt?: string;
  widthPx: number;
  heightPx: number;
  lockAspect?: boolean;
  wrap: WrapKind;
  align?: 'left' | 'center' | 'right';
  offsetXMm?: number;
  offsetYMm?: number;
  crop?: { top?: number; right?: number; bottom?: number; left?: number };
  border?: { color?: string; widthPt?: number; style?: 'single' | 'double' };
  adjustments?: { brightness?: number; contrast?: number; saturation?: number };
  caption?: string;
  captionNumber?: number;
}

export type ShapeKind = 'line' | 'rectangle' | 'ellipse' | 'arrow' | 'textbox';

export interface ShapeBlock {
  id: string;
  type: 'shape';
  shape: ShapeKind;
  text?: string;
  widthPx: number;
  heightPx: number;
  offsetXMm?: number;
  offsetYMm?: number;
  fill?: string;
  stroke?: string;
  groupId?: string;
}

export interface TocEntry {
  level: number;
  text: string;
  page: number;
  bookmark: string;
}

export interface TocBlock {
  id: string;
  type: 'toc';
  title: string;
  levels: number;
  entries: TocEntry[];
}

export interface IndexEntry {
  term: string;
  subterm?: string;
  page: number;
}

export interface IndexBlock {
  id: string;
  type: 'index';
  title: string;
  entries: IndexEntry[];
}

export interface PageBreakBlock {
  id: string;
  type: 'pageBreak';
}

export type Block = ParagraphBlock | TableBlock | ImageBlock | ShapeBlock | TocBlock | IndexBlock | PageBreakBlock;

export interface DocStyle {
  id: string;
  name: string;
  type: 'paragraph' | 'character';
  basedOn?: string;
  next?: string;
  isDefault?: boolean;
  marks?: RunMarks;
  alignment?: Alignment;
  indentLeft?: number;
  indentRight?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  outlineLevel?: number;
  keepWithNext?: boolean;
}

export interface Note {
  id: string;
  runs: Run[];
}

export interface DocComment {
  id: string;
  author: string;
  date: string;
  text: string;
  blockId: string;
  start: number;
  end: number;
  quote: string;
  parentId?: string;
  resolved: boolean;
}

export interface DocLayout {
  pageSize: 'A4' | 'A3' | 'Letter' | 'Legal' | 'Custom';
  pageWidthMm: number;
  pageHeightMm: number;
  orientation: 'portrait' | 'landscape';
  margins: { top: number; bottom: number; left: number; right: number; gutter: number };
  mirrored: boolean;
  columns: number;
  columnGutterMm: number;
  header: string;
  footer: string;
  firstPageHeader: string;
  firstPageFooter: string;
  evenHeader: string;
  evenFooter: string;
  differentFirstPage: boolean;
  differentOddEven: boolean;
  pageBorder?: { style: 'single' | 'double'; color: string; widthPt: number };
  verticalAlign: 'top' | 'center' | 'bottom' | 'both';
  paperSource?: string;
}

export interface AutocorrectSettings {
  smartQuotes: boolean;
  emDash: boolean;
  capitalizeSentences: boolean;
  fixTwoInitialCapitals: boolean;
  replacements: Array<[string, string]>;
}

export interface HiDocument {
  schema: 1;
  title: string;
  author: string;
  createdAt: string;
  modifiedAt: string;
  layout: DocLayout;
  styles: DocStyle[];
  blocks: Block[];
  comments: DocComment[];
  footnotes: Note[];
  endnotes: Note[];
  noteSettings: {
    footnoteNumbering: 'continuous' | 'perPage' | 'perSection';
    endnoteNumbering: 'continuous' | 'perSection' | 'document';
    startFootnote: number;
    startEndnote: number;
  };
  settings: {
    trackChanges: boolean;
    autocorrect: AutocorrectSettings;
    customDictionary: string[];
    ignoredWords: string[];
  };
  nextId: number;
}

export interface EditOptions {
  actor?: string;
  date?: string;
  tracked?: boolean;
}

export interface DocumentTemplate {
  schema: 1;
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  document: HiDocument;
}

export const PAGE_SIZES: Record<Exclude<DocLayout['pageSize'], 'Custom'>, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
};

export function defaultLayout(): DocLayout {
  return {
    pageSize: 'A4',
    pageWidthMm: 210,
    pageHeightMm: 297,
    orientation: 'portrait',
    margins: { top: 25.4, bottom: 25.4, left: 25.4, right: 25.4, gutter: 0 },
    mirrored: false,
    columns: 1,
    columnGutterMm: 12.7,
    header: '',
    footer: '',
    firstPageHeader: '',
    firstPageFooter: '',
    evenHeader: '',
    evenFooter: '',
    differentFirstPage: false,
    differentOddEven: false,
    verticalAlign: 'top',
  };
}

export const DEFAULT_STYLES: DocStyle[] = [
  {
    id: 'Normal',
    name: 'Normal',
    type: 'paragraph',
    isDefault: true,
    marks: { font: 'Calibri', sizePt: 11 },
    lineSpacing: 1.15,
    spaceAfter: 6,
  },
  {
    id: 'Heading1',
    name: 'Heading 1',
    type: 'paragraph',
    basedOn: 'Normal',
    next: 'Normal',
    marks: { bold: true, sizePt: 20, color: '1F3A33' },
    outlineLevel: 0,
    spaceBefore: 14,
    spaceAfter: 8,
    keepWithNext: true,
  },
  {
    id: 'Heading2',
    name: 'Heading 2',
    type: 'paragraph',
    basedOn: 'Normal',
    next: 'Normal',
    marks: { bold: true, sizePt: 15, color: '2F4A43' },
    outlineLevel: 1,
    spaceBefore: 12,
    spaceAfter: 6,
    keepWithNext: true,
  },
  {
    id: 'Heading3',
    name: 'Heading 3',
    type: 'paragraph',
    basedOn: 'Normal',
    next: 'Normal',
    marks: { bold: true, sizePt: 12.5 },
    outlineLevel: 2,
    spaceBefore: 10,
    spaceAfter: 4,
    keepWithNext: true,
  },
  {
    id: 'Heading4',
    name: 'Heading 4',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { bold: true, sizePt: 11.5 },
    outlineLevel: 3,
  },
  {
    id: 'Heading5',
    name: 'Heading 5',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { bold: true, sizePt: 11 },
    outlineLevel: 4,
  },
  {
    id: 'Heading6',
    name: 'Heading 6',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { bold: true, italic: true, sizePt: 11 },
    outlineLevel: 5,
  },
  {
    id: 'Title',
    name: 'Title',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { bold: true, sizePt: 26 },
    alignment: 'center',
    spaceAfter: 12,
  },
  {
    id: 'Subtitle',
    name: 'Subtitle',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { italic: true, sizePt: 13, color: '666666' },
    alignment: 'center',
  },
  {
    id: 'ListParagraph',
    name: 'List Paragraph',
    type: 'paragraph',
    basedOn: 'Normal',
    spaceAfter: 2,
  },
  {
    id: 'Caption',
    name: 'Caption',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { italic: true, sizePt: 9.5, color: '555555' },
    alignment: 'center',
    spaceAfter: 10,
  },
  {
    id: 'Quote',
    name: 'Quote',
    type: 'paragraph',
    basedOn: 'Normal',
    marks: { italic: true },
    indentLeft: 360,
    indentRight: 360,
  },
  { id: 'Strong', name: 'Strong', type: 'character', marks: { bold: true } },
  { id: 'Emphasis', name: 'Emphasis', type: 'character', marks: { italic: true } },
  { id: 'CodeChar', name: 'Code', type: 'character', marks: { font: 'Consolas', sizePt: 10 } },
  { id: 'HyperlinkChar', name: 'Hyperlink', type: 'character', marks: { color: '1A5FB4', underline: true } },
];

export function newId(doc: HiDocument, prefix: string): string {
  doc.nextId += 1;
  return `${prefix}${doc.nextId}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createParagraph(doc: HiDocument, runs: Run[] = [], opts: Partial<ParagraphBlock> = {}): ParagraphBlock {
  return {
    id: newId(doc, 'p'),
    type: 'paragraph',
    style: 'Normal',
    runs,
    ...opts,
  };
}

export function createTextField(text = ''): TextRun {
  return { type: 'text', text };
}

export function createBlankDocument(title = 'Untitled', author = ''): HiDocument {
  const timestamp = nowIso();
  const doc: HiDocument = {
    schema: 1,
    title,
    author,
    createdAt: timestamp,
    modifiedAt: timestamp,
    layout: defaultLayout(),
    styles: cloneStyles(DEFAULT_STYLES),
    blocks: [],
    comments: [],
    footnotes: [],
    endnotes: [],
    noteSettings: {
      footnoteNumbering: 'continuous',
      endnoteNumbering: 'document',
      startFootnote: 1,
      startEndnote: 1,
    },
    settings: {
      trackChanges: false,
      autocorrect: {
        smartQuotes: true,
        emDash: true,
        capitalizeSentences: true,
        fixTwoInitialCapitals: true,
        replacements: [
          ['teh', 'the'],
          ['adn', 'and'],
          ['recieve', 'receive'],
          ['seperate', 'separate'],
          ['occured', 'occurred'],
          ['definately', 'definitely'],
        ],
      },
      customDictionary: [],
      ignoredWords: [],
    },
    nextId: 0,
  };
  doc.blocks.push(createParagraph(doc));
  return doc;
}

function cloneStyles(styles: DocStyle[]): DocStyle[] {
  return JSON.parse(JSON.stringify(styles)) as DocStyle[];
}

export function cloneDocument(doc: HiDocument): HiDocument {
  return JSON.parse(JSON.stringify(doc)) as HiDocument;
}

/* ------------------------------ style helpers ----------------------------- */

export function getStyle(doc: HiDocument, id: string | undefined): DocStyle | undefined {
  if (!id) return undefined;
  return doc.styles.find((style) => style.id === id);
}

export function styleChain(doc: HiDocument, id: string | undefined): DocStyle[] {
  const chain: DocStyle[] = [];
  const seen = new Set<string>();
  let current = getStyle(doc, id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.basedOn ? getStyle(doc, current.basedOn) : undefined;
  }
  if (!chain.length) {
    const fallback = doc.styles.find((style) => style.isDefault) || doc.styles.find((style) => style.id === 'Normal');
    if (fallback) chain.push(fallback);
  }
  return chain;
}

export function resolveStyle(doc: HiDocument, id: string | undefined): DocStyle {
  const merged: DocStyle = { id: id || 'Normal', name: id || 'Normal', type: 'paragraph' };
  for (const style of styleChain(doc, id)) {
    merged.name = style.name;
    merged.type = style.type;
    merged.alignment = style.alignment ?? merged.alignment;
    merged.indentLeft = style.indentLeft ?? merged.indentLeft;
    merged.indentRight = style.indentRight ?? merged.indentRight;
    merged.spaceBefore = style.spaceBefore ?? merged.spaceBefore;
    merged.spaceAfter = style.spaceAfter ?? merged.spaceAfter;
    merged.lineSpacing = style.lineSpacing ?? merged.lineSpacing;
    merged.outlineLevel = style.outlineLevel ?? merged.outlineLevel;
    merged.keepWithNext = style.keepWithNext ?? merged.keepWithNext;
    merged.marks = { ...(merged.marks || {}), ...(style.marks || {}) };
  }
  return merged;
}

export function resolvedRunMarks(doc: HiDocument, run: Run, paragraphStyle?: string): RunMarks {
  if (run.type === 'note' || run.type === 'bookmark' || run.type === 'indexMark' || run.type === 'break') return {};
  const base = { ...(resolveStyle(doc, paragraphStyle).marks || {}) };
  const runMarks = run.marks || {};
  if (runMarks.style) {
    const charStyle = resolveStyle(doc, runMarks.style);
    Object.assign(base, charStyle.marks || {});
  }
  for (const [key, value] of Object.entries(runMarks)) {
    if (key === 'style' || value === undefined) continue;
    (base as Record<string, unknown>)[key] = value;
  }
  return base;
}

export function addStyle(doc: HiDocument, input: { name: string; type: 'paragraph' | 'character'; basedOn?: string; marks?: RunMarks; alignment?: Alignment }): DocStyle {
  const baseId = input.name.replace(/[^A-Za-z0-9]+/g, '') || 'Style';
  let id = baseId;
  let suffix = 2;
  while (getStyle(doc, id)) {
    id = `${baseId}${suffix}`;
    suffix += 1;
  }
  const style: DocStyle = {
    id,
    name: input.name.trim() || id,
    type: input.type,
    basedOn: input.basedOn || (input.type === 'paragraph' ? 'Normal' : undefined),
    marks: { ...(input.marks || {}) },
    alignment: input.alignment,
  };
  doc.styles.push(style);
  return style;
}

export function modifyStyle(doc: HiDocument, id: string, patch: Partial<DocStyle>): void {
  const style = getStyle(doc, id);
  if (!style) throw new Error(`Style not found: ${id}`);
  if (patch.name !== undefined) style.name = patch.name;
  if (patch.basedOn !== undefined) style.basedOn = patch.basedOn || undefined;
  if (patch.marks !== undefined) style.marks = { ...(style.marks || {}), ...patch.marks };
  if (patch.alignment !== undefined) style.alignment = patch.alignment;
  if (patch.spaceBefore !== undefined) style.spaceBefore = patch.spaceBefore;
  if (patch.spaceAfter !== undefined) style.spaceAfter = patch.spaceAfter;
  if (patch.indentLeft !== undefined) style.indentLeft = patch.indentLeft;
  if (patch.lineSpacing !== undefined) style.lineSpacing = patch.lineSpacing;
  if (patch.next !== undefined) style.next = patch.next || undefined;
}

export function deleteStyle(doc: HiDocument, id: string): void {
  const style = getStyle(doc, id);
  if (!style) return;
  if (style.isDefault) throw new Error('Cannot delete the default style.');
  doc.styles = doc.styles.filter((item) => item.id !== id);
  const fallback = doc.styles.find((item) => item.isDefault)?.id || 'Normal';
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') {
      if (block.style === id) block.style = fallback;
      for (const run of block.runs) {
        if ((run.type === 'text' || run.type === 'field' || run.type === 'xref' || run.type === 'hyperlink') && run.marks?.style === id) {
          delete run.marks.style;
        }
      }
    }
  }
  for (const other of doc.styles) if (other.basedOn === id) other.basedOn = undefined;
}

export function setDefaultStyle(doc: HiDocument, id: string): void {
  const style = getStyle(doc, id);
  if (!style || style.type !== 'paragraph') throw new Error('Default style must be a paragraph style.');
  for (const item of doc.styles) item.isDefault = item.id === id;
}

export function transferStyles(doc: HiDocument, styles: DocStyle[]): number {
  let imported = 0;
  for (const incoming of styles) {
    const existing = getStyle(doc, incoming.id);
    if (existing) {
      modifyStyle(doc, incoming.id, { ...incoming });
    } else {
      doc.styles.push(JSON.parse(JSON.stringify(incoming)) as DocStyle);
    }
    imported += 1;
  }
  return imported;
}

export function applyParagraphStyle(doc: HiDocument, blockId: string, styleId: string): void {
  const style = getStyle(doc, styleId);
  if (!style || style.type !== 'paragraph') throw new Error(`Paragraph style not found: ${styleId}`);
  const block = getBlock(doc, blockId);
  if (!block || block.type !== 'paragraph') throw new Error(`Paragraph not found: ${blockId}`);
  block.style = styleId;
}

/* ------------------------------ block helpers ----------------------------- */

export function getBlock(doc: HiDocument, id: string): Block | undefined {
  return doc.blocks.find((block) => block.id === id);
}

export function getParagraph(doc: HiDocument, id: string): ParagraphBlock | undefined {
  const block = getBlock(doc, id);
  return block && block.type === 'paragraph' ? block : undefined;
}

export function blockIndex(doc: HiDocument, id: string): number {
  return doc.blocks.findIndex((block) => block.id === id);
}

export function insertParagraphAfter(doc: HiDocument, afterId: string | undefined, opts: Partial<ParagraphBlock> = {}): ParagraphBlock {
  const block = createParagraph(doc, opts.runs || [], opts);
  if (afterId) {
    const index = blockIndex(doc, afterId);
    if (index >= 0) {
      doc.blocks.splice(index + 1, 0, block);
      return block;
    }
  }
  doc.blocks.push(block);
  return block;
}

export function removeBlock(doc: HiDocument, blockId: string): boolean {
  const index = blockIndex(doc, blockId);
  if (index < 0) return false;
  doc.blocks.splice(index, 1);
  doc.comments = doc.comments.filter((comment) => comment.blockId !== blockId);
  return true;
}

export function runTextLength(run: Run): number {
  switch (run.type) {
    case 'text':
      return run.text.length;
    case 'field':
      return run.text.length;
    case 'xref':
      return run.text.length;
    case 'hyperlink':
      return run.text.length;
    default:
      return 0;
  }
}

export function runSupportsText(run: Run): run is TextRun | FieldRun | XrefRun | HyperlinkRun {
  return run.type === 'text' || run.type === 'field' || run.type === 'xref' || run.type === 'hyperlink';
}

export function runPlainText(run: Run, includeDeleted = true): string {
  if (!runSupportsText(run)) return '';
  if (run.type === 'text' && run.change?.kind === 'delete' && !includeDeleted) return '';
  return run.text;
}

export function runsPlainText(runs: Run[], includeDeleted = true): string {
  return runs.map((run) => runPlainText(run, includeDeleted)).join('');
}

export function blockPlainText(block: Block, includeDeleted = true): string {
  switch (block.type) {
    case 'paragraph':
      return runsPlainText(block.runs, includeDeleted);
    case 'table':
      return block.rows
        .map((row) => row.cells.map((cell) => runsPlainText(cell.runs, includeDeleted)).join('\t'))
        .join('\n');
    case 'image':
      return block.caption || '';
    case 'shape':
      return block.text || '';
    case 'toc':
      return block.entries.map((entry) => `${entry.text}\t${entry.page}`).join('\n');
    case 'index':
      return block.entries.map((entry) => `${entry.term}${entry.subterm ? `, ${entry.subterm}` : ''}\t${entry.page}`).join('\n');
    default:
      return '';
  }
}

export function documentPlainText(doc: HiDocument, includeDeleted = true): string {
  return doc.blocks
    .map((block) => {
      if (block.type === 'paragraph') {
        const text = runsPlainText(block.runs, includeDeleted);
        if (block.list) return `${'  '.repeat(block.list.level)}${block.list.kind === 'ordered' ? '1. ' : '\u2022 '}${text}`;
        return text;
      }
      if (block.type === 'table') {
        return block.rows.map((row) => row.cells.map((cell) => runsPlainText(cell.runs, includeDeleted)).join('\t')).join('\n');
      }
      if (block.type === 'image') return block.caption ? `Figure ${block.captionNumber ?? ''}${block.caption ? `: ${block.caption}` : ''}` : '';
      if (block.type === 'shape') return block.text || '';
      if (block.type === 'toc' || block.type === 'index') return blockPlainText(block);
      return '';
    })
    .filter((part) => part !== '')
    .join('\n\n');
}

export function visibleDocumentText(doc: HiDocument): string {
  return documentPlainText(doc, false);
}

export function headingLevel(doc: HiDocument, block: Block): number | null {
  if (block.type !== 'paragraph') return null;
  const style = resolveStyle(doc, block.style);
  if (style.outlineLevel !== undefined) return Math.min(6, Math.max(1, style.outlineLevel + 1));
  const match = /^Heading([1-6])$/.exec(block.style || '');
  return match ? Number(match[1]) : null;
}

/* --------------------------- run range operations -------------------------- */

function sliceTextRun(run: TextRun | FieldRun | XrefRun | HyperlinkRun, from: number, to: number): Run | null {
  if (to <= from) return null;
  if (run.type === 'text') {
    const text = run.text.slice(from, to);
    return text ? { ...run, text, marks: run.marks ? { ...run.marks } : undefined } : null;
  }
  return { ...run, text: run.text.slice(from, to) };
}

/** Split an inline run list at a text offset. Deleted text is included in offsets. */
export function splitRunsAt(runs: Run[], position: number): [Run[], Run[]] {
  const pos = Math.max(0, position);
  const left: Run[] = [];
  const right: Run[] = [];
  let acc = 0;
  let placed = false;
  for (const run of runs) {
    if (placed) {
      right.push(run);
      continue;
    }
    const len = runTextLength(run);
    if (acc + len > pos) {
      const cut = pos - acc;
      if (runSupportsText(run)) {
        const first = sliceTextRun(run, 0, cut);
        const second = sliceTextRun(run, cut, len);
        if (first) left.push(first);
        if (second) right.push(second);
        placed = true;
      } else {
        // Zero-length atom at the split position stays on the left side.
        left.push(run);
        placed = true;
      }
    } else if (acc + len === pos) {
      left.push(run);
      placed = true;
    } else {
      left.push(run);
    }
    acc += len;
  }
  return [left, right];
}

function changeFor(doc: HiDocument, kind: ChangeInfo['kind'], opts: EditOptions, previousMarks?: RunMarks): ChangeInfo {
  return {
    id: newId(doc, 'rev'),
    kind,
    author: opts.actor || doc.author || 'Author',
    date: opts.date || nowIso(),
    previousMarks: previousMarks ? { ...previousMarks } : undefined,
  };
}

function withMarks(run: Run, marks: RunMarks | undefined): Run {
  if (!runSupportsText(run)) return run;
  return { ...run, marks: marks ? { ...marks } : undefined };
}

function markRangeAsDeleted(doc: HiDocument, mid: Run[], opts: EditOptions): { runs: Run[]; textLength: number } {
  const out: Run[] = [];
  let length = 0;
  for (const run of mid) {
    if (runSupportsText(run)) {
      if (run.type === 'text' && run.change?.kind === 'insert') {
        // Deleting text that was only inserted in this edit session removes it.
        continue;
      }
      if (run.type === 'text' && run.change?.kind === 'delete') {
        out.push(run);
        length += runTextLength(run);
        continue;
      }
      const changed: Run = {
        ...run,
        change: changeFor(doc, 'delete', opts),
      } as Run;
      out.push(changed);
      length += runTextLength(changed);
    } else {
      out.push(run);
    }
  }
  return { runs: out, textLength: length };
}

function adjustCommentAnchorsForReplace(doc: HiDocument, blockId: string, start: number, oldEnd: number, newLength: number): void {
  const delta = newLength - (oldEnd - start);
  for (const comment of doc.comments) {
    if (comment.blockId !== blockId || comment.parentId) continue;
    if (comment.end <= start) continue;
    if (comment.start >= oldEnd) {
      comment.start += delta;
      comment.end += delta;
    } else if (comment.start < start && comment.end > oldEnd) {
      comment.end += delta;
    } else if (comment.start < start) {
      comment.end = start;
    } else {
      comment.start = start;
      comment.end = Math.max(start, Math.min(comment.end + delta, start));
    }
    if (comment.end < comment.start) comment.end = comment.start;
  }
}

/** Marks available at a text offset (used to format inserted text consistently). */
export function marksAtOffset(runs: Run[], offset: number): RunMarks {
  let acc = 0;
  let last: RunMarks = {};
  for (const run of runs) {
    const len = runTextLength(run);
    if (runSupportsText(run)) {
      if (offset >= acc && offset <= acc + len) return { ...(run.marks || {}) };
      last = { ...(run.marks || {}) };
    }
    acc += len;
  }
  return last;
}

/**
 * Apply a whole-paragraph text change computed by the editor.
 * Returns the caret position in the resulting (full, including deleted) text.
 */
export function applyTextToBlock(
  doc: HiDocument,
  blockId: string,
  newText: string,
  opts: EditOptions = {},
): { caret: number; changed: boolean } {
  const block = getParagraph(doc, blockId);
  if (!block) return { caret: 0, changed: false };
  const oldText = runsPlainText(block.runs, true);
  if (oldText === newText) return { caret: newText.length, changed: false };
  const tracked = opts.tracked ?? doc.settings.trackChanges;

  let prefix = 0;
  const maxPrefix = Math.min(oldText.length, newText.length);
  while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix += 1;
  let suffix = 0;
  const maxSuffix = Math.min(oldText.length - prefix, newText.length - prefix);
  while (suffix < maxSuffix && oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix += 1;

  const oldEnd = oldText.length - suffix;
  const inserted = newText.slice(prefix, newText.length - suffix);
  const baseMarks = marksAtOffset(block.runs, prefix);
  const [left, rest] = splitRunsAt(block.runs, prefix);
  const [mid, right] = splitRunsAt(rest, oldEnd - prefix);

  if (tracked) {
    const deletion = markRangeAsDeleted(doc, mid, opts);
    const insertion: Run[] = inserted
      ? [{ type: 'text', text: inserted, marks: { ...baseMarks }, change: changeFor(doc, 'insert', opts) }]
      : [];
    block.runs = [...left, ...deletion.runs, ...insertion, ...right];
    // Deleted text remains in the stream, so offsets of following text stay stable.
    const removedInserted = mid.filter((run) => run.type === 'text' && run.change?.kind === 'insert').reduce((sum, run) => sum + runTextLength(run), 0);
    const caret = prefix + deletion.textLength + inserted.length;
    if (removedInserted) adjustCommentAnchorsForReplace(doc, blockId, prefix, oldEnd - removedInserted, deletion.textLength + inserted.length);
    doc.modifiedAt = nowIso();
    return { caret, changed: true };
  }

  const deletionLength = mid.reduce((sum, run) => sum + runTextLength(run), 0);
  const keepMarks = marksAtOffset(mid.length ? mid : left, 0);
  const insertion: Run[] = inserted ? [{ type: 'text', text: inserted, marks: { ...keepMarks } }] : [];
  block.runs = [...left, ...insertion, ...right];
  if (deletionLength || inserted.length) {
    adjustCommentAnchorsForReplace(doc, blockId, prefix, prefix + deletionLength, inserted.length);
  }
  doc.modifiedAt = nowIso();
  return { caret: prefix + inserted.length, changed: true };
}

export function replaceRange(doc: HiDocument, blockId: string, start: number, end: number, text: string, opts: EditOptions = {}): void {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const oldText = runsPlainText(block.runs, true);
  const from = Math.max(0, Math.min(oldText.length, start));
  const to = Math.max(from, Math.min(oldText.length, end));
  const newText = oldText.slice(0, from) + text + oldText.slice(to);
  applyTextToBlock(doc, blockId, newText, opts);
}

export function insertTextAt(doc: HiDocument, blockId: string, offset: number, text: string, opts: EditOptions = {}): void {
  replaceRange(doc, blockId, offset, offset, text, opts);
}

export function deleteRange(doc: HiDocument, blockId: string, start: number, end: number, opts: EditOptions = {}): void {
  replaceRange(doc, blockId, start, end, '', opts);
}

export function applyMarkToRange(
  doc: HiDocument,
  blockId: string,
  start: number,
  end: number,
  patch: Partial<RunMarks>,
  opts: EditOptions = {},
): void {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  if (end <= start) return;
  const tracked = opts.tracked ?? doc.settings.trackChanges;
  const [left, rest] = splitRunsAt(block.runs, start);
  const [mid, right] = splitRunsAt(rest, end - start);
  const updated = mid.map((run) => {
    if (!runSupportsText(run)) return run;
    const previous = { ...(run.marks || {}) };
    const next: RunMarks = { ...previous };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete (next as Record<string, unknown>)[key];
      else (next as Record<string, unknown>)[key] = value;
    }
    if (tracked && run.type === 'text' && !run.change) {
      const change: ChangeInfo = {
        ...changeFor(doc, 'format', opts, previous),
      };
      return { ...run, marks: next, change };
    }
    return { ...run, marks: next };
  });
  block.runs = [...left, ...updated, ...right];
  doc.modifiedAt = nowIso();
}

export function clearFormattingAtRange(doc: HiDocument, blockId: string, start?: number, end?: number, opts: EditOptions = {}): void {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const text = runsPlainText(block.runs, true);
  const from = start ?? 0;
  const to = end ?? text.length;
  const [left, rest] = splitRunsAt(block.runs, from);
  const [mid, right] = splitRunsAt(rest, to - from);
  const cleared = mid.map((run) => (runSupportsText(run) ? { ...run, marks: {} } : run));
  block.runs = [...left, ...cleared, ...right];
  doc.modifiedAt = nowIso();
  void opts;
}

export function setAlignment(doc: HiDocument, blockId: string, alignment: Alignment | undefined): void {
  const block = getParagraph(doc, blockId);
  if (!block) return;
  if (alignment) block.alignment = alignment;
  else delete block.alignment;
}

export function applyList(doc: HiDocument, blockId: string, kind: 'ordered' | 'unordered' | null, level = 0, style?: ListNumberStyle): void {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  if (!kind) {
    delete block.list;
    return;
  }
  block.list = {
    kind,
    level: Math.max(0, Math.min(5, level)),
    style: style || (kind === 'ordered' ? 'decimal' : 'bullet'),
  };
  if (!block.style || block.style === 'Normal') block.style = 'ListParagraph';
}

export function setListLevel(doc: HiDocument, blockId: string, level: number): void {
  const block = getParagraph(doc, blockId);
  if (!block || !block.list) return;
  block.list.level = Math.max(0, Math.min(5, level));
}

export function splitParagraphBlock(doc: HiDocument, blockId: string, offset: number, opts: EditOptions = {}): ParagraphBlock | null {
  const block = getParagraph(doc, blockId);
  if (!block) return null;
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = left;
  const next = createParagraph(doc, right, {
    style: block.style,
    alignment: block.alignment,
    list: block.list ? { ...block.list } : undefined,
    indentLeft: block.indentLeft,
  });
  const index = blockIndex(doc, blockId);
  doc.blocks.splice(index + 1, 0, next);
  doc.modifiedAt = nowIso();
  void opts;
  return next;
}

/* ------------------------------- comments -------------------------------- */

export function addComment(
  doc: HiDocument,
  input: { blockId: string; start: number; end: number; text: string; author?: string; date?: string },
): DocComment {
  const block = getParagraph(doc, input.blockId);
  if (!block) throw new Error(`Paragraph not found: ${input.blockId}`);
  const text = runsPlainText(block.runs, false);
  const start = Math.max(0, Math.min(text.length, input.start));
  const end = Math.max(start, Math.min(text.length, input.end));
  if (end <= start) throw new Error('Select text before adding a comment.');
  if (!input.text.trim()) throw new Error('Comment text is required.');
  const comment: DocComment = {
    id: newId(doc, 'c'),
    author: input.author || doc.author || 'Author',
    date: input.date || nowIso(),
    text: input.text.trim(),
    blockId: input.blockId,
    start,
    end,
    quote: text.slice(start, end),
    resolved: false,
  };
  doc.comments.push(comment);
  doc.modifiedAt = nowIso();
  return comment;
}

export function replyToComment(doc: HiDocument, parentId: string, text: string, author?: string, date?: string): DocComment {
  const parent = doc.comments.find((comment) => comment.id === parentId);
  if (!parent) throw new Error(`Comment not found: ${parentId}`);
  const root = parent.parentId ? doc.comments.find((comment) => comment.id === parent.parentId) || parent : parent;
  if (!text.trim()) throw new Error('Reply text is required.');
  const reply: DocComment = {
    id: newId(doc, 'c'),
    author: author || doc.author || 'Author',
    date: date || nowIso(),
    text: text.trim(),
    blockId: root.blockId,
    start: root.start,
    end: root.end,
    quote: root.quote,
    parentId: root.id,
    resolved: false,
  };
  doc.comments.push(reply);
  doc.modifiedAt = nowIso();
  return reply;
}

export function setCommentResolved(doc: HiDocument, id: string, resolved: boolean): void {
  const root = doc.comments.find((comment) => comment.id === id && !comment.parentId);
  if (root) root.resolved = resolved;
}

export function deleteComment(doc: HiDocument, id: string): void {
  doc.comments = doc.comments.filter((comment) => comment.id !== id && comment.parentId !== id);
}

export function commentReplies(doc: HiDocument, rootId: string): DocComment[] {
  return doc.comments.filter((comment) => comment.parentId === rootId);
}

/* ------------------------------- revisions -------------------------------- */

export interface RevisionSummary {
  id: string;
  kind: ChangeInfo['kind'];
  author: string;
  date: string;
  blockId: string;
  text: string;
}

function runChangeOf(run: Run): ChangeInfo | undefined {
  return run.type === 'text' ? run.change : undefined;
}

export function listRevisions(doc: HiDocument): RevisionSummary[] {
  const out: RevisionSummary[] = [];
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') {
      for (const run of block.runs) {
        const change = runChangeOf(run);
        if (runSupportsText(run) && change) {
          out.push({
            id: change.id,
            kind: change.kind,
            author: change.author,
            date: change.date,
            blockId: block.id,
            text: run.text,
          });
        }
      }
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          for (const run of cell.runs) {
            const change = runChangeOf(run);
            if (runSupportsText(run) && change) {
              out.push({
                id: change.id,
                kind: change.kind,
                author: change.author,
                date: change.date,
                blockId: block.id,
                text: run.text,
              });
            }
          }
        }
      }
    }
  }
  return out;
}

function resolveRunsRevision(runs: Run[], id: string, accept: boolean): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const change = runChangeOf(run);
    if (!runSupportsText(run) || !change || change.id !== id) {
      out.push(run);
      continue;
    }
    if (change.kind === 'insert') {
      if (accept) {
        const next = { ...run } as Run & { change?: ChangeInfo };
        delete next.change;
        out.push(next);
      }
      continue;
    }
    if (change.kind === 'delete') {
      if (accept) continue;
      const next = { ...run } as Run & { change?: ChangeInfo };
      delete next.change;
      out.push(next);
      continue;
    }
    if (change.kind === 'format') {
      if (accept) {
        const next = { ...run } as Run & { change?: ChangeInfo };
        delete next.change;
        out.push(next);
      } else {
        const next = { ...run, marks: change.previousMarks ? { ...change.previousMarks } : undefined } as Run & {
          change?: ChangeInfo;
        };
        delete next.change;
        out.push(next);
      }
      continue;
    }
    // 'move' is treated like an insertion on accept and removed on reject.
    if (accept) {
      const next = { ...run } as Run & { change?: ChangeInfo };
      delete next.change;
      out.push(next);
    }
  }
  return out;
}

export function acceptRevision(doc: HiDocument, id: string): void {
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') block.runs = resolveRunsRevision(block.runs, id, true);
    else if (block.type === 'table') {
      for (const row of block.rows) for (const cell of row.cells) cell.runs = resolveRunsRevision(cell.runs, id, true);
    }
  }
  doc.modifiedAt = nowIso();
}

export function rejectRevision(doc: HiDocument, id: string): void {
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') block.runs = resolveRunsRevision(block.runs, id, false);
    else if (block.type === 'table') {
      for (const row of block.rows) for (const cell of row.cells) cell.runs = resolveRunsRevision(cell.runs, id, false);
    }
  }
  doc.modifiedAt = nowIso();
}

export function acceptAllRevisions(doc: HiDocument): number {
  const ids = [...new Set(listRevisions(doc).map((revision) => revision.id))];
  for (const id of ids) acceptRevision(doc, id);
  return ids.length;
}

export function rejectAllRevisions(doc: HiDocument): number {
  const ids = [...new Set(listRevisions(doc).map((revision) => revision.id))];
  for (const id of ids) rejectRevision(doc, id);
  return ids.length;
}

/** Compare a base version and a revised version; return a copy of revised with tracked differences. */
export function compareDocuments(base: HiDocument, revised: HiDocument, actor = 'HI Compare', date = nowIso()): HiDocument {
  const result = cloneDocument(revised);
  const baseBlocks = base.blocks.filter((block): block is ParagraphBlock => block.type === 'paragraph');
  const revisedParagraphs = result.blocks.filter((block): block is ParagraphBlock => block.type === 'paragraph');
  const count = Math.max(baseBlocks.length, revisedParagraphs.length);
  for (let i = 0; i < count; i += 1) {
    const oldBlock = baseBlocks[i];
    const newBlock = revisedParagraphs[i];
    if (!oldBlock && newBlock) {
      for (const run of newBlock.runs) {
        if (run.type === 'text') run.change = changeFor(result, 'insert', { actor, date });
      }
      continue;
    }
    if (oldBlock && !newBlock) {
      const deleted = createParagraph(
        result,
        [
          {
            type: 'text',
            text: runsPlainText(oldBlock.runs, true),
            marks: { ...(resolveStyle(base, oldBlock.style).marks || {}) },
            change: changeFor(result, 'delete', { actor, date }),
          },
        ],
        { style: oldBlock.style },
      );
      result.blocks.push(deleted);
      continue;
    }
    if (!oldBlock || !newBlock) continue;
    const oldText = runsPlainText(oldBlock.runs, true);
    const newText = runsPlainText(newBlock.runs, true);
    if (oldText === newText) continue;
    let prefix = 0;
    const maxPrefix = Math.min(oldText.length, newText.length);
    while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix += 1;
    let suffix = 0;
    const maxSuffix = Math.min(oldText.length - prefix, newText.length - prefix);
    while (suffix < maxSuffix && oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix += 1;
    const oldMid = oldText.slice(prefix, oldText.length - suffix);
    const newMid = newText.slice(prefix, newText.length - suffix);
    const marks = { ...(resolveStyle(result, newBlock.style).marks || {}) };
    const runs: Run[] = [];
    if (prefix > 0) runs.push({ type: 'text', text: oldText.slice(0, prefix), marks: { ...marks } });
    if (oldMid) runs.push({ type: 'text', text: oldMid, marks: { ...marks }, change: changeFor(result, 'delete', { actor, date }) });
    if (newMid) runs.push({ type: 'text', text: newMid, marks: { ...marks }, change: changeFor(result, 'insert', { actor, date }) });
    if (suffix > 0) runs.push({ type: 'text', text: oldText.slice(oldText.length - suffix), marks: { ...marks } });
    newBlock.runs = runs;
  }
  return result;
}

/* --------------------------------- tables -------------------------------- */

export function createCell(runs: Run[] = []): TableCell {
  return { runs };
}

export function cellText(cell: TableCell | undefined, includeDeleted = false): string {
  return cell ? runsPlainText(cell.runs, includeDeleted) : '';
}

export function tableColumnCount(table: TableBlock): number {
  return table.rows.reduce((max, row) => Math.max(max, row.cells.reduce((sum, cell) => sum + (cell.colSpan || 1), 0)), 0);
}

/** Map visual row/column coordinates to the cell that covers them (respecting merges). */
export function tableVisualGrid(table: TableBlock): Array<Array<TableCell | undefined>> {
  const grid: Array<Array<TableCell | undefined>> = table.rows.map(() => []);
  for (let r = 0; r < table.rows.length; r += 1) {
    let c = 0;
    for (const cell of table.rows[r].cells) {
      while (grid[r][c]) c += 1;
      const colSpan = Math.max(1, cell.colSpan || 1);
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      for (let dr = 0; dr < rowSpan && r + dr < table.rows.length; dr += 1) {
        for (let dc = 0; dc < colSpan; dc += 1) {
          if (!grid[r + dr][c + dc]) grid[r + dr][c + dc] = cell;
        }
      }
      c += colSpan;
    }
  }
  return grid;
}

export function getTableCell(table: TableBlock, row: number, col: number): TableCell | undefined {
  return tableVisualGrid(table)[row]?.[col];
}

export function insertTable(
  doc: HiDocument,
  rows: number,
  cols: number,
  opts: { afterBlockId?: string; headerRow?: boolean; caption?: string } = {},
): TableBlock {
  const rowCount = Math.max(1, Math.floor(rows));
  const colCount = Math.max(1, Math.floor(cols));
  const table: TableBlock = {
    id: newId(doc, 't'),
    type: 'table',
    rows: Array.from({ length: rowCount }, (_, r) => ({
      cells: Array.from({ length: colCount }, () => createCell()),
      header: opts.headerRow && r === 0 ? true : undefined,
    })),
    headerRepeat: opts.headerRow || undefined,
    caption: opts.caption,
  };
  if (opts.afterBlockId) {
    const index = blockIndex(doc, opts.afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, table);
    else doc.blocks.push(table);
  } else {
    doc.blocks.push(table);
  }
  doc.modifiedAt = nowIso();
  return table;
}

export function addTableRow(table: TableBlock, at?: number): TableRow {
  const cols = Math.max(1, tableColumnCount(table));
  const row: TableRow = { cells: Array.from({ length: cols }, () => createCell()) };
  if (at === undefined || at < 0 || at >= table.rows.length) table.rows.push(row);
  else table.rows.splice(at, 0, row);
  return row;
}

export function deleteTableRow(table: TableBlock, row: number): void {
  if (table.rows.length <= 1) return;
  table.rows.splice(row, 1);
}

export function addTableColumn(table: TableBlock, at?: number): void {
  for (const row of table.rows) {
    const cell = createCell();
    if (at === undefined || at < 0 || at >= row.cells.length) row.cells.push(cell);
    else row.cells.splice(at, 0, cell);
  }
}

export function deleteTableColumn(table: TableBlock, col: number): void {
  const grid = tableVisualGrid(table);
  if ((grid[0]?.length || 0) <= 1) return;
  for (let r = 0; r < table.rows.length; r += 1) {
    const cell = grid[r]?.[col];
    if (!cell) continue;
    if ((cell.colSpan || 1) > 1) {
      cell.colSpan = (cell.colSpan || 1) - 1;
      continue;
    }
    const row = table.rows[r];
    const index = row.cells.indexOf(cell);
    if (index >= 0) row.cells.splice(index, 1);
  }
  table.rows = table.rows.filter((row) => row.cells.length > 0);
  if (!table.rows.length) table.rows.push({ cells: [createCell()] });
}

export function mergeTableCells(table: TableBlock, r1: number, c1: number, r2: number, c2: number): void {
  const top = Math.min(r1, r2);
  const bottom = Math.max(r1, r2);
  const left = Math.min(c1, c2);
  const right = Math.max(c1, c2);
  if (top === bottom && left === right) return;
  const grid = tableVisualGrid(table);
  const origin = grid[top]?.[left];
  if (!origin) return;
  const covered = new Set<TableCell>();
  for (let r = top; r <= bottom; r += 1) {
    for (let c = left; c <= right; c += 1) {
      const cell = grid[r]?.[c];
      if (!cell) continue;
      covered.add(cell);
      if (cell.colSpan && cell.colSpan > 1 && cell !== origin) {
        // Refuse to split an existing horizontal merge; keep origin valid.
        return;
      }
      if (cell.rowSpan && cell.rowSpan > 1 && cell !== origin) {
        return;
      }
    }
  }
  const parts: string[] = [];
  for (const cell of covered) {
    const text = cellText(cell, true);
    if (text) parts.push(text);
  }
  origin.runs = parts.length ? [{ type: 'text', text: parts.join(' ') }] : [];
  origin.colSpan = right - left + 1;
  origin.rowSpan = bottom - top + 1;
  for (const cell of covered) {
    if (cell === origin) continue;
    for (const row of table.rows) {
      const index = row.cells.indexOf(cell);
      if (index >= 0) row.cells.splice(index, 1);
    }
  }
  table.rows = table.rows.filter((row) => row.cells.length > 0);
}

export function splitTableCell(table: TableBlock, row: number, col: number): void {
  const cell = getTableCell(table, row, col);
  if (!cell) return;
  const colSpan = cell.colSpan || 1;
  const rowSpan = cell.rowSpan || 1;
  if (colSpan === 1 && rowSpan === 1) return;
  cell.colSpan = 1;
  cell.rowSpan = 1;
  const originRow = table.rows[row];
  const originIndex = originRow.cells.indexOf(cell);
  if (originIndex >= 0 && colSpan > 1) {
    originRow.cells.splice(originIndex + 1, 0, ...Array.from({ length: colSpan - 1 }, () => createCell()));
  }
  for (let dr = 1; dr < rowSpan; dr += 1) {
    const target = table.rows[row + dr];
    if (!target) continue;
    const blank = Array.from({ length: colSpan }, () => createCell());
    const grid = tableVisualGrid({ ...table, rows: [target] } as TableBlock);
    void grid;
    let visual = 0;
    let insertAt = target.cells.length;
    for (let i = 0; i < target.cells.length; i += 1) {
      if (visual >= col) {
        insertAt = i;
        break;
      }
      visual += target.cells[i].colSpan || 1;
    }
    target.cells.splice(insertAt, 0, ...blank);
  }
}

export function setCellShading(cell: TableCell, color: string | undefined): void {
  if (color) cell.shading = color;
  else delete cell.shading;
}

export function setCellBorder(cell: TableCell, side: 'top' | 'bottom' | 'left' | 'right', border: CellBorder | undefined): void {
  if (!border) {
    if (cell.borders) delete cell.borders[side];
    return;
  }
  cell.borders = { ...(cell.borders || {}), [side]: { ...border } };
}

export function setCellAlignment(cell: TableCell, align: Alignment, vertical?: 'top' | 'middle' | 'bottom'): void {
  cell.align = align;
  if (vertical) cell.verticalAlign = vertical;
}

export function setColumnWidth(table: TableBlock, col: number, widthPx: number): void {
  if (!table.widths) table.widths = Array.from({ length: tableColumnCount(table) }, () => 120);
  if (col >= 0 && col < table.widths.length) table.widths[col] = Math.max(24, widthPx);
}

export function sortTable(table: TableBlock, col: number, direction: 'asc' | 'desc' = 'asc'): void {
  const grid = tableVisualGrid(table);
  const headerCount = table.rows[0]?.header || table.headerRepeat ? 1 : 0;
  const entries = table.rows.map((row, index) => ({ row, index, key: cellText(grid[index]?.[col], false).trim() }));
  const header = entries.slice(0, headerCount);
  const body = entries.slice(headerCount);
  body.sort((a, b) => {
    const an = Number(a.key);
    const bn = Number(b.key);
    let cmp: number;
    if (a.key !== '' && b.key !== '' && Number.isFinite(an) && Number.isFinite(bn)) cmp = an - bn;
    else cmp = a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' });
    if (cmp === 0) cmp = a.index - b.index;
    return direction === 'asc' ? cmp : -cmp;
  });
  table.rows = [...header, ...body].map((entry) => entry.row);
}

function parseCellRef(token: string): { row: number; col: number } | null {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(token.trim());
  if (!match) return null;
  let col = 0;
  for (const ch of match[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  const row = Number(match[2]) - 1;
  if (row < 0 || col < 1) return null;
  return { row, col: col - 1 };
}

function tableNumericValue(table: TableBlock, row: number, col: number): number | null {
  const value = cellText(getTableCell(table, row, col), false).trim();
  if (value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function evaluateTableFormula(table: TableBlock, formula: string): string {
  const expression = formula.trim().replace(/^=/, '');
  const call = /^([A-Za-z]+)\((.*)\)$/.exec(expression);
  if (!call) {
    // Plain cell reference or arithmetic is not supported; report an honest error.
    const ref = parseCellRef(expression);
    if (ref) return cellText(getTableCell(table, ref.row, ref.col), false) || '0';
    if (/^[-+0-9.,\s]+$/.test(expression) && expression !== '') {
      try {
        if (/^[0-9+\-*/().\s]+$/.test(expression)) {
          const value = Function(`"use strict"; return (${expression});`)() as number;
          if (Number.isFinite(value)) return String(Math.round(value * 1e10) / 1e10);
        }
      } catch {
        /* fallthrough */
      }
    }
    return '#ERROR!';
  }
  const fn = call[1].toUpperCase();
  const args = call[2].split(',').map((arg) => arg.trim()).filter(Boolean);
  const values: number[] = [];
  for (const arg of args) {
    const rangeMatch = /^(\$?[A-Za-z]{1,3}\$?\d+)\s*:\s*(\$?[A-Za-z]{1,3}\$?\d+)$/.exec(arg);
    if (rangeMatch) {
      const start = parseCellRef(rangeMatch[1]);
      const end = parseCellRef(rangeMatch[2]);
      if (!start || !end) return '#REF!';
      for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r += 1) {
        for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c += 1) {
          const num = tableNumericValue(table, r, c);
          if (num !== null) values.push(num);
        }
      }
    } else {
      const ref = parseCellRef(arg);
      if (ref) {
        const num = tableNumericValue(table, ref.row, ref.col);
        if (num !== null) values.push(num);
      } else {
        const num = Number(arg);
        if (Number.isFinite(num)) values.push(num);
      }
    }
  }
  let result: number;
  switch (fn) {
    case 'SUM':
      result = values.reduce((a, b) => a + b, 0);
      break;
    case 'AVERAGE':
      if (!values.length) return '#DIV/0!';
      result = values.reduce((a, b) => a + b, 0) / values.length;
      break;
    case 'COUNT':
      result = values.length;
      break;
    case 'PRODUCT':
      result = values.length ? values.reduce((a, b) => a * b, 1) : 0;
      break;
    case 'MIN':
      result = values.length ? Math.min(...values) : 0;
      break;
    case 'MAX':
      result = values.length ? Math.max(...values) : 0;
      break;
    default:
      return '#NAME?';
  }
  return String(Math.round(result * 1e10) / 1e10);
}

export function updateTableFormulas(table: TableBlock): void {
  const grid = tableVisualGrid(table);
  const seen = new Set<TableCell>();
  for (const row of grid) {
    for (const cell of row) {
      if (!cell || seen.has(cell)) continue;
      seen.add(cell);
      if (cell.formula) {
        const result = evaluateTableFormula(table, cell.formula);
        const marks = marksAtOffset(cell.runs, 0);
        cell.runs = [{ type: 'text', text: result, marks: Object.keys(marks).length ? marks : undefined }];
      }
    }
  }
}

export function tableToText(table: TableBlock): string {
  return table.rows.map((row) => row.cells.map((cell) => cellText(cell, false)).join('\t')).join('\n');
}

export function textToTable(text: string): TableBlock {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((line, index, all) => line.length > 0 || index < all.length - 1);
  const rows = lines.map((line) => line.split(/\t|,|;/).map((part) => part.trim()));
  const cols = Math.max(1, ...rows.map((row) => row.length));
  return {
    id: 'pending',
    type: 'table',
    rows: (rows.length ? rows : [['']]).map((row) => ({
      cells: Array.from({ length: cols }, (_, c) => createCell(row[c] ? [{ type: 'text', text: row[c] }] : [])),
    })),
  };
}

/* --------------------------- images and objects --------------------------- */

export function nextCaptionNumber(doc: HiDocument, kind: 'figure' | 'table'): number {
  if (kind === 'figure') {
    return doc.blocks.reduce((max, block) => (block.type === 'image' && block.caption ? Math.max(max, block.captionNumber || 0) : max), 0) + 1;
  }
  return doc.blocks.reduce((max, block) => (block.type === 'table' && block.caption ? Math.max(max, block.captionNumber || 0) : max), 0) + 1;
}

export function insertImage(
  doc: HiDocument,
  input: { dataUrl: string; fileName?: string; alt?: string; widthPx?: number; heightPx?: number; wrap?: WrapKind; caption?: string; afterBlockId?: string },
): ImageBlock {
  if (!/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(input.dataUrl)) {
    throw new Error('Images must be PNG, JPEG, GIF or WebP data.');
  }
  const image: ImageBlock = {
    id: newId(doc, 'img'),
    type: 'image',
    dataUrl: input.dataUrl,
    fileName: input.fileName,
    alt: input.alt,
    widthPx: input.widthPx || 420,
    heightPx: input.heightPx || 280,
    lockAspect: true,
    wrap: input.wrap || 'inline',
    caption: input.caption,
    captionNumber: input.caption ? nextCaptionNumber(doc, 'figure') : undefined,
  };
  if (input.afterBlockId) {
    const index = blockIndex(doc, input.afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, image);
    else doc.blocks.push(image);
  } else {
    doc.blocks.push(image);
  }
  doc.modifiedAt = nowIso();
  return image;
}

export function insertShape(
  doc: HiDocument,
  input: { shape: ShapeKind; text?: string; widthPx?: number; heightPx?: number; afterBlockId?: string; fill?: string },
): ShapeBlock {
  const shape: ShapeBlock = {
    id: newId(doc, 'sh'),
    type: 'shape',
    shape: input.shape,
    text: input.text || '',
    widthPx: input.widthPx || 220,
    heightPx: input.heightPx || 90,
    fill: input.fill,
    stroke: '444444',
  };
  if (input.afterBlockId) {
    const index = blockIndex(doc, input.afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, shape);
    else doc.blocks.push(shape);
  } else {
    doc.blocks.push(shape);
  }
  doc.modifiedAt = nowIso();
  return shape;
}

export function groupShapes(doc: HiDocument, ids: string[]): string {
  const groupId = newId(doc, 'grp');
  for (const id of ids) {
    const block = getBlock(doc, id);
    if (block && block.type === 'shape') block.groupId = groupId;
  }
  return groupId;
}

export function ungroupShapes(doc: HiDocument, groupId: string): void {
  for (const block of doc.blocks) if (block.type === 'shape' && block.groupId === groupId) delete block.groupId;
}

/* ---------------------- notes, bookmarks, links, fields -------------------- */

export function insertNote(doc: HiDocument, blockId: string, offset: number, kind: 'footnote' | 'endnote'): Note {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const note: Note = { id: newId(doc, kind === 'footnote' ? 'fn' : 'en'), runs: [{ type: 'text', text: '' }] };
  if (kind === 'footnote') doc.footnotes.push(note);
  else doc.endnotes.push(note);
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, { type: 'note', noteKind: kind, noteId: note.id }, ...right];
  doc.modifiedAt = nowIso();
  return note;
}

export function getNote(doc: HiDocument, kind: 'footnote' | 'endnote', id: string): Note | undefined {
  return (kind === 'footnote' ? doc.footnotes : doc.endnotes).find((note) => note.id === id);
}

export function noteReferenceOrder(doc: HiDocument, kind: 'footnote' | 'endnote'): string[] {
  const order: string[] = [];
  const visitRuns = (runs: Run[]) => {
    for (const run of runs) {
      if (run.type === 'note' && run.noteKind === kind && !order.includes(run.noteId)) order.push(run.noteId);
    }
  };
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') visitRuns(block.runs);
    else if (block.type === 'table') for (const row of block.rows) for (const cell of row.cells) visitRuns(cell.runs);
  }
  return order;
}

export function noteNumber(doc: HiDocument, kind: 'footnote' | 'endnote', id: string): number {
  const order = noteReferenceOrder(doc, kind);
  const index = order.indexOf(id);
  const start = kind === 'footnote' ? doc.noteSettings.startFootnote : doc.noteSettings.startEndnote;
  return index < 0 ? start : start + index;
}

export function addBookmarkAt(doc: HiDocument, blockId: string, offset: number, name: string): string {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const clean = name.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(clean)) throw new Error('Bookmark names must start with a letter and use letters, numbers or underscore.');
  if (doc.blocks.some((b) => b.type === 'paragraph' && b.runs.some((run) => run.type === 'bookmark' && run.name === clean))) {
    throw new Error(`Bookmark already exists: ${clean}`);
  }
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, { type: 'bookmark', name: clean }, ...right];
  doc.modifiedAt = nowIso();
  return clean;
}

export interface BookmarkLocation {
  name: string;
  blockId: string;
  offset: number;
}

export function findBookmark(doc: HiDocument, name: string): BookmarkLocation | null {
  for (const block of doc.blocks) {
    if (block.type !== 'paragraph') continue;
    let offset = 0;
    for (const run of block.runs) {
      if (run.type === 'bookmark' && run.name === name) return { name, blockId: block.id, offset };
      offset += runTextLength(run);
    }
  }
  return null;
}

export function listBookmarks(doc: HiDocument): BookmarkLocation[] {
  const out: BookmarkLocation[] = [];
  for (const block of doc.blocks) {
    if (block.type !== 'paragraph') continue;
    let offset = 0;
    for (const run of block.runs) {
      if (run.type === 'bookmark') out.push({ name: run.name, blockId: block.id, offset });
      offset += runTextLength(run);
    }
  }
  return out;
}

export function insertHyperlink(
  doc: HiDocument,
  blockId: string,
  offset: number,
  text: string,
  target: { url?: string; bookmark?: string },
): HyperlinkRun {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const label = text.trim() || target.url || target.bookmark || 'Link';
  if (target.url && !/^(https?:|mailto:)/i.test(target.url)) {
    throw new Error('Hyperlinks must use http:, https: or mailto:.\n');
  }
  const run: HyperlinkRun = {
    type: 'hyperlink',
    text: label,
    url: target.url,
    bookmark: target.bookmark,
    marks: { style: 'HyperlinkChar' },
  };
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, run, ...right];
  doc.modifiedAt = nowIso();
  return run;
}

export function insertField(doc: HiDocument, blockId: string, offset: number, kind: FieldKind, seqName?: string): FieldRun {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const run: FieldRun = { type: 'field', kind, text: '', seqName };
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, run, ...right];
  doc.modifiedAt = nowIso();
  updateFields(doc);
  return run;
}

export function insertCrossReference(
  doc: HiDocument,
  blockId: string,
  offset: number,
  targetKind: XrefTargetKind,
  targetKey: string,
  format: 'text' | 'number' | 'page',
): XrefRun {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  const run: XrefRun = { type: 'xref', targetKind, targetKey, format, text: '' };
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, run, ...right];
  doc.modifiedAt = nowIso();
  updateFields(doc);
  return run;
}

export function insertIndexMark(doc: HiDocument, blockId: string, offset: number, term: string, subterm?: string): IndexMarkRun {
  const block = getParagraph(doc, blockId);
  if (!block) throw new Error(`Paragraph not found: ${blockId}`);
  if (!term.trim()) throw new Error('Index entry term is required.');
  const run: IndexMarkRun = { type: 'indexMark', term: term.trim(), subterm: subterm?.trim() || undefined };
  const [left, right] = splitRunsAt(block.runs, offset);
  block.runs = [...left, run, ...right];
  doc.modifiedAt = nowIso();
  return run;
}

export function insertPageBreak(doc: HiDocument, afterBlockId?: string): PageBreakBlock {
  const block: PageBreakBlock = { id: newId(doc, 'pb'), type: 'pageBreak' };
  if (afterBlockId) {
    const index = blockIndex(doc, afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, block);
    else doc.blocks.push(block);
  } else {
    doc.blocks.push(block);
  }
  doc.modifiedAt = nowIso();
  return block;
}

export function insertToc(doc: HiDocument, afterBlockId?: string, levels = 3): TocBlock {
  const block: TocBlock = { id: newId(doc, 'toc'), type: 'toc', title: 'Table of Contents', levels: Math.max(1, Math.min(9, levels)), entries: [] };
  if (afterBlockId) {
    const index = blockIndex(doc, afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, block);
    else doc.blocks.unshift(block);
  } else {
    doc.blocks.unshift(block);
  }
  doc.modifiedAt = nowIso();
  updateFields(doc);
  return block;
}

export function insertIndex(doc: HiDocument, afterBlockId?: string): IndexBlock {
  const block: IndexBlock = { id: newId(doc, 'idxn'), type: 'index', title: 'Index', entries: [] };
  if (afterBlockId) {
    const index = blockIndex(doc, afterBlockId);
    if (index >= 0) doc.blocks.splice(index + 1, 0, block);
    else doc.blocks.push(block);
  } else {
    doc.blocks.push(block);
  }
  doc.modifiedAt = nowIso();
  updateFields(doc);
  return block;
}

/* --------------------------- pagination and fields ------------------------- */

export function estimatePages(doc: HiDocument): { totalPages: number; pageByBlock: Record<string, number> } {
  const layout = doc.layout;
  const pageW = layout.orientation === 'landscape' ? layout.pageHeightMm : layout.pageWidthMm;
  const pageH = layout.orientation === 'landscape' ? layout.pageWidthMm : layout.pageHeightMm;
  const usableWidth = Math.max(20, pageW - layout.margins.left - layout.margins.right - layout.margins.gutter);
  const columns = Math.max(1, layout.columns);
  const colWidth = Math.max(15, (usableWidth - (columns - 1) * layout.columnGutterMm) / columns);
  const headerReserve = layout.header || layout.firstPageHeader ? 6 : 0;
  const footerReserve = layout.footer || layout.firstPageFooter ? 6 : 0;
  const usableHeight = Math.max(40, pageH - layout.margins.top - layout.margins.bottom - headerReserve - footerReserve);
  const ptToMm = 0.352778;
  const twipsToMm = 0.017639;
  const pxToMm = 25.4 / 96;

  let page = 1;
  let y = 0;
  const pageByBlock: Record<string, number> = {};

  const place = (id: string, height: number) => {
    if (y > 0 && y + height > usableHeight + 0.01) {
      page += 1;
      y = 0;
    }
    pageByBlock[id] = page;
    y += height;
    if (y > usableHeight) y = usableHeight;
  };

  for (const block of doc.blocks) {
    if (block.type === 'pageBreak') {
      page += 1;
      y = 0;
      pageByBlock[block.id] = page;
      continue;
    }
    if (block.type === 'paragraph') {
      const style = resolveStyle(doc, block.style);
      const fontSize = style.marks?.sizePt || 11;
      const spacing = block.lineSpacing ?? style.lineSpacing ?? 1.15;
      const lineHeight = fontSize * 1.3 * spacing * ptToMm;
      const text = runsPlainText(block.runs, false);
      const charsPerLine = Math.max(12, Math.floor((colWidth * 2.83465) / (fontSize * 0.5)));
      const textWidthFactor = block.list ? 0.92 : 1;
      const lines = Math.max(1, Math.ceil(text.length / Math.max(8, charsPerLine * textWidthFactor)));
      const spaceBefore = block.spaceBefore ?? style.spaceBefore ?? 0;
      const spaceAfter = block.spaceAfter ?? style.spaceAfter ?? 0;
      const height = lines * lineHeight + (spaceBefore + spaceAfter) * twipsToMm;
      // pageBreakBefore forces a new page before this paragraph.
      if (block.pageBreakBefore && y > 0) {
        page += 1;
        y = 0;
      }
      // Count inline page-break runs — each one forces a new page at that point.
      let inlineBreaks = 0;
      for (const run of block.runs) {
        if (run.type === 'break' && run.breakKind === 'page') inlineBreaks++;
      }
      if (inlineBreaks > 0) {
        page += inlineBreaks;
        y = 0;
      }
      place(block.id, height);
      continue;
    }
    if (block.type === 'table') {
      const rowHeight = 7.5;
      const caption = block.caption ? 5.5 : 0;
      place(block.id, Math.max(1, block.rows.length) * rowHeight + caption);
      continue;
    }
    if (block.type === 'image') {
      let height = 0.6;
      if (!['behind', 'inFront'].includes(block.wrap)) {
        let widthMm = block.widthPx * pxToMm;
        let heightMm = block.heightPx * pxToMm;
        if (widthMm > colWidth) {
          const scale = colWidth / widthMm;
          widthMm *= scale;
          heightMm *= scale;
        }
        height = heightMm;
      }
      if (block.caption) height += 5.5;
      place(block.id, height);
      continue;
    }
    if (block.type === 'shape') {
      place(block.id, Math.max(0.8, block.heightPx * pxToMm));
      continue;
    }
    if (block.type === 'toc') {
      place(block.id, 8 + Math.max(1, block.entries.length) * 5.2);
      continue;
    }
    if (block.type === 'index') {
      place(block.id, 8 + Math.max(1, block.entries.length) * 5.2);
      continue;
    }
  }
  return { totalPages: Math.max(1, page), pageByBlock };
}

function headingOrdinals(doc: HiDocument): Record<string, number> {
  const map: Record<string, number> = {};
  let count = 0;
  for (const block of doc.blocks) {
    if (block.type === 'paragraph' && headingLevel(doc, block)) {
      count += 1;
      map[block.id] = count;
    }
  }
  return map;
}

function fieldTextFor(doc: HiDocument, kind: FieldKind, blockId: string, pageByBlock: Record<string, number>, totalPages: number, seqCounters: Map<string, number>, seqName?: string): string {
  switch (kind) {
    case 'page':
      return String(pageByBlock[blockId] || 1);
    case 'pages':
      return String(totalPages);
    case 'date':
      return (doc.modifiedAt || nowIso()).slice(0, 10);
    case 'author':
      return doc.author || 'Author';
    case 'filename':
      return doc.title || 'Document';
    case 'wordcount':
      return String(visibleWordCount(doc));
    case 'seq': {
      const key = seqName || 'SEQ';
      const next = (seqCounters.get(key) || 0) + 1;
      seqCounters.set(key, next);
      return String(next);
    }
    default:
      return '';
  }
}

/** Update TOC, index, captions, field codes and cross-references from current content. */

export function updateFields(doc: HiDocument): { pages: number } {
  // Caption numbers follow block order.
  let figureNumber = 0;
  let tableNumber = 0;
  for (const block of doc.blocks) {
    if (block.type === 'image') {
      if (block.caption) block.captionNumber = ++figureNumber;
      else block.captionNumber = undefined;
    } else if (block.type === 'table') {
      if (block.caption) block.captionNumber = ++tableNumber;
      else block.captionNumber = undefined;
    }
  }

  let pages = estimatePages(doc);
  for (const block of doc.blocks) {
    if (block.type === 'toc') {
      const entries: TocEntry[] = [];
      for (const candidate of doc.blocks) {
        if (candidate.type !== 'paragraph') continue;
        const level = headingLevel(doc, candidate);
        if (level !== null && level <= block.levels) {
          entries.push({
            level,
            text: runsPlainText(candidate.runs, false).trim() || 'Untitled',
            page: pages.pageByBlock[candidate.id] || 1,
            bookmark: `_Toc_${candidate.id}`,
          });
        }
      }
      block.entries = entries;
    }
    if (block.type === 'index') {
      const entries: IndexEntry[] = [];
      for (const candidate of doc.blocks) {
        if (candidate.type !== 'paragraph') continue;
        for (const run of candidate.runs) {
          if (run.type === 'indexMark') {
            entries.push({ term: run.term, subterm: run.subterm, page: pages.pageByBlock[candidate.id] || 1 });
          }
        }
      }
      entries.sort((a, b) => a.term.localeCompare(b.term) || (a.subterm || '').localeCompare(b.subterm || ''));
      block.entries = entries;
    }
  }
  // Layout pass after TOC/index growth.
  pages = estimatePages(doc);
  for (const block of doc.blocks) {
    if (block.type === 'toc') {
      for (const entry of block.entries) {
        const heading = doc.blocks.find((candidate) => `_Toc_${candidate.id}` === entry.bookmark);
        if (heading) entry.page = pages.pageByBlock[heading.id] || 1;
      }
    }
    if (block.type === 'index') {
      let i = 0;
      for (const candidate of doc.blocks) {
        if (candidate.type !== 'paragraph') continue;
        for (const run of candidate.runs) {
          if (run.type !== 'indexMark') continue;
          while (i < block.entries.length) {
            const entry = block.entries[i];
            if (entry.term === run.term && (entry.subterm || '') === (run.subterm || '')) {
              entry.page = pages.pageByBlock[candidate.id] || 1;
              i += 1;
              break;
            }
            i += 1;
            break;
          }
        }
      }
    }
  }

  // Resolve heading numbers and bookmark pages once.
  const ordinals = headingOrdinals(doc);
  const seqCounters = new Map<string, number>();
  const resolveXref = (run: XrefRun, blockId: string): string => {
    if (run.targetKind === 'heading') {
      const target = doc.blocks.find((block) => block.id === run.targetKey && block.type === 'paragraph');
      if (!target || target.type !== 'paragraph') return 'Error! Reference source not found.';
      if (run.format === 'page') return String(pages.pageByBlock[target.id] || 1);
      if (run.format === 'number') return String(ordinals[target.id] || 1);
      return runsPlainText(target.runs, false).trim() || 'Untitled';
    }
    if (run.targetKind === 'figure' || run.targetKind === 'table') {
      const target = doc.blocks.find((block) => block.id === run.targetKey);
      if (!target || (run.targetKind === 'figure' ? target.type !== 'image' : target.type !== 'table')) {
        return 'Error! Reference source not found.';
      }
      const typed = target as ImageBlock | TableBlock;
      const label = run.targetKind === 'figure' ? 'Figure' : 'Table';
      if (run.format === 'page') return String(pages.pageByBlock[target.id] || 1);
      if (run.format === 'number') return String(typed.captionNumber || 1);
      return typed.caption ? `${label} ${typed.captionNumber || 1}: ${typed.caption}` : `${label} ${typed.captionNumber || 1}`;
    }
    if (run.targetKind === 'footnote') {
      const ref = doc.blocks.find(
        (block) => block.type === 'paragraph' && block.runs.some((candidate) => candidate.type === 'note' && candidate.noteId === run.targetKey),
      );
      if (!ref) return 'Error! Reference source not found.';
      const note = doc.footnotes.find((item) => item.id === run.targetKey);
      if (run.format === 'page') return String(pages.pageByBlock[ref.id] || 1);
      if (run.format === 'number') return String(noteNumber(doc, 'footnote', run.targetKey));
      return runsPlainText(note?.runs || [], false).trim() || `Footnote ${noteNumber(doc, 'footnote', run.targetKey)}`;
    }
    const bookmark = findBookmark(doc, run.targetKey);
    if (!bookmark) return 'Error! Reference source not found.';
    const pageNumber = pages.pageByBlock[bookmark.blockId] || 1;
    if (run.format === 'page') return String(pageNumber);
    const block = getParagraph(doc, bookmark.blockId);
    const text = block ? runsPlainText(block.runs, false).trim() : bookmark.name;
    if (run.format === 'number') return String(pageNumber);
    return text || bookmark.name;
  };

  for (const block of doc.blocks) {
    const visitRuns = (runs: Run[], blockId: string) => {
      for (const run of runs) {
        if (run.type === 'field') {
          run.text = fieldTextFor(doc, run.kind, blockId, pages.pageByBlock, pages.totalPages, seqCounters, run.seqName);
        } else if (run.type === 'xref') {
          run.text = resolveXref(run, blockId);
        }
      }
    };
    if (block.type === 'paragraph') visitRuns(block.runs, block.id);
    else if (block.type === 'table') for (const row of block.rows) for (const cell of row.cells) visitRuns(cell.runs, block.id);
  }

  return { pages: pages.totalPages };
}

/* ------------------------------- word count -------------------------------- */

import { wordStatsFromText, type WordStats } from './spelling.ts';

export function visibleWordCount(doc: HiDocument): number {
  return wordStatsFromText(visibleDocumentText(doc), 1).words;
}

export function wordCount(doc: HiDocument): WordStats {
  const pages = estimatePages(doc).totalPages;
  return wordStatsFromText(visibleDocumentText(doc), pages);
}

/* -------------------------------- templates -------------------------------- */

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
}

function demoHeading(doc: HiDocument, text: string, level: number): ParagraphBlock {
  const block = createParagraph(doc, [{ type: 'text', text }], { style: `Heading${Math.max(1, Math.min(6, level))}` });
  doc.blocks.push(block);
  return block;
}

function demoParagraph(doc: HiDocument, text: string, style = 'Normal'): ParagraphBlock {
  const block = createParagraph(doc, [{ type: 'text', text }], { style });
  doc.blocks.push(block);
  return block;
}

function demoTable(doc: HiDocument, headers: string[], rows: string[][], caption?: string): TableBlock {
  const table: TableBlock = {
    id: newId(doc, 't'),
    type: 'table',
    rows: [
      { header: true, cells: headers.map((header): TableCell => ({ runs: [{ type: 'text', text: header }], shading: 'E8EFEA' })) },
      ...rows.map((row): TableRow => ({ cells: row.map((value): TableCell => ({ runs: value ? [{ type: 'text', text: value }] : [] })) })),
    ],
    headerRepeat: true,
    caption,
  };
  doc.blocks.push(table);
  return table;
}

function resetDocumentContent(doc: HiDocument): void {
  doc.blocks = [];
  doc.comments = [];
  doc.footnotes = [];
  doc.endnotes = [];
}

function buildTemplateDocument(templateId: string, author: string): HiDocument {
  const doc = createBlankDocument('Untitled', author);
  switch (templateId) {
    case 'letter': {
      doc.title = 'Letter';
      doc.layout.pageSize = 'Letter';
      doc.layout.pageWidthMm = PAGE_SIZES.Letter.width;
      doc.layout.pageHeightMm = PAGE_SIZES.Letter.height;
      resetDocumentContent(doc);
      demoParagraph(doc, '[Your name]');
      demoParagraph(doc, '[Street address]');
      demoParagraph(doc, '[City, country]');
      demoParagraph(doc, '');
      demoParagraph(doc, '[Date]');
      demoParagraph(doc, '');
      demoParagraph(doc, '[Recipient name]');
      demoParagraph(doc, '[Recipient address]');
      demoParagraph(doc, '');
      demoParagraph(doc, 'Dear [Recipient],');
      demoParagraph(doc, 'Start your letter here. Keep paragraphs short and direct.');
      demoParagraph(doc, '');
      demoParagraph(doc, 'Sincerely,');
      demoParagraph(doc, '[Your name]');
      break;
    }
    case 'report': {
      doc.title = 'Report';
      resetDocumentContent(doc);
      demoParagraph(doc, 'Report title', 'Title');
      demoParagraph(doc, 'Prepared by [Author] · [Date]', 'Subtitle');
      demoHeading(doc, 'Executive summary', 1);
      demoParagraph(doc, 'Summarise the purpose, key findings and recommended action in two or three sentences.');
      demoHeading(doc, 'Background', 1);
      demoParagraph(doc, 'Describe the context and the question this report answers.');
      demoHeading(doc, 'Findings', 1);
      demoParagraph(doc, 'Present the evidence. Use tables for structured results.');
      demoTable(doc, ['Measure', 'Value', 'Notes'], [['Sample', '12', 'Example row'], ['Result', '94%', 'Example row']], 'Sample findings table');
      demoHeading(doc, 'Recommendations', 1);
      demoParagraph(doc, 'State each recommendation and who owns it.');
      break;
    }
    case 'resume': {
      doc.title = 'Resume';
      resetDocumentContent(doc);
      demoParagraph(doc, 'Your Name', 'Title');
      demoParagraph(doc, 'email@example.com · phone · city', 'Subtitle');
      demoHeading(doc, 'Experience', 1);
      demoParagraph(doc, 'Job title — Company (2022–present)', 'Heading3');
      demoParagraph(doc, 'Describe one achievement with a measurable result.');
      demoParagraph(doc, 'Describe one responsibility and the tool or method you used.');
      demoHeading(doc, 'Education', 1);
      demoParagraph(doc, 'Degree — Institution (year)');
      demoHeading(doc, 'Skills', 1);
      demoParagraph(doc, 'Skill one, skill two, skill three');
      break;
    }
    case 'invoice': {
      doc.title = 'Invoice';
      resetDocumentContent(doc);
      doc.layout.header = 'Invoice';
      doc.layout.footer = 'Page ';
      demoParagraph(doc, 'INVOICE', 'Title');
      demoParagraph(doc, 'Invoice number: INV-0001');
      demoParagraph(doc, 'Date: [Date]');
      demoParagraph(doc, 'Bill to: [Client name]');
      demoTable(doc, ['Description', 'Qty', 'Unit price', 'Amount'], [['Service', '1', '0.00', '0.00'], ['Total', '', '', '0.00']]);
      break;
    }
    case 'meeting_minutes': {
      doc.title = 'Meeting Minutes';
      resetDocumentContent(doc);
      demoParagraph(doc, 'Meeting Minutes', 'Title');
      demoParagraph(doc, 'Date: [Date] · Time: [Time] · Chair: [Name]', 'Subtitle');
      demoHeading(doc, 'Attendees', 1);
      demoParagraph(doc, 'List attendees and apologies.');
      demoHeading(doc, 'Agenda', 1);
      const item = demoParagraph(doc, 'First agenda item', 'ListParagraph');
      item.list = { kind: 'unordered', level: 0, style: 'bullet' };
      const item2 = demoParagraph(doc, 'Second agenda item', 'ListParagraph');
      item2.list = { kind: 'unordered', level: 0, style: 'bullet' };
      demoHeading(doc, 'Decisions', 1);
      demoParagraph(doc, 'Record each decision and its owner.');
      demoHeading(doc, 'Actions', 1);
      demoTable(doc, ['Action', 'Owner', 'Due'], [['Example action', '[Name]', '[Date]']], 'Action items');
      break;
    }
    case 'project_brief': {
      doc.title = 'Project Brief';
      resetDocumentContent(doc);
      demoParagraph(doc, 'Project Brief', 'Title');
      demoParagraph(doc, 'Project: [Name] · Owner: [Name] · Date: [Date]', 'Subtitle');
      demoHeading(doc, 'Objective', 1);
      demoParagraph(doc, 'State the outcome this project must deliver.');
      demoHeading(doc, 'Scope', 1);
      demoParagraph(doc, 'List what is inside and outside the scope.');
      demoHeading(doc, 'Milestones', 1);
      demoTable(doc, ['Milestone', 'Owner', 'Date'], [['Kick-off', '[Name]', '[Date]'], ['Delivery', '[Name]', '[Date]']], 'Project milestones');
      demoHeading(doc, 'Risks', 1);
      demoParagraph(doc, 'Record each risk, its impact and its mitigation.');
      break;
    }
    case 'blank':
    default:
      doc.title = 'Untitled';
      resetDocumentContent(doc);
      demoParagraph(doc, '');
      break;
  }
  updateFields(doc);
  return doc;
}

export const BUILTIN_TEMPLATES: TemplateInfo[] = [
  { id: 'blank', name: 'Blank', description: 'Empty A4 document.', builtIn: true },
  { id: 'letter', name: 'Letter', description: 'Formal letter with sender, recipient and sign-off.', builtIn: true },
  { id: 'report', name: 'Report', description: 'Report with summary, findings table and recommendations.', builtIn: true },
  { id: 'resume', name: 'Resume', description: 'One-page resume with experience, education and skills.', builtIn: true },
  { id: 'invoice', name: 'Invoice', description: 'Invoice with line-item table and total row.', builtIn: true },
  { id: 'meeting_minutes', name: 'Meeting Minutes', description: 'Agenda, decisions and action-item table.', builtIn: true },
  { id: 'project_brief', name: 'Project Brief', description: 'Objective, scope, milestones and risks.', builtIn: true },
];

export function listBuiltinTemplates(): TemplateInfo[] {
  return BUILTIN_TEMPLATES.map((template) => ({ ...template }));
}

export function createFromTemplate(templateId: string, author = ''): HiDocument {
  return buildTemplateDocument(templateId, author);
}

export function serializeTemplate(doc: HiDocument, name: string, description = '', id?: string): DocumentTemplate {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Template name is required.');
  const templateId = id || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `template-${Date.now()}`;
  return {
    schema: 1,
    id: templateId,
    name: cleanName,
    description,
    builtIn: false,
    document: cloneDocument(doc),
  };
}

export function documentFromTemplate(template: DocumentTemplate): HiDocument {
  if (!template || template.schema !== 1 || !template.document) throw new Error('Invalid template file.');
  const doc = cloneDocument(template.document);
  doc.title = template.name;
  // A fresh copy must not keep revision history identifiers from its source.
  doc.nextId += 1;
  return doc;
}

/* -------------------------------- mail merge ------------------------------- */

export interface MergeSource {
  fields: string[];
  rows: Array<Record<string, string>>;
}

export function parseMergeCsv(text: string): MergeSource {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/\r\n/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (!nonEmpty.length) return { fields: [], rows: [] };
  const fields = nonEmpty[0].map((name) => name.trim());
  const data = nonEmpty.slice(1).map((values) => {
    const record: Record<string, string> = {};
    fields.forEach((name, index) => {
      record[name] = values[index] ?? '';
    });
    return record;
  });
  return { fields, rows: data };
}

const MERGE_FIELD_PATTERN = /\{\{\s*([A-Za-z0-9_. -]+?)\s*\}\}/g;

export function findMergeFields(doc: HiDocument): string[] {
  const found = new Set<string>();
  const visit = (runs: Run[]) => {
    for (const run of runs) {
      if (!runSupportsText(run)) continue;
      MERGE_FIELD_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = MERGE_FIELD_PATTERN.exec(run.text))) found.add(match[1]);
    }
  };
  for (const block of doc.blocks) {
    if (block.type === 'paragraph') visit(block.runs);
    else if (block.type === 'table') for (const row of block.rows) for (const cell of row.cells) visit(cell.runs);
  }
  return [...found];
}

function replaceMergeFieldsInRuns(runs: Run[], row: Record<string, string>): void {
  for (const run of runs) {
    if (!runSupportsText(run)) continue;
    MERGE_FIELD_PATTERN.lastIndex = 0;
    run.text = run.text.replace(MERGE_FIELD_PATTERN, (whole, name: string) => {
      const key = name.trim();
      if (key in row) return row[key] ?? '';
      const lower = key.toLowerCase();
      const foundKey = Object.keys(row).find((candidate) => candidate.toLowerCase() === lower);
      return foundKey !== undefined ? row[foundKey] ?? '' : whole;
    });
  }
}

export function mergeDocumentRow(doc: HiDocument, row: Record<string, string>, titleSuffix?: string): HiDocument {
  const merged = cloneDocument(doc);
  merged.blocks = merged.blocks.map((block) => {
    if (block.type === 'paragraph') {
      replaceMergeFieldsInRuns(block.runs, row);
      return block;
    }
    if (block.type === 'table') {
      for (const tableRow of block.rows) for (const cell of tableRow.cells) replaceMergeFieldsInRuns(cell.runs, row);
      return block;
    }
    if (block.type === 'image' && block.caption) {
      const temp: Run[] = [{ type: 'text', text: block.caption }];
      replaceMergeFieldsInRuns(temp, row);
      if (temp[0].type === 'text') block.caption = temp[0].text;
    }
    return block;
  });
  for (const note of [...merged.footnotes, ...merged.endnotes]) replaceMergeFieldsInRuns(note.runs, row);
  if (titleSuffix) merged.title = `${merged.title} – ${titleSuffix}`;
  return merged;
}

export function generateMergedDocuments(doc: HiDocument, csvText: string): { fields: string[]; documents: HiDocument[] } {
  const source = parseMergeCsv(csvText);
  if (!source.fields.length) throw new Error('The mail merge data source has no header row.');
  if (!source.rows.length) throw new Error('The mail merge data source has no data rows.');
  const documents = source.rows.map((row, index) => mergeDocumentRow(doc, row, String(index + 1)));
  return { fields: source.fields, documents };
}

export function insertMergeField(doc: HiDocument, blockId: string, offset: number, fieldName: string): void {
  const clean = fieldName.trim();
  if (!clean) throw new Error('Merge field name is required.');
  insertTextAt(doc, blockId, offset, `{{${clean}}}`, { tracked: false });
}
