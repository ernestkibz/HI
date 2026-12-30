/**
 * Minimal DOCX writer (M1, original HI-authored code, no third-party library).
 *
 * Produces a WordprocessingML package from a Hi Writer document: one paragraph
 * per text block, mapped to Title / Subtitle / Heading 1-3 / Quote / Normal
 * styles, a plain bordered table per table block, and an inline picture (PNG,
 * JPEG or GIF stored in the document) per image block. Character formatting,
 * headers and footers are not part of the Hi Writer model.
 */

import type { WriterBlockStyle, WriterDocumentState, WriterImage } from './writerDocument';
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
};

/** One wordprocessingml paragraph; text newlines become line breaks. */
export function writerBlockToParagraphXml(style: WriterBlockStyle, text: string): string {
  const styleId = DOCX_STYLE[style];
  const pPr = styleId ? `<w:pPr><w:pStyle w:val="${styleId}"/></w:pPr>` : '';
  if (!text) return `<w:p>${pPr}</w:p>`;

  const runs = text
    .split('\n')
    .map(
      (line, index) =>
        `${index > 0 ? '<w:r><w:br/></w:r>' : ''}` +
        (line ? `<w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>` : ''),
    )
    .join('');
  return `<w:p>${pPr}${runs}</w:p>`;
}

const TABLE_BORDERS =
  '<w:tblBorders>' +
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`)
    .join('') +
  '</w:tblBorders>';

/** One table as WordprocessingML: fixed equal column widths, simple borders. */
export function writerTableToXml(rows: string[][]): string {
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
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${TABLE_BORDERS}</w:tblPr>${grid}${body}</w:tbl>`;
}

export interface DocxWriteContext {
  imageRelationships: string[];
  media: { name: string; bytes: Uint8Array }[];
  imageTypes: Map<string, string>;
  nextRelationship: number;
  imageCount: number;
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
function writerImageToXml(image: WriterImage, context: DocxWriteContext): string {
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
  return (
    '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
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
    '</wp:inline></w:drawing></w:r></w:p>'
  );
}

export function writerToDocumentXml(
  state: WriterDocumentState,
  context: DocxWriteContext = createDocxWriteContext(),
): string {
  const body = state.blocks
    .map((block) => {
      if (block.image) return writerImageToXml(block.image, context);
      if (block.table) return writerTableToXml(block.table.rows);
      return writerBlockToParagraphXml(block.style, block.text);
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
    '<w:sectPr>' +
    '<w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' +
    '</w:sectPr>' +
    '</w:body></w:document>'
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
  '</w:styles>';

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
  const documentXml = writerToDocumentXml(state, context);
  const contentTypes = CONTENT_TYPES.replace(
    '</Types>',
    [...context.imageTypes]
      .map(([extension, type]) => `<Default Extension="${extension}" ContentType="${type}"/>`)
      .join('') + '</Types>',
  );
  const documentRels = DOCUMENT_RELS.replace(
    '</Relationships>',
    context.imageRelationships.join('') + '</Relationships>',
  );
  return buildZip([
    { name: '[Content_Types].xml', data: xml(contentTypes) },
    { name: '_rels/.rels', data: xml(ROOT_RELS) },
    { name: 'word/document.xml', data: xml(documentXml) },
    { name: 'word/styles.xml', data: xml(STYLES) },
    { name: 'word/_rels/document.xml.rels', data: xml(documentRels) },
    ...context.media.map((part) => ({ name: `word/media/${part.name}`, data: part.bytes })),
  ]);
}
