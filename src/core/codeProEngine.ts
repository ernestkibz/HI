/**
 * Hi Code "pro" helpers: an honest static linter and small editing utilities.
 *
 * This is deliberately NOT a compiler or a type checker. It only reports
 * things that can be decided by reading the text: bracket balance (ignoring
 * strings and comments), unterminated string literals, TODO/FIXME markers,
 * leftover `debugger` statements, very long lines and a missing final
 * newline. Everything else is left to a real language tool.
 */

import type { CodeLanguage } from './codeDocument';
import { findCodeMatches } from './codeDocument';

export type CodeSeverity = 'error' | 'warning' | 'info';

export interface CodeIssue {
  /** Stable rule id, e.g. `brackets`, `todo`, `debugger`. */
  rule: string;
  severity: CodeSeverity;
  message: string;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
  /** Length of the offending text in characters (at least 1). */
  length: number;
  /** The line's text, clipped for display. */
  snippet: string;
}

export interface CodeSourceFile {
  id: string;
  fileName: string;
  language: CodeLanguage;
  content: string;
}

export const MAX_LINE_LENGTH = 120;

const CLASH_COMMENTS: readonly CodeLanguage[] = ['typescript', 'javascript', 'tsx', 'jsx', 'csharp', 'cpp', 'css', 'json'];
const HASH_COMMENTS: readonly CodeLanguage[] = ['python', 'sql'];
const BRACKET_LANGUAGES: readonly CodeLanguage[] = [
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
];

function lineCommentTokens(language: CodeLanguage): string[] {
  if (CLASH_COMMENTS.includes(language)) return ['//'];
  if (HASH_COMMENTS.includes(language)) return language === 'sql' ? ['--'] : ['#', '--'];
  if (language === 'html') return ['<!--'];
  return [];
}

function hasBlockComments(language: CodeLanguage): boolean {
  return CLASH_COMMENTS.includes(language);
}

function snippetOf(line: string): string {
  const trimmed = line.trim();
  return trimmed.length > 96 ? `${trimmed.slice(0, 95)}…` : trimmed;
}

/**
 * Blank out strings and comments while keeping every newline and every
 * character offset in place, so positions in the masked text still map to the
 * original source. Good enough for balance checks; not a full lexer.
 */
export function maskCode(content: string, language: CodeLanguage): string {
  const tokens = lineCommentTokens(language);
  const block = hasBlockComments(language);
  const marks: string[] = [];
  let index = 0;

  const blank = (text: string) => text.replace(/[^\n]/g, ' ');

  while (index < content.length) {
    const ch = content[index];
    const next = content[index + 1] ?? '';

    // Line comments.
    const lineToken = tokens.find((token) => content.startsWith(token, index));
    if (lineToken) {
      let end = content.indexOf('\n', index);
      if (end < 0) end = content.length;
      for (let cursor = index; cursor < end; cursor += 1) marks.push(' ');
      index = end;
      continue;
    }

    // Block comments.
    if (block && ch === '/' && next === '*') {
      let end = content.indexOf('*/', index + 2);
      end = end < 0 ? content.length : end + 2;
      marks.push(...blank(content.slice(index, end)).split(''));
      index = end;
      continue;
    }

    // HTML comments.
    if (language === 'html' && content.startsWith('<!--', index)) {
      let end = content.indexOf('-->', index + 4);
      end = end < 0 ? content.length : end + 3;
      marks.push(...blank(content.slice(index, end)).split(''));
      index = end;
      continue;
    }

    // Python triple-quoted strings can span lines.
    if (language === 'python' && (content.startsWith('"""', index) || content.startsWith("'''", index))) {
      const quote = content.startsWith('"""', index) ? '"""' : "'''";
      let end = content.indexOf(quote, index + 3);
      end = end < 0 ? content.length : end + 3;
      marks.push(...blank(content.slice(index, end)).split(''));
      index = end;
      continue;
    }

    // Single-line strings (template literals may span lines in JS/TS).
    if (ch === '"' || ch === "'" || (ch === '`' && CLASH_COMMENTS.includes(language))) {
      let end = index + 1;
      const multiline = ch === '`';
      while (end < content.length) {
        if (content[end] === '\\') {
          end += 2;
          continue;
        }
        if (content[end] === ch) {
          end += 1;
          break;
        }
        if (!multiline && content[end] === '\n') break;
        end += 1;
      }
      marks.push(...blank(content.slice(index, end)).split(''));
      index = end;
      continue;
    }

    marks.push(ch);
    index += 1;
  }

  return marks.join('');
}

function positionAt(content: string, offset: number): { line: number; column: number } {
  const before = content.slice(0, offset);
  const lastBreak = before.lastIndexOf('\n');
  return {
    line: (before.match(/\n/g) ?? []).length + 1,
    column: offset - lastBreak,
  };
}

/** 1-based line/column to a 0-based offset in the content. */
export function offsetAt(content: string, line: number, column: number): number {
  const lines = content.split('\n');
  const targetLine = Math.max(1, Math.min(lines.length, Math.floor(line)));
  let offset = 0;
  for (let index = 0; index < targetLine - 1; index += 1) {
    offset += lines[index].length + 1;
  }
  const maxColumn = lines[targetLine - 1]?.length ?? 0;
  return offset + Math.max(0, Math.min(maxColumn, Math.floor(column) - 1));
}

const BRACKET_PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
};

const CLOSERS: Record<string, string> = {
  ')': '(',
  ']': '[',
  '}': '{',
};

/** Unbalanced (), [] and {} with positions, ignoring strings and comments. */
export function checkBrackets(content: string, language: CodeLanguage): CodeIssue[] {
  if (!BRACKET_LANGUAGES.includes(language)) return [];
  const masked = maskCode(content, language);
  const lines = content.split('\n');
  const stack: Array<{ char: string; offset: number }> = [];
  const issues: CodeIssue[] = [];

  for (let offset = 0; offset < masked.length; offset += 1) {
    const ch = masked[offset];
    if (BRACKET_PAIRS[ch]) {
      stack.push({ char: ch, offset });
      continue;
    }
    const opener = CLOSERS[ch];
    if (!opener) continue;
    const top = stack[stack.length - 1];
    if (!top || top.char !== opener) {
      const position = positionAt(content, offset);
      issues.push({
        rule: 'brackets',
        severity: 'error',
        message: top
          ? `Unexpected '${ch}' — expected '${BRACKET_PAIRS[top.char]}' to close '${top.char}' first.`
          : `Unexpected '${ch}' with no matching '${opener}'.`,
        line: position.line,
        column: position.column,
        length: 1,
        snippet: snippetOf(lines[position.line - 1] ?? ''),
      });
      continue;
    }
    stack.pop();
  }

  for (const open of stack) {
    const position = positionAt(content, open.offset);
    issues.push({
      rule: 'brackets',
      severity: 'error',
      message: `'${open.char}' is never closed — expected '${BRACKET_PAIRS[open.char]}'.`,
      line: position.line,
      column: position.column,
      length: 1,
      snippet: snippetOf(lines[position.line - 1] ?? ''),
    });
  }

  return issues;
}

interface StringScanResult {
  issues: CodeIssue[];
}

/** Lightweight scan for an unterminated single-line string literal. */
function checkStrings(content: string, language: CodeLanguage): StringScanResult {
  const issues: CodeIssue[] = [];
  // Template literals may span lines, so they are intentionally not scanned
  // here; JSX text may contain bare apostrophes, so TSX/JSX only checks `"`.
  const quotes =
    language === 'tsx' || language === 'jsx'
      ? ['"']
      : CLASH_COMMENTS.includes(language) || language === 'python'
        ? ['"', "'"]
        : language === 'sql'
          ? ["'"]
          : [];
  if (quotes.length === 0) return { issues };

  const lines = content.split('\n');
  lines.forEach((line, lineIndex) => {
    let index = 0;
    // Track whether a quote opened on this line and never closed.
    let openQuote: { char: string; column: number } | null = null;
    while (index < line.length) {
      const ch = line[index];
      const token = lineCommentTokens(language).find((item) => line.startsWith(item, index));
      if (token) break;
      if (quotes.includes(ch)) {
        let cursor = index + 1;
        let closed = false;
        while (cursor < line.length) {
          if (line[cursor] === '\\') {
            cursor += 2;
            continue;
          }
          if (line[cursor] === ch) {
            closed = true;
            break;
          }
          cursor += 1;
        }
        if (!closed) {
          openQuote = { char: ch, column: index + 1 };
          break;
        }
        index = cursor + 1;
        continue;
      }
      index += 1;
    }
    if (openQuote) {
      issues.push({
        rule: 'string',
        severity: 'error',
        message: `Unterminated string literal — no closing ${openQuote.char} on this line.`,
        line: lineIndex + 1,
        column: openQuote.column,
        length: 1,
        snippet: snippetOf(line),
      });
    }
  });
  return { issues };
}

/** Every static check this engine knows, sorted by position. */
export function analyzeCode(source: string, language: CodeLanguage): CodeIssue[] {
  const content = source;
  const lines = content.split('\n');
  const issues: CodeIssue[] = [...checkBrackets(content, language), ...checkStrings(content, language).issues];

  const masked = maskCode(content, language);
  const maskedLines = masked.split('\n');

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const maskedLine = maskedLines[index] ?? '';

    // TODO / FIXME markers (allowed in comments too — that is where they live).
    for (const match of line.matchAll(/\b(TODO|FIXME)\b/g)) {
      issues.push({
        rule: 'todo',
        severity: 'warning',
        message: `${match[1]} left in the source.`,
        line: lineNumber,
        column: (match.index ?? 0) + 1,
        length: match[0].length,
        snippet: snippetOf(line),
      });
    }

    // debugger statements outside of strings/comments.
    if (['typescript', 'javascript', 'tsx', 'jsx'].includes(language)) {
      for (const match of maskedLine.matchAll(/\bdebugger\b/g)) {
        issues.push({
          rule: 'debugger',
          severity: 'warning',
          message: 'debugger statement left in the source.',
          line: lineNumber,
          column: (match.index ?? 0) + 1,
          length: 'debugger'.length,
          snippet: snippetOf(line),
        });
      }
    }

    // Long lines.
    if (line.length > MAX_LINE_LENGTH) {
      issues.push({
        rule: 'long-line',
        severity: 'warning',
        message: `Line is ${line.length} characters (limit ${MAX_LINE_LENGTH}).`,
        line: lineNumber,
        column: MAX_LINE_LENGTH + 1,
        length: line.length - MAX_LINE_LENGTH,
        snippet: snippetOf(line),
      });
    }
  });

  // Missing final newline (non-empty files only).
  if (content.length > 0 && !content.endsWith('\n')) {
    const lastLine = lines.length;
    issues.push({
      rule: 'final-newline',
      severity: 'info',
      message: 'File does not end with a newline.',
      line: lastLine,
      column: (lines[lastLine - 1]?.length ?? 0) + 1,
      length: 1,
      snippet: snippetOf(lines[lastLine - 1] ?? ''),
    });
  }

  // Trailing whitespace (very mild, but real and easy to fix).
  lines.forEach((line, index) => {
    const trailing = line.match(/[ \t]+$/);
    if (!trailing) return;
    issues.push({
      rule: 'trailing-whitespace',
      severity: 'info',
      message: 'Trailing whitespace.',
      line: index + 1,
      column: line.length - trailing[0].length + 1,
      length: trailing[0].length,
      snippet: snippetOf(line),
    });
  });

  return issues.sort((a, b) => a.line - b.line || a.column - b.column || a.rule.localeCompare(b.rule));
}

/** Analyze every open file, keyed by file id. */
export function analyzeCodeFiles(files: readonly CodeSourceFile[]): Record<string, CodeIssue[]> {
  const result: Record<string, CodeIssue[]> = {};
  for (const file of files) {
    result[file.id] = analyzeCode(file.content, file.language);
  }
  return result;
}

export interface IssueCounts {
  errors: number;
  warnings: number;
  infos: number;
  total: number;
}

export function countIssues(issues: readonly CodeIssue[]): IssueCounts {
  const counts: IssueCounts = { errors: 0, warnings: 0, infos: 0, total: issues.length };
  for (const issue of issues) {
    if (issue.severity === 'error') counts.errors += 1;
    else if (issue.severity === 'warning') counts.warnings += 1;
    else counts.infos += 1;
  }
  return counts;
}

/**
 * Insert a snippet at a caret offset. When the caret is mid-line the snippet
 * is placed on its own line so pasted code never fuses with the existing
 * token; the returned caret sits right after the inserted text.
 */
export function insertSnippetAt(
  content: string,
  offset: number,
  snippet: string,
  lineEnding: '\n' | '\r\n' = '\n',
): { content: string; caret: number } {
  if (!snippet) return { content, caret: offset };
  const clamped = Math.max(0, Math.min(content.length, offset));
  const before = content.slice(0, clamped);
  const after = content.slice(clamped);
  const needsLeadingBreak = before.length > 0 && !before.endsWith('\n');
  const needsTrailingBreak = after.length > 0 && !after.startsWith('\n');
  const normalized = snippet.replace(/\r\n/g, '\n').replace(/\n/g, lineEnding);
  const leading = needsLeadingBreak ? lineEnding : '';
  const trailing = needsTrailingBreak ? lineEnding : '';
  const insertion = `${leading}${normalized}${trailing}`;
  return {
    content: `${before}${insertion}${after}`,
    caret: clamped + insertion.length,
  };
}

export interface CodeSearchHit {
  fileId: string;
  fileName: string;
  line: number;
  column: number;
  length: number;
  /** The matched line, clipped. */
  preview: string;
}

/** Literal search across the open files. */
export function searchCodeFiles(
  files: readonly CodeSourceFile[],
  query: string,
  options: { matchCase?: boolean } = {},
): CodeSearchHit[] {
  if (!query) return [];
  const hits: CodeSearchHit[] = [];
  for (const file of files) {
    for (const match of findCodeMatches(file.content, query, options)) {
      const line = file.content.split('\n')[match.line - 1] ?? '';
      hits.push({
        fileId: file.id,
        fileName: file.fileName,
        line: match.line,
        column: match.column,
        length: match.length,
        preview: snippetOf(line),
      });
    }
  }
  return hits;
}

export interface ApiValidation {
  ok: boolean;
  /** The normalised same-origin path when ok. */
  path: string;
  reason: string;
}

/**
 * The Hi Code API client is intentionally limited to same-origin relative
 * `/api/*` paths. Anything with a scheme, a protocol-relative prefix, a
 * backslash trick, an `@` credential or a `..` segment is rejected.
 */
export function validateApiPath(input: string): ApiValidation {
  const raw = input.trim();
  if (!raw) return { ok: false, path: '', reason: 'Enter a path beginning with /api/.' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    return { ok: false, path: '', reason: 'Absolute URLs are not allowed — use a same-origin /api/* path.' };
  }
  if (raw.startsWith('//')) {
    return { ok: false, path: '', reason: 'Protocol-relative URLs are not allowed.' };
  }
  if (raw.includes('\\')) {
    return { ok: false, path: '', reason: 'Backslashes are not allowed in an API path.' };
  }
  if (/[\s\u0000-\u001f]/.test(raw)) {
    return { ok: false, path: '', reason: 'Whitespace or control characters are not allowed in an API path.' };
  }
  if (raw.includes('#')) {
    return { ok: false, path: '', reason: 'Fragments are not sent to the server — remove the #… part.' };
  }
  if (!raw.startsWith('/api/')) {
    return { ok: false, path: '', reason: 'Only same-origin /api/* endpoints are allowed.' };
  }
  let resolved: URL;
  try {
    resolved = new URL(raw, 'https://same-origin.invalid');
  } catch {
    return { ok: false, path: '', reason: 'That is not a valid URL path.' };
  }
  if (resolved.origin !== 'https://same-origin.invalid') {
    return { ok: false, path: '', reason: 'Only same-origin /api/* endpoints are allowed.' };
  }
  // The WHATWG parser resolves `..` and percent-encoded dot segments, so a
  // traversal that would leave /api/ is caught by the pathname check.
  if (!resolved.pathname.startsWith('/api/') || !raw.startsWith('/api/')) {
    return { ok: false, path: '', reason: 'Only same-origin /api/* endpoints are allowed.' };
  }
  return { ok: true, path: `${resolved.pathname}${resolved.search}`, reason: 'Same-origin /api/* path.' };
}

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const API_METHODS: readonly ApiMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Parse a `Name: value` header block; blank lines and comments are ignored. */
export function parseApiHeaders(text: string): { headers: Record<string, string>; errors: string[] } {
  const headers: Record<string, string> = {};
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) {
      errors.push(`Line ${index + 1}: expected "Name: value".`);
      return;
    }
    const name = trimmed.slice(0, colon).trim();
    const value = trimmed.slice(colon + 1).trim();
    if (!/^[A-Za-z0-9-]+$/.test(name)) {
      errors.push(`Line ${index + 1}: invalid header name "${name}".`);
      return;
    }
    headers[name] = value;
  });
  return { headers, errors };
}

export function prettyJson(text: string): { ok: boolean; text: string; error?: string } {
  if (!text.trim()) return { ok: true, text: '' };
  try {
    return { ok: true, text: JSON.stringify(JSON.parse(text), null, 2) };
  } catch (error) {
    return { ok: false, text, error: error instanceof Error ? error.message : String(error) };
  }
}
