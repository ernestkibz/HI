/**
 * ODT reader for the HI document model. HI-owned: JSZip + xml-lite only.
 */
import JSZip from 'jszip';
import {
  createBlankDocument,
  newId,
  nowIso,
  resolveStyle,
  runsPlainText,
  runTextLength,
  updateFields,
  type CellBorder,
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
import { parseXml, localName, childElements, firstChild, textOf, attr, type XmlElement, type XmlContent } from './xml-lite.ts';

export interface OdtImportResult {
  doc: HiDocument;
  unsupported: string[];
}

interface ParaProps {
  alignment?: ParagraphBlock['alignment'];
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  pageBreakBefore?: boolean;
  keepWithNext?: boolean;
  shading?: string;
}

interface ListInfo {
  kind: 'ordered' | 'unordered';
  style: ListNumberStyle | 'bullet';
}

interface AutoParagraphStyle {
  parent?: string;
  props: ParaProps;
}

interface GraphicProperties {
  wrap?: WrapKind;
  crop?: { top?: number; right?: number; bottom?: number; left?: number };
  border?: { color?: string; widthPt?: number; style?: 'single' | 'double' };
}

interface CellProperties {
  shading?: string;
  borders?: { top?: CellBorder; bottom?: CellBorder; left?: CellBorder; right?: CellBorder };
  verticalAlign?: 'top' | 'middle' | 'bottom';
}

interface AnnotationCapture {
  name: string;
  start: number;
  end?: number;
  author: string;
  date: string;
  text: string;
}

interface InlineState {
  runs: Run[];
  images: ImageBlock[];
  annotations: AnnotationCapture[];
  openAnnotations: Map<string, AnnotationCapture>;
  hadSoftPageBreak: boolean;
  /** Active tracked change (from text:change-start) applied to appended runs. */
  activeChange?: ChangeInfo;
}

interface ImportContext {
  doc: HiDocument;
  zip: JSZip;
  styleMap: Map<string, string>;
  textMarks: Map<string, RunMarks>;
  paraOverrides: Map<string, AutoParagraphStyle>;
  graphicProps: Map<string, GraphicProperties>;
  cellProps: Map<string, CellProperties>;
  listStyles: Map<string, ListInfo>;
  unsupported: string[];
  noteCounter: number;
  /** ODF 1.2 tracked-change regions keyed by change id. */
  trackedChanges: Map<string, ChangeInfo>;
}

function addUnsupported(ctx: ImportContext, message: string): void {
  if (!ctx.unsupported.includes(message)) ctx.unsupported.push(message);
}

function toCm(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^(-?[\d.]+)\s*(cm|mm|in|pt|px)?$/i.exec(value.trim());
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

function toPt(value: string | undefined): number | null {
  const cm = toCm(value);
  return cm === null ? null : (cm * 72) / 2.54;
}

function twips(value: string | undefined): number | undefined {
  const pt = toPt(value);
  return pt === null ? undefined : Math.round(pt * 20);
}

function odtHex(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.replace(/^#/, '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(clean) ? clean.toUpperCase() : undefined;
}

function parseRunMarks(node: XmlElement | undefined): RunMarks {
  const marks: RunMarks = {};
  if (!node) return marks;
  if (attr(node, 'font-weight') === 'bold' || Number(attr(node, 'font-weight')) >= 600) marks.bold = true;
  if (attr(node, 'font-style') === 'italic' || attr(node, 'font-style') === 'oblique') marks.italic = true;
  const underline = attr(node, 'text-underline-style');
  if (underline && underline !== 'none') marks.underline = true;
  const strike = attr(node, 'text-line-through-style');
  if (strike && strike !== 'none') marks.strike = true;
  const position = attr(node, 'text-position');
  if (position?.startsWith('super')) marks.superscript = true;
  else if (position?.startsWith('sub')) marks.subscript = true;
  const color = odtHex(attr(node, 'color'));
  if (color) marks.color = color;
  const highlight = odtHex(attr(node, 'background-color'));
  if (highlight) marks.highlight = highlight;
  const family = attr(node, 'font-family');
  if (family) marks.font = family.replace(/^['"]|['"]$/g, '');
  const size = attr(node, 'font-size');
  if (size) {
    const pt = toPt(size);
    if (pt !== null && pt > 0) marks.sizePt = Math.round(pt * 10) / 10;
  }
  return marks;
}

function mergeMarks(...marks: RunMarks[]): RunMarks {
  const out: RunMarks = {};
  for (const item of marks) {
    for (const [key, value] of Object.entries(item)) {
      if (value !== undefined && value !== false) (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

function parseParaProps(node: XmlElement | undefined): ParaProps {
  const props: ParaProps = {};
  if (!node) return props;
  const align = attr(node, 'text-align');
  if (align === 'center' || align === 'right' || align === 'justify' || align === 'left') props.alignment = align;
  else if (align === 'start') props.alignment = 'left';
  else if (align === 'end') props.alignment = 'right';
  const left = twips(attr(node, 'margin-left'));
  if (left !== undefined) props.indentLeft = left;
  const right = twips(attr(node, 'margin-right'));
  if (right !== undefined) props.indentRight = right;
  const indent = twips(attr(node, 'text-indent'));
  if (indent !== undefined) props.indentFirst = indent;
  const before = twips(attr(node, 'margin-top'));
  if (before !== undefined) props.spaceBefore = before;
  const after = twips(attr(node, 'margin-bottom'));
  if (after !== undefined) props.spaceAfter = after;
  const line = attr(node, 'line-height');
  if (line) {
    if (line.endsWith('%')) {
      const value = Number(line.slice(0, -1)) / 100;
      if (Number.isFinite(value) && value > 0.4 && value < 5) props.lineSpacing = value;
    } else {
      const value = Number(line);
      if (Number.isFinite(value) && value > 0.4 && value < 5) props.lineSpacing = value;
    }
  }
  if (attr(node, 'break-before') === 'page') props.pageBreakBefore = true;
  if (attr(node, 'keep-with-next') === 'always') props.keepWithNext = true;
  const shading = odtHex(attr(node, 'background-color'));
  if (shading) props.shading = shading;
  return props;
}

function parseBorderSide(value: string | undefined): CellBorder | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed === 'none') return { style: 'none' };
  const match = /([\d.]+)\s*(pt|cm|mm|in)?\s+(solid|double|dashed|dotted)?\s*(#[0-9A-Fa-f]{6})?/.exec(trimmed);
  if (!match) return undefined;
  const width = match[1] ? Number(match[1]) : 0.75;
  const unit = (match[2] || 'pt').toLowerCase();
  const widthPt = unit === 'pt' ? width : unit === 'cm' ? (width * 72) / 2.54 : unit === 'mm' ? (width * 72) / 25.4 : unit === 'in' ? width * 72 : width;
  const style = match[3] === 'double' ? 'double' : match[3] === 'dashed' ? 'dashed' : match[3] === 'dotted' ? 'dotted' : 'single';
  const color = match[4] ? match[4].slice(1).toUpperCase() : undefined;
  return { style, widthPt: Math.round(widthPt * 100) / 100, color };
}

function decodeStyleName(name: string): string {
  return name.replace(/_20_/g, ' ').replace(/_([0-9A-Fa-f]{2})_/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function sanitizeStyleId(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9_-]/g, '');
  return clean ? `ODT_${clean}` : 'ODT_Style';
}

function findParagraphStyle(ctx: ImportContext, odtName: string | undefined, display?: string | undefined): string {
  if (!odtName && !display) return 'Normal';
  const decoded = odtName ? decodeStyleName(odtName) : '';
  for (const candidate of [odtName, display, decoded].filter(Boolean) as string[]) {
    const mapped = ctx.styleMap.get(candidate);
    if (mapped) return mapped;
    const exact = ctx.doc.styles.find((style) => style.id === candidate);
    if (exact) {
      if (odtName) ctx.styleMap.set(odtName, exact.id);
      return exact.id;
    }
    const lower = candidate.toLowerCase();
    if (lower === 'standard' || lower === 'normal') return 'Normal';
    const byName = ctx.doc.styles.find((style) => style.type === 'paragraph' && (style.name.toLowerCase() === lower || style.id.toLowerCase() === lower));
    if (byName) {
      if (odtName) ctx.styleMap.set(odtName, byName.id);
      return byName.id;
    }
  }
  const rawName = display || decoded || odtName || 'ODT Style';
  let id = sanitizeStyleId(odtName || rawName);
  while (ctx.doc.styles.some((style) => style.id === id)) id = `${id}_2`;
  const style: DocStyle = { id, name: rawName, type: 'paragraph' };
  ctx.doc.styles.push(style);
  if (odtName) ctx.styleMap.set(odtName, id);
  return id;
}

function layoutTextFromElement(container: XmlElement | undefined): string {
  if (!container) return '';
  const lines: string[] = [];
  for (const p of childElements(container, 'p')) {
    let line = '';
    const walk = (children: XmlContent[]) => {
      for (const child of children) {
        if (child.type === 'text') {
          line += child.text;
          continue;
        }
        const name = localName(child.name);
        if (name === 'page-number') line += '{page}';
        else if (name === 'page-count' || name === 'page-count') line += '{pages}';
        else if (name === 'tab') line += '\t';
        else if (name === 'line-break') line += ' ';
        else if (name === 's') line += ' '.repeat(Math.max(1, Number(attr(child, 'c') || '1')));
        else walk(child.children);
      }
    };
    walk(p.children);
    if (line.trim()) lines.push(line);
  }
  return lines.join(' ').replace(/[ \t]+/g, ' ').trim();
}

function readPageLayouts(root: XmlElement, ctx: ImportContext): void {
  const layouts = new Map<string, { props: XmlElement | undefined }>();
  for (const layout of descendantsOfName(root, 'page-layout')) {
    const name = attr(layout, 'name');
    if (!name) continue;
    layouts.set(name, { props: firstChild(layout, 'page-layout-properties') });
  }
  const applyLayout = (layoutName: string | undefined) => {
    if (!layoutName) return;
    const entry = layouts.get(layoutName);
    const props = entry?.props;
    if (!props) return;
    const docLayout = ctx.doc.layout;
    const widthCm = toCm(attr(props, 'page-width'));
    const heightCm = toCm(attr(props, 'page-height'));
    const orientation = attr(props, 'print-orientation');
    if (orientation === 'landscape') docLayout.orientation = 'landscape';
    else if (orientation === 'portrait') docLayout.orientation = 'portrait';
    if (heightCm !== null) docLayout.pageHeightMm = Math.round(heightCm * 100) / 10;
    if (widthCm !== null) docLayout.pageWidthMm = Math.round(widthCm * 100) / 10;
    const sizeNames: Array<Exclude<HiDocument['layout']['pageSize'], 'Custom'>> = ['A4', 'A3', 'Letter', 'Legal'];
    const sizes: Record<string, { width: number; height: number }> = {
      A4: { width: 210, height: 297 },
      A3: { width: 297, height: 420 },
      Letter: { width: 215.9, height: 279.4 },
      Legal: { width: 215.9, height: 355.6 },
    };
    docLayout.pageSize = 'Custom';
    for (const name of sizeNames) {
      const size = sizes[name];
      const w = docLayout.orientation === 'landscape' ? docLayout.pageHeightMm : docLayout.pageWidthMm;
      const h = docLayout.orientation === 'landscape' ? docLayout.pageWidthMm : docLayout.pageHeightMm;
      if (Math.abs(w - size.width) < 2 && Math.abs(h - size.height) < 2) {
        docLayout.pageSize = name;
        break;
      }
    }
    const marginTop = toCm(attr(props, 'margin-top'));
    const marginBottom = toCm(attr(props, 'margin-bottom'));
    const marginLeft = toCm(attr(props, 'margin-left'));
    const marginRight = toCm(attr(props, 'margin-right'));
    if (marginTop !== null) docLayout.margins.top = Math.round(marginTop * 10 * 100) / 100;
    if (marginBottom !== null) docLayout.margins.bottom = Math.round(marginBottom * 10 * 100) / 100;
    if (marginLeft !== null) docLayout.margins.left = Math.round(marginLeft * 10 * 100) / 100;
    if (marginRight !== null) docLayout.margins.right = Math.round(marginRight * 10 * 100) / 100;
    const columnNode = firstChild(props, 'columns');
    if (columnNode) {
      const count = Number(attr(columnNode, 'column-count') || '1');
      if (count >= 1 && count <= 6) docLayout.columns = Math.floor(count);
      const gapCm = toCm(attr(columnNode, 'column-gap'));
      if (gapCm !== null) docLayout.columnGutterMm = Math.round(gapCm * 10 * 100) / 100;
    }
    const border = attr(props, 'border');
    if (border && border !== 'none') {
      const parsed = parseBorderSide(border);
      if (parsed && parsed.style !== 'none') {
        docLayout.pageBorder = { style: parsed.style === 'double' ? 'double' : 'single', color: parsed.color || '000000', widthPt: parsed.widthPt || 0.75 };
      }
    }
    const valign = attr(props, 'vertical-align');
    if (valign === 'middle') docLayout.verticalAlign = 'center';
    else if (valign === 'bottom') docLayout.verticalAlign = 'bottom';
  };
  for (const master of descendantsOfName(root, 'master-page')) {
    const name = attr(master, 'name');
    const layoutName = attr(master, 'page-layout-name');
    const header = layoutTextFromElement(firstChild(master, 'header'));
    const footer = layoutTextFromElement(firstChild(master, 'footer'));
    if (name === 'Standard' || name === 'Default') {
      applyLayout(layoutName);
      ctx.doc.layout.header = header;
      ctx.doc.layout.footer = footer;
    } else if (name === 'First_20_Page' || name === 'First') {
      if (header || footer) {
        ctx.doc.layout.differentFirstPage = true;
        ctx.doc.layout.firstPageHeader = header;
        ctx.doc.layout.firstPageFooter = footer;
      }
    }
  }
}

function readStylesXml(xml: string | null, ctx: ImportContext): void {
  if (!xml) return;
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return;
  }
  for (const stylesNode of descendantsOfName(root, 'styles')) {
    for (const styleNode of childElements(stylesNode, 'style')) {
      const family = attr(styleNode, 'family');
      const name = attr(styleNode, 'name');
      if (!name) continue;
      const marks = parseRunMarks(firstChild(styleNode, 'text-properties'));
      if (family === 'text') {
        ctx.textMarks.set(name, marks);
        continue;
      }
      if (family !== 'paragraph') continue;
      const display = attr(styleNode, 'display-name');
      const id = findParagraphStyle(ctx, name, display);
      const target = ctx.doc.styles.find((style) => style.id === id);
      if (target) {
        const props = parseParaProps(firstChild(styleNode, 'paragraph-properties'));
        if (Object.keys(marks).length) target.marks = mergeMarks(target.marks || {}, marks);
        if (props.alignment) target.alignment = props.alignment;
        if (props.indentLeft !== undefined) target.indentLeft = props.indentLeft;
        if (props.spaceBefore !== undefined) target.spaceBefore = props.spaceBefore;
        if (props.spaceAfter !== undefined) target.spaceAfter = props.spaceAfter;
        if (props.lineSpacing !== undefined) target.lineSpacing = props.lineSpacing;
        if (props.keepWithNext) target.keepWithNext = true;
        const outline = attr(firstChild(styleNode, 'paragraph-properties'), 'default-outline-level');
        if (outline && target.outlineLevel === undefined) target.outlineLevel = Math.max(0, Number(outline) - 1);
      }
    }
  }
  for (const listStyle of descendantsOfName(root, 'list-style')) {
    const name = attr(listStyle, 'name');
    if (!name) continue;
    const numberLevel = firstChild(listStyle, 'list-level-style-number');
    const bulletLevel = firstChild(listStyle, 'list-level-style-bullet');
    if (numberLevel) {
      const format = attr(numberLevel, 'num-format') || '1';
      const style: ListNumberStyle = format === 'a' ? 'lowerAlpha' : format === 'A' ? 'upperAlpha' : format === 'i' ? 'lowerRoman' : format === 'I' ? 'upperRoman' : 'decimal';
      ctx.listStyles.set(name, { kind: 'ordered', style });
    } else if (bulletLevel) {
      ctx.listStyles.set(name, { kind: 'unordered', style: 'bullet' });
    }
  }
  readPageLayouts(root, ctx);
}

function descendantsOfName(node: XmlElement, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (current: XmlElement) => {
    for (const child of current.children) {
      if (child.type !== 'element') continue;
      if (localName(child.name) === name) out.push(child);
      walk(child);
    }
  };
  walk(node);
  return out;
}

function readAutomaticStyles(root: XmlElement, ctx: ImportContext): void {
  for (const auto of descendantsOfName(root, 'automatic-styles')) {
    for (const styleNode of childElements(auto, 'style')) {
      const family = attr(styleNode, 'family');
      const name = attr(styleNode, 'name');
      if (!name) continue;
      if (family === 'paragraph') {
        const parentName = attr(styleNode, 'parent-style-name');
        const parentId = parentName ? findParagraphStyle(ctx, parentName) : undefined;
        ctx.paraOverrides.set(name, { parent: parentId, props: parseParaProps(firstChild(styleNode, 'paragraph-properties')) });
      } else if (family === 'text') {
        ctx.textMarks.set(name, parseRunMarks(firstChild(styleNode, 'text-properties')));
      } else if (family === 'graphic') {
        const propsNode = firstChild(styleNode, 'graphic-properties');
        const props: GraphicProperties = {};
        const wrapRaw = attr(propsNode, 'wrap');
        const wrapMap: Record<string, WrapKind> = {
          none: 'inline',
          parallel: 'square',
          dynamic: 'tight',
          'run-through': 'through',
          'top-bottom': 'topBottom',
          behind: 'behind',
          front: 'inFront',
          left: 'square',
          right: 'square',
        };
        if (wrapRaw && wrapMap[wrapRaw]) props.wrap = wrapMap[wrapRaw];
        const clip = attr(propsNode, 'clip');
        if (clip) {
          const match = /rect\(\s*([^ ,)]+)[ ,]+([^ ,)]+)[ ,]+([^ ,)]+)[ ,]+([^ )]+)\s*\)/.exec(clip);
          if (match) {
            const widthCm = toCm(attr(styleNode, 'width')) || 0;
            const heightCm = toCm(attr(styleNode, 'height')) || 0;
            const sidePercent = (value: string, totalCm: number) => {
              if (value === 'auto' || totalCm <= 0) return 0;
              const cm = toCm(value);
              if (cm === null) return 0;
              return Math.min(90, Math.max(0, Math.round((cm / totalCm) * 1000) / 10));
            };
            // fo:clip uses rect(top right bottom left); the frame dimensions are read later where available.
            (props as GraphicProperties & { clipRaw?: [string, string, string, string] }).clipRaw = [match[1], match[2], match[3], match[4]];
            void sidePercent;
          }
        }
        if (attr(propsNode, 'stroke') && attr(propsNode, 'stroke') !== 'none') {
          props.border = {
            color: odtHex(attr(propsNode, 'stroke-color')),
            widthPt: toPt(attr(propsNode, 'stroke-width')) || 1,
            style: attr(propsNode, 'stroke') === 'dash' ? 'single' : 'single',
          };
        }
        ctx.graphicProps.set(name, props);
      } else if (family === 'table-cell') {
        const propsNode = firstChild(styleNode, 'table-cell-properties');
        const props: CellProperties = {};
        const shading = odtHex(attr(propsNode, 'background-color'));
        if (shading) props.shading = shading;
        const valign = attr(propsNode, 'vertical-align');
        if (valign === 'top' || valign === 'middle' || valign === 'bottom') props.verticalAlign = valign;
        const borders = {
          top: parseBorderSide(attr(propsNode, 'border-top') || attr(propsNode, 'border')),
          bottom: parseBorderSide(attr(propsNode, 'border-bottom') || attr(propsNode, 'border')),
          left: parseBorderSide(attr(propsNode, 'border-left') || attr(propsNode, 'border')),
          right: parseBorderSide(attr(propsNode, 'border-right') || attr(propsNode, 'border')),
        };
        if (borders.top || borders.bottom || borders.left || borders.right) props.borders = borders;
        ctx.cellProps.set(name, props);
      }
    }
  }
}

function stateOffset(state: InlineState): number {
  return state.runs.reduce((sum, run) => sum + runTextLength(run), 0);
}

function appendText(state: InlineState, text: string, marks: RunMarks): void {
  if (!text) return;
  const clean = Object.keys(marks).length ? marks : undefined;
  const change = state.activeChange;
  const last = state.runs[state.runs.length - 1];
  const lastText = last && last.type === 'text' ? last : undefined;
  const sameChange = (lastText?.change?.id ?? undefined) === (change?.id ?? undefined);
  if (
    lastText
    && JSON.stringify(lastText.marks || undefined) === JSON.stringify(clean)
    && sameChange
  ) {
    lastText.text += text;
  } else {
    state.runs.push({
      type: 'text',
      text,
      ...(clean ? { marks: clean } : {}),
      ...(change ? { change: { ...change } } : {}),
    });
  }
}

async function parseImageFrame(frame: XmlElement, ctx: ImportContext, state: InlineState, inheritedMarks: RunMarks): Promise<void> {
  void inheritedMarks;
  const imageNode = firstChild(frame, 'image');
  const href = imageNode ? attr(imageNode, 'href') : undefined;
  if (!href) {
    addUnsupported(ctx, 'Drawing shapes are not imported from ODT.');
    return;
  }
  const widthCm = toCm(attr(frame, 'width')) || 5;
  const heightCm = toCm(attr(frame, 'height')) || 4;
  const widthPx = Math.max(1, Math.round((widthCm * 96) / 2.54));
  const heightPx = Math.max(1, Math.round((heightCm * 96) / 2.54));
  const styleName = attr(frame, 'style-name');
  const gprops = styleName ? ctx.graphicProps.get(styleName) : undefined;
  let crop = gprops?.crop;
  const clipRaw = (gprops as (GraphicProperties & { clipRaw?: [string, string, string, string] }) | undefined)?.clipRaw;
  if (clipRaw) {
    const pct = (value: string, totalCm: number) => {
      if (value === 'auto' || value === '0cm' || value === '0') return 0;
      const cm = toCm(value);
      if (cm === null || totalCm <= 0) return 0;
      return Math.min(90, Math.max(0, Math.round((cm / totalCm) * 1000) / 10));
    };
    const read = { top: pct(clipRaw[0], heightCm), right: pct(clipRaw[1], widthCm), bottom: pct(clipRaw[2], heightCm), left: pct(clipRaw[3], widthCm) };
    if (read.top || read.right || read.bottom || read.left) crop = read;
  }
  const file = ctx.zip.file(href) || ctx.zip.file(decodeURIComponent(href));
  if (!file) {
    addUnsupported(ctx, `Image ${href} is missing from the ODT package.`);
    return;
  }
  const base64 = await file.async('base64');
  const ext = href.split('.').pop()?.toLowerCase() || 'png';
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/png';
  const image: ImageBlock = {
    id: newId(ctx.doc, 'img'),
    type: 'image',
    dataUrl: `data:${mime};base64,${base64}`,
    fileName: attr(frame, 'name') || href.split('/').pop(),
    alt: textOf(firstChild(frame, 'title')) || undefined,
    widthPx,
    heightPx,
    wrap: gprops?.wrap || 'inline',
    crop: crop && Object.values(crop).some((value) => value) ? crop : undefined,
    border: gprops?.border,
  };
  state.images.push(image);
}

async function parseInlineChildren(
  node: XmlElement,
  ctx: ImportContext,
  state: InlineState,
  inheritedMarks: RunMarks,
  inNote = false,
): Promise<void> {
  for (const child of node.children) {
    if (child.type === 'text') {
      appendText(state, child.text, inheritedMarks);
      continue;
    }
    const name = localName(child.name);
    if (name === 'span') {
      const styleName = attr(child, 'style-name');
      const extra = styleName ? ctx.textMarks.get(styleName) || {} : {};
      await parseInlineChildren(child, ctx, state, mergeMarks(inheritedMarks, extra), inNote);
    } else if (name === 'a') {
      const href = attr(child, 'href') || '';
      const styleName = attr(child, 'style-name');
      const extra = styleName ? ctx.textMarks.get(styleName) || {} : {};
      const temp: InlineState = { runs: [], images: [], annotations: [], openAnnotations: new Map(), hadSoftPageBreak: false };
      await parseInlineChildren(child, ctx, temp, mergeMarks(inheritedMarks, extra), inNote);
      const text = runsPlainText(temp.runs, false);
      const marks: RunMarks = mergeMarks(inheritedMarks, extra);
      const run: Run = {
        type: 'hyperlink',
        text,
        ...(href.startsWith('#') ? { bookmark: decodeURIComponent(href.slice(1)) } : { url: href }),
        ...(Object.keys(marks).length ? { marks } : {}),
      };
      state.runs.push(run);
      state.images.push(...temp.images);
    } else if (name === 'bookmark' || name === 'bookmark-start') {
      const bookmark = attr(child, 'name');
      if (bookmark) state.runs.push({ type: 'bookmark', name: bookmark });
    } else if (name === 'note') {
      const idRaw = attr(child, 'id') || `fn${ctx.noteCounter + 1}`;
      const kind = attr(child, 'note-class') === 'endnote' ? 'endnote' : 'footnote';
      const list = kind === 'footnote' ? ctx.doc.footnotes : ctx.doc.endnotes;
      let id = idRaw;
      let suffix = 1;
      while (list.some((note) => note.id === id)) {
        suffix += 1;
        id = `${idRaw}_${suffix}`;
      }
      const body = firstChild(child, 'note-body');
      const bodyState: InlineState = { runs: [], images: [], annotations: [], openAnnotations: new Map(), hadSoftPageBreak: false };
      if (body) {
        const paragraphs = childElements(body, 'p');
        for (let index = 0; index < paragraphs.length; index += 1) {
          if (index > 0) bodyState.runs.push({ type: 'break', breakKind: 'line' });
          await parseInlineChildren(paragraphs[index], ctx, bodyState, {}, true);
        }
      }
      const note: Note = { id, runs: bodyState.runs };
      list.push(note);
      state.runs.push({ type: 'note', noteKind: kind, noteId: id });
    } else if (name === 'annotation') {
      const annotationName = attr(child, 'name') || `c${state.annotations.length + 1}`;
      const author = textOf(firstChild(child, 'creator')) || ctx.doc.author || 'Unknown';
      const date = textOf(firstChild(child, 'date')) || nowIso();
      const paragraphs = childElements(child, 'p').map((p) => textOf(p));
      const capture: AnnotationCapture = { name: annotationName, start: stateOffset(state), author, date, text: paragraphs.join('\n').trim() };
      state.annotations.push(capture);
      state.openAnnotations.set(annotationName, capture);
    } else if (name === 'annotation-end') {
      const annotationName = attr(child, 'name');
      if (annotationName) {
        const capture = state.openAnnotations.get(annotationName);
        if (capture) {
          capture.end = stateOffset(state);
          state.openAnnotations.delete(annotationName);
        }
      }
    } else if (name === 'page-number') {
      state.runs.push({ type: 'field', kind: 'page', text: textOf(child) || '1' });
    } else if (name === 'page-count') {
      state.runs.push({ type: 'field', kind: 'pages', text: textOf(child) || '1' });
    } else if (name === 'date') {
      state.runs.push({ type: 'field', kind: 'date', text: textOf(child) || attr(child, 'date-value') || nowIso().slice(0, 10) });
    } else if (name === 'author-name' || name === 'user-name' || name === 'creator') {
      if (!child.name.startsWith('dc:')) state.runs.push({ type: 'field', kind: 'author', text: textOf(child) || ctx.doc.author });
    } else if (name === 'title' && !child.name.startsWith('svg:')) {
      state.runs.push({ type: 'field', kind: 'filename', text: textOf(child) || ctx.doc.title });
    } else if (name === 'word-count') {
      state.runs.push({ type: 'field', kind: 'wordcount', text: textOf(child) || '0' });
    } else if (name === 'sequence') {
      state.runs.push({ type: 'field', kind: 'seq', text: textOf(child) || '1', seqName: attr(child, 'ref-name') || 'SEQ' });
    } else if (name === 'line-break') {
      state.runs.push({ type: 'break', breakKind: 'line' });
    } else if (name === 'soft-page-break') {
      state.hadSoftPageBreak = true;
    } else if (name === 'tab') {
      appendText(state, '\t', inheritedMarks);
    } else if (name === 's') {
      appendText(state, ' '.repeat(Math.max(1, Number(attr(child, 'c') || '1'))), inheritedMarks);
    } else if (name === 'alphabetical-index-mark') {
      const term = attr(child, 'string-value');
      if (term) {
        state.runs.push({ type: 'indexMark', term, subterm: attr(child, 'key1') || undefined });
      }
    } else if (name === 'frame') {
      await parseImageFrame(child, ctx, state, inheritedMarks);
    } else if (name === 'change-start') {
      const changeId = attr(child, 'change-id');
      const info = changeId ? ctx.trackedChanges.get(changeId) : undefined;
      if (info) state.activeChange = info;
      else addUnsupported(ctx, 'A tracked-change marker references an unknown change id.');
    } else if (name === 'change-end') {
      state.activeChange = undefined;
    } else if (name === 'change') {
      // Point change marker: the changed content is not present in the body
      // (deletion without retained text). Nothing to import for it.
      continue;
    } else if (name === 'annotation-ref' || name === 'bookmark-end' || name === 'note-citation') {
      continue;
    } else if (name === 'custom-shape' || name === 'rect' || name === 'circle' || name === 'ellipse' || name === 'line' || name === 'polyline' || name === 'polygon' || name === 'connector' || name === 'measure') {
      addUnsupported(ctx, 'Drawing shapes are not imported from ODT.');
    } else {
      await parseInlineChildren(child, ctx, state, inheritedMarks, inNote);
    }
  }
}

function prepareInline(): InlineState {
  return { runs: [], images: [], annotations: [], openAnnotations: new Map(), hadSoftPageBreak: false };
}

function attachAnnotations(block: ParagraphBlock, captures: AnnotationCapture[], ctx: ImportContext): void {
  const text = runsPlainText(block.runs, false);
  for (const capture of captures) {
    let start = Math.max(0, Math.min(text.length, capture.start));
    let end = capture.end === undefined ? start : Math.max(start, Math.min(text.length, capture.end));
    if (end <= start) {
      if (text.length > start) end = start + 1;
      else if (start > 0) start = Math.max(0, start - 1);
      else continue;
    }
    const comment: DocComment = {
      id: newId(ctx.doc, 'c'),
      author: capture.author || ctx.doc.author || 'Author',
      date: capture.date || nowIso(),
      text: capture.text || ' ',
      blockId: block.id,
      start,
      end,
      quote: text.slice(start, end),
      resolved: false,
    };
    ctx.doc.comments.push(comment);
  }
}

function styleIsCaption(ctx: ImportContext, styleId: string | undefined): boolean {
  if (!styleId) return false;
  const style = ctx.doc.styles.find((item) => item.id === styleId);
  return styleId === 'Caption' || (style ? style.name.toLowerCase() === 'caption' : false);
}

function applyParagraphProps(block: ParagraphBlock, props: ParaProps): void {
  if (props.alignment) block.alignment = props.alignment;
  if (props.indentLeft !== undefined) block.indentLeft = props.indentLeft;
  if (props.indentRight !== undefined) block.indentRight = props.indentRight;
  if (props.indentFirst !== undefined) block.indentFirst = props.indentFirst;
  if (props.spaceBefore !== undefined) block.spaceBefore = props.spaceBefore;
  if (props.spaceAfter !== undefined) block.spaceAfter = props.spaceAfter;
  if (props.lineSpacing !== undefined) block.lineSpacing = props.lineSpacing;
  if (props.pageBreakBefore) block.pageBreakBefore = true;
  if (props.keepWithNext) block.keepWithNext = true;
  if (props.shading) block.shading = props.shading;
}

function resolveParagraphStyle(ctx: ImportContext, styleName: string | undefined): { styleId: string; props: ParaProps } {
  if (!styleName) return { styleId: 'Normal', props: {} };
  if (styleName === 'PageBreak') return { styleId: 'Normal', props: {} };
  const override = ctx.paraOverrides.get(styleName);
  if (override) return { styleId: override.parent || 'Normal', props: override.props };
  const mapped = ctx.styleMap.get(styleName);
  if (mapped) return { styleId: mapped, props: {} };
  const id = findParagraphStyle(ctx, styleName);
  return { styleId: id, props: {} };
}

function attachCaption(blocks: Array<HiDocument['blocks'][number]>, paragraph: ParagraphBlock, ctx: ImportContext): boolean {
  if (!styleIsCaption(ctx, paragraph.style)) return false;
  const last = blocks[blocks.length - 1];
  if (!last || (last.type !== 'image' && last.type !== 'table')) return false;
  const text = runsPlainText(paragraph.runs, false).trim();
  const match = /^(Figure|Table)\s+(\d+):\s*(.*)$/i.exec(text);
  last.caption = match ? match[3] : text;
  last.captionNumber = match ? Number(match[2]) : 1;
  return true;
}

async function parseParagraphToBlocks(
  p: XmlElement,
  ctx: ImportContext,
  blocks: Array<HiDocument['blocks'][number]>,
  list?: { kind: 'ordered' | 'unordered'; style: ListNumberStyle | 'bullet'; level: number },
  headingLevel?: number,
): Promise<void> {
  const styleName = attr(p, 'style-name');
  const resolved = headingLevel !== undefined && !styleName
    ? { styleId: ctx.doc.styles.some((style) => style.id === `Heading${headingLevel}`) ? `Heading${headingLevel}` : 'Heading1', props: {} as ParaProps }
    : resolveParagraphStyle(ctx, styleName);
  const state = prepareInline();
  await parseInlineChildren(p, ctx, state, {});
  const id = newId(ctx.doc, 'p');
  let styleId = resolved.styleId;
  if (headingLevel !== undefined) {
    if (!styleName || styleId === 'Normal' || styleId.startsWith('ODT_')) {
      const headingId = `Heading${Math.max(1, Math.min(6, headingLevel))}`;
      if (ctx.doc.styles.some((style) => style.id === headingId)) styleId = headingId;
    }
  }
  if (list && (styleId === 'Normal' || !styleName) && ctx.doc.styles.some((style) => style.id === 'ListParagraph')) {
    styleId = 'ListParagraph';
  }
  if (state.images.length && state.runs.length === 0) {
    for (const image of state.images) blocks.push(image);
    return;
  }
  if (state.runs.length === 0 && state.images.length === 0 && state.hadSoftPageBreak && state.annotations.length === 0) {
    blocks.push({ id: newId(ctx.doc, 'pb'), type: 'pageBreak' });
    return;
  }
  const block: ParagraphBlock = { id, type: 'paragraph', style: styleId, runs: state.runs };
  applyParagraphProps(block, resolved.props);
  if (list) block.list = { kind: list.kind, level: list.level, ...(list.style !== 'bullet' ? { style: list.style } : {}) };
  if (headingLevel !== undefined) block.style = styleId;
  if (state.images.length) {
    blocks.push(block);
    for (const image of state.images) blocks.push(image);
  } else {
    const attached = attachCaption(blocks, block, ctx);
    if (!attached) blocks.push(block);
  }
  attachAnnotations(block, state.annotations, ctx);
}

async function parseListElement(
  listNode: XmlElement,
  ctx: ImportContext,
  blocks: Array<HiDocument['blocks'][number]>,
  level: number,
  inheritedBase = 0,
): Promise<void> {
  const styleName = attr(listNode, 'style-name');
  const baseMatch = /_L(\d)$/.exec(styleName || '');
  const ownBase = baseMatch ? Number(baseMatch[1]) : 0;
  const levelBase = inheritedBase + ownBase;
  let info: ListInfo | undefined = styleName ? ctx.listStyles.get(styleName) : undefined;
  if (!info && styleName) {
    const lower = styleName.toLowerCase();
    info = lower.includes('number') || lower.includes('decimal') || lower.includes('ordered') ? { kind: 'ordered', style: 'decimal' } : { kind: 'unordered', style: 'bullet' };
  }
  if (!info) info = { kind: 'unordered', style: 'bullet' };
  const effectiveLevel = Math.max(0, Math.min(5, levelBase + level));
  for (const item of childElements(listNode, 'list-item')) {
    for (const child of childElements(item)) {
      const name = localName(child.name);
      if (name === 'p') {
        await parseParagraphToBlocks(child, ctx, blocks, { ...info, level: effectiveLevel });
      } else if (name === 'h') {
        const outline = Math.max(1, Number(attr(child, 'outline-level') || '1'));
        await parseParagraphToBlocks(child, ctx, blocks, { ...info, level: effectiveLevel }, outline);
      } else if (name === 'list') {
        await parseListElement(child, ctx, blocks, level + 1, levelBase);
      }
    }
  }
}

async function parseTableElement(tbl: XmlElement, ctx: ImportContext): Promise<TableBlock> {
  const table: TableBlock = { id: newId(ctx.doc, 't'), type: 'table', rows: [] };
  const vertical = new Map<number, { cell: TableCell; rows: number; explicit: boolean; touched: boolean }>();
  const rowNodes: Array<{ row: XmlElement; header: boolean }> = [];
  for (const child of childElements(tbl)) {
    const name = localName(child.name);
    if (name === 'table-row') rowNodes.push({ row: child, header: false });
    else if (name === 'table-header-rows') {
      for (const row of childElements(child, 'table-row')) rowNodes.push({ row, header: true });
    } else if (name === 'table-rows') {
      for (const row of childElements(child, 'table-row')) rowNodes.push({ row, header: false });
    }
  }
  for (let rowIndex = 0; rowIndex < rowNodes.length; rowIndex += 1) {
    const { row: rowNode, header } = rowNodes[rowIndex];
    const row: TableBlock['rows'][number] = { cells: [], ...(header ? { header: true } : {}) };
    let col = 0;
    for (const child of childElements(rowNode)) {
      const name = localName(child.name);
      if (name === 'covered-table-cell') {
        const entry = vertical.get(col);
        if (entry) {
          entry.rows += 1;
          entry.touched = true;
          if (!entry.explicit) entry.cell.rowSpan = entry.rows;
        }
        col += 1;
        continue;
      }
      if (name !== 'table-cell') continue;
      const colSpan = Math.max(1, Number(attr(child, 'number-columns-spanned') || '1'));
      const rowSpan = Math.max(1, Number(attr(child, 'number-rows-spanned') || '1'));
      const styleName = attr(child, 'style-name');
      const styleProps = styleName ? ctx.cellProps.get(styleName) : undefined;
      const runs: Run[] = [];
      const paragraphs = childElements(child, 'p');
      for (let index = 0; index < paragraphs.length; index += 1) {
        const temp = prepareInline();
        await parseInlineChildren(paragraphs[index], ctx, temp, {});
        if (runs.length && temp.runs.length) runs.push({ type: 'break', breakKind: 'line' });
        runs.push(...temp.runs);
      }
      for (const nestedList of childElements(child, 'list')) {
        for (const item of childElements(nestedList, 'list-item')) {
          for (const p of childElements(item, 'p')) {
            const temp = prepareInline();
            await parseInlineChildren(p, ctx, temp, {});
            if (runs.length && temp.runs.length) runs.push({ type: 'break', breakKind: 'line' });
            runs.push(...temp.runs);
          }
        }
      }
      const cell: TableCell = { runs };
      if (colSpan > 1) cell.colSpan = colSpan;
      if (rowSpan > 1) cell.rowSpan = rowSpan;
      if (styleProps?.shading) cell.shading = styleProps.shading;
      if (styleProps?.borders) cell.borders = styleProps.borders;
      if (styleProps?.verticalAlign) cell.verticalAlign = styleProps.verticalAlign;
      row.cells.push(cell);
      for (let offset = 0; offset < colSpan; offset += 1) {
        if (rowSpan > 1) vertical.set(col + offset, { cell, rows: 1, explicit: true, touched: false });
        else vertical.delete(col + offset);
      }
      col += colSpan;
    }
    table.rows.push(row);
    for (const [key, entry] of vertical) {
      if (!entry.touched) vertical.delete(key);
      else if (entry.explicit && entry.rows >= (entry.cell.rowSpan || 1)) vertical.delete(key);
      else if (entry.explicit) vertical.delete(key);
    }
  }
  return table;
}

function readMeta(xml: string | null, ctx: ImportContext): void {
  if (!xml) return;
  try {
    const root = parseXml(xml);
    const title = textOf(descendantsOfName(root, 'title')[0]);
    const author = textOf(descendantsOfName(root, 'creator')[0]);
    const created = textOf(descendantsOfName(root, 'creation-date')[0]);
    const modified = textOf(descendantsOfName(root, 'date')[0]);
    if (title) ctx.doc.title = title;
    if (author) ctx.doc.author = author;
    if (created) ctx.doc.createdAt = created;
    if (modified) ctx.doc.modifiedAt = modified;
  } catch {
    // Metadata is optional; a malformed meta.xml does not stop document import.
  }
}

/** Parse an ODF 1.2 <text:tracked-changes> section into change metadata. */
function readTrackedChanges(node: XmlElement, ctx: ImportContext): void {
  for (const region of childElements(node, 'changed-region')) {
    const id = attr(region, 'id');
    if (!id) continue;
    const insertion = firstChild(region, 'insertion');
    const deletion = firstChild(region, 'deletion');
    if (!insertion && !deletion) continue;
    const changeInfo = insertion ? firstChild(insertion, 'change-info') : firstChild(deletion!, 'change-info');
    const author = (changeInfo ? textOf(firstChild(changeInfo, 'creator')) : '') || ctx.doc.author || 'Unknown';
    const date = (changeInfo ? textOf(firstChild(changeInfo, 'date')) : '') || nowIso();
    ctx.trackedChanges.set(id, {
      id,
      kind: deletion ? 'delete' : 'insert',
      author,
      date,
    });
  }
}

async function parseBodyContainer(container: XmlElement, ctx: ImportContext, blocks: Array<HiDocument['blocks'][number]>): Promise<void> {
  for (const child of childElements(container)) {
    const name = localName(child.name);
    if (name === 'h') {
      const level = Math.max(1, Math.min(6, Number(attr(child, 'outline-level') || '1')));
      await parseParagraphToBlocks(child, ctx, blocks, undefined, level);
    } else if (name === 'p') {
      await parseParagraphToBlocks(child, ctx, blocks);
    } else if (name === 'list') {
      await parseListElement(child, ctx, blocks, 0);
    } else if (name === 'table') {
      blocks.push(await parseTableElement(child, ctx));
    } else if (name === 'table-of-content') {
      const title = attr(child, 'name') || 'Contents';
      const source = firstChild(child, 'table-of-content-source');
      const levels = Math.max(1, Math.min(9, Number(attr(source, 'outline-level') || '3')));
      blocks.push({ id: newId(ctx.doc, 'toc'), type: 'toc', title, levels, entries: [] });
    } else if (name === 'section') {
      await parseBodyContainer(child, ctx, blocks);
    } else if (name === 'tracked-changes') {
      readTrackedChanges(child, ctx);
    } else if (name === 'changed-region') {
      // Regions only appear inside a tracked-changes section; ignore strays.
      continue;
    } else if (name === 'sequence-decls' || name === 'forms' || name === 'soft-page-break') {
      continue;
    } else if (name === 'frame') {
      const temp = prepareInline();
      await parseImageFrame(child, ctx, temp, {});
      for (const image of temp.images) blocks.push(image);
    } else if (name === 'custom-shape' || name === 'rect' || name === 'circle' || name === 'ellipse' || name === 'line' || name === 'polyline' || name === 'polygon' || name === 'connector' || name === 'measure') {
      addUnsupported(ctx, 'Drawing shapes are not imported from ODT.');
    } else {
      await parseBodyContainer(child, ctx, blocks);
    }
  }
}

export async function importOdtBytes(bytes: Uint8Array): Promise<OdtImportResult> {
  // Guard against oversized packages before decompression.
  const MAX_PACKAGE_BYTES = 100 * 1024 * 1024; // 100 MB compressed
  if (bytes.length > MAX_PACKAGE_BYTES) {
    throw new Error(`ODT package exceeds maximum allowed size (${MAX_PACKAGE_BYTES / 1024 / 1024} MB).`);
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('This file is not a valid ODT package.');
  }
  // Guard against zip bombs: check decompressed size of XML files before parsing.
  const MAX_XML_BYTES = 50 * 1024 * 1024; // 50 MB per XML file
  const MAX_TOTAL_DECOMPRESSED = 200 * 1024 * 1024; // 200 MB total
  let totalDecompressed = 0;
  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    const size = (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    totalDecompressed += size;
    if (name.endsWith('.xml') && size > MAX_XML_BYTES) {
      throw new Error(`ODT package entry '${name}' is too large (${Math.round(size / 1024 / 1024)} MB).`);
    }
    if (totalDecompressed > MAX_TOTAL_DECOMPRESSED) {
      throw new Error('ODT package total decompressed size exceeds maximum allowed size.');
    }
  }
  const contentFile = zip.file('content.xml');
  if (!contentFile) throw new Error('The ODT package has no main content.');
  const contentXml = await contentFile.async('string');
  let contentRoot: XmlElement;
  try {
    contentRoot = parseXml(contentXml);
  } catch {
    throw new Error('The ODT content is malformed.');
  }
  const body = descendantsOfName(contentRoot, 'text')[0];
  if (!body) throw new Error('The ODT package has no main text.');

  const doc = createBlankDocument('Untitled Document', 'Author');
  const ctx: ImportContext = {
    doc,
    zip,
    styleMap: new Map(),
    textMarks: new Map(),
    paraOverrides: new Map(),
    graphicProps: new Map(),
    cellProps: new Map(),
    listStyles: new Map(),
    unsupported: [],
    noteCounter: 0,
    trackedChanges: new Map(),
  };
  const stylesFile = zip.file('styles.xml');
  const stylesXml = stylesFile ? await stylesFile.async('string') : null;
  const metaFile = zip.file('meta.xml');
  const metaXml = metaFile ? await metaFile.async('string') : null;

  readStylesXml(stylesXml, ctx);
  if (stylesXml) {
    try {
      readAutomaticStyles(parseXml(stylesXml), ctx);
    } catch {
      // Ignore automatic styles that cannot be parsed.
    }
  }
  readAutomaticStyles(contentRoot, ctx);
  readMeta(metaXml, ctx);
  // Ensure the title is not overwritten by a missing meta title default.
  if (!metaXml) doc.title = 'Untitled Document';

  const blocks: Array<HiDocument['blocks'][number]> = [];
  await parseBodyContainer(body, ctx, blocks);
  doc.blocks = blocks.length ? blocks : [{ id: newId(doc, 'p'), type: 'paragraph', style: 'Normal', runs: [] }];
  updateFields(doc);
  return { doc, unsupported: ctx.unsupported };
}
