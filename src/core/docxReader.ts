/**
 * Minimal DOCX reader (M1, original HI-authored code, no third-party library).
 *
 * Reads the body of a WordprocessingML package into Hi Writer blocks:
 * paragraphs with their mapped styles, and body tables as rectangular grid
 * tables (each cell's paragraphs joined with newlines). Runs are concatenated,
 * line breaks and tabs are kept. Images, headers/footers, footnotes, comments,
 * fields, merged cells and character formatting are not imported. The report
 * counts what was left out so the UI can say so.
 */

import { readZip, ZipReadError } from './zipReader';
import { bytesToBase64, imageDimensions, mimeFromFileName } from './imageData';
import type {
  WriterBlock,
  WriterBlockStyle,
  WriterComment,
  WriterDocumentState,
  WriterPageSetup,
} from './writerDocument';

export class DocxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocxReadError';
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

const STYLE_BY_ID: Record<string, WriterBlockStyle> = {
  title: 'title',
  subtitle: 'subtitle',
  heading1: 'h1',
  heading2: 'h2',
  heading3: 'h3',
  quote: 'quote',
  normal: 'normal',
  listbullet: 'bullet',
  listnumber: 'numbered',
};

/** Map a WordprocessingML paragraph style id onto a Hi Writer style. */
export function writerStyleFromDocx(styleId: string | null | undefined): WriterBlockStyle {
  if (!styleId) return 'normal';
  const key = styleId.toLowerCase().replace(/[\s_-]+/g, '');
  if (STYLE_BY_ID[key]) return STYLE_BY_ID[key];
  if (/^heading[456]$/.test(key)) return 'h3';
  return 'normal';
}

export interface DocxImportReport {
  paragraphs: number;
  /** Tables found in the body (imported as table blocks; merged cells are flattened). */
  tables: number;
  /** Drawings/images found in the body (not imported). */
  images: number;
  /** Passages with tracked-change markers (text imported as final text). */
  revisions: number;
  /** Whether a default header part was imported. */
  header?: boolean;
  /** Whether a default footer part was imported. */
  footer?: boolean;
  /** Anchorable review comments imported from word/comments.xml. */
  comments?: number;
}

export interface DocxImport {
  state: WriterDocumentState;
  report: DocxImportReport;
}

interface RawParagraph {
  styleId: string | null;
  text: string;
}

/** A body item in document order: a paragraph or a table. */
export type DocxContentItem =
  | {
      kind: 'paragraph';
      styleId: string | null;
      text: string;
      imageRids?: string[];
      commentStartIds?: string[];
    }
  | { kind: 'table'; rows: string[][] };

function parseParagraphInner(inner: string): RawParagraph {
  const styleTag = /<w:pStyle\b[^>]*\/>/.exec(inner)?.[0] ?? '';
  const styleId = styleTag ? attribute(styleTag, 'w:val') : null;
  let text = '';
  const tokenPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/?>|<w:tab\b[^>]*\/?>/g;
  for (const token of inner.matchAll(tokenPattern)) {
    if (token[1] !== undefined) text += unescapeXml(token[1]);
    else if (token[0].startsWith('<w:tab')) text += '\t';
    else text += '\n';
  }
  return { styleId, text };
}

/** Split the document body into paragraphs with their style and text. */
export function parseDocxBody(xml: string): RawParagraph[] {
  const paragraphs: RawParagraph[] = [];
  const paragraphPattern = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  for (const match of xml.matchAll(paragraphPattern)) {
    paragraphs.push(parseParagraphInner(match[1]));
  }
  return paragraphs;
}

/** Cell text of one `<w:tc>` element: its paragraphs joined with newlines. */
function cellText(inner: string): string {
  const parts: string[] = [];
  for (const match of inner.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    parts.push(parseParagraphInner(match[1]).text);
  }
  return parts.join('\n').replace(/\n+$/, '');
}

/**
 * Body content in document order, keeping tables as rectangular grids.
 * Paragraphs inside a table are not returned again as separate items.
 */
export function parseDocxContent(xml: string): DocxContentItem[] {
  const items: DocxContentItem[] = [];
  const pattern = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  for (const match of xml.matchAll(pattern)) {
    if (match[1] !== undefined) {
      const rows: string[][] = [];
      for (const rowMatch of match[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)) {
        const cells: string[] = [];
        for (const cellMatch of rowMatch[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)) {
          cells.push(cellText(cellMatch[1]));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        const width = Math.max(...rows.map((row) => row.length));
        items.push({
          kind: 'table',
          rows: rows.map((row) =>
            row.length === width ? row : [...row, ...Array.from({ length: width - row.length }, () => '')],
          ),
        });
      }
    } else {
      const paragraph = parseParagraphInner(match[2]);
      const imageRids = [...match[2].matchAll(/<a:blip\b[^>]*\br:embed="([^"]+)"/g)].map(
        (blip) => blip[1],
      );
      const commentStartIds = [
        ...match[2].matchAll(/<w:commentRangeStart\b[^>]*\bw:id="([^"]+)"/g),
      ].map((comment) => comment[1]);
      items.push({
        kind: 'paragraph',
        ...paragraph,
        ...(imageRids.length > 0 ? { imageRids } : {}),
        ...(commentStartIds.length > 0 ? { commentStartIds } : {}),
      });
    }
  }
  return items;
}

/** Import a .docx package as a Hi Writer document. */
export function readDocx(bytes: Uint8Array): DocxImport {
  let members: Map<string, Uint8Array>;
  try {
    members = readZip(bytes);
  } catch (error) {
    throw new DocxReadError(
      error instanceof ZipReadError ? error.message : 'Could not open the .docx package',
    );
  }

  const document = members.get('word/document.xml');
  if (!document) {
    throw new DocxReadError('The file is not a .docx document (no word/document.xml)');
  }
  const documentXml = xmlText(document);

  // Limit the scan to the body when it is present so headers and footnotes in
  // other parts never leak into the paragraph list.
  const bodyMatch = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(documentXml);
  const bodyXml = bodyMatch ? bodyMatch[1] : documentXml;

  const items = parseDocxContent(bodyXml);
  const paragraphs = items.filter(
    (item): item is Extract<DocxContentItem, { kind: 'paragraph' }> => item.kind === 'paragraph',
  );
  const report: DocxImportReport = {
    paragraphs: paragraphs.length,
    tables: items.filter((item) => item.kind === 'table').length,
    images: (bodyXml.match(/<w:drawing\b|<w:pict\b/g) ?? []).length,
    revisions: (bodyXml.match(/<w:(?:ins|del)\b/g) ?? []).length,
  };
  if (items.length === 0) {
    throw new DocxReadError('The document has no paragraphs to import');
  }

  const relsXml = members.get('word/_rels/document.xml.rels');
  const imageTargets = new Map<string, string>();
  if (relsXml) {
    for (const relationship of xmlText(relsXml).matchAll(/<Relationship\b[^>]*>/g)) {
      const id = attribute(relationship[0], 'Id');
      const target = attribute(relationship[0], 'Target');
      if (id && target) imageTargets.set(id, target);
    }
  }

  const pageSetup = parsePageSetup(bodyXml);
  const headerText = readHeaderFooter(members, bodyXml, imageTargets, 'headerReference');
  const footerText = readHeaderFooter(members, bodyXml, imageTargets, 'footerReference');
  if (headerText !== undefined) report.header = true;
  if (footerText !== undefined) report.footer = true;

  const parsedComments = readCommentsPart(members, imageTargets);
  const importedComments: WriterComment[] = [];
  const usedCommentIds = new Set<string>();
  const attachComments = (docxIds: string[], blockId: string) => {
    for (const docxId of docxIds) {
      const parsed = parsedComments.get(docxId);
      if (!parsed) continue;
      let id = `comment-${docxId}`;
      let suffix = 2;
      while (usedCommentIds.has(id)) id = `comment-${docxId}-${suffix++}`;
      usedCommentIds.add(id);
      importedComments.push({
        id,
        blockId,
        author: parsed.author,
        text: parsed.text,
        createdAt: parsed.date,
        ...(parsed.resolved ? { resolved: true } : {}),
      });
    }
  };

  const blocks: WriterBlock[] = [];
  let blockNumber = 0;
  const nextId = () => `block-${++blockNumber}`;
  for (const item of items) {
    if (item.kind === 'table') {
      blocks.push({
        id: nextId(),
        style: 'normal',
        text: '',
        table: { rows: item.rows.map((row) => [...row]) },
      });
      continue;
    }
    let anchorBlockId: string | null = null;
    for (const rid of item.imageRids ?? []) {
      const target = imageTargets.get(rid);
      if (!target) continue;
      const path = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
      const bytes = members.get(path);
      const mime = mimeFromFileName(target);
      if (!bytes || !mime) continue;
      const size = imageDimensions(bytes);
      if (!size) continue;
      const id = nextId();
      blocks.push({
        id,
        style: 'normal',
        text: '',
        image: {
          mime,
          data: bytesToBase64(bytes),
          alt: '',
          widthPx: size.width,
          heightPx: size.height,
        },
      });
      anchorBlockId = id;
    }
    if (item.text.trim() || (item.imageRids?.length ?? 0) === 0) {
      const id = nextId();
      blocks.push({
        id,
        style: writerStyleFromDocx(item.styleId),
        text: item.text,
      });
      anchorBlockId = id;
    }
    if (anchorBlockId && item.commentStartIds?.length) {
      attachComments(item.commentStartIds, anchorBlockId);
    }
  }
  if (blocks.length === 0) {
    blocks.push({ id: nextId(), style: 'normal', text: '' });
  }
  if (importedComments.length > 0) report.comments = importedComments.length;

  let title = '';
  const core = members.get('docProps/core.xml');
  if (core) {
    const titleXml = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/.exec(xmlText(core));
    title = titleXml ? unescapeXml(titleXml[1]).trim() : '';
  }
  if (!title) {
    const firstTitle = paragraphs.find(
      (paragraph) => writerStyleFromDocx(paragraph.styleId) === 'title',
    );
    title = firstTitle?.text.trim() ?? '';
  }
  if (!title) title = 'Imported document';

  return {
    state: {
      title,
      blocks,
      ...(pageSetup ? { page: pageSetup } : {}),
      ...(headerText !== undefined ? { header: headerText } : {}),
      ...(footerText !== undefined ? { footer: footerText } : {}),
      ...(importedComments.length > 0 ? { comments: importedComments } : {}),
    },
    report,
  };
}

interface ParsedDocxComment {
  author: string;
  date: string;
  text: string;
  resolved: boolean;
}

/** Read word/comments.xml (through its relationship, or the default path). */
function readCommentsPart(
  members: Map<string, Uint8Array>,
  targets: Map<string, string>,
): Map<string, ParsedDocxComment> {
  const out = new Map<string, ParsedDocxComment>();
  let partPath: string | null = null;
  const relsXml = xmlText(members.get('word/_rels/document.xml.rels'));
  for (const match of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const type = attribute(match[0], 'Type') ?? '';
    const target = attribute(match[0], 'Target');
    if (!target || !type.endsWith('/comments')) continue;
    partPath = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
    break;
  }
  if (!partPath) partPath = 'word/comments.xml';
  const xml = xmlText(members.get(partPath));
  if (!xml) return out;
  for (const match of xml.matchAll(/<w:comment\b[^>]*>([\s\S]*?)<\/w:comment>/g)) {
    const tag = /^<w:comment\b[^>]*>/.exec(match[0])?.[0] ?? '';
    const id = attribute(tag, 'w:id');
    if (!id) continue;
    const texts: string[] = [];
    for (const paragraph of match[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
      texts.push(parseParagraphInner(paragraph[1]).text);
    }
    const done = attribute(tag, 'w15:done');
    out.set(id, {
      author: attribute(tag, 'w:author')?.trim() || 'Human',
      date: attribute(tag, 'w:date') || new Date().toISOString(),
      text: texts.join('\n').replace(/\n+$/, ''),
      resolved: done === '1' || done === 'true',
    });
  }
  return out;
}

const TWIPS_PER_MM = 56.6929;

/** Page size, orientation and margin from the body's section properties. */
export function parsePageSetup(bodyXml: string): WriterPageSetup | null {
  const section = /<w:sectPr\b[^>]*>([\s\S]*?)<\/w:sectPr>/.exec(bodyXml);
  if (!section) return null;
  const sizeTag = /<w:pgSz\b[^>]*\/>/.exec(section[1])?.[0];
  if (!sizeTag) return null;
  const width = Number(attribute(sizeTag, 'w:w') ?? 0);
  const height = Number(attribute(sizeTag, 'w:h') ?? 0);
  if (!(width > 0) || !(height > 0)) return null;
  // Match the two page sizes HI knows about; anything else keeps the A4 default.
  const landscape = width > height;
  const longSide = Math.max(width, height);
  const shortSide = Math.min(width, height);
  const size = shortSide === 12240 && longSide === 15840 ? 'letter' : 'a4';
  const marginTag = /<w:pgMar\b[^>]*\/>/.exec(section[1])?.[0];
  const marginTwips = marginTag ? Number(attribute(marginTag, 'w:top') ?? 0) : 0;
  const marginMm =
    marginTwips > 0
      ? Math.min(50, Math.max(5, Math.round(marginTwips / TWIPS_PER_MM)))
      : 20;
  return { size, orientation: landscape ? 'landscape' : 'portrait', marginMm };
}

/** Text of the default header or footer part referenced by the section, if present. */
function readHeaderFooter(
  members: Map<string, Uint8Array>,
  bodyXml: string,
  targets: Map<string, string>,
  kind: 'headerReference' | 'footerReference',
): string | undefined {
  const tag = new RegExp(`<w:${kind}\\b[^>]*\\/>`).exec(bodyXml)?.[0];
  if (!tag) return undefined;
  const id = attribute(tag, 'r:id');
  if (!id) return undefined;
  const target = targets.get(id);
  if (!target) return undefined;
  const path = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
  const part = members.get(path);
  if (!part) return undefined;
  const texts: string[] = [];
  for (const match of xmlText(part).matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    texts.push(parseParagraphInner(match[1]).text);
  }
  return texts.join('\n').trim();
}
