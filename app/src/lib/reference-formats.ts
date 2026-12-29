/** HI-owned reference import formats beyond BibTeX/RIS/CSL JSON. */
import { EMPTY_REFERENCE, parseBibtex, type Reference } from './bibtex.ts';
import { parseCslJson, parseRis, referenceKey } from './references.ts';
import { parseXml, type XmlElement } from './xml-lite.ts';

export type ReferenceFormat = 'bibtex' | 'ris' | 'csl' | 'endnote' | 'endnote-xml' | 'medline' | 'marcxml' | 'unknown';

const localName = (element: XmlElement) => element.name.split(':').pop()?.toLowerCase() ?? element.name.toLowerCase();

function descendants(element: XmlElement, name: string): XmlElement[] {
  const found: XmlElement[] = [];
  const walk = (node: XmlElement) => {
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (localName(child) === name) found.push(child);
      walk(child);
    }
  };
  walk(element);
  return found;
}

function textOf(element: XmlElement | undefined): string {
  if (!element) return '';
  return element.children
    .map((child) => {
      if (child.type === 'text') return child.text;
      return textOf(child);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstText(element: XmlElement, name: string): string {
  return textOf(descendants(element, name)[0]);
}

function makeReference(fields: Partial<Reference>, used: Set<string>): Reference | null {
  const title = (fields.title ?? '').trim();
  if (!title) return null;
  const authors = (fields.authors ?? '').trim();
  const year = (fields.year ?? '').trim().match(/\d{4}/)?.[0] ?? '';
  return {
    ...EMPTY_REFERENCE,
    ...fields,
    title,
    authors,
    year,
    key: (fields.key ?? '').trim() || referenceKey(authors, year, title, used),
  };
}

const ENDNOTE_TYPES: Record<string, string> = {
  'journal article': 'article',
  book: 'book',
  'book section': 'incollection',
  'conference paper': 'inproceedings',
  'conference proceedings': 'inproceedings',
  thesis: 'phdthesis',
  report: 'techreport',
  'web page': 'misc',
  'electronic article': 'article',
  dataset: 'misc',
  patent: 'misc',
  manuscript: 'unpublished',
};

/** EndNote tagged text (.enw): `%T` title, `%A` author, ... one record per blank line. */
export function parseEndNoteEnw(text: string): Reference[] {
  const refs: Reference[] = [];
  const used = new Set<string>();
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const tags = new Map<string, string[]>();
    for (const line of block.split(/\r?\n/)) {
      const match = line.match(/^%([0-9A-Z?@*&#+])\s?(.*)$/);
      if (!match) continue;
      const list = tags.get(match[1]) ?? [];
      list.push(match[2].trim());
      tags.set(match[1], list);
    }
    if (!tags.size) continue;
    const authors = (tags.get('A') ?? []).join(' and ');
    const type = (tags.get('0')?.[0] ?? '').toLowerCase();
    const reference = makeReference(
      {
        type: ENDNOTE_TYPES[type] ?? 'article',
        title: tags.get('T')?.[0] ?? '',
        authors,
        year: tags.get('D')?.[0] ?? '',
        journal: tags.get('J')?.[0] ?? tags.get('B')?.[0] ?? '',
        volume: tags.get('V')?.[0] ?? '',
        pages: tags.get('P')?.[0] ?? '',
        doi: tags.get('R')?.[0] ?? '',
        url: tags.get('U')?.[0] ?? '',
        abstract: tags.get('X')?.[0] ?? '',
      },
      used,
    );
    if (reference) refs.push(reference);
  }
  return refs;
}

/** EndNote XML (.xml with <records><record>). */
export function parseEndNoteXml(text: string): Reference[] {
  const root = parseXml(text);
  const refs: Reference[] = [];
  const used = new Set<string>();
  for (const record of descendants(root, 'record')) {
    const typeEl = descendants(record, 'ref-type')[0];
    const typeName = (typeEl?.attrs.name ?? '').toLowerCase();
    const titles = descendants(record, 'titles')[0];
    const title = titles ? firstText(titles, 'title') : firstText(record, 'title');
    const authors = descendants(record, 'author')
      .map((author) => firstText(author, 'name'))
      .filter(Boolean)
      .join(' and ');
    const reference = makeReference(
      {
        type: ENDNOTE_TYPES[typeName] ?? 'article',
        title,
        authors,
        year: firstText(record, 'year'),
        journal: titles
          ? firstText(titles, 'secondary-title') || firstText(titles, 'alt-title')
          : firstText(record, 'journal'),
        volume: firstText(record, 'volume'),
        pages: firstText(record, 'pages'),
        doi: firstText(record, 'electronic-resource-num'),
        url: firstText(descendants(record, 'urls')[0] ?? record, 'url'),
        abstract: firstText(record, 'abstract'),
      },
      used,
    );
    if (reference) refs.push(reference);
  }
  return refs;
}

const MEDLINE_TYPES: Record<string, string> = {
  'journal article': 'article',
  review: 'article',
  book: 'book',
  'book chapter': 'incollection',
  'congress': 'inproceedings',
  'conference paper': 'inproceedings',
  thesis: 'phdthesis',
  'technical report': 'techreport',
};

/** MEDLINE/NBIB tagged text: `PMID-`, `TI  -`, `AU  -`, ... blank line between records. */
export function parseMedline(text: string): Reference[] {
  const refs: Reference[] = [];
  const used = new Set<string>();
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const tags = new Map<string, string[]>();
    let lastTag = '';
    for (const line of block.split(/\r?\n/)) {
      const match = line.match(/^([A-Z]{2,4}|[A-Z]{2}\d?)\s*-\s?(.*)$/);
      if (match) {
        lastTag = match[1];
        const list = tags.get(lastTag) ?? [];
        list.push(match[2].trim());
        tags.set(lastTag, list);
      } else if (/^\s{2,}/.test(line) && lastTag) {
        const list = tags.get(lastTag);
        if (list) list[list.length - 1] = `${list[list.length - 1]} ${line.trim()}`;
      }
    }
    if (!tags.size) continue;
    const doiLine = [...(tags.get('LID') ?? []), ...(tags.get('AID') ?? [])].find((value) => /\[doi\]/i.test(value));
    const type = (tags.get('PT')?.[0] ?? '').toLowerCase();
    const reference = makeReference(
      {
        type: MEDLINE_TYPES[type] ?? 'article',
        title: (tags.get('TI') ?? tags.get('BTI') ?? [''])[0],
        authors: (tags.get('AU') ?? tags.get('FAU') ?? []).join(' and '),
        year: (tags.get('DP')?.[0] ?? '').match(/\d{4}/)?.[0] ?? '',
        journal: tags.get('JT')?.[0] ?? tags.get('TA')?.[0] ?? '',
        volume: tags.get('VI')?.[0] ?? '',
        pages: tags.get('PG')?.[0] ?? '',
        doi: doiLine ? doiLine.replace(/\s*\[doi\]\s*$/i, '').trim() : '',
        url: '',
        abstract: (tags.get('AB') ?? [''])[0],
        key: tags.get('PMID')?.[0] ? `pmid${tags.get('PMID')?.[0]}` : '',
      },
      used,
    );
    if (reference) refs.push(reference);
  }
  return refs;
}

function subfield(field: XmlElement, code: string): string {
  const match = field.children.find(
    (child): child is XmlElement =>
      child.type === 'element' && localName(child) === 'subfield' && child.attrs.code === code,
  );
  return textOf(match);
}

/** MARCXML (<collection><record><datafield tag="245">...). */
export function parseMarcXml(text: string): Reference[] {
  const root = parseXml(text);
  const refs: Reference[] = [];
  const used = new Set<string>();
  for (const record of descendants(root, 'record')) {
    const fields = descendants(record, 'datafield');
    const byTag = (tag: string): XmlElement[] => fields.filter((field) => field.attrs.tag === tag);
    const title = byTag('245')[0] ? subfield(byTag('245')[0], 'a') : '';
    const authors = [...byTag('100'), ...byTag('700')]
      .map((field) => subfield(field, 'a'))
      .filter(Boolean)
      .join(' and ');
    const journalField = byTag('773')[0];
    const journal = journalField ? subfield(journalField, 't') : '';
    const yearSource = byTag('264')[0] ?? byTag('260')[0];
    const year = yearSource ? subfield(yearSource, 'c') : (record.attrs.updated ?? '');
    const reference = makeReference(
      {
        type: journal ? 'article' : 'book',
        title,
        authors,
        year,
        journal,
        volume: journalField ? subfield(journalField, 'g') : '',
        pages: byTag('300')[0] ? subfield(byTag('300')[0], 'a') : '',
        doi: '',
        url: byTag('856')[0] ? subfield(byTag('856')[0], 'u') : '',
        abstract: byTag('520')[0] ? subfield(byTag('520')[0], 'a') : '',
      },
      used,
    );
    if (reference) refs.push(reference);
  }
  return refs;
}

/** Picks the parser from the file extension and, failing that, the content shape. */
export function detectReferenceFormat(filename: string, text: string): ReferenceFormat {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  const trimmed = text.trimStart();
  if (['bib', 'bibtex'].includes(ext)) return 'bibtex';
  if (ext === 'ris') return 'ris';
  if (ext === 'enw') return 'endnote';
  if (['nbib', 'medline'].includes(ext)) return 'medline';
  if (ext === 'json') return 'csl';
  if (ext === 'xml') {
    if (/<\s*records[\s>]|<\s*xml[\s>]/i.test(trimmed) && /<\s*record[\s>]/i.test(trimmed)) return 'endnote-xml';
    if (/<\s*collection[\s>]/i.test(trimmed) && /<\s*datafield[\s>]/i.test(trimmed)) return 'marcxml';
    return 'unknown';
  }
  if (trimmed.startsWith('@')) return 'bibtex';
  if (/^TY\s{1,2}-/m.test(trimmed)) return 'ris';
  if (/^%0\s/m.test(trimmed)) return 'endnote';
  if (/^PMID-\s/m.test(trimmed)) return 'medline';
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'csl';
  return 'unknown';
}

/** Parses a reference import file using the detected format. */
export function parseReferenceFile(filename: string, text: string): Reference[] {
  switch (detectReferenceFormat(filename, text)) {
    case 'bibtex':
      return parseBibtex(text);
    case 'ris':
      return parseRis(text);
    case 'csl':
      return parseCslJson(text);
    case 'endnote':
      return parseEndNoteEnw(text);
    case 'endnote-xml':
      return parseEndNoteXml(text);
    case 'medline':
      return parseMedline(text);
    case 'marcxml':
      return parseMarcXml(text);
    default:
      return [];
  }
}
