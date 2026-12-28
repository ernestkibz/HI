/** HI code snippets for the editor (S7 CD-1). Plain text, no completion engine. */

export interface CodeSnippet {
  prefix: string;
  label: string;
  body: string;
}

const COMMON: CodeSnippet[] = [
  { prefix: 'clg', label: 'Console log', body: 'console.log($0);' },
  { prefix: 'log', label: 'Log with a value', body: 'console.log("$0", value);' },
  { prefix: 'fn', label: 'Function', body: 'function name($0) {\n  return;\n}' },
  { prefix: 'arrow', label: 'Arrow function', body: 'const handler = (event) => {\n  $0\n};' },
  { prefix: 'try', label: 'Try / catch', body: 'try {\n  $0\n} catch (error) {\n  console.error(error);\n}' },
  { prefix: 'if', label: 'If statement', body: 'if (condition) {\n  $0\n}' },
  { prefix: 'for', label: 'For loop', body: 'for (let index = 0; index < length; index += 1) {\n  $0\n}' },
];

const PYTHON: CodeSnippet[] = [
  { prefix: 'def', label: 'Function definition', body: 'def name($0):\n    pass' },
  { prefix: 'for', label: 'For loop', body: 'for item in items:\n    $0' },
  { prefix: 'if', label: 'If statement', body: 'if condition:\n    $0' },
  { prefix: 'class', label: 'Class definition', body: 'class Name:\n    $0' },
  { prefix: 'with', label: 'With block', body: 'with open(path) as handle:\n    $0' },
];

const RUST: CodeSnippet[] = [
  { prefix: 'fn', label: 'Function', body: 'fn name($0) {\n    todo!()\n}' },
  { prefix: 'struct', label: 'Struct', body: 'struct Name {\n    $0\n}' },
  { prefix: 'impl', label: 'Impl block', body: 'impl Name {\n    $0\n}' },
  { prefix: 'test', label: 'Test function', body: '#[test]\nfn name() {\n    $0\n}' },
];

const SHELL: CodeSnippet[] = [
  { prefix: 'for', label: 'For loop', body: 'for item in $@; do\n  $0\ndone' },
  { prefix: 'if', label: 'If statement', body: 'if [ -f "$1" ]; then\n  $0\nfi' },
];

export function snippetsFor(language: string): CodeSnippet[] {
  const key = language.toLowerCase();
  if (key === 'python') return [...PYTHON, ...COMMON.filter((item) => item.prefix === 'log')];
  if (key === 'rust') return [...RUST, ...COMMON.filter((item) => item.prefix === 'clg' || item.prefix === 'if')];
  if (key === 'shell' || key === 'powershell') return SHELL;
  return COMMON;
}

export interface SnippetExpansion {
  value: string;
  caret: number;
  expanded: boolean;
}

/**
 * Expand a snippet when the caret follows its prefix at a word boundary.
 * `$0` marks the final caret position.
 */
export function expandSnippet(
  value: string,
  caret: number,
  language: string,
  snippets: CodeSnippet[] = snippetsFor(language),
): SnippetExpansion {
  if (caret > value.length) return { value, caret, expanded: false };
  let start = caret;
  while (start > 0 && /[A-Za-z0-9_]/.test(value[start - 1])) start -= 1;
  const prefix = value.slice(start, caret);
  if (!prefix) return { value, caret, expanded: false };
  // The prefix must begin at a word boundary.
  if (start > 0 && /[A-Za-z0-9_]/.test(value[start - 1])) return { value, caret, expanded: false };
  const snippet = snippets.find((item) => item.prefix === prefix);
  if (!snippet) return { value, caret, expanded: false };
  const marker = snippet.body.indexOf('$0');
  const body = marker === -1 ? snippet.body : snippet.body.replace('$0', '');
  const next = value.slice(0, start) + body + value.slice(caret);
  const caretOffset = marker === -1 ? body.length : marker;
  return { value: next, caret: start + caretOffset, expanded: true };
}
