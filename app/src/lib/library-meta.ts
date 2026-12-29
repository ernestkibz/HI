/** HI-owned research library organisation: collections, tags and saved searches. */
import type { Reference } from './bibtex.ts';

export interface Collection {
  id: string;
  name: string;
  keys: string[];
  created: number;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  tag: string;
  collectionId: string | null;
  created: number;
}

export interface LibraryMeta {
  collections: Collection[];
  /** Reference citation key -> tag names. */
  tags: Record<string, string[]>;
  savedSearches: SavedSearch[];
}

export const EMPTY_LIBRARY_META: LibraryMeta = { collections: [], tags: {}, savedSearches: [] };

const MAX_COLLECTIONS = 200;
const MAX_TAGS_PER_REFERENCE = 24;
const MAX_SAVED_SEARCHES = 50;
const MAX_KEYS_PER_COLLECTION = 5000;

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function uniqueStrings(values: unknown, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(values)) return out;
  for (const value of values) {
    const text = clean(value);
    const lower = text.toLowerCase();
    if (!text || seen.has(lower)) continue;
    seen.add(lower);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/** Accepts untrusted JSON and returns a bounded, de-duplicated library index. */
export function normaliseLibraryMeta(input: unknown): LibraryMeta {
  if (!input || typeof input !== 'object') return { collections: [], tags: {}, savedSearches: [] };
  const raw = input as Partial<LibraryMeta>;
  const collections: Collection[] = [];
  const collectionIds = new Set<string>();
  if (Array.isArray(raw.collections)) {
    for (const item of raw.collections) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<Collection>;
      const name = clean(entry.name);
      let id = clean(entry.id);
      if (!name) continue;
      if (!id || collectionIds.has(id)) id = `collection-${collections.length + 1}`;
      while (collectionIds.has(id)) id = `${id}-1`;
      collectionIds.add(id);
      collections.push({
        id,
        name,
        keys: uniqueStrings(entry.keys, MAX_KEYS_PER_COLLECTION),
        created: Number.isFinite(entry.created) ? Number(entry.created) : Date.now(),
      });
      if (collections.length >= MAX_COLLECTIONS) break;
    }
  }
  const tags: Record<string, string[]> = {};
  if (raw.tags && typeof raw.tags === 'object' && !Array.isArray(raw.tags)) {
    for (const [key, value] of Object.entries(raw.tags)) {
      const name = clean(key);
      if (!name) continue;
      const list = uniqueStrings(value, MAX_TAGS_PER_REFERENCE);
      if (list.length) tags[name] = list;
    }
  }
  const savedSearches: SavedSearch[] = [];
  const searchIds = new Set<string>();
  if (Array.isArray(raw.savedSearches)) {
    for (const item of raw.savedSearches) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<SavedSearch>;
      const name = clean(entry.name);
      const query = clean(entry.query);
      const tag = clean(entry.tag);
      const collectionId = clean(entry.collectionId) || null;
      if (!name || (!query && !tag && !collectionId)) continue;
      let id = clean(entry.id);
      if (!id || searchIds.has(id)) id = `search-${savedSearches.length + 1}`;
      while (searchIds.has(id)) id = `${id}-1`;
      searchIds.add(id);
      savedSearches.push({
        id,
        name,
        query,
        tag,
        collectionId: collectionId && collectionIds.has(collectionId) ? collectionId : null,
        created: Number.isFinite(entry.created) ? Number(entry.created) : Date.now(),
      });
      if (savedSearches.length >= MAX_SAVED_SEARCHES) break;
    }
  }
  return { collections, tags, savedSearches };
}

export function addCollection(meta: LibraryMeta, name: string): LibraryMeta {
  const text = name.trim();
  if (!text) return meta;
  if (meta.collections.some((item) => item.name.toLowerCase() === text.toLowerCase())) return meta;
  const id = `collection-${meta.collections.length + 1}`;
  const taken = new Set(meta.collections.map((item) => item.id));
  let uniqueId = id;
  let suffix = 2;
  while (taken.has(uniqueId)) uniqueId = `${id}-${suffix++}`;
  return {
    ...meta,
    collections: [...meta.collections, { id: uniqueId, name: text, keys: [], created: Date.now() }],
  };
}

export function renameCollection(meta: LibraryMeta, id: string, name: string): LibraryMeta {
  const text = name.trim();
  if (!text) return meta;
  return {
    ...meta,
    collections: meta.collections.map((item) => (item.id === id ? { ...item, name: text } : item)),
  };
}

export function deleteCollection(meta: LibraryMeta, id: string): LibraryMeta {
  return {
    collections: meta.collections.filter((item) => item.id !== id),
    tags: meta.tags,
    savedSearches: meta.savedSearches.map((item) =>
      item.collectionId === id ? { ...item, collectionId: null } : item,
    ),
  };
}

export function toggleCollectionReference(meta: LibraryMeta, id: string, key: string): LibraryMeta {
  return {
    ...meta,
    collections: meta.collections.map((item) => {
      if (item.id !== id) return item;
      const has = item.keys.includes(key);
      return {
        ...item,
        keys: has
          ? item.keys.filter((entry) => entry !== key)
          : [...item.keys, key].slice(-MAX_KEYS_PER_COLLECTION),
      };
    }),
  };
}

export function setReferenceTags(meta: LibraryMeta, key: string, tags: string[]): LibraryMeta {
  const next = uniqueStrings(tags, MAX_TAGS_PER_REFERENCE);
  const rest = { ...meta.tags };
  if (next.length) rest[key] = next;
  else delete rest[key];
  return { ...meta, tags: rest };
}

export function allTags(meta: LibraryMeta): string[] {
  const seen = new Map<string, string>();
  for (const list of Object.values(meta.tags)) {
    for (const tag of list) {
      const lower = tag.toLowerCase();
      if (!seen.has(lower)) seen.set(lower, tag);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function addSavedSearch(
  meta: LibraryMeta,
  name: string,
  filter: { query: string; tag: string; collectionId: string | null },
): LibraryMeta {
  const text = name.trim();
  if (!text) return meta;
  if (!filter.query && !filter.tag && !filter.collectionId) return meta;
  const id = `search-${meta.savedSearches.length + 1}`;
  const taken = new Set(meta.savedSearches.map((item) => item.id));
  let uniqueId = id;
  let suffix = 2;
  while (taken.has(uniqueId)) uniqueId = `${id}-${suffix++}`;
  return {
    ...meta,
    savedSearches: [
      ...meta.savedSearches.slice(-(MAX_SAVED_SEARCHES - 1)),
      {
        id: uniqueId,
        name: text,
        query: filter.query.trim(),
        tag: filter.tag.trim(),
        collectionId: filter.collectionId,
        created: Date.now(),
      },
    ],
  };
}

export function deleteSavedSearch(meta: LibraryMeta, id: string): LibraryMeta {
  return { ...meta, savedSearches: meta.savedSearches.filter((item) => item.id !== id) };
}

export interface LibraryFilter {
  query: string;
  tag: string;
  collectionId: string | null;
}

/** Searches title, authors, year, journal, key, DOI and abstract; narrows by collection and tag. */
export function filterReferences(refs: Reference[], meta: LibraryMeta, filter: LibraryFilter): Reference[] {
  const q = filter.query.trim().toLowerCase();
  const collection = filter.collectionId
    ? meta.collections.find((item) => item.id === filter.collectionId)
    : undefined;
  if (filter.collectionId && !collection) return [];
  return refs.filter((ref) => {
    if (collection && !collection.keys.includes(ref.key)) return false;
    if (filter.tag) {
      const tags = meta.tags[ref.key] ?? [];
      if (!tags.some((tag) => tag.toLowerCase() === filter.tag.toLowerCase())) return false;
    }
    if (!q) return true;
    return [ref.title, ref.authors, ref.year, ref.journal, ref.key, ref.doi, ref.abstract]
      .some((value) => value.toLowerCase().includes(q));
  });
}

/** Tags and abstract may be lost when a library is rebuilt from BibTeX; keep them addressable. */
export function orphanedMeta(meta: LibraryMeta, refs: Reference[]): { tags: string[]; collectionKeys: string[] } {
  const keys = new Set(refs.map((ref) => ref.key));
  const tags = Object.keys(meta.tags).filter((key) => !keys.has(key));
  const collectionKeys = Array.from(
    new Set(meta.collections.flatMap((item) => item.keys).filter((key) => !keys.has(key))),
  );
  return { tags, collectionKeys };
}
