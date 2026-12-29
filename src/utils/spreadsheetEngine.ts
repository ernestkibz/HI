export type CellGrid = Record<string, string>;

export function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let index = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    index = index * 26 + (upper.charCodeAt(i) - 64);
  }
  return index - 1;
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!match) return null;
  return {
    col: letterToColIndex(match[1]),
    row: parseInt(match[2], 10) - 1,
  };
}

export function expandRange(startRef: string, endRef: string): string[] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const refs: string[] = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      refs.push(`${colIndexToLetter(c)}${r + 1}`);
    }
  }
  return refs;
}

function getNumericValues(
  argStr: string,
  grid: CellGrid,
  visiting: Set<string>
): number[] {
  const parts = argStr.split(',').map((s) => s.trim()).filter(Boolean);
  const values: number[] = [];
  for (const part of parts) {
    if (part.includes(':')) {
      const [startRef, endRef] = part.split(':');
      const refs = expandRange(startRef, endRef);
      for (const ref of refs) {
        const val = evaluateCell(ref, grid, visiting);
        const num = typeof val === 'number' ? val : parseFloat(String(val));
        if (Number.isFinite(num)) values.push(num);
      }
    } else if (/^\$?[A-Za-z]+\$?\d+$/.test(part)) {
      const val = evaluateCell(part.replace(/\$/g, '').toUpperCase(), grid, visiting);
      const num = typeof val === 'number' ? val : parseFloat(String(val));
      if (Number.isFinite(num)) values.push(num);
    } else {
      const num = parseFloat(part);
      if (Number.isFinite(num)) values.push(num);
    }
  }
  return values;
}

function evalArithmetic(expr: string): number | string {
  // Tokenize numbers and + - * / ( )
  const cleaned = expr.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(cleaned)) {
    return '#VALUE!';
  }
  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i++];
      }
      tokens.push(num);
    } else if (/[+\-*/()]/.test(ch)) {
      tokens.push(ch);
      i++;
    } else {
      return '#VALUE!';
    }
  }

  let pos = 0;
  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) throw new Error('#DIV/0!');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    const token = tokens[pos];
    if (token === '+') {
      pos++;
      return parseFactor();
    }
    if (token === '-') {
      pos++;
      return -parseFactor();
    }
    if (token === '(') {
      pos++;
      const val = parseExpression();
      if (tokens[pos] !== ')') throw new Error('#ERROR!');
      pos++;
      return val;
    }
    const num = parseFloat(token);
    if (!Number.isFinite(num)) throw new Error('#VALUE!');
    pos++;
    return num;
  }

  try {
    const result = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(result)) return '#ERROR!';
    return Math.round(result * 1e6) / 1e6;
  } catch (err) {
    return err instanceof Error ? err.message : '#ERROR!';
  }
}

export function evaluateCell(
  cellKey: string,
  grid: CellGrid,
  visiting: Set<string> = new Set()
): string | number {
  const key = cellKey.toUpperCase();
  if (visiting.has(key)) return '#CYCLE!';
  const raw = grid[key] ?? '';
  if (!raw.startsWith('=')) {
    const trimmed = raw.trim();
    if (trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    return raw;
  }

  const nextVisiting = new Set(visiting);
  nextVisiting.add(key);

  let expr = raw.slice(1).trim();

  // Resolve built-in Excel functions (innermost first via simple loop)
  const fnRegex = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(([^()]*)\)/i;
  let guard = 0;
  while (fnRegex.test(expr) && guard++ < 16) {
    expr = expr.replace(fnRegex, (_match, fnName: string, args: string) => {
      const nums = getNumericValues(args, grid, nextVisiting);
      const upper = fnName.toUpperCase();
      if (upper === 'SUM') {
        return String(nums.reduce((a, b) => a + b, 0));
      }
      if (upper === 'AVERAGE' || upper === 'AVG') {
        if (nums.length === 0) return '0';
        return String(nums.reduce((a, b) => a + b, 0) / nums.length);
      }
      if (upper === 'MIN') {
        return nums.length === 0 ? '0' : String(Math.min(...nums));
      }
      if (upper === 'MAX') {
        return nums.length === 0 ? '0' : String(Math.max(...nums));
      }
      if (upper === 'COUNT') {
        return String(nums.length);
      }
      return '0';
    });
  }

  // Substitute cell references with numeric values
  let missingError: string | null = null;
  expr = expr.replace(/\$?([A-Za-z]+)\$?(\d+)/g, (_m, col: string, row: string) => {
    const refKey = `${col.toUpperCase()}${row}`;
    const val = evaluateCell(refKey, grid, nextVisiting);
    if (typeof val === 'string' && val.startsWith('#')) {
      missingError = val;
      return '0';
    }
    const num = typeof val === 'number' ? val : parseFloat(val);
    return Number.isFinite(num) ? String(num) : '0';
  });

  if (missingError) return missingError;
  return evalArithmetic(expr);
}

export function formatCellValue(
  value: string | number,
  format: 'general' | 'currency' | 'percent' | 'number'
): string {
  if (typeof value === 'string') return value;
  if (format === 'currency') {
    return value.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (format === 'percent') {
    return `${(value * 100).toFixed(1)}%`;
  }
  if (format === 'number') {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

export function gridToCsv(grid: CellGrid, rows: number, cols: number): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const rowVals: string[] = [];
    for (let c = 0; c < cols; c++) {
      const key = `${colIndexToLetter(c)}${r + 1}`;
      const val = String(evaluateCell(key, grid));
      rowVals.push(val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val);
    }
    lines.push(rowVals.join(','));
  }
  return lines.join('\n');
}
