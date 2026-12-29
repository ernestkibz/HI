export type TokenType =
  | 'plain'
  | 'keyword'
  | 'type'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'operator'
  | 'property'
  | 'punctuation';

export interface HighlightToken {
  type: TokenType;
  value: string;
}

const TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'as', 'default', 'class', 'extends', 'implements',
  'interface', 'type', 'enum', 'function', 'return', 'const', 'let', 'var',
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
  'try', 'catch', 'finally', 'throw', 'new', 'this', 'super', 'async', 'await',
  'private', 'public', 'protected', 'readonly', 'static', 'void', 'null',
  'undefined', 'true', 'false', 'typeof', 'instanceof', 'in', 'of',
]);

const SQL_KEYWORDS = new Set([
  'CREATE', 'TABLE', 'PRIMARY', 'KEY', 'NOT', 'NULL', 'UNIQUE', 'DEFAULT',
  'NOW', 'REFERENCES', 'INDEX', 'ON', 'DESC', 'ASC', 'SELECT', 'FROM',
  'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN',
  'AND', 'OR', 'ORDER', 'BY', 'LIMIT', 'AS', 'VARCHAR', 'INTEGER', 'UUID',
  'TIMESTAMPTZ', 'CHAR',
]);

export const TOKEN_COLORS: Record<TokenType, string> = {
  plain: '#d4d4d4',
  keyword: '#569cd6',
  type: '#4ec9b0',
  string: '#ce9178',
  comment: '#6a9955',
  number: '#b5cea8',
  function: '#dcdcaa',
  operator: '#d4d4d4',
  property: '#9cdcfe',
  punctuation: '#808080',
};

export function tokenizeLine(
  line: string,
  language: 'typescript' | 'json' | 'css' | 'markdown' | 'sql'
): HighlightToken[] {
  if (language === 'markdown') {
    if (line.startsWith('#')) {
      return [{ type: 'keyword', value: line }];
    }
    if (line.trim().startsWith('-') || /^\d+\./.test(line.trim())) {
      return [{ type: 'property', value: line }];
    }
    return [{ type: 'plain', value: line }];
  }

  const tokens: HighlightToken[] = [];
  let i = 0;

  while (i < line.length) {
    // Line comments
    if (line.startsWith('//', i) || (language === 'sql' && line.startsWith('--', i))) {
      tokens.push({ type: 'comment', value: line.slice(i) });
      break;
    }

    // Strings & template literals
    const ch = line[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      const rawStr = line.slice(i, j);
      if (language === 'json' && line.slice(j).trimStart().startsWith(':')) {
        tokens.push({ type: 'property', value: rawStr });
      } else {
        tokens.push({ type: 'string', value: rawStr });
      }
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) && (i === 0 || !/[A-Za-z_$]/.test(line[i - 1]))) {
      let j = i;
      while (j < line.length && /[\d._]/.test(line[j])) j++;
      tokens.push({ type: 'number', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const nextNonSpace = line.slice(j).trimStart()[0];

      if (language === 'sql' && SQL_KEYWORDS.has(word.toUpperCase())) {
        tokens.push({ type: 'keyword', value: word });
      } else if (language !== 'sql' && TS_KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (nextNonSpace === '(') {
        tokens.push({ type: 'function', value: word });
      } else if (/^[A-Z][A-Za-z0-9]*$/.test(word)) {
        tokens.push({ type: 'type', value: word });
      } else if (nextNonSpace === ':' && language === 'typescript') {
        tokens.push({ type: 'property', value: word });
      } else {
        tokens.push({ type: 'plain', value: word });
      }
      i = j;
      continue;
    }

    // Whitespace & punctuation batching
    let j = i + 1;
    while (
      j < line.length &&
      !/[A-Za-z0-9_$'"`-]/.test(line[j]) &&
      !line.startsWith('//', j)
    ) {
      j++;
    }
    const chunk = line.slice(i, j);
    tokens.push({
      type: /[{}()[\];,.]/.test(chunk) ? 'punctuation' : 'plain',
      value: chunk,
    });
    i = j;
  }

  return tokens;
}
