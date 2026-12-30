/**
 * Hi Sheets chart model: chart data extracted from an evaluated cell range and
 * original SVG rendering (no charting library).
 */

import { evaluateCell, parseCellRef, type SheetResolver } from '../utils/spreadsheetEngine';

export type SheetChartKind = 'bar' | 'line' | 'pie';

export const SHEET_CHART_KINDS: readonly SheetChartKind[] = ['bar', 'line', 'pie'];

export interface SheetChart {
  id: string;
  kind: SheetChartKind;
  title: string;
  /** Range of source cells, e.g. "A1:B6". First column holds category labels. */
  range: string;
}

export interface ChartSeries {
  name: string;
  values: (number | null)[];
}

export interface ChartData {
  categories: string[];
  series: ChartSeries[];
}

export function isSheetChartKind(value: unknown): value is SheetChartKind {
  return SHEET_CHART_KINDS.includes(value as SheetChartKind);
}

export interface RangeBounds {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

/** Parse "A1:B6" into zero-based column/row bounds; null when malformed. */
export function chartRangeBounds(range: string): RangeBounds | null {
  if (typeof range !== 'string') return null;
  const parts = range.toUpperCase().split(':');
  if (parts.length !== 2) return null;
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  // parseCellRef accepts A0 as row -1; a range must name real positive rows.
  if (!a || !b || a.row < 0 || b.row < 0) return null;
  return {
    c0: Math.min(a.col, b.col),
    c1: Math.max(a.col, b.col),
    r0: Math.min(a.row, b.row),
    r1: Math.max(a.row, b.row),
  };
}

/** Pick the first free generated chart id (`chart-1`, `chart-2`, ...). */
export function nextChartId(charts: readonly SheetChart[]): string {
  const used = new Set(charts.map((chart) => chart.id));
  let index = 1;
  while (used.has(`chart-${index}`)) index += 1;
  return `chart-${index}`;
}

/**
 * Lay out a chart range: the first column categories, the remaining columns
 * series, and an optional header row detected from the value columns.
 */
export interface ChartRangeLayout {
  bounds: RangeBounds;
  hasHeaderRow: boolean;
  firstDataRow: number;
  categoryColumn: number;
  seriesColumns: number[];
}

export function chartRangeLayout(
  grid: Record<string, string>,
  range: string,
  resolver?: SheetResolver,
): ChartRangeLayout | null {
  const bounds = chartRangeBounds(range);
  if (!bounds) return null;
  const { c0, c1, r0 } = bounds;
  const valueColumns = c1 > c0 ? range2(c0 + 1, c1) : [c0];
  const hasHeaderRow =
    c1 > c0 &&
    valueColumns.every((col) => {
      const value = evaluateCell(`${columnName(col)}${r0 + 1}`, grid, new Set(), resolver);
      return typeof value === 'string' && value.trim() !== '';
    });
  return {
    bounds,
    hasHeaderRow,
    firstDataRow: hasHeaderRow ? r0 + 1 : r0,
    categoryColumn: c0,
    seriesColumns: valueColumns,
  };
}

const isNumber = (value: string | number | null): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * Read chart categories and series from a range. The first column is the
 * category axis; the remaining columns are series. A first row whose value
 * cells are all text is treated as a header row (series names).
 */
export function chartData(
  grid: Record<string, string>,
  range: string,
  resolver?: SheetResolver,
): ChartData | null {
  const layout = chartRangeLayout(grid, range, resolver);
  if (!layout) return null;
  const { bounds, hasHeaderRow, firstDataRow, categoryColumn, seriesColumns } = layout;
  const { r0, r1 } = bounds;
  const read = (col: number, row: number) =>
    evaluateCell(`${columnName(col)}${row + 1}`, grid, new Set(), resolver);

  const categories: string[] = [];
  const rows: number[] = [];
  for (let row = firstDataRow; row <= r1; row += 1) {
    rows.push(row);
    const raw = read(categoryColumn, row);
    categories.push(typeof raw === 'number' ? String(raw) : raw);
  }
  if (rows.length === 0) return null;
  const multipleColumns = bounds.c1 > bounds.c0;
  const series: ChartSeries[] = seriesColumns.map((col) => {
    const name = hasHeaderRow
      ? String(read(col, r0))
      : multipleColumns
        ? `Series ${columnName(col)}`
        : `Values`;
    return {
      name,
      values: rows.map((row) => {
        const value = read(col, row);
        return isNumber(value) ? value : null;
      }),
    };
  });
  return { categories, series };
}

function range2(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i += 1) out.push(i);
  return out;
}

function columnName(col: number): string {
  let name = '';
  let n = col + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

const PALETTE = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#be185d', '#4d7c0f'];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  return Math.ceil(value / magnitude) * magnitude;
}

/** Render any chart kind to an SVG string (default 480x280). */
export function sheetChartSvg(
  chart: Pick<SheetChart, 'kind' | 'title'>,
  data: ChartData,
  width = 480,
  height = 280,
): string {
  const left = 44;
  const right = 12;
  const top = chart.title ? 34 : 14;
  const bottom = 42;
  const plotW = Math.max(1, width - left - right);
  const plotH = Math.max(1, height - top - bottom);
  const title = chart.title
    ? `<text x="${width / 2}" y="20" text-anchor="middle" font-size="14" font-weight="bold" fill="#111827">${escapeXml(chart.title)}</text>`
    : '';
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Helvetica, Arial, sans-serif">`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
  ];
  if (title) parts.push(title);

  if (data.categories.length === 0) {
    parts.push(
      `<text x="${width / 2}" y="${top + plotH / 2}" text-anchor="middle" font-size="12" fill="#6b7280">No chart data</text>`,
    );
    parts.push('</svg>');
    return parts.join('');
  }

  if (chart.kind === 'pie') {
    const values = (data.series[0]?.values ?? []).map((value) => Math.max(0, value ?? 0));
    const total = values.reduce((sum, value) => sum + value, 0);
    const cx = width / 2;
    const cy = top + plotH / 2;
    const r = Math.min(plotW, plotH) / 2 - 6;
    let angle = -Math.PI / 2;
    values.forEach((value, index) => {
      if (total <= 0 || value <= 0) return;
      const sweep = (value / total) * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      angle += sweep;
      const x2 = cx + r * Math.cos(angle);
      const y2 = cy + r * Math.sin(angle);
      const large = sweep > Math.PI ? 1 : 0;
      parts.push(
        `<path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${PALETTE[index % PALETTE.length]}" stroke="#ffffff" stroke-width="1"/>`,
      );
    });
    if (total <= 0) {
      parts.push(
        `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="12" fill="#6b7280">No numeric data</text>`,
      );
    }
    data.categories.forEach((category, index) => {
      const y = top + 12 + index * 14;
      if (y > height - 8) return;
      parts.push(
        `<rect x="${right}" y="${y - 8}" width="8" height="8" fill="${PALETTE[index % PALETTE.length]}"/>` +
          `<text x="${right + 12}" y="${y}" font-size="10" fill="#374151">${escapeXml(category.slice(0, 18))}</text>`,
      );
    });
    parts.push('</svg>');
    return parts.join('');
  }

  const numeric = data.series.flatMap((s) => s.values.filter(isNumber));
  if (numeric.length === 0) {
    parts.push(
      `<text x="${width / 2}" y="${top + plotH / 2}" text-anchor="middle" font-size="12" fill="#6b7280">No numeric data in range</text>`,
    );
    parts.push('</svg>');
    return parts.join('');
  }
  const max = niceMax(Math.max(0, ...numeric));
  const min = Math.min(0, ...numeric);
  const span = max - min || 1;
  const yOf = (value: number) => top + plotH - ((value - min) / span) * plotH;
  const xOf = (index: number) => left + ((index + 0.5) / data.categories.length) * plotW;

  // Horizontal grid lines and y-axis labels.
  for (let step = 0; step <= 4; step += 1) {
    const value = min + (span * step) / 4;
    const y = yOf(value);
    parts.push(
      `<line x1="${left}" y1="${y.toFixed(1)}" x2="${left + plotW}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>` +
        `<text x="${left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#6b7280">${Number.isInteger(value) ? value : value.toFixed(1)}</text>`,
    );
  }

  if (chart.kind === 'bar') {
    const groupW = plotW / data.categories.length;
    const barW = Math.max(2, (groupW * 0.7) / Math.max(1, data.series.length));
    data.series.forEach((series, sIndex) => {
      series.values.forEach((value, index) => {
        if (!isNumber(value)) return;
        const x = left + index * groupW + (groupW - barW * data.series.length) / 2 + sIndex * barW;
        const y = value >= 0 ? yOf(value) : yOf(0);
        const h = Math.abs(yOf(value) - yOf(0));
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" fill="${PALETTE[sIndex % PALETTE.length]}"/>`,
        );
      });
    });
  } else {
    data.series.forEach((series, sIndex) => {
      const points: string[] = [];
      let segment: string[] = [];
      series.values.forEach((value, index) => {
        if (isNumber(value)) {
          segment.push(`${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`);
        } else if (segment.length > 0) {
          points.push(`<polyline points="${segment.join(' ')}" fill="none" stroke="${PALETTE[sIndex % PALETTE.length]}" stroke-width="2"/>`);
          segment = [];
        }
      });
      if (segment.length > 0) {
        points.push(`<polyline points="${segment.join(' ')}" fill="none" stroke="${PALETTE[sIndex % PALETTE.length]}" stroke-width="2"/>`);
      }
      parts.push(points.join(''));
      series.values.forEach((value, index) => {
        if (!isNumber(value)) return;
        parts.push(
          `<circle cx="${xOf(index).toFixed(1)}" cy="${yOf(value).toFixed(1)}" r="2.5" fill="${PALETTE[sIndex % PALETTE.length]}"/>`,
        );
      });
    });
  }

  // X labels (every category; shortened to fit).
  const labelEvery = Math.max(1, Math.ceil(data.categories.length / 12));
  data.categories.forEach((category, index) => {
    if (index % labelEvery !== 0) return;
    parts.push(
      `<text x="${xOf(index).toFixed(1)}" y="${(top + plotH + 14).toFixed(1)}" text-anchor="middle" font-size="9" fill="#374151">${escapeXml(category.slice(0, 8))}</text>`,
    );
  });
  parts.push(
    `<line x1="${left}" y1="${top + plotH}" x2="${left + plotW}" y2="${top + plotH}" stroke="#9ca3af" stroke-width="1"/>`,
  );

  // Legend.
  data.series.forEach((series, sIndex) => {
    const y = height - 8;
    const x = left + sIndex * 96;
    if (x + 80 > width) return;
    parts.push(
      `<rect x="${x}" y="${y - 8}" width="8" height="8" fill="${PALETTE[sIndex % PALETTE.length]}"/>` +
        `<text x="${x + 12}" y="${y}" font-size="9" fill="#374151">${escapeXml(series.name.slice(0, 12))}</text>`,
    );
  });

  parts.push('</svg>');
  return parts.join('');
}
