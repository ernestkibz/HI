/**
 * Syntax-highlight helpers for Hi Code's read-only highlight view.
 * Uses HI's original line tokenizer; languages it does not tokenize are
 * shown as escaped plain text.
 */

import type { CodeLanguage } from './codeDocument';
import { TOKEN_COLORS, tokenizeLine } from '../utils/syntaxHighlight';

export type HighlightLanguage = 'typescript' | 'json' | 'css' | 'markdown' | 'sql';

export function highlightLanguageFor(language: CodeLanguage): HighlightLanguage | null {
  if (
    language === 'typescript' ||
    language === 'javascript' ||
    language === 'tsx' ||
    language === 'jsx'
  ) {
    return 'typescript';
  }
  if (language === 'json' || language === 'css' || language === 'markdown' || language === 'sql') {
    return language;
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** HTML for the read-only highlight view; every token is escaped. */
export function highlightCodeHtml(content: string, language: CodeLanguage): string {
  const tokenLanguage = highlightLanguageFor(language);
  if (!tokenLanguage) return escapeHtml(content);
  return content
    .split('\n')
    .map((line) =>
      tokenizeLine(line, tokenLanguage)
        .map(
          (token) =>
            `<span style="color:${TOKEN_COLORS[token.type]}">${escapeHtml(token.value)}</span>`,
        )
        .join(''),
    )
    .join('\n');
}

/** 1-based line and column for a caret offset in the editor text. */
export function caretPosition(content: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(content.length, offset));
  const before = content.slice(0, clamped);
  const lastBreak = before.lastIndexOf('\n');
  return {
    line: (before.match(/\n/g) ?? []).length + 1,
    column: clamped - lastBreak,
  };
}
