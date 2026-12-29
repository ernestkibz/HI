/** HI-owned text anchoring for PDF annotations. Page numbers are 1-based; offsets are UTF-16 positions. */

export interface AnnotationAnchor {
  quote: string;
  prefix: string;
  suffix: string;
  page: number;
  start: number;
  end: number;
}

export interface AnchorResolution {
  anchor: AnnotationAnchor;
  page: number;
  start: number;
  end: number;
  status: 'exact' | 'normalized' | 'orphan';
}

const CONTEXT = 40;
const normalise = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

export function anchorFromText(text: string, page: number, start: number, end: number): AnnotationAnchor | null {
  const from = Math.max(0, Math.min(text.length, Math.floor(start)));
  const to = Math.max(from, Math.min(text.length, Math.floor(end)));
  const quote = text.slice(from, to);
  if (!quote.trim()) return null;
  return {
    quote,
    prefix: text.slice(Math.max(0, from - CONTEXT), from),
    suffix: text.slice(to, to + CONTEXT),
    page,
    start: from,
    end: to,
  };
}

function normaliseWithMap(text: string): { text: string; map: number[] } {
  const chars: string[] = [];
  const map: number[] = [];
  let pendingSpace = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (/\s/.test(char)) {
      pendingSpace = chars.length > 0;
      continue;
    }
    if (pendingSpace) {
      chars.push(' ');
      map.push(index);
      pendingSpace = false;
    }
    chars.push(char.toLowerCase());
    map.push(index);
  }
  return { text: chars.join(''), map };
}

function locate(text: string, quote: string): { start: number; end: number; status: 'exact' | 'normalized' } | null {
  const exact = text.indexOf(quote);
  if (exact >= 0) return { start: exact, end: exact + quote.length, status: 'exact' };
  const page = normaliseWithMap(text);
  const needle = normalise(quote);
  if (!needle) return null;
  const index = page.text.indexOf(needle);
  if (index < 0) return null;
  const start = page.map[index];
  const end = page.map[index + needle.length - 1] + 1;
  return { start, end, status: 'normalized' };
}

export function reanchor(anchor: AnnotationAnchor, pageTexts: string[], tolerance = 3): AnchorResolution {
  const original = Math.max(1, Math.min(pageTexts.length || 1, Math.floor(anchor.page) || 1));
  const order = [original];
  for (let delta = 1; delta <= tolerance; delta += 1) {
    if (original - delta >= 1) order.push(original - delta);
    if (original + delta <= pageTexts.length) order.push(original + delta);
  }
  for (const page of order) {
    const found = locate(pageTexts[page - 1] ?? '', anchor.quote);
    if (!found) continue;
    return {
      anchor,
      page,
      start: found.start,
      end: found.end,
      status: found.status === 'exact' && page === original ? 'exact' : 'normalized',
    };
  }
  return { anchor, page: original, start: anchor.start, end: anchor.end, status: 'orphan' };
}
