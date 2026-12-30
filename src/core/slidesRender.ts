/**
 * Original SVG rendering of a Hi Slides slide: layout placeholders, background
 * and shapes. Coordinates are percentages of the slide so the same numbers
 * drive the preview and the PPTX export.
 */

import type { Slide, SlideLayout } from './slidesDocument';

export const SLIDE_LAYOUTS: readonly SlideLayout[] = [
  'title-body',
  'title-only',
  'section',
  'blank',
];

export const SLIDE_LAYOUT_LABELS: Record<SlideLayout, string> = {
  'title-body': 'Title and body',
  'title-only': 'Title only',
  section: 'Section',
  blank: 'Blank',
};

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlideLayoutFrames {
  title: Frame | null;
  body: Frame | null;
  titleAlign: 'start' | 'middle';
}

/** Placeholder geometry for each layout, in percent of the slide. */
export const SLIDE_LAYOUT_FRAMES: Record<SlideLayout, SlideLayoutFrames> = {
  'title-body': {
    title: { x: 6, y: 5, w: 88, h: 20 },
    body: { x: 6, y: 28, w: 88, h: 64 },
    titleAlign: 'start',
  },
  'title-only': {
    title: { x: 6, y: 28, w: 88, h: 30 },
    body: null,
    titleAlign: 'start',
  },
  section: {
    title: { x: 8, y: 36, w: 84, h: 22 },
    body: { x: 8, y: 60, w: 84, h: 14 },
    titleAlign: 'middle',
  },
  blank: { title: null, body: null, titleAlign: 'start' },
};

export function slideLayoutOf(slide: Pick<Slide, 'layout'>): SlideLayout {
  return slide.layout ?? 'title-body';
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Wrap text to a character budget per line, preserving explicit line breaks. */
export function wrapText(text: string, maxChars: number): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') {
      out.push('');
      continue;
    }
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      if (!line) {
        if (word.length <= limit) {
          line = word;
        } else {
          // Long word: hard split.
          let rest = word;
          while (rest.length > limit) {
            out.push(rest.slice(0, limit));
            rest = rest.slice(limit);
          }
          line = rest;
        }
      } else if (line.length + 1 + word.length <= limit) {
        line += ` ${word}`;
      } else {
        out.push(line);
        line = word.length <= limit ? word : '';
        if (word.length > limit) {
          let rest = word;
          while (rest.length > limit) {
            out.push(rest.slice(0, limit));
            rest = rest.slice(limit);
          }
          line = rest;
        }
      }
    }
    if (line || words.length === 0) out.push(line);
  }
  return out;
}

function textBlock(
  text: string,
  frame: Frame,
  fontSize: number,
  weight: 'normal' | 'bold',
  fill: string,
  anchor: 'start' | 'middle',
  width: number,
  height: number,
): string {
  if (!text.trim()) return '';
  const xPx = (frame.x / 100) * width;
  const yPx = (frame.y / 100) * height;
  const wPx = (frame.w / 100) * width;
  const hPx = (frame.h / 100) * height;
  const chars = Math.max(4, Math.floor(wPx / (fontSize * 0.55)));
  const lines: string[] = [];
  for (const line of wrapText(text, chars)) {
    lines.push(line);
    if (lines.length * fontSize * 1.3 > hPx) break;
  }
  const anchorX = anchor === 'middle' ? xPx + wPx / 2 : xPx;
  const tspans = lines
    .map((line, index) => {
      const y = yPx + fontSize + index * fontSize * 1.3;
      return `<tspan x="${anchorX.toFixed(1)}" y="${y.toFixed(1)}">${escapeXml(line)}</tspan>`;
    })
    .join('');
  return (
    `<text font-family="Calibri, Helvetica, Arial, sans-serif" font-size="${fontSize}" ` +
    `font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${tspans}</text>`
  );
}

/** Render one slide as a standalone SVG string (default 960x540, 16:9). */
export function slideToSvg(slide: Slide, width = 960, height = 540): string {
  const layout = slideLayoutOf(slide);
  const frames = SLIDE_LAYOUT_FRAMES[layout];
  const background = isHexColor(slide.background) ? slide.background : '#ffffff';
  const scale = width / 960;
  const titleSize = 34 * scale;
  const bodySize = 18 * scale;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${background}"/>`,
  ];

  if (frames.title) {
    parts.push(
      textBlock(
        slide.title,
        frames.title,
        titleSize,
        'bold',
        '#111827',
        frames.titleAlign,
        width,
        height,
      ),
    );
  }
  if (frames.body) {
    parts.push(textBlock(slide.body, frames.body, bodySize, 'normal', '#374151', 'start', width, height));
  }

  for (const shape of slide.shapes ?? []) {
    const x = (shape.x / 100) * width;
    const y = (shape.y / 100) * height;
    const w = (shape.w / 100) * width;
    const h = (shape.h / 100) * height;
    const color = isHexColor(shape.fill) ? shape.fill : '#1d4ed8';
    if (shape.kind === 'rect') {
      parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${color}"/>`);
    } else if (shape.kind === 'ellipse') {
      parts.push(
        `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${color}"/>`,
      );
    }
    if (shape.text.trim()) {
      const fontSize = Math.max(10, Math.min(bodySize, h * 0.4));
      if (shape.kind === 'text') {
        parts.push(
          textBlock(
            shape.text,
            { x: shape.x, y: shape.y, w: shape.w, h: shape.h },
            fontSize,
            'normal',
            color,
            'start',
            width,
            height,
          ),
        );
      } else {
        const chars = Math.max(2, Math.floor(w / (fontSize * 0.55)));
        const lines = wrapText(shape.text, chars).slice(0, Math.max(1, Math.floor(h / (fontSize * 1.3))));
        const tspans = lines
          .map(
            (line, index) =>
              `<tspan x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 - ((lines.length - 1) * fontSize * 1.3) / 2 + index * fontSize * 1.3 + fontSize * 0.35).toFixed(1)}">${escapeXml(line)}</tspan>`,
          )
          .join('');
        parts.push(
          `<text font-family="Calibri, Helvetica, Arial, sans-serif" font-size="${fontSize.toFixed(1)}" fill="#ffffff" text-anchor="middle">${tspans}</text>`,
        );
      }
    }
  }

  parts.push('</svg>');
  return parts.join('');
}
