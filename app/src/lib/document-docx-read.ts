/**
 * DOCX reader for the HI document model. Parses OOXML with JSZip and the HI
 * XML reader so styles, lists, tables, images, layout, comments, tracked
 * changes, footnotes, bookmarks and fields survive a round trip.
 */
import JSZip from 'jszip';
import {
  createBlankDocument,
  newId,
  nowIso,
  runTextLength,
  runsPlainText,
  updateFields,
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
import { parseXml, localName, childElements, descendants, firstChild, textOf, attr, type XmlElement } from './xml-lite.ts';

export interface DocxImportResult {
  doc: HiDocument;
  unsupported: string[];
}

type CommentMeta = { numericId: string; author: string; date: string; text: string; paraId?: string };

interface ImportContext {
  doc: HiDocument;
  zip: JSZip;
  rels: Map<string, string>;
  styleMap: Map<string, string>;
  numMap: Map<string, string>;
  abstracts: Map<string, Map<number, { format: string; text: string }>>;
  media: Map<string, { dataUrl: string; mime: string }>;
  commentsMeta: Map<string, CommentMeta>;
  commentsExtended: Map<string, { parentParaId?: string; done?: boolean }>;
  commentsParaIds: Map<string, string>;
  unsupported: Map<string, number>;
}

const HIGHLIGHT_HEX: Record<string, string> = {
  yellow: 'FFFF00',
  green: '00FF00',
  cyan: '00FFFF',
  magenta: 'FF00FF',
  blue: '0000FF',
  red: 'FF0000',
  darkblue: '000080',
  darkcyan: '008080',
  darkgreen: '008000',
  darkmagenta: '800080',
  darkred: '800000',
  darkyellow: '808000',
  darkgray: '808080',
  lightgray: 'C0C0C0',
  black: '000000',
  white: 'FFFFFF',
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function parseBoolToggle(node: XmlElement | undefined, defaultValue = true): boolean | undefined {
  if (!node) return undefined;
  const value = attr(node, 'val');
  if (value === undefined) return defaultValue;
  return !['0', 'false', 'off'].includes(value.toLowerCase());
}

function parseMarksFromProps(rPr: XmlElement | undefined): RunMarks {
  const marks: RunMarks = {};
  if (!rPr) return marks;
  const bold = parseBoolToggle(firstChild(rPr, 'b'));
  if (bold !== undefined) marks.bold = bold;
  const italic = parseBoolToggle(firstChild(rPr, 'i'));
  if (italic !== undefined) marks.italic = italic;
  const underlineNode = firstChild(rPr, 'u');
  if (underlineNode) {
    const value = attr(underlineNode, 'val');
    marks.underline = !value || value !== 'none' && value !== '0';
  }
  const strike = parseBoolToggle(firstChild(rPr, 'strike')) ?? parseBoolToggle(firstChild(rPr, 'dstrike'));
  if (strike !== undefined) marks.strike = strike;
  const vert = attr(firstChild(rPr, 'vertAlign'), 'val');
  if (vert === 'superscript') marks.superscript = true;
  if (vert === 'subscript') marks.subscript = true;
  const color = attr(firstChild(rPr, 'color'), 'val');
  if (color && color !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(color)) marks.color = color.toUpperCase();
  const highlight = attr(firstChild(rPr, 'highlight'), 'val');
  if (highlight && HIGHLIGHT_HEX[highlight.toLowerCase()]) marks.highlight = HIGHLIGHT_HEX[highlight.toLowerCase()];
  const shading = firstChild(rPr, 'shd');
  const fill = shading ? attr(shading, 'fill') : undefined;
  if (fill && fill !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(fill)) marks.highlight = fill.toUpperCase();
  const fonts = firstChild(rPr, 'rFonts');
  const font = fonts ? attr(fonts, 'ascii') || attr(fonts, 'hAnsi') || attr(fonts, 'cs') : undefined;
  if (font) marks.font = font;
  const size = attr(firstChild(rPr, 'sz'), 'val');
  if (size && Number.isFinite(Number(size))) marks.sizePt = Number(size) / 2;
  const style = attr(firstChild(rPr, 'rStyle'), 'val');
  if (style) marks.style = style;
  return marks;
}

function alignmentFromWord(value: string | undefined): Alignment | undefined {
  switch (value) {
    case 'center':
      return 'center';
    case 'right':
    case 'end':
      return 'right';
    case 'both':
    case 'justify':
    case 'distribute':
      return 'justify';
    case 'left':
    case 'start':
      return 'left';
    default:
      return undefined;
  }
}

function normalizePath(target: string): string {
  let value = target.replace(/\\/g, '/');
  if (value.startsWith('/')) value = value.slice(1);
  else if (!value.startsWith('word/')) {
    const parts = `word/${value}`.split('/');
    const stack: string[] = [];
    for (const part of parts) {
      if (part === '..') stack.pop();
      else if (part !== '.' && part !== '') stack.push(part);
    }
    return stack.join('/');
  }
  return value;
}

async function loadRelationships(zip: JSZip): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const file = zip.file('word/_rels/document.xml.rels');
  if (!file) return map;
  const xml = await file.async('string');
  try {
    const root = parseXml(xml);
    for (const rel of descendants(root, 'Relationship')) {
      const id = attr(rel, 'Id');
      const target = attr(rel, 'Target');
      if (id && target) map.set(id, target);
    }
  } catch {
    /* A malformed relationships file leaves external links unset. */
  }
  return map;
}

async function loadMedia(zip: JSZip): Promise<Map<string, { dataUrl: string; mime: string }>> {
  const media = new Map<string, { dataUrl: string; mime: string }>();
  for (const name of Object.keys(zip.files)) {
    if (!name.startsWith('word/media/')) continue;
    const ext = name.split('.').pop()?.toLowerCase() || '';
    const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : '';
    if (!mime) continue;
    const file = zip.file(name);
    if (!file) continue;
    const bytes = await file.async('uint8array');
    media.set(name, { dataUrl: `data:${mime};base64,${bytesToBase64(bytes)}`, mime });
  }
  return media;
}

const KNOWN_STYLE_IDS = [
  'Normal',
  'Heading1',
  'Heading2',
  'Heading3',
  'Heading4',
  'Heading5',
  'Heading6',
  'Title',
  'Subtitle',
  'Caption',
  'Quote',
  'ListParagraph',
];

function styleIdFromName(name: string): string | null {
  const lower = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const heading = /^heading ([1-6])$/.exec(lower);
  if (heading) return `Heading${heading[1]}`;
  if (lower === 'normal') return 'Normal';
  if (lower === 'title') return 'Title';
  if (lower === 'subtitle') return 'Subtitle';
  if (lower === 'caption') return 'Caption';
  if (lower === 'quote') return 'Quote';
  if (lower === 'list paragraph') return 'ListParagraph';
  return null;
}

async function loadStyles(zip: JSZip, doc: HiDocument): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const file = zip.file('word/styles.xml');
  if (!file) return map;
  const xml = await file.async('string');
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return map;
  }
  const rawStyles: Array<{
    wordId: string;
    type: string;
    name: string;
    basedOnWordId?: string;
    nextWordId?: string;
    marks: RunMarks;
    alignment?: Alignment;
    spaceBefore?: number;
    spaceAfter?: number;
    lineSpacing?: number;
    indentLeft?: number;
    outlineLevel?: number;
    isDefault?: boolean;
  }> = [];
  for (const style of childElements(root, 'style')) {
    const wordId = attr(style, 'styleId');
    if (!wordId) continue;
    const name = attr(firstChild(style, 'name'), 'val') || wordId;
    const type = attr(style, 'type') || 'paragraph';
    const basedOnWordId = attr(firstChild(style, 'basedOn'), 'val');
    const nextWordId = attr(firstChild(style, 'next'), 'val');
    const pPr = firstChild(style, 'pPr');
    const rPr = firstChild(style, 'rPr');
    const spacing = pPr ? firstChild(pPr, 'spacing') : undefined;
    const ind = pPr ? firstChild(pPr, 'ind') : undefined;
    const outline = pPr ? attr(firstChild(pPr, 'outlineLvl'), 'val') : undefined;
    const lineValue = spacing ? attr(spacing, 'line') : undefined;
    rawStyles.push({
      wordId,
      type,
      name,
      basedOnWordId,
      nextWordId,
      marks: parseMarksFromProps(rPr),
      alignment: pPr ? alignmentFromWord(attr(firstChild(pPr, 'jc'), 'val')) : undefined,
      spaceBefore: spacing && attr(spacing, 'before') ? Number(attr(spacing, 'before')) : undefined,
      spaceAfter: spacing && attr(spacing, 'after') ? Number(attr(spacing, 'after')) : undefined,
      lineSpacing: lineValue ? Number(lineValue) / 240 : undefined,
      indentLeft: ind && attr(ind, 'left') ? Number(attr(ind, 'left')) : undefined,
      outlineLevel: outline !== undefined && Number.isFinite(Number(outline)) ? Number(outline) : undefined,
      isDefault: attr(style, 'default') === '1' || attr(style, 'default') === 'true',
    });
  }

  // First pass: decide mapped ids.
  const mapped = new Map<string, string>();
  for (const raw of rawStyles) {
    const lowerName = raw.name.toLowerCase();
    if (lowerName === 'default paragraph font' || lowerName === 'no list' || lowerName === 'table normal') continue;
    let id: string | null = null;
    if (KNOWN_STYLE_IDS.includes(raw.wordId)) id = raw.wordId;
    else if (/^TOC[1-9]$/i.test(raw.wordId) || /^TOCHeading$/i.test(raw.wordId)) id = raw.wordId;
    else if (doc.styles.some((style) => style.id === raw.wordId)) id = raw.wordId;
    else if (styleIdFromName(raw.name)) id = styleIdFromName(raw.name);
    else {
      const sanitized = raw.wordId.replace(/[^A-Za-z0-9_]/g, '') || raw.name.replace(/[^A-Za-z0-9]/g, '');
      if (sanitized) {
        let candidate = sanitized;
        let suffix = 2;
        while (doc.styles.some((style) => style.id === candidate) && !mapHasWordId(mapped, raw.wordId, candidate)) {
          candidate = `${sanitized}${suffix}`;
          suffix += 1;
        }
        id = candidate;
      }
    }
    if (!id) continue;
    mapped.set(raw.wordId, id);
    map.set(raw.wordId, id);
  }
  // Style basedOn references may appear after the style.
  const resolveBasedOn = (wordId: string | undefined): string | undefined => {
    if (!wordId) return undefined;
    return mapped.get(wordId) || (doc.styles.some((style) => style.id === wordId) ? wordId : undefined);
  };

  for (const raw of rawStyles) {
    const id = mapped.get(raw.wordId);
    if (!id) continue;
    if (/^TOC[1-9]$/i.test(raw.wordId) || /^TOCHeading$/i.test(raw.wordId)) continue;
    const existing = doc.styles.find((style) => style.id === id);
    if (existing) {
      const definedMarks = Object.fromEntries(Object.entries(raw.marks).filter(([, value]) => value !== undefined));
      if (Object.keys(definedMarks).length) existing.marks = { ...(existing.marks || {}), ...definedMarks } as RunMarks;
      if (raw.alignment) existing.alignment = raw.alignment;
      if (raw.spaceBefore !== undefined) existing.spaceBefore = raw.spaceBefore;
      if (raw.spaceAfter !== undefined) existing.spaceAfter = raw.spaceAfter;
      if (raw.lineSpacing !== undefined) existing.lineSpacing = raw.lineSpacing;
      if (raw.indentLeft !== undefined) existing.indentLeft = raw.indentLeft;
      if (raw.outlineLevel !== undefined) existing.outlineLevel = raw.outlineLevel;
      if (raw.isDefault && raw.type === 'paragraph') existing.isDefault = true;
      if (resolveBasedOn(raw.basedOnWordId)) existing.basedOn = resolveBasedOn(raw.basedOnWordId);
    } else {
      const style: DocStyle = {
        id,
        name: raw.name || id,
        type: raw.type === 'character' ? 'character' : 'paragraph',
        basedOn: resolveBasedOn(raw.basedOnWordId),
        next: resolveBasedOn(raw.nextWordId),
        isDefault: raw.isDefault || undefined,
        marks: raw.marks,
        alignment: raw.alignment,
        spaceBefore: raw.spaceBefore,
        spaceAfter: raw.spaceAfter,
        lineSpacing: raw.lineSpacing,
        indentLeft: raw.indentLeft,
        outlineLevel: raw.outlineLevel,
      };
      doc.styles.push(style);
      if (raw.isDefault && raw.type === 'paragraph') {
        for (const item of doc.styles) if (item.id !== id) item.isDefault = false;
      }
    }
  }
  return map;
}

function mapHasWordId(map: Map<string, string>, wordId: string, candidate: string): boolean {
  return map.get(wordId) === candidate;
}

async function loadNumbering(zip: JSZip, ctx: ImportContext): Promise<void> {
  const file = zip.file('word/numbering.xml');
  if (!file) return;
  const xml = await file.async('string');
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return;
  }
  const abstractToNum = new Map<string, string>();
  for (const abstract of childElements(root, 'abstractNum')) {
    const abstractId = attr(abstract, 'abstractNumId');
    if (abstractId === undefined) continue;
    const levels = new Map<number, { format: string; text: string }>();
    for (const lvl of childElements(abstract, 'lvl')) {
      const level = Number(attr(lvl, 'ilvl') || '0');
      const format = attr(firstChild(lvl, 'numFmt'), 'val') || 'decimal';
      const text = attr(firstChild(lvl, 'lvlText'), 'val') || '';
      levels.set(level, { format, text });
    }
    // abstractNumId is mapped later through num elements.
    abstractToNum.set(abstractId, abstractId);
    ctx.abstracts.set(abstractId, levels);
  }
  for (const num of childElements(root, 'num')) {
    const numId = attr(num, 'numId');
    const abstractId = attr(firstChild(num, 'abstractNumId'), 'val');
    if (numId !== undefined && abstractId !== undefined) ctx.numMap.set(numId, abstractId);
  }
}

function listPropsFromNumbering(ctx: ImportContext, numId: string | undefined, level: number): ParagraphBlock['list'] | undefined {
  if (!numId) return undefined;
  const abstractId = ctx.numMap.get(numId);
  const levels = abstractId ? ctx.abstracts.get(abstractId) : undefined;
  const info = levels?.get(level) || levels?.get(0);
  if (!info) return { kind: 'unordered', level, style: 'bullet' };
  const format = info.format.toLowerCase();
  if (format === 'bullet' || format === 'none' || info.text === '' || /^[\u2022\u25e6\u25aa\uf0b7o\-\u25cf]$/.test(info.text)) {
    return { kind: 'unordered', level, style: 'bullet' };
  }
  let style: ListNumberStyle = 'decimal';
  if (format === 'lowerletter') style = 'lowerAlpha';
  else if (format === 'upperletter') style = 'upperAlpha';
  else if (format === 'lowerroman') style = 'lowerRoman';
  else if (format === 'upperroman') style = 'upperRoman';
  return { kind: 'ordered', level, style };
}

/* ------------------------------ inline parsing ----------------------------- */

interface ParsedInline {
  runs: Run[];
  images: ImageBlock[];
  pageBreakOnly: boolean;
  ranges: Map<string, { start?: number; end?: number }>;
}

interface InlineState {
  hyperlink?: { url?: string; bookmark?: string };
  change?: ChangeInfo;
}

interface InlineOffset {
  value: number;
}

function addUnsupported(ctx: ImportContext, label: string): void {
  ctx.unsupported.set(label, (ctx.unsupported.get(label) || 0) + 1);
}

function pushRun(out: ParsedInline, offset: InlineOffset, run: Run): void {
  out.runs.push(run);
  offset.value += runTextLength(run);
}

function parseDrawing(drawing: XmlElement, ctx: ImportContext): ImageBlock | null {
  const blip = descendants(drawing, 'blip')[0];
  if (!blip) {
    addUnsupported(ctx, 'Shapes or charts inside drawings');
    return null;
  }
  const embed = blip.attrs['r:embed'] || blip.attrs.embed || attr(blip, 'embed');
  if (!embed) return null;
  const rel = ctx.rels.get(embed);
  if (!rel) return null;
  const mediaPath = rel.startsWith('http') ? rel : normalizePath(rel);
  const media = ctx.media.get(mediaPath);
  if (!media) {
    addUnsupported(ctx, 'Images in formats HI does not embed in DOCX (for example EMF/WMF)');
    return null;
  }
  const extent = descendants(drawing, 'extent')[0];
  const cx = Number(extent ? attr(extent, 'cx') || '0' : '0');
  const cy = Number(extent ? attr(extent, 'cy') || '0' : '0');
  const srcRect = descendants(drawing, 'srcRect')[0];
  const crop = srcRect
    ? {
        left: Number(attr(srcRect, 'l') || '0') / 1000,
        top: Number(attr(srcRect, 't') || '0') / 1000,
        right: Number(attr(srcRect, 'r') || '0') / 1000,
        bottom: Number(attr(srcRect, 'b') || '0') / 1000,
      }
    : undefined;
  const inlineEl = descendants(drawing, 'inline')[0] || descendants(drawing, 'anchor')[0];
  const isAnchor = inlineEl ? localName(inlineEl.name) === 'anchor' : false;
  let wrap: WrapKind = 'inline';
  let align: 'left' | 'center' | 'right' | undefined;
  let offsetXMm: number | undefined;
  let offsetYMm: number | undefined;
  if (isAnchor) {
    const wrapSquare = descendants(inlineEl, 'wrapSquare')[0];
    const wrapTight = descendants(inlineEl, 'wrapTight')[0];
    const wrapThrough = descendants(inlineEl, 'wrapThrough')[0];
    const wrapTopBottom = descendants(inlineEl, 'wrapTopAndBottom')[0];
    const wrapNone = descendants(inlineEl, 'wrapNone')[0];
    const behind = attr(inlineEl, 'behindDoc');
    if (wrapSquare) wrap = 'square';
    else if (wrapTight) wrap = 'tight';
    else if (wrapThrough) wrap = 'through';
    else if (wrapTopBottom) wrap = 'topBottom';
    else if (wrapNone || behind === '1' || behind === 'true') wrap = behind === '1' || behind === 'true' ? 'behind' : 'inFront';
    const hAlign = attr(firstChild(inlineEl, 'positionH'), 'align');
    if (hAlign === 'center' || hAlign === 'right' || hAlign === 'left') align = hAlign;
    const hPos = firstChild(firstChild(inlineEl, 'positionH'), 'posOffset');
    if (hPos && textOf(hPos)) offsetXMm = Number(textOf(hPos)) / 36000;
    const vPos = firstChild(firstChild(inlineEl, 'positionV'), 'posOffset');
    if (vPos && textOf(vPos)) offsetYMm = Number(textOf(vPos)) / 36000;
  }
  const docPr = descendants(drawing, 'docPr')[0];
  return {
    id: newId(ctx.doc, 'img'),
    type: 'image',
    dataUrl: media.dataUrl,
    fileName: docPr ? attr(docPr, 'name') : undefined,
    alt: docPr ? attr(docPr, 'descr') : undefined,
    widthPx: cx > 0 ? Math.max(8, Math.round(cx / 9525)) : 420,
    heightPx: cy > 0 ? Math.max(8, Math.round(cy / 9525)) : 280,
    lockAspect: true,
    wrap,
    align,
    offsetXMm,
    offsetYMm,
    crop: crop && (crop.top || crop.right || crop.bottom || crop.left) ? crop : undefined,
  };
}

function parseRunElement(
  runEl: XmlElement,
  ctx: ImportContext,
  out: ParsedInline,
  state: InlineState,
  offset: InlineOffset,
): void {
  const marks = parseMarksFromProps(firstChild(runEl, 'rPr'));
  const textParts: string[] = [];
  let pageBreak = false;
  const advanced: Run[] = [];

  for (const child of childElements(runEl)) {
    const name = localName(child.name);
    switch (name) {
      case 't':
      case 'delText':
        textParts.push(textOf(child));
        break;
      case 'tab':
        textParts.push('\t');
        break;
      case 'br': {
        const type = attr(child, 'type');
        if (type === 'page') pageBreak = true;
        else textParts.push('\n');
        break;
      }
      case 'noBreakHyphen':
        textParts.push('-');
        break;
      case 'drawing': {
        const image = parseDrawing(child, ctx);
        if (image) out.images.push(image);
        break;
      }
      case 'footnoteReference': {
        const id = attr(child, 'id');
        if (id && Number(id) > 0) {
          advanced.push({ type: 'note', noteKind: 'footnote', noteId: `fn${id}` });
        }
        break;
      }
      case 'endnoteReference': {
        const id = attr(child, 'id');
        if (id && Number(id) > 0) {
          advanced.push({ type: 'note', noteKind: 'endnote', noteId: `en${id}` });
        }
        break;
      }
      case 'commentReference':
      case 'rPr':
      case 'lastRenderedPageBreak':
      case 'instrText':
      case 'fldChar':
        break;
      case 'sym': {
        const code = attr(child, 'char');
        if (code) {
          const value = Number.parseInt(code, 16);
          if (Number.isFinite(value)) textParts.push(String.fromCodePoint(value));
        }
        break;
      }
      default:
        break;
    }
  }

  const text = textParts.join('');
  const definedMarks = Object.fromEntries(Object.entries(marks).filter(([, value]) => value !== undefined)) as RunMarks;
  const markProps = Object.keys(definedMarks).length ? definedMarks : undefined;
  if (text) {
    if (state.hyperlink) {
      pushRun(out, offset, {
        type: 'hyperlink',
        text,
        url: state.hyperlink.url,
        bookmark: state.hyperlink.bookmark,
        marks: markProps || { style: 'HyperlinkChar' },
      });
    } else {
      const run: Run = {
        type: 'text',
        text,
        marks: markProps,
        ...(state.change ? { change: { ...state.change } } : {}),
      };
      pushRun(out, offset, run);
    }
  }
  for (const run of advanced) pushRun(out, offset, run);
  if (pageBreak) {
    pushRun(out, offset, { type: 'break', breakKind: 'page' });
  }
}

function parseFieldSimple(fieldEl: XmlElement, ctx: ImportContext, out: ParsedInline, state: InlineState, offset: InlineOffset): void {
  const instruction = (attr(fieldEl, 'instr') || '').trim();
  const temp: ParsedInline = { runs: [], images: [], pageBreakOnly: false, ranges: new Map() };
  const tempOffset: InlineOffset = { value: 0 };
  parseInlineChildren(fieldEl, ctx, temp, state, tempOffset);
  out.images.push(...temp.images);
  const cached = runsPlainText(temp.runs, true);
  const upper = instruction.toUpperCase();
  const fieldMatch = /^(PAGE|NUMPAGES|DATE|AUTHOR|FILENAME|NUMWORDS|SEQ)\b\s*(.*)$/.exec(upper);
  if (fieldMatch) {
    const kindMap: Record<string, 'page' | 'pages' | 'date' | 'author' | 'filename' | 'wordcount' | 'seq'> = {
      PAGE: 'page',
      NUMPAGES: 'pages',
      DATE: 'date',
      AUTHOR: 'author',
      FILENAME: 'filename',
      NUMWORDS: 'wordcount',
      SEQ: 'seq',
    };
    const kind = kindMap[fieldMatch[1]];
    const seqName = kind === 'seq' ? fieldMatch[2].trim().split(/\s+/)[0] || 'SEQ' : undefined;
    pushRun(out, offset, { type: 'field', kind, text: cached, seqName });
    return;
  }
  const indexMatch = /^XE\s+"([^"]+)"$/i.exec(instruction);
  if (indexMatch) {
    const raw = indexMatch[1];
    const [term, subterm] = raw.split(':');
    pushRun(out, offset, { type: 'indexMark', term: term.trim(), subterm: subterm?.trim() || undefined });
    return;
  }
  for (const run of temp.runs) pushRun(out, offset, run);
}

function parseInlineChildren(
  parent: XmlElement,
  ctx: ImportContext,
  out: ParsedInline,
  state: InlineState,
  offset: InlineOffset,
): void {
  for (const child of childElements(parent)) {
    const name = localName(child.name);
    switch (name) {
      case 'r':
        parseRunElement(child, ctx, out, state, offset);
        break;
      case 'hyperlink': {
        const relId = child.attrs['r:id'] || Object.entries(child.attrs).find(([key]) => key.endsWith(':id'))?.[1];
        const anchor = attr(child, 'anchor');
        const rel = relId ? ctx.rels.get(relId) : undefined;
        const url = rel && /^(https?:|mailto:)/i.test(rel) ? rel : undefined;
        const nextState: InlineState = {
          ...state,
          hyperlink: { url, bookmark: anchor },
        };
        parseInlineChildren(child, ctx, out, nextState, offset);
        break;
      }
      case 'ins':
      case 'del': {
        const rawId = attr(child, 'id') || '';
        const author = attr(child, 'author') || '';
        const date = attr(child, 'date') || '';
        const kind: ChangeInfo['kind'] = name === 'ins' ? 'insert' : 'delete';
        const change: ChangeInfo = {
          id: `rev${kind === 'insert' ? 'i' : 'd'}${rawId}`,
          kind,
          author,
          date,
        };
        parseInlineChildren(child, ctx, out, { ...state, change }, offset);
        break;
      }
      case 'bookmarkStart': {
        const bookmarkName = attr(child, 'name');
        if (bookmarkName && !bookmarkName.startsWith('_Toc') && !bookmarkName.startsWith('_GoBack')) {
          pushRun(out, offset, { type: 'bookmark', name: bookmarkName });
        }
        break;
      }
      case 'bookmarkEnd':
        break;
      case 'commentRangeStart': {
        const id = attr(child, 'id');
        if (id !== undefined) {
          const entry = out.ranges.get(id) || {};
          entry.start = offset.value;
          out.ranges.set(id, entry);
        }
        break;
      }
      case 'commentRangeEnd': {
        const id = attr(child, 'id');
        if (id !== undefined) {
          const entry = out.ranges.get(id) || {};
          entry.end = offset.value;
          out.ranges.set(id, entry);
        }
        break;
      }
      case 'commentReference':
        break;
      case 'fldSimple':
        parseFieldSimple(child, ctx, out, state, offset);
        break;
      case 'sdt':
        addUnsupported(ctx, 'Content controls (w:sdt) imported as plain text');
        parseInlineChildren(firstChild(child, 'sdtContent') || child, ctx, out, state, offset);
        break;
      case 'smartTag':
      case 'customXml':
        parseInlineChildren(child, ctx, out, state, offset);
        break;
      case 'oMath':
      case 'oMathPara':
        addUnsupported(ctx, 'Equations (Office Math) were not imported');
        break;
      case 'pPr':
      case 'proofErr':
      case 'bookmarkStartEnd':
        break;
      default:
        // Text boxes and other wrappers: walk for readable content.
        if (name === 'txbxContent') addUnsupported(ctx, 'Text boxes imported as plain text');
        else if (name === 'drawing') break;
        if (child.children.length) parseInlineChildren(child, ctx, out, state, offset);
        break;
    }
  }
}

/* --------------------------- paragraph and table -------------------------- */

interface ParsedParagraph {
  runs: Run[];
  images: ImageBlock[];
  ranges: Map<string, { start?: number; end?: number }>;
  wordStyleId: string;
  styleId: string;
  alignment?: Alignment;
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  list?: ParagraphBlock['list'];
  keepWithNext?: boolean;
  pageBreakBefore?: boolean;
  shading?: string;
}

function parseParagraphElement(p: XmlElement, ctx: ImportContext): ParsedParagraph {
  const pPr = firstChild(p, 'pPr');
  const wordStyleId = attr(pPr ? firstChild(pPr, 'pStyle') : undefined, 'val') || '';
  let styleId = ctx.styleMap.get(wordStyleId) || wordStyleId || 'Normal';
  if (!doc_hasStyle(ctx.doc, styleId) && !/^TOC[1-9]$/i.test(styleId) && !/^TOCHeading$/i.test(styleId)) styleId = 'Normal';
  const alignment = pPr ? alignmentFromWord(attr(firstChild(pPr, 'jc'), 'val')) : undefined;
  const ind = pPr ? firstChild(pPr, 'ind') : undefined;
  const indentLeft = ind ? Number(attr(ind, 'left') || attr(ind, 'start') || '0') || undefined : undefined;
  const indentRight = ind ? Number(attr(ind, 'right') || attr(ind, 'end') || '0') || undefined : undefined;
  const hanging = ind ? Number(attr(ind, 'hanging') || '0') : 0;
  const firstLine = ind ? Number(attr(ind, 'firstLine') || '0') : 0;
  const indentFirst = firstLine ? firstLine : hanging ? -hanging : undefined;
  const spacing = pPr ? firstChild(pPr, 'spacing') : undefined;
  const spaceBefore = spacing && attr(spacing, 'before') ? Number(attr(spacing, 'before')) : undefined;
  const spaceAfter = spacing && attr(spacing, 'after') ? Number(attr(spacing, 'after')) : undefined;
  const lineValue = spacing && attr(spacing, 'line') ? Number(attr(spacing, 'line')) : undefined;
  const lineSpacing = lineValue ? lineValue / 240 : undefined;
  const numPr = pPr ? firstChild(pPr, 'numPr') : undefined;
  const numId = numPr ? attr(firstChild(numPr, 'numId'), 'val') : undefined;
  const ilvl = numPr ? Number(attr(firstChild(numPr, 'ilvl'), 'val') || '0') : 0;
  const list = numPr && numId ? listPropsFromNumbering(ctx, numId, ilvl) : undefined;
  const keepWithNext = parseBoolToggle(pPr ? firstChild(pPr, 'keepNext') : undefined);
  const pageBreakBefore = parseBoolToggle(pPr ? firstChild(pPr, 'pageBreakBefore') : undefined);
  const shading = attr(firstChild(pPr || p, 'shd') ? firstChild(pPr || p, 'shd') : undefined, 'fill');
  const out: ParsedInline = { runs: [], images: [], pageBreakOnly: false, ranges: new Map() };
  parseInlineChildren(p, ctx, out, {}, { value: 0 });
  return {
    runs: out.runs,
    images: out.images,
    ranges: out.ranges,
    wordStyleId,
    styleId,
    alignment,
    indentLeft,
    indentRight,
    indentFirst,
    spaceBefore,
    spaceAfter,
    lineSpacing,
    list,
    keepWithNext: keepWithNext || undefined,
    pageBreakBefore: pageBreakBefore || undefined,
    shading: shading && shading !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(shading) ? shading.toUpperCase() : undefined,
  };
}

function doc_hasStyle(doc: HiDocument, id: string): boolean {
  return doc.styles.some((style) => style.id === id);
}

function parseCellBorders(tcPr: XmlElement | undefined) {
  const borders = firstChild(tcPr, 'tcBorders');
  if (!borders) return undefined;
  const readBorder = (name: string) => {
    const node = firstChild(borders, name);
    if (!node) return undefined;
    const styleRaw = attr(node, 'val') || 'single';
    if (styleRaw === 'nil' || styleRaw === 'none') return { style: 'none' as const };
    const color = attr(node, 'color');
    const size = attr(node, 'sz');
    return {
      style: styleRaw === 'double' ? ('double' as const) : styleRaw === 'dashed' ? ('dashed' as const) : styleRaw === 'dotted' ? ('dotted' as const) : ('single' as const),
      color: color && /^[0-9A-Fa-f]{6}$/.test(color) ? color.toUpperCase() : undefined,
      widthPt: size ? Number(size) / 8 : undefined,
    };
  };
  const result = {
    top: readBorder('top'),
    bottom: readBorder('bottom'),
    left: readBorder('left') || readBorder('start'),
    right: readBorder('right') || readBorder('end'),
  };
  if (!result.top && !result.bottom && !result.left && !result.right) return undefined;
  return result;
}

function parseTableElement(tbl: XmlElement, ctx: ImportContext): TableBlock {
  const table: TableBlock = { id: newId(ctx.doc, 't'), type: 'table', rows: [] };
  const verticalOrigins = new Map<number, TableCell>();
  for (const tr of childElements(tbl, 'tr')) {
    const trPr = firstChild(tr, 'trPr');
    const isHeader = parseBoolToggle(trPr ? firstChild(trPr, 'tblHeader') : undefined);
    const heightRaw = trPr ? attr(firstChild(trPr, 'trHeight'), 'val') : undefined;
    const row = { cells: [] as TableCell[], header: isHeader || undefined, height: heightRaw ? Number(heightRaw) : undefined };
    let visualCol = 0;
    for (const tc of childElements(tr, 'tc')) {
      const tcPr = firstChild(tc, 'tcPr');
      const gridSpan = Math.max(1, Number(attr(tcPr ? firstChild(tcPr, 'gridSpan') : undefined, 'val') || '1'));
      const vMergeNode = tcPr ? firstChild(tcPr, 'vMerge') : undefined;
      const vMergeVal = vMergeNode ? attr(vMergeNode, 'val') || 'continue' : undefined;
      if (vMergeVal === 'continue') {
        const origin = verticalOrigins.get(visualCol);
        if (origin) origin.rowSpan = (origin.rowSpan || 1) + 1;
        visualCol += gridSpan;
        continue;
      }
      const runs: Run[] = [];
      const cellParagraphs = childElements(tc, 'p');
      let cellHasImages = false;
      for (const p of cellParagraphs) {
        const out: ParsedInline = { runs: [], images: [], pageBreakOnly: false, ranges: new Map() };
        parseInlineChildren(p, ctx, out, {}, { value: 0 });
        if (out.images.length) cellHasImages = true;
        if (runs.length && out.runs.length) runs.push({ type: 'break', breakKind: 'line' });
        runs.push(...out.runs);
      }
      for (const nested of childElements(tc, 'tbl')) {
        addUnsupported(ctx, 'Nested tables imported as plain text');
        for (const textNode of descendants(nested, 't')) {
          const value = textOf(textNode);
          if (value) runs.push({ type: 'text', text: value });
        }
      }
      if (cellHasImages) addUnsupported(ctx, 'Images inside table cells are not imported');
      const cell: TableCell = { runs };
      if (gridSpan > 1) cell.colSpan = gridSpan;
      if (vMergeVal === 'restart') verticalOrigins.set(visualCol, cell);
      else verticalOrigins.delete(visualCol);
      const shading = attr(tcPr ? firstChild(tcPr, 'shd') : undefined, 'fill');
      if (shading && shading !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(shading)) cell.shading = shading.toUpperCase();
      const vAlign = attr(tcPr ? firstChild(tcPr, 'vAlign') : undefined, 'val');
      if (vAlign === 'center') cell.verticalAlign = 'middle';
      else if (vAlign === 'bottom') cell.verticalAlign = 'bottom';
      else if (vAlign === 'top') cell.verticalAlign = 'top';
      const borders = parseCellBorders(tcPr);
      if (borders) cell.borders = borders;
      row.cells.push(cell);
      visualCol += gridSpan;
    }
    if (!row.cells.length) {
      const blank: TableCell = { runs: [] };
      row.cells.push(blank);
    }
    table.rows.push(row);
  }
  // The table width is not required: HI lays tables at 100% of the column unless widths are set.
  if (!table.rows.length) table.rows.push({ cells: [{ runs: [] }] });
  return table;
}

/* --------------------- comments, notes, settings, layout ------------------- */

async function loadCommentsMeta(zip: JSZip, ctx: ImportContext): Promise<void> {
  const commentsFile = zip.file('word/comments.xml');
  if (!commentsFile) return;
  let root: XmlElement;
  try {
    root = parseXml(await commentsFile.async('string'));
  } catch {
    return;
  }
  for (const comment of childElements(root, 'comment')) {
    const id = attr(comment, 'id');
    if (id === undefined) continue;
    const paragraphs = childElements(comment, 'p');
    const text = paragraphs.map((p) => textOf(p)).join('\n').trim();
    const paraId = paragraphs[0] ? attr(paragraphs[0], 'paraId') : undefined;
    ctx.commentsMeta.set(id, {
      numericId: id,
      author: attr(comment, 'author') || '',
      date: attr(comment, 'date') || '',
      text,
      paraId,
    });
    if (paraId) ctx.commentsParaIds.set(paraId, id);
  }
  const extendedFile = zip.file('word/commentsExtended.xml');
  if (extendedFile) {
    try {
      const extRoot = parseXml(await extendedFile.async('string'));
      for (const item of descendants(extRoot, 'commentEx')) {
        const paraId = attr(item, 'paraId');
        if (!paraId) continue;
        const parentParaId = attr(item, 'paraIdParent');
        const done = attr(item, 'done');
        ctx.commentsExtended.set(paraId, {
          parentParaId,
          done: done === '1' || done === 'true',
        });
      }
    } catch {
      /* Thread metadata is optional. */
    }
  }
}

async function loadNotesFile(zip: JSZip, ctx: ImportContext, kind: 'footnote' | 'endnote'): Promise<void> {
  const fileName = kind === 'footnote' ? 'word/footnotes.xml' : 'word/endnotes.xml';
  const file = zip.file(fileName);
  if (!file) return;
  let root: XmlElement;
  try {
    root = parseXml(await file.async('string'));
  } catch {
    return;
  }
  const prefix = kind === 'footnote' ? 'fn' : 'en';
  const list: Note[] = kind === 'footnote' ? ctx.doc.footnotes : ctx.doc.endnotes;
  for (const noteEl of childElements(root, kind)) {
    const type = attr(noteEl, 'type');
    if (type && type !== 'normal') continue;
    const id = attr(noteEl, 'id');
    if (!id || Number(id) <= 0) continue;
    const runs: Run[] = [];
    for (const p of childElements(noteEl, 'p')) {
      const out: ParsedInline = { runs: [], images: [], pageBreakOnly: false, ranges: new Map() };
      parseInlineChildren(p, ctx, out, {}, { value: 0 });
      if (runs.length && out.runs.length) runs.push({ type: 'break', breakKind: 'line' });
      runs.push(...out.runs);
    }
    list.push({ id: `${prefix}${id}`, runs });
  }
}

async function loadSettings(zip: JSZip, doc: HiDocument): Promise<{ trackRevisions: boolean; mirrorMargins: boolean }> {
  const result = { trackRevisions: false, mirrorMargins: false };
  const file = zip.file('word/settings.xml');
  if (!file) return result;
  try {
    const root = parseXml(await file.async('string'));
    result.trackRevisions = parseBoolToggle(firstChild(root, 'trackRevisions')) === true;
    result.mirrorMargins = parseBoolToggle(firstChild(root, 'mirrorMargins')) === true;
    doc.settings.trackChanges = result.trackRevisions;
  } catch {
    /* Settings are optional. */
  }
  return result;
}

function headerFooterText(xml: string): string {
  try {
    const root = parseXml(xml);
    const lines: string[] = [];
    for (const p of descendants(root, 'p')) {
      let line = '';
      let inInstr = false;
      let inResult = false;
      const walk = (node: XmlElement) => {
        for (const child of childElements(node)) {
          const name = localName(child.name);
          if (name === 'fldChar') {
            const type = attr(child, 'fldCharType');
            if (type === 'begin') {
              inInstr = true;
              inResult = false;
            } else if (type === 'separate') {
              inInstr = false;
              inResult = true;
            } else if (type === 'end') {
              inInstr = false;
              inResult = false;
            }
            continue;
          }
          if (name === 'instrText') {
            const instr = textOf(child);
            if (/\bNUMPAGES\b/i.test(instr)) line += '{pages}';
            else if (/\bPAGE\b/i.test(instr)) line += '{page}';
            continue;
          }
          if (name === 't') {
            if (inInstr) continue;
            if (!inResult) line += textOf(child);
            else {
              const cached = textOf(child);
              // Keep cached field values only when no placeholder was written for them.
              if (!/^[0-9]+$/.test(cached.trim())) line += cached;
            }
            continue;
          }
          if (name === 'tab') {
            line += '\t';
            continue;
          }
          if (name === 'br') {
            line += ' ';
            continue;
          }
          walk(child);
        }
      };
      walk(p);
      if (line.trim()) lines.push(line);
    }
    return lines.join(' ').replace(/[ \t]+/g, ' ').trim();
  } catch {
    return '';
  }
}

async function applySectionProperties(sectPr: XmlElement, ctx: ImportContext, zip: JSZip): Promise<void> {
  const layout = ctx.doc.layout;
  const pgSz = firstChild(sectPr, 'pgSz');
  const twipsToMm = 25.4 / 1440;
  if (pgSz) {
    let width = Number(attr(pgSz, 'w') || '0') * twipsToMm;
    let height = Number(attr(pgSz, 'h') || '0') * twipsToMm;
    const orient = attr(pgSz, 'orient');
    if (orient === 'landscape') {
      layout.orientation = 'landscape';
      [width, height] = [height, width];
    } else {
      layout.orientation = 'portrait';
    }
    if (width > 20 && height > 20) {
      layout.pageWidthMm = Math.round(width * 100) / 100;
      layout.pageHeightMm = Math.round(height * 100) / 100;
      let matched: typeof layout.pageSize = 'Custom';
      for (const [key, size] of Object.entries({ A4: { width: 210, height: 297 }, A3: { width: 297, height: 420 }, Letter: { width: 215.9, height: 279.4 }, Legal: { width: 215.9, height: 355.6 } })) {
        if (Math.abs(size.width - layout.pageWidthMm) < 2 && Math.abs(size.height - layout.pageHeightMm) < 2) {
          matched = key as typeof layout.pageSize;
          break;
        }
      }
      layout.pageSize = matched;
    }
  }
  const pgMar = firstChild(sectPr, 'pgMar');
  if (pgMar) {
    const read = (name: string) => {
      const value = attr(pgMar, name);
      return value !== undefined && Number.isFinite(Number(value)) ? Math.round(Number(value) * twipsToMm * 100) / 100 : undefined;
    };
    layout.margins = {
      top: read('top') ?? layout.margins.top,
      bottom: read('bottom') ?? layout.margins.bottom,
      left: read('left') ?? layout.margins.left,
      right: read('right') ?? layout.margins.right,
      gutter: read('gutter') ?? 0,
    };
  }
  const cols = firstChild(sectPr, 'cols');
  if (cols) {
    const num = Number(attr(cols, 'num') || '1');
    if (Number.isFinite(num) && num >= 1) layout.columns = num;
    const space = attr(cols, 'space');
    if (space && Number.isFinite(Number(space))) layout.columnGutterMm = Math.round(Number(space) * twipsToMm * 100) / 100;
  }
  const titlePg = firstChild(sectPr, 'titlePg');
  if (titlePg) layout.differentFirstPage = parseBoolToggle(titlePg) !== false;
  const vAlign = attr(firstChild(sectPr, 'vAlign'), 'val');
  if (vAlign === 'center' || vAlign === 'bottom' || vAlign === 'both' || vAlign === 'top') layout.verticalAlign = vAlign;
  const pgBorders = firstChild(sectPr, 'pgBorders');
  if (pgBorders) {
    const side = childElements(pgBorders).find((item) => {
      const value = attr(item, 'val');
      return value && value !== 'none' && value !== 'nil';
    });
    if (side) {
      layout.pageBorder = {
        style: attr(side, 'val') === 'double' ? 'double' : 'single',
        color: attr(side, 'color') && /^[0-9A-Fa-f]{6}$/.test(attr(side, 'color') || '') ? (attr(side, 'color') || '000000').toUpperCase() : '000000',
        widthPt: attr(side, 'sz') ? Number(attr(side, 'sz')) / 8 : 1,
      };
    }
  }
  const readReference = async (ref: XmlElement): Promise<string> => {
    const type = attr(ref, 'type') || 'default';
    const relId = ref.attrs['r:id'] || Object.entries(ref.attrs).find(([key]) => key.endsWith(':id'))?.[1];
    if (!relId) return '';
    const target = ctx.rels.get(relId);
    if (!target) return '';
    const file = zip.file(normalizePath(target));
    if (!file) return '';
    const text = headerFooterText(await file.async('string'));
    const layoutRef = ctx.doc.layout;
    if (localName(ref.name) === 'headerReference') {
      if (type === 'first') layoutRef.firstPageHeader = text;
      else if (type === 'even') layoutRef.evenHeader = text;
      else layoutRef.header = text;
    } else {
      if (type === 'first') layoutRef.firstPageFooter = text;
      else if (type === 'even') layoutRef.evenFooter = text;
      else layoutRef.footer = text;
    }
    return text;
  };
  for (const child of childElements(sectPr)) {
    const name = localName(child.name);
    if (name === 'headerReference' || name === 'footerReference') await readReference(child);
  }
}

function buildComments(
  doc: HiDocument,
  ctx: ImportContext,
  anchors: Array<{ numericId: string; blockId: string; start: number; end: number }>,
): void {
  if (!ctx.commentsMeta.size) return;
  const anchorByNumeric = new Map<string, { blockId: string; start: number; end: number }>();
  for (const anchor of anchors) {
    if (!anchorByNumeric.has(anchor.numericId)) anchorByNumeric.set(anchor.numericId, anchor);
  }
  const numericToOurId = new Map<string, string>();
  for (const [numericId, meta] of ctx.commentsMeta) {
    let anchor = anchorByNumeric.get(numericId);
    if (!anchor) {
      const first = doc.blocks.find((block) => block.type === 'paragraph');
      if (first && first.type === 'paragraph') {
        const length = runsPlainText(first.runs, true).length;
        if (length > 0) anchor = { blockId: first.id, start: 0, end: Math.min(1, length) };
      }
    }
    if (!anchor) continue;
    const block = doc.blocks.find((item) => item.id === anchor.blockId);
    if (!block || block.type !== 'paragraph') continue;
    const text = runsPlainText(block.runs, true);
    const start = Math.max(0, Math.min(anchor.start, text.length));
    const end = Math.max(start, Math.min(anchor.end, text.length));
    if (end <= start) continue;
    const comment: DocComment = {
      id: newId(doc, 'c'),
      author: meta.author || 'Author',
      date: meta.date || nowIso(),
      text: meta.text || '(empty comment)',
      blockId: block.id,
      start,
      end,
      quote: text.slice(start, end),
      resolved: false,
    };
    numericToOurId.set(numericId, comment.id);
    doc.comments.push(comment);
  }
  // Second pass: thread replies and resolved state.
  for (const [numericId, meta] of ctx.commentsMeta) {
    const ourId = numericToOurId.get(numericId);
    if (!ourId || !meta.paraId) continue;
    const comment = doc.comments.find((item) => item.id === ourId);
    if (!comment) continue;
    const ext = ctx.commentsExtended.get(meta.paraId);
    if (!ext) continue;
    if (ext.parentParaId) {
      const parentNumeric = ctx.commentsParaIds.get(ext.parentParaId);
      const parentOurId = parentNumeric ? numericToOurId.get(parentNumeric) : undefined;
      if (parentOurId) comment.parentId = parentOurId;
    }
    if (ext.done) comment.resolved = true;
  }
}

const UNSUPPORTED_ELEMENTS: Record<string, string> = {
  sdt: 'Content controls (w:sdt) imported as plain text',
  object: 'Embedded objects (w:object) were not imported',
  pict: 'VML drawings and legacy objects were not imported',
  altChunk: 'Alternate content chunks were not imported',
  oMath: 'Equations (Office Math) were not imported',
  oMathPara: 'Equations (Office Math) were not imported',
  chart: 'Charts were not imported',
  txbxContent: 'Text boxes imported as plain text without formatting',
  embeddedObj: 'Embedded objects were not imported',
  OLEObject: 'Embedded OLE objects were not imported',
  control: 'Form controls were not imported',
};

export async function importDocxBytes(bytes: Uint8Array): Promise<DocxImportResult> {
  // Guard against oversized packages before decompression.
  const MAX_PACKAGE_BYTES = 100 * 1024 * 1024; // 100 MB compressed
  if (bytes.length > MAX_PACKAGE_BYTES) {
    throw new Error(`DOCX package exceeds maximum allowed size (${MAX_PACKAGE_BYTES / 1024 / 1024} MB).`);
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('This file is not a valid DOCX package.');
  }
  // Guard against zip bombs: check decompressed size of XML files before parsing.
  const MAX_XML_BYTES = 50 * 1024 * 1024; // 50 MB per XML file
  const MAX_TOTAL_DECOMPRESSED = 200 * 1024 * 1024; // 200 MB total decompressed
  let totalDecompressed = 0;
  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    const size = (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    totalDecompressed += size;
    if (name.endsWith('.xml') && size > MAX_XML_BYTES) {
      throw new Error(`DOCX package entry '${name}' is too large (${Math.round(size / 1024 / 1024)} MB).`);
    }
    if (totalDecompressed > MAX_TOTAL_DECOMPRESSED) {
      throw new Error('DOCX package total decompressed size exceeds maximum allowed size.');
    }
  }
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('The DOCX package has no main document.');
  const xml = await documentFile.async('string');
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    throw new Error('The DOCX main document is malformed.');
  }
  const body = firstChild(root, 'body');
  if (!body) throw new Error('The DOCX main document has no body.');

  const doc = createBlankDocument('Untitled', '');
  doc.blocks = [];

  // Document metadata.
  try {
    const coreFile = zip.file('docProps/core.xml');
    if (coreFile) {
      const core = parseXml(await coreFile.async('string'));
      const title = textOf(firstChild(core, 'title')).trim();
      const creator = textOf(firstChild(core, 'creator')).trim();
      const created = textOf(firstChild(core, 'created')).trim();
      const modified = textOf(firstChild(core, 'modified')).trim();
      if (title) doc.title = title;
      if (creator) doc.author = creator;
      if (created) doc.createdAt = created;
      if (modified) doc.modifiedAt = modified;
    }
  } catch {
    /* Core properties are optional. */
  }

  const ctx: ImportContext = {
    doc,
    zip,
    rels: await loadRelationships(zip),
    styleMap: new Map(),
    numMap: new Map(),
    abstracts: new Map(),
    media: await loadMedia(zip),
    commentsMeta: new Map(),
    commentsExtended: new Map(),
    commentsParaIds: new Map(),
    unsupported: new Map(),
  };
  ctx.styleMap = await loadStyles(zip, doc);
  await loadNumbering(zip, ctx);
  const settings = await loadSettings(zip, doc);
  await loadCommentsMeta(zip, ctx);
  await loadNotesFile(zip, ctx, 'footnote');
  await loadNotesFile(zip, ctx, 'endnote');

  // Scan for elements HI does not fully import so the caller can show them before loading.
  const counts = new Map<string, number>();
  const scan = (element: XmlElement) => {
    if (localName(element.name) === 'sdt') {
      // The Table of Contents is written by DOCX readers as a content control; HI imports it as a TOC block.
      const gallery = descendants(element, 'docPartGallery')[0];
      const isToc = gallery ? (attr(gallery, 'val') || '').toLowerCase() === 'table of contents' : false;
      if (isToc) return;
    }
    const label = UNSUPPORTED_ELEMENTS[localName(element.name)];
    if (label) counts.set(label, (counts.get(label) || 0) + 1);
    for (const child of childElements(element)) scan(child);
  };
  scan(root);
  for (const [label, count] of counts) {
    if (!ctx.unsupported.has(label)) ctx.unsupported.set(label, count);
  }

  const blocks: HiDocument['blocks'] = [];
  const pendingAnchors: Array<{ numericId: string; blockId: string; start: number; end: number }> = [];
  let tocIndex = -1;
  let tocTitle = 'Table of Contents';
  let finalSectPr: XmlElement | undefined;

  const bodyElements: XmlElement[] = [];
  const flattenBody = (container: XmlElement) => {
    for (const child of childElements(container)) {
      const childName = localName(child.name);
      if (childName === 'sdt') {
        const content = firstChild(child, 'sdtContent');
        if (content) flattenBody(content);
      } else {
        bodyElements.push(child);
      }
    }
  };
  flattenBody(body);

  for (const child of bodyElements) {
    const name = localName(child.name);
    if (name === 'p') {
      const parsed = parseParagraphElement(child, ctx);
      const text = runsPlainText(parsed.runs, true);
      const rawStyle = parsed.wordStyleId;
      const isTocHeading = /^TOCHeading$/i.test(rawStyle) || /^TOCHeading$/i.test(parsed.styleId);
      const isTocEntry = /^TOC[1-9]$/i.test(rawStyle) || /^TOC[1-9]$/i.test(parsed.styleId);
      if (isTocHeading) {
        if (tocIndex < 0) tocIndex = blocks.length;
        if (text.trim()) tocTitle = text.trim();
        continue;
      }
      if (isTocEntry) {
        if (tocIndex < 0) tocIndex = blocks.length;
        continue;
      }
      const pageBreakOnly =
        text === '' && parsed.images.length === 0 && parsed.runs.some((run) => run.type === 'break' && run.breakKind === 'page');
      if (pageBreakOnly) {
        blocks.push({ id: newId(doc, 'pb'), type: 'pageBreak' });
        continue;
      }
      if (parsed.styleId === 'Caption' && !parsed.images.length) {
        const previous = blocks[blocks.length - 1];
        const figure = /^Figure\s+(\d+)\s*:\s*(.*)$/.exec(text.trim());
        const table = /^Table\s+(\d+)\s*:\s*(.*)$/.exec(text.trim());
        if (figure && previous && previous.type === 'image' && !previous.caption) {
          previous.caption = figure[2].trim();
          previous.captionNumber = Number(figure[1]);
          continue;
        }
        if (table && previous && previous.type === 'table' && !previous.caption) {
          previous.caption = table[2].trim();
          previous.captionNumber = Number(table[1]);
          continue;
        }
      }
      let paragraph: ParagraphBlock | undefined;
      if (text !== '' || parsed.images.length === 0) {
        paragraph = {
          id: newId(doc, 'p'),
          type: 'paragraph',
          style: parsed.styleId,
          runs: parsed.runs,
        };
        if (parsed.alignment) paragraph.alignment = parsed.alignment;
        if (parsed.indentLeft !== undefined) paragraph.indentLeft = parsed.indentLeft;
        if (parsed.indentRight !== undefined) paragraph.indentRight = parsed.indentRight;
        if (parsed.indentFirst !== undefined) paragraph.indentFirst = parsed.indentFirst;
        if (parsed.spaceBefore !== undefined) paragraph.spaceBefore = parsed.spaceBefore;
        if (parsed.spaceAfter !== undefined) paragraph.spaceAfter = parsed.spaceAfter;
        if (parsed.lineSpacing !== undefined) paragraph.lineSpacing = parsed.lineSpacing;
        if (parsed.list) paragraph.list = parsed.list;
        if (parsed.keepWithNext) paragraph.keepWithNext = true;
        if (parsed.pageBreakBefore) paragraph.pageBreakBefore = true;
        if (parsed.shading) paragraph.shading = parsed.shading;
        blocks.push(paragraph);
      }
      if (parsed.images.length) {
        for (const image of parsed.images) blocks.push(image);
      }
      const anchorBlockId = paragraph?.id || blocks[blocks.length - 1]?.id;
      if (anchorBlockId) {
        for (const [numericId, range] of parsed.ranges) {
          const start = range.start ?? 0;
          const end = range.end ?? start;
          if (end > start) pendingAnchors.push({ numericId, blockId: anchorBlockId, start, end });
        }
      }
    } else if (name === 'tbl') {
      blocks.push(parseTableElement(child, ctx));
    } else if (name === 'sectPr') {
      finalSectPr = child;
    }
  }

  if (tocIndex >= 0) {
    blocks.splice(tocIndex, 0, {
      id: newId(doc, 'toc'),
      type: 'toc',
      title: tocTitle,
      levels: 3,
      entries: [],
    });
  }
  if (!blocks.length) {
    blocks.push({ id: newId(doc, 'p'), type: 'paragraph', style: 'Normal', runs: [] });
  }
  doc.blocks = blocks;

  buildComments(doc, ctx, pendingAnchors);
  if (finalSectPr) await applySectionProperties(finalSectPr, ctx, zip);
  if (settings.mirrorMargins) doc.layout.mirrored = true;

  const sectionCount = descendants(root, 'sectPr').length;
  if (sectionCount > 1) {
    ctx.unsupported.set('Multiple sections imported using the final section page layout', sectionCount - 1);
  }

  updateFields(doc);
  const unsupported = [...ctx.unsupported.entries()].map(
    ([label, count]) => `${label}${count > 1 ? ` (${count} occurrences)` : ''}`,
  );
  return { doc, unsupported };
}
