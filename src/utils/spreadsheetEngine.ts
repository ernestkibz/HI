export type CellGrid = Record<string, string>;

/** Resolve another sheet's grid by name, for `Sheet2!A1` references. */
export type SheetResolver = (sheetName: string) => CellGrid | null;

function unescapeSheetName(raw: string): string {
  return raw.replace(/''/g, "'");
}

/** Split an optional `Sheet!` or `'Sheet name'!` prefix from a reference. */
function splitSheetPrefix(text: string): { sheet: string | null; rest: string } {
  const trimmed = text.trim();
  const match = /^(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!(.+)$/.exec(trimmed);
  if (!match) return { sheet: null, rest: trimmed };
  const sheet = match[1] !== undefined ? unescapeSheetName(match[1]) : match[2];
  return { sheet, rest: match[3].trim() };
}

/** Quote a sheet name for a formula when it is not a plain identifier. */
export function quoteSheetName(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrite `OldName!` references in a formula after a sheet is renamed. Keeps
 * quoted names quoted and unquoted names unquoted.
 */
export function renameSheetRefsInFormula(raw: string, oldName: string, newName: string): string {
  if (!raw.startsWith('=') || oldName === newName) return raw;
  const quotedOld = escapeRegExp(oldName.replace(/'/g, "''"));
  const replacement = `${quoteSheetName(newName)}!`;
  let out = raw.replace(new RegExp(`'${quotedOld}'!`, 'gi'), () => replacement);
  out = out.replace(
    new RegExp(`(^|[^A-Za-z0-9_'])${escapeRegExp(oldName)}!`, 'gi'),
    (_match, prefix: string) => `${prefix}${replacement}`,
  );
  return out;
}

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

export type GridAxis = 'row' | 'column';
export type GridDelta = 1 | -1;

export interface RangeBounds {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

export interface ShiftFormulaOptions {
  axis: GridAxis;
  /** 1-based row or column index where the insert/delete happens. */
  at: number;
  /** +1 for insert, -1 for delete. */
  delta: GridDelta;
  maxRows: number;
  maxCols: number;
  /** Whether a reference applies to the edited sheet; null means a local reference. */
  appliesTo: (sheetName: string | null) => boolean;
}

/** Shift zero-based inclusive range bounds for an inserted or deleted row/column. */
export function shiftRangeBounds(
  bounds: RangeBounds,
  axis: GridAxis,
  at: number,
  delta: GridDelta,
  maxRows: number,
  maxCols: number,
): RangeBounds | null {
  const max = axis === 'row' ? maxRows : maxCols;
  if (!Number.isInteger(at) || at < 1 || at > max) return { ...bounds };
  let lo = (axis === 'row' ? bounds.r0 : bounds.c0) + 1;
  let hi = (axis === 'row' ? bounds.r1 : bounds.c1) + 1;
  if (delta === 1) {
    if (lo >= at) {
      lo += 1;
      hi += 1;
    } else if (hi >= at) {
      hi += 1;
    }
    if (lo > max) return null;
    if (hi > max) hi = max;
  } else if (hi >= at) {
    if (lo > at) {
      lo -= 1;
      hi -= 1;
    } else {
      if (lo === at) lo = at;
      hi -= 1;
      if (lo > hi) return null;
    }
  }
  return axis === 'row'
    ? { ...bounds, r0: lo - 1, r1: hi - 1 }
    : { ...bounds, c0: lo - 1, c1: hi - 1 };
}

interface RefToken {
  raw: string;
  absCol: string;
  absRow: string;
  col: number;
  row: number;
  end: number;
}

function parseRefTokenAt(text: string, start: number): RefToken | null {
  const match = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)/.exec(text.slice(start));
  if (!match) return null;
  const end = start + match[0].length;
  const next = text[end] ?? '';
  if (/[A-Za-z0-9_(]/.test(next) || next === '!') return null;
  const row = parseInt(match[4], 10) - 1;
  if (row < 0) return null;
  return {
    raw: match[0],
    absCol: match[1],
    col: letterToColIndex(match[2]),
    absRow: match[3],
    row,
    end,
  };
}

function formatRefToken(token: RefToken, col: number, row: number): string {
  return `${token.absCol}${colIndexToLetter(col)}${token.absRow}${row + 1}`;
}

function shiftSingleRef(
  token: RefToken,
  axis: GridAxis,
  at: number,
  delta: GridDelta,
  maxRows: number,
  maxCols: number,
): RefToken | null {
  const max = axis === 'row' ? maxRows : maxCols;
  const index = (axis === 'row' ? token.row : token.col) + 1;
  let next = index;
  if (delta === 1) {
    if (index >= at) next = index + 1;
    if (next > max) return null;
  } else {
    if (index === at) return null;
    if (index > at) next = index - 1;
  }
  return axis === 'row' ? { ...token, row: next - 1 } : { ...token, col: next - 1 };
}

/**
 * Rewrite A1-style references (and ranges) in a formula after rows or columns
 * are inserted or deleted on one sheet. String literals are left untouched,
 * references to other sheets are kept, and a reference to a deleted cell or an
 * out-of-bounds shifted reference becomes `#REF!`.
 */
export function shiftFormulaReferences(raw: string, options: ShiftFormulaOptions): string {
  if (!raw.startsWith('=')) return raw;
  const { axis, at, delta, maxRows, maxCols, appliesTo } = options;

  const shiftAt = (token: RefToken, sheetName: string | null): string => {
    if (!appliesTo(sheetName)) return token.raw;
    const shifted = shiftSingleRef(token, axis, at, delta, maxRows, maxCols);
    return shifted ? formatRefToken(token, shifted.col, shifted.row) : '#REF!';
  };

  const shiftRange = (first: RefToken, second: RefToken, sheetName: string | null): string => {
    if (!appliesTo(sheetName)) return `${first.raw}:${second.raw}`;
    const bounds = shiftRangeBounds(
      {
        c0: Math.min(first.col, second.col),
        c1: Math.max(first.col, second.col),
        r0: Math.min(first.row, second.row),
        r1: Math.max(first.row, second.row),
      },
      axis,
      at,
      delta,
      maxRows,
      maxCols,
    );
    if (!bounds) return '#REF!';
    const firstLowCol = first.col <= second.col;
    const firstLowRow = first.row <= second.row;
    const startCol = firstLowCol ? bounds.c0 : bounds.c1;
    const startRow = firstLowRow ? bounds.r0 : bounds.r1;
    const endCol = firstLowCol ? bounds.c1 : bounds.c0;
    const endRow = firstLowRow ? bounds.r1 : bounds.r0;
    return `${formatRefToken(first, startCol, startRow)}:${formatRefToken(second, endCol, endRow)}`;
  };

  const readReference = (
    pos: number,
    sheetName: string | null,
  ): { text: string; end: number } | null => {
    const first = parseRefTokenAt(raw, pos);
    if (!first) return null;
    if (raw[first.end] === ':') {
      const second = parseRefTokenAt(raw, first.end + 1);
      if (second) return { text: shiftRange(first, second, sheetName), end: second.end };
    }
    return { text: shiftAt(first, sheetName), end: first.end };
  };

  let out = '';
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < raw.length) {
        if (raw[j] === '"') {
          if (raw[j + 1] === '"') {
            j += 2;
            continue;
          }
          j += 1;
          break;
        }
        j += 1;
      }
      out += raw.slice(i, j);
      i = j;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      let name = '';
      let closed = false;
      while (j < raw.length) {
        if (raw[j] === "'") {
          if (raw[j + 1] === "'") {
            name += "'";
            j += 2;
            continue;
          }
          closed = true;
          j += 1;
          break;
        }
        name += raw[j];
        j += 1;
      }
      if (closed && raw[j] === '!') {
        const prefixEnd = j + 1;
        const ref = readReference(prefixEnd, name);
        if (ref) {
          out += (ref.text === '#REF!' ? '' : raw.slice(i, prefixEnd)) + ref.text;
          i = ref.end;
        } else {
          out += raw.slice(i, prefixEnd);
          i = prefixEnd;
        }
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const sheetPrefix = /^([A-Za-z_][A-Za-z0-9_.]*)!/.exec(raw.slice(i));
      if (sheetPrefix) {
        const prefixEnd = i + sheetPrefix[0].length;
        const ref = readReference(prefixEnd, sheetPrefix[1]);
        if (ref) {
          out += (ref.text === '#REF!' ? '' : sheetPrefix[0]) + ref.text;
          i = ref.end;
        } else {
          out += sheetPrefix[0];
          i = prefixEnd;
        }
        continue;
      }
      const ref = readReference(i, null);
      if (ref) {
        out += ref.text;
        i = ref.end;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

interface NumericArgs {
  values: number[];
  error: string | null;
}

function resolveTargetGrid(
  sheet: string | null,
  grid: CellGrid,
  sheetLabel: string | null,
  resolver?: SheetResolver,
): { grid: CellGrid | null; label: string | null } {
  if (sheet === null) return { grid, label: sheetLabel };
  if (sheetLabel !== null && sheet.toLowerCase() === sheetLabel) {
    return { grid, label: sheetLabel };
  }
  return { grid: resolver ? resolver(sheet) : null, label: sheet.toLowerCase() };
}

function getNumericValues(
  argStr: string,
  grid: CellGrid,
  sheetLabel: string | null,
  visiting: Set<string>,
  resolver?: SheetResolver,
): NumericArgs {
  const parts = argStr.split(',').map((s) => s.trim()).filter(Boolean);
  const values: number[] = [];
  let error: string | null = null;
  for (const part of parts) {
    const { sheet, rest } = splitSheetPrefix(part);
    const target = resolveTargetGrid(sheet, grid, sheetLabel, resolver);
    const pushValue = (val: string | number) => {
      if (typeof val === 'string' && val.startsWith('#')) {
        error = val;
        return;
      }
      const num = typeof val === 'number' ? val : parseFloat(String(val));
      if (Number.isFinite(num)) values.push(num);
    };
    if (rest.includes(':')) {
      if (target.grid === null) {
        error = '#REF!';
        continue;
      }
      const [startRef, endRef] = rest.split(':');
      for (const ref of expandRange(startRef, endRef)) {
        pushValue(evaluateIn(ref, target.grid, target.label, visiting, resolver));
      }
    } else if (/^\$?[A-Za-z]+\$?\d+$/.test(rest)) {
      if (target.grid === null) {
        error = '#REF!';
        continue;
      }
      pushValue(
        evaluateIn(rest.replace(/\$/g, '').toUpperCase(), target.grid, target.label, visiting, resolver),
      );
    } else {
      const literal = /^#(?:REF!|DIV\/0!|VALUE!|CYCLE!|ERROR!|NAME\?|N\/A)/.exec(rest);
      if (literal) {
        error = literal[0];
        continue;
      }
      const num = parseFloat(rest);
      if (Number.isFinite(num)) values.push(num);
    }
  }
  return { values, error };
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

function evaluateIn(
  cellKey: string,
  grid: CellGrid,
  sheetLabel: string | null,
  visiting: Set<string>,
  resolver?: SheetResolver,
): string | number {
  const key = cellKey.toUpperCase();
  const visitKey = sheetLabel ? `${sheetLabel}!${key}` : key;
  if (visiting.has(visitKey)) return '#CYCLE!';
  const raw = grid[key] ?? '';
  if (!raw.startsWith('=')) {
    const trimmed = raw.trim();
    if (trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    return raw;
  }

  const nextVisiting = new Set(visiting);
  nextVisiting.add(visitKey);

  let expr = raw.slice(1).trim();

  // Resolve built-in Excel functions (innermost first via simple loop)
  let formulaError: string | null = null;
  const fnRegex = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(([^()]*)\)/i;
  let guard = 0;
  while (fnRegex.test(expr) && guard++ < 16) {
    expr = expr.replace(fnRegex, (_match, fnName: string, args: string) => {
      const { values: nums, error } = getNumericValues(
        args,
        grid,
        sheetLabel,
        nextVisiting,
        resolver,
      );
      if (error) {
        formulaError = error;
        return '0';
      }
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
  if (formulaError) return formulaError;

  // Substitute cell references with numeric values, including Sheet!A1 form.
  let missingError: string | null = null;
  const refRegex =
    /(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!\$?([A-Za-z]+)\$?(\d+)|\$?([A-Za-z]+)\$?(\d+)/g;
  expr = expr.replace(
    refRegex,
    (
      _m,
      quotedSheet: string | undefined,
      plainSheet: string | undefined,
      crossCol: string | undefined,
      crossRow: string | undefined,
      localCol: string | undefined,
      localRow: string | undefined,
    ) => {
      let target: { grid: CellGrid | null; label: string | null } = {
        grid,
        label: sheetLabel,
      };
      let col: string;
      let row: string;
      if (crossCol !== undefined && crossRow !== undefined) {
        const sheetName = unescapeSheetName(quotedSheet ?? plainSheet ?? '');
        target = resolveTargetGrid(sheetName, grid, sheetLabel, resolver);
        col = crossCol;
        row = crossRow;
      } else {
        col = localCol ?? 'A';
        row = localRow ?? '1';
      }
      if (target.grid === null) {
        missingError = '#REF!';
        return '0';
      }
      const refKey = `${col.toUpperCase()}${row}`;
      const val = evaluateIn(refKey, target.grid, target.label, nextVisiting, resolver);
      if (typeof val === 'string' && val.startsWith('#')) {
        missingError = val;
        return '0';
      }
      const num = typeof val === 'number' ? val : parseFloat(val);
      return Number.isFinite(num) ? String(num) : '0';
    },
  );

  if (missingError) return missingError;
  const literalError = /#(?:REF!|DIV\/0!|VALUE!|CYCLE!|ERROR!|NAME\?|N\/A)/.exec(expr);
  if (literalError) return literalError[0];
  return evalArithmetic(expr);
}

export function evaluateCell(
  cellKey: string,
  grid: CellGrid,
  visiting: Set<string> = new Set(),
  resolver?: SheetResolver,
): string | number {
  return evaluateIn(cellKey, grid, null, visiting, resolver);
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

export function gridToCsv(
  grid: CellGrid,
  rows: number,
  cols: number,
  resolver?: SheetResolver,
): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const rowVals: string[] = [];
    for (let c = 0; c < cols; c++) {
      const key = `${colIndexToLetter(c)}${r + 1}`;
      const val = String(evaluateCell(key, grid, new Set(), resolver));
      rowVals.push(val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val);
    }
    lines.push(rowVals.join(','));
  }
  return lines.join('\n');
}
