/** Dataset analysis helpers for the Research Data tool. */
import { parseCSV } from './csv';

export interface ColumnStat {
  name: string;
  kind: 'numeric' | 'text';
  count: number;
  missing: number;
  unique: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  stdDev?: number;
  top: { value: string; count: number }[];
  numericValues: number[];
}

export interface Correlation {
  a: string;
  b: string;
  r: number;
  n: number;
}

export interface DatasetAnalysis {
  rows: number;
  columns: ColumnStat[];
  correlations: Correlation[];
  preview: string[][];
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function pearson(xs: number[], ys: number[]): number {
  if (xs.length < 2 || xs.length !== ys.length) return NaN;
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx === 0 || dy === 0 ? NaN : num / Math.sqrt(dx * dy);
}

export function analyzeDataset(text: string): DatasetAnalysis {
  const raw = parseCSV(text).filter((row) => row.some((cell) => cell.trim() !== ''));
  if (raw.length < 2) {
    return { rows: Math.max(0, raw.length - 1), columns: [], correlations: [], preview: raw.slice(0, 6) };
  }
  const header = raw[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const body = raw.slice(1);
  const columns: ColumnStat[] = header.map((name, c) => {
    const values = body.map((row) => (row[c] ?? '').trim());
    const present = values.filter((v) => v !== '');
    const numeric = present.map((v) => Number(v)).filter((n) => Number.isFinite(n));
    const isNumeric = present.length > 0 && numeric.length >= present.length * 0.6;
    const freq = new Map<string, number>();
    for (const v of present) freq.set(v, (freq.get(v) || 0) + 1);
    const top = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([value, count]) => ({ value, count }));
    const stat: ColumnStat = {
      name,
      kind: isNumeric ? 'numeric' : 'text',
      count: present.length,
      missing: values.length - present.length,
      unique: freq.size,
      top,
      numericValues: isNumeric ? numeric : [],
    };
    if (isNumeric && numeric.length) {
      const avg = mean(numeric);
      const variance = numeric.length > 1 ? numeric.reduce((sum, n) => sum + (n - avg) ** 2, 0) / (numeric.length - 1) : 0;
      stat.mean = avg;
      stat.median = median(numeric);
      stat.min = Math.min(...numeric);
      stat.max = Math.max(...numeric);
      stat.stdDev = Math.sqrt(variance);
    }
    return stat;
  });
  const numericCols = columns.filter((c) => c.kind === 'numeric' && c.numericValues.length >= 2);
  const correlations: Correlation[] = [];
  for (let i = 0; i < numericCols.length; i += 1) {
    for (let j = i + 1; j < numericCols.length; j += 1) {
      const a = numericCols[i];
      const b = numericCols[j];
      // Only correlate complete pairs for fairness on sparse data.
      const xs: number[] = [];
      const ys: number[] = [];
      body.forEach((row) => {
        const ia = header.indexOf(a.name);
        const ib = header.indexOf(b.name);
        const va = Number((row[ia] ?? '').trim());
        const vb = Number((row[ib] ?? '').trim());
        if ((row[ia] ?? '').trim() !== '' && (row[ib] ?? '').trim() !== '' && Number.isFinite(va) && Number.isFinite(vb)) {
          xs.push(va);
          ys.push(vb);
        }
      });
      const r = pearson(xs, ys);
      if (Number.isFinite(r)) correlations.push({ a: a.name, b: b.name, r, n: xs.length });
    }
  }
  return { rows: body.length, columns, correlations, preview: raw.slice(0, 6) };
}

export function histogram(values: number[], bins = 8): { label: string; count: number }[] {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return [{ label: String(min), count: values.length }];
  const width = (max - min) / bins;
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of values) {
    const idx = Math.min(bins - 1, Math.floor((value - min) / width));
    counts[idx] += 1;
  }
  return counts.map((count, index) => ({
    label: `${(min + index * width).toFixed(1)}–${(min + (index + 1) * width).toFixed(1)}`,
    count,
  }));
}

function fmt(value: number | undefined, digits = 2): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return Number(value.toFixed(digits)).toString();
}

export function analysisToMarkdown(fileName: string, data: DatasetAnalysis): string {
  const lines: string[] = [];
  lines.push(`# Dataset analysis — ${fileName}`);
  lines.push('');
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push(`- Rows: ${data.rows}`);
  lines.push(`- Columns: ${data.columns.length}`);
  lines.push('');
  lines.push('## Column summary');
  lines.push('');
  lines.push('| Column | Type | Count | Missing | Unique | Mean / median | Min / max | Std dev |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const col of data.columns) {
    lines.push(
      `| ${col.name} | ${col.kind} | ${col.count} | ${col.missing} | ${col.unique} | ${
        col.kind === 'numeric' ? `${fmt(col.mean)} / ${fmt(col.median)}` : '—'
      } | ${col.kind === 'numeric' ? `${fmt(col.min)} / ${fmt(col.max)}` : '—'} | ${col.kind === 'numeric' ? fmt(col.stdDev, 3) : '—'} |`,
    );
  }
  lines.push('');
  lines.push('## Frequencies');
  for (const col of data.columns.filter((c) => c.kind === 'text')) {
    lines.push('');
    lines.push(`### ${col.name}`);
    lines.push(col.top.map((item) => `- ${item.value}: ${item.count}`).join('\n') || '- No values');
  }
  lines.push('');
  lines.push('## Correlations (Pearson r)');
  if (!data.correlations.length) lines.push('No numeric column pairs available.');
  for (const corr of data.correlations) lines.push(`- ${corr.a} ↔ ${corr.b}: r = ${corr.r.toFixed(3)} (n = ${corr.n})`);
  lines.push('');
  lines.push('> Correlation does not show causation. Check missing data, sample size and study design before drawing conclusions.');
  return lines.join('\n') + '\n';
}
