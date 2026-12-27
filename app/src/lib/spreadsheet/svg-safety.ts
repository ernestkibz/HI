/** Shared escaping/validation helpers for SVG strings that are rendered into
 * the DOM via `dangerouslySetInnerHTML`. Workbook data (chart titles, series
 * names, colors, dimensions, sparkline specs) can originate from imported
 * files, so every interpolated value must be escaped or validated here. */

/** Escape a value for use in SVG/XML text content or a double-quoted attribute. */
export function escSvg(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Validate a CSS/SVG color. Accepts hex (`#rgb`, `#rgba`, `#rrggbb`,
 * `#rrggbbaa`), `rgb()/rgba()`/`hsl()` with numeric args, or a bare CSS color
 * keyword. Anything else falls back to `fallback` so a crafted workbook cannot
 * break out of a `fill="..."`/`stroke="..."` attribute. */
export function safeSvgColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const v = value.trim();
  if (/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v)) return v;
  if (/^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.%\s,/]+\)$/i.test(v)) return v;
  if (/^[a-zA-Z]{3,20}$/.test(v)) return v;
  return fallback;
}

/** Coerce a value to a finite number, falling back when it is not numeric.
 * Prevents a crafted `width`/`height` string from injecting markup. */
export function safeSvgNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
