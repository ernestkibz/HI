/**
 * Original HI PDF export for Hi Slides.
 *
 * Every slide becomes one landscape 16:9 page: background color, layout
 * placeholder text, rect/ellipse/text shapes with their fills and text. Built
 * on the HI-authored PDF 1.4 assembler in pdfWriter; no third-party PDF
 * library is used. Standard Helvetica fonts are not embedded (WinAnsi only).
 */

import type { Slide, SlidesDocumentState } from './slidesDocument';
import {
  SLIDE_LAYOUT_FRAMES,
  isHexColor,
  slideLayoutOf,
  wrapText,
  type Frame,
} from './slidesRender';
import { assemblePdf, pdfString, toWinAnsi } from './pdfWriter';

/** 10 in x 5.625 in landscape page, matching the 16:9 slide preview. */
export const SLIDE_PDF_WIDTH = 720;
export const SLIDE_PDF_HEIGHT = 405;

const PREVIEW_WIDTH = 960;

export interface SlidesPdfReport {
  pages: number;
  /** Characters that are not representable in WinAnsiEncoding and became '?'. */
  replacedCharacters: number;
}

export interface SlidesPdfResult {
  bytes: Uint8Array;
  report: SlidesPdfReport;
}

function rgb(hex: string, fallback: string): [number, number, number] {
  const value = isHexColor(hex) ? hex : fallback;
  return [
    parseInt(value.slice(1, 3), 16) / 255,
    parseInt(value.slice(3, 5), 16) / 255,
    parseInt(value.slice(5, 7), 16) / 255,
  ];
}

function num(value: number, digits = 3): string {
  return Number(value.toFixed(digits)).toString();
}

function estimatedWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.5;
}

class SlidePageWriter {
  readonly lines: string[] = [];
  replacedCharacters = 0;

  /** Fill a rectangle given in top-left coordinates (PDF points). */
  rect(x: number, y: number, w: number, h: number, fill: string): void {
    const [r, g, b] = rgb(fill, '#1d4ed8');
    const py = SLIDE_PDF_HEIGHT - y - h;
    this.lines.push(`${num(r)} ${num(g)} ${num(b)} rg ${num(x)} ${num(py)} ${num(w)} ${num(h)} re f`);
  }

  /** Fill an ellipse using four cubic Bezier segments, top-left coordinates. */
  ellipse(x: number, y: number, w: number, h: number, fill: string): void {
    const [r, g, b] = rgb(fill, '#1d4ed8');
    const cx = x + w / 2;
    const cy = SLIDE_PDF_HEIGHT - (y + h / 2);
    const rx = w / 2;
    const ry = h / 2;
    const k = 0.5522847498;
    this.lines.push(
      `${num(r)} ${num(g)} ${num(b)} rg`,
      `${num(cx + rx)} ${num(cy)} m`,
      `${num(cx + rx)} ${num(cy + k * ry)} ${num(cx + k * rx)} ${num(cy + ry)} ${num(cx)} ${num(cy + ry)} c`,
      `${num(cx - k * rx)} ${num(cy + ry)} ${num(cx - rx)} ${num(cy + k * ry)} ${num(cx - rx)} ${num(cy)} c`,
      `${num(cx - rx)} ${num(cy - k * ry)} ${num(cx - k * rx)} ${num(cy - ry)} ${num(cx)} ${num(cy - ry)} c`,
      `${num(cx + k * rx)} ${num(cy - ry)} ${num(cx + rx)} ${num(cy - k * ry)} ${num(cx + rx)} ${num(cy)} c`,
      'h f',
    );
  }

  /** Draw one line of text with its baseline in top-left coordinates. */
  textLine(
    line: string,
    x: number,
    baselineTop: number,
    fontSize: number,
    bold: boolean,
    color: string,
    fallbackColor = '#111827',
  ): void {
    const encoded = toWinAnsi(line);
    this.replacedCharacters += encoded.replaced;
    const [r, g, b] = rgb(color, fallbackColor);
    const font = bold ? 'F2' : 'F1';
    this.lines.push(
      `${num(r)} ${num(g)} ${num(b)} rg BT /${font} ${num(fontSize, 2)} Tf 1 0 0 1 ${num(x)} ${num(SLIDE_PDF_HEIGHT - baselineTop)} Tm (${pdfString(encoded.value)}) Tj ET`,
    );
  }

  /** Wrap and draw a text frame in slide-percent coordinates. */
  frameText(
    text: string,
    frame: Frame,
    fontSize: number,
    bold: boolean,
    color: string,
    align: 'start' | 'middle',
  ): void {
    if (!text.trim()) return;
    const x = (frame.x / 100) * SLIDE_PDF_WIDTH;
    const y = (frame.y / 100) * SLIDE_PDF_HEIGHT;
    const w = (frame.w / 100) * SLIDE_PDF_WIDTH;
    const h = (frame.h / 100) * SLIDE_PDF_HEIGHT;
    const chars = Math.max(4, Math.floor(w / (fontSize * 0.55)));
    const lines: string[] = [];
    for (const line of wrapText(text, chars)) {
      lines.push(line);
      if (lines.length * fontSize * 1.3 > h) break;
    }
    lines.forEach((line, index) => {
      if (!line) return;
      const lineX =
        align === 'middle' ? x + w / 2 - estimatedWidth(line, fontSize) / 2 : x;
      const baseline = y + fontSize + index * fontSize * 1.3;
      this.textLine(line, lineX, baseline, fontSize, bold, color);
    });
  }

  /** Text centered inside a shape (rect/ellipse), drawn white like the preview. */
  shapeCenterText(
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    fontSize: number,
  ): void {
    if (!text.trim()) return;
    const chars = Math.max(2, Math.floor(w / (fontSize * 0.55)));
    const lines = wrapText(text, chars).slice(
      0,
      Math.max(1, Math.floor(h / (fontSize * 1.3))),
    );
    lines.forEach((line, index) => {
      if (!line) return;
      const lineX = x + w / 2 - estimatedWidth(line, fontSize) / 2;
      const baseline =
        y + h / 2 - ((lines.length - 1) * fontSize * 1.3) / 2 + index * fontSize * 1.3 + fontSize * 0.35;
      this.textLine(line, lineX, baseline, fontSize, false, '#ffffff', '#ffffff');
    });
  }
}

function drawSlide(writer: SlidePageWriter, slide: Slide): void {
  const layout = slideLayoutOf(slide);
  const frames = SLIDE_LAYOUT_FRAMES[layout];
  const scale = SLIDE_PDF_WIDTH / PREVIEW_WIDTH;
  const titleSize = 34 * scale;
  const bodySize = 18 * scale;

  // Background covers the whole page.
  writer.rect(
    0,
    0,
    SLIDE_PDF_WIDTH,
    SLIDE_PDF_HEIGHT,
    isHexColor(slide.background) ? slide.background : '#ffffff',
  );

  if (frames.title) {
    writer.frameText(slide.title, frames.title, titleSize, true, '#111827', frames.titleAlign);
  }
  if (frames.body) {
    writer.frameText(slide.body, frames.body, bodySize, false, '#374151', 'start');
  }

  for (const shape of slide.shapes ?? []) {
    const x = (shape.x / 100) * SLIDE_PDF_WIDTH;
    const y = (shape.y / 100) * SLIDE_PDF_HEIGHT;
    const w = (shape.w / 100) * SLIDE_PDF_WIDTH;
    const h = (shape.h / 100) * SLIDE_PDF_HEIGHT;
    const color = isHexColor(shape.fill) ? shape.fill : '#1d4ed8';
    if (shape.kind === 'rect') {
      writer.rect(x, y, w, h, color);
    } else if (shape.kind === 'ellipse') {
      writer.ellipse(x, y, w, h, color);
    }
    if (shape.text.trim()) {
      const fontSize = Math.max(10 * scale, Math.min(bodySize, h * 0.4));
      if (shape.kind === 'text') {
        writer.frameText(shape.text, shape, fontSize, false, color, 'start');
      } else {
        writer.shapeCenterText(shape.text, x, y, w, h, fontSize);
      }
    }
  }
}

/** Render a Hi Slides deck as PDF bytes (one 720x405 page per slide). */
export function slidesToPdf(state: SlidesDocumentState): SlidesPdfResult {
  const streams: string[] = [];
  let replacedCharacters = 0;
  for (const slide of state.slides) {
    const writer = new SlidePageWriter();
    drawSlide(writer, slide);
    replacedCharacters += writer.replacedCharacters;
    streams.push(writer.lines.join('\n'));
  }
  if (streams.length === 0) streams.push('');
  const bytes = assemblePdf(streams, SLIDE_PDF_WIDTH, SLIDE_PDF_HEIGHT);
  return {
    bytes,
    report: { pages: streams.length, replacedCharacters },
  };
}
