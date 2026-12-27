/** HI-owned data operations: sort, filter, validation, sparklines, tables (OF-14, OF-17). */
import type { FormulaEngine } from './formula.ts';
import { FormulaError, makeCriteria, toDateSerialFromValue } from './formula-types.ts';
import {
  addressOf,
  cloneWorkbook,
  createId,
  getCellRaw,
  parseRangeRef,
  setCellRaw,
  type DataValidation,
  type SheetData,
  type SparklineSpec,
  type WorkbookData,
} from './model.ts';
import { FormulaEngine as FormulaEngineClass } from './formula.ts';
import { shiftRelativeFormula } from './conditional.ts';
import { escSvg, safeSvgColor } from './svg-safety.ts';

/* --------------------------------- Sort ---------------------------------- */

export interface SortKey {
  /** Zero-based column index within the sorted range. */
  column: number;
  order: 'asc' | 'desc';
  customOrder?: string[];
  caseSensitive?: boolean;
  /** Sort by fill colour instead of value. */
  byColor?: boolean;
}

function compareSortValues(a: string, b: string, key: SortKey, getter?: (r: number, c: number) => string): number {
  const av = a ?? '';
  const bv = b ?? '';
  const an = av.trim() !== '' && Number.isFinite(Number(av)) ? Number(av) : null;
  const bn = bv.trim() !== '' && Number.isFinite(Number(bv)) ? Number(bv) : null;
  let cmp = 0;
  if (key.customOrder && key.customOrder.length) {
    const ai = key.customOrder.findIndex((v) => v.toLowerCase() === av.toLowerCase());
    const bi = key.customOrder.findIndex((v) => v.toLowerCase() === bv.toLowerCase());
    const aRank = ai === -1 ? key.customOrder.length : ai;
    const bRank = bi === -1 ? key.customOrder.length : bi;
    cmp = aRank - bRank;
    if (cmp === 0) cmp = av.toLowerCase().localeCompare(bv.toLowerCase());
  } else if (an !== null && bn !== null) {
    cmp = an - bn;
  } else {
    const al = key.caseSensitive ? av : av.toLowerCase();
    const bl = key.caseSensitive ? bv : bv.toLowerCase();
    cmp = al.localeCompare(bl, undefined, { numeric: true });
  }
  void getter;
  return key.order === 'desc' ? -cmp : cmp;
}

/**
 * Sort a range within rows. Returns a new rows array. When `hasHeader` is true
 * the first row of the range stays in place.
 */
export function sortRangeRows(
  rows: string[][],
  range: string,
  keys: SortKey[],
  options: { hasHeader?: boolean } = {},
): string[][] {
  const ref = parseRangeRef(range);
  if (!ref) return rows.map((row) => [...row]);
  const out = rows.map((row) => [...row]);
  const start = ref.r1 + (options.hasHeader ? 1 : 0);
  const indexes: number[] = [];
  for (let r = start; r <= ref.r2; r += 1) indexes.push(r);
  indexes.sort((ra, rb) => {
    for (const key of keys) {
      const c = ref.c1 + key.column;
      const av = getCellRaw({ name: '', rows: out }, ra, c);
      const bv = getCellRaw({ name: '', rows: out }, rb, c);
      // Formula cells sort by their raw text when no computed engine is supplied.
      const cmp = compareSortValues(av, bv, key);
      if (cmp !== 0) return cmp;
    }
    return ra - rb;
  });
  const sortedRows = indexes.map((r) => out[r] || []);
  sortedRows.forEach((row, i) => {
    out[start + i] = row;
  });
  return out;
}

/** Sort a sheet range in place. */
export function sortSheetRange(sheet: SheetData, range: string, keys: SortKey[], options: { hasHeader?: boolean } = {}): void {
  sheet.rows = sortRangeRows(sheet.rows, range, keys, options);
}

/* -------------------------------- Filtering ------------------------------ */

export function parseFilterRange(sheet: SheetData, range?: string): { r1: number; c1: number; r2: number; c2: number } | null {
  const ref = parseRangeRef(range || '');
  if (ref) return ref;
  let maxRow = 0;
  let maxCol = 0;
  for (let r = 0; r < sheet.rows.length; r += 1) {
    const row = sheet.rows[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== '') {
        if (r > maxRow) maxRow = r;
        if (c > maxCol) maxCol = c;
      }
    }
  }
  return { r1: 0, c1: 0, r2: maxRow, c2: maxCol };
}

export interface AutoFilterResult {
  hiddenRows: number[];
  visibleRows: number[];
  filtered: boolean;
}

/**
 * Compute row visibility for an autofilter. Criteria keys are zero-based
 * column offsets inside the filter range. Supports comparison criteria
 * (">10", "=Active"), wildcards, plus "contains:x", "top10:N", "bottom10:N".
 */
export function computeAutoFilter(engine: FormulaEngine, sheetIndex: number, sheet: SheetData): AutoFilterResult {
  const range = sheet.autoFilter?.range;
  const criteria = sheet.autoFilter?.criteria || {};
  const ref = parseFilterRange(sheet, range);
  if (!ref) return { hiddenRows: [], visibleRows: [], filtered: false };
  const dataRows: number[] = [];
  for (let r = ref.r1 + 1; r <= ref.r2; r += 1) dataRows.push(r);
  const activeColumns = Object.entries(criteria).filter(([, value]) => value !== undefined && value !== '');
  if (!activeColumns.length) return { hiddenRows: [], visibleRows: dataRows, filtered: false };
  const hidden = new Set<number>();
  for (const [colKey, criterionRaw] of activeColumns) {
    const relCol = Number(colKey);
    const c = ref.c1 + relCol;
    if (!Number.isFinite(relCol)) continue;
    const criterion = String(criterionRaw).trim();
    if (criterion.startsWith('top10:') || criterion.startsWith('bottom10:')) {
      const wantTop = criterion.startsWith('top10:');
      const count = Math.max(1, Number(criterion.split(':')[1]) || 10);
      const values = dataRows.map((r) => {
        const v = engine.getFormulaValue(sheetIndex, r, c);
        return { r, v: typeof v === 'number' ? v : Number(v) };
      }).filter((item) => Number.isFinite(item.v));
      values.sort((a, b) => (wantTop ? b.v - a.v : a.v - b.v));
      const keep = new Set(values.slice(0, count).map((item) => item.r));
      for (const r of dataRows) if (!keep.has(r)) hidden.add(r);
      continue;
    }
    if (criterion.startsWith('contains:')) {
      const needle = criterion.slice('contains:'.length).toLowerCase();
      for (const r of dataRows) {
        const text = engine.getDisplay(sheetIndex, r, c).toLowerCase();
        if (!text.includes(needle)) hidden.add(r);
      }
      continue;
    }
    if (criterion.startsWith('color:')) {
      const color = criterion.slice('color:'.length).replace('#', '').toUpperCase();
      for (const r of dataRows) {
        const fill = (sheet.cellFormats?.[`${r}:${c}`]?.fill || '').replace('#', '').toUpperCase();
        if (fill !== color) hidden.add(r);
      }
      continue;
    }
    const test = makeCriteria(criterion);
    for (const r of dataRows) {
      const raw = engine.getFormulaValue(sheetIndex, r, c);
      const value = raw instanceof FormulaError ? raw.code : raw;
      if (!test(value)) hidden.add(r);
    }
  }
  return {
    hiddenRows: dataRows.filter((r) => hidden.has(r)),
    visibleRows: dataRows.filter((r) => !hidden.has(r)),
    filtered: true,
  };
}

export interface AdvancedFilterCriteria {
  /** Header names and criteria per row; each row is AND, rows are OR. */
  rows: Record<string, string>[];
}

/** Evaluate advanced filter criteria against data rows (header row supplied separately). */
export function matchesAdvancedFilter(
  row: string[],
  headers: string[],
  criteria: AdvancedFilterCriteria,
): boolean {
  if (!criteria.rows.length) return true;
  return criteria.rows.some((criteriaRow) => {
    for (const [field, pattern] of Object.entries(criteriaRow)) {
      if (!pattern || pattern.trim() === '') continue;
      const col = headers.findIndex((h) => h.toLowerCase() === field.toLowerCase());
      if (col === -1) return false;
      const test = makeCriteria(pattern);
      if (!test(row[col] ?? '')) return false;
    }
    return true;
  });
}

/** Return visible row indexes after applying an advanced filter criteria range. */
export function filterRowsAdvanced(
  rows: string[][],
  headerRow: number,
  criteriaRows: string[][],
  criteriaHeaderRow = 0,
): number[] {
  const headers = rows[headerRow] || [];
  const criteriaHeaders = criteriaRows[criteriaHeaderRow] || [];
  const parsedRows: Record<string, string>[] = [];
  for (let r = criteriaHeaderRow + 1; r < criteriaRows.length; r += 1) {
    const criterionRow = criteriaRows[r];
    const record: Record<string, string> = {};
    let any = false;
    criteriaHeaders.forEach((header, c) => {
      const value = criterionRow[c] ?? '';
      if (value !== '') {
        record[header] = value;
        any = true;
      }
    });
    if (any) parsedRows.push(record);
  }
  const visible: number[] = [];
  for (let r = headerRow + 1; r < rows.length; r += 1) {
    if (matchesAdvancedFilter(rows[r] || [], headers, { rows: parsedRows })) visible.push(r);
  }
  return visible;
}

/* ------------------------------ Data validation -------------------------- */

export interface ValidationResult {
  valid: boolean;
  severity?: 'stop' | 'warning' | 'information';
  title?: string;
  message?: string;
  validationId?: string;
}

function exprValue(sheet: SheetData, engine: FormulaEngine | undefined, sheetIndex: number, expr: string, r: number, c: number): string | number | boolean | null {
  const trimmed = expr.trim();
  if (trimmed === '') return null;
  if (trimmed.startsWith('=')) {
    if (!engine) return null;
    const result = engine.evaluateFormula(trimmed, sheetIndex, r, c);
    if (result instanceof FormulaError) return null;
    if (typeof result === 'number' || typeof result === 'boolean') return result;
    return String(result);
  }
  const n = Number(trimmed);
  if (Number.isFinite(n)) return n;
  if (/^(TRUE|FALSE)$/i.test(trimmed)) return trimmed.toUpperCase() === 'TRUE';
  return trimmed.replace(/^"|"$/g, '');
}

function parseDateSerialStrict(text: string): number | null {
  const clean = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(clean);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month < 1 || month > 12) return null;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day < 1 || day > daysInMonth) return null;
  }
  try {
    const serial = toDateSerialFromValue(clean);
    return Number.isFinite(serial) ? serial : null;
  } catch {
    return null;
  }
}

function parseTimeFraction(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const seconds = Number(m[3] || 0);
  const suffix = (m[4] || '').toLowerCase();
  if (suffix) {
    if (hours < 1 || hours > 12) return null;
    if (hours === 12) hours = 0;
    if (suffix === 'pm') hours += 12;
  }
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return (hours * 3600 + minutes * 60 + seconds) / 86400;
}

function compareOp(operator: string | undefined, value: number, a: number, b: number | null): boolean {
  switch (operator || 'between') {
    case 'between': return b !== null ? value >= Math.min(a, b) && value <= Math.max(a, b) : value === a;
    case 'notBetween': return b !== null ? value < Math.min(a, b) || value > Math.max(a, b) : value !== a;
    case 'equal': return value === a;
    case 'notEqual': return value !== a;
    case 'greaterThan': return value > a;
    case 'lessThan': return value < a;
    case 'greaterThanOrEqual': return value >= a;
    case 'lessThanOrEqual': return value <= a;
    default: return true;
  }
}

function listValuesFor(sheet: SheetData, engine: FormulaEngine | undefined, sheetIndex: number, formula1: string | undefined): string[] {
  if (!formula1) return [];
  const trimmed = formula1.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).split(',').map((v) => v.trim());
  }
  let targetSheet = sheet;
  let rangeText = trimmed;
  const sheetMatch = /^'?((?:[^']|'')+)'?!(.+)$/.exec(trimmed);
  if (sheetMatch) {
    rangeText = sheetMatch[2];
    if (engine) {
      const idx = engine.findSheet(sheetMatch[1].replace(/''/g, "'"));
      if (idx !== null) {
        const ref = parseRangeRef(rangeText);
        if (!ref) return [];
        const values: string[] = [];
        for (let r = ref.r1; r <= ref.r2; r += 1) {
          for (let c = ref.c1; c <= ref.c2; c += 1) {
            const display = engine.getDisplay(idx, r, c);
            if (display !== '') values.push(display);
          }
        }
        return values;
      }
    }
  }
  const ref = parseRangeRef(rangeText);
  if (!ref) {
    // Inline list such as East,West,North (with or without surrounding quotes).
    return rangeText.split(',').map((v) => v.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')).filter((v) => v !== '');
  }
  const values: string[] = [];
  if (engine && targetSheet === sheet) {
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      for (let c = ref.c1; c <= ref.c2; c += 1) {
        const display = engine.getDisplay(sheetIndex, r, c);
        if (display !== '') values.push(display);
      }
    }
    return values;
  }
  for (let r = ref.r1; r <= ref.r2; r += 1) {
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const raw = getCellRaw(targetSheet, r, c);
      if (raw !== '') values.push(raw);
    }
  }
  return values;
}

/** Validate one cell against all data validations covering it. */
export function validateCellValue(
  sheet: SheetData,
  sheetIndex: number,
  r: number,
  c: number,
  value: string,
  engine?: FormulaEngine,
): ValidationResult {
  const validations = sheet.validations || [];
  for (const validation of validations) {
    const ref = parseRangeRef(validation.range);
    if (!ref || r < ref.r1 || r > ref.r2 || c < ref.c1 || c > ref.c2) continue;
    if (value === '' && validation.allowBlank) continue;
    let ok = true;
    let message = 'The value is not valid.';
    const severity = validation.errorStyle || 'stop';
    switch (validation.type) {
      case 'whole': {
        if (value.trim() === '' || !/^[+-]?\d+$/.test(value.trim())) {
          ok = false;
          message = 'Enter a whole number.';
          break;
        }
        const n = Number(value);
        const a = Number(exprValue(sheet, engine, sheetIndex, validation.formula1 || '', r, c));
        const bExpr = validation.formula2 ? Number(exprValue(sheet, engine, sheetIndex, validation.formula2, r, c)) : null;
        ok = Number.isFinite(a) ? compareOp(validation.operator || (validation.formula2 ? 'between' : 'equal'), n, a, Number.isFinite(bExpr as number) ? (bExpr as number) : null) : true;
        if (!ok) message = 'The whole number is outside the allowed range.';
        break;
      }
      case 'decimal': {
        if (value.trim() === '' || !Number.isFinite(Number(value))) {
          ok = false;
          message = 'Enter a number.';
          break;
        }
        const n = Number(value);
        const a = Number(exprValue(sheet, engine, sheetIndex, validation.formula1 || '', r, c));
        const bExpr = validation.formula2 ? Number(exprValue(sheet, engine, sheetIndex, validation.formula2, r, c)) : null;
        ok = Number.isFinite(a) ? compareOp(validation.operator || (validation.formula2 ? 'between' : 'equal'), n, a, Number.isFinite(bExpr as number) ? (bExpr as number) : null) : true;
        if (!ok) message = 'The number is outside the allowed range.';
        break;
      }
      case 'list': {
        const allowed = listValuesFor(sheet, engine, sheetIndex, validation.formula1);
        if (allowed.length) {
          ok = allowed.some((candidate) => candidate.toLowerCase() === value.trim().toLowerCase());
          if (!ok) message = `Choose a value from the list: ${allowed.join(', ')}.`;
        }
        break;
      }
      case 'date':
      case 'time': {
        let serial: number;
        if (validation.type === 'time') {
          const parsedTime = parseTimeFraction(value.trim());
          if (parsedTime !== null) {
            serial = parsedTime;
          } else {
            ok = false;
            message = 'Enter a valid time.';
            break;
          }
        } else {
          const parsedDate = parseDateSerialStrict(value);
          if (parsedDate === null) {
            ok = false;
            message = 'Enter a valid date.';
            break;
          }
          serial = parsedDate;
        }
        const parseBound = (expr: string | undefined): number | null => {
          if (!expr) return null;
          const resolved = exprValue(sheet, engine, sheetIndex, expr, r, c);
          if (resolved === null) return null;
          if (validation.type === 'time') {
            if (typeof resolved === 'number') return resolved - Math.floor(resolved === 1 ? 0 : Math.min(0, Math.floor(resolved)));
            const parsed = parseTimeFraction(String(resolved));
            return parsed;
          }
          if (typeof resolved === 'number') return resolved;
          return parseDateSerialStrict(String(resolved));
        };
        const a = parseBound(validation.formula1);
        const b = parseBound(validation.formula2);
        ok = a !== null ? compareOp(validation.operator || (validation.formula2 ? 'between' : 'equal'), serial, a, b) : true;
        if (!ok) message = validation.type === 'date' ? 'The date is outside the allowed range.' : 'The time is outside the allowed range.';
        break;
      }
      case 'textLength': {
        const len = value.length;
        const a = Number(exprValue(sheet, engine, sheetIndex, validation.formula1 || '', r, c));
        const bExpr = validation.formula2 ? Number(exprValue(sheet, engine, sheetIndex, validation.formula2, r, c)) : null;
        ok = Number.isFinite(a) ? compareOp(validation.operator || (validation.formula2 ? 'between' : 'equal'), len, a, Number.isFinite(bExpr as number) ? (bExpr as number) : null) : true;
        if (!ok) message = 'The text length is outside the allowed range.';
        break;
      }
      case 'custom': {
        if (validation.formula1) {
          if (engine) {
            const oldRaw = getCellRaw(sheet, r, c);
            setCellRaw(sheet, r, c, value);
            try {
              engine.recalc();
              const base = validation.formula1.startsWith('=') ? validation.formula1 : `=${validation.formula1}`;
              const shifted = shiftRelativeFormula(base, r - ref.r1, c - ref.c1);
              const result = engine.evaluateFormula(shifted, sheetIndex, r, c);
              ok = result === true || (typeof result === 'number' && result !== 0);
            } finally {
              setCellRaw(sheet, r, c, oldRaw);
              engine.recalc();
            }
          }
          if (!ok) message = 'The custom validation rule failed.';
        }
        break;
      }
      default:
        break;
    }
    if (!ok) {
      return {
        valid: false,
        severity,
        title: validation.errorTitle || 'Invalid entry',
        message: validation.errorMessage || message,
        validationId: validation.id,
      };
    }
  }
  return { valid: true };
}

/** Return addresses of cells that violate data validation (circle invalid data). */
export function circleInvalidData(workbook: WorkbookData, sheetIndex: number, engine?: FormulaEngine): string[] {
  const sheet = workbook.sheets[sheetIndex];
  if (!sheet) return [];
  const eng = engine || (() => {
    const e = new FormulaEngineClass(workbook);
    e.recalc();
    return e;
  })();
  const invalid: string[] = [];
  for (const validation of sheet.validations || []) {
    const ref = parseRangeRef(validation.range);
    if (!ref) continue;
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      for (let c = ref.c1; c <= ref.c2; c += 1) {
        const raw = getCellRaw(sheet, r, c);
        if (raw === '' && validation.allowBlank) continue;
        // Validate the computed value for formula cells.
        const value = raw.startsWith('=') ? eng.getDisplay(sheetIndex, r, c) : raw;
        const result = validateCellValue(sheet, sheetIndex, r, c, value, eng);
        if (!result.valid) invalid.push(addressOf(r, c));
      }
    }
  }
  return invalid;
}

export function addDataValidation(sheet: SheetData, validation: Omit<DataValidation, 'id'> & { id?: string }): DataValidation {
  const created: DataValidation = { ...validation, id: validation.id || createId('dv') };
  sheet.validations = [...(sheet.validations || []), created];
  return created;
}

export function removeDataValidation(sheet: SheetData, id: string): boolean {
  const before = sheet.validations || [];
  const after = before.filter((v) => v.id !== id);
  sheet.validations = after;
  return after.length !== before.length;
}

/* ------------------------------- Sparklines ------------------------------ */

export function computeSparklineValues(engine: FormulaEngine, sheetIndex: number, range: string): number[] {
  const ref = parseRangeRef(range);
  if (!ref) return [];
  const values: number[] = [];
  for (let r = ref.r1; r <= ref.r2; r += 1) {
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const value = engine.getFormulaValue(sheetIndex, r, c);
      if (typeof value === 'number') values.push(value);
      else if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) values.push(Number(value));
      else if (typeof value === 'boolean') values.push(value ? 1 : 0);
    }
  }
  return values;
}

/** Render a sparkline to an SVG string sized to fit a cell. */
export function renderSparklineSvg(spec: SparklineSpec, values: number[], width = 120, height = 24): string {
  const hex = (v: string | undefined, fallback: string): string => {
    const raw = (v || '').trim();
    const candidate = raw ? (raw.startsWith('#') ? raw : `#${raw}`) : `#${fallback}`;
    return safeSvgColor(candidate, `#${fallback}`);
  };
  const color = hex(spec.color, '2563EB');
  const highColor = hex(spec.highColor, '15803D');
  const lowColor = hex(spec.lowColor, 'B91C1C');
  const negativeColor = hex(spec.negativeColor, 'DC2626');
  const sparkType = ['line', 'column', 'winloss'].includes(spec.type) ? spec.type : 'line';
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="hi-sparkline" data-type="${escSvg(sparkType)}">`];
  if (!values.length) {
    parts.push('</svg>');
    return parts.join('');
  }
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const xFor = (i: number): number => pad + (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const yFor = (v: number): number => pad + h - ((v - min) / range) * h;
  const highIndex = values.indexOf(Math.max(...values));
  const lowIndex = values.indexOf(Math.min(...values));
  if (spec.showAxis) parts.push(`<line x1="${pad}" y1="${height / 2}" x2="${pad + w}" y2="${height / 2}" stroke="#9ca3af" stroke-width="0.5"/>`);

  if (spec.type === 'line') {
    const points = values.map((v, i) => `${xFor(i).toFixed(2)},${yFor(v).toFixed(2)}`).join(' ');
    parts.push(`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/>`);
  } else {
    const slot = w / values.length;
    const barW = Math.max(1, slot * 0.72);
    const zeroY = spec.type === 'winloss' ? pad + h / 2 : pad + h;
    values.forEach((v, i) => {
      const x = pad + i * slot + (slot - barW) / 2;
      let y: number;
      let barHeight: number;
      if (spec.type === 'winloss') {
        const up = v >= 0;
        barHeight = (Math.abs(v) / (max === min ? Math.max(1, Math.abs(max)) : Math.max(Math.abs(min), Math.abs(max)))) * (h / 2);
        y = up ? zeroY - barHeight : zeroY;
        parts.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${Math.max(1, barHeight).toFixed(2)}" fill="${up ? color : negativeColor}"/>`);
      } else {
        const top = yFor(Math.max(0, v));
        const bottom = yFor(Math.min(0, v));
        barHeight = Math.max(1, bottom - top);
        parts.push(`<rect x="${x.toFixed(2)}" y="${top.toFixed(2)}" width="${barW.toFixed(2)}" height="${barHeight.toFixed(2)}" fill="${v < 0 ? negativeColor : color}"/>`);
      }
    });
  }

  const markers = spec.markers || {};
  if (markers.high) parts.push(`<circle data-marker="high" cx="${xFor(highIndex).toFixed(2)}" cy="${yFor(values[highIndex]).toFixed(2)}" r="2" fill="${highColor}"/>`);
  if (markers.low) parts.push(`<circle data-marker="low" cx="${xFor(lowIndex).toFixed(2)}" cy="${yFor(values[lowIndex]).toFixed(2)}" r="2" fill="${lowColor}"/>`);
  if (markers.first) parts.push(`<circle data-marker="first" cx="${xFor(0).toFixed(2)}" cy="${yFor(values[0]).toFixed(2)}" r="2" fill="${color}"/>`);
  if (markers.last) parts.push(`<circle data-marker="last" cx="${xFor(values.length - 1).toFixed(2)}" cy="${yFor(values[values.length - 1]).toFixed(2)}" r="2" fill="${color}"/>`);
  if (markers.negative) values.forEach((v, i) => {
    if (v < 0) parts.push(`<circle data-marker="negative" cx="${xFor(i).toFixed(2)}" cy="${yFor(v).toFixed(2)}" r="1.5" fill="${negativeColor}"/>`);
  });
  parts.push('</svg>');
  return parts.join('');
}

export function addSparkline(sheet: SheetData, spec: Omit<SparklineSpec, 'id'> & { id?: string }): SparklineSpec {
  const created: SparklineSpec = { ...spec, id: spec.id || createId('spark') };
  sheet.sparklines = [...(sheet.sparklines || []), created];
  return created;
}

export function removeSparkline(sheet: SheetData, id: string): boolean {
  const before = sheet.sparklines || [];
  const after = before.filter((s) => s.id !== id);
  sheet.sparklines = after;
  return after.length !== before.length;
}

/**
 * Validate and coerce a value for a typed table column. Returns the coerced value
 * or throws an Error describing the problem.
 */
export function coerceTypedValue(value: unknown, type: string, columnName: string, required = false): unknown {
  if (value === null || value === undefined || value === '') {
    if (required) throw new Error(`Column "${columnName}" is required`);
    return '';
  }
  switch (type) {
    case 'integer': {
      const n = Number(value);
      if (!Number.isInteger(n)) throw new Error(`Column "${columnName}" expects an integer`);
      return n;
    }
    case 'decimal': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error(`Column "${columnName}" expects a number`);
      return n;
    }
    case 'boolean':
      return value === true || value === 'TRUE' || value === 'true' || value === 1 || value === '1';
    case 'date':
    case 'datetime': {
      const text = String(value).trim();
      if (Number.isNaN(new Date(text).getTime()) && !/^\d{4}-\d{2}-\d{2}/.test(text)) throw new Error(`Column "${columnName}" expects a date (YYYY-MM-DD)`);
      return text;
    }
    default:
      return String(value);
  }
}

/** Ensure the workbook does not contain an invalid borrowed state; helper for UI. */
export function snapshotForUndo(workbook: WorkbookData): WorkbookData {
  return cloneWorkbook(workbook);
}

export { setCellRaw };
