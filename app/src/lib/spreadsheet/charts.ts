/** HI-owned chart rendering engine (OF-15): SVG rendering, data extraction, export. */
import type { FormulaEngine } from './formula.ts';
import { FormulaError } from './formula-types.ts';
import { addressOf, parseRangeRef, type ChartSeries, type ChartSpec, type WorkbookData } from './model.ts';
import { escSvg, safeSvgColor, safeSvgNumber } from './svg-safety.ts';

export const CHART_PALETTE = ['3B82F6', 'EF4444', '10B981', 'F59E0B', '8B5CF6', 'EC4899', '06B6D4', '84CC16', 'F97316', '6366F1'];

export interface ResolvedSeries {
  name: string;
  color: string;
  type: 'column' | 'bar' | 'line' | 'area' | 'scatter' | 'pie' | 'radar';
  axis: 'primary' | 'secondary';
  marker: boolean;
  dataLabels: boolean;
  categories: string[];
  values: number[];
  trendline?: { type: string; order?: number; period?: number };
  trendlineValues?: number[];
  xValues?: number[];
}

export interface ChartData {
  categories: string[];
  series: ResolvedSeries[];
  horizontal: boolean;
  stacked: boolean;
  percentStacked: boolean;
}

function splitSheetRange(range: string, defaultSheet: number, engine: FormulaEngine): { sheet: number; ref: { r1: number; c1: number; r2: number; c2: number } } | null {
  let sheet = defaultSheet;
  let body = range.trim();
  const match = /^'((?:[^']|'')+)'!(.+)$/.exec(body) || /^([A-Za-z_][A-Za-z0-9_.]*)!(.+)$/.exec(body);
  if (match) {
    const idx = engine.findSheet(match[1].replace(/''/g, "'"));
    if (idx === null) return null;
    sheet = idx;
    body = match[2];
  }
  const ref = parseRangeRef(body);
  if (!ref) return null;
  return { sheet, ref };
}

function readSeriesValues(engine: FormulaEngine, range: string | undefined, sheetIndex: number): { categories: string[]; values: number[]; raw: (string | number | boolean)[] } {
  if (!range) return { categories: [], values: [], raw: [] };
  const parsed = splitSheetRange(range, sheetIndex, engine);
  if (!parsed) return { categories: [], values: [], raw: [] };
  const { sheet, ref } = parsed;
  const values: number[] = [];
  const categories: string[] = [];
  const raw: (string | number | boolean)[] = [];
  const byRows = ref.r2 - ref.r1 >= ref.c2 - ref.c1;
  if (byRows) {
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      let sum = 0;
      let hasNumber = false;
      let lastText = '';
      for (let c = ref.c1; c <= ref.c2; c += 1) {
        const value = engine.getFormulaValue(sheet, r, c);
        if (typeof value === 'number') {
          sum += value;
          hasNumber = true;
        } else if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) && c === ref.c1 && ref.c1 === ref.c2) {
          sum = Number(value);
          hasNumber = true;
        } else if (typeof value === 'string') lastText = value;
        else if (typeof value === 'boolean') {
          sum += value ? 1 : 0;
          hasNumber = true;
        }
      }
      values.push(hasNumber ? sum : 0);
      raw.push(lastText || (hasNumber ? sum : ''));
      categories.push(addressOf(r, ref.c1));
    }
  } else {
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const value = engine.getFormulaValue(sheet, ref.r1, c);
      if (typeof value === 'number') {
        values.push(value);
        raw.push(value);
      } else if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
        values.push(Number(value));
        raw.push(Number(value));
      } else if (typeof value === 'boolean') {
        values.push(value ? 1 : 0);
        raw.push(value ? 1 : 0);
      } else {
        values.push(0);
        raw.push(value instanceof FormulaError ? value.code : String(value));
      }
      categories.push(addressOf(ref.r1, c));
    }
  }
  return { categories, values, raw };
}

function readRangeLabels(engine: FormulaEngine, range: string | undefined, sheetIndex: number): string[] {
  if (!range) return [];
  const parsed = splitSheetRange(range, sheetIndex, engine);
  if (!parsed || !engine) return [];
  const { sheet, ref } = parsed;
  const labels: string[] = [];
  const byRows = ref.r2 - ref.r1 >= ref.c2 - ref.c1;
  if (byRows) {
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      const value = engine.getFormulaValue(sheet, r, ref.c1);
      labels.push(value instanceof FormulaError ? value.code : String(value));
    }
  } else {
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const value = engine.getFormulaValue(sheet, ref.r1, c);
      labels.push(value instanceof FormulaError ? value.code : String(value));
    }
  }
  return labels;
}

function computeTrendline(values: number[], trend: { type: string; order?: number; period?: number }): number[] {
  const n = values.length;
  const xs = values.map((_, i) => i + 1);
  const linearFit = (x: number[], y: number[]): { slope: number; intercept: number } => {
    const mx = x.reduce((a, b) => a + b, 0) / x.length;
    const my = y.reduce((a, b) => a + b, 0) / y.length;
    let num = 0;
    let den = 0;
    for (let i = 0; i < x.length; i += 1) {
      num += (x[i] - mx) * (y[i] - my);
      den += (x[i] - mx) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    return { slope, intercept: my - slope * mx };
  };
  try {
    switch (trend.type) {
      case 'linear': {
        const { slope, intercept } = linearFit(xs, values);
        return xs.map((x) => slope * x + intercept);
      }
      case 'exponential': {
        const { slope, intercept } = linearFit(xs, values.map((v) => Math.log(Math.max(v, 1e-9))));
        return xs.map((x) => Math.exp(intercept) * Math.exp(slope * x));
      }
      case 'power': {
        const valid = xs.map((x, i) => ({ x, y: values[i] })).filter((p) => p.x > 0 && p.y > 0);
        if (valid.length < 2) return values.slice();
        const { slope, intercept } = linearFit(valid.map((p) => Math.log(p.x)), valid.map((p) => Math.log(p.y)));
        return xs.map((x) => Math.exp(intercept) * Math.pow(x, slope));
      }
      case 'logarithmic': {
        const { slope, intercept } = linearFit(xs.map((x) => Math.log(x)), values);
        return xs.map((x) => intercept + slope * Math.log(x));
      }
      case 'polynomial': {
        const order = Math.max(1, Math.min(5, Math.floor(trend.order ?? 2)));
        const m = order + 1;
        const a: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
        const b = new Array<number>(m).fill(0);
        for (let i = 0; i < n; i += 1) {
          for (let p = 0; p < m; p += 1) {
            b[p] += values[i] * xs[i] ** p;
            for (let q = 0; q < m; q += 1) a[p][q] += xs[i] ** (p + q);
          }
        }
        // Gaussian elimination.
        for (let col = 0; col < m; col += 1) {
          let pivot = col;
          for (let row = col + 1; row < m; row += 1) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
          [a[col], a[pivot]] = [a[pivot], a[col]];
          [b[col], b[pivot]] = [b[pivot], b[col]];
          const div = a[col][col] || 1;
          for (let j = col; j < m; j += 1) a[col][j] /= div;
          b[col] /= div;
          for (let row = 0; row < m; row += 1) {
            if (row === col) continue;
            const factor = a[row][col];
            for (let j = col; j < m; j += 1) a[row][j] -= factor * a[col][j];
            b[row] -= factor * b[col];
          }
        }
        return xs.map((x) => b.reduce((acc, coeff, p) => acc + coeff * x ** p, 0));
      }
      case 'movingAverage': {
        const period = Math.max(1, Math.floor(trend.period ?? 2));
        return xs.map((_, i) => {
          const slice = values.slice(Math.max(0, i - period + 1), i + 1);
          return slice.reduce((a, b) => a + b, 0) / slice.length;
        });
      }
      default:
        return values.slice();
    }
  } catch {
    return values.slice();
  }
}

export function resolveChartData(workbook: WorkbookData, chart: ChartSpec, engine: FormulaEngine): ChartData {
  const sheetIndex = workbook.sheets.findIndex((s) => s.name === chart.sheet);
  const idx = sheetIndex >= 0 ? sheetIndex : 0;
  let categories: string[] = [];
  const series: ResolvedSeries[] = chart.series.map((s, i) => {
    const valuesData = readSeriesValues(engine, s.valuesRange, idx);
    const categoriesData = s.categories ? readRangeLabels(engine, s.categories, idx) : [];
    if (!categories.length && categoriesData.length) categories = categoriesData;
    if (!categories.length && valuesData.values.length) {
      categories = valuesData.values.map((_, k) => String(k + 1));
    }
    const type = s.type || (chart.type === 'combo' ? 'column' : chart.type === 'doughnut' ? 'pie' : chart.type);
    const trendline = s.trendline || (seriesDefaultTrend(chart, i));
    const trendlineValues = trendline ? computeTrendline(valuesData.values, trendline) : undefined;
    const paletteColor = `#${CHART_PALETTE[i % CHART_PALETTE.length]}`;
    const rawColor = (s.color || '').trim();
    const candidateColor = rawColor ? (rawColor.startsWith('#') ? rawColor : `#${rawColor}`) : paletteColor;
    return {
      name: s.name || `Series${i + 1}`,
      color: safeSvgColor(candidateColor, paletteColor),
      type: type as ResolvedSeries['type'],
      axis: chart.type === 'combo' ? s.axis || 'primary' : 'primary',
      marker: s.marker ?? chart.markers ?? false,
      dataLabels: s.dataLabels ?? (chart.dataLabels?.showValue || chart.dataLabels?.showPercent || chart.dataLabels?.showCategory || chart.dataLabels?.showSeriesName || false),
      categories: categoriesData.length ? categoriesData : valuesData.categories,
      values: valuesData.values,
      trendline,
      trendlineValues,
    };
  });
  return {
    categories: categories.length ? categories : Array.from({ length: Math.max(...series.map((s) => s.values.length), 0) }, (_, i) => String(i + 1)),
    series,
    horizontal: chart.type === 'bar' || series.every((s) => s.type === 'bar'),
    stacked: Boolean(chart.stacked || chart.percentStacked),
    percentStacked: Boolean(chart.percentStacked),
  };
}

function seriesDefaultTrend(chart: ChartSpec, index: number): ChartSpec['trendline'] | undefined {
  if (index === 0 && chart.trendline) return chart.trendline;
  return undefined;
}

function esc(text: string): string {
  return escSvg(text);
}

function niceStep(range: number): number {
  if (range <= 0) return 1;
  const rough = range / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  if (fraction <= 1) return power;
  if (fraction <= 2) return 2 * power;
  if (fraction <= 5) return 5 * power;
  return 10 * power;
}

interface Scale {
  min: number;
  max: number;
  y(v: number): number;
}

function makeScale(values: number[], top: number, height: number, startAtZero = true): Scale {
  let min = Math.min(...values, 0);
  let max = Math.max(...values, 0);
  if (!optionsFinite(values)) {
    min = 0;
    max = 1;
  }
  if (!startAtZero) {
    min = Math.min(...values);
    max = Math.max(...values);
  }
  if (min === max) max = min + 1;
  const step = niceStep(max - min);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  if (min === max) max = min + step;
  return { min, max, y: (v: number) => top + height - ((v - min) / (max - min)) * height };
}

function optionsFinite(values: number[]): boolean {
  if (!values.length) return false;
  return values.every((v) => Number.isFinite(v));
}

function formatAxis(value: number): string {
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1);
}

/** Render a chart to a standalone SVG string. */
export function renderChartSvg(workbook: WorkbookData, chart: ChartSpec, engine: FormulaEngine): string {
  const width = safeSvgNumber(chart.width, 640) || 640;
  const height = safeSvgNumber(chart.height, 400) || 400;
  const data = resolveChartData(workbook, chart, engine);
  const titleH = chart.title ? 28 : 10;
  const legendPos = chart.legend || 'right';
  const legendW = legendPos === 'right' ? 110 : 0;
  const legendH = legendPos === 'bottom' || legendPos === 'top' ? 28 : 0;
  const margin = { left: 56, right: 16 + legendW, top: titleH + (legendPos === 'top' ? legendH : 0), bottom: 44 + (legendPos === 'bottom' ? legendH : 0) };
  const plotX = margin.left;
  const plotY = margin.top;
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(chart.title || chart.name || 'Chart')}">`);
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`);
  if (chart.title) {
    parts.push(`<text x="${width / 2}" y="20" text-anchor="middle" font-family="system-ui,Segoe UI,sans-serif" font-size="15" font-weight="600" fill="#111827">${esc(chart.title)}</text>`);
  }

  const isPie = chart.type === 'pie' || chart.type === 'doughnut';
  const isRadar = chart.type === 'radar';
  const isScatter = chart.type === 'scatter';

  if (isPie && data.series.length) {
    const s = data.series[0];
    const total = s.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = plotX + plotW / 2;
    const cy = plotY + plotH / 2;
    const r = Math.min(plotW, plotH) / 2 - 8;
    let angle = -Math.PI / 2;
    s.values.forEach((v, i) => {
      const share = Math.max(0, v) / total;
      const end = angle + share * Math.PI * 2;
      const color = `#${CHART_PALETTE[i % CHART_PALETTE.length]}`;
      const x1 = cx + Math.cos(angle) * r;
      const y1 = cy + Math.sin(angle) * r;
      const x2 = cx + Math.cos(end) * r;
      const y2 = cy + Math.sin(end) * r;
      const large = end - angle > Math.PI ? 1 : 0;
      if (chart.exploded) {
        const mid = (angle + end) / 2;
        const ox = Math.cos(mid) * 8;
        const oy = Math.sin(mid) * 8;
        parts.push(`<path d="M ${cx + ox} ${cy + oy} L ${x1 + ox} ${y1 + oy} A ${r} ${r} 0 ${large} 1 ${x2 + ox} ${y2 + oy} Z" fill="${color}" stroke="#ffffff" stroke-width="1"/>`);
      } else {
        parts.push(`<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${color}" stroke="#ffffff" stroke-width="1"/>`);
      }
      if (chart.dataLabels?.showPercent || s.dataLabels) {
        const mid = (angle + end) / 2;
        const lx = cx + Math.cos(mid) * r * 0.68;
        const ly = cy + Math.sin(mid) * r * 0.68;
        parts.push(`<text class="chart-data-label" x="${lx}" y="${ly}" text-anchor="middle" font-size="10" fill="#ffffff">${Math.round(share * 100)}%</text>`);
      }
      angle = end;
    });
    if (chart.type === 'doughnut') parts.push(`<circle cx="${cx}" cy="${cy}" r="${r * 0.55}" fill="#ffffff"/>`);
    // Legend for pie slices.
    const legendX = width - 104;
    let ly = plotY + 6;
    data.categories.forEach((cat, i) => {
      const color = `#${CHART_PALETTE[i % CHART_PALETTE.length]}`;
      parts.push(`<rect x="${legendX}" y="${ly}" width="10" height="10" fill="${color}"/><text x="${legendX + 14}" y="${ly + 9}" font-size="11" fill="#374151">${esc(cat)}</text>`);
      ly += 18;
    });
    parts.push('</svg>');
    return parts.join('');
  }

  if (isRadar && data.series.length) {
    const cx = plotX + plotW / 2;
    const cy = plotY + plotH / 2;
    const r = Math.min(plotW, plotH) / 2 - 10;
    const n = Math.max(3, data.categories.length);
    const allVals = data.series.flatMap((s) => s.values);
    const max = Math.max(...allVals, 1);
    for (let ring = 1; ring <= 4; ring += 1) {
      const rr = (r * ring) / 4;
      const pts = Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        return `${cx + Math.cos(a) * rr},${cy + Math.sin(a) * rr}`;
      });
      parts.push(`<polygon points="${pts.join(' ')}" fill="none" stroke="#e5e7eb" stroke-width="1"/>`);
    }
    data.series.forEach((s) => {
      const pts = s.values.map((v, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        const rr = (Math.max(0, v) / max) * r;
        return `${cx + Math.cos(a) * rr},${cy + Math.sin(a) * rr}`;
      });
      parts.push(`<polygon points="${pts.join(' ')}" fill="${s.color}" fill-opacity="0.2" stroke="${s.color}" stroke-width="2"/>`);
    });
    data.categories.forEach((cat, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      parts.push(`<text x="${cx + Math.cos(a) * (r + 12)}" y="${cy + Math.sin(a) * (r + 12)}" text-anchor="middle" font-size="10" fill="#4b5563">${esc(cat)}</text>`);
    });
    appendLegend(parts, data.series, width, height, legendPos, titleH, legendH);
    parts.push('</svg>');
    return parts.join('');
  }

  const primarySeries = data.series.filter((s) => s.axis === 'primary');
  const secondarySeries = data.series.filter((s) => s.axis === 'secondary');
  const primaryValues = primarySeries.flatMap((s) => s.values);
  const secondaryValues = secondarySeries.flatMap((s) => s.values);
  let maxStack = 0;
  if (data.stacked) {
    const count = Math.max(...data.series.map((s) => s.values.length), 0);
    for (let i = 0; i < count; i += 1) {
      const pos = data.series.reduce((acc, s) => acc + Math.max(0, s.values[i] ?? 0), 0);
      const neg = data.series.reduce((acc, s) => acc + Math.min(0, s.values[i] ?? 0), 0);
      maxStack = Math.max(maxStack, pos, Math.abs(neg));
    }
  }
  const primaryScaleRange = data.stacked ? [0, data.percentStacked ? 100 : maxStack] : primaryValues.length ? primaryValues : [0, 1];
  const scale = makeScale(primaryScaleRange, plotY, plotH);
  const secondaryScale = secondaryValues.length ? makeScale(secondaryValues, plotY, plotH) : scale;

  const gridStep = niceStep(scale.max - scale.min);
  for (let tick = scale.min; tick <= scale.max + gridStep * 0.001; tick += gridStep) {
    const y = scale.y(tick);
    if (y < plotY - 1 || y > plotY + plotH + 1) continue;
    parts.push(`<line x1="${plotX}" y1="${y}" x2="${plotX + plotW}" y2="${y}" stroke="#e5e7eb" stroke-width="1"/>`);
    parts.push(`<text x="${plotX - 6}" y="${y + 3}" text-anchor="end" font-size="10" fill="#6b7280">${esc(formatAxis(tick))}</text>`);
  }
  if (secondaryValues.length) {
    const step2 = niceStep(secondaryScale.max - secondaryScale.min);
    for (let tick = secondaryScale.min; tick <= secondaryScale.max + step2 * 0.001; tick += step2) {
      const y = secondaryScale.y(tick);
      parts.push(`<text x="${plotX + plotW + 6}" y="${y + 3}" text-anchor="start" font-size="10" fill="#6b7280">${esc(formatAxis(tick))}</text>`);
    }
  }
  // Axes baseline.
  parts.push(`<line x1="${plotX}" y1="${plotY}" x2="${plotX}" y2="${plotY + plotH}" stroke="#9ca3af" stroke-width="1"/>`);
  parts.push(`<line x1="${plotX}" y1="${plotY + plotH}" x2="${plotX + plotW}" y2="${plotY + plotH}" stroke="#9ca3af" stroke-width="1"/>`);

  const categoryCount = Math.max(data.categories.length, ...data.series.map((s) => s.values.length), 1);
  const bandSize = plotW / categoryCount;
  const barGroupWidth = bandSize * 0.72;
  const nonStackedCount = Math.max(1, primarySeries.filter((s) => s.type !== 'line' && s.type !== 'area' && s.type !== 'scatter').length);

  // Draw bars and areas first, then lines.
  for (let si = 0; si < data.series.length; si += 1) {
    const s = data.series[si];
    const useScale = s.axis === 'secondary' && secondaryValues.length ? secondaryScale : scale;
    if (s.type === 'column' || s.type === 'bar') {
      const posStack = new Array<number>(categoryCount).fill(0);
      const negStack = new Array<number>(categoryCount).fill(0);
      let seriesIndex = 0;
      for (let k = 0; k < si; k += 1) {
        const prev = data.series[k];
        if (prev.axis === s.axis && (prev.type === 'column' || prev.type === 'bar')) seriesIndex += 1;
      }
      s.values.forEach((value, i) => {
        let v = value;
        let base = 0;
        if (data.percentStacked && data.stacked) {
          const total = data.series.reduce((acc, ser) => acc + Math.abs(ser.values[i] ?? 0), 0) || 1;
          v = (Math.abs(value) / total) * 100;
        }
        if (data.stacked) {
          if (v >= 0) {
            base = posStack[i];
            posStack[i] += v;
          } else {
            base = negStack[i];
            negStack[i] += v;
          }
        }
        const zeroY = useScale.y(data.stacked ? base : 0);
        const valueY = useScale.y(data.stacked ? base + v : v);
        const topY = Math.min(zeroY, valueY);
        const barH = Math.max(1, Math.abs(valueY - zeroY));
        const x = plotX + i * bandSize + (bandSize - barGroupWidth) / 2 + (data.stacked ? 0 : (barGroupWidth / nonStackedCount) * seriesIndex);
        const barW = data.stacked ? barGroupWidth : barGroupWidth / nonStackedCount;
        parts.push(`<rect class="chart-bar" data-series="${esc(s.name)}" data-index="${i}" x="${x.toFixed(2)}" y="${topY.toFixed(2)}" width="${Math.max(1, barW).toFixed(2)}" height="${barH.toFixed(2)}" fill="${s.color}"/>`);
        if (s.dataLabels) {
          const label = chart.dataLabels?.showSeriesName ? `${s.name}: ${value}` : data.percentStacked ? `${Math.round(v)}%` : String(value);
          parts.push(`<text class="chart-data-label" x="${(x + Math.max(1, barW) / 2).toFixed(2)}" y="${(topY - 4).toFixed(2)}" text-anchor="middle" font-size="9" fill="#374151">${esc(label)}</text>`);
        }
      });
    } else if (s.type === 'area') {
      const points: string[] = [];
      const zeroY = useScale.y(0);
      s.values.forEach((value, i) => {
        const x = plotX + i * bandSize + bandSize / 2;
        points.push(`${x.toFixed(2)},${useScale.y(value).toFixed(2)}`);
      });
      if (points.length) {
        parts.push(`<polygon class="chart-area" data-series="${esc(s.name)}" points="${plotX + bandSize / 2},${zeroY} ${points.join(' ')} ${plotX + (s.values.length - 1) * bandSize + bandSize / 2},${zeroY}" fill="${s.color}" fill-opacity="0.35" stroke="${s.color}" stroke-width="2"/>`);
      }
    }
    // Trendlines for column, bar and area series (line series trendlines are drawn below).
    if (s.type !== 'line' && s.trendlineValues && s.trendlineValues.length) {
      const trendPoints = s.trendlineValues.map((value, i) => {
        const x = plotX + i * bandSize + bandSize / 2;
        return `${x.toFixed(2)},${useScale.y(value).toFixed(2)}`;
      });
      parts.push(`<polyline class="chart-trendline" data-series="${esc(s.name)}" data-type="${esc(s.trendline?.type || 'linear')}" points="${trendPoints.join(' ')}" fill="none" stroke="#111827" stroke-width="1.5" stroke-dasharray="4 3"/>`);
    }
  }

  for (let si = 0; si < data.series.length; si += 1) {
    const s = data.series[si];
    const useScale = s.axis === 'secondary' && secondaryValues.length ? secondaryScale : scale;
    if (s.type === 'line') {
      const points = s.values.map((value, i) => {
        const x = plotX + i * bandSize + bandSize / 2;
        const y = useScale.y(value);
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      });
      if (points.length) {
        parts.push(`<polyline class="chart-line" data-series="${esc(s.name)}" points="${points.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.5"${s.axis === 'secondary' ? ' stroke-dasharray="6 3"' : ''}/>`);
        if (s.marker) {
          s.values.forEach((value, i) => {
            const x = plotX + i * bandSize + bandSize / 2;
            const y = useScale.y(value);
            parts.push(`<circle class="chart-marker" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.5" fill="#ffffff" stroke="${s.color}" stroke-width="2"/>`);
          });
        }
        if (s.dataLabels) {
          s.values.forEach((value, i) => {
            const x = plotX + i * bandSize + bandSize / 2;
            parts.push(`<text class="chart-data-label" x="${x.toFixed(2)}" y="${(useScale.y(value) - 8).toFixed(2)}" text-anchor="middle" font-size="9" fill="#374151">${esc(String(value))}</text>`);
          });
        }
      }
      if (s.trendlineValues && s.trendlineValues.length) {
        const trendPoints = s.trendlineValues.map((value, i) => {
          const x = plotX + i * bandSize + bandSize / 2;
          return `${x.toFixed(2)},${useScale.y(value).toFixed(2)}`;
        });
        parts.push(`<polyline class="chart-trendline" data-series="${esc(s.name)}" data-type="${esc(s.trendline?.type || 'linear')}" points="${trendPoints.join(' ')}" fill="none" stroke="#111827" stroke-width="1.5" stroke-dasharray="4 3"/>`);
      }
    } else if (s.type === 'scatter') {
      const xs = s.xValues || s.values.map((_, i) => i + 1);
      const pts = s.values.map((value, i) => {
        const x = plotX + ((xs[i] - Math.min(...xs)) / Math.max(1e-9, Math.max(...xs) - Math.min(...xs))) * plotW;
        const y = useScale.y(value);
        return `<circle class="chart-point" data-series="${esc(s.name)}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4" fill="${s.color}"/>`;
      });
      parts.push(`<g class="chart-scatter" data-series="${esc(s.name)}">${pts.join('')}</g>`);
    }
  }

  // Category labels.
  if (chart.type !== 'scatter') {
    data.categories.forEach((cat, i) => {
      const x = plotX + i * bandSize + bandSize / 2;
      if (data.horizontal) {
        parts.push(`<text x="${plotX - 4}" y="${plotY + i * bandSize + bandSize / 2 + 3}" text-anchor="end" font-size="10" fill="#4b5563">${esc(cat)}</text>`);
      } else if (categoryCount <= 24 || i % Math.ceil(categoryCount / 24) === 0) {
        parts.push(`<text x="${x.toFixed(2)}" y="${plotY + plotH + 14}" text-anchor="middle" font-size="10" fill="#4b5563">${esc(cat)}</text>`);
      }
    });
  }
  if (chart.xAxisTitle) parts.push(`<text x="${plotX + plotW / 2}" y="${height - 6}" text-anchor="middle" font-size="11" fill="#374151">${esc(chart.xAxisTitle)}</text>`);
  if (chart.yAxisTitle) parts.push(`<text x="14" y="${plotY + plotH / 2}" text-anchor="middle" font-size="11" fill="#374151" transform="rotate(-90 14 ${plotY + plotH / 2})">${esc(chart.yAxisTitle)}</text>`);

  appendLegend(parts, data.series, width, height, legendPos, titleH, legendH);
  parts.push('</svg>');
  return parts.join('');
}

function appendLegend(parts: string[], series: ResolvedSeries[], width: number, height: number, pos: string, titleH: number, legendH: number): void {
  if (pos === 'none' || !series.length) return;
  let x = 0;
  let y = 0;
  if (pos === 'right') {
    x = width - 104;
    y = titleH + 8;
    series.forEach((s, i) => {
      parts.push(`<rect x="${x}" y="${y + i * 16}" width="10" height="10" fill="${s.color}"/><text x="${x + 14}" y="${y + i * 16 + 9}" font-size="11" fill="#374151">${esc(s.name)}</text>`);
    });
  } else if (pos === 'top') {
    y = titleH - 14;
    x = 60;
    series.forEach((s, i) => {
      const lx = x + i * 130;
      parts.push(`<rect x="${lx}" y="${y}" width="10" height="10" fill="${s.color}"/><text x="${lx + 14}" y="${y + 9}" font-size="11" fill="#374151">${esc(s.name)}</text>`);
    });
  } else if (pos === 'bottom') {
    y = height - 14;
    x = 60;
    series.forEach((s, i) => {
      const lx = x + i * 130;
      parts.push(`<rect x="${lx}" y="${y}" width="10" height="10" fill="${s.color}"/><text x="${lx + 14}" y="${y + 9}" font-size="11" fill="#374151">${esc(s.name)}</text>`);
    });
  } else if (pos === 'left') {
    x = 6;
    y = titleH + 8 + legendH;
    series.forEach((s, i) => {
      parts.push(`<rect x="${x}" y="${y + i * 16}" width="10" height="10" fill="${s.color}"/><text x="${x + 14}" y="${y + i * 16 + 9}" font-size="11" fill="#374151">${esc(s.name)}</text>`);
    });
  }
}

/** Export a chart as an SVG string for download or embedding. */
export function exportChartSvg(workbook: WorkbookData, chart: ChartSpec, engine: FormulaEngine): string {
  return renderChartSvg(workbook, chart, engine);
}

/** Convert an SVG chart to a PNG data URL in a browser (returns null outside a DOM). */
export async function chartSvgToPngDataUrl(svg: string, width = 640, height = 400): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Chart SVG failed to load'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createChart(
  sheet: string,
  series: ChartSeries[],
  type: ChartSpec['type'] = 'column',
  options: Partial<ChartSpec> = {},
): ChartSpec {
  return {
    id: `chart-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: options.title || 'Chart',
    sheet,
    anchor: options.anchor || 'H2',
    type,
    series,
    legend: 'right',
    ...options,
  };
}
