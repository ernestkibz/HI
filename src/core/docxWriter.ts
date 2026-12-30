/**
 * Minimal DOCX writer (M1, original HI-authored code, no third-party library).
 *
 * Produces a WordprocessingML package from a Hi Writer document: one paragraph
 * per text block, mapped to Title / Subtitle / Heading 1-3 / Quote / Normal
 * styles, a plain bordered table per table block, and an inline picture (PNG,
 * JPEG or GIF stored in the document) per image block. Character formatting,
 * headers and footers are not part of the Hi Writer model.
 */

import type { WriterBlockStyle, WriterComment, WriterDocumentState, WriterImage } from './writerDocument';
import { writerPageSetup } from './writerDocument';
import { base64ToBytes, imageFormat } from './imageData';
import { buildZip, xmlEscape } from './xlsxWriter';

const xml = (text: string): Uint8Array => new TextEncoder().encode(text);

const DOCX_STYLE: Partial<Record<WriterBlockStyle, string>> = {
  title: 'Title',
  subtitle: 'Subtitle',
  h1: 'Heading1',
  h2: 'Heading2',
  h3: 'Heading3',
  quote: 'Quote',
  bullet: 'ListBullet',
  numbered: 'ListNumber',
};

const DOCX_LIST_NUM: Partial<Record<WriterBlockStyle, string>> = {
  bullet: '1',
  numbered: '2',
};

/**
 * One wordprocessingml paragraph; text newlines become line breaks.
 * Comment ids wrap the paragraph with commentRangeStart/End and a reference run.
 */
export function writerBlockToParagraphXml(
  style: WriterBlockStyle,
  text: string,
  commentIds: number[] = [],
): string {
  const styleId = DOCX_STYLE[style];
  const numId = DOCX_LIST_NUM[style];
  const pPr = styleId
    ? `<w:pPr><w:pStyle w:val="${styleId}"/>` +
      (numId ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` : '') +
      '</w:pPr>'
    : '';
  const starts = commentIds.map((id) => `<w:commentRangeStart w:id="${id}"/>`).join('');
  const ends = commentIds
    .map(
      (id) =>
        `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`,
    )
    .join('');
  if (!text) return `<w:p>${pPr}${starts}${ends}</w:p>`;

  const runs = text
    .split('\n')
    .map(
      (line, index) =>
        `${index > 0 ? '<w:r><w:br/></w:r>' : ''}` +
        (line ? `<w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>` : ''),
    )
    .join('');
  return `<w:p>${pPr}${starts}${runs}${ends}</w:p>`;
}

export interface NumberedDocxComment {
  id: number;
  comment: WriterComment;
}

/** Comments on existing blocks (paragraphs, tables and images), numbered for comments.xml. */
export function collectDocxComments(state: WriterDocumentState): NumberedDocxComment[] {
  const out: NumberedDocxComment[] = [];
  for (const comment of state.comments ?? []) {
    const block = state.blocks.find((item) => item.id === comment.blockId);
    if (!block) continue;
    out.push({ id: out.length, comment });
  }
  return out;
}

function initialsOf(author: string): string {
  const initials = author
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 4)
    .toUpperCase();
  return initials || 'HI';
}

/** word/comments.xml: every exported comment with author, date and resolved flag. */
export function commentsXml(comments: NumberedDocxComment[]): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" ' +
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w15">' +
    comments
      .map(({ id, comment }) =>
        `<w:comment w:id="${id}" w:author="${xmlEscape(comment.author)}" ` +
        `w:date="${xmlEscape(comment.createdAt)}" w:initials="${xmlEscape(initialsOf(comment.author))}"` +
        `${comment.resolved ? ' w15:done="1"' : ''}>` +
        `${writerBlockToParagraphXml('normal', comment.text)}</w:comment>`,
      )
      .join('') +
    '</w:comments>'
  );
}

const TABLE_BORDERS =
  '<w:tblBorders>' +
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`)
    .join('') +
  '</w:tblBorders>';

/** One table as WordprocessingML: fixed equal column widths, simple borders. */
export function writerTableToXml(rows: string[][], commentIds: number[] = []): string {
  const columns = rows[0]?.length ?? 0;
  const width = Math.floor(9026 / Math.max(columns, 1));
  const grid = '<w:tblGrid>' + Array.from({ length: columns }, () => `<w:gridCol w:w="${width}"/>`).join('') + '</w:tblGrid>';
  const body = rows
    .map(
      (row) =>
        '<w:tr>' +
        row
          .map(
            (cell) =>
              '<w:tc><w:tcPr>' +
              `<w:tcW w:w="${width}" w:type="dxa"/>` +
              '</w:tcPr>' +
              writerBlockToParagraphXml('normal', cell) +
              '</w:tc>',
          )
          .join('') +
        '</w:tr>',
    )
    .join('');
  const starts = commentIds.map((id) => `<w:commentRangeStart w:id="${id}"/>`).join('');
  const ends = commentIds.length
    ? `<w:p>${commentIds
        .map(
          (id) =>
            `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`,
        )
        .join('')}</w:p>`
    : '';
  return `${starts}<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${TABLE_BORDERS}</w:tblPr>${grid}${body}</w:tbl>${ends}`;
}

export interface DocxWriteContext {
  imageRelationships: string[];
  media: { name: string; bytes: Uint8Array }[];
  imageTypes: Map<string, string>;
  nextRelationship: number;
  imageCount: number;
  /** Relationship id for word/header1.xml when the document has a header. */
  headerRelationshipId?: string;
  /** Relationship id for word/footer1.xml when the document has a footer. */
  footerRelationshipId?: string;
}

/** Collect the parts an image needs while the document body is being built. */
export function createDocxWriteContext(): DocxWriteContext {
  return {
    imageRelationships: [],
    media: [],
    imageTypes: new Map(),
    nextRelationship: 2,
    imageCount: 0,
  };
}

const EMU_PER_PIXEL = 9525;

/** One inline picture paragraph, registering its media part and relationship. */
function writerImageToXml(
  image: WriterImage,
  context: DocxWriteContext,
  commentIds: number[] = [],
): string {
  const { extension, contentType } = imageFormat(image.mime);
  context.imageCount += 1;
  const number = context.imageCount;
  const rid = `rId${context.nextRelationship++}`;
  const name = `image${number}.${extension}`;
  context.media.push({ name, bytes: base64ToBytes(image.data) });
  context.imageTypes.set(extension, contentType);
  context.imageRelationships.push(
    `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`,
  );
  const cx = Math.round(image.widthPx * EMU_PER_PIXEL);
  const cy = Math.round(image.heightPx * EMU_PER_PIXEL);
  const starts = commentIds.map((id) => `<w:commentRangeStart w:id="${id}"/>`).join('');
  const ends = commentIds
    .map(
      (id) =>
        `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`,
    )
    .join('');
  return (
    `<w:p>${starts}<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${number}" name="Picture ${number}" descr="${xmlEscape(image.alt)}"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic><pic:nvPicPr>' +
    `<pic:cNvPr id="${number}" name="Picture ${number}"/><pic:cNvPicPr/>` +
    '</pic:nvPicPr>' +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/>' +
    `<a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
    '</pic:pic></a:graphicData></a:graphic>' +
    `</wp:inline></w:drawing></w:r>${ends}</w:p>`
  );
}

export function writerToDocumentXml(
  state: WriterDocumentState,
  context: DocxWriteContext = createDocxWriteContext(),
): string {
  const commentIdsByBlock = new Map<string, number[]>();
  for (const { id, comment } of collectDocxComments(state)) {
    const ids = commentIdsByBlock.get(comment.blockId) ?? [];
    ids.push(id);
    commentIdsByBlock.set(comment.blockId, ids);
  }
  const body = state.blocks
    .map((block) => {
      const commentIds = commentIdsByBlock.get(block.id) ?? [];
      if (block.image) return writerImageToXml(block.image, context, commentIds);
      if (block.table) return writerTableToXml(block.table.rows, commentIds);
      return writerBlockToParagraphXml(block.style, block.text, commentIds);
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<w:body>${body}` +
    writerSectionXml(state, context) +
    '</w:body></w:document>'
  );
}

/** Section properties: page size/orientation, margins and header/footer references. */
export function writerSectionXml(state: WriterDocumentState, context: DocxWriteContext): string {
  const page = writerPageSetup(state);
  const width = page.size === 'letter' ? 12240 : 11906;
  const height = page.size === 'letter' ? 15840 : 16838;
  const pageWidth = page.orientation === 'landscape' ? height : width;
  const pageHeight = page.orientation === 'landscape' ? width : height;
  // 1 mm = 56.6929 twips.
  const margin = Math.round(page.marginMm * 56.6929);
  const reference = (id: string | undefined, tag: 'headerReference' | 'footerReference') =>
    id ? `<w:${tag} w:type="default" r:id="${id}"/>` : '';
  return (
    '<w:sectPr>' +
    reference(context.headerRelationshipId, 'headerReference') +
    reference(context.footerRelationshipId, 'footerReference') +
    `<w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"${
      page.orientation === 'landscape' ? ' w:orient="landscape"' : ''
    }/>` +
    `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="708" w:footer="708" w:gutter="0"/>` +
    '</w:sectPr>'
  );
}

function styleXml(id: string, name: string, size: number, bold: boolean, italic: boolean, color: string): string {
  return (
    `<w:style w:type="paragraph" w:styleId="${id}">` +
    `<w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    '<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>' +
    '<w:rPr>' +
    (bold ? '<w:b/>' : '') +
    (italic ? '<w:i/>' : '') +
    `<w:color w:val="${color}"/>` +
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` +
    '</w:rPr></w:style>'
  );
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr>' +
  '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' +
  '<w:sz w:val="22"/><w:szCs w:val="22"/>' +
  '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  styleXml('Title', 'Title', 56, true, false, '111111') +
  styleXml('Subtitle', 'Subtitle', 32, false, false, '555555') +
  styleXml('Heading1', 'heading 1', 36, true, false, '1F3864') +
  styleXml('Heading2', 'heading 2', 30, true, false, '1F3864') +
  styleXml('Heading3', 'heading 3', 26, true, false, '1F3864') +
  styleXml('Quote', 'Quote', 22, false, true, '444444') +
  styleXml('ListBullet', 'List Bullet', 22, false, false, '111111') +
  styleXml('ListNumber', 'List Number', 22, false, false, '111111') +
  '</w:styles>';

const NUMBERING =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>' +
  '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/>' +
  '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>' +
  '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>' +
  '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/>' +
  '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>' +
  '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
  '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
  '</w:numbering>';

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '</Types>';

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>';

const DOCUMENT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

/** Export a Hi Writer document as .docx bytes. */
export function writerToDocx(state: WriterDocumentState): Uint8Array {
  const context = createDocxWriteContext();
  const headerText = (state.header ?? '').trim();
  const footerText = (state.footer ?? '').trim();
  if (headerText) context.headerRelationshipId = `rId${context.nextRelationship++}`;
  if (footerText) context.footerRelationshipId = `rId${context.nextRelationship++}`;
  const documentXml = writerToDocumentXml(state, context);
  const exportedComments = collectDocxComments(state);
  const hasLists = state.blocks.some(
    (block) => block.style === 'bullet' || block.style === 'numbered',
  );
  const extraOverrides =
    (exportedComments.length > 0
      ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>'
      : '') +
    (headerText
      ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
      : '') +
    (footerText
      ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
      : '') +
    (hasLists
      ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
      : '');
  const contentTypes = CONTENT_TYPES.replace(
    '</Types>',
    [...context.imageTypes]
      .map(([extension, type]) => `<Default Extension="${extension}" ContentType="${type}"/>`)
      .join('') +
      extraOverrides +
      '</Types>',
  );
  const extraRelationships =
    (exportedComments.length > 0
      ? '<Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>'
      : '') +
    (context.headerRelationshipId
      ? `<Relationship Id="${context.headerRelationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`
      : '') +
    (context.footerRelationshipId
      ? `<Relationship Id="${context.footerRelationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`
      : '') +
    (hasLists
      ? '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'
      : '');
  const documentRels = DOCUMENT_RELS.replace(
    '</Relationships>',
    context.imageRelationships.join('') + extraRelationships + '</Relationships>',
  );
  return buildZip([
    { name: '[Content_Types].xml', data: xml(contentTypes) },
    { name: '_rels/.rels', data: xml(ROOT_RELS) },
    { name: 'word/document.xml', data: xml(documentXml) },
    { name: 'word/styles.xml', data: xml(STYLES) },
    { name: 'word/_rels/document.xml.rels', data: xml(documentRels) },
    ...(headerText
      ? [{ name: 'word/header1.xml', data: xml(headerOrFooterXml('hdr', headerText)) }]
      : []),
    ...(footerText
      ? [{ name: 'word/footer1.xml', data: xml(headerOrFooterXml('ftr', footerText)) }]
      : []),
    ...(hasLists ? [{ name: 'word/numbering.xml', data: xml(NUMBERING) }] : []),
    ...(exportedComments.length > 0
      ? [{ name: 'word/comments.xml', data: xml(commentsXml(exportedComments)) }]
      : []),
    ...context.media.map((part) => ({ name: `word/media/${part.name}`, data: part.bytes })),
  ]);
}

/** Header or footer part XML: one normal paragraph holding the running text. */
function headerOrFooterXml(kind: 'hdr' | 'ftr', text: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:${kind} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    writerBlockToParagraphXml('normal', text) +
    `</w:${kind}>`
  );
}
