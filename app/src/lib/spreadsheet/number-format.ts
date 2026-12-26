/** HI-owned spreadsheet number and date format renderer (OF-13). */
import { FormulaError } from './formula-types.ts';
import { serialParts, serialToDate } from './formula-types.ts';

export const BUILTIN_NUMBER_FORMATS: { id: string; label: string; code: string }[] = [
  { id: 'general', label: 'General', code: 'General' },
  { id: 'number-0', label: 'Number 1235', code: '0' },
  { id: 'number-2', label: 'Number 1234.57', code: '#,##0.00' },
  { id: 'currency-usd', label: 'Currency $', code: '$#,##0.00' },
  { id: 'accounting-usd', label: 'Accounting', code: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)' },
  { id: 'percent-0', label: 'Percent 12%', code: '0%' },
  { id: 'percent-2', label: 'Percent 12.34%', code: '0.00%' },
  { id: 'scientific', label: 'Scientific 1.23E+04', code: '0.00E+00' },
  { id: 'fraction', label: 'Fraction 4 2/3', code: '# ?/?' },
  { id: 'text', label: 'Text', code: '@' },
  { id: 'date-iso', label: 'Date 2026-01-31', code: 'yyyy-mm-dd' },
  { id: 'date-dmy', label: 'Date 31-Jan-2026', code: 'dd-mmm-yyyy' },
  { id: 'date-mdy', label: 'Date 1/31/2026', code: 'm/d/yyyy' },
  { id: 'date-long', label: 'Date 31 January 2026', code: 'dd mmmm yyyy' },
  { id: 'datetime', label: 'Date & time', code: 'yyyy-mm-dd hh:mm' },
  { id: 'time-24', label: 'Time 14:05:00', code: 'hh:mm:ss' },
  { id: 'time-12', label: 'Time 2:05 PM', code: 'h:mm AM/PM' },
];

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function stripQuoted(format: string): string {
  return format.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
}

function isDateFormat(format: string): boolean {
  const bare = stripQuoted(format).toLowerCase();
  if (!/[ymdhs]/.test(bare)) return false;
  // A numeric pattern has 0 or # placeholders.
  return !/[0#?]/.test(bare) || /[ymd]/i.test(bare.replace(/am\/pm|a\/p/g, ''));
}

function pad(value: number, width: number): string {
  return String(Math.abs(value)).padStart(width, '0');
}

export function formatDateSerial(serial: number, format: string): string {
  const date = serialToDate(serial);
  const parts = serialParts(serial);
  const weekday = date.getUTCDay();
  const hours24 = Math.floor((((serial % 1) + 1) % 1) * 24 + 1e-9);
  const minutes = Math.floor((((((serial % 1) + 1) % 1) * 1440) % 60 + 1e-9));
  const seconds = Math.round((((((serial % 1) + 1) % 1) * 86400) % 60));
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  // Tokenise, treating quoted text literally.
  const tokens: { kind: 'literal' | 'token'; value: string }[] = [];
  let i = 0;
  while (i < format.length) {
    const ch = format[i];
    if (ch === '"') {
      let text = '';
      i += 1;
      while (i < format.length && format[i] !== '"') text += format[i++];
      i += 1;
      tokens.push({ kind: 'literal', value: text });
      continue;
    }
    if (ch === '\\' && i + 1 < format.length) {
      tokens.push({ kind: 'literal', value: format[i + 1] });
      i += 2;
      continue;
    }
    if (ch === '[') {
      // Skip colour/condition/locale blocks such as [Red] or [$£-409].
      const end = format.indexOf(']', i);
      if (end !== -1) {
        const inner = format.slice(i + 1, end);
        if (/^\$/.test(inner)) {
          const cur = inner.slice(1).split('-')[0];
          if (cur) tokens.push({ kind: 'literal', value: cur });
        }
        i = end + 1;
        continue;
      }
    }
    if (/[A-Za-z]/.test(ch)) {
      const rest = format.slice(i);
      const match = /^(AM\/PM|am\/pm|A\/P|a\/p)/.exec(rest);
      if (match) {
        tokens.push({ kind: 'token', value: match[0] });
        i += match[0].length;
        continue;
      }
      let j = i;
      while (j < format.length && /[A-Za-z]/.test(format[j]) && !/^(AM\/PM|am\/pm)/i.test(format.slice(j))) j += 1;
      tokens.push({ kind: 'token', value: format.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '_' || ch === '*') {
      i += 2;
      continue;
    }
    tokens.push({ kind: 'literal', value: ch });
    i += 1;
  }

  let out = '';
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === 'literal') {
      out += token.value;
      continue;
    }
    const raw = token.value;
    const lower = raw.toLowerCase();
    if (lower === 'yyyy' || lower === 'yyy') out += pad(parts.year, 4);
    else if (lower === 'yy') out += pad(parts.year % 100, 2);
    else if (lower === 'mmmm') out += MONTHS_LONG[parts.month - 1];
    else if (lower === 'mmm') out += MONTHS_SHORT[parts.month - 1];
    else if (lower === 'mm' || lower === 'm') {
      // Minutes when adjacent to an hour or second token.
      const prevTokens = tokens.slice(0, index).filter((t) => t.kind === 'token');
      const nextTokens = tokens.slice(index + 1).filter((t) => t.kind === 'token');
      const prev = prevTokens[prevTokens.length - 1]?.value.toLowerCase() ?? '';
      const next = nextTokens[0]?.value.toLowerCase() ?? '';
      const isMinute = /^h{1,2}$/.test(prev) || /^s{1,2}$/.test(next);
      if (isMinute) out += lower.length === 2 ? pad(minutes, 2) : String(minutes);
      else out += lower.length === 2 ? pad(parts.month, 2) : String(parts.month);
    } else if (lower === 'dddd') out += DAYS_LONG[weekday];
    else if (lower === 'ddd') out += DAYS_SHORT[weekday];
    else if (lower === 'dd') out += pad(parts.day, 2);
    else if (lower === 'd') out += String(parts.day);
    else if (lower === 'hh' || lower === 'h') {
      const use12 = /AM\/PM/i.test(format);
      const h = use12 ? hours12 : hours24;
      out += lower.length === 2 ? pad(h, 2) : String(h);
    } else if (lower === 'ss' || lower === 's') out += lower.length === 2 ? pad(seconds, 2) : String(seconds);
    else if (lower === 'am/pm') out += format.includes('am/pm') ? ampm.toLowerCase() : ampm;
    else if (lower === 'a/p') out += ampm[0];
    else out += raw;
  }
  return out;
}

function splitSections(format: string): string[] {
  const sections: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < format.length; i += 1) {
    const ch = format[i];
    if (ch === '"') quoted = !quoted;
    if (ch === '\\' && i + 1 < format.length) {
      current += ch + format[i + 1];
      i += 1;
      continue;
    }
    if (ch === ';' && !quoted) {
      sections.push(current);
      current = '';
    } else current += ch;
  }
  sections.push(current);
  return sections;
}

function replaceLiterals(section: string): string {
  return section
    .replace(/"([^"]*)"/g, '$1')
    .replace(/\\(.)/g, '$1')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/_./g, ' ')
    .replace(/\*./g, '');
}

function formatNumeric(value: number, section: string): string {
  const cleaned = replaceLiterals(section);
  if (cleaned.trim().toLowerCase() === 'general' || cleaned.trim() === '') {
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toPrecision(12)));
  }
  const negative = value < 0;
  const abs = Math.abs(value);
  const percentCount = (cleaned.match(/%/g) || []).length;
  const scaled = abs * 100 ** percentCount;

  if (/e/i.test(cleaned) && /[0#]/i.test(cleaned)) {
    const match = /^([^0#]*)[0#]+(?:\.([0#]+))?E([+-]?)[0#]+([^0#]*)$/i.exec(cleaned.trim());
    if (match) {
      const decimals = match[2]?.length ?? 0;
      const exp = scaled === 0 ? 0 : Math.floor(Math.log10(scaled));
      const mantissa = scaled / 10 ** exp;
      const expSign = match[3] === '+' ? '+' : exp < 0 ? '-' : (match[3] === '-' ? '-' : '');
      return `${negative ? '-' : ''}${match[1] ?? ''}${mantissa.toFixed(decimals)}E${expSign}${pad(Math.abs(exp), 2)}${match[4] ?? ''}`;
    }
  }

  if (/\?\/\?/.test(cleaned)) {
    const whole = Math.floor(scaled);
    const frac = scaled - whole;
    // Best denominator up to 99.
    let numerator = 0;
    let denominator = 1;
    let bestError = Infinity;
    for (let d = 1; d <= 99; d += 1) {
      const n = Math.round(frac * d);
      const err = Math.abs(frac - n / d);
      if (err < bestError - 1e-12) {
        bestError = err;
        numerator = n;
        denominator = d;
      }
    }
    const sign = negative ? '-' : '';
    if (numerator === 0) return `${sign}${whole}`;
    if (numerator === denominator) return `${sign}${whole + 1}`;
    return `${sign}${whole > 0 ? `${whole} ` : ''}${numerator}/${denominator}`;
  }

  // Identify the digit pattern area.
  const numberMatch = /[0#?,]+(?:\.[0#]+)?/.exec(cleaned);
  if (!numberMatch) return cleaned;
  const pattern = numberMatch[0];
  const prefix = cleaned.slice(0, numberMatch.index);
  const suffix = cleaned.slice(numberMatch.index + pattern.length);
  const grouping = /,/.test(pattern.split('.')[0]);
  const intPattern = pattern.split('.')[0].replace(/,/g, '');
  const decPattern = pattern.split('.')[1] ?? '';
  const minDecimals = (decPattern.match(/0/g) || []).length;
  const maxDecimals = decPattern.length;
  const minIntDigits = (intPattern.match(/0/g) || []).length;
  const fixed = scaled.toFixed(maxDecimals);
  let [intPart, decPart = ''] = fixed.split('.');
  if (maxDecimals > 0) {
    while (decPart.length > minDecimals && decPart.endsWith('0')) decPart = decPart.slice(0, -1);
  }
  if (minIntDigits > 0) intPart = intPart.padStart(minIntDigits, '0');
  if (grouping) intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = decPart ? `${intPart}.${decPart}` : intPart;
  // Negative sign from pattern: if the section itself has a minus, avoid double sign.
  const patternNegative = /^\s*\(.*\)\s*$/.test(prefix) || prefix.includes('-');
  const sign = negative && !patternNegative ? '-' : '';
  return `${sign}${prefix}${body}${suffix}`;
}

export function formatValue(value: string | number | boolean | FormulaError, format?: string): string {
  if (value instanceof FormulaError) return value.code;
  if (format === undefined || format === '' || format.toLowerCase() === 'general') {
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return '#NUM!';
      const n = Number(value.toPrecision(12));
      return String(n);
    }
    return value;
  }
  if (format.toLowerCase() === 'text' || format === '@') return typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : String(value);

  const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const sections = splitSections(format);
  if (typeof value === 'string' && numeric === null) {
    const textSection = sections[3] ?? '@';
    return replaceLiterals(textSection).replace(/@/g, value);
  }
  if (numeric === null) return String(value);

  const isDate = isDateFormat(format);
  if (isDate) {
    // Negative serials are invalid dates; still render deterministically.
    return formatDateSerial(numeric, format);
  }
  if (sections.length === 1) {
    if (numeric < 0) {
      const withoutSign = formatNumeric(numeric, sections[0].replace(/^-/, ''));
      return /^-|\(/.test(withoutSign) ? withoutSign : `-${withoutSign}`;
    }
    return formatNumeric(numeric, sections[0]);
  }
  if (numeric > 0) return formatNumeric(numeric, sections[0]);
  if (numeric < 0) {
    const section = sections[1];
    // A negative section displays magnitude; pattern may include its own minus.
    const rendered = formatNumeric(Math.abs(numeric), section);
    return rendered;
  }
  return formatNumeric(0, sections[2] ?? sections[0]);
}

/** Convert a user friendly format code like "DD-MMM-YYYY" to the stored form. */
export function normalizeFormatCode(format: string): string {
  return format.trim();
}
