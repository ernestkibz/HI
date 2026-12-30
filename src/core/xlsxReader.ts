/**
 * Minimal XLSX reader (M1, original HI-authored code, no third-party library).
 *
 * Reads the first worksheet of a .xlsx package into a Hi Sheets grid: shared
 * strings, inline strings, formulas (kept as `=formula` text), booleans and
 * numbers are read as cell text. Styles, number formats, merged cells and
 * further sheets are not imported.
 */

import { readZip, ZipReadError } from './zipReader';
import { readXlsxCharts } from './xlsxChartReader';
import type { SheetDocumentState } from './sheetsDocument';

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
  /** Sheet name reported by the workbook, when present. */
  sheetName: string | null;
  /** Charts or other imported content that had to be skipped, with reasons. */
  warnings: string[];
}

/** Import the first worksheet of a .xlsx package as a Hi Sheets document. */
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
  const sheetTag = /<sheet\b[^>]*>/.exec(workbookXml)?.[0] ?? '';
  const sheetName = attribute(sheetTag, 'name');
  const sheetRelId = attribute(sheetTag, 'r:id');

  // Resolve the first sheet's part through the workbook relationships.
  let sheetPath: string | null = null;
  if (sheetRelId) {
    const rels = xmlText(members.get('xl/_rels/workbook.xml.rels'));
    for (const match of rels.matchAll(/<Relationship\b[^>]*\/?>/g)) {
      const tag = match[0];
      if (attribute(tag, 'Id') !== sheetRelId) continue;
      const target = attribute(tag, 'Target');
      if (!target) continue;
      sheetPath = target.startsWith('/')
        ? target.slice(1)
        : `xl/${target.replace(/^\.\//, '')}`;
      break;
    }
  }
  if (!sheetPath || !members.has(sheetPath)) {
    sheetPath = [...members.keys()].find((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name)) ?? null;
  }
  if (!sheetPath) throw new XlsxReadError('The workbook has no worksheet');

  const sharedStrings = parseSharedStrings(xmlText(members.get('xl/sharedStrings.xml')));
  const grid = parseWorksheet(xmlText(members.get(sheetPath)), sharedStrings);
  const chartImport = readXlsxCharts(members, sheetPath, sheetName ?? 'Sheet1');

  return {
    state: {
      title: sheetName ?? 'Imported sheet',
      grid,
      charts: chartImport.charts,
    },
    sheetName,
    warnings: chartImport.warnings,
  };
}
