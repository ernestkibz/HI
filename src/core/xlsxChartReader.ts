/**
 * Read native DrawingML charts from the first worksheet of an .xlsx package.
 * This is an original, dependency-free parser for the common bar, line and pie
 * chart markup HI writes and for charts produced by other spreadsheet tools.
 */

import type { SheetChart } from './sheetCharts';
import { chartRangeBounds, nextChartId } from './sheetCharts';
import { parseCellRef, colIndexToLetter } from '../utils/spreadsheetEngine';

const decoder = new TextDecoder('utf-8');

function unescapeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (match, entity: string) => {
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'amp') return '&';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(1), 10));
    return match;
  });
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}="([^"]*)"`).exec(
    tag,
  );
  return match ? unescapeXml(match[1]) : null;
}

function textOf(bytes: Uint8Array | undefined): string {
  return bytes ? decoder.decode(bytes) : '';
}

function relsPathFor(partPath: string): string {
  const slash = partPath.lastIndexOf('/');
  const dir = slash >= 0 ? partPath.slice(0, slash) : '';
  const file = slash >= 0 ? partPath.slice(slash + 1) : partPath;
  return `${dir ? `${dir}/` : ''}_rels/${file}.rels`;
}

/** Resolve an OPC relationship target against the source part. */
function resolvePart(sourcePart: string, target: string): string {
  const parts = target.startsWith('/') ? [] : sourcePart.split('/').slice(0, -1);
  for (const segment of target.replace(/\\/g, '/').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

interface Relationship {
  id: string;
  type: string;
  target: string;
}

function relationships(xml: string): Relationship[] {
  const out: Relationship[] = [];
  for (const match of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attribute(match[0], 'Id');
    const type = attribute(match[0], 'Type');
    const target = attribute(match[0], 'Target');
    if (id && type && target) out.push({ id, type, target });
  }
  return out;
}

interface Region {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

function block(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? match[1] : null;
}

function formulaOf(fragment: string | null): string | null {
  if (!fragment) return null;
  const match = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(fragment);
  return match ? unescapeXml(match[1]).trim() : null;
}

/** Strip the `c:` namespace prefix some writers put on ChartML elements. */
function stripChartPrefix(xml: string): string {
  return xml.replace(/<\/?c:/g, (token) => (token === '</c:' ? '</' : '<'));
}

/** Extract the cell region of a single-sheet chart formula, or null. */
function formulaRegion(formula: string | null, sheetName: string): Region | null {
  if (!formula) return null;
  const match = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(formula.trim());
  if (!match) return null;
  const referencedSheet = match[1] ? match[1].replace(/''/g, "'") : match[2];
  if (referencedSheet !== sheetName) return null;
  const region = match[3].replace(/\$/g, '').trim();
  if (region.includes(',')) return null;
  const [start, end] = region.includes(':') ? region.split(':') : [region, region];
  const a = parseCellRef(start ?? '');
  const b = parseCellRef(end ?? '');
  if (!a || !b || a.row < 0 || b.row < 0) return null;
  return {
    c0: Math.min(a.col, b.col),
    c1: Math.max(a.col, b.col),
    r0: Math.min(a.row, b.row),
    r1: Math.max(a.row, b.row),
  };
}

function unionRegions(regions: Region[]): Region | null {
  if (regions.length === 0) return null;
  return regions.reduce((sum, region) => ({
    c0: Math.min(sum.c0, region.c0),
    c1: Math.max(sum.c1, region.c1),
    r0: Math.min(sum.r0, region.r0),
    r1: Math.max(sum.r1, region.r1),
  }));
}

function rangeLabel(region: Region): string {
  return (
    `${colIndexToLetter(region.c0)}${region.r0 + 1}:` +
    `${colIndexToLetter(region.c1)}${region.r1 + 1}`
  );
}

function chartKind(xml: string): 'bar' | 'line' | 'pie' | null {
  const tags = new Set(
    [...xml.matchAll(/<([A-Za-z0-9]*Chart)\b/g)].map((match) => match[1]),
  );
  if (tags.size !== 1) return null;
  const [tag] = [...tags];
  if (tag === 'barChart') return 'bar';
  if (tag === 'lineChart') return 'line';
  if (tag === 'pieChart') return 'pie';
  return null;
}

function chartTitle(xml: string): string {
  const title = block(xml, 'title');
  if (!title) return '';
  const runs = [...title.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)].map((match) =>
    unescapeXml(match[1]),
  );
  if (runs.length > 0) return runs.join('');
  const value = /<c:v\b[^>]*>([\s\S]*?)<\/c:v>/.exec(title);
  return value ? unescapeXml(value[1]) : '';
}

interface ParsedChart {
  chart: SheetChart | null;
  warning: string | null;
}

function parseChart(
  xml: string,
  sheetName: string,
  existing: SheetChart[],
  source: string,
): ParsedChart {
  const doc = stripChartPrefix(xml);
  const kind = chartKind(doc);
  if (!kind) {
    return { chart: null, warning: `${source} uses an unsupported or combined chart type and was skipped` };
  }

  // HI stores the original source range as an extension so ranges containing
  // extra columns (notably for single-series pie charts) survive a round trip.
  const extension = /<hi:sourceRange\b[^>]*>/.exec(doc);
  const extensionRange = extension ? attribute(extension[0], 'range') : null;
  let region: Region | null =
    extensionRange && chartRangeBounds(extensionRange)
      ? chartRangeBounds(extensionRange)
      : null;

  if (!region) {
    const regions: Region[] = [];
    for (const match of doc.matchAll(/<ser\b[^>]*>([\s\S]*?)<\/ser>/g)) {
      const series = match[1];
      const category = formulaRegion(formulaOf(block(series, 'cat')), sheetName);
      const value = formulaRegion(formulaOf(block(series, 'val')), sheetName);
      const name = formulaRegion(formulaOf(block(series, 'tx')), sheetName);
      if (category) regions.push(category);
      if (value) regions.push(value);
      if (name) regions.push(name);
    }
    region = unionRegions(regions);
  }

  if (!region) {
    return {
      chart: null,
      warning: `${source} has no supported cell references on its sheet and was skipped`,
    };
  }

  return {
    chart: {
      id: nextChartId(existing),
      kind,
      title: chartTitle(doc),
      range: rangeLabel(region),
    },
    warning: null,
  };
}

export interface XlsxChartsImport {
  charts: SheetChart[];
  warnings: string[];
}

/** Read charts attached to one worksheet through its drawing part. */
export function readXlsxCharts(
  members: Map<string, Uint8Array>,
  sheetPath: string,
  sheetName: string,
): XlsxChartsImport {
  const charts: SheetChart[] = [];
  const warnings: string[] = [];
  const sheetRels = relationships(textOf(members.get(relsPathFor(sheetPath))));
  const drawingRels = sheetRels.filter((rel) => rel.type.endsWith('/drawing'));
  if (drawingRels.length === 0) return { charts, warnings };

  const seenRelationships = new Set<string>();
  for (const drawingRel of drawingRels) {
    const drawingPath = resolvePart(sheetPath, drawingRel.target);
    const drawingXml = textOf(members.get(drawingPath));
    if (!drawingXml) {
      warnings.push(`${drawingPath} is missing; its charts were skipped`);
      continue;
    }
    const relationshipsByDrawing = relationships(textOf(members.get(relsPathFor(drawingPath))));
    for (const match of drawingXml.matchAll(/<c:chart\b[^>]*>/g)) {
      const relId = attribute(match[0], 'r:id') ?? attribute(match[0], 'id');
      if (!relId) continue;
      const drawingKey = `${drawingPath}#${relId}`;
      if (seenRelationships.has(drawingKey)) continue;
      seenRelationships.add(drawingKey);
      const rel = relationshipsByDrawing.find((item) => item.id === relId);
      if (!rel) {
        warnings.push(`${drawingPath} chart relationship ${relId} is missing; the chart was skipped`);
        continue;
      }
      const chartPath = resolvePart(drawingPath, rel.target);
      const chartXml = textOf(members.get(chartPath));
      if (!chartXml) {
        warnings.push(`${chartPath} is missing; the chart was skipped`);
        continue;
      }
      const parsed = parseChart(chartXml, sheetName, charts, chartPath);
      if (parsed.chart) charts.push(parsed.chart);
      if (parsed.warning) warnings.push(parsed.warning);
    }
  }

  return { charts, warnings };
}
