/** HI-owned duplicate detection and merging for the reference library. */
import type { Reference } from './bibtex.ts';

export type DuplicateReason = 'doi' | 'title';

export interface DuplicateCandidate {
  key: string;
  reason: DuplicateReason;
  similarity: number;
}

export interface DuplicateGroup {
  id: string;
  primary: string;
  duplicates: DuplicateCandidate[];
}

/** Lowercase and strip URL/resolver prefixes so equivalent DOIs compare equal. */
export function normaliseDoi(doi: string): string {
  return doi
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '');
}

/** Normalises a title for comparison: case, punctuation and spacing are ignored. */
export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** 0..1 similarity between two titles, after normalisation. */
export function titleSimilarity(a: string, b: string): number {
  const left = normaliseTitle(a);
  const right = normaliseTitle(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const longest = Math.max(left.length, right.length);
  return Math.max(0, 1 - levenshtein(left, right) / longest);
}

function firstAuthorSurname(reference: Reference): string {
  const first = reference.authors.split(/\s+and\s+/i)[0]?.trim() ?? '';
  if (!first) return '';
  const comma = first.indexOf(',');
  if (comma > 0) return first.slice(0, comma).trim().toLowerCase();
  const parts = first.split(/\s+/);
  return parts[parts.length - 1].toLowerCase();
}

export const TITLE_SIMILARITY_THRESHOLD = 0.9;

/** Groups references that share a DOI or a near-identical title for the same year/author. */
export function findDuplicateGroups(refs: Reference[], threshold = TITLE_SIMILARITY_THRESHOLD): DuplicateGroup[] {
  const parent = new Map<string, string>();
  refs.forEach((ref) => parent.set(ref.key, ref.key));
  const find = (key: string): string => {
    let current = key;
    while (parent.get(current) !== current) current = parent.get(current) ?? current;
    let node = key;
    while (parent.get(node) !== current) {
      const next = parent.get(node) ?? current;
      parent.set(node, current);
      node = next;
    }
    return current;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };

  const edge = new Map<string, DuplicateCandidate['reason']>();
  const recordEdge = (a: string, b: string, reason: DuplicateReason) => {
    const id = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    const existing = edge.get(id);
    if (!existing || existing === 'title') edge.set(id, reason);
    union(a, b);
  };

  const byDoi = new Map<string, string>();
  for (const ref of refs) {
    const doi = normaliseDoi(ref.doi);
    if (!doi) continue;
    const seen = byDoi.get(doi);
    if (seen) recordEdge(seen, ref.key, 'doi');
    else byDoi.set(doi, ref.key);
  }

  for (let i = 0; i < refs.length; i += 1) {
    for (let j = i + 1; j < refs.length; j += 1) {
      const left = refs[i];
      const right = refs[j];
      if (left.key === right.key) continue;
      if (find(left.key) === find(right.key)) continue;
      const similarity = titleSimilarity(left.title, right.title);
      if (similarity < threshold) continue;
      const sameYear = !left.year || !right.year || left.year === right.year;
      const authorA = firstAuthorSurname(left);
      const authorB = firstAuthorSurname(right);
      const sameAuthor = !authorA || !authorB || authorA === authorB;
      if (sameYear && sameAuthor) recordEdge(left.key, right.key, 'title');
    }
  }

  const groups = new Map<string, Reference[]>();
  for (const ref of refs) {
    const root = find(ref.key);
    const list = groups.get(root);
    if (list) list.push(ref);
    else groups.set(root, [ref]);
  }

  const result: DuplicateGroup[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const [primary, ...duplicates] = members;
    result.push({
      id: `dup:${primary.key}`,
      primary: primary.key,
      duplicates: duplicates.map((ref) => {
        const id = primary.key < ref.key ? `${primary.key}\u0000${ref.key}` : `${ref.key}\u0000${primary.key}`;
        const reason = edge.get(id) ?? 'title';
        return {
          key: ref.key,
          reason,
          similarity: titleSimilarity(primary.title, ref.title),
        };
      }),
    });
  }
  return result;
}

/** Merges `other` into `primary` without overwriting existing non-empty fields. */
export function mergeReference(primary: Reference, other: Reference): Reference {
  const merged: Reference = { ...primary };
  for (const field of Object.keys(primary) as (keyof Reference)[]) {
    if (field === 'key') continue;
    if (!String(primary[field] ?? '').trim() && String(other[field] ?? '').trim()) {
      (merged as unknown as Record<string, string | undefined>)[field] = other[field] as string;
    }
  }
  if (!String(merged.abstract ?? '').trim() && String(other.abstract ?? '').trim()) {
    merged.abstract = other.abstract;
  }
  return merged;
}

/** Applies a whole group: keeps the primary (filled from each duplicate) and drops the rest. */
export function mergeDuplicateGroup(
  refs: Reference[],
  primaryKey: string,
  duplicateKeys: string[],
): { refs: Reference[]; merged: Reference | null } {
  const primary = refs.find((ref) => ref.key === primaryKey);
  if (!primary) return { refs, merged: null };
  const drop = new Set(duplicateKeys.filter((key) => key !== primaryKey));
  let merged = primary;
  for (const ref of refs) {
    if (!drop.has(ref.key)) continue;
    merged = mergeReference(merged, ref);
  }
  return {
    refs: refs.filter((ref) => !drop.has(ref.key)).map((ref) => (ref.key === primaryKey ? merged : ref)),
    merged,
  };
}
