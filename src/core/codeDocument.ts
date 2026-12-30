/**
 * Hi Code document model (M1 vertical slice).
 * One source file per document: name, language and content.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'tsx',
  'jsx',
  'python',
  'csharp',
  'cpp',
  'html',
  'css',
  'json',
  'markdown',
  'sql',
  'plaintext',
] as const;

export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export interface CodeDocumentState {
  fileName: string;
  language: CodeLanguage;
  content: string;
}

export const initialCodeState: CodeDocumentState = {
  fileName: 'main.ts',
  language: 'typescript',
  content: '// New HI source file\nexport function main(): void {\n  \n}\n',
};

function isLanguage(value: unknown): value is CodeLanguage {
  return (CODE_LANGUAGES as readonly string[]).includes(value as string);
}

/** Pick a Hi Code language from a file name extension; unknown is plaintext. */
export function codeLanguageFromFileName(fileName: string): CodeLanguage {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return 'plaintext';
  const extension = fileName.slice(dot + 1).toLowerCase();
  if (extension === 'ts' || extension === 'mts' || extension === 'cts') return 'typescript';
  if (extension === 'tsx') return 'tsx';
  if (extension === 'js' || extension === 'mjs' || extension === 'cjs') return 'javascript';
  if (extension === 'jsx') return 'jsx';
  if (extension === 'py' || extension === 'pyw') return 'python';
  if (extension === 'cs') return 'csharp';
  if (['cpp', 'cc', 'cxx', 'c', 'h', 'hpp', 'hh'].includes(extension)) return 'cpp';
  if (extension === 'html' || extension === 'htm') return 'html';
  if (extension === 'css') return 'css';
  if (extension === 'json') return 'json';
  if (extension === 'md' || extension === 'markdown') return 'markdown';
  if (extension === 'sql') return 'sql';
  return 'plaintext';
}

export interface CodeMatch {
  index: number;
  /** 1-based line and column of the match start. */
  line: number;
  column: number;
  length: number;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Literal (non-regex) search for a query, returning each match position. */
export function findCodeMatches(
  content: string,
  query: string,
  options: { matchCase?: boolean } = {},
): CodeMatch[] {
  if (!query) return [];
  const flags = options.matchCase ? 'g' : 'gi';
  const pattern = new RegExp(escapeRegExp(query), flags);
  const matches: CodeMatch[] = [];
  for (const match of content.matchAll(pattern)) {
    const index = match.index ?? 0;
    const before = content.slice(0, index);
    const lastBreak = before.lastIndexOf('\n');
    const line = (before.match(/\n/g) ?? []).length + 1;
    const column = index - lastBreak;
    matches.push({ index, line, column, length: match[0].length });
  }
  return matches;
}

/** Replace the first match or all literal matches of a query. */
export function replaceCodeMatches(
  content: string,
  query: string,
  replacement: string,
  options: { matchCase?: boolean; all?: boolean } = {},
): { content: string; replaced: number } {
  if (!query) return { content, replaced: 0 };
  const matches = findCodeMatches(content, query, options);
  if (matches.length === 0) return { content, replaced: 0 };
  const selected = options.all ? matches : [matches[0]];
  let out = content;
  for (let index = selected.length - 1; index >= 0; index -= 1) {
    const match = selected[index];
    out = out.slice(0, match.index) + replacement + out.slice(match.index + match.length);
  }
  return { content: out, replaced: selected.length };
}

function validateFileName(fileName: string): string {
  const name = fileName.trim();
  if (!name) throw new Error('File name cannot be empty');
  if (/[\\/:*?"<>|]/.test(name)) throw new Error('File name has characters a file cannot use');
  return name;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const codeCommands: CommandDefinition<CodeDocumentState, any>[] = [
  {
    name: 'code.setContent',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { content: string }) => {
      if (typeof args.content !== 'string') throw new Error('Content must be a string');
    },
    apply: (state, args: { content: string }) => ({ ...state, content: args.content }),
  },
  {
    name: 'code.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { fileName: string }) => {
      validateFileName(args.fileName);
    },
    apply: (state, args: { fileName: string }) => ({ ...state, fileName: args.fileName.trim() }),
  },
  {
    name: 'code.setLanguage',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { language: CodeLanguage }) => {
      if (!isLanguage(args.language)) throw new Error(`Unknown language: ${String(args.language)}`);
    },
    apply: (state, args: { language: CodeLanguage }) => ({ ...state, language: args.language }),
  },
  {
    name: 'code.replaceText',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { query: string; replacement: string; matchCase?: boolean; all?: boolean },
    ) => {
      if (typeof args.query !== 'string' || !args.query) throw new Error('Search text cannot be empty');
      if (typeof args.replacement !== 'string') throw new Error('Replacement must be text');
      if (replaceCodeMatches(state.content, args.query, args.replacement, args).replaced === 0) {
        throw new Error(`No matches for ${args.query}`);
      }
    },
    apply: (
      state,
      args: { query: string; replacement: string; matchCase?: boolean; all?: boolean },
    ) => ({
      ...state,
      content: replaceCodeMatches(state.content, args.query, args.replacement, args).content,
    }),
  },
  {
    name: 'code.replaceFile',
    risk: 'write',
    reversible: true,
    validate: (
      _state,
      args: { fileName: string; language: CodeLanguage; content: string },
    ) => {
      validateFileName(args.fileName);
      if (!isLanguage(args.language)) throw new Error(`Unknown language: ${String(args.language)}`);
      if (typeof args.content !== 'string') throw new Error('Content must be a string');
    },
    apply: (state, args: { fileName: string; language: CodeLanguage; content: string }) => ({
      fileName: args.fileName.trim(),
      language: args.language,
      content: args.content,
    }),
  },
];

export const codeDocumentSpec: DocumentSpec<CodeDocumentState> = {
  id: 'code-1',
  app: 'code',
  title: 'main.ts',
  initialState: initialCodeState,
  commands: codeCommands,
};
