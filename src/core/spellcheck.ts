/**
 * Original Hi Writer spellcheck helpers.
 *
 * A small built-in English word list plus any user-loaded dictionary file
 * (one word per line). Words are matched case-insensitively. This is a
 * deliberately simple checker: it has no language models, no morphology and
 * no autocorrect. Suggestions use edit distance over the same dictionary.
 */

import type { WriterDocumentState } from './writerDocument';

/** Common English words shipped with HI. Not a full dictionary. */
export const BUILTIN_DICTIONARY: readonly string[] = (
  'a about above across after again against all almost alone along already also although always am among ' +
  'an and another any anyone anything are area around as ask at away back be because been before began begin ' +
  'behind being below best better between both but by call came can cannot car care carry case cause certain ' +
  'change check child children city close come could country course current cut day did different do does done ' +
  'door down draw during each early earth easy eat end enough even ever every example eye face fact fall far ' +
  'feel few find first follow food for form found four friend from front full game gave get give go good got ' +
  'great group grow had hand happen hard has have he head hear help her here high him his hold home hour house ' +
  'how however idea if important in inside into is it its itself just keep kind knew know land large last late ' +
  'later learn leave left less let letter life light like line list little live long look made make man many may ' +
  'me mean might mile mind minute miss money month more morning most mother mountain move much must my name near ' +
  'need never new next night no not nothing now number of off often old on once one only open or order other our ' +
  'out over own page paper part people perhaps person picture place plant play point put question quick quite ' +
  'read ready real really right room round run said same saw say school sea second see seem seen self sentence ' +
  'set several shall she short should show side since small so some something sometimes soon sound spell start ' +
  'state still stop story study such sure sure take talk tell than that the their them then there these they ' +
  'thing think this those thought three through time to today together too took top toward tree true try turn ' +
  'two under until up upon us use usual very voice walk want war was watch water way we week well went were what ' +
  'when where whether which while white who whole why will wind with without word work world would write year ' +
  'yes yet you young your ' +
  'document title subtitle heading normal quote paragraph text table image page ' +
  'file save open close export import print project workspace settings model ' +
  'hi writer sheets slides code struct render clinical vector raster arch cad ' +
  'name date version status review draft final note notes summary report list ' +
  'value total metric result data result number score name type size color ' +
  'hi thesis sentence word words letter letters line lines face place space ' +
  'quick brown fox jumps lazy dog hello world testing test sample example'
)
  .toLowerCase()
  .split(/\s+/)
  .filter(Boolean);

export interface SpellWord {
  word: string;
  /** Index in the text where the word starts. */
  start: number;
  /** Index just past the word. */
  end: number;
}

const WORD_PATTERN = /[\p{L}][\p{L}'’-]*/gu;

/** Split text into words with their source positions (letters plus inner apostrophes/hyphens). */
export function tokenizeWords(text: string): SpellWord[] {
  const words: SpellWord[] = [];
  for (const match of text.matchAll(WORD_PATTERN)) {
    const raw = match[0];
    // Trim trailing apostrophes/hyphens and possessive 's.
    let word = raw.replace(/['’-]+$/, '');
    if (/['’]s$/i.test(word)) word = word.slice(0, -2);
    if (!word) continue;
    words.push({ word, start: match.index ?? 0, end: (match.index ?? 0) + raw.length });
  }
  return words;
}

/** Build the lookup set from a word list, lowercased. */
export function createDictionary(words: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const word of words) {
    for (const token of tokenizeWords(word)) set.add(token.word.toLowerCase());
  }
  return set;
}

export function defaultDictionary(): Set<string> {
  return createDictionary(BUILTIN_DICTIONARY);
}

/** Parse a dictionary file: one word per line; comments start with '#'. */
export function parseWordList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);
}

export interface SpellingIssue {
  blockId: string;
  text: string;
  word: string;
  start: number;
  end: number;
  /** Set when the word is inside a table cell. */
  cell?: { row: number; column: number };
  suggestions: string[];
}

function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let last = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(previous[j] + 1, last + 1, previous[j - 1] + cost);
      previous[j - 1] = last;
      last = value;
    }
    previous[b.length] = last;
    if (Math.min(...previous) > limit) return limit + 1;
  }
  return previous[b.length];
}

/** Nearest dictionary words within a small edit distance, best first. */
export function suggestSpellings(word: string, dictionary: Set<string>, limit = 5): string[] {
  const lower = word.toLowerCase();
  const candidates: { word: string; distance: number }[] = [];
  for (const entry of dictionary) {
    const distance = editDistance(lower, entry, 2);
    if (distance <= 2) candidates.push({ word: entry, distance });
  }
  candidates.sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word));
  return candidates.slice(0, limit).map((candidate) => candidate.word);
}

function isKnown(word: string, dictionary: Set<string>): boolean {
  const lower = word.toLowerCase();
  if (dictionary.has(lower)) return true;
  // Simple plural forms: books -> book, boxes -> box, cities -> city.
  if (lower.endsWith('s') && dictionary.has(lower.slice(0, -1))) return true;
  if (lower.endsWith('es') && dictionary.has(lower.slice(0, -2))) return true;
  if (lower.endsWith('ies') && dictionary.has(`${lower.slice(0, -3)}y`)) return true;
  if (lower.endsWith('ed') && dictionary.has(lower.slice(0, -2))) return true;
  if (lower.endsWith('ing') && dictionary.has(lower.slice(0, -3))) return true;
  return false;
}

function issuesInText(
  text: string,
  dictionary: Set<string>,
  blockId: string,
  cell?: { row: number; column: number },
): SpellingIssue[] {
  const issues: SpellingIssue[] = [];
  const seen = new Set<string>();
  for (const token of tokenizeWords(text)) {
    if (isKnown(token.word, dictionary)) continue;
    const key = token.word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push({
      blockId,
      text,
      word: token.word,
      start: token.start,
      end: token.end,
      ...(cell ? { cell } : {}),
      suggestions: suggestSpellings(token.word, dictionary),
    });
  }
  return issues;
}

/** Find misspelled words in paragraphs and table cells, in document order. */
export function findSpellingIssues(
  state: Pick<WriterDocumentState, 'blocks'>,
  dictionary: Set<string>,
): SpellingIssue[] {
  const issues: SpellingIssue[] = [];
  for (const block of state.blocks) {
    if (block.table) {
      block.table.rows.forEach((row, rowIndex) => {
        row.forEach((cell, columnIndex) => {
          issues.push(
            ...issuesInText(cell, dictionary, block.id, { row: rowIndex, column: columnIndex }),
          );
        });
      });
      continue;
    }
    if (block.image) continue;
    issues.push(...issuesInText(block.text, dictionary, block.id));
  }
  return issues;
}
