/** CSV parsing/serialisation and a small formula evaluator for HI Sheets. */

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/\r\n/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function toCSV(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell ?? '';
          if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
          return value;
        })
        .join(','),
    )
    .join('\n');
}

export function columnName(index: number): string {
  let n = index;
  let name = '';
  while (n >= 0) {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  }
  return name;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref.trim());
  if (!match) return null;
  const letters = match[1].toUpperCase();
  let col = 0;
  for (const ch of letters) col = col * 26 + (ch.charCodeAt(0) - 64);
  const row = Number(match[2]) - 1;
  if (row < 0 || col < 1) return null;
  return { row, col: col - 1 };
}

class FormulaError extends Error {}

function numeric(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return 0;
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  throw new FormulaError('#VALUE!');
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '#DIV/0!';
  const rounded = Math.round(value * 1e10) / 1e10;
  return String(rounded);
}

export function evaluateCell(rows: string[][], row: number, col: number, visiting = new Set<string>()): string {
  const raw = rows[row]?.[col] ?? '';
  if (!raw.startsWith('=')) return raw;
  const key = `${row}:${col}`;
  if (visiting.has(key)) return '#CYCLE!';
  visiting.add(key);
  try {
    const value = evaluateFormula(rows, raw.slice(1), visiting);
    return formatNumber(value);
  } catch (err) {
    if (err instanceof FormulaError) return err.message;
    return '#ERROR!';
  } finally {
    visiting.delete(key);
  }
}

function evaluateFormula(rows: string[][], expression: string, visiting: Set<string>): number {
  const src = expression;
  let pos = 0;

  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  };

  function cellValue(row: number, col: number): number {
    const raw = rows[row]?.[col];
    if (raw === undefined) return 0;
    const value = evaluateCell(rows, row, col, visiting);
    if (value.startsWith('#')) throw new FormulaError(value);
    return numeric(value);
  }

  function parseRange(range: string): number[] {
    const [a, b] = range.split(':');
    const start = parseCellRef(a);
    const end = parseCellRef(b || a);
    if (!start || !end) throw new FormulaError('#REF!');
    const values: number[] = [];
    for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r += 1) {
      for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c += 1) {
        const raw = rows[r]?.[c] ?? '';
        if (raw.trim() === '') continue;
        values.push(cellValue(r, c));
      }
    }
    return values;
  }

  function parseArgs(): number[] {
    const args: number[] = [];
    skipWs();
    if (src[pos] === ')') return args;
    for (;;) {
      args.push(parseExpr());
      skipWs();
      if (src[pos] === ',') {
        pos += 1;
        continue;
      }
      break;
    }
    return args;
  }

  function parsePrimary(): number {
    skipWs();
    const ch = src[pos];
    if (ch === '(') {
      pos += 1;
      const value = parseExpr();
      skipWs();
      if (src[pos] !== ')') throw new FormulaError('#ERROR!');
      pos += 1;
      return value;
    }
    if (ch === '"') {
      pos += 1;
      let text = '';
      while (pos < src.length && src[pos] !== '"') {
        text += src[pos];
        pos += 1;
      }
      pos += 1;
      throw new FormulaError(text ? '#VALUE!' : '#VALUE!');
    }
    const numberMatch = /^\d+(\.\d+)?/.exec(src.slice(pos));
    if (numberMatch) {
      pos += numberMatch[0].length;
      return Number(numberMatch[0]);
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_.]*(\(?)/.exec(src.slice(pos));
    if (identMatch) {
      const name = identMatch[0].replace(/\($/, '').toUpperCase();
      pos += name.length;
      skipWs();
      if (src[pos] === '(') {
        pos += 1;
        // Ranges inside aggregate functions.
        if (['SUM', 'AVERAGE', 'AVG', 'MIN', 'MAX', 'COUNT'].includes(name)) {
          const values: number[] = [];
          skipWs();
          while (pos < src.length && src[pos] !== ')') {
            skipWs();
            if (src[pos] === ',') {
              pos += 1;
              continue;
            }
            let saved = pos;
            const rangeMatch = /^\$?[A-Za-z]{1,3}\$?\d+\s*:\s*\$?[A-Za-z]{1,3}\$?\d+/.exec(src.slice(pos));
            if (rangeMatch) {
              values.push(...parseRange(rangeMatch[0].replace(/\s+/g, '')));
              pos += rangeMatch[0].length;
            } else {
              pos = saved;
              values.push(parseExpr());
            }
            skipWs();
            if (src[pos] === ',') pos += 1;
            else if (src[pos] !== ')') throw new FormulaError('#ERROR!');
          }
          if (src[pos] !== ')') throw new FormulaError('#ERROR!');
          pos += 1;
          if (name === 'SUM') return values.reduce((a, b) => a + b, 0);
          if (name === 'AVERAGE' || name === 'AVG') {
            if (!values.length) throw new FormulaError('#DIV/0!');
            return values.reduce((a, b) => a + b, 0) / values.length;
          }
          if (name === 'MIN') return values.length ? Math.min(...values) : 0;
          if (name === 'MAX') return values.length ? Math.max(...values) : 0;
          return values.length;
        }
        if (name === 'ROUND') {
          const args = parseArgs();
          if (src[pos] !== ')') throw new FormulaError('#ERROR!');
          pos += 1;
          const digits = args[1] ?? 0;
          const factor = Math.pow(10, digits);
          return Math.round((args[0] ?? 0) * factor) / factor;
        }
        if (name === 'ABS') {
          const args = parseArgs();
          if (src[pos] !== ')') throw new FormulaError('#ERROR!');
          pos += 1;
          return Math.abs(args[0] ?? 0);
        }
        if (name === 'PRODUCT') {
          const args = parseArgs();
          if (src[pos] !== ')') throw new FormulaError('#ERROR!');
          pos += 1;
          return args.reduce((a, b) => a * b, args.length ? 1 : 0);
        }
        throw new FormulaError('#NAME?');
      }
      const ref = parseCellRef(identMatch[0]);
      if (!ref) throw new FormulaError('#NAME?');
      return cellValue(ref.row, ref.col);
    }
    throw new FormulaError('#ERROR!');
  }

  function parsePower(): number {
    const base = parsePrimary();
    skipWs();
    if (src[pos] === '^') {
      pos += 1;
      return Math.pow(base, parseUnary());
    }
    return base;
  }

  function parseUnary(): number {
    skipWs();
    if (src[pos] === '-') {
      pos += 1;
      return -parseUnary();
    }
    if (src[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    return parsePower();
  }

  function parseTerm(): number {
    let value = parseUnary();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '*') {
        pos += 1;
        value *= parseUnary();
      } else if (ch === '/') {
        pos += 1;
        const rhs = parseUnary();
        if (rhs === 0) throw new FormulaError('#DIV/0!');
        value /= rhs;
      } else {
        break;
      }
    }
    return value;
  }

  function parseExpr(): number {
    let value = parseTerm();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '+') {
        pos += 1;
        value += parseTerm();
      } else if (ch === '-') {
        pos += 1;
        value -= parseTerm();
      } else {
        break;
      }
    }
    return value;
  }

  const result = parseExpr();
  skipWs();
  if (pos < src.length) throw new FormulaError('#ERROR!');
  return result;
}
