/**
 * Minimal PPTX reader (M1, original HI-authored code, no third-party library).
 *
 * Reads the slides of a PresentationML package into a Hi Slides deck. For each
 * slide, shape text is collected: the title placeholder becomes the slide
 * title and every other shape's text becomes the body, one paragraph per line.
 * The slide order follows the presentation's slide-id list. Images, charts,
 * tables, notes, animations and layout/theme formatting are not imported.
 */

import { readZip, ZipReadError } from './zipReader';
import type { Slide, SlideShape, SlidesDocumentState } from './slidesDocument';

export class PptxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PptxReadError';
  }
}

function unescapeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (match, entity: string) => {
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'amp') return '&';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(1), 10));
    return match;
  });
}

const decoder = new TextDecoder('utf-8');
const xmlText = (bytes: Uint8Array | undefined): string => (bytes ? decoder.decode(bytes) : '');

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return match ? unescapeXml(match[1]) : null;
}

export interface PptxImportReport {
  slides: number;
  /** Positioned rect/ellipse/text shapes imported into editable Hi shapes. */
  shapes: number;
  shapesSkipped: number;
  tables: number;
  images: number;
}

export interface PptxImport {
  state: SlidesDocumentState;
  report: PptxImportReport;
}

interface ParsedShape {
  /** Placeholder type (title, ctrTitle, subTitle, body, ...), or null for a plain shape. */
  placeholder: string | null;
  text: string;
}

export interface ParsedShapeDetail extends ParsedShape {
  name: string;
  /** Preset geometry name (rect, ellipse, ...), or null when absent. */
  geometry: string | null;
  txBox: boolean;
  /** Position and size in percent of the slide, when the shape has an xfrm. */
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  /** Solid fill color from the shape properties as #rrggbb, or null. */
  fill: string | null;
  /** Text color from the first run as #rrggbb, or null. */
  textColor: string | null;
}

function slideSize(xml: string): { width: number; height: number } {
  const match = /<p:sldSz\b[^>]*\/?>/.exec(xml);
  const cx = match ? Number(attribute(match[0], 'cx')) : NaN;
  const cy = match ? Number(attribute(match[0], 'cy')) : NaN;
  if (Number.isFinite(cx) && cx > 0 && Number.isFinite(cy) && cy > 0) {
    return { width: cx, height: cy };
  }
  return { width: 12192000, height: 6858000 };
}

/** Parse every p:sp on a slide with its text, geometry and position. */
export function parseSlideShapesDetailed(
  xml: string,
  width = 12192000,
  height = 6858000,
): ParsedShapeDetail[] {
  const shapes: ParsedShapeDetail[] = [];
  for (const match of xml.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g)) {
    const inner = match[1];
    const placeholderTag = /<p:ph\b[^>]*\/?>/.exec(inner)?.[0] ?? null;
    const placeholder = placeholderTag ? attribute(placeholderTag, 'type') : null;
    const paragraphs: string[] = [];
    for (const paragraph of inner.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
      let text = '';
      const tokenPattern = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/?>/g;
      for (const token of paragraph[1].matchAll(tokenPattern)) {
        if (token[1] !== undefined) text += unescapeXml(token[1]);
        else text += '\n';
      }
      paragraphs.push(text);
    }
    const text = paragraphs.join('\n').replace(/\n+$/, '');
    const cNvPr = /<p:cNvPr\b[^>]*\/?>/.exec(inner)?.[0] ?? '';
    const name = attribute(cNvPr, 'name') ?? '';
    const cNvSpPr = /<p:cNvSpPr\b[^>]*\/?>/.exec(inner)?.[0] ?? '';
    const txBox = attribute(cNvSpPr, 'txBox') === '1';
    const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/.exec(inner)?.[1] ?? '';
    const geometry = /<a:prstGeom\b[^>]*\bprst="([^"]*)"/.exec(spPr)?.[1] ?? null;
    const off = /<a:off\b[^>]*\/?>/.exec(spPr)?.[0] ?? '';
    const ext = /<a:ext\b[^>]*\/?>/.exec(spPr)?.[0] ?? '';
    const ox = Number(attribute(off, 'x'));
    const oy = Number(attribute(off, 'y'));
    const cx = Number(attribute(ext, 'cx'));
    const cy = Number(attribute(ext, 'cy'));
    const hasFrame =
      Number.isFinite(ox) && Number.isFinite(oy) && Number.isFinite(cx) && Number.isFinite(cy) && cx > 0 && cy > 0;
    const round = (value: number) => Math.round(value * 100) / 100;
    const fillMatch = /<a:solidFill\b[^>]*>\s*<a:srgbClr\b[^>]*\bval="([0-9a-fA-F]{6})"/.exec(spPr);
    const txBody = /<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/.exec(inner)?.[1] ?? '';
    const textColorMatch = /<a:rPr\b[^>]*>\s*<a:solidFill\b[^>]*>\s*<a:srgbClr\b[^>]*\bval="([0-9a-fA-F]{6})"/.exec(txBody);
    shapes.push({
      placeholder,
      text,
      name,
      geometry,
      txBox,
      x: hasFrame ? round((ox / width) * 100) : null,
      y: hasFrame ? round((oy / height) * 100) : null,
      w: hasFrame ? round((cx / width) * 100) : null,
      h: hasFrame ? round((cy / height) * 100) : null,
      fill: fillMatch ? `#${fillMatch[1].toLowerCase()}` : null,
      textColor: textColorMatch ? `#${textColorMatch[1].toLowerCase()}` : null,
    });
  }
  return shapes;
}

/** Collect the text of each shape on one slide. */
export function parseSlideShapes(xml: string): ParsedShape[] {
  return parseSlideShapesDetailed(xml).map(({ placeholder, text }) => ({ placeholder, text }));
}

function slideTargets(members: Map<string, Uint8Array>): string[] {
  const presentation = xmlText(members.get('ppt/presentation.xml'));
  const rels = xmlText(members.get('ppt/_rels/presentation.xml.rels'));
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const id = attribute(match[0], 'Id');
    const target = attribute(match[0], 'Target');
    if (id && target) targets.set(id, target);
  }
  const ordered: string[] = [];
  for (const match of presentation.matchAll(/<p:sldId\b[^>]*\/?>/g)) {
    const rid = attribute(match[0], 'r:id');
    const target = rid ? targets.get(rid) : null;
    if (!target) continue;
    const normalized = target.startsWith('/')
      ? target.slice(1)
      : `ppt/${target.replace(/^\.\//, '')}`;
    if (members.has(normalized)) ordered.push(normalized);
  }
  if (ordered.length > 0) return ordered;
  // Fall back to slideN.xml order when the presentation list is missing.
  return [...members.keys()]
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)?.[1] ?? 0) - Number(/(\d+)\.xml$/.exec(b)?.[1] ?? 0));
}

/** Import a .pptx package as a Hi Slides deck. */
export function readPptx(bytes: Uint8Array): PptxImport {
  let members: Map<string, Uint8Array>;
  try {
    members = readZip(bytes);
  } catch (error) {
    throw new PptxReadError(
      error instanceof ZipReadError ? error.message : 'Could not open the .pptx package',
    );
  }
  const targets = slideTargets(members);
  if (targets.length === 0) {
    throw new PptxReadError('The file is not a .pptx presentation (no slides found)');
  }

  const dims = slideSize(xmlText(members.get('ppt/presentation.xml')));
  const report: PptxImportReport = { slides: 0, shapes: 0, shapesSkipped: 0, tables: 0, images: 0 };
  const slides: Slide[] = [];
  for (const [index, path] of targets.entries()) {
    const xml = xmlText(members.get(path));
    if (!xml) continue;
    report.tables += (xml.match(/<a:tbl\b/g) ?? []).length;
    report.images += (xml.match(/<p:pic\b/g) ?? []).length;
    const shapes = parseSlideShapesDetailed(xml, dims.width, dims.height);
    // A title placeholder wins; HI's own writer names its boxes Title/Content,
    // and older two-shape slides with no placeholders read the first as title.
    const titleShape =
      shapes.find(
        (shape) =>
          (shape.placeholder === 'title' || shape.placeholder === 'ctrTitle') &&
          shape.text.trim() !== '',
      ) ??
      shapes.find((shape) => shape.name === 'Title' && shape.text.trim() !== '') ??
      (shapes.length === 2 && shapes[0].text.trim() !== '' ? shapes[0] : undefined);

    const importedShapes: SlideShape[] = [];
    const usedIds = new Set<string>();
    const isCustom = new Set<ParsedShapeDetail>();
    for (const shape of shapes) {
      if (shape === titleShape || shape.name === 'Title' || shape.name === 'Content') continue;
      const isHiShape = shape.name.startsWith('HI Shape');
      const supportedGeometry = shape.geometry === 'rect' || shape.geometry === 'ellipse';
      const hasFrame =
        shape.x !== null && shape.y !== null && shape.w !== null && shape.h !== null;
      const nativeFilledShape =
        !isHiShape &&
        shape.placeholder === null &&
        supportedGeometry &&
        hasFrame &&
        shape.fill !== null;
      if (!isHiShape && !nativeFilledShape) {
        if (
          shape.placeholder === null &&
          hasFrame &&
          shape.geometry !== null &&
          !supportedGeometry
        ) {
          report.shapesSkipped += 1;
        }
        continue;
      }
      if (!hasFrame) {
        if (isHiShape) report.shapesSkipped += 1;
        continue;
      }
      if (isHiShape && !supportedGeometry) {
        report.shapesSkipped += 1;
        continue;
      }
      const x = Math.min(100, Math.max(0, shape.x as number));
      const y = Math.min(100, Math.max(0, shape.y as number));
      const w = Math.min(100 - x, Math.max(0.1, shape.w as number));
      const h = Math.min(100 - y, Math.max(0.1, shape.h as number));
      const kind =
        shape.geometry === 'ellipse'
          ? 'ellipse'
          : isHiShape && (shape.txBox || shape.fill === null)
            ? 'text'
            : 'rect';
      let id = isHiShape ? shape.name.slice('HI Shape '.length).trim() : '';
      if (!id) id = `shape-${importedShapes.length + 1}`;
      if (usedIds.has(id)) {
        let suffix = 2;
        while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
        id = `${id}-${suffix}`;
      }
      usedIds.add(id);
      isCustom.add(shape);
      importedShapes.push({
        id,
        kind,
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        w: Math.round(w * 100) / 100,
        h: Math.round(h * 100) / 100,
        fill: kind === 'text' ? shape.textColor ?? '#111827' : shape.fill ?? '#1d4ed8',
        text: shape.text,
      });
    }

    const bodyShapes = shapes.filter(
      (shape) =>
        shape !== titleShape &&
        shape.name !== 'Title' &&
        !isCustom.has(shape) &&
        !shape.name.startsWith('HI Shape') &&
        shape.text.trim() !== '',
    );
    const title = titleShape?.text.trim() ?? '';
    const body = bodyShapes.map((shape) => shape.text).join('\n');
    const slide: Slide = {
      id: `slide-${index + 1}`,
      title,
      body,
      layout: !title && !body ? 'blank' : !body ? 'title-only' : 'title-body',
    };
    const backgroundMatch = /<p:bg\b[^>]*>[\s\S]*?<a:srgbClr\b[^>]*\bval="([0-9a-fA-F]{6})"/.exec(xml);
    if (backgroundMatch) slide.background = `#${backgroundMatch[1].toLowerCase()}`;
    if (importedShapes.length > 0) slide.shapes = importedShapes;
    report.shapes += importedShapes.length;
    slides.push(slide);
    report.slides += 1;
  }
  if (slides.length === 0) throw new PptxReadError('The presentation has no readable slides');

  let title = '';
  const core = members.get('docProps/core.xml');
  if (core) {
    const titleXml = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/.exec(xmlText(core));
    title = titleXml ? unescapeXml(titleXml[1]).trim() : '';
  }
  if (!title) title = slides[0].title.trim() || 'Imported deck';

  return { state: { title, slides }, report };
}
