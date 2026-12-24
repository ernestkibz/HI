/** CSV parsing/serialisation and the formula engine for HI Sheets. */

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
    } else if (ch !== '\r') {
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

type Scalar = number | string | boolean;
type Arg = Scalar | Scalar[];
/** Result of a comparison or logical expression, or a scalar value. */
type Value = Scalar;

function isRange(arg: Arg): arg is Scalar[] {
  return Array.isArray(arg);
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    if (Number.isNaN(value)) return '#NUM!';
    return value > 0 ? '#DIV/0!' : '#NUM!';
  }
  const rounded = Math.round(value * 1e10) / 1e10;
  return String(rounded);
}

function scalarToText(value: Scalar): string {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return formatNumber(value);
  return value;
}

function scalarToNumber(value: Scalar): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (Number.isFinite(n)) return n;
  throw new FormulaError('#VALUE!');
}

function flattenNumbers(args: Arg[], strictScalars = true): number[] {
  const values: number[] = [];
  for (const arg of args) {
    if (isRange(arg)) {
      for (const item of arg) {
        if (typeof item === 'number') values.push(item);
        else if (typeof item === 'string' && item.trim() !== '' && Number.isFinite(Number(item))) values.push(Number(item));
      }
    } else if (typeof arg === 'number') values.push(arg);
    else if (typeof arg === 'string' && arg.trim() !== '' && Number.isFinite(Number(arg))) values.push(Number(arg));
    else if (arg === '' || arg === undefined) continue;
    else if (strictScalars) throw new FormulaError('#VALUE!');
  }
  return values;
}

function parseCriteria(criteria: Scalar): (value: Scalar) => boolean {
  if (typeof criteria === 'number') return (v) => typeof v === 'number' ? v === criteria : Number(v) === criteria;
  const text = String(criteria);
  const match = /^(<=|>=|<>|=|<|>)?\s*(.*)$/.exec(text.trim());
  const op = match?.[1] || '=';
  const rhs = (match?.[2] || '').trim();
  const rhsNum = rhs !== '' && Number.isFinite(Number(rhs)) ? Number(rhs) : null;
  return (value: Scalar) => {
    if (rhsNum !== null) {
      const left = typeof value === 'number' ? value : Number(value);
      if (value === '' || Number.isNaN(left)) return op === '<>';
      switch (op) {
        case '<': return left < rhsNum;
        case '<=': return left <= rhsNum;
        case '>': return left > rhsNum;
        case '>=': return left >= rhsNum;
        case '<>': return left !== rhsNum;
        default: return left === rhsNum;
      }
    }
    const a = scalarToText(value).toLowerCase();
    const b = rhs.toLowerCase();
    if (op === '<>') return a !== b;
    if (op === '=' || op === '') return a === b;
    if (op === '<') return a < b;
    if (op === '<=') return a <= b;
    if (op === '>') return a > b;
    return a >= b;
  };
}

function evaluateFormula(rows: string[][], expression: string, visiting: Set<string>): Scalar {
  const src = expression;
  let pos = 0;

  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  };

  function cellValue(row: number, col: number): Scalar {
    const raw = rows[row]?.[col];
    if (raw === undefined || raw === '') return '';
    const key = `${row}:${col}`;
    const evaluated = evaluateCellInner(rows, row, col, visiting);
    if (evaluated === '') return '';
    if (typeof evaluated === 'string' && evaluated.startsWith('#')) throw new FormulaError(evaluated);
    // Numeric-looking plain cell values become numbers for arithmetic.
    if (raw.startsWith('=')) return evaluated;
    if (typeof evaluated === 'string' && evaluated.trim() !== '' && Number.isFinite(Number(evaluated))) return Number(evaluated);
    return evaluated;
  }

  function parseRange(range: string): Scalar[] {
    const [a, b] = range.split(':');
    const start = parseCellRef(a);
    const end = parseCellRef(b || a);
    if (!start || !end) throw new FormulaError('#REF!');
    const values: Scalar[] = [];
    for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r += 1) {
      for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c += 1) {
        const raw = rows[r]?.[c] ?? '';
        if (raw.trim() === '') {
          values.push('');
        } else {
          values.push(cellValue(r, c));
        }
      }
    }
    return values;
  }

  function parseArgs(): Arg[] {
    const args: Arg[] = [];
    skipWs();
    if (src[pos] === ')') return args;
    for (;;) {
      skipWs();
      const rangeMatch = /^\$?[A-Za-z]{1,3}\$?\d+\s*:\s*\$?[A-Za-z]{1,3}\$?\d+/.exec(src.slice(pos));
      if (rangeMatch) {
        args.push(parseRange(rangeMatch[0].replace(/\s+/g, '')));
        pos += rangeMatch[0].length;
      } else {
        args.push(parseExpr());
      }
      skipWs();
      if (src[pos] === ',') {
        pos += 1;
        continue;
      }
      break;
    }
    return args;
  }

  function first(arg: Arg | undefined): Scalar {
    if (arg === undefined) return '';
    return isRange(arg) ? (arg[0] ?? '') : arg;
  }

  function argValue(arg: Arg | undefined): Scalar {
    if (arg === undefined) return '';
    return isRange(arg) ? (arg[0] ?? '') : arg;
  }

  function callFunction(name: string, args: Arg[]): Scalar {
    const numArgs = () => args.map((a) => scalarToNumber(argValue(a)));
    switch (name) {
      case 'SUM':
        return flattenNumbers(args).reduce((a, b) => a + b, 0);
      case 'AVERAGE':
      case 'AVG': {
        const nums = flattenNumbers(args);
        if (!nums.length) throw new FormulaError('#DIV/0!');
        return nums.reduce((a, b) => a + b, 0) / nums.length;
      }
      case 'MEDIAN': {
        const nums = flattenNumbers(args).sort((a, b) => a - b);
        if (!nums.length) throw new FormulaError('#NUM!');
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      case 'MIN': {
        const nums = flattenNumbers(args);
        return nums.length ? Math.min(...nums) : 0;
      }
      case 'MAX': {
        const nums = flattenNumbers(args);
        return nums.length ? Math.max(...nums) : 0;
      }
      case 'COUNT':
        return flattenNumbers(args, false).length;
      case 'COUNTA': {
        let count = 0;
        for (const arg of args) {
          if (isRange(arg)) count += arg.filter((v) => v !== '').length;
          else if (arg !== '') count += 1;
        }
        return count;
      }
      case 'PRODUCT': {
        const nums = flattenNumbers(args);
        return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
      }
      case 'ROUND': {
        const [value, digits = 0] = numArgs();
        const factor = Math.pow(10, digits);
        return Math.round(value * factor) / factor;
      }
      case 'ABS':
        return Math.abs(scalarToNumber(first(args[0])));
      case 'SQRT': {
        const value = scalarToNumber(first(args[0]));
        if (value < 0) throw new FormulaError('#NUM!');
        return Math.sqrt(value);
      }
      case 'POWER':
        return Math.pow(scalarToNumber(argValue(args[0])), scalarToNumber(argValue(args[1])));
      case 'IF': {
        const cond = argValue(args[0]);
        const truthy = typeof cond === 'boolean' ? cond : typeof cond === 'number' ? cond !== 0 : !!cond;
        return truthy ? argValue(args[1]) : argValue(args[2]);
      }
      case 'AND':
        return args.every((arg) => {
          const v = argValue(arg);
          return typeof v === 'boolean' ? v : scalarToNumber(v) !== 0;
        });
      case 'OR':
        return args.some((arg) => {
          const v = argValue(arg);
          return typeof v === 'boolean' ? v : scalarToNumber(v) !== 0;
        });
      case 'NOT': {
        const v = argValue(args[0]);
        return !(typeof v === 'boolean' ? v : scalarToNumber(v) !== 0);
      }
      case 'COUNTIF': {
        const range = isRange(args[0]) ? args[0] : [args[0]];
        const test = parseCriteria(argValue(args[1]));
        return range.filter((v) => v !== '' && test(v)).length;
      }
      case 'SUMIF': {
        const range = isRange(args[0]) ? args[0] : [args[0]];
        const test = parseCriteria(argValue(args[1]));
        const sumRange = isRange(args[2]) ? args[2] : range;
        let total = 0;
        range.forEach((v, index) => {
          if (v !== '' && test(v)) {
            const target = sumRange[index];
            if (typeof target === 'number') total += target;
            else if (typeof target === 'string' && Number.isFinite(Number(target))) total += Number(target);
          }
        });
        return total;
      }
      case 'CONCAT':
      case 'CONCATENATE': {
        let out = '';
        for (const arg of args) {
          if (isRange(arg)) out += arg.map(scalarToText).join('');
          else out += scalarToText(arg);
        }
        return out;
      }
      case 'LEN':
        return scalarToText(first(args[0])).length;
      case 'UPPER':
        return scalarToText(first(args[0])).toUpperCase();
      case 'LOWER':
        return scalarToText(first(args[0])).toLowerCase();
      case 'TRIM':
        return scalarToText(first(args[0])).trim().replace(/\s+/g, ' ');
      case 'LEFT': {
        const text = scalarToText(first(args[0]));
        const n = args[1] !== undefined ? scalarToNumber(argValue(args[1])) : 1;
        return text.slice(0, Math.max(0, Math.floor(n)));
      }
      case 'RIGHT': {
        const text = scalarToText(first(args[0]));
        const n = args[1] !== undefined ? scalarToNumber(argValue(args[1])) : 1;
        return n <= 0 ? '' : text.slice(Math.max(0, text.length - Math.floor(n)));
      }
      case 'MID': {
        const text = scalarToText(first(args[0]));
        const start = scalarToNumber(argValue(args[1]));
        const n = scalarToNumber(argValue(args[2]));
        return text.slice(Math.max(0, Math.floor(start) - 1), Math.max(0, Math.floor(start) - 1 + Math.floor(n)));
      }
      default:
        throw new FormulaError('#NAME?');
    }
  }

  function parsePrimary(): Scalar {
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
      if (src[pos] !== '"') throw new FormulaError('#ERROR!');
      pos += 1;
      return text;
    }
    const numberMatch = /^\d+(\.\d+)?/.exec(src.slice(pos));
    if (numberMatch) {
      pos += numberMatch[0].length;
      return Number(numberMatch[0]);
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(pos));
    if (identMatch) {
      const token = identMatch[0];
      const name = token.toUpperCase();
      pos += token.length;
      skipWs();
      if (src[pos] === '(') {
        pos += 1;
        const args = parseArgs();
        skipWs();
        if (src[pos] !== ')') throw new FormulaError('#ERROR!');
        pos += 1;
        return callFunction(name, args);
      }
      if (name === 'TRUE') return true;
      if (name === 'FALSE') return false;
      const ref = parseCellRef(token);
      if (!ref) throw new FormulaError('#NAME?');
      return cellValue(ref.row, ref.col);
    }
    throw new FormulaError('#ERROR!');
  }

  function parsePower(): Scalar {
    let base = parsePrimary();
    skipWs();
    while (src[pos] === '^') {
      pos += 1;
      base = Math.pow(scalarToNumber(base), scalarToNumber(parseUnary()));
      skipWs();
    }
    return base;
  }

  function parseUnary(): Scalar {
    skipWs();
    if (src[pos] === '-') {
      pos += 1;
      return -scalarToNumber(parseUnary());
    }
    if (src[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    return parsePower();
  }

  function parseTerm(): Scalar {
    let value = parseUnary();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '*') {
        pos += 1;
        value = scalarToNumber(value) * scalarToNumber(parseUnary());
      } else if (ch === '/') {
        pos += 1;
        const rhs = scalarToNumber(parseUnary());
        if (rhs === 0) throw new FormulaError('#DIV/0!');
        value = scalarToNumber(value) / rhs;
      } else {
        break;
      }
    }
    return value;
  }

  function parseAdd(): Scalar {
    let value = parseTerm();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '+') {
        pos += 1;
        value = scalarToNumber(value) + scalarToNumber(parseTerm());
      } else if (ch === '-') {
        pos += 1;
        value = scalarToNumber(value) - scalarToNumber(parseTerm());
      } else {
        break;
      }
    }
    return value;
  }

  function parseConcat(): Scalar {
    let value = parseAdd();
    for (;;) {
      skipWs();
      if (src[pos] === '&') {
        pos += 1;
        value = scalarToText(value) + scalarToText(parseAdd());
      } else break;
    }
    return value;
  }

  function parseComparison(): Scalar {
    let left = parseConcat();
    for (;;) {
      skipWs();
      const two = src.slice(pos, pos + 2);
      const one = src[pos];
      let op = '';
      if (two === '<>' || two === '<=' || two === '>=') op = two;
      else if (one === '=' || one === '<' || one === '>') op = one;
      if (!op) break;
      pos += op.length;
      const right = parseConcat();
      const bothNumeric = (typeof left === 'number' || (typeof left === 'string' && left.trim() !== '' && Number.isFinite(Number(left)))) &&
        (typeof right === 'number' || (typeof right === 'string' && right.trim() !== '' && Number.isFinite(Number(right))));
      if (bothNumeric) {
        const a = scalarToNumber(left);
        const b = scalarToNumber(right);
        if (op === '=') left = a === b;
        else if (op === '<>') left = a !== b;
        else if (op === '<') left = a < b;
        else if (op === '<=') left = a <= b;
        else if (op === '>') left = a > b;
        else left = a >= b;
      } else {
        const a = scalarToText(left).toLowerCase();
        const b = scalarToText(right).toLowerCase();
        if (op === '=') left = a === b;
        else if (op === '<>') left = a !== b;
        else if (op === '<') left = a < b;
        else if (op === '<=') left = a <= b;
        else if (op === '>') left = a > b;
        else left = a >= b;
      }
    }
    return left;
  }

  const parseExpr = parseComparison;

  const result = parseExpr();
  skipWs();
  if (pos < src.length) throw new FormulaError('#ERROR!');
  return result;
}

function evaluateCellInner(rows: string[][], row: number, col: number, visiting: Set<string>): Scalar {
  const raw = rows[row]?.[col] ?? '';
  if (!raw.startsWith('=')) {
    if (raw.trim() !== '' && Number.isFinite(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw.trim())) return Number(raw);
    return raw;
  }
  const key = `${row}:${col}`;
  if (visiting.has(key)) return '#CYCLE!';
  visiting.add(key);
  try {
    return evaluateFormula(rows, raw.slice(1), visiting);
  } catch (err) {
    if (err instanceof FormulaError) return err.message;
    return '#ERROR!';
  } finally {
    visiting.delete(key);
  }
}

export function evaluateCell(rows: string[][], row: number, col: number, visiting = new Set<string>()): string {
  const raw = rows[row]?.[col] ?? '';
  if (!raw.startsWith('=')) return raw;
  const value = evaluateCellInner(rows, row, col, visiting);
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}
