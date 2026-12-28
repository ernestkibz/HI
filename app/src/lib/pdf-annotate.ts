/** PDF annotations: flatten page notes and region highlights into a new PDF with pdf-lib. */

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface PdfRect {
  /** Normalised 0..1 coordinates with origin at the top-left of the page. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfInkPoint {
  /** Normalised 0..1 coordinates with origin at the top-left of the page. */
  x: number;
  y: number;
}

export interface PdfAnnotation {
  id: string;
  file: string;
  page: number;
  note: string;
  created: number;
  kind?: 'note' | 'highlight' | 'ink';
  color?: string;
  rect?: PdfRect;
  /** Freehand stroke path for `ink` annotations. */
  points?: PdfInkPoint[];
  /** Ink stroke width in points. */
  width?: number;
}

const MAX_INK_POINTS = 2000;

/** Clamp freehand points to the page and cap the stored path length. */
export function normaliseInkPoints(raw: PdfInkPoint[]): PdfInkPoint[] {
  const clean: PdfInkPoint[] = [];
  for (const point of raw) {
    const x = Number(point?.x);
    const y = Number(point?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const next = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
    const last = clean[clean.length - 1];
    if (last && Math.abs(last.x - next.x) < 0.002 && Math.abs(last.y - next.y) < 0.002) continue;
    clean.push(next);
    if (clean.length >= MAX_INK_POINTS) break;
  }
  return clean;
}

function hexToRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [parseInt(clean.slice(0, 2), 16) / 255, parseInt(clean.slice(2, 4), 16) / 255, parseInt(clean.slice(4, 6), 16) / 255];
}

function asciiFold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[^\x20-\x7e\n]/g, '?')
    .replace(/\t/g, '  ');
}

function wrapLines(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = '';
    for (const word of raw.split(/\s+/)) {
      if ((line + ' ' + word).trim().length > width) {
        if (line) lines.push(line);
        line = word.slice(0, width);
      } else {
        line = (line ? `${line} ` : '') + word;
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

export async function exportAnnotatedPdf(base64: string, annotations: PdfAnnotation[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const bytes = base64ToBytes(base64);
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  let drawnNotes = 0;
  let drawnHighlights = 0;
  let drawnInk = 0;
  for (const annotation of annotations) {
    const page = pages[annotation.page - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    if (annotation.kind === 'highlight' && annotation.rect) {
      const rect = annotation.rect;
      const [r, g, b] = hexToRgb(annotation.color, [1, 0.9, 0.25]);
      const x = Math.max(0, Math.min(1, rect.x)) * width;
      const w = Math.max(0, Math.min(1, rect.w)) * width;
      const top = Math.max(0, Math.min(1, rect.y)) * height;
      const h = Math.max(0, Math.min(1, rect.h)) * height;
      if (w > 2 && h > 2) {
        page.drawRectangle({
          x,
          y: height - top - h,
          width: w,
          height: h,
          color: rgb(r, g, b),
          opacity: 0.35,
          borderColor: rgb(r, g, b),
          borderWidth: 0.8,
          borderOpacity: 0.9,
        });
        drawnHighlights += 1;
        if (annotation.note.trim()) {
          const noteText = asciiFold(`HI highlight (p.${annotation.page}): ${annotation.note.trim()}`);
          const lines = wrapLines(noteText, 70);
          page.drawText(lines.join('\n'), {
            x: Math.min(width - 180, x),
            y: Math.max(14, height - top - h - 12 * lines.length - 4),
            size: 7.5,
            font,
            color: rgb(0.18, 0.15, 0.12),
            lineHeight: 9,
          });
        }
      }
      continue;
    }
    if (annotation.kind === 'ink' && (annotation.points?.length ?? 0) > 1) {
      const points = normaliseInkPoints(annotation.points ?? []);
      const [r, g, b] = hexToRgb(annotation.color, [0.85, 0.12, 0.12]);
      const thickness = Math.max(0.5, Math.min(24, annotation.width ?? 2));
      for (let i = 1; i < points.length; i += 1) {
        const from = points[i - 1];
        const to = points[i];
        page.drawLine({
          start: { x: from.x * width, y: height - from.y * height },
          end: { x: to.x * width, y: height - to.y * height },
          thickness,
          color: rgb(r, g, b),
          opacity: 0.92,
          lineCap: 1,
        });
      }
      if (annotation.note.trim()) {
        const noteText = asciiFold(`HI ink (p.${annotation.page}): ${annotation.note.trim()}`);
        page.drawText(wrapLines(noteText, 70).join('\n'), {
          x: 18,
          y: 18,
          size: 7.5,
          font,
          color: rgb(0.2, 0.17, 0.13),
          lineHeight: 9,
        });
      }
      drawnInk += 1;
      continue;
    }
    if (!annotation.note.trim()) continue;
    const text = asciiFold(`HI note p.${annotation.page}: ${annotation.note.trim()}`);
    const lines = wrapLines(text, 42);
    const boxW = 200;
    const lineH = 9.5;
    const boxH = lines.length * lineH + 12;
    const x = Math.max(8, width - boxW - 18);
    const y = Math.max(8, height - boxH - 18 - (drawnNotes % 5) * 4);
    page.drawRectangle({
      x,
      y,
      width: boxW,
      height: boxH,
      color: rgb(1, 0.97, 0.85),
      opacity: 0.92,
      borderColor: rgb(0.7, 0.55, 0.25),
      borderWidth: 0.6,
    });
    page.drawText(lines.join('\n'), {
      x: x + 7,
      y: y + boxH - 14,
      size: 7.5,
      font,
      color: rgb(0.2, 0.17, 0.13),
      lineHeight: lineH,
    });
    drawnNotes += 1;
  }
  const out = await pdf.save({ useObjectStreams: false });
  void drawnHighlights;
  void drawnInk;
  return out;
}

/** Add PDF metadata title and page number footers. */
export async function addPageNumbersAndMetadata(base64: string, title: string): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.load(base64ToBytes(base64), { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.setTitle(asciiFold(title));
  pdf.setProducer('HI Office (pdf-lib)');
  pdf.setModificationDate(new Date());
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const { width } = page.getSize();
    const label = `${index + 1} / ${pages.length}`;
    const size = 8;
    const textWidth = font.widthOfTextAtSize(label, size);
    page.drawText(label, { x: width - textWidth - 24, y: 16, size, font, color: rgb(0.45, 0.42, 0.38) });
  });
  return pdf.save({ useObjectStreams: false });
}
