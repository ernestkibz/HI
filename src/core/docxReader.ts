/**
 * Minimal DOCX reader (M1, original HI-authored code, no third-party library).
 *
 * Reads the body paragraphs of a WordprocessingML package into Hi Writer
 * blocks. Paragraph styles map to Hi Writer styles; runs are concatenated,
 * line breaks and tabs are kept. Table structure is flattened into the cell
 * paragraphs (their text is kept, the table is not); images, headers/footers,
 * footnotes, comments, fields and character formatting are not imported. The
 * report counts what was flattened or left out so the UI can say so.
 */

import { readZip, ZipReadError } from './zipReader';
import type { WriterBlock, WriterBlockStyle, WriterDocumentState } from './writerDocument';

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
  /** Tables found in the body; their cell paragraphs are imported as flat paragraphs. */
  tables: number;
  /** Drawings/images found in the body (not imported). */
  images: number;
  /** Passages with tracked-change markers (text imported as final text). */
  revisions: number;
}

export interface DocxImport {
  state: WriterDocumentState;
  report: DocxImportReport;
}

interface RawParagraph {
  styleId: string | null;
  text: string;
}

/** Split the document body into paragraphs with their style and text. */
export function parseDocxBody(xml: string): RawParagraph[] {
  const paragraphs: RawParagraph[] = [];
  const paragraphPattern = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  for (const match of xml.matchAll(paragraphPattern)) {
    const inner = match[1];
    const styleTag = /<w:pStyle\b[^>]*\/>/.exec(inner)?.[0] ?? '';
    const styleId = styleTag ? attribute(styleTag, 'w:val') : null;
    let text = '';
    const tokenPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/?>|<w:tab\b[^>]*\/?>/g;
    for (const token of inner.matchAll(tokenPattern)) {
      if (token[1] !== undefined) text += unescapeXml(token[1]);
      else if (token[0].startsWith('<w:tab')) text += '\t';
      else text += '\n';
    }
    paragraphs.push({ styleId, text });
  }
  return paragraphs;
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

  const raw = parseDocxBody(bodyXml);
  const report: DocxImportReport = {
    paragraphs: raw.length,
    tables: (bodyXml.match(/<w:tbl\b/g) ?? []).length,
    images: (bodyXml.match(/<w:drawing\b|<w:pict\b/g) ?? []).length,
    revisions: (bodyXml.match(/<w:(?:ins|del)\b/g) ?? []).length,
  };
  if (raw.length === 0) {
    throw new DocxReadError('The document has no paragraphs to import');
  }

  const blocks: WriterBlock[] = raw.map((paragraph, index) => ({
    id: `block-${index + 1}`,
    style: writerStyleFromDocx(paragraph.styleId),
    text: paragraph.text,
  }));

  let title = '';
  const core = members.get('docProps/core.xml');
  if (core) {
    const titleXml = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/.exec(xmlText(core));
    title = titleXml ? unescapeXml(titleXml[1]).trim() : '';
  }
  if (!title) {
    const firstTitle = raw.find((paragraph) => writerStyleFromDocx(paragraph.styleId) === 'title');
    title = firstTitle?.text.trim() ?? '';
  }
  if (!title) title = 'Imported document';

  return {
    state: { title, blocks },
    report,
  };
}
