/**
 * HI-owned spreadsheet function library (OF-12). Every function here is
 * implemented in TypeScript with no spreadsheet engine dependency.
 */
import type { ArrayValue, RefValue, Scalar, Value } from './formula-types.ts';
import {
  FormulaError,
  chiSquareCdf,
  dateToSerial,
  formatNumberGeneral,
  inverseNormalCdf,
  isArrayValue,
  isRef,
  makeArray,
  makeCriteria,
  makeDateSerial,
  makeRef,
  mean,
  normalCdf,
  normalPdf,
  nowSerial,
  percentileExclusive,
  percentileInclusive,
  scalarToNumberRaw,
  scalarToTextRaw,
  serialParts,
  serialToDate,
  tCdf,
  timeToFraction,
  todaySerial,
  toDateSerialFromValue,
  truthy,
  variance,
} from './formula-types.ts';
import { formatValue } from './number-format.ts';

export interface FnContext {
  now: Date;
  sheetIndex: number;
  currentRow: number;
  currentCol: number;
  sheetCount: number;
  sheetName(index: number): string;
  findSheet(name: string): number | null;
  getCellValue(sheet: number, r: number, c: number): Scalar;
  getCellRaw(sheet: number, r: number, c: number): string;
  makeRef(sheet: number, r1: number, c1: number, r2: number, c2: number): RefValue;
  resolveRef(ref: RefValue): ArrayValue;
  materialize(value: Value): Value;
  parseReference(text: string, defaultSheet: number): Value;
  resolveName(name: string, defaultSheet: number): Value;
  maxRow(sheet: number): number;
  maxCol(sheet: number): number;
}

export type FnImpl = (ctx: FnContext, args: Value[]) => Value;

function raise(err: unknown): never {
  if (err instanceof FormulaError) throw err;
  throw new FormulaError('#VALUE!');
}

export function materializeValue(ctx: FnContext, value: Value): Scalar | ArrayValue {
  if (isRef(value)) {
    if (value.r1 === value.r2 && value.c1 === value.c2) return ctx.getCellValue(value.sheet, value.r1, value.c1);
    return ctx.resolveRef(value);
  }
  return value;
}

function scalar(ctx: FnContext, value: Value | undefined): Scalar {
  if (value === undefined) return '';
  const m = materializeValue(ctx, value);
  if (isArrayValue(m)) return m.rows[0]?.[0] ?? '';
  return m;
}

function matrix(ctx: FnContext, value: Value | undefined): Scalar[][] {
  if (value === undefined) return [['']];
  const m = materializeValue(ctx, value);
  if (isArrayValue(m)) return m.rows;
  if (m instanceof FormulaError) throw m;
  return [[m]];
}

function flatValues(ctx: FnContext, args: Value[]): Scalar[] {
  const out: Scalar[] = [];
  for (const arg of args) {
    if (arg === undefined) continue;
    const m = materializeValue(ctx, arg);
    if (isArrayValue(m)) {
      for (const row of m.rows) for (const cell of row) out.push(cell);
    } else out.push(m);
  }
  return out;
}

function ensureOk(v: Scalar): void {
  if (v instanceof FormulaError) throw v;
}

function numbers(ctx: FnContext, args: Value[], options: { strictScalars?: boolean; includeBool?: boolean; ignoreErrors?: boolean } = {}): number[] {
  const { strictScalars = true, includeBool = false, ignoreErrors = false } = options;
  const out: number[] = [];
  for (const arg of args) {
    if (arg === undefined) continue;
    const m = materializeValue(ctx, arg);
    if (isArrayValue(m)) {
      for (const row of m.rows) {
        for (const cell of row) {
          if (cell instanceof FormulaError) {
            if (ignoreErrors) continue;
            throw cell;
          }
          if (typeof cell === 'number') out.push(cell);
          else if (includeBool && typeof cell === 'boolean') out.push(cell ? 1 : 0);
        }
      }
    } else if (m instanceof FormulaError) {
      if (ignoreErrors) continue;
      throw m;
    } else if (typeof m === 'number') out.push(m);
    else if (includeBool && typeof m === 'boolean') out.push(m ? 1 : 0);
    else if (typeof m === 'string' && m.trim() !== '' && Number.isFinite(Number(m))) out.push(Number(m));
    else if (m === '' || m === undefined) continue;
    else if (strictScalars) throw new FormulaError('#VALUE!');
  }
  return out;
}

function num(ctx: FnContext, args: Value[], index: number, fallback?: number): number {
  const value = args[index];
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    return 0;
  }
  const s = scalar(ctx, value);
  if (s === '' && fallback !== undefined) return fallback;
  return scalarToNumberRaw(s);
}

function txt(ctx: FnContext, args: Value[], index: number, fallback = ''): string {
  const value = args[index];
  if (value === undefined) return fallback;
  const s = scalar(ctx, value);
  if (s === '' && args[index] === '') return fallback;
  ensureOk(s);
  return scalarToTextRaw(s);
}

function bool(ctx: FnContext, args: Value[], index: number, fallback = false): boolean {
  const value = args[index];
  if (value === undefined) return fallback;
  const s = scalar(ctx, value);
  if (s === '') return fallback;
  return truthy(s);
}

function toNum(ctx: FnContext, value: Scalar): number {
  if (value instanceof FormulaError) throw value;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (Number.isFinite(n)) return n;
  throw new FormulaError('#VALUE!');
}

function textOf(ctx: FnContext, value: Scalar): string {
  ensureOk(value);
  return scalarToTextRaw(value);
}

function isMissing(args: Value[], index: number): boolean {
  return args[index] === undefined;
}

function cellText(ctx: FnContext, value: Scalar): string {
  ensureOk(value);
  return String(value);
}

function criteriaPairs(ctx: FnContext, args: Value[], start: number): { range: Scalar[]; test: (v: Scalar) => boolean }[] {
  const pairs: { range: Scalar[]; test: (v: Scalar) => boolean }[] = [];
  for (let i = start; i + 1 < args.length; i += 2) {
    const range = flatValues(ctx, [args[i]]);
    const crit = scalar(ctx, args[i + 1]);
    pairs.push({ range, test: makeCriteria(crit) });
  }
  return pairs;
}

function roundTo(value: number, digits: number, mode: 'half' | 'up' | 'down'): number {
  const factor = 10 ** digits;
  const scaled = value * factor;
  const eps = Math.abs(scaled) < 1e-12 ? 0 : Number.EPSILON * Math.abs(scaled) * 4;
  if (mode === 'up') return (scaled >= 0 ? Math.ceil(scaled - eps) : Math.floor(scaled + eps)) / factor;
  if (mode === 'down') return (scaled >= 0 ? Math.floor(scaled + eps) : Math.ceil(scaled - eps)) / factor;
  const sign = Math.sign(scaled);
  return (sign * Math.round(Math.abs(scaled) + eps)) / factor;
}

function matchWeekend(value: Scalar): boolean[] {
  // Returns 7 flags for Sunday..Saturday (1 = weekend).
  const flags = [false, false, false, false, false, false, false];
  if (typeof value === 'number') {
    switch (value) {
      case 1: flags[0] = flags[6] = true; break;
      case 2: flags[0] = flags[1] = true; break;
      case 3: flags[1] = flags[2] = true; break;
      case 4: flags[2] = flags[3] = true; break;
      case 5: flags[3] = flags[4] = true; break;
      case 6: flags[4] = flags[5] = true; break;
      case 7: flags[5] = flags[6] = true; break;
      case 11: flags[0] = true; break;
      case 12: flags[1] = true; break;
      case 13: flags[2] = true; break;
      case 14: flags[3] = true; break;
      case 15: flags[4] = true; break;
      case 16: flags[5] = true; break;
      case 17: flags[6] = true; break;
      default: throw new FormulaError('#NUM!');
    }
    return flags;
  }
  const text = String(value);
  if (text.length === 7 && /^[01]+$/.test(text)) {
    // String is Monday..Sunday in Excel.
    for (let i = 0; i < 7; i += 1) {
      const weekday = (i + 1) % 7; // Monday=1 -> index 1; Sunday=0
      flags[weekday] = text[i] === '1';
    }
    return flags;
  }
  throw new FormulaError('#VALUE!');
}

function holidaySet(ctx: FnContext, value: Value | undefined): Set<number> {
  const set = new Set<number>();
  if (value === undefined) return set;
  for (const s of flatValues(ctx, [value])) {
    if (s === '' || s instanceof FormulaError) continue;
    const serial = Math.floor(toDateSerialFromValue(s));
    set.add(serial);
  }
  return set;
}

function wildcardEqual(pattern: string, candidate: string): boolean {
  return makeCriteria(`=${pattern}`)(candidate);
}

function lookupEquals(a: Scalar, b: Scalar): boolean {
  if (a instanceof FormulaError || b instanceof FormulaError) return false;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return a === b;
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b))) return a === Number(b);
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a))) return Number(a) === b;
  return String(a).toLowerCase() === String(b).toLowerCase();
}

function compareScalars(a: Scalar, b: Scalar): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).toLowerCase().localeCompare(String(b).toLowerCase());
}

function linearFit(xs: number[], ys: number[]): { slope: number; intercept: number } {
  if (xs.length !== ys.length || xs.length < 2) throw new FormulaError('#N/A');
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) throw new FormulaError('#DIV/0!');
  const slope = num / den;
  return { slope, intercept: my - slope * mx };
}

function trendlineValues(xs: number[], ys: number[], trend: { type: string; order?: number; period?: number }): number[] {
  const n = xs.length;
  switch (trend.type) {
    case 'linear': {
      const { slope, intercept } = linearFit(xs, ys);
      return xs.map((x) => slope * x + intercept);
    }
    case 'exponential': {
      const logY = ys.map((y) => Math.log(Math.max(y, 1e-300)));
      const { slope, intercept } = linearFit(xs, logY);
      return xs.map((x) => Math.exp(intercept) * Math.exp(slope * x));
    }
    case 'power': {
      const valid = xs.map((x, i) => ({ x, y: ys[i] })).filter((p) => p.x > 0 && p.y > 0);
      if (valid.length < 2) throw new FormulaError('#NUM!');
      const { slope, intercept } = linearFit(valid.map((p) => Math.log(p.x)), valid.map((p) => Math.log(p.y)));
      return xs.map((x) => Math.exp(intercept) * Math.pow(Math.max(x, 1e-300), slope));
    }
    case 'logarithmic': {
      const valid = xs.map((x, i) => ({ x, y: ys[i] })).filter((p) => p.x > 0);
      const { slope, intercept } = linearFit(valid.map((p) => Math.log(p.x)), valid.map((p) => p.y));
      return xs.map((x) => intercept + slope * Math.log(Math.max(x, 1e-300)));
    }
    case 'polynomial': {
      const order = Math.max(1, Math.min(6, Math.floor(trend.order ?? 2)));
      // Polynomial least squares via normal equations.
      const m = order + 1;
      const matrixA: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
      const vectorB = new Array(m).fill(0);
      for (let i = 0; i < n; i += 1) {
        for (let a = 0; a < m; a += 1) {
          vectorB[a] += ys[i] * xs[i] ** a;
          for (let b = 0; b < m; b += 1) matrixA[a][b] += xs[i] ** (a + b);
        }
      }
      const coeffs = solveLinearSystem(matrixA, vectorB);
      return xs.map((x) => coeffs.reduce((acc, c, power) => acc + c * x ** power, 0));
    }
    case 'movingAverage': {
      const period = Math.max(1, Math.floor(trend.period ?? 2));
      return xs.map((_, i) => {
        const start = Math.max(0, i - period + 1);
        const slice = ys.slice(start, i + 1);
        return mean(slice);
      });
    }
    default:
      throw new FormulaError('#VALUE!');
  }
}

function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const aug = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[pivot][col])) pivot = row;
    }
    if (Math.abs(aug[pivot][col]) < 1e-14) throw new FormulaError('#NUM!');
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const div = aug[col][col];
    for (let j = col; j <= n; j += 1) aug[col][j] /= div;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      for (let j = col; j <= n; j += 1) aug[row][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row[n]);
}

function flattenNumbersForFunc(ctx: FnContext, args: Value[]): number[] {
  return numbers(ctx, args, { strictScalars: true, includeBool: false });
}

function cleanRange(ctx: FnContext, value: Value | undefined): Scalar[] {
  return value === undefined ? [] : flatValues(ctx, [value]);
}

function parseTimeText(text: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i.exec(text.trim());
  if (!match) throw new FormulaError('#VALUE!');
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  const ampm = (match[4] || '').toUpperCase();
  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  return timeToFraction(hours, minutes, seconds);
}

function financialRate(nper: number, pmt: number, pv: number, fv: number, type: number, guess: number): number {
  let rate = guess;
  for (let i = 0; i < 100; i += 1) {
    const pow = (1 + rate) ** nper;
    const f = pv * pow + pmt * (1 + rate * type) * ((pow - 1) / rate) + fv;
    const eps = 1e-7;
    const powEps = (1 + rate + eps) ** nper;
    const fEps = pv * powEps + pmt * (1 + (rate + eps) * type) * ((powEps - 1) / (rate + eps)) + fv;
    const deriv = (fEps - f) / eps;
    if (Math.abs(deriv) < 1e-12) break;
    const next = rate - f / deriv;
    if (Math.abs(next - rate) < 1e-10) return next;
    rate = next;
  }
  return rate;
}

function irr(cashflows: number[], guess = 0.1): number {
  let rate = guess;
  for (let i = 0; i < 100; i += 1) {
    let npvValue = 0;
    let deriv = 0;
    for (let t = 0; t < cashflows.length; t += 1) {
      const denom = (1 + rate) ** t;
      npvValue += cashflows[t] / denom;
      if (t > 0) deriv -= (t * cashflows[t]) / ((1 + rate) ** (t + 1));
    }
    if (Math.abs(npvValue) < 1e-9) return rate;
    if (Math.abs(deriv) < 1e-12) break;
    const next = rate - npvValue / deriv;
    if (!Number.isFinite(next) || next <= -1) break;
    if (Math.abs(next - rate) < 1e-9) return next;
    rate = next;
  }
  throw new FormulaError('#NUM!');
}

function flattenOneColumn(ctx: FnContext, value: Value | undefined): Scalar[] {
  if (value === undefined) return [];
  const m = materializeValue(ctx, value);
  if (isArrayValue(m)) {
    // Single row or single column -> one-dimensional.
    if (m.rows.length === 1) return m.rows[0];
    if (m.rows.every((r) => r.length === 1)) return m.rows.map((r) => r[0]);
    return m.rows.flat();
  }
  return [m];
}

function dynamicSortKey(v: Scalar): string | number {
  if (v instanceof FormulaError) return v.code;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v.toLowerCase();
}

function compareDynamic(a: Scalar, b: Scalar): number {
  const ka = dynamicSortKey(a);
  const kb = dynamicSortKey(b);
  if (typeof ka === 'number' && typeof kb === 'number') return ka - kb;
  if (typeof ka === 'number') return -1;
  if (typeof kb === 'number') return 1;
  return String(ka) < String(kb) ? -1 : String(ka) > String(kb) ? 1 : 0;
}

export const FUNCTION_IMPLS: Record<string, FnImpl> = {
  /* ------------------------------- Text ------------------------------- */
  CONCAT: (ctx, args) => flatValues(ctx, args).map((v) => textOf(ctx, v)).join(''),
  CONCATENATE: (ctx, args) => flatValues(ctx, args).map((v) => textOf(ctx, v)).join(''),
  TEXTJOIN: (ctx, args) => {
    const delim = txt(ctx, args, 0);
    const ignoreEmpty = bool(ctx, args, 1, true);
    const items = flatValues(ctx, args.slice(2)).map((v) => textOf(ctx, v));
    return (ignoreEmpty ? items.filter((s) => s !== '') : items).join(delim);
  },
  LEFT: (ctx, args) => txt(ctx, args, 0).slice(0, Math.max(0, Math.floor(num(ctx, args, 1, 1)))),
  RIGHT: (ctx, args) => {
    const s = txt(ctx, args, 0);
    const n = Math.max(0, Math.floor(num(ctx, args, 1, 1)));
    return n === 0 ? '' : s.slice(Math.max(0, s.length - n));
  },
  MID: (ctx, args) => {
    const s = txt(ctx, args, 0);
    const start = Math.max(0, Math.floor(num(ctx, args, 1)) - 1);
    const len = Math.max(0, Math.floor(num(ctx, args, 2)));
    return s.slice(start, start + len);
  },
  LEN: (ctx, args) => txt(ctx, args, 0).length,
  TRIM: (ctx, args) => txt(ctx, args, 0).trim().replace(/\s+/g, ' '),
  UPPER: (ctx, args) => txt(ctx, args, 0).toUpperCase(),
  LOWER: (ctx, args) => txt(ctx, args, 0).toLowerCase(),
  PROPER: (ctx, args) => txt(ctx, args, 0).replace(/(^|[^A-Za-z0-9'])([a-z])/g, (_m, p1: string, p2: string) => p1 + p2.toUpperCase()),
  SUBSTITUTE: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const oldText = txt(ctx, args, 1);
    const newText = txt(ctx, args, 2);
    if (oldText === '') return text;
    if (isMissing(args, 3)) return text.split(oldText).join(newText);
    const instance = Math.floor(num(ctx, args, 3));
    if (instance <= 0) throw new FormulaError('#VALUE!');
    let seen = 0;
    let out = '';
    let index = 0;
    while (index < text.length) {
      const found = text.indexOf(oldText, index);
      if (found === -1) {
        out += text.slice(index);
        break;
      }
      seen += 1;
      out += text.slice(index, found);
      out += seen === instance ? newText : oldText;
      index = found + oldText.length;
    }
    return out;
  },
  FIND: (ctx, args) => {
    const find = txt(ctx, args, 0);
    const within = txt(ctx, args, 1);
    const start = Math.max(1, Math.floor(num(ctx, args, 2, 1)));
    const pos = within.indexOf(find, start - 1);
    if (pos === -1) throw new FormulaError('#VALUE!');
    return pos + 1;
  },
  SEARCH: (ctx, args) => {
    const find = txt(ctx, args, 0).toLowerCase();
    const within = txt(ctx, args, 1).toLowerCase();
    const start = Math.max(1, Math.floor(num(ctx, args, 2, 1)));
    if (/[*?]/.test(find)) {
      // Wildcard search within text starting at start.
      const rest = within.slice(start - 1);
      const pattern = find
        .split('')
        .map((ch) => (ch === '*' ? '.*' : ch === '?' ? '.' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
        .join('');
      const match = new RegExp(pattern).exec(rest);
      if (!match) throw new FormulaError('#VALUE!');
      return start + match.index;
    }
    const pos = within.indexOf(find, start - 1);
    if (pos === -1) throw new FormulaError('#VALUE!');
    return pos + 1;
  },
  REPLACE: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const start = Math.max(1, Math.floor(num(ctx, args, 1)));
    const count = Math.max(0, Math.floor(num(ctx, args, 2)));
    const replacement = txt(ctx, args, 3);
    return text.slice(0, start - 1) + replacement + text.slice(start - 1 + count);
  },
  REPT: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const count = Math.floor(num(ctx, args, 1));
    if (count < 0 || count > 100000) throw new FormulaError('#VALUE!');
    return text.repeat(count);
  },
  TEXT: (ctx, args) => {
    const value = scalar(ctx, args[0]);
    ensureOk(value);
    const format = txt(ctx, args, 1);
    const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value;
    return formatValue(numeric, format);
  },
  VALUE: (ctx, args) => {
    const text = txt(ctx, args, 0).trim();
    if (text === '') throw new FormulaError('#VALUE!');
    // Strip common currency symbols and thousands separators.
    const stripped = text.replace(/[$€£¥,\s]/g, '');
    const pct = stripped.endsWith('%');
    const body = pct ? stripped.slice(0, -1) : stripped;
    const n = Number(body);
    if (Number.isFinite(n)) return pct ? n / 100 : n;
    try {
      return toDateSerialFromValue(text);
    } catch {
      throw new FormulaError('#VALUE!');
    }
  },
  CHAR: (ctx, args) => {
    const code = Math.floor(num(ctx, args, 0));
    if (code < 1 || code > 255) throw new FormulaError('#VALUE!');
    return String.fromCharCode(code);
  },
  CODE: (ctx, args) => {
    const text = txt(ctx, args, 0);
    if (!text) throw new FormulaError('#VALUE!');
    return text.charCodeAt(0);
  },
  UNICHAR: (ctx, args) => {
    const code = Math.floor(num(ctx, args, 0));
    if (code < 1 || code > 0x10ffff) throw new FormulaError('#VALUE!');
    return String.fromCodePoint(code);
  },
  UNICODE: (ctx, args) => {
    const text = txt(ctx, args, 0);
    if (!text) throw new FormulaError('#VALUE!');
    return text.codePointAt(0) ?? 0;
  },
  EXACT: (ctx, args) => txt(ctx, args, 0) === txt(ctx, args, 1),
  T: (ctx, args) => {
    const v = scalar(ctx, args[0]);
    if (v instanceof FormulaError) throw v;
    return typeof v === 'string' ? v : '';
  },
  CLEAN: (ctx, args) => txt(ctx, args, 0).replace(/[\u0000-\u001f]/g, ''),
  NUMBERVALUE: (ctx, args) => {
    let text = txt(ctx, args, 0).trim();
    const dec = txt(ctx, args, 1, '.');
    const grp = txt(ctx, args, 2, ',');
    if (grp) text = text.split(grp).join('');
    if (dec && dec !== '.') text = text.replace(dec, '.');
    const n = Number(text.replace(/%$/, ''));
    if (!Number.isFinite(n)) throw new FormulaError('#VALUE!');
    return text.endsWith('%') ? n / 100 : n;
  },
  DOLLAR: (ctx, args) => {
    const n = num(ctx, args, 0);
    const decimals = Math.floor(num(ctx, args, 1, 2));
    const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.max(0, decimals), maximumFractionDigits: Math.max(0, decimals) });
    return `${n < 0 ? '-' : ''}$${abs}`;
  },
  FIXED: (ctx, args) => {
    const n = num(ctx, args, 0);
    const decimals = Math.floor(num(ctx, args, 1, 2));
    const noCommas = bool(ctx, args, 2, false);
    const fixed = n.toFixed(Math.max(0, decimals));
    if (noCommas) return fixed;
    const [intPart, dec] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return dec ? `${grouped}.${dec}` : grouped;
  },
  TEXTBEFORE: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const delim = txt(ctx, args, 1);
    const instance = Math.floor(num(ctx, args, 2, 1));
    const parts = text.split(delim);
    if (instance > 0) return parts.slice(0, instance).join(delim);
    return parts.slice(0, parts.length + instance).join(delim);
  },
  TEXTAFTER: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const delim = txt(ctx, args, 1);
    const instance = Math.floor(num(ctx, args, 2, 1));
    const parts = text.split(delim);
    if (instance > 0) return parts.slice(instance).join(delim);
    return parts.slice(parts.length + instance + 1).join(delim);
  },
  TEXTSPLIT: (ctx, args) => {
    const text = txt(ctx, args, 0);
    const colDelim = txt(ctx, args, 1);
    const rowDelim = txt(ctx, args, 2);
    const rows = rowDelim ? text.split(rowDelim) : [text];
    return makeArray(rows.map((row) => (colDelim ? row.split(colDelim) : [row])));
  },

  /* ----------------------------- Date/Time ---------------------------- */
  TODAY: (ctx) => todaySerial(ctx.now),
  NOW: (ctx) => nowSerial(ctx.now),
  DATE: (ctx, args) => makeDateSerial(Math.floor(num(ctx, args, 0)), Math.floor(num(ctx, args, 1)), Math.floor(num(ctx, args, 2))),
  TIME: (ctx, args) => {
    const h = Math.floor(num(ctx, args, 0));
    const m = Math.floor(num(ctx, args, 1));
    const s = Math.floor(num(ctx, args, 2));
    return timeToFraction(h, m, s) % 1;
  },
  DATEVALUE: (ctx, args) => Math.floor(toDateSerialFromValue(txt(ctx, args, 0))),
  TIMEVALUE: (ctx, args) => {
    const text = txt(ctx, args, 0).trim();
    try {
      return parseTimeText(text) % 1;
    } catch {
      const serial = toDateSerialFromValue(text);
      return serial - Math.floor(serial);
    }
  },
  YEAR: (ctx, args) => serialParts(toDateSerialFromValue(scalar(ctx, args[0]))).year,
  MONTH: (ctx, args) => serialParts(toDateSerialFromValue(scalar(ctx, args[0]))).month,
  DAY: (ctx, args) => serialParts(toDateSerialFromValue(scalar(ctx, args[0]))).day,
  HOUR: (ctx, args) => {
    const serial = toDateSerialFromValue(scalar(ctx, args[0]));
    return Math.floor((((serial % 1) + 1) % 1) * 24 + 1e-9);
  },
  MINUTE: (ctx, args) => {
    const serial = toDateSerialFromValue(scalar(ctx, args[0]));
    return Math.floor(((((serial % 1) + 1) % 1) * 1440) % 60 + 1e-9);
  },
  SECOND: (ctx, args) => {
    const serial = toDateSerialFromValue(scalar(ctx, args[0]));
    return Math.round((((((serial % 1) + 1) % 1) * 86400) % 60));
  },
  WEEKDAY: (ctx, args) => {
    const serial = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const day = serialParts(serial).weekday; // 0 Sunday..6 Saturday
    const type = Math.floor(num(ctx, args, 1, 1));
    if (type === 1) return day + 1;
    if (type === 2) return ((day + 6) % 7) + 1;
    if (type === 3) return (day + 6) % 7;
    if (type >= 11 && type <= 17) {
      const start = type - 11; // 0=Mon start for 11, 1=Tue...
      return ((day - (start + 1) + 14) % 7) + 1;
    }
    throw new FormulaError('#NUM!');
  },
  WEEKNUM: (ctx, args) => {
    const serial = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const type = Math.floor(num(ctx, args, 1, 1));
    if (type === 21) return isoWeekNumber(serial);
    const jan1 = makeDateSerial(serialParts(serial).year, 1, 1);
    const weekStart = type === 2 || type === 11 ? 1 : type === 12 ? 2 : type === 13 ? 3 : type === 14 ? 4 : type === 15 ? 5 : type === 16 ? 6 : type === 17 ? 0 : 0;
    const jan1Day = serialParts(jan1).weekday;
    const offset = (jan1Day - weekStart + 7) % 7;
    return Math.floor((serial - jan1 + offset) / 7) + 1;
  },
  ISOWEEKNUM: (ctx, args) => isoWeekNumber(Math.floor(toDateSerialFromValue(scalar(ctx, args[0])))),
  EDATE: (ctx, args) => {
    const serial = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const months = Math.floor(num(ctx, args, 1));
    const p = serialParts(serial);
    const totalMonths = p.year * 12 + (p.month - 1) + months;
    const year = Math.floor(totalMonths / 12);
    const month = (totalMonths % 12 + 12) % 12 + 1;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return makeDateSerial(year, month, Math.min(p.day, lastDay));
  },
  EOMONTH: (ctx, args) => {
    const serial = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const months = Math.floor(num(ctx, args, 1));
    const p = serialParts(serial);
    const totalMonths = p.year * 12 + (p.month - 1) + months;
    const year = Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12 + 1;
    return makeDateSerial(year, month + 1, 0);
  },
  NETWORKDAYS: (ctx, args) => {
    const start = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const end = Math.floor(toDateSerialFromValue(scalar(ctx, args[1])));
    const holidays = holidaySet(ctx, args[2]);
    const weekend = [true, false, false, false, false, false, true];
    return countWorkdays(start, end, weekend, holidays, false);
  },
  'NETWORKDAYS.INTL': (ctx, args) => {
    const start = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const end = Math.floor(toDateSerialFromValue(scalar(ctx, args[1])));
    const weekend = matchWeekend(isMissing(args, 2) || scalar(ctx, args[2]) === '' ? 1 : scalar(ctx, args[2]));
    const holidays = holidaySet(ctx, args[3]);
    return countWorkdays(start, end, weekend, holidays, false);
  },
  WORKDAY: (ctx, args) => {
    const start = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const days = Math.floor(num(ctx, args, 1));
    const holidays = holidaySet(ctx, args[2]);
    const weekend = [true, false, false, false, false, false, true];
    return addWorkdays(start, days, weekend, holidays);
  },
  'WORKDAY.INTL': (ctx, args) => {
    const start = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const days = Math.floor(num(ctx, args, 1));
    const weekend = matchWeekend(isMissing(args, 2) || scalar(ctx, args[2]) === '' ? 1 : scalar(ctx, args[2]));
    const holidays = holidaySet(ctx, args[3]);
    return addWorkdays(start, days, weekend, holidays);
  },
  DAYS: (ctx, args) => Math.floor(toDateSerialFromValue(scalar(ctx, args[0]))) - Math.floor(toDateSerialFromValue(scalar(ctx, args[1]))),
  DATEDIF: (ctx, args) => {
    const startSerial = Math.floor(toDateSerialFromValue(scalar(ctx, args[0])));
    const endSerial = Math.floor(toDateSerialFromValue(scalar(ctx, args[1])));
    if (endSerial < startSerial) throw new FormulaError('#NUM!');
    const unit = txt(ctx, args, 2).toUpperCase();
    const s = serialParts(startSerial);
    const e = serialParts(endSerial);
    switch (unit) {
      case 'D': return endSerial - startSerial;
      case 'Y': {
        let years = e.year - s.year;
        if (e.month < s.month || (e.month === s.month && e.day < s.day)) years -= 1;
        return years;
      }
      case 'M': {
        let months = (e.year - s.year) * 12 + (e.month - s.month);
        if (e.day < s.day) months -= 1;
        return months;
      }
      case 'YM': {
        let months = (e.year - s.year) * 12 + (e.month - s.month);
        if (e.day < s.day) months -= 1;
        return months % 12;
      }
      case 'YD': {
        let anchor = makeDateSerial(s.year, s.month, s.day);
        if (anchor > endSerial) anchor = makeDateSerial(s.year + 1, s.month, s.day);
        return endSerial - anchor;
      }
      case 'MD': {
        if (e.day >= s.day) return e.day - s.day;
        const prevMonthLast = new Date(Date.UTC(e.year, e.month - 1, 0)).getUTCDate();
        return prevMonthLast - s.day + e.day;
      }
      default: throw new FormulaError('#NUM!');
    }
  },

  /* ------------------------------ Logical ----------------------------- */
  // IF, IFERROR, IFNA, IFS, SWITCH and CHOOSE are evaluated lazily by the engine.
  IF: () => { throw new FormulaError('#ERROR!'); },
  IFERROR: () => { throw new FormulaError('#ERROR!'); },
  IFNA: () => { throw new FormulaError('#ERROR!'); },
  IFS: () => { throw new FormulaError('#ERROR!'); },
  SWITCH: () => { throw new FormulaError('#ERROR!'); },
  CHOOSE: () => { throw new FormulaError('#ERROR!'); },
  AND: (ctx, args) => {
    const vals = flatValues(ctx, args);
    if (!vals.length) throw new FormulaError('#VALUE!');
    let any = false;
    for (const v of vals) {
      if (v instanceof FormulaError) throw v;
      if (typeof v === 'string' && v.trim() === '') continue;
      if (typeof v === 'string' && !/^(TRUE|FALSE|\d+(\.\d+)?)$/i.test(v.trim())) continue;
      any = true;
      if (!truthy(v)) return false;
    }
    if (!any) throw new FormulaError('#VALUE!');
    return true;
  },
  OR: (ctx, args) => {
    const vals = flatValues(ctx, args);
    if (!vals.length) throw new FormulaError('#VALUE!');
    let any = false;
    let result = false;
    for (const v of vals) {
      if (v instanceof FormulaError) throw v;
      if (typeof v === 'string' && v.trim() === '') continue;
      if (typeof v === 'string' && !/^(TRUE|FALSE|\d+(\.\d+)?)$/i.test(v.trim())) continue;
      any = true;
      if (truthy(v)) result = true;
    }
    if (!any) throw new FormulaError('#VALUE!');
    return result;
  },
  XOR: (ctx, args) => {
    const vals = flatValues(ctx, args);
    let count = 0;
    for (const v of vals) {
      if (v instanceof FormulaError) throw v;
      if (v === '' || (typeof v === 'string' && !/^(TRUE|FALSE|\d+(\.\d+)?)$/i.test(v.trim()))) continue;
      if (truthy(v)) count += 1;
    }
    return count % 2 === 1;
  },
  NOT: (ctx, args) => !truthy(scalar(ctx, args[0])),
  TRUE: () => true,
  FALSE: () => false,

  /* ------------------------------- Math ------------------------------- */
  SUM: (ctx, args) => numbers(ctx, args, { strictScalars: true }).reduce((a, b) => a + b, 0),
  SUMIF: (ctx, args) => {
    const range = flatValues(ctx, [args[0]]);
    const test = makeCriteria(scalar(ctx, args[1]));
    const sumRange = args[2] === undefined ? range : flatValues(ctx, [args[2]]);
    let total = 0;
    range.forEach((v, i) => {
      if (v instanceof FormulaError || !test(v)) return;
      const target = sumRange[i];
      if (typeof target === 'number') total += target;
    });
    return total;
  },
  SUMIFS: (ctx, args) => {
    const sumRange = flatValues(ctx, [args[0]]);
    const pairs = criteriaPairs(ctx, args, 1);
    let total = 0;
    for (let i = 0; i < sumRange.length; i += 1) {
      if (pairs.every((p) => p.test(p.range[i] ?? ''))) {
        const target = sumRange[i];
        if (typeof target === 'number') total += target;
      }
    }
    return total;
  },
  SUMPRODUCT: (ctx, args) => {
    const arrays = args.map((a) => flatValues(ctx, [a]));
    const length = arrays[0]?.length ?? 0;
    if (!arrays.every((a) => a.length === length)) throw new FormulaError('#VALUE!');
    let total = 0;
    for (let i = 0; i < length; i += 1) {
      let product = 1;
      for (const arr of arrays) {
        const v = arr[i];
        product *= typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0;
      }
      total += product;
    }
    return total;
  },
  PRODUCT: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
  },
  AVERAGE: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    if (!nums.length) throw new FormulaError('#DIV/0!');
    return mean(nums);
  },
  AVERAGEA: (ctx, args) => {
    const vals = flatValues(ctx, args).filter((v) => v !== '');
    if (!vals.length) throw new FormulaError('#DIV/0!');
    return vals.reduce<number>((acc, v) => acc + (v instanceof FormulaError ? 0 : typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0), 0) / vals.length;
  },
  AVERAGEIF: (ctx, args) => {
    const range = flatValues(ctx, [args[0]]);
    const test = makeCriteria(scalar(ctx, args[1]));
    const avgRange = args[2] === undefined ? range : flatValues(ctx, [args[2]]);
    const vals: number[] = [];
    range.forEach((v, i) => {
      if (v instanceof FormulaError || !test(v)) return;
      const target = avgRange[i];
      if (typeof target === 'number') vals.push(target);
    });
    if (!vals.length) throw new FormulaError('#DIV/0!');
    return mean(vals);
  },
  AVERAGEIFS: (ctx, args) => {
    const avgRange = flatValues(ctx, [args[0]]);
    const pairs = criteriaPairs(ctx, args, 1);
    const vals: number[] = [];
    for (let i = 0; i < avgRange.length; i += 1) {
      if (pairs.every((p) => p.test(p.range[i] ?? '')) && typeof avgRange[i] === 'number') vals.push(avgRange[i] as number);
    }
    if (!vals.length) throw new FormulaError('#DIV/0!');
    return mean(vals);
  },
  MIN: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    return nums.length ? Math.min(...nums) : 0;
  },
  MAX: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    return nums.length ? Math.max(...nums) : 0;
  },
  MINIFS: (ctx, args) => {
    const target = flatValues(ctx, [args[0]]);
    const pairs = criteriaPairs(ctx, args, 1);
    const vals: number[] = [];
    for (let i = 0; i < target.length; i += 1) if (pairs.every((p) => p.test(p.range[i] ?? '')) && typeof target[i] === 'number') vals.push(target[i] as number);
    return vals.length ? Math.min(...vals) : 0;
  },
  MAXIFS: (ctx, args) => {
    const target = flatValues(ctx, [args[0]]);
    const pairs = criteriaPairs(ctx, args, 1);
    const vals: number[] = [];
    for (let i = 0; i < target.length; i += 1) if (pairs.every((p) => p.test(p.range[i] ?? '')) && typeof target[i] === 'number') vals.push(target[i] as number);
    return vals.length ? Math.max(...vals) : 0;
  },
  COUNT: (ctx, args) => numbers(ctx, args, { strictScalars: false, ignoreErrors: true }).length,
  COUNTA: (ctx, args) => flatValues(ctx, args).filter((v) => v !== '').length,
  COUNTBLANK: (ctx, args) => flatValues(ctx, args).filter((v) => v === '').length,
  COUNTIF: (ctx, args) => {
    const range = flatValues(ctx, [args[0]]);
    const test = makeCriteria(scalar(ctx, args[1]));
    return range.filter((v) => !(v instanceof FormulaError) && test(v)).length;
  },
  COUNTIFS: (ctx, args) => {
    const pairs = criteriaPairs(ctx, args, 0);
    if (!pairs.length) throw new FormulaError('#VALUE!');
    const length = pairs[0].range.length;
    let count = 0;
    for (let i = 0; i < length; i += 1) if (pairs.every((p) => p.test(p.range[i] ?? ''))) count += 1;
    return count;
  },
  ROUND: (ctx, args) => roundTo(num(ctx, args, 0), Math.floor(num(ctx, args, 1, 0)), 'half'),
  ROUNDUP: (ctx, args) => roundTo(num(ctx, args, 0), Math.floor(num(ctx, args, 1, 0)), 'up'),
  ROUNDDOWN: (ctx, args) => roundTo(num(ctx, args, 0), Math.floor(num(ctx, args, 1, 0)), 'down'),
  MROUND: (ctx, args) => {
    const n = num(ctx, args, 0);
    const multiple = num(ctx, args, 1);
    if (multiple === 0) return 0;
    if (Math.sign(n) !== Math.sign(multiple) && n !== 0) throw new FormulaError('#NUM!');
    return Math.round(n / multiple) * multiple;
  },
  FLOOR: (ctx, args) => {
    const n = num(ctx, args, 0);
    const sig = num(ctx, args, 1);
    if (sig === 0) return 0;
    if (n > 0 && sig < 0) throw new FormulaError('#NUM!');
    return Math.floor(n / sig) * sig;
  },
  'FLOOR.MATH': (ctx, args) => {
    const n = num(ctx, args, 0);
    const sig = Math.abs(num(ctx, args, 1, 1)) || 1;
    const mode = num(ctx, args, 2, 0);
    return mode !== 0 ? Math.ceil(n / sig) * sig : Math.floor(n / sig) * sig;
  },
  CEILING: (ctx, args) => {
    const n = num(ctx, args, 0);
    const sig = num(ctx, args, 1);
    if (sig === 0) return 0;
    if (n > 0 && sig < 0) throw new FormulaError('#NUM!');
    return Math.ceil(n / sig) * sig;
  },
  'CEILING.MATH': (ctx, args) => {
    const n = num(ctx, args, 0);
    const sig = Math.abs(num(ctx, args, 1, 1)) || 1;
    const mode = num(ctx, args, 2, 0);
    return mode !== 0 ? Math.floor(n / sig) * sig : Math.ceil(n / sig) * sig;
  },
  INT: (ctx, args) => Math.floor(num(ctx, args, 0)),
  TRUNC: (ctx, args) => {
    const n = num(ctx, args, 0);
    const digits = Math.floor(num(ctx, args, 1, 0));
    return roundTo(n, digits, 'down');
  },
  ABS: (ctx, args) => Math.abs(num(ctx, args, 0)),
  MOD: (ctx, args) => {
    const n = num(ctx, args, 0);
    const d = num(ctx, args, 1);
    if (d === 0) throw new FormulaError('#DIV/0!');
    return n - d * Math.floor(n / d);
  },
  POWER: (ctx, args) => {
    const result = Math.pow(num(ctx, args, 0), num(ctx, args, 1));
    if (Number.isNaN(result)) throw new FormulaError('#NUM!');
    return result;
  },
  SQRT: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n < 0) throw new FormulaError('#NUM!');
    return Math.sqrt(n);
  },
  EXP: (ctx, args) => Math.exp(num(ctx, args, 0)),
  LN: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n <= 0) throw new FormulaError('#NUM!');
    return Math.log(n);
  },
  LOG: (ctx, args) => {
    const n = num(ctx, args, 0);
    const base = num(ctx, args, 1, 10);
    if (n <= 0 || base <= 0 || base === 1) throw new FormulaError('#NUM!');
    return Math.log(n) / Math.log(base);
  },
  LOG10: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n <= 0) throw new FormulaError('#NUM!');
    return Math.log10(n);
  },
  SIGN: (ctx, args) => Math.sign(num(ctx, args, 0)),
  RAND: () => Math.random(),
  RANDBETWEEN: (ctx, args) => {
    const low = Math.ceil(num(ctx, args, 0));
    const high = Math.floor(num(ctx, args, 1));
    if (low > high) throw new FormulaError('#NUM!');
    return low + Math.floor(Math.random() * (high - low + 1));
  },
  PI: () => Math.PI,
  SIN: (ctx, args) => Math.sin(num(ctx, args, 0)),
  COS: (ctx, args) => Math.cos(num(ctx, args, 0)),
  TAN: (ctx, args) => Math.tan(num(ctx, args, 0)),
  ASIN: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n < -1 || n > 1) throw new FormulaError('#NUM!');
    return Math.asin(n);
  },
  ACOS: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n < -1 || n > 1) throw new FormulaError('#NUM!');
    return Math.acos(n);
  },
  ATAN: (ctx, args) => Math.atan(num(ctx, args, 0)),
  ATAN2: (ctx, args) => Math.atan2(num(ctx, args, 1), num(ctx, args, 0)),
  SINH: (ctx, args) => Math.sinh(num(ctx, args, 0)),
  COSH: (ctx, args) => Math.cosh(num(ctx, args, 0)),
  TANH: (ctx, args) => Math.tanh(num(ctx, args, 0)),
  DEGREES: (ctx, args) => (num(ctx, args, 0) * 180) / Math.PI,
  RADIANS: (ctx, args) => (num(ctx, args, 0) * Math.PI) / 180,
  FACT: (ctx, args) => {
    const n = Math.floor(num(ctx, args, 0));
    if (n < 0 || n > 170) throw new FormulaError('#NUM!');
    let result = 1;
    for (let i = 2; i <= n; i += 1) result *= i;
    return result;
  },
  GCD: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args).map((n) => Math.abs(Math.floor(n)));
    if (!nums.length) throw new FormulaError('#VALUE!');
    const gcd2 = (a: number, b: number): number => (b === 0 ? a : gcd2(b, a % b));
    return nums.reduce(gcd2, 0);
  },
  LCM: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args).map((n) => Math.abs(Math.floor(n)));
    if (!nums.length) throw new FormulaError('#VALUE!');
    const gcd2 = (a: number, b: number): number => (b === 0 ? a : gcd2(b, a % b));
    return nums.reduce((a, b) => (a === 0 || b === 0 ? 0 : (a * b) / gcd2(a, b)), 1);
  },
  COMBIN: (ctx, args) => {
    const n = Math.floor(num(ctx, args, 0));
    const k = Math.floor(num(ctx, args, 1));
    if (n < 0 || k < 0 || k > n) throw new FormulaError('#NUM!');
    let result = 1;
    for (let i = 1; i <= Math.min(k, n - k); i += 1) result = (result * (n - k + i)) / i;
    return Math.round(result);
  },
  EVEN: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n === 0) return 0;
    const s = Math.sign(n);
    return s * Math.ceil(Math.abs(n) / 2) * 2;
  },
  ODD: (ctx, args) => {
    const n = num(ctx, args, 0);
    if (n === 0) return 1;
    const s = Math.sign(n);
    let v = Math.ceil(Math.abs(n));
    if (v % 2 === 0) v += 1;
    return s * v;
  },
  QUOTIENT: (ctx, args) => {
    const a = num(ctx, args, 0);
    const b = num(ctx, args, 1);
    if (b === 0) throw new FormulaError('#DIV/0!');
    return Math.trunc(a / b);
  },
  SUMSQ: (ctx, args) => flattenNumbersForFunc(ctx, args).reduce((a, b) => a + b * b, 0),

  /* --------------------------- Lookup / Array -------------------------- */
  VLOOKUP: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const table = matrix(ctx, args[1]);
    const colIndex = Math.floor(num(ctx, args, 2));
    const approx = bool(ctx, args, 3, true);
    if (colIndex < 1 || colIndex > (table[0]?.length ?? 0)) throw new FormulaError('#REF!');
    if (!approx) {
      for (const row of table) if (lookupEquals(lookup, row[0])) return row[colIndex - 1];
      throw new FormulaError('#N/A');
    }
    let best: Scalar[] | null = null;
    for (const row of table) {
      if (compareScalars(row[0], lookup) <= 0) best = row;
      else break;
    }
    if (!best) throw new FormulaError('#N/A');
    return best[colIndex - 1];
  },
  HLOOKUP: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const table = matrix(ctx, args[1]);
    const rowIndex = Math.floor(num(ctx, args, 2));
    const approx = bool(ctx, args, 3, true);
    if (rowIndex < 1 || rowIndex > table.length) throw new FormulaError('#REF!');
    const header = table[0];
    if (!approx) {
      const idx = header.findIndex((v) => lookupEquals(lookup, v));
      if (idx === -1) throw new FormulaError('#N/A');
      return table[rowIndex - 1][idx];
    }
    let best = -1;
    for (let i = 0; i < header.length; i += 1) {
      if (compareScalars(header[i], lookup) <= 0) best = i;
      else break;
    }
    if (best === -1) throw new FormulaError('#N/A');
    return table[rowIndex - 1][best];
  },
  LOOKUP: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const lookupVec = flattenOneColumn(ctx, args[1]);
    const resultVec = args[2] === undefined ? lookupVec : flattenOneColumn(ctx, args[2]);
    let best = -1;
    for (let i = 0; i < lookupVec.length; i += 1) {
      if (lookupEquals(lookupVec[i], lookup)) return resultVec[i];
      if (typeof lookupVec[i] === typeof lookup && compareScalars(lookupVec[i], lookup) <= 0) best = i;
    }
    if (best === -1) throw new FormulaError('#N/A');
    return resultVec[best];
  },
  INDEX: (ctx, args) => {
    const table = matrix(ctx, args[0]);
    const rowNum = Math.floor(num(ctx, args, 1));
    const colNum = args[2] === undefined ? 1 : Math.floor(num(ctx, args, 2));
    if (rowNum < 0 || colNum < 0) throw new FormulaError('#VALUE!');
    if (rowNum === 0 && colNum === 0) return makeArray(table);
    if (rowNum === 0) {
      if (colNum > (table[0]?.length ?? 0)) throw new FormulaError('#REF!');
      return makeArray(table.map((row) => [row[colNum - 1] ?? '']));
    }
    if (colNum === 0) {
      if (rowNum > table.length) throw new FormulaError('#REF!');
      return makeArray([table[rowNum - 1]]);
    }
    if (rowNum > table.length || colNum > (table[0]?.length ?? 0)) throw new FormulaError('#REF!');
    return table[rowNum - 1][colNum - 1];
  },
  MATCH: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const arr = flattenOneColumn(ctx, args[1]);
    const matchType = Math.floor(num(ctx, args, 2, 1));
    if (matchType === 0) {
      for (let i = 0; i < arr.length; i += 1) if (lookupEquals(lookup, arr[i]) || (typeof lookup === 'string' && /[*?]/.test(lookup) && wildcardEqual(lookup, String(arr[i])))) return i + 1;
      throw new FormulaError('#N/A');
    }
    if (matchType === 1) {
      let best = -1;
      for (let i = 0; i < arr.length; i += 1) {
        if (compareScalars(arr[i], lookup) <= 0) best = i;
        else break;
      }
      if (best === -1) throw new FormulaError('#N/A');
      return best + 1;
    }
    let best = -1;
    for (let i = 0; i < arr.length; i += 1) {
      if (compareScalars(arr[i], lookup) >= 0) best = i;
      else break;
    }
    if (best === -1) throw new FormulaError('#N/A');
    return best + 1;
  },
  XMATCH: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const arr = flattenOneColumn(ctx, args[1]);
    const matchMode = Math.floor(num(ctx, args, 2, 0));
    const searchMode = Math.floor(num(ctx, args, 3, 1));
    const indexes = arr.map((_, i) => i);
    if (searchMode === -1) indexes.reverse();
    if (matchMode === 0 || matchMode === 2) {
      for (const i of indexes) {
        if (matchMode === 2 && typeof lookup === 'string' && /[*?]/.test(lookup)) {
          if (wildcardEqual(lookup, String(arr[i]))) return i + 1;
        } else if (lookupEquals(lookup, arr[i])) return i + 1;
      }
      throw new FormulaError('#N/A');
    }
    let bestIndex = -1;
    let bestVal: Scalar | null = null;
    for (const i of indexes) {
      const cmp = compareScalars(arr[i], lookup);
      if (matchMode === -1) {
        if (cmp === 0) return i + 1;
        if (cmp < 0 && (bestVal === null || compareScalars(arr[i], bestVal) > 0)) {
          bestVal = arr[i];
          bestIndex = i;
        }
      } else {
        if (cmp === 0) return i + 1;
        if (cmp > 0 && (bestVal === null || compareScalars(arr[i], bestVal) < 0)) {
          bestVal = arr[i];
          bestIndex = i;
        }
      }
    }
    if (bestIndex === -1) throw new FormulaError('#N/A');
    return bestIndex + 1;
  },
  XLOOKUP: (ctx, args) => {
    const lookup = scalar(ctx, args[0]);
    const lookupArr = flattenOneColumn(ctx, args[1]);
    const returnMatrix = matrix(ctx, args[2]);
    const notFound = args[3];
    const matchMode = Math.floor(num(ctx, args, 4, 0));
    const searchMode = Math.floor(num(ctx, args, 5, 1));
    const indexes = lookupArr.map((_, i) => i);
    if (searchMode === -1) indexes.reverse();
    let found = -1;
    if (matchMode === 0 || matchMode === 2) {
      for (const i of indexes) {
        if (matchMode === 2 && typeof lookup === 'string' && /[*?]/.test(lookup)) {
          if (wildcardEqual(lookup, String(lookupArr[i]))) {
            found = i;
            break;
          }
        } else if (lookupEquals(lookup, lookupArr[i])) {
          found = i;
          break;
        }
      }
    } else {
      let bestVal: Scalar | null = null;
      for (const i of indexes) {
        const cmp = compareScalars(lookupArr[i], lookup);
        if (cmp === 0) {
          found = i;
          break;
        }
        if (matchMode === -1 && cmp < 0 && (bestVal === null || compareScalars(lookupArr[i], bestVal) > 0)) {
          bestVal = lookupArr[i];
          found = i;
        } else if (matchMode === 1 && cmp > 0 && (bestVal === null || compareScalars(lookupArr[i], bestVal) < 0)) {
          bestVal = lookupArr[i];
          found = i;
        }
      }
    }
    if (found === -1) {
      if (notFound !== undefined) {
        const m = materializeValue(ctx, notFound);
        return isArrayValue(m) ? makeArray(m.rows) : m;
      }
      throw new FormulaError('#N/A');
    }
    const row = returnMatrix[found];
    if (!row) throw new FormulaError('#REF!');
    if (row.length === 1) return row[0];
    if (returnMatrix.length === 1 && returnMatrix[0].length === lookupArr.length && lookupArr.length > 1) {
      // Lookup row-vector, return array value horizontally.
      return returnMatrix[0][found];
    }
    return makeArray([row]);
  },
  OFFSET: (ctx, args) => {
    const reference = args[0];
    if (!isRef(reference)) throw new FormulaError('#VALUE!');
    const rowOffset = Math.floor(num(ctx, args, 1));
    const colOffset = Math.floor(num(ctx, args, 2));
    const height = args[3] === undefined ? reference.r2 - reference.r1 + 1 : Math.floor(num(ctx, args, 3));
    const width = args[4] === undefined ? reference.c2 - reference.c1 + 1 : Math.floor(num(ctx, args, 4));
    if (height <= 0 || width <= 0) throw new FormulaError('#REF!');
    const r1 = reference.r1 + rowOffset;
    const c1 = reference.c1 + colOffset;
    if (r1 < 0 || c1 < 0) throw new FormulaError('#REF!');
    return makeRef(reference.sheet, r1, c1, r1 + height - 1, c1 + width - 1);
  },
  INDIRECT: (ctx, args) => {
    const refText = txt(ctx, args, 0).trim();
    if (!refText) throw new FormulaError('#REF!');
    return ctx.parseReference(refText, ctx.sheetIndex);
  },
  ADDRESS: (ctx, args) => {
    const row = Math.floor(num(ctx, args, 0));
    const col = Math.floor(num(ctx, args, 1));
    if (row < 1 || col < 1) throw new FormulaError('#VALUE!');
    const absNum = Math.floor(num(ctx, args, 2, 1));
    const a1 = bool(ctx, args, 3, true);
    const sheet = txt(ctx, args, 4);
    let letters = '';
    let n = col - 1;
    do {
      letters = String.fromCharCode(65 + (n % 26)) + letters;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    let ref: string;
    if (a1) {
      const colAbs = absNum === 1 || absNum === 3;
      const rowAbs = absNum === 1 || absNum === 2;
      ref = `${colAbs ? '$' : ''}${letters}${rowAbs ? '$' : ''}${row}`;
    } else {
      ref = `R${absNum === 1 || absNum === 2 ? '' : '['}${row}${absNum === 1 || absNum === 2 ? '' : ']'}C${absNum === 1 || absNum === 3 ? '' : '['}${col}${absNum === 1 || absNum === 3 ? '' : ']'}`;
    }
    if (!sheet) return ref;
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(sheet) ? `${sheet}!${ref}` : `'${sheet.replace(/'/g, "''")}'!${ref}`;
  },
  COLUMN: (ctx, args) => {
    if (args[0] === undefined) return ctx.currentCol + 1;
    const ref = args[0];
    if (isRef(ref)) return ref.c1 + 1;
    return 1;
  },
  COLUMNS: (ctx, args) => {
    const ref = args[0];
    if (isRef(ref)) return ref.c2 - ref.c1 + 1;
    const m = matrix(ctx, args[0]);
    return m[0]?.length ?? 0;
  },
  ROW: (ctx, args) => {
    if (args[0] === undefined) return ctx.currentRow + 1;
    const ref = args[0];
    if (isRef(ref)) return ref.r1 + 1;
    return 1;
  },
  ROWS: (ctx, args) => {
    const ref = args[0];
    if (isRef(ref)) return ref.r2 - ref.r1 + 1;
    const m = matrix(ctx, args[0]);
    return m.length;
  },
  TRANSPOSE: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const rows = m.length;
    const cols = Math.max(0, ...m.map((r) => r.length));
    const out: Scalar[][] = [];
    for (let c = 0; c < cols; c += 1) {
      const row: Scalar[] = [];
      for (let r = 0; r < rows; r += 1) row.push(m[r][c] ?? '');
      out.push(row);
    }
    return makeArray(out);
  },
  UNIQUE: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const byCol = bool(ctx, args, 1, false);
    const exactlyOnce = bool(ctx, args, 2, false);
    if (byCol) {
      const cols = Math.max(0, ...m.map((r) => r.length));
      const columnArrays: Scalar[][] = [];
      for (let c = 0; c < cols; c += 1) columnArrays.push(m.map((row) => row[c] ?? ''));
      const counts = new Map<string, number>();
      const keys = columnArrays.map((col) => JSON.stringify(col.map((v) => (v instanceof FormulaError ? v.code : v))));
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
      const selected: Scalar[][] = [];
      const seen = new Set<string>();
      keys.forEach((k, i) => {
        if (seen.has(k)) return;
        seen.add(k);
        if (exactlyOnce && counts.get(k) !== 1) return;
        selected.push(columnArrays[i]);
      });
      const out: Scalar[][] = [];
      for (let r = 0; r < m.length; r += 1) out.push(selected.map((col) => col[r] ?? ''));
      return makeArray(out);
    }
    const counts = new Map<string, number>();
    const keys = m.map((row) => JSON.stringify(row.map((v) => (v instanceof FormulaError ? v.code : v))));
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    const out: Scalar[][] = [];
    const seen = new Set<string>();
    m.forEach((row, i) => {
      const k = keys[i];
      if (seen.has(k)) return;
      seen.add(k);
      if (exactlyOnce && counts.get(k) !== 1) return;
      out.push(row);
    });
    return makeArray(out.length ? out : [['']]);
  },
  SORT: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const sortIndex = Math.max(1, Math.floor(num(ctx, args, 1, 1)));
    const sortOrder = Math.floor(num(ctx, args, 2, 1));
    const byCol = bool(ctx, args, 3, false);
    if (byCol) {
      const cols = Math.max(0, ...m.map((r) => r.length));
      const indexes = Array.from({ length: cols }, (_, i) => i);
      indexes.sort((a, b) => compareDynamic(m[sortIndex - 1]?.[a] ?? '', m[sortIndex - 1]?.[b] ?? '') * (sortOrder >= 0 ? 1 : -1));
      return makeArray(m.map((row) => indexes.map((i) => row[i] ?? '')));
    }
    const sorted = [...m].sort((a, b) => compareDynamic(a[sortIndex - 1] ?? '', b[sortIndex - 1] ?? '') * (sortOrder >= 0 ? 1 : -1));
    return makeArray(sorted);
  },
  SORTBY: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const byCol = false;
    const sorts: { values: Scalar[]; order: number }[] = [];
    for (let i = 1; i < args.length; i += 2) {
      sorts.push({ values: flattenOneColumn(ctx, args[i]), order: i + 1 < args.length ? Math.floor(num(ctx, args, i + 1, 1)) : 1 });
    }
    if (byCol) throw new FormulaError('#VALUE!');
    const indexes = m.map((_, i) => i);
    indexes.sort((a, b) => {
      for (const s of sorts) {
        const cmp = compareDynamic(s.values[a] ?? '', s.values[b] ?? '');
        if (cmp !== 0) return cmp * (s.order >= 0 ? 1 : -1);
      }
      return a - b;
    });
    return makeArray(indexes.map((i) => m[i]));
  },
  FILTER: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const include = matrix(ctx, args[1]);
    const ifEmpty = args[2];
    if (include.length === m.length && (include[0]?.length ?? 1) === 1) {
      const out = m.filter((_, i) => truthy(include[i][0] ?? false));
      if (!out.length) {
        if (ifEmpty !== undefined) {
          const mm = materializeValue(ctx, ifEmpty);
          return isArrayValue(mm) ? makeArray(mm.rows) : mm;
        }
        throw new FormulaError('#CALC!', undefined);
      }
      return makeArray(out);
    }
    const cols = Math.max(0, ...m.map((r) => r.length));
    if (include[0]?.length === cols) {
      const keep = include[0].map((v) => truthy(v));
      const out = m.map((row) => row.filter((_, i) => keep[i]));
      if (!out.length || !keep.some(Boolean)) {
        if (ifEmpty !== undefined) {
          const mm = materializeValue(ctx, ifEmpty);
          return isArrayValue(mm) ? makeArray(mm.rows) : mm;
        }
        throw new FormulaError('#CALC!');
      }
      return makeArray(out);
    }
    throw new FormulaError('#VALUE!');
  },
  SEQUENCE: (ctx, args) => {
    const rows = Math.floor(num(ctx, args, 0));
    const cols = args[1] === undefined ? 1 : Math.floor(num(ctx, args, 1));
    const start = num(ctx, args, 2, 1);
    const step = num(ctx, args, 3, 1);
    if (rows <= 0 || cols <= 0 || rows * cols > 1000000) throw new FormulaError('#VALUE!');
    const out: Scalar[][] = [];
    let value = start;
    for (let r = 0; r < rows; r += 1) {
      const row: Scalar[] = [];
      for (let c = 0; c < cols; c += 1) {
        row.push(value);
        value += step;
      }
      out.push(row);
    }
    return makeArray(out);
  },
  CHOOSECOLS: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const out = m.map((row) => args.slice(1).map((a) => {
      let idx = Math.floor(scalarToNumberRaw(scalar(ctx, a)));
      if (idx < 0) idx = (row.length || 1) + idx;
      return row[idx - 1] ?? new FormulaError('#VALUE!');
    }));
    return makeArray(out);
  },
  CHOOSEROWS: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const out: Scalar[][] = [];
    for (const a of args.slice(1)) {
      let idx = Math.floor(scalarToNumberRaw(scalar(ctx, a)));
      if (idx < 0) idx = m.length + idx;
      const row = m[idx - 1];
      if (!row) throw new FormulaError('#VALUE!');
      out.push(row);
    }
    return makeArray(out);
  },
  TAKE: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const rowsArg = args[1] === undefined ? undefined : Math.floor(num(ctx, args, 1));
    const colsArg = args[2] === undefined ? undefined : Math.floor(num(ctx, args, 2));
    let out = m;
    if (rowsArg !== undefined) out = rowsArg >= 0 ? out.slice(0, rowsArg) : out.slice(rowsArg);
    if (colsArg !== undefined) out = out.map((row) => (colsArg >= 0 ? row.slice(0, colsArg) : row.slice(colsArg)));
    if (!out.length) throw new FormulaError('#CALC!');
    return makeArray(out);
  },
  DROP: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const rowsArg = args[1] === undefined ? undefined : Math.floor(num(ctx, args, 1));
    const colsArg = args[2] === undefined ? undefined : Math.floor(num(ctx, args, 2));
    let out = m;
    if (rowsArg !== undefined) out = rowsArg >= 0 ? out.slice(rowsArg) : out.slice(0, out.length + rowsArg);
    if (colsArg !== undefined) out = out.map((row) => (colsArg >= 0 ? row.slice(colsArg) : row.slice(0, row.length + colsArg)));
    if (!out.length || !out[0]?.length) throw new FormulaError('#CALC!');
    return makeArray(out);
  },
  HSTACK: (ctx, args) => {
    const mats = args.map((a) => matrix(ctx, a));
    const rows = Math.max(...mats.map((m) => m.length));
    const out: Scalar[][] = [];
    for (let r = 0; r < rows; r += 1) {
      const row: Scalar[] = [];
      for (const m of mats) {
        const width = Math.max(...m.map((x) => x.length));
        for (let c = 0; c < width; c += 1) row.push(m[r]?.[c] ?? new FormulaError('#N/A'));
      }
      out.push(row);
    }
    return makeArray(out);
  },
  VSTACK: (ctx, args) => {
    const mats = args.map((a) => matrix(ctx, a));
    const width = Math.max(...mats.map((m) => Math.max(...m.map((r) => r.length))));
    const out: Scalar[][] = [];
    for (const m of mats) for (const row of m) out.push(Array.from({ length: width }, (_, c) => row[c] ?? new FormulaError('#N/A')));
    return makeArray(out);
  },
  TOCOL: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const ignore = Math.floor(num(ctx, args, 1, 0));
    const vals: Scalar[] = [];
    for (const row of m) for (const v of row) {
      if (ignore === 1 && v === '') continue;
      if (ignore === 2 && v instanceof FormulaError) continue;
      if (ignore === 3 && (v === '' || v instanceof FormulaError)) continue;
      vals.push(v);
    }
    return makeArray(vals.map((v) => [v]));
  },
  TOROW: (ctx, args) => {
    const m = matrix(ctx, args[0]);
    const vals: Scalar[] = [];
    for (const row of m) for (const v of row) if (!(Math.floor(num(ctx, args, 1, 0)) === 1 && v === '')) vals.push(v);
    return makeArray([vals]);
  },
  AREAS: (ctx, args) => (isRef(args[0]) ? 1 : 1),
  HYPERLINK: (ctx, args) => (args[1] !== undefined ? txt(ctx, args, 1) : txt(ctx, args, 0)),

  /* ----------------------------- Statistical --------------------------- */
  STDEV: (ctx, args) => Math.sqrt(variance(flattenNumbersForFunc(ctx, args), true)),
  'STDEV.S': (ctx, args) => Math.sqrt(variance(flattenNumbersForFunc(ctx, args), true)),
  STDEVP: (ctx, args) => Math.sqrt(variance(flattenNumbersForFunc(ctx, args), false)),
  'STDEV.P': (ctx, args) => Math.sqrt(variance(flattenNumbersForFunc(ctx, args), false)),
  STDEVA: (ctx, args) => Math.sqrt(variance(numbers(ctx, args, { strictScalars: true, includeBool: true }), true)),
  STDEVPA: (ctx, args) => Math.sqrt(variance(numbers(ctx, args, { strictScalars: true, includeBool: true }), false)),
  VAR: (ctx, args) => variance(flattenNumbersForFunc(ctx, args), true),
  'VAR.S': (ctx, args) => variance(flattenNumbersForFunc(ctx, args), true),
  VARP: (ctx, args) => variance(flattenNumbersForFunc(ctx, args), false),
  'VAR.P': (ctx, args) => variance(flattenNumbersForFunc(ctx, args), false),
  VARA: (ctx, args) => variance(numbers(ctx, args, { strictScalars: true, includeBool: true }), true),
  MEDIAN: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args).sort((a, b) => a - b);
    if (!nums.length) throw new FormulaError('#NUM!');
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  },
  MODE: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    const counts = new Map<number, number>();
    let best: number | null = null;
    let bestCount = 1;
    for (const n of nums) {
      const c = (counts.get(n) ?? 0) + 1;
      counts.set(n, c);
      if (c > bestCount) {
        bestCount = c;
        best = n;
      }
    }
    if (best === null) throw new FormulaError('#N/A');
    return best;
  },
  'MODE.SNGL': (ctx, args) => FUNCTION_IMPLS.MODE(ctx, args),
  PERCENTILE: (ctx, args) => percentileInclusive(flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b), num(ctx, args, 1)),
  'PERCENTILE.INC': (ctx, args) => percentileInclusive(flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b), num(ctx, args, 1)),
  'PERCENTILE.EXC': (ctx, args) => percentileExclusive(flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b), num(ctx, args, 1)),
  QUARTILE: (ctx, args) => percentileInclusive(flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b), Math.max(0, Math.min(4, Math.floor(num(ctx, args, 1)))) / 4),
  'QUARTILE.INC': (ctx, args) => FUNCTION_IMPLS.QUARTILE(ctx, args),
  'QUARTILE.EXC': (ctx, args) => percentileExclusive(flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b), (Math.floor(num(ctx, args, 1)) + 1) / 5),
  RANK: (ctx, args) => {
    const value = num(ctx, args, 0);
    const nums = flattenNumbersForFunc(ctx, [args[1]]);
    const order = num(ctx, args, 2, 0);
    const sorted = [...nums].sort((a, b) => (order === 0 ? b - a : a - b));
    const index = sorted.indexOf(value);
    if (index === -1) throw new FormulaError('#N/A');
    return sorted.findIndex((v) => v === value) + 1;
  },
  'RANK.EQ': (ctx, args) => FUNCTION_IMPLS.RANK(ctx, args),
  'RANK.AVG': (ctx, args) => {
    const value = num(ctx, args, 0);
    const nums = flattenNumbersForFunc(ctx, [args[1]]);
    const order = num(ctx, args, 2, 0);
    const sorted = [...nums].sort((a, b) => (order === 0 ? b - a : a - b));
    const first = sorted.indexOf(value);
    if (first === -1) throw new FormulaError('#N/A');
    const last = sorted.lastIndexOf(value);
    return (first + last) / 2 + 1;
  },
  LARGE: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => b - a);
    const k = Math.floor(num(ctx, args, 1));
    if (k < 1 || k > nums.length) throw new FormulaError('#NUM!');
    return nums[k - 1];
  },
  SMALL: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, [args[0]]).sort((a, b) => a - b);
    const k = Math.floor(num(ctx, args, 1));
    if (k < 1 || k > nums.length) throw new FormulaError('#NUM!');
    return nums[k - 1];
  },
  GEOMEAN: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    if (!nums.length || nums.some((n) => n <= 0)) throw new FormulaError('#NUM!');
    return Math.exp(mean(nums.map((n) => Math.log(n))));
  },
  HARMEAN: (ctx, args) => {
    const nums = flattenNumbersForFunc(ctx, args);
    if (!nums.length || nums.some((n) => n <= 0)) throw new FormulaError('#NUM!');
    return nums.length / nums.reduce((a, n) => a + 1 / n, 0);
  },
  CORREL: (ctx, args) => {
    const a = flattenNumbersForFunc(ctx, [args[0]]);
    const b = flattenNumbersForFunc(ctx, [args[1]]);
    if (a.length !== b.length || a.length < 2) throw new FormulaError('#N/A');
    const ma = mean(a);
    const mb = mean(b);
    let numr = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < a.length; i += 1) {
      numr += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    if (da === 0 || db === 0) throw new FormulaError('#DIV/0!');
    return numr / Math.sqrt(da * db);
  },
  PEARSON: (ctx, args) => FUNCTION_IMPLS.CORREL(ctx, args),
  'COVARIANCE.P': (ctx, args) => {
    const a = flattenNumbersForFunc(ctx, [args[0]]);
    const b = flattenNumbersForFunc(ctx, [args[1]]);
    if (a.length !== b.length || !a.length) throw new FormulaError('#N/A');
    const ma = mean(a);
    const mb = mean(b);
    let total = 0;
    for (let i = 0; i < a.length; i += 1) total += (a[i] - ma) * (b[i] - mb);
    return total / a.length;
  },
  'COVARIANCE.S': (ctx, args) => {
    const a = flattenNumbersForFunc(ctx, [args[0]]);
    const b = flattenNumbersForFunc(ctx, [args[1]]);
    if (a.length !== b.length || a.length < 2) throw new FormulaError('#N/A');
    const ma = mean(a);
    const mb = mean(b);
    let total = 0;
    for (let i = 0; i < a.length; i += 1) total += (a[i] - ma) * (b[i] - mb);
    return total / (a.length - 1);
  },
  SLOPE: (ctx, args) => linearFit(flattenNumbersForFunc(ctx, [args[1]]), flattenNumbersForFunc(ctx, [args[0]])).slope,
  INTERCEPT: (ctx, args) => linearFit(flattenNumbersForFunc(ctx, [args[1]]), flattenNumbersForFunc(ctx, [args[0]])).intercept,
  RSQ: (ctx, args) => {
    const r = FUNCTION_IMPLS.CORREL(ctx, args) as number;
    return r * r;
  },
  FORECAST: (ctx, args) => {
    const x = num(ctx, args, 0);
    const ys = flattenNumbersForFunc(ctx, [args[1]]);
    const xs = flattenNumbersForFunc(ctx, [args[2]]);
    const { slope, intercept } = linearFit(xs, ys);
    return slope * x + intercept;
  },
  'FORECAST.LINEAR': (ctx, args) => FUNCTION_IMPLS.FORECAST(ctx, args),
  TREND: (ctx, args) => {
    const ys = flattenNumbersForFunc(ctx, [args[0]]);
    const xs = args[1] === undefined ? ys.map((_, i) => i + 1) : flattenNumbersForFunc(ctx, [args[1]]);
    const newXs = args[2] === undefined ? xs : flattenNumbersForFunc(ctx, [args[2]]);
    const { slope, intercept } = linearFit(xs, ys);
    const out = newXs.map((x) => slope * x + intercept);
    return makeArray(out.map((v) => [v]));
  },
  LINEST: (ctx, args) => {
    const ys = flattenNumbersForFunc(ctx, [args[0]]);
    const xs = args[1] === undefined ? ys.map((_, i) => i + 1) : flattenNumbersForFunc(ctx, [args[1]]);
    const { slope, intercept } = linearFit(xs, ys);
    return makeArray([[slope, intercept]]);
  },
  'NORM.DIST': (ctx, args) => {
    const x = num(ctx, args, 0);
    const m = num(ctx, args, 1);
    const sd = num(ctx, args, 2);
    if (sd <= 0) throw new FormulaError('#NUM!');
    const cumulative = bool(ctx, args, 3, true);
    return cumulative ? normalCdf((x - m) / sd) : normalPdf((x - m) / sd) / sd;
  },
  NORMDIST: (ctx, args) => FUNCTION_IMPLS['NORM.DIST'](ctx, args),
  'NORM.S.DIST': (ctx, args) => {
    const z = num(ctx, args, 0);
    const cumulative = bool(ctx, args, 1, true);
    return cumulative ? normalCdf(z) : normalPdf(z);
  },
  'NORM.INV': (ctx, args) => num(ctx, args, 1) + num(ctx, args, 2) * inverseNormalCdf(num(ctx, args, 0)),
  NORMINV: (ctx, args) => FUNCTION_IMPLS['NORM.INV'](ctx, args),
  'NORM.S.INV': (ctx, args) => inverseNormalCdf(num(ctx, args, 0)),
  'T.DIST': (ctx, args) => {
    const x = num(ctx, args, 0);
    const df = num(ctx, args, 1);
    const cumulative = bool(ctx, args, 2, true);
    if (df <= 0) throw new FormulaError('#NUM!');
    if (cumulative) return tCdf(x, df);
    // PDF derived numerically from CDF derivative.
    const h = 1e-4;
    return (tCdf(x + h, df) - tCdf(x - h, df)) / (2 * h);
  },
  'T.INV': (ctx, args) => {
    const p = num(ctx, args, 0);
    const df = num(ctx, args, 1);
    if (p <= 0 || p >= 1 || df <= 0) throw new FormulaError('#NUM!');
    let low = -100;
    let high = 100;
    for (let i = 0; i < 100; i += 1) {
      const mid = (low + high) / 2;
      if (tCdf(mid, df) < p) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  },
  'CHISQ.DIST': (ctx, args) => {
    const x = num(ctx, args, 0);
    const df = num(ctx, args, 1);
    const cumulative = bool(ctx, args, 2, true);
    if (cumulative) return chiSquareCdf(x, df);
    if (x < 0) return 0;
    const k = df / 2;
    return (x ** (k - 1) * Math.exp(-x / 2)) / (2 ** k * Math.exp(logGammaHelper(k)));
  },
  'CHISQ.DIST.RT': (ctx, args) => 1 - chiSquareCdf(num(ctx, args, 0), num(ctx, args, 1)),
  'BINOM.DIST': (ctx, args) => {
    const k = Math.floor(num(ctx, args, 0));
    const n = Math.floor(num(ctx, args, 1));
    const p = num(ctx, args, 2);
    const cumulative = bool(ctx, args, 3, false);
    if (k < 0 || k > n || p < 0 || p > 1) throw new FormulaError('#NUM!');
    const comb = (a: number, b: number): number => {
      let r = 1;
      for (let i = 1; i <= Math.min(b, a - b); i += 1) r = (r * (a - b + i)) / i;
      return Math.round(r);
    };
    const pmf = (i: number): number => comb(n, i) * p ** i * (1 - p) ** (n - i);
    if (!cumulative) return pmf(k);
    let total = 0;
    for (let i = 0; i <= k; i += 1) total += pmf(i);
    return total;
  },
  'POISSON.DIST': (ctx, args) => {
    const x = Math.floor(num(ctx, args, 0));
    const lambda = num(ctx, args, 1);
    const cumulative = bool(ctx, args, 2, false);
    if (x < 0 || lambda < 0) throw new FormulaError('#NUM!');
    const pmf = (k: number): number => (Math.exp(-lambda) * lambda ** k) / factorial(k);
    if (!cumulative) return pmf(x);
    let total = 0;
    for (let k = 0; k <= x; k += 1) total += pmf(k);
    return total;
  },
  'EXPON.DIST': (ctx, args) => {
    const x = num(ctx, args, 0);
    const lambda = num(ctx, args, 1);
    const cumulative = bool(ctx, args, 2, true);
    if (x < 0 || lambda <= 0) throw new FormulaError('#NUM!');
    return cumulative ? 1 - Math.exp(-lambda * x) : lambda * Math.exp(-lambda * x);
  },

  /* ------------------------------ Financial ---------------------------- */
  PMT: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const nper = num(ctx, args, 1);
    const pv = num(ctx, args, 2);
    const fv = num(ctx, args, 3, 0);
    const type = num(ctx, args, 4, 0) ? 1 : 0;
    if (nper === 0) throw new FormulaError('#NUM!');
    if (rate === 0) return -(pv + fv) / nper;
    const factor = (1 + rate) ** nper;
    return -(pv * factor + fv) * rate / ((1 + rate * type) * (factor - 1));
  },
  PV: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const nper = num(ctx, args, 1);
    const pmt = num(ctx, args, 2);
    const fv = num(ctx, args, 3, 0);
    const type = num(ctx, args, 4, 0) ? 1 : 0;
    if (rate === 0) return -(fv + pmt * nper);
    const factor = (1 + rate) ** nper;
    return -(fv + pmt * (1 + rate * type) * ((factor - 1) / rate)) / factor;
  },
  FV: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const nper = num(ctx, args, 1);
    const pmt = num(ctx, args, 2);
    const pv = num(ctx, args, 3, 0);
    const type = num(ctx, args, 4, 0) ? 1 : 0;
    if (rate === 0) return -(pv + pmt * nper);
    const factor = (1 + rate) ** nper;
    return -(pv * factor + pmt * (1 + rate * type) * ((factor - 1) / rate));
  },
  IPMT: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const per = Math.floor(num(ctx, args, 1));
    const nper = num(ctx, args, 2);
    const pv = num(ctx, args, 3);
    const fv = num(ctx, args, 4, 0);
    const type = num(ctx, args, 5, 0) ? 1 : 0;
    if (per < 1 || per > nper) throw new FormulaError('#NUM!');
    const pmt = FUNCTION_IMPLS.PMT(ctx, [rate, nper, pv, fv, type]) as number;
    let balance = pv;
    if (type === 1) balance += pmt;
    for (let i = 1; i < per; i += 1) {
      const interest = balance * rate;
      balance += interest + pmt;
    }
    const interest = balance * rate;
    return type === 1 && per === 1 ? 0 : -interest;
  },
  PPMT: (ctx, args) => {
    const pmt = FUNCTION_IMPLS.PMT(ctx, [num(ctx, args, 0), num(ctx, args, 2), num(ctx, args, 3), num(ctx, args, 4, 0), num(ctx, args, 5, 0)]) as number;
    return pmt - (FUNCTION_IMPLS.IPMT(ctx, args) as number);
  },
  NPER: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const pmt = num(ctx, args, 1);
    const pv = num(ctx, args, 2);
    const fv = num(ctx, args, 3, 0);
    const type = num(ctx, args, 4, 0) ? 1 : 0;
    if (rate === 0) return -(pv + fv) / pmt;
    const z = pmt * (1 + rate * type) / rate;
    return Math.log((z - fv) / (pv + z)) / Math.log(1 + rate);
  },
  RATE: (ctx, args) => financialRate(num(ctx, args, 0), num(ctx, args, 1), num(ctx, args, 2), num(ctx, args, 3, 0), num(ctx, args, 4, 0) ? 1 : 0, num(ctx, args, 5, 0.1)),
  NPV: (ctx, args) => {
    const rate = num(ctx, args, 0);
    if (rate <= -1) throw new FormulaError('#NUM!');
    const flows = numbers(ctx, args.slice(1), { strictScalars: true });
    return flows.reduce((acc, v, i) => acc + v / (1 + rate) ** (i + 1), 0);
  },
  IRR: (ctx, args) => irr(numbers(ctx, [args[0]], { strictScalars: true }), num(ctx, args, 1, 0.1)),
  XNPV: (ctx, args) => {
    const rate = num(ctx, args, 0);
    const values = numbers(ctx, [args[1]], { strictScalars: true });
    const dates = flatValues(ctx, [args[2]]).map((v) => toDateSerialFromValue(v));
    if (values.length !== dates.length) throw new FormulaError('#NUM!');
    return values.reduce((acc, v, i) => acc + v / (1 + rate) ** ((dates[i] - dates[0]) / 365), 0);
  },
  XIRR: (ctx, args) => {
    const values = numbers(ctx, [args[0]], { strictScalars: true });
    const dates = flatValues(ctx, [args[1]]).map((v) => toDateSerialFromValue(v));
    if (values.length !== dates.length || values.length < 2) throw new FormulaError('#NUM!');
    let rate = num(ctx, args, 2, 0.1);
    for (let i = 0; i < 100; i += 1) {
      let f = 0;
      let deriv = 0;
      for (let t = 0; t < values.length; t += 1) {
        const years = (dates[t] - dates[0]) / 365;
        const denom = (1 + rate) ** years;
        f += values[t] / denom;
        deriv -= (years * values[t]) / ((1 + rate) ** (years + 1));
      }
      if (Math.abs(f) < 1e-9) return rate;
      if (Math.abs(deriv) < 1e-12) break;
      const next = rate - f / deriv;
      if (!Number.isFinite(next) || next <= -1) break;
      if (Math.abs(next - rate) < 1e-9) return next;
      rate = next;
    }
    throw new FormulaError('#NUM!');
  },
  SLN: (ctx, args) => {
    const life = num(ctx, args, 2);
    if (life === 0) throw new FormulaError('#DIV/0!');
    return (num(ctx, args, 0) - num(ctx, args, 1)) / life;
  },
  SYD: (ctx, args) => {
    const cost = num(ctx, args, 0);
    const salvage = num(ctx, args, 1);
    const life = num(ctx, args, 2);
    const per = num(ctx, args, 3);
    if (life <= 0 || per < 1 || per > life) throw new FormulaError('#NUM!');
    return ((cost - salvage) * (life - per + 1) * 2) / (life * (life + 1));
  },
  DB: (ctx, args) => {
    const cost = num(ctx, args, 0);
    const salvage = num(ctx, args, 1);
    const life = num(ctx, args, 2);
    const period = Math.floor(num(ctx, args, 3));
    const month = num(ctx, args, 4, 12);
    if (cost < 0 || salvage < 0 || life <= 0 || period < 1 || period > life + 1 || month < 1 || month > 12) throw new FormulaError('#NUM!');
    const rate = 1 - (salvage / cost) ** (1 / life);
    const rounded = Math.round(rate * 1000) / 1000;
    let total = 0;
    let depreciation = 0;
    for (let p = 1; p <= period; p += 1) {
      if (p === 1) depreciation = cost * rounded * month / 12;
      else if (p === life + 1) depreciation = (cost - total) * rounded * (12 - month) / 12;
      else depreciation = (cost - total) * rounded;
      total += depreciation;
    }
    return depreciation;
  },
  DDB: (ctx, args) => {
    const cost = num(ctx, args, 0);
    const salvage = num(ctx, args, 1);
    const life = num(ctx, args, 2);
    const period = Math.floor(num(ctx, args, 3));
    const factor = num(ctx, args, 4, 2);
    if (life <= 0 || period < 1 || period > life) throw new FormulaError('#NUM!');
    let book = cost;
    let dep = 0;
    for (let p = 1; p <= period; p += 1) {
      dep = Math.min(book * (factor / life), book - salvage);
      book -= dep;
    }
    return dep;
  },
  EFFECT: (ctx, args) => {
    const nominal = num(ctx, args, 0);
    const npery = Math.floor(num(ctx, args, 1));
    if (nominal <= 0 || npery < 1) throw new FormulaError('#NUM!');
    return (1 + nominal / npery) ** npery - 1;
  },
  NOMINAL: (ctx, args) => {
    const effect = num(ctx, args, 0);
    const npery = Math.floor(num(ctx, args, 1));
    if (effect <= 0 || npery < 1) throw new FormulaError('#NUM!');
    return npery * ((1 + effect) ** (1 / npery) - 1);
  },

  /* ------------------------------- Info ------------------------------- */
  ISBLANK: (ctx, args) => {
    const v = scalar(ctx, args[0]);
    return v === '';
  },
  ISERROR: (ctx, args) => scalar(ctx, args[0]) instanceof FormulaError,
  ISERR: (ctx, args) => {
    const v = scalar(ctx, args[0]);
    return v instanceof FormulaError && v.code !== '#N/A';
  },
  ISNA: (ctx, args) => {
    const v = scalar(ctx, args[0]);
    return v instanceof FormulaError && v.code === '#N/A';
  },
  ISNUMBER: (ctx, args) => typeof scalar(ctx, args[0]) === 'number',
  ISTEXT: (ctx, args) => typeof scalar(ctx, args[0]) === 'string',
  ISNONTEXT: (ctx, args) => typeof scalar(ctx, args[0]) !== 'string',
  ISLOGICAL: (ctx, args) => typeof scalar(ctx, args[0]) === 'boolean',
  ISEVEN: (ctx, args) => Math.floor(num(ctx, args, 0)) % 2 === 0,
  ISODD: (ctx, args) => Math.abs(Math.floor(num(ctx, args, 0))) % 2 === 1,
  ISREF: (ctx, args) => isRef(args[0]),
  ISFORMULA: (ctx, args) => {
    const ref = args[0];
    if (!isRef(ref)) return false;
    return ctx.getCellRaw(ref.sheet, ref.r1, ref.c1).startsWith('=');
  },
  N: (ctx, args) => {
    const v = scalar(ctx, args[0]);
    if (v instanceof FormulaError) throw v;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return 0;
  },
  NA: () => new FormulaError('#N/A'),
  TYPE: (ctx, args) => {
    const raw = args[0];
    if (isRef(raw) && (raw.r1 !== raw.r2 || raw.c1 !== raw.c2)) return 64;
    if (isArrayValue(materializeValue(ctx, raw))) return 64;
    const v = scalar(ctx, raw);
    if (v instanceof FormulaError) return 16;
    if (typeof v === 'number') return 1;
    if (typeof v === 'string') return 2;
    return 4;
  },
  'ERROR.TYPE': (ctx, args) => {
    const v = scalar(ctx, args[0]);
    if (!(v instanceof FormulaError)) throw new FormulaError('#N/A');
    const map: Record<string, number> = { '#NULL!': 1, '#DIV/0!': 2, '#VALUE!': 3, '#REF!': 4, '#NAME?': 5, '#NUM!': 6, '#N/A': 7 };
    return map[v.code] ?? 8;
  },
};

// Helper used by CHISQ.DIST; kept local to avoid importing internals.
function logGammaHelper(x: number): number {
  const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.0000001902;
  for (let j = 0; j < 6; j += 1) ser += cof[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function factorial(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i += 1) r *= i;
  return r;
}

function isoWeekNumber(serial: number): number {
  const date = serialToDate(serial);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNr = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNr + 3);
  return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86400000));
}

function countWorkdays(start: number, end: number, weekend: boolean[], holidays: Set<number>, includeStartOnly: boolean): number {
  const sign = end >= start ? 1 : -1;
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  let count = 0;
  for (let serial = from; serial <= to; serial += 1) {
    const weekday = serialParts(serial).weekday;
    if (weekend[weekday]) continue;
    if (holidays.has(serial)) continue;
    count += 1;
  }
  if (start === end && includeStartOnly) return start === end ? 1 : 0;
  const result = sign * count;
  return result === 0 ? 0 : result;
}

function addWorkdays(start: number, days: number, weekend: boolean[], holidays: Set<number>): number {
  if (days === 0) return start;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  let serial = start;
  let guard = 0;
  while (remaining > 0 && guard < 1000000) {
    serial += step;
    guard += 1;
    const weekday = serialParts(serial).weekday;
    if (weekend[weekday] || holidays.has(serial)) continue;
    remaining -= 1;
  }
  if (remaining > 0) throw new FormulaError('#NUM!');
  return serial;
}

export const FUNCTION_NAMES: string[] = Object.keys(FUNCTION_IMPLS).sort();

export const FUNCTION_SIGNATURES: Record<string, string> = {
  SUM: 'SUM(number1, [number2], …)',
  SUMIF: 'SUMIF(range, criteria, [sum_range])',
  SUMIFS: 'SUMIFS(sum_range, criteria_range1, criteria1, …)',
  AVERAGE: 'AVERAGE(number1, [number2], …)',
  COUNT: 'COUNT(value1, [value2], …)',
  COUNTA: 'COUNTA(value1, [value2], …)',
  ROUND: 'ROUND(number, num_digits)',
  IF: 'IF(logical_test, value_if_true, [value_if_false])',
  IFERROR: 'IFERROR(value, value_if_error)',
  IFS: 'IFS(logical_test1, value1, …)',
  AND: 'AND(logical1, [logical2], …)',
  OR: 'OR(logical1, [logical2], …)',
  VLOOKUP: 'VLOOKUP(lookup_value, table_array, col_index_num, [range_lookup])',
  XLOOKUP: 'XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode])',
  INDEX: 'INDEX(array, row_num, [column_num])',
  MATCH: 'MATCH(lookup_value, lookup_array, [match_type])',
  XMATCH: 'XMATCH(lookup_value, lookup_array, [match_mode], [search_mode])',
  FILTER: 'FILTER(array, include, [if_empty])',
  SORT: 'SORT(array, [sort_index], [sort_order], [by_col])',
  SORTBY: 'SORTBY(array, by_array1, [sort_order1], …)',
  UNIQUE: 'UNIQUE(array, [by_col], [exactly_once])',
  SEQUENCE: 'SEQUENCE(rows, [columns], [start], [step])',
  TEXTJOIN: 'TEXTJOIN(delimiter, ignore_empty, text1, …)',
  TEXT: 'TEXT(value, format_text)',
  LEFT: 'LEFT(text, [num_chars])',
  RIGHT: 'RIGHT(text, [num_chars])',
  MID: 'MID(text, start_num, num_chars)',
  LEN: 'LEN(text)',
  SUBSTITUTE: 'SUBSTITUTE(text, old_text, new_text, [instance_num])',
  NETWORKDAYS: 'NETWORKDAYS(start_date, end_date, [holidays])',
  'NETWORKDAYS.INTL': 'NETWORKDAYS.INTL(start_date, end_date, [weekend], [holidays])',
  DATE: 'DATE(year, month, day)',
  TODAY: 'TODAY()',
  NOW: 'NOW()',
  PERCENTILE: 'PERCENTILE(array, k)',
  STDEV: 'STDEV(number1, [number2], …)',
  PMT: 'PMT(rate, nper, pv, [fv], [type])',
  NPV: 'NPV(rate, value1, …)',
  IRR: 'IRR(values, [guess])',
  OFFSET: 'OFFSET(reference, rows, cols, [height], [width])',
  INDIRECT: 'INDIRECT(ref_text, [a1])',
  ADDRESS: 'ADDRESS(row_num, column_num, [abs_num], [a1], [sheet_text])',
};
