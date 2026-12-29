/**
 * HI-owned page layout engine (S10 DS-12). A small frame model with linked
 * text flow and preflight. PDF serialisation lives in layout-pdf.ts.
 */

export type LayoutPreset = 'A3' | 'A4' | 'Letter' | 'Custom';

export interface LayoutMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LayoutTextFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  linked: boolean;
}

export interface LayoutPage {
  id: string;
  title: string;
  width: number;
  height: number;
  frames: LayoutTextFrame[];
}

export interface LayoutMaster {
  showPageNumber: boolean;
  brand: string;
  accent: string;
}

export interface LayoutDocument {
  preset: LayoutPreset;
  margins: LayoutMargins;
  bleed: number;
  master: LayoutMaster;
  story: string;
  pages: LayoutPage[];
}

export interface FlowLine {
  pageIndex: number;
  frameId: string;
  x: number;
  y: number;
  text: string;
}

export interface FlowResult {
  lines: FlowLine[];
  overflow: boolean;
  unplacedWords: string[];
}

export interface LayoutCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export const PAGE_PRESETS: Record<Exclude<LayoutPreset, 'Custom'>, { width: number; height: number }> = {
  A3: { width: 841.89, height: 1190.55 },
  A4: { width: 595.28, height: 841.89 },
  Letter: { width: 612, height: 792 },
};

export const DEFAULT_MARGINS: LayoutMargins = { top: 48, right: 48, bottom: 48, left: 48 };
export const FRAME_PADDING = 10;

let layoutId = 0;

export function nextLayoutId(prefix: string): string {
  layoutId += 1;
  return `${prefix}-${Date.now().toString(36)}-${layoutId}`;
}

export function presetPage(preset: Exclude<LayoutPreset, 'Custom'>, orientation: 'portrait' | 'landscape' = 'portrait'): { width: number; height: number } {
  const size = PAGE_PRESETS[preset];
  return orientation === 'landscape'
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
}

export function makeTextFrame(
  x: number,
  y: number,
  width: number,
  height: number,
  linked = true,
): LayoutTextFrame {
  return { id: nextLayoutId('frame'), x, y, width, height, linked };
}

export function makePage(
  preset: Exclude<LayoutPreset, 'Custom'> = 'A3',
  orientation: 'portrait' | 'landscape' = 'portrait',
  title = 'Untitled page',
): LayoutPage {
  const size = presetPage(preset, orientation);
  return { id: nextLayoutId('page'), title, width: size.width, height: size.height, frames: [] };
}

export const SAMPLE_STORY =
  'HI Layout is a page-layout workspace built on an HI-owned frame and text-flow model. ' +
  'This story intentionally runs past one column so that the same text continues through the linked frames. ' +
  'Use the frame tool to create a two-column A3 page, add a third frame on the next page, and the story will flow through each frame in reading order. ' +
  'Each line is measured before it is placed; the final overflow flag tells the editor that more story remains. ' +
  'The master adds the publication name and a page number without repeating those values in the page document. ' +
  'Preflight reports linked-frame overflow, page size, margin and font-embedding status before PDF export. ' +
  'Export writes a TrimBox matching the page, an OutputIntent with the embedded sRGB profile and PDF/X metadata. ' +
  'HI Layout is intentionally smaller than a general desktop-publishing application: master-item editing, image frames, paragraph style catalogs, spot colours and full PDF/X validation remain roadmap work. ' +
  'The engine still keeps the core layout concepts inspectable as ordinary TypeScript data, so additional frame types can be added without a proprietary document format. ' +
  'This paragraph adds enough words to guarantee multiple linked frames on the demonstration page and to make overflow behaviour visible when the story is edited.';

/** Demo A3 two-column page plus a third linked frame on the following page. */
export function demoLayout(): LayoutDocument {
  const page = makePage('A3', 'landscape', 'A3 feature spread');
  const columnWidth = 500;
  page.frames.push(
    makeTextFrame(48, 120, columnWidth, 150),
    makeTextFrame(642, 120, columnWidth, 150),
  );
  const next = makePage('A3', 'landscape', 'A3 continuation');
  next.frames.push(makeTextFrame(48, 120, 1094, 150));
  return {
    preset: 'A3',
    margins: { ...DEFAULT_MARGINS },
    bleed: 3,
    master: { showPageNumber: true, brand: 'HI STUDIO', accent: '#4f8cff' },
    story: SAMPLE_STORY,
    pages: [page, next],
  };
}

export function approximateTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.52;
}

function takeLine(words: string[], start: number, maxWidth: number, fontSize: number): { line: string; next: number } {
  let line = '';
  let index = start;
  while (index < words.length) {
    const candidate = line ? `${line} ${words[index]}` : words[index];
    if (line && approximateTextWidth(candidate, fontSize) > maxWidth) break;
    if (!line && approximateTextWidth(candidate, fontSize) > maxWidth) {
      // A single overlong word is split so it can still flow.
      const maxChars = Math.max(1, Math.floor(maxWidth / (fontSize * 0.52)));
      const piece = words[index].slice(0, maxChars);
      words[index] = words[index].slice(piece.length);
      return { line: piece, next: index };
    }
    line = candidate;
    index += 1;
  }
  return { line, next: index };
}

/**
 * Place words in linked frames in page order. Frames are read top-to-bottom and
 * left-to-right; unlinked frames get their own start of the story.
 */
export function flowText(
  document: LayoutDocument,
  fontSize = 11,
  lineHeight = 15,
  padding = FRAME_PADDING,
): FlowResult {
  const paragraphs = document.story.split(/\n+/);
  const words = paragraphs.flatMap((paragraph, index) =>
    paragraph.trim() ? (index === 0 ? paragraph.trim().split(/\s+/) : ['\n', ...paragraph.trim().split(/\s+/)]) : [],
  );
  const lines: FlowLine[] = [];
  let cursor = 0;
  let linkedStarted = false;
  for (let pageIndex = 0; pageIndex < document.pages.length; pageIndex += 1) {
    const page = document.pages[pageIndex];
    const frames = page.frames.slice().sort((a, b) => a.y - b.y || a.x - b.x);
    for (const frame of frames) {
      if (!frame.linked && linkedStarted) {
        // New unlinked frame: restart at the beginning of the story.
        cursor = 0;
      }
      let y = frame.y + padding;
      while (y + lineHeight <= frame.y + frame.height - padding && cursor < words.length) {
        if (words[cursor] === '\n') cursor += 1;
        if (cursor >= words.length) break;
        const { line, next } = takeLine(words, cursor, frame.width - padding * 2, fontSize);
        if (!line) {
          cursor = next;
          continue;
        }
        lines.push({
          pageIndex,
          frameId: frame.id,
          x: frame.x + padding,
          y: y + fontSize,
          text: line,
        });
        cursor = next;
        y += lineHeight;
        linkedStarted = true;
      }
      if (frame.linked && cursor >= words.length) break;
    }
    if (linkedStarted && cursor >= words.length) break;
  }
  const left = words.slice(cursor).filter((word) => word !== '\n');
  return { lines, overflow: left.length > 0, unplacedWords: left };
}

export function preflightLayout(document: LayoutDocument, fontEmbedded: boolean): LayoutCheck[] {
  const flow = flowText(document);
  const checks: LayoutCheck[] = [];
  checks.push({
    id: 'font-embedding',
    label: 'Font embedding',
    status: fontEmbedded ? 'pass' : 'fail',
    detail: fontEmbedded
      ? 'The export embeds the bundled DejaVu Sans font subset.'
      : 'No embeddable font was supplied for export.',
  });
  checks.push({
    id: 'text-overflow',
    label: 'Linked story overflow',
    status: flow.overflow ? 'fail' : 'pass',
    detail: flow.overflow
      ? `${flow.unplacedWords.length} words remain outside the linked frames.`
      : 'All story text fits the linked frame chain.',
  });
  const pageMismatch = document.pages.some(
    (page) =>
      page.frames.some(
        (frame) =>
          frame.x < document.margins.left ||
          frame.y < document.margins.top ||
          frame.x + frame.width > page.width - document.margins.right ||
          frame.y + frame.height > page.height - document.margins.bottom,
      ),
  );
  checks.push({
    id: 'margins',
    label: 'Text frames inside margins',
    status: pageMismatch ? 'warn' : 'pass',
    detail: pageMismatch
      ? 'At least one frame extends into the margin area.'
      : 'All text frames are inside the configured margins.',
  });
  const masters = document.master.brand.trim().length > 0 || document.master.showPageNumber;
  checks.push({
    id: 'master',
    label: 'Master applied',
    status: masters ? 'pass' : 'warn',
    detail: masters ? 'Brand/page-number master items are available on every page.' : 'No master items are enabled.',
  });
  checks.push({
    id: 'pages',
    label: 'Pages present',
    status: document.pages.length === 0 ? 'fail' : 'pass',
    detail: `${document.pages.length} page${document.pages.length === 1 ? '' : 's'} will be exported.`,
  });
  return checks;
}

/** Lightweight SVG preview for thumbnails and smoke checks. */
export function layoutPreviewSvg(document: LayoutDocument, pageIndex: number): string {
  const page = document.pages[pageIndex];
  if (!page) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';
  const flow = flowText(document);
  const lines = flow.lines.filter((line) => line.pageIndex === pageIndex);
  const frames = page.frames
    .map(
      (frame) =>
        `<rect x="${frame.x}" y="${frame.y}" width="${frame.width}" height="${frame.height}" fill="none" stroke="#cbd5e5" stroke-width="1"/>`,
    )
    .join('');
  const text = lines
    .map(
      (line) =>
        `<text x="${line.x}" y="${line.y}" font-family="DejaVu Sans,sans-serif" font-size="11" fill="#182033">${escapeXml(line.text)}</text>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}"><rect width="${page.width}" height="${page.height}" fill="white"/>${frames}${text}</svg>`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
