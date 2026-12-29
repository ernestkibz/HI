/**
 * Page-layout PDF export (S10 DS-12). HI owns the document/frame model and
 * text flow; pdf-lib writes low-level PDF objects and embeds a bundled font.
 */
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, rgb } from 'pdf-lib';
import { flowText, type LayoutDocument } from './layout.ts';

export interface LayoutPdfOptions {
  fontBytes: Uint8Array;
  iccBytes?: Uint8Array;
  pdfx?: boolean;
  author?: string;
}

function toRgb(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = Number.parseInt(full, 16);
  if (!Number.isFinite(number)) return { r: 0, g: 0, b: 0 };
  return {
    r: ((number >> 16) & 255) / 255,
    g: ((number >> 8) & 255) / 255,
    b: (number & 255) / 255,
  };
}

function addPdfxMetadata(pdf: PDFDocument, iccBytes?: Uint8Array): void {
  if (iccBytes) {
    const iccStream = pdf.context.flateStream(iccBytes);
    const iccRef = pdf.context.register(iccStream);
    const outputIntent = pdf.context.obj({
      Type: 'OutputIntent',
      S: 'GTS_PDFX',
      OutputConditionIdentifier: 'sRGB IEC61966-2.1',
      OutputCondition: 'sRGB IEC61966-2.1',
      RegistryName: 'http://www.color.org',
      Info: 'sRGB IEC61966-2.1',
      DestOutputProfile: iccRef,
    });
    pdf.catalog.set(PDFName.of('OutputIntents'), pdf.context.obj([outputIntent]));
  }
  const xmp = [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    '<pdfxid:GTS_PDFXVersion>PDF/X-3:2002</pdfxid:GTS_PDFXVersion>',
    '<pdf:Producer>HI Layout</pdf:Producer>',
    '<dc:creator>HI Layout</dc:creator>',
    '</rdf:Description>',
    '</rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('');
  const metadata = pdf.context.stream(new TextEncoder().encode(xmp), {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(metadata));
}

/**
 * Export a layout document. With `pdfx`, the file carries PDF/X-3 metadata,
 * an sRGB OutputIntent (when supplied), embedded font subset and page TrimBox.
 * HI does not claim independent PDF/X validation; use veraPDF or a preflight
 * application for certification.
 */
export async function exportLayoutPdf(
  document: LayoutDocument,
  options: LayoutPdfOptions,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle('HI Layout export');
  pdf.setSubject('Page layout exported by HI');
  pdf.setCreator('HI Layout');
  pdf.setProducer('HI Layout');
  if (options.author) pdf.setAuthor(options.author);
  pdf.setCreationDate(new Date());
  const font = await pdf.embedFont(options.fontBytes, { subset: true });
  const ink = rgb(0.094, 0.125, 0.2);
  const accent = toRgb(document.master.accent);
  const flow = flowText(document);
  const linesByPage = new Map<number, typeof flow.lines>();
  for (const line of flow.lines) {
    const list = linesByPage.get(line.pageIndex) || [];
    list.push(line);
    linesByPage.set(line.pageIndex, list);
  }

  document.pages.forEach((page, pageIndex) => {
    const pdfPage = pdf.addPage([page.width, page.height]);
    if (options.pdfx) {
      pdfPage.setTrimBox(0, 0, page.width, page.height);
      pdfPage.setBleedBox(
        -document.bleed,
        -document.bleed,
        page.width + document.bleed,
        page.height + document.bleed,
      );
    }
    // Master items are drawn on every page.
    if (document.master.showPageNumber) {
      pdfPage.drawText(String(pageIndex + 1), {
        x: page.width - document.margins.right,
        y: document.margins.bottom / 2,
        size: 9,
        font,
        color: ink,
      });
    }
    if (document.master.brand.trim()) {
      pdfPage.drawRectangle({
        x: document.margins.left,
        y: page.height - document.margins.top + 12,
        width: 22,
        height: 4,
        color: rgb(accent.r, accent.g, accent.b),
      });
      pdfPage.drawText(document.master.brand, {
        x: document.margins.left + 30,
        y: page.height - document.margins.top + 8,
        size: 10,
        font,
        color: ink,
      });
    }
    for (const frame of page.frames) {
      pdfPage.drawRectangle({
        x: frame.x,
        y: page.height - frame.y - frame.height,
        width: frame.width,
        height: frame.height,
        borderColor: rgb(0.78, 0.83, 0.9),
        borderWidth: 0.75,
      });
    }
    for (const line of linesByPage.get(pageIndex) || []) {
      pdfPage.drawText(line.text, {
        x: line.x,
        y: page.height - line.y,
        size: 11,
        font,
        color: ink,
      });
    }
    // A small crop marker pair is part of the print marks.
    if (options.pdfx) {
      const offset = 8 + document.bleed;
      const length = 14;
      pdfPage.drawLine({
        start: { x: offset, y: offset },
        end: { x: offset + length, y: offset },
        thickness: 0.5,
        color: ink,
      });
      pdfPage.drawLine({
        start: { x: cropMarkerX(page.width, offset), y: offset },
        end: { x: cropMarkerX(page.width, offset) + length, y: offset },
        thickness: 0.5,
        color: ink,
      });
    }
  });

  if (options.pdfx) addPdfxMetadata(pdf, options.iccBytes);
  return pdf.save({ useObjectStreams: false });
}

function cropMarkerX(width: number, offset: number): number {
  return width - offset - 14;
}
