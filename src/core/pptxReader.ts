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
import type { Slide, SlidesDocumentState } from './slidesDocument';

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

/** Collect the text of each shape on one slide. */
export function parseSlideShapes(xml: string): ParsedShape[] {
  const shapes: ParsedShape[] = [];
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
    shapes.push({ placeholder, text });
  }
  return shapes;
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

  const report: PptxImportReport = { slides: 0, shapesSkipped: 0, tables: 0, images: 0 };
  const slides: Slide[] = [];
  for (const [index, path] of targets.entries()) {
    const xml = xmlText(members.get(path));
    if (!xml) continue;
    report.tables += (xml.match(/<a:tbl\b/g) ?? []).length;
    report.images += (xml.match(/<p:pic\b/g) ?? []).length;
    const shapes = parseSlideShapes(xml);
    // A title placeholder wins; HI's own text-only writer emits a two-shape
    // slide with no placeholder, so its first shape is read as the title.
    const titleShape =
      shapes.find(
        (shape) =>
          (shape.placeholder === 'title' || shape.placeholder === 'ctrTitle') &&
          shape.text.trim() !== '',
      ) ??
      (shapes.length === 2 && shapes[0].text.trim() !== '' ? shapes[0] : undefined);
    const bodyShapes = shapes.filter(
      (shape) => shape !== titleShape && shape.text.trim() !== '',
    );
    slides.push({
      id: `slide-${index + 1}`,
      title: titleShape?.text.trim() ?? '',
      body: bodyShapes.map((shape) => shape.text).join('\n'),
    });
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
