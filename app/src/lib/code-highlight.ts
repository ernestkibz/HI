/**
 * HI-owned syntax highlighting for the code editor (S7 CD-1).
 * A small tokenizer — no external highlighter engine.
 */

export type TokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'literal' | 'type';

export interface CodeToken {
  kind: TokenKind;
  text: string;
}

const JS_KEYWORDS = [
  'async','await','break','case','catch','class','const','continue','debugger','default','delete',
  'do','else','enum','export','extends','finally','for','from','function','get','if','implements',
  'import','in','instanceof','interface','let','new','of','return','set','static','super','switch',
  'this','throw','try','type','typeof','var','void','while','with','yield','as','readonly','declare',
];
const RS_KEYWORDS = [
  'as','async','await','break','const','continue','crate','dyn','else','enum','extern','false','fn',
  'for','if','impl','in','let','loop','match','mod','move','mut','pub','ref','return','self','Self',
  'static','struct','super','trait','true','type','unsafe','use','where','while',
];
const PY_KEYWORDS = [
  'and','as','assert','async','await','break','class','continue','def','del','elif','else','except',
  'finally','for','from','global','if','import','in','is','lambda','nonlocal','not','or','pass',
  'raise','return','try','while','with','yield',
];
const CS_KEYWORDS = [
  'abstract','as','async','await','base','bool','break','case','catch','class','const','continue',
  'decimal','default','do','double','else','enum','event','explicit','extern','false','finally','float',
  'for','foreach','get','if','implicit','in','int','interface','internal','is','lock','long','namespace',
  'new','null','object','operator','out','override','params','private','protected','public','readonly',
  'ref','return','sealed','set','static','string','struct','switch','this','throw','true','try','typeof',
  'using','var','virtual','void','while','yield',
];
const GO_KEYWORDS = [
  'break','case','chan','const','continue','default','defer','else','fallthrough','for','func','go',
  'goto','if','import','interface','map','package','range','return','select','struct','switch','type','var',
];
const JAVA_KEYWORDS = [
  'abstract','assert','boolean','break','byte','case','catch','char','class','const','continue','default',
  'do','double','else','enum','extends','final','finally','float','for','if','implements','import',
  'instanceof','int','interface','long','native','new','package','private','protected','public','return',
  'short','static','strictfp','super','switch','synchronized','this','throw','throws','transient','try',
  'void','volatile','while','var','record','sealed','yield',
];
const C_KEYWORDS = [
  'auto','break','case','char','const','continue','default','do','double','else','enum','extern','float',
  'for','goto','if','inline','int','long','register','return','short','signed','sizeof','static','struct',
  'switch','typedef','union','unsigned','void','volatile','while','class','namespace','template','public',
  'private','protected','new','delete','this','nullptr','true','false','using','virtual','override',
];
const SQL_KEYWORDS = [
  'select','from','where','insert','into','values','update','set','delete','create','table','alter','drop',
  'index','view','join','inner','left','right','outer','on','group','by','order','having','limit','offset',
  'distinct','union','all','as','and','or','not','null','is','in','like','between','case','when','then',
  'else','end','primary','key','foreign','references','default','unique','check','constraint',
];
const SHELL_KEYWORDS = [
  'if','then','else','elif','fi','for','while','do','done','case','esac','function','in','return','export',
  'local','readonly','echo','cd','set','unset','source','exit',
];

const LITERALS = new Set(['true', 'false', 'null', 'undefined', 'None', 'True', 'False', 'nil']);

type Family =
  | 'js'
  | 'rust'
  | 'python'
  | 'csharp'
  | 'go'
  | 'java'
  | 'c'
  | 'sql'
  | 'shell'
  | 'plain';

function familyOf(language: string): Family {
  const key = language.toLowerCase();
  if (key === 'typescript' || key === 'javascript' || key === 'json') return 'js';
  if (key === 'rust') return 'rust';
  if (key === 'python') return 'python';
  if (key === 'csharp') return 'csharp';
  if (key === 'go') return 'go';
  if (key === 'java') return 'java';
  if (key === 'c' || key === 'cpp') return 'c';
  if (key === 'sql') return 'sql';
  if (key === 'shell' || key === 'powershell') return 'shell';
  return 'plain';
}

function keywordsFor(family: Family): Set<string> {
  switch (family) {
    case 'js':
      return new Set(JS_KEYWORDS);
    case 'rust':
      return new Set(RS_KEYWORDS);
    case 'python':
      return new Set(PY_KEYWORDS);
    case 'csharp':
      return new Set(CS_KEYWORDS);
    case 'go':
      return new Set(GO_KEYWORDS);
    case 'java':
      return new Set(JAVA_KEYWORDS);
    case 'c':
      return new Set(C_KEYWORDS);
    case 'sql':
      return new Set(SQL_KEYWORDS);
    case 'shell':
      return new Set(SHELL_KEYWORDS);
    default:
      return new Set();
  }
}

function lineCommentMarkers(family: Family): string[] {
  switch (family) {
    case 'python':
    case 'shell':
      return ['#'];
    case 'sql':
      return ['--'];
    case 'js':
    case 'rust':
    case 'csharp':
    case 'go':
    case 'java':
    case 'c':
      return ['//'];
    default:
      return [];
  }
}

function supportsBlockComment(family: Family): boolean {
  return family === 'js' || family === 'rust' || family === 'csharp' || family === 'go' || family === 'java' || family === 'c';
}

const WORD_START = /[A-Za-z_$]/;
const WORD_PART = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;

/**
 * Tokenise one line. `inBlockComment` carries C-style block comment state
 * between lines and is updated in place by the caller.
 */
export function tokenizeLine(
  line: string,
  language: string,
  state: { inBlockComment: boolean },
): CodeToken[] {
  const family = familyOf(language);
  const keywords = keywordsFor(family);
  const markers = lineCommentMarkers(family);
  const block = supportsBlockComment(family);
  const tokens: CodeToken[] = [];
  // Only JS-family languages use the uppercase `/* */` convention with CSS-like
  // meaning; keep the tokenizer predictable for everything else.
  const push = (kind: TokenKind, text: string) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push({ kind, text });
  };

  let index = 0;
  while (index < line.length) {
    if (state.inBlockComment) {
      const end = block ? line.indexOf('*/', index) : -1;
      if (end === -1) {
        push('comment', line.slice(index));
        index = line.length;
      } else {
        push('comment', line.slice(index, end + 2));
        index = end + 2;
        state.inBlockComment = false;
      }
      continue;
    }
    const rest = line.slice(index);
    if (block && rest.startsWith('/*')) {
      const end = line.indexOf('*/', index + 2);
      if (end === -1) {
        push('comment', rest);
        state.inBlockComment = true;
        index = line.length;
      } else {
        push('comment', line.slice(index, end + 2));
        index = end + 2;
      }
      continue;
    }
    const marker = markers.find((item) => rest.startsWith(item));
    if (marker) {
      push('comment', rest);
      index = line.length;
      continue;
    }
    const char = line[index];
    if (char === '"' || char === "'" || (char === '`' && family === 'js')) {
      let cursor = index + 1;
      while (cursor < line.length) {
        if (line[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (line[cursor] === char) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      push('string', line.slice(index, cursor));
      index = cursor;
      continue;
    }
    if (DIGIT.test(char) || (char === '.' && DIGIT.test(line[index + 1] ?? ''))) {
      let cursor = index;
      if (line.slice(index, index + 2).toLowerCase() === '0x') {
        cursor += 2;
        while (cursor < line.length && /[0-9a-fA-F_]/.test(line[cursor])) cursor += 1;
      } else {
        while (cursor < line.length && /[0-9_.]/.test(line[cursor])) cursor += 1;
        if (cursor < line.length && /[eE]/.test(line[cursor])) {
          cursor += 1;
          if (line[cursor] === '+' || line[cursor] === '-') cursor += 1;
          while (cursor < line.length && DIGIT.test(line[cursor])) cursor += 1;
        }
      }
      push('number', line.slice(index, cursor));
      index = cursor;
      continue;
    }
    if (WORD_START.test(char)) {
      let cursor = index + 1;
      while (cursor < line.length && WORD_PART.test(line[cursor])) cursor += 1;
      const word = line.slice(index, cursor);
      const lower = word.toLowerCase();
      if (LITERALS.has(word)) push('literal', word);
      else if (keywords.has(family === 'sql' ? lower : word)) push('keyword', word);
      else if (/^[A-Z]/.test(word) && word.length > 1) push('type', word);
      else push('plain', word);
      index = cursor;
      continue;
    }
    push('plain', char);
    index += 1;
  }
  return tokens;
}

export function escapeCodeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Highlight a whole document into HTML spans. Ends with a trailing newline marker. */
export function highlightCode(source: string, language: string): string {
  if (lineCount(source) > 6000) return escapeCodeHtml(source);
  const state = { inBlockComment: false };
  const lines = source.split('\n');
  const rendered = lines.map((line) => {
    const tokens = tokenizeLine(line, language, state);
    return tokens
      .map((token) =>
        token.kind === 'plain'
          ? escapeCodeHtml(token.text)
          : `<span class="tok-${token.kind}">${escapeCodeHtml(token.text)}</span>`,
      )
      .join('');
  });
  // A trailing newline keeps the overlay height equal to the textarea's last line.
  return rendered.join('\n') + '\n';
}

function lineCount(source: string): number {
  let count = 1;
  for (let index = 0; index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10) count += 1;
  }
  return count;
}
