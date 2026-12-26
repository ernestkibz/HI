/**
 * HI-owned spelling, grammar, autocorrect, and word-count rules.
 * Spelling uses the built-in HI dictionary plus a per-document custom list.
 * Grammar and thesaurus are intentionally basic and documented as such.
 */
import { AUTOCORRECT_DEFAULTS, BASE_DICTIONARY, thesaurusLookup } from './dictionary.ts';

export interface SpellingIssue {
  word: string;
  start: number;
  end: number;
  suggestions: string[];
}

export interface GrammarIssue {
  rule: 'repeated-word' | 'a-an' | 'subject-verb';
  start: number;
  end: number;
  message: string;
  suggestion: string;
}

export interface AutocorrectOptions {
  smartQuotes: boolean;
  emDash: boolean;
  capitalizeSentences: boolean;
  fixTwoInitialCapitals: boolean;
  replacements: Array<[string, string]>;
}

export const DEFAULT_AUTOCORRECT: AutocorrectOptions = {
  smartQuotes: true,
  emDash: true,
  capitalizeSentences: true,
  fixTwoInitialCapitals: true,
  replacements: [...AUTOCORRECT_DEFAULTS],
};

export interface WordStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  paragraphs: number;
  pages: number;
}

const WORD_PATTERN = /[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g;

function stemCandidates(word: string): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    if (value.length >= 2) out.push(value);
  };
  const w = word;
  if (w.endsWith('ies') && w.length > 3) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ves') && w.length > 3) {
    add(`${w.slice(0, -3)}f`);
    add(`${w.slice(0, -3)}fe`);
  }
  if (w.endsWith('es') && w.length > 2) {
    add(w.slice(0, -2));
    add(w.slice(0, -1));
  }
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) add(w.slice(0, -1));
  if (w.endsWith('ied') && w.length > 3) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ed') && w.length > 2) {
    const base = w.slice(0, -2);
    add(base);
    add(`${base}e`);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.endsWith('ing') && w.length > 3) {
    const base = w.slice(0, -3);
    add(base);
    add(`${base}e`);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.endsWith('ily') && w.length > 3) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ly') && w.length > 2) add(w.slice(0, -2));
  if (w.endsWith('ier') && w.length > 3) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('iest') && w.length > 4) add(`${w.slice(0, -4)}y`);
  if (w.endsWith('er') && w.length > 2) {
    const base = w.slice(0, -2);
    add(base);
    add(`${base}e`);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.endsWith('est') && w.length > 3) {
    const base = w.slice(0, -3);
    add(base);
    add(`${base}e`);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.endsWith('ing')) add(`${w}ly`);
  return out.filter((candidate) => candidate !== w);
}

function isKnown(word: string, dictionary: ReadonlySet<string>): boolean {
  const lower = word.toLowerCase().replace(/\u2019/g, "'");
  if (dictionary.has(lower)) return true;
  if (lower.endsWith("'s")) {
    const base = lower.slice(0, -2);
    if (dictionary.has(base)) return true;
  }
  for (const candidate of stemCandidates(lower)) {
    if (dictionary.has(candidate)) return true;
  }
  return false;
}

/** Damerau-Levenshtein distance (insert, delete, substitute, adjacent swap). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) d[i][0] = i;
  for (let j = 0; j < cols; j += 1) d[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, d[i - 2][j - 2] + 1);
      }
      d[i][j] = value;
    }
  }
  return d[a.length][b.length];
}

function candidateDictionary(customWords: string[]): string[] {
  const words = new Set<string>(BASE_DICTIONARY);
  for (const word of customWords) {
    const clean = word.trim().toLowerCase();
    if (clean) words.add(clean);
  }
  return [...words];
}

export function suggestSpelling(word: string, customWords: string[] = [], limit = 6): string[] {
  const target = word.toLowerCase().replace(/\u2019/g, "'");
  if (!target) return [];
  const maxDistance = target.length <= 4 ? 1 : target.length <= 7 ? 2 : 2;
  const scored: Array<{ word: string; distance: number }> = [];
  for (const candidate of candidateDictionary(customWords)) {
    if (Math.abs(candidate.length - target.length) > maxDistance) continue;
    if (candidate[0] !== target[0] && target.length > 3) continue;
    const distance = editDistance(target, candidate);
    if (distance <= maxDistance) scored.push({ word: candidate, distance });
  }
  scored.sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word));
  return scored.slice(0, limit).map((item) => item.word);
}

export function spellCheck(text: string, customWords: string[] = []): SpellingIssue[] {
  const dictionary = new Set<string>(BASE_DICTIONARY);
  for (const word of customWords) {
    const clean = word.trim().toLowerCase();
    if (clean) dictionary.add(clean);
  }
  const issues: SpellingIssue[] = [];
  WORD_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WORD_PATTERN.exec(text))) {
    const word = match[0];
    if (word.length === 1 && (word === 'a' || word === 'A' || word === 'I' || word === 'i')) continue;
    if (/^[A-Z0-9]{2,6}$/.test(word)) continue;
    if (isKnown(word, dictionary)) continue;
    issues.push({
      word,
      start: match.index,
      end: match.index + word.length,
      suggestions: suggestSpelling(word, customWords),
    });
  }
  return issues;
}

const SUBJECT_VERB_RULES: Array<{ subject: string; verb: string; replacement: string }> = [
  { subject: 'he', verb: 'go', replacement: 'goes' },
  { subject: 'she', verb: 'go', replacement: 'goes' },
  { subject: 'it', verb: 'go', replacement: 'goes' },
  { subject: 'he', verb: 'have', replacement: 'has' },
  { subject: 'she', verb: 'have', replacement: 'has' },
  { subject: 'it', verb: 'have', replacement: 'has' },
  { subject: 'he', verb: 'do', replacement: 'does' },
  { subject: 'she', verb: 'do', replacement: 'does' },
  { subject: 'it', verb: 'do', replacement: 'does' },
  { subject: 'he', verb: 'make', replacement: 'makes' },
  { subject: 'she', verb: 'make', replacement: 'makes' },
  { subject: 'it', verb: 'make', replacement: 'makes' },
  { subject: 'he', verb: 'want', replacement: 'wants' },
  { subject: 'she', verb: 'want', replacement: 'wants' },
  { subject: 'he', verb: 'need', replacement: 'needs' },
  { subject: 'she', verb: 'need', replacement: 'needs' },
  { subject: 'he', verb: 'take', replacement: 'takes' },
  { subject: 'she', verb: 'take', replacement: 'takes' },
  { subject: 'he', verb: 'know', replacement: 'knows' },
  { subject: 'she', verb: 'know', replacement: 'knows' },
  { subject: 'he', verb: 'write', replacement: 'writes' },
  { subject: 'she', verb: 'write', replacement: 'writes' },
  { subject: 'he', verb: 'use', replacement: 'uses' },
  { subject: 'she', verb: 'use', replacement: 'uses' },
  { subject: 'they', verb: 'was', replacement: 'were' },
  { subject: 'we', verb: 'was', replacement: 'were' },
  { subject: 'you', verb: 'was', replacement: 'were' },
  { subject: 'i', verb: 'is', replacement: 'am' },
  { subject: 'i', verb: 'are', replacement: 'am' },
  { subject: 'they', verb: 'is', replacement: 'are' },
  { subject: 'we', verb: 'is', replacement: 'are' },
  { subject: 'you', verb: 'is', replacement: 'are' },
  { subject: 'they', verb: 'has', replacement: 'have' },
  { subject: 'we', verb: 'has', replacement: 'have' },
  { subject: 'you', verb: 'has', replacement: 'have' },
  { subject: 'they', verb: 'does', replacement: 'do' },
  { subject: 'we', verb: 'does', replacement: 'do' },
  { subject: 'you', verb: 'does', replacement: 'do' },
];

export function grammarCheck(text: string): GrammarIssue[] {
  const issues: GrammarIssue[] = [];

  const repeated = /\b([A-Za-z]+)\s+\1\b/gi;
  let match: RegExpExecArray | null;
  while ((match = repeated.exec(text))) {
    const second = match[0].lastIndexOf(match[1], match[1].length);
    issues.push({
      rule: 'repeated-word',
      start: match.index,
      end: match.index + match[0].length,
      message: `Repeated word "${match[1]}".`,
      suggestion: match[1],
      // Keep the second occurrence at the reported end.
    });
    if (second < 0) break;
  }

  const article = /\b(a|an|A|An)\s+([A-Za-z]+)/g;
  while ((match = article.exec(text))) {
    const articleText = match[1];
    const word = match[2];
    const startsVowel = /^[aeiou]/i.test(word);
    const shouldBe = startsVowel ? 'an' : 'a';
    if (articleText.toLowerCase() !== shouldBe && !/^(one|once|uni|use|user|usual|euro|hour|honest|honour)/i.test(word)) {
      issues.push({
        rule: 'a-an',
        start: match.index,
        end: match.index + articleText.length,
        message: `Use "${shouldBe}" before "${word}".`,
        suggestion: shouldBe,
      });
    }
  }

  for (const rule of SUBJECT_VERB_RULES) {
    const pattern = new RegExp(`\\b(${rule.subject})\\s+(${rule.verb})\\b`, 'gi');
    while ((match = pattern.exec(text))) {
      const subject = match[1];
      const verbStart = match.index + subject.length + 1;
      issues.push({
        rule: 'subject-verb',
        start: verbStart,
        end: verbStart + rule.verb.length,
        message: `"${subject} ${rule.verb}" does not agree. Use "${subject} ${rule.replacement}".`,
        suggestion: rule.replacement,
      });
    }
  }

  issues.sort((a, b) => a.start - b.start);
  return issues;
}

function isOpeningContext(before: string): boolean {
  if (!before) return true;
  const last = before[before.length - 1];
  return /[\s([{\u2014\u2013-]/.test(last);
}

function smartQuotes(text: string): string {
  let out = '';
  let doubleOpen = true;
  let singleOpen = true;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const before = text.slice(Math.max(0, i - 12), i);
    if (ch === '"') {
      if (isOpeningContext(before) || doubleOpen) {
        out += '\u201c';
        doubleOpen = false;
      } else {
        out += '\u201d';
        doubleOpen = true;
      }
    } else if (ch === "'") {
      const prev = text[i - 1] || '';
      const next = text[i + 1] || '';
      if (/[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next)) out += '\u2019';
      else if (isOpeningContext(before) || singleOpen) {
        out += '\u2018';
        singleOpen = false;
      } else {
        out += '\u2019';
        singleOpen = true;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function applyReplacements(text: string, replacements: Array<[string, string]>): string {
  let out = text;
  for (const [from, to] of replacements) {
    if (!from) continue;
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), (match) => {
      if (/^[A-Z]/.test(match)) return to.charAt(0).toUpperCase() + to.slice(1);
      return to;
    });
  }
  return out;
}

function fixTwoInitialCapitals(text: string): string {
  return text.replace(/\b([A-Z])([A-Z])([a-z])/g, (whole, first: string, second: string, rest: string) => {
    if (/^[A-Z]{2,}$/.test(first + second)) return whole;
    return first + second.toLowerCase() + rest;
  });
}

function capitaliseSentences(text: string): string {
  let out = '';
  let capitaliseNext = true;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (capitaliseNext && /[a-z]/.test(ch)) {
      out += ch.toUpperCase();
      capitaliseNext = false;
    } else {
      out += ch;
      if (/[.!?]/.test(ch) && (i + 1 >= text.length || /\s/.test(text[i + 1]))) capitaliseNext = true;
      if (ch === '\n') capitaliseNext = true;
    }
  }
  return out;
}

export function autocorrectText(text: string, options: AutocorrectOptions = DEFAULT_AUTOCORRECT): string {
  let out = text;
  if (options.replacements.length) out = applyReplacements(out, options.replacements);
  if (options.emDash) out = out.replace(/\s--\s/g, ' \u2014 ');
  if (options.fixTwoInitialCapitals) {
    out = out
      .split('\n')
      .map((line) => {
        // Only adjust the first two letters of a word when both are capitals.
        return line.replace(/\b([A-Z])([A-Z])(?=[a-z])/g, (whole, a: string, b: string) => a + b.toLowerCase());
      })
      .join('\n');
  }
  if (options.capitalizeSentences) out = capitaliseSentences(out);
  if (options.smartQuotes) out = smartQuotes(out);
  return out;
}

export function wordStatsFromText(text: string, pages = 1): WordStats {
  const clean = text.replace(/\r\n/g, '\n');
  const words = (clean.match(/[A-Za-z0-9]+(?:['\u2019-][A-Za-z0-9]+)*/g) || []).length;
  const paragraphs = clean.trim() ? clean.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
  return {
    words,
    characters: clean.length,
    charactersNoSpaces: clean.replace(/\s/g, '').length,
    paragraphs,
    pages,
  };
}

export { thesaurusLookup };
