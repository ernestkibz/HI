/** BibTeX import/export and citation formatting for the HI Research workspace. */

export interface Reference {
  key: string;
  type: string;
  title: string;
  authors: string;
  year: string;
  journal: string;
  volume: string;
  pages: string;
  doi: string;
  url: string;
  abstract: string;
  /** BibTeX `crossref` target: the entry this reference cites (optional). */
  crossref?: string;
}

export const EMPTY_REFERENCE: Reference = {
  key: '',
  type: 'article',
  title: '',
  authors: '',
  year: '',
  journal: '',
  volume: '',
  pages: '',
  doi: '',
  url: '',
  abstract: '',
};

function readBraced(text: string, start: number, open: string, close: string): { value: string; end: number } {
  let depth = 0;
  let value = '';
  let i = start;
  for (; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === open) {
      depth += 1;
      if (depth === 1) continue;
    } else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        i += 1;
        break;
      }
    }
    value += ch;
  }
  return { value, end: i };
}

export function parseBibtex(text: string): Reference[] {
  const refs: Reference[] = [];
  let index = 0;
  while (index < text.length) {
    const at = text.indexOf('@', index);
    if (at === -1) break;
    const typeMatch = /^@([A-Za-z]+)\s*\{/.exec(text.slice(at));
    if (!typeMatch) {
      index = at + 1;
      continue;
    }
    const type = typeMatch[1].toLowerCase();
    const bodyStart = at + typeMatch[0].length;
    // The opening brace of the entry was consumed by typeMatch, so start at
    // depth 1 and stop when the matching entry brace closes.
    let depth = 1;
    let body = '';
    let end = bodyStart;
    for (; end < text.length; end += 1) {
      const ch = text[end];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end += 1;
          break;
        }
      }
      body += ch;
    }
    index = end;
    if (['comment', 'string', 'preamble'].includes(type)) continue;
    const comma = body.indexOf(',');
    if (comma === -1) continue;
    const key = body.slice(0, comma).trim();
    const fieldsText = body.slice(comma + 1);
    const fields: Record<string, string> = {};
    let pos = 0;
    while (pos < fieldsText.length) {
      const nameMatch = /^\s*([A-Za-z-]+)\s*=\s*/.exec(fieldsText.slice(pos));
      if (!nameMatch) break;
      pos += nameMatch[0].length;
      let value = '';
      const ch = fieldsText[pos];
      if (ch === '{') {
        const parsed = readBraced(fieldsText, pos, '{', '}');
        value = parsed.value;
        pos = parsed.end;
      } else if (ch === '"') {
        pos += 1;
        while (pos < fieldsText.length && fieldsText[pos] !== '"') {
          value += fieldsText[pos];
          pos += 1;
        }
        pos += 1;
      } else {
        const token = /^[^,\n]+/.exec(fieldsText.slice(pos));
        value = token ? token[0].trim() : '';
        pos += token ? token[0].length : 0;
      }
      fields[nameMatch[1].toLowerCase()] = value.replace(/\s+/g, ' ').trim();
      const nextComma = fieldsText.indexOf(',', pos);
      if (nextComma === -1) break;
      pos = nextComma + 1;
    }
    refs.push({
      key: key || `ref${refs.length + 1}`,
      type,
      title: fields.title || '',
      authors: fields.author || fields.editor || '',
      year: fields.year || '',
      journal: fields.journal || fields.booktitle || fields.publisher || '',
      volume: fields.volume || '',
      pages: fields.pages || '',
      doi: fields.doi || '',
      url: fields.url || '',
      abstract: fields.abstract || '',
      ...(fields.crossref ? { crossref: fields.crossref } : {}),
    });
  }
  return refs;
}

export function toBibtex(refs: Reference[]): string {
  return refs
    .map((ref) => {
      const lines: string[] = [];
      const push = (name: string, value: string) => {
        if (value && value.trim()) lines.push(`  ${name} = {${value.trim()}},`);
      };
      push('author', ref.authors);
      push('title', ref.title);
      push('journal', ref.journal);
      push('year', ref.year);
      push('volume', ref.volume);
      push('pages', ref.pages);
      push('doi', ref.doi);
      push('url', ref.url);
      push('abstract', ref.abstract);
      const inner = lines.join('\n').replace(/,$/, '');
      return `@${ref.type || 'article'}{${ref.key || 'untitled'},\n${inner}\n}\n`;
    })
    .join('\n');
}

function authorList(authors: string): string[] {
  return authors
    .split(/\s+and\s+/i)
    .map((a) => a.trim())
    .filter(Boolean);
}

function lastName(author: string): string {
  if (author.includes(',')) return author.split(',')[0].trim();
  const parts = author.split(/\s+/);
  return parts[parts.length - 1] || author;
}

function initials(author: string): string {
  let given = '';
  if (author.includes(',')) {
    given = author.split(',').slice(1).join(' ').trim();
  } else {
    const parts = author.split(/\s+/);
    given = parts.slice(0, -1).join(' ');
  }
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}.`)
    .join(' ');
}

export function apaAuthor(authors: string): string {
  return authorList(authors)
    .map((name) => {
      const last = lastName(name);
      const init = initials(name);
      return init ? `${last}, ${init}` : last;
    })
    .join(', ');
}

export function formatCitation(ref: Reference, style: 'apa' | 'vancouver' | 'author-year'): string {
  const authors = authorList(ref.authors);
  const firstLast = authors.length ? lastName(authors[0]) : 'Unknown';
  if (style === 'author-year') {
    if (!authors.length) return `(Unknown, ${ref.year || 'n.d.'})`;
    if (authors.length === 1) return `(${firstLast}, ${ref.year || 'n.d.'})`;
    if (authors.length === 2) return `(${firstLast} & ${lastName(authors[1])}, ${ref.year || 'n.d.'})`;
    return `(${firstLast} et al., ${ref.year || 'n.d.'})`;
  }
  if (style === 'vancouver') {
    const names = authors
      .map((name) => `${lastName(name)} ${initials(name).replace(/[.\s]/g, '')}`.trim())
      .join(', ');
    const journalPart = [ref.journal, ref.year].filter(Boolean).join('. ');
    const detail = ref.volume ? `${ref.volume}${ref.pages ? `:${ref.pages}` : ''}` : ref.pages;
    return `${names}. ${ref.title}. ${journalPart}${detail ? `;${detail}` : ''}.${ref.doi ? ` doi:${ref.doi}` : ''}`.trim();
  }
  const apa = `${apaAuthor(ref.authors)}${apaAuthor(ref.authors) && ref.year ? ` (${ref.year}).` : ref.year ? `(${ref.year}).` : ''} ${ref.title}.${ref.journal ? ` ${ref.journal}` : ''}${ref.volume ? `, ${ref.volume}` : ''}${ref.pages ? `, ${ref.pages}` : ''}.${ref.doi ? ` https://doi.org/${ref.doi}` : ref.url ? ` ${ref.url}` : ''}`;
  return apa.replace(/\s+/g, ' ').trim();
}
