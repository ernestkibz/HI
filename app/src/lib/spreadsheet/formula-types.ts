/** Shared value and error types for the HI-owned spreadsheet formula engine. */

export class FormulaError extends Error {
  code: string;
  ref?: string;
  constructor(code: string, message?: string, ref?: string) {
    super(message ? `${code} ${message}` : code);
    this.name = 'FormulaError';
    this.code = code;
    this.ref = ref;
  }
}

export type Scalar = number | string | boolean | FormulaError;

export interface ArrayValue {
  kind: 'array';
  rows: Scalar[][];
}

export interface RefValue {
  kind: 'ref';
  sheet: number;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export type Value = Scalar | ArrayValue | RefValue;

export interface EvalSheet {
  name: string;
  rows: string[][];
}

export interface EvalTable {
  name: string;
  sheet: string;
  range: string;
  headerRow: boolean;
  totalsRow: boolean;
  columns: { name: string }[];
}

export interface EvalWorkbook {
  sheets: EvalSheet[];
  tables?: EvalTable[];
  definedNames?: { name: string; refersTo: string; sheet?: string }[];
}

export function isRef(value: Value): value is RefValue {
  return typeof value === 'object' && value !== null && (value as RefValue).kind === 'ref';
}

export function isArrayValue(value: Value): value is ArrayValue {
  return typeof value === 'object' && value !== null && (value as ArrayValue).kind === 'array';
}

export function isFormulaError(value: unknown): value is FormulaError {
  return value instanceof FormulaError;
}

export function makeArray(rows: Scalar[][]): ArrayValue {
  return { kind: 'array', rows };
}

export function makeRef(sheet: number, r1: number, c1: number, r2 = r1, c2 = c1): RefValue {
  return {
    kind: 'ref',
    sheet,
    r1: Math.min(r1, r2),
    c1: Math.min(c1, c2),
    r2: Math.max(r1, r2),
    c2: Math.max(c1, c2),
  };
}

export const ERROR_CODES = [
  '#DIV/0!',
  '#VALUE!',
  '#REF!',
  '#NAME?',
  '#NUM!',
  '#N/A',
  '#CYCLE!',
  '#SPILL!',
  '#ERROR!',
] as const;

export function errorCodeOf(value: Scalar): string | null {
  return value instanceof FormulaError ? value.code : null;
}

export function parseErrorLiteral(text: string): FormulaError | null {
  const upper = text.trim().toUpperCase();
  if ((ERROR_CODES as readonly string[]).includes(upper)) return new FormulaError(upper);
  if (upper === '#NULL!') return new FormulaError('#VALUE!');
  return null;
}

export const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

export function dateToSerial(date: Date): number {
  return (date.getTime() - EXCEL_EPOCH_MS) / 86400000;
}

export function serialToDate(serial: number): Date {
  return new Date(EXCEL_EPOCH_MS + serial * 86400000);
}

function partsUtc(date: Date): { y: number; m: number; d: number } {
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

export function makeDateSerial(year: number, month: number, day: number): number {
  // Excel-style overflow: months outside 1..12 roll across years, days roll across months.
  const y = year + Math.floor((month - 1) / 12);
  const m = ((month - 1) % 12 + 12) % 12;
  const base = Date.UTC(y, m, 1);
  const result = new Date(base + (day - 1) * 86400000);
  return dateToSerial(result);
}

export function serialParts(serial: number): { year: number; month: number; day: number; weekday: number } {
  const date = serialToDate(Math.floor(serial));
  const p = partsUtc(date);
  return { year: p.y, month: p.m, day: p.d, weekday: date.getUTCDay() };
}

export function timeToFraction(hours: number, minutes: number, seconds: number): number {
  return (hours * 3600 + minutes * 60 + seconds) / 86400;
}

export function nowSerial(now: Date): number {
  return dateToSerial(now);
}

export function todaySerial(now: Date): number {
  return Math.floor(dateToSerial(now));
}

export function formatNumberGeneral(value: number): string {
  if (!Number.isFinite(value)) {
    if (Number.isNaN(value)) return '#NUM!';
    return value > 0 ? '#DIV/0!' : '#NUM!';
  }
  if (Object.is(value, -0)) return '0';
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const rounded = Number(value.toPrecision(12));
  const text = String(rounded);
  if (text.includes('e')) {
    return text.replace('e+', 'E+').replace('e-', 'E-').toUpperCase();
  }
  return text;
}

export function scalarToTextRaw(value: Scalar): string {
  if (value instanceof FormulaError) throw value;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return formatNumberGeneral(value);
  return value;
}

export function scalarToNumberRaw(value: Scalar): number {
  if (value instanceof FormulaError) throw value;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const text = value.trim();
  if (text === '') return 0;
  const n = Number(text);
  if (Number.isFinite(n)) return n;
  // Accept percentages like "50%" in coercions.
  if (/^-?\d+(\.\d+)?%$/.test(text)) return Number(text.slice(0, -1)) / 100;
  throw new FormulaError('#VALUE!');
}

export function truthy(value: Scalar): boolean {
  if (value instanceof FormulaError) throw value;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const upper = value.trim().toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE' || upper === '') return false;
  const n = Number(value);
  return Number.isFinite(n) ? n !== 0 : true;
}

export function toDateSerialFromValue(value: Scalar): number {
  if (value instanceof FormulaError) throw value;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const text = value.trim();
  if (text === '') throw new FormulaError('#VALUE!');
  const numeric = Number(text);
  if (Number.isFinite(numeric)) return numeric;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (iso) {
    const serial = makeDateSerial(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (iso[4] !== undefined) {
      return serial + timeToFraction(Number(iso[4]), Number(iso[5] ?? 0), Number(iso[6] ?? 0));
    }
    return serial;
  }
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(text);
  if (slash) {
    let year = Number(slash[3]);
    if (year < 100) year += year < 30 ? 2000 : 1900;
    return makeDateSerial(year, Number(slash[1]), Number(slash[2]));
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return dateToSerial(parsed);
  throw new FormulaError('#VALUE!');
}

export function parseCriteriaNumbers(criteria: Scalar): (value: Scalar) => boolean {
  const test = makeCriteria(criteria);
  return (value: Scalar) => {
    if (value instanceof FormulaError) return false;
    if (value === '' && typeof criteria === 'string' && criteria.trim() === '') return true;
    return test(value);
  };
}

function wildcardToRegExp(pattern: string): RegExp {
  let out = '^';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '~' && i + 1 < pattern.length) {
      out += pattern[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 1;
    } else if (ch === '*') out += '.*';
    else if (ch === '?') out += '.';
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${out}$`, 'i');
}

export function makeCriteria(criteria: Scalar): (value: Scalar) => boolean {
  if (criteria instanceof FormulaError) throw criteria;
  if (typeof criteria === 'number') {
    return (value) => {
      if (value instanceof FormulaError) return false;
      if (typeof value === 'number') return value === criteria;
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value) === criteria;
      return false;
    };
  }
  if (typeof criteria === 'boolean') {
    return (value) => value === criteria;
  }
  const text = String(criteria).trim();
  const match = /^(<=|>=|<>|=|<|>)(.*)$/.exec(text);
  const op = match?.[1] || '=';
  const rhsRaw = (match ? match[2] : text).trim();
  if (rhsRaw === '') {
    return (value) => (op === '=' ? value === '' : op === '<>' ? value !== '' : false);
  }
  const rhsUpper = rhsRaw.toUpperCase();
  if (rhsUpper === 'TRUE' || rhsUpper === 'FALSE') {
    const target = rhsUpper === 'TRUE';
    return (value) => {
      if (value instanceof FormulaError) return false;
      const eq = value === target;
      return op === '<>' ? !eq : op === '=' ? eq : false;
    };
  }
  const rhsNum = Number(rhsRaw);
  const numeric = Number.isFinite(rhsNum) && !/^[A-Za-z]/.test(rhsRaw);
  if (numeric) {
    return (value) => {
      if (value instanceof FormulaError) return false;
      let left: number | null = null;
      if (typeof value === 'number') left = value;
      else if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) left = Number(value);
      else if (typeof value === 'boolean') left = value ? 1 : 0;
      if (left === null) return op === '<>';
      switch (op) {
        case '<': return left < rhsNum;
        case '<=': return left <= rhsNum;
        case '>': return left > rhsNum;
        case '>=': return left >= rhsNum;
        case '<>': return left !== rhsNum;
        default: return left === rhsNum;
      }
    };
  }
  const isWildcard = /[*?]/.test(rhsRaw) || rhsRaw.startsWith('~');
  if (isWildcard && (op === '=' || op === '<>')) {
    const regex = wildcardToRegExp(rhsRaw);
    return (value) => {
      if (value instanceof FormulaError) return false;
      const matched = regex.test(String(value));
      return op === '=' ? matched : !matched;
    };
  }
  const lower = rhsRaw.toLowerCase();
  return (value) => {
    if (value instanceof FormulaError) return false;
    const a = String(value).toLowerCase();
    switch (op) {
      case '<': return a < lower;
      case '<=': return a <= lower;
      case '>': return a > lower;
      case '>=': return a >= lower;
      case '<>': return a !== lower;
      default: return a === lower;
    }
  };
}

export function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function variance(values: number[], sample: boolean): number {
  if (values.length === 0 || (sample && values.length < 2)) throw new FormulaError('#DIV/0!');
  const avg = mean(values);
  const sum = values.reduce((acc, v) => acc + (v - avg) ** 2, 0);
  return sum / (sample ? values.length - 1 : values.length);
}

export function percentileInclusive(sorted: number[], p: number): number {
  if (!sorted.length) throw new FormulaError('#NUM!');
  if (p < 0 || p > 1) throw new FormulaError('#NUM!');
  if (sorted.length === 1) return sorted[0];
  const position = p * (sorted.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const weight = position - lower;
  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

export function percentileExclusive(sorted: number[], p: number): number {
  const n = sorted.length;
  if (!n || p <= 0 || p >= 1) throw new FormulaError('#NUM!');
  const position = p * (n + 1) - 1;
  if (position < 0 || position > n - 1) throw new FormulaError('#NUM!');
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const weight = position - lower;
  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

/** Standard normal CDF. */
export function normalCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

export function normalPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export function inverseNormalCdf(p: number): number {
  if (p <= 0 || p >= 1) throw new FormulaError('#NUM!');
  // Acklam rational approximation.
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  let q: number;
  let r: number;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= phigh) {
    q = p - 0.5;
    r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

/** Regularised lower incomplete gamma P(a, x), used by chi-square distribution. */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < 200; n += 1) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  // Continued fraction for Q(a, x).
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 300; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

export function logGamma(x: number): number {
  const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j += 1) ser += cof[j] / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

export function chiSquareCdf(x: number, df: number): number {
  if (x < 0 || df < 1) throw new FormulaError('#NUM!');
  return gammaP(df / 2, x / 2);
}

/** Student t CDF via continued fraction / incomplete beta approximation. */
export function tCdf(t: number, df: number): number {
  if (df < 1) throw new FormulaError('#NUM!');
  const x = df / (df + t * t);
  const ib = incompleteBeta(df / 2, 0.5, x);
  const oneTail = 0.5 * ib;
  return t >= 0 ? 1 - oneTail : oneTail;
}

export function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betaContinuedFraction(a, b, x)) / a;
  return 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b;
}

function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIterations = 200;
  const eps = 3e-12;
  const fpMin = 1e-300;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIterations; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}
