import type { Reference } from './bibtex.ts';

type CslAuthor = { family?: string; given?: string; literal?: string };
type CslItem = {
  id?: string;
  type?: string;
  title?: string;
  author?: CslAuthor[];
  issued?: { 'date-parts'?: (string | number)[][] };
  'container-title'?: string;
  volume?: string | number;
  page?: string;
  DOI?: string;
  URL?: string;
  abstract?: string;
};

const RIS_TYPES: Record<string, string> = {
  JOUR: 'article', BOOK: 'book', CHAP: 'incollection', CONF: 'inproceedings', THES: 'phdthesis',
  RPRT: 'techreport', DATA: 'misc', COMP: 'misc', PAT: 'misc', ELEC: 'misc', GEN: 'misc',
};

function surname(authors: string): string {
  const first = authors.split(/\s+and\s+|;/i)[0]?.trim() ?? '';
  const token = first.includes(',') ? first.split(',')[0] : first.split(/\s+/).pop() ?? '';
  return token.toLowerCase().replace(/[^a-z0-9]/g, '') || 'item';
}

export function referenceKey(authors: string, year: string, title: string, used: Set<string>): string {
  const stem = `${surname(authors)}${year || 'nd'}` || title.toLowerCase().replace(/\W+/g, '').slice(0, 12) || 'item';
  let key = stem;
  for (let index = 2; used.has(key); index += 1) key = `${stem}${index}`;
  used.add(key);
  return key;
}

export function parseRis(text: string): Reference[] {
  const records = text.split(/\nER\s*-?\s*\n?/);
  const used = new Set<string>();
  const refs: Reference[] = [];
  for (const record of records) {
    const tags = new Map<string, string[]>();
    for (const line of record.split(/\r?\n/)) {
      const match = line.match(/^([A-Z][A-Z0-9])\s{1,2}-\s?(.*)$/);
      if (!match) continue;
      const values = tags.get(match[1]) ?? [];
      values.push(match[2].trim());
      tags.set(match[1], values);
    }
    const title = tags.get('TI')?.[0] ?? tags.get('T1')?.[0] ?? '';
    if (!title) continue;
    const authors = [...(tags.get('AU') ?? []), ...(tags.get('A1') ?? [])].join(' and ');
    const year = (tags.get('PY')?.[0] ?? tags.get('Y1')?.[0] ?? '').match(/\d{4}/)?.[0] ?? '';
    const start = tags.get('SP')?.[0] ?? '';
    const end = tags.get('EP')?.[0] ?? '';
    refs.push({
      key: tags.get('ID')?.[0] ?? referenceKey(authors, year, title, used),
      type: RIS_TYPES[tags.get('TY')?.[0] ?? ''] ?? 'article',
      title,
      authors,
      year,
      journal: tags.get('JO')?.[0] ?? tags.get('JF')?.[0] ?? tags.get('T2')?.[0] ?? '',
      volume: tags.get('VL')?.[0] ?? '',
      pages: start ? `${start}${end ? `-${end}` : ''}` : '',
      doi: tags.get('DO')?.[0] ?? '',
      url: tags.get('UR')?.[0] ?? '',
      abstract: tags.get('AB')?.[0] ?? '',
    });
  }
  return refs;
}

const CSL_TO_RIS: Record<string, string> = {
  article: 'JOUR', book: 'BOOK', incollection: 'CHAP', inproceedings: 'CONF', phdthesis: 'THES', techreport: 'RPRT',
};

export function toRis(refs: Reference[]): string {
  return refs.map((ref) => {
    const lines = [`TY  - ${CSL_TO_RIS[ref.type] ?? 'GEN'}`, `ID  - ${ref.key}`, `TI  - ${ref.title}`];
    for (const author of ref.authors.split(/\s+and\s+/i).filter(Boolean)) lines.push(`AU  - ${author}`);
    if (ref.year) lines.push(`PY  - ${ref.year}`);
    if (ref.journal) lines.push(`JO  - ${ref.journal}`);
    if (ref.volume) lines.push(`VL  - ${ref.volume}`);
    if (ref.pages) {
      const [start, end] = ref.pages.split('-');
      lines.push(`SP  - ${start}`);
      if (end) lines.push(`EP  - ${end}`);
    }
    if (ref.doi) lines.push(`DO  - ${ref.doi}`);
    if (ref.url) lines.push(`UR  - ${ref.url}`);
    if (ref.abstract) lines.push(`AB  - ${ref.abstract.replace(/\s+/g, ' ')}`);
    lines.push('ER  - ', '');
    return lines.join('\n');
  }).join('\n');
}

export function parseCslJson(text: string): Reference[] {
  const parsed = JSON.parse(text);
  const items: CslItem[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [parsed];
  const used = new Set<string>();
  const refs: Reference[] = [];
  for (const item of items) {
    if (!item || typeof item.title !== 'string') continue;
    const authors = (item.author ?? []).map((author) => author.literal
      || [author.given, author.family].filter(Boolean).join(' ')).filter(Boolean).join(' and ');
    const year = String(item.issued?.['date-parts']?.[0]?.[0] ?? '');
    const type = item.type === 'article-journal' ? 'article'
      : item.type === 'paper-conference' ? 'inproceedings'
        : item.type === 'chapter' ? 'incollection'
          : item.type === 'report' ? 'techreport'
            : item.type === 'thesis' ? 'phdthesis'
              : item.type === 'webpage' ? 'misc' : (item.type ?? 'article');
    const id = typeof item.id === 'string' && item.id ? item.id : referenceKey(authors, year, item.title, used);
    used.add(id);
    refs.push({
      key: id, type, title: item.title, authors, year,
      journal: String(item['container-title'] ?? ''), volume: String(item.volume ?? ''), pages: String(item.page ?? ''),
      doi: String(item.DOI ?? ''), url: String(item.URL ?? ''), abstract: String(item.abstract ?? ''),
    });
  }
  return refs;
}

export function toCslJson(refs: Reference[]): string {
  const typeMap: Record<string, string> = {
    article: 'article-journal', book: 'book', incollection: 'chapter', inproceedings: 'paper-conference',
    phdthesis: 'thesis', techreport: 'report',
  };
  return JSON.stringify(refs.map((ref) => ({
    id: ref.key,
    type: typeMap[ref.type] ?? 'article',
    title: ref.title,
    author: ref.authors.split(/\s+and\s+/i).filter(Boolean).map((name) => {
      const [family, given] = name.includes(',') ? name.split(',').map((part) => part.trim()) : (() => {
        const parts = name.split(/\s+/);
        return [parts.pop() ?? name, parts.join(' ')];
      })();
      return { family, given };
    }),
    issued: ref.year ? { 'date-parts': [[Number(ref.year) || ref.year]] } : undefined,
    'container-title': ref.journal || undefined,
    volume: ref.volume || undefined,
    page: ref.pages || undefined,
    DOI: ref.doi || undefined,
    URL: ref.url || undefined,
    abstract: ref.abstract || undefined,
  })), null, 2);
}
