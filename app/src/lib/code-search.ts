/** Find and replace helpers for the HI code editor (S7 CD-1). */

export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildRegExp(query: string, options: FindOptions): RegExp | null {
  if (!query) return null;
  const flags = options.matchCase ? 'g' : 'gi';
  const body = options.wholeWord ? `\\b${escapeRegExp(query)}\\b` : escapeRegExp(query);
  try {
    return new RegExp(body, flags);
  } catch {
    return null;
  }
}

/** Start offsets of every match of `query` in `text`. */
export function findAllMatches(text: string, query: string, options: FindOptions = {}): number[] {
  const pattern = buildRegExp(query, options);
  if (!pattern) return [];
  const offsets: number[] = [];
  let match = pattern.exec(text);
  while (match) {
    offsets.push(match.index);
    if (match[0].length === 0) pattern.lastIndex += 1;
    match = pattern.exec(text);
    // Guard against pathological input.
    if (offsets.length >= 20_000) break;
  }
  return offsets;
}

export interface ReplaceResult {
  text: string;
  replaced: number;
}

/** Replace every match, honouring the same options as {@link findAllMatches}. */
export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  options: FindOptions = {},
): ReplaceResult {
  const pattern = buildRegExp(query, options);
  if (!pattern) return { text, replaced: 0 };
  let replaced = 0;
  const next = text.replace(pattern, () => {
    replaced += 1;
    return replacement;
  });
  return { text: next, replaced };
}

/** Replace the single match starting at `offset`. */
export function replaceMatchAt(
  text: string,
  query: string,
  replacement: string,
  offset: number,
  options: FindOptions = {},
): ReplaceResult {
  const pattern = buildRegExp(query, options);
  if (!pattern) return { text, replaced: 0 };
  pattern.lastIndex = offset;
  const match = pattern.exec(text);
  if (!match || match.index !== offset) return { text, replaced: 0 };
  const next = text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
  return { text: next, replaced: 1 };
}
