/** HI-owned identifier resolution for references: DOI (Crossref) and arXiv. */
import { EMPTY_REFERENCE, type Reference } from './bibtex.ts';
import { parseXml, type XmlElement } from './xml-lite.ts';
import { normaliseDoi } from './reference-duplicates.ts';

export type IdentifierKind = 'doi' | 'arxiv';

export interface ParsedIdentifier {
  kind: IdentifierKind;
  value: string;
}

/** Recognises a DOI or arXiv id typed by the user; returns null for anything else. */
export function classifyIdentifier(input: string): ParsedIdentifier | null {
  const text = input.trim();
  if (!text) return null;
  const doi = normaliseDoi(text);
  if (/^10\.\d{4,9}\/\S+$/.test(doi)) return { kind: 'doi', value: doi };
  const arxiv = text
    .replace(/^https?:\/\/(www\.)?arxiv\.org\/(abs|pdf)\//i, '')
    .replace(/\.pdf$/i, '')
    .replace(/^arxiv:\s*/i, '')
    .trim();
  if (/^(\d{4}\.\d{4,5}|[a-z-]+(\.[a-z]{2})?\/\d{7})(v\d+)?$/i.test(arxiv)) {
    return { kind: 'arxiv', value: arxiv.replace(/v\d+$/i, '') };
  }
  return null;
}

export const crossrefWorkUrl = (doi: string): string =>
  `https://api.crossref.org/works/${encodeURIComponent(doi)}`;

export const arxivQueryUrl = (id: string): string =>
  `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

interface CrossrefAuthor {
  given?: string;
  family?: string;
  name?: string;
}

function crossrefAuthors(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return value
    .map((item) => {
      const author = (item ?? {}) as CrossrefAuthor;
      if (author.name) return author.name;
      return [author.given, author.family].filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' and ');
}

function crossrefYear(value: unknown): string {
  const parts = (value ?? {}) as { 'date-parts'?: unknown };
  const first = Array.isArray(parts['date-parts']) ? parts['date-parts'][0] : undefined;
  return Array.isArray(first) && first.length ? String(first[0]) : '';
}

const CROSSREF_TYPES: Record<string, string> = {
  'journal-article': 'article',
  book: 'book',
  'book-chapter': 'incollection',
  'proceedings-article': 'inproceedings',
  'posted-content': 'misc',
  dissertation: 'phdthesis',
  report: 'techreport',
  dataset: 'misc',
};

/** Parses a Crossref `/works/{doi}` payload into a HI reference. */
export function parseCrossrefWork(payload: unknown): Reference | null {
  if (!payload || typeof payload !== 'object') return null;
  const message = (payload as { message?: unknown }).message;
  if (!message || typeof message !== 'object') return null;
  const work = message as Record<string, unknown>;
  const title = Array.isArray(work.title) ? text(work.title[0]) : text(work.title);
  if (!title) return null;
  const container = Array.isArray(work['container-title'])
    ? text(work['container-title'][0])
    : text(work['container-title']);
  return {
    ...EMPTY_REFERENCE,
    key: '',
    type: CROSSREF_TYPES[text(work.type)] ?? 'article',
    title,
    authors: crossrefAuthors(work.author),
    year: crossrefYear(work.issued),
    journal: container,
    volume: text(work.volume),
    pages: text(work.page),
    doi: text(work.DOI),
    url: text(work.URL),
    abstract: text(work.abstract).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  };
}

const localName = (element: XmlElement) => element.name.split(':').pop() ?? element.name;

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

function elementText(element: XmlElement): string {
  return element.children
    .map((child) => {
      if (child.type === 'text') return child.text;
      return elementText(child);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parses the first atom entry of an arXiv API response. */
export function parseArxivEntry(xml: string): Reference | null {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return null;
  }
  const entry = descendants(root, 'entry')[0];
  if (!entry) return null;
  const first = (parent: XmlElement, name: string): string => {
    const found = descendants(parent, name)[0];
    return found ? elementText(found) : '';
  };
  const title = first(entry, 'title');
  if (!title) return null;
  const authors = descendants(entry, 'author')
    .map((author) => first(author, 'name'))
    .filter(Boolean)
    .join(' and ');
  const published = first(entry, 'published');
  const journal = first(entry, 'journal_ref');
  return {
    ...EMPTY_REFERENCE,
    key: '',
    type: journal ? 'article' : 'misc',
    title,
    authors,
    year: published.slice(0, 4),
    journal,
    volume: '',
    pages: '',
    doi: first(entry, 'doi'),
    url: first(entry, 'id').replace(/^http:/, 'https:'),
    abstract: first(entry, 'summary'),
  };
}

/** Generates a BibTeX-style citation key from an author surname, year and title word. */
export function makeReferenceKey(reference: Reference): string {
  const surname = reference.authors
    .split(/\s+and\s+/i)[0]
    ?.split(/[,\s]+/)
    .filter(Boolean)
    .pop() ?? '';
  const word = reference.title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .find((part) => part.length > 3) ?? 'ref';
  const base = `${surname}${reference.year || ''}${word}`.replace(/[^a-zA-Z0-9]/g, '');
  return base || `ref${Date.now()}`;
}

export interface IdentifierResolution {
  reference: Reference;
  source: IdentifierKind;
  sourceUrl: string;
}

/** Resolves one identifier through the supplied HTTP callback (Tauri or browser). */
export async function resolveIdentifier(
  input: string,
  getText: (url: string) => Promise<string>,
): Promise<IdentifierResolution> {
  const parsed = classifyIdentifier(input);
  if (!parsed) throw new Error('Enter a DOI (10.x/y) or an arXiv id (e.g. 2101.00001).');
  if (parsed.kind === 'doi') {
    const url = crossrefWorkUrl(parsed.value);
    const body = await getText(url);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      throw new Error('Crossref returned a response that is not JSON.');
    }
    const reference = parseCrossrefWork(payload);
    if (!reference) throw new Error('Crossref did not return a work for that DOI.');
    reference.key = makeReferenceKey(reference);
    return { reference, source: 'doi', sourceUrl: url };
  }
  const url = arxivQueryUrl(parsed.value);
  const body = await getText(url);
  const reference = parseArxivEntry(body);
  if (!reference) throw new Error('arXiv did not return an entry for that identifier.');
  reference.key = makeReferenceKey(reference);
  return { reference, source: 'arxiv', sourceUrl: url };
}
