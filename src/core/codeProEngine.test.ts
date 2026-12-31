import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCode,
  analyzeCodeFiles,
  checkBrackets,
  countIssues,
  insertSnippetAt,
  maskCode,
  offsetAt,
  parseApiHeaders,
  prettyJson,
  searchCodeFiles,
  validateApiPath,
} from './codeProEngine';

const rules = (text: string, language: Parameters<typeof analyzeCode>[1] = 'typescript') =>
  analyzeCode(text, language).map((issue) => issue.rule);

test('brackets inside strings and comments are ignored', () => {
  const source = [
    '// an unbalanced ( in a comment',
    'const open = "(((";',
    'const template = `{ ${open} }`;',
    '/* { [ ) */',
    'function ok() {',
    '  return [1, 2, 3].map((value) => value.toString());',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(checkBrackets(source, 'typescript'), []);
  assert.deepEqual(
    rules(source).filter((rule) => rule === 'brackets'),
    [],
  );
});

test('real bracket problems are reported at the right line', () => {
  const extraClose = 'const a = [1, 2};\n';
  const extra = checkBrackets(extraClose, 'typescript');
  assert.ok(extra.length >= 1);
  assert.equal(extra[0].rule, 'brackets');
  assert.equal(extra[0].severity, 'error');
  assert.equal(extra[0].line, 1);
  assert.match(extra[0].message, /Unexpected '}'/);
  // The '[' that never found its ']' is reported as well.
  assert.ok(extra.some((issue) => /never closed/.test(issue.message)));

  const unclosed = 'function demo() {\n  if (true) {\n    return 1;\n}\n';
  const issues = checkBrackets(unclosed, 'typescript');
  assert.ok(issues.some((issue) => issue.rule === 'brackets' && /never closed/.test(issue.message)));
});

test('python hash comments and triple-quoted strings do not unbalance brackets', () => {
  const source = ['# a comment with (', 'text = """', 'still ( fine', '"""', 'values = [1, 2, 3]', ''].join('\n');
  assert.deepEqual(checkBrackets(source, 'python'), []);
});

test('masking keeps offsets and line counts identical to the source', () => {
  const source = 'const url = "https://x.test/(a)"; // (b)\nconst more = 1;\n';
  const masked = maskCode(source, 'typescript');
  assert.equal(masked.length, source.length);
  assert.equal(masked.split('\n').length, source.split('\n').length);
  assert.equal(masked.includes('('), false);
});

test('TODO, FIXME and debugger are reported with severity and position', () => {
  const source = 'const x = 1; // TODO tidy\n// FIXME later\ndebugger;\n';
  const issues = analyzeCode(source, 'typescript');
  const todo = issues.find((issue) => issue.rule === 'todo' && issue.line === 1);
  assert.ok(todo);
  assert.equal(todo.severity, 'warning');
  assert.equal(todo.column, source.split('\n')[0].indexOf('TODO') + 1);
  assert.ok(issues.some((issue) => issue.rule === 'todo' && issue.line === 2 && /FIXME/.test(issue.message)));
  const debuggerIssue = issues.find((issue) => issue.rule === 'debugger');
  assert.ok(debuggerIssue);
  assert.equal(debuggerIssue.line, 3);
});

test('debugger inside a comment or string is not flagged', () => {
  assert.deepEqual(rules('// debugger only in a comment\nconst s = "debugger";\n').filter((rule) => rule === 'debugger'), []);
  // debugger is a JS concept, not a Python one.
  assert.deepEqual(rules('debugger = True\n', 'python').filter((rule) => rule === 'debugger'), []);
});

test('long lines, trailing whitespace, final newline and unterminated strings', () => {
  const long = `const text = "${'x'.repeat(140)}";`;
  assert.ok(rules(`${long}\n`).includes('long-line'));

  assert.ok(rules('const a = 1;   \n').includes('trailing-whitespace'));

  assert.ok(rules('const a = 1;').includes('final-newline'));
  assert.equal(rules('const a = 1;\n').includes('final-newline'), false);

  const unterminated = analyzeCode('const name = "oops;\nconst next = 1;\n', 'typescript');
  const stringIssue = unterminated.find((issue) => issue.rule === 'string');
  assert.ok(stringIssue);
  assert.equal(stringIssue.line, 1);
  assert.match(stringIssue.message, /Unterminated string/);
});

test('clean, well-formed source has no issues', () => {
  const clean = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';
  assert.deepEqual(analyzeCode(clean, 'typescript'), []);
});

test('issue counts and per-file analysis add up', () => {
  const files = [
    { id: 'a', fileName: 'a.ts', language: 'typescript' as const, content: 'const a = (1;\n' },
    { id: 'b', fileName: 'b.ts', language: 'typescript' as const, content: 'const b = 1;\n' },
  ];
  const analyzed = analyzeCodeFiles(files);
  assert.ok(analyzed.a.length > 0);
  assert.deepEqual(analyzed.b, []);
  const counts = countIssues(analyzed.a);
  assert.equal(counts.total, analyzed.a.length);
  assert.ok(counts.errors >= 1);
  assert.equal(counts.errors + counts.warnings + counts.infos, counts.total);
});

test('offsetAt maps a line and column back to a character offset', () => {
  const content = 'const a = 1;\nexport const b = 2;\n';
  const offset = content.indexOf('export');
  assert.equal(offsetAt(content, 2, 1), offset);
  const startOfElse = offsetAt(content, 2, 8);
  assert.equal(content.slice(startOfElse, startOfElse + 5), 'const');
});

test('snippet insertion at the caret keeps surrounding lines intact', () => {
  const content = 'const a = 1;\n\n';
  const result = insertSnippetAt(content, content.length, 'const b = 2;');
  assert.equal(result.content, 'const a = 1;\n\nconst b = 2;');
  assert.equal(result.caret, result.content.length);

  const midLine = insertSnippetAt('abc', 1, 'X');
  assert.equal(midLine.content, 'a\nX\nbc');
  // The caret lands on the line after the inserted snippet.
  assert.equal(midLine.content.slice(midLine.caret), 'bc');

  const clamped = insertSnippetAt('abc', 999, 'Z');
  assert.equal(clamped.content, 'abc\nZ');
  assert.equal(insertSnippetAt('abc', 0, '').content, 'abc');
});

test('search across files finds literal matches with real positions', () => {
  const files = [
    { id: 'a', fileName: 'a.ts', language: 'typescript' as const, content: 'let value = 1;\n// value again\n' },
    { id: 'b', fileName: 'b.py', language: 'python' as const, content: 'VALUE = 2\n' },
  ];
  const insensitive = searchCodeFiles(files, 'value', { matchCase: false });
  assert.equal(insensitive.length, 3);
  assert.equal(insensitive[0].line, 1);
  assert.equal(insensitive[0].column, 5);
  assert.ok(insensitive.some((hit) => hit.fileName === 'b.py'));
  assert.equal(searchCodeFiles(files, 'value', { matchCase: true }).length, 2);
  assert.deepEqual(searchCodeFiles(files, ''), []);
});

test('API client only accepts same-origin relative /api/* paths', () => {
  assert.deepEqual(validateApiPath('/api/health').ok, true);
  assert.equal(validateApiPath('/api/health').path, '/api/health');
  const withQuery = validateApiPath('/api/users?limit=10&sort=name');
  assert.equal(withQuery.ok, true);
  assert.equal(withQuery.path, '/api/users?limit=10&sort=name');

  const rejected = [
    '',
    'https://api.example.com/api/health',
    'http://localhost:3000/api/health',
    '//evil.example.com/api/health',
    'api/health',
    '/v1/health',
    '/api',
    '/api/../admin',
    '/api/%2e%2e/admin',
    '/other/path',
    '/api/a\\..\\b',
    '/api/with space',
    '/api/users#frag',
    'javascript:alert(1)',
    'user:pass@host/api/health',
  ];
  for (const candidate of rejected) {
    assert.equal(validateApiPath(candidate).ok, false, `expected ${JSON.stringify(candidate)} to be rejected`);
  }
  assert.match(validateApiPath('https://api.example.com/api/health').reason, /Absolute URLs/);
  assert.match(validateApiPath('//evil.example.com/api/health').reason, /Protocol-relative/);
});

test('API header blocks parse Name: value lines and report invalid ones', () => {
  const parsed = parseApiHeaders('Accept: application/json\n# comment\n\nX-Token: abc:123');
  assert.deepEqual(parsed.headers, { Accept: 'application/json', 'X-Token': 'abc:123' });
  assert.deepEqual(parsed.errors, []);

  const broken = parseApiHeaders('not a header\nBad Name: v');
  assert.equal(broken.errors.length, 2);
  assert.deepEqual(broken.headers, {});
});

test('response JSON is pretty printed only when it actually parses', () => {
  const ok = prettyJson('{"ok":true,"items":[1,2]}');
  assert.equal(ok.ok, true);
  assert.match(ok.text, /\n {2}"ok": true/);
  const bad = prettyJson('<html>not json</html>');
  assert.equal(bad.ok, false);
  assert.equal(bad.text, '<html>not json</html>');
  assert.equal(prettyJson('   ').text, '');
});
