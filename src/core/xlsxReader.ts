/**
 * Minimal XLSX reader (original HI-authored code, no third-party library).
 *
 * Reads every worksheet of a .xlsx package into a Hi Sheets workbook: shared
 * strings, inline strings, formulas (kept as `=formula` text), booleans and
 * numbers are read as cell text. Styles, number formats and merged cells are
 * not imported. Supported native charts are read per sheet through the
 * original chart parser.
 */

import { readZip, ZipReadError } from './zipReader';
import { readXlsxCharts } from './xlsxChartReader';
import type { SheetDocumentState, SheetTab } from './sheetsDocument';
import { MAX_SHEET_NAME_LENGTH } from './sheetsDocument';

export class XlsxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XlsxReadError';
  }
}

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

const decoder = new TextDecoder('utf-8');
const xmlText = (bytes: Uint8Array | undefined): string =>
  bytes ? decoder.decode(bytes) : '';

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return match ? unescapeXml(match[1]) : null;
}

/** Shared strings table: each `<si>` may hold several `<t>` runs. */
export function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const runs = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((run) =>
      unescapeXml(run[1]),
    );
    strings.push(runs.join(''));
  }
  return strings;
}

/** Read one worksheet's cells into a grid keyed by cell reference. */
export function parseWorksheet(
  xml: string,
  sharedStrings: string[],
): Record<string, string> {
  const grid: Record<string, string> = {};

  for (const match of xml.matchAll(/<c\b([^>]*)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
    const tag = match[1] ?? match[2] ?? '';
    const inner = match[3] ?? '';
    const reference = attribute(tag, 'r');
    if (!reference) continue;
    const type = attribute(tag, 't') ?? 'n';

    let value: string;
    const formula = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(inner)?.[1];
    if (formula !== undefined && formula.trim() !== '') {
      // Keep the formula, not just its cached result, so the document stays
      // a spreadsheet after an import/export round trip.
      value = `=${unescapeXml(formula)}`;
    } else if (type === 'inlineStr') {
      value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
        .map((run) => unescapeXml(run[1]))
        .join('');
    } else {
      const raw = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
      if (type === 's') {
        value = sharedStrings[Number(raw)] ?? '';
      } else if (type === 'b') {
        value = raw === '1' ? 'TRUE' : 'FALSE';
      } else {
        value = unescapeXml(raw);
      }
    }

    if (value !== '') grid[reference.toUpperCase()] = value;
  }

  return grid;
}

export interface XlsxImport {
  state: SheetDocumentState;
  /** Name of the first sheet reported by the workbook, when present. */
  sheetName: string | null;
  /** Names of every imported sheet, in workbook order. */
  sheetNames: string[];
  /** Charts or other imported content that had to be skipped, with reasons. */
  warnings: string[];
}

function resolveWorkbookTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ['xl'];
  for (const segment of target.replace(/\\/g, '/').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > 1) parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

function readCoreTitle(members: Map<string, Uint8Array>): string | null {
  const xml = xmlText(members.get('docProps/core.xml'));
  const match = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/.exec(xml);
  const title = match ? unescapeXml(match[1]).trim() : '';
  return title || null;
}

function worksheetParts(members: Map<string, Uint8Array>): string[] {
  return [...members.keys()]
    .filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function sanitizeSheetName(raw: string, fallbackIndex: number, used: Set<string>): string {
  let base = (raw || `Sheet${fallbackIndex + 1}`)
    .trim()
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_SHEET_NAME_LENGTH);
  if (!base) base = `Sheet${fallbackIndex + 1}`;
  let name = base;
  let suffix = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base.slice(0, MAX_SHEET_NAME_LENGTH - 5)} (${suffix})`;
    suffix += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

/** Import every worksheet of a .xlsx package as a Hi Sheets workbook. */
export function readXlsx(bytes: Uint8Array): XlsxImport {
  let members: Map<string, Uint8Array>;
  try {
    members = readZip(bytes);
  } catch (error) {
    throw new XlsxReadError(
      error instanceof ZipReadError ? error.message : 'Could not open the .xlsx package',
    );
  }

  const workbook = members.get('xl/workbook.xml');
  if (!workbook) throw new XlsxReadError('The file is not an .xlsx workbook (no xl/workbook.xml)');

  const workbookXml = xmlText(workbook);
  const rels = xmlText(members.get('xl/_rels/workbook.xml.rels'));
  const relTargets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const tag = match[0];
    const id = attribute(tag, 'Id');
    const target = attribute(tag, 'Target');
    if (id && target) relTargets.set(id, resolveWorkbookTarget(target));
  }

  const allParts = worksheetParts(members);
  const usedParts = new Set<string>();
  const warnings: string[] = [];

  interface SheetSource {
    name: string;
    path: string;
  }
  const sources: SheetSource[] = [];
  const sheetTags = [...workbookXml.matchAll(/<sheet\b[^>]*>/g)].map((match) => match[0]);
  sheetTags.forEach((tag, index) => {
    const name = attribute(tag, 'name') ?? `Sheet${index + 1}`;
    const relId = attribute(tag, 'r:id');
    let path = relId ? relTargets.get(relId) : undefined;
    if (!path || !members.has(path) || usedParts.has(path)) {
      const fallback = allParts.find((part) => !usedParts.has(part));
      if (fallback) {
        path = fallback;
      } else {
        warnings.push(`Worksheet "${name}" is missing from the package and was skipped`);
        return;
      }
    }
    usedParts.add(path);
    sources.push({ name, path });
  });

  // Some minimal workbooks list no <sheet> entries; read the worksheet parts.
  if (sources.length === 0) {
    for (const [index, part] of allParts.entries()) {
      usedParts.add(part);
      sources.push({ name: `Sheet${index + 1}`, path: part });
    }
  }
  if (sources.length === 0) throw new XlsxReadError('The workbook has no worksheet');

  const sharedStrings = parseSharedStrings(xmlText(members.get('xl/sharedStrings.xml')));
  const usedNames = new Set<string>();
  const sheets: SheetTab[] = [];
  sources.forEach((source, index) => {
    const grid = parseWorksheet(xmlText(members.get(source.path)), sharedStrings);
    const chartImport = readXlsxCharts(members, source.path, source.name);
    for (const warning of chartImport.warnings) {
      warnings.push(`Sheet "${source.name}": ${warning}`);
    }
    const name = sanitizeSheetName(source.name, index, usedNames);
    sheets.push({
      id: `sheet-${index + 1}`,
      name,
      grid,
      charts: chartImport.charts,
    });
  });

  const title = readCoreTitle(members) ?? sources[0].name ?? 'Imported workbook';
  return {
    state: { title, sheets },
    sheetName: sheets[0]?.name ?? null,
    sheetNames: sheets.map((sheet) => sheet.name),
    warnings,
  };
}
