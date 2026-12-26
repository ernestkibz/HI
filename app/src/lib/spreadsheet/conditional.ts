/** HI-owned conditional formatting engine (OF-13). */
import { FormulaError } from './formula-types.ts';
import { makeCriteria } from './formula-types.ts';
import type { FormulaEngine } from './formula.ts';
import type { ConditionalFormatRule, SheetData } from './model.ts';
import { addressOf, columnIndex, parseRangeRef } from './model.ts';

/**
 * Shift relative A1 references in a conditional-formatting formula by a row/column
 * delta. Rules are written relative to the top-left cell of their applied range,
 * so each cell evaluates a shifted copy of the formula.
 */
export function shiftRelativeFormula(formula: string, rowDelta: number, colDelta: number): string {
  if ((!rowDelta && !colDelta) || !formula) return formula;
  const refAt = /^((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_$(])/;
  let out = '';
  let i = 0;
  let inString = false;
  while (i < formula.length) {
    const ch = formula[i];
    if (ch === '"') {
      inString = !inString;
      out += ch;
      i += 1;
      continue;
    }
    if (inString) {
      out += ch;
      i += 1;
      continue;
    }
    const prev = i > 0 ? formula[i - 1] : '';
    const boundaryOk = !prev || !/[A-Za-z0-9_$.]/.test(prev);
    if (boundaryOk && /[A-Za-z_$']/.test(ch)) {
      const m = refAt.exec(formula.slice(i));
      if (m) {
        const prefix = m[1] || '';
        const colAbs = m[2] === '$';
        const col = columnIndex(m[3]);
        const rowAbs = m[4] === '$';
        const rowNum = Number(m[5]);
        const nextCol = colAbs ? col : col + colDelta;
        const nextRow = rowAbs ? rowNum : rowNum + rowDelta;
        if (col >= 0 && nextCol >= 0 && nextRow >= 1) {
          const letters = addressOf(0, nextCol).replace(/\d+/g, '');
          out += `${prefix}${colAbs ? '$' : ''}${letters}${rowAbs ? '$' : ''}${nextRow}`;
        } else {
          out += m[0];
        }
        i += m[0].length;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

export interface ConditionalStyle {
  fill?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  dataBar?: { percent: number; color: string; gradient?: boolean; showValue?: boolean };
  colorScaleFill?: string;
  icon?: { set: string; index: number; symbol: string; total: number };
}

export interface ConditionalResult {
  style: ConditionalStyle;
  matchedRules: string[];
}

const ICON_SETS: Record<string, string[][]> = {
  '3TrafficLights': [['🔴', '🟡', '🟢']],
  '3Arrows': [['▼', '▶', '▲']],
  '3Symbols': [['✖', '!', '✔']],
  '4Rating': [['★☆☆☆', '★★☆☆', '★★★☆', '★★★★']],
  '5Rating': [['★☆☆☆☆', '★★☆☆☆', '★★★☆☆', '★★★★☆', '★★★★★']],
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.slice(-6);
  const num = parseInt(full || 'FFFFFF', 16);
  if (!Number.isFinite(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function interpolateColor(c1: string, c2: string, t: number): string {
  const a = hexToRgb(c1);
  const b = hexToRgb(c2);
  const clamped = Math.max(0, Math.min(1, t));
  return rgbToHex(a[0] + (b[0] - a[0]) * clamped, a[1] + (b[1] - a[1]) * clamped, a[2] + (b[2] - a[2]) * clamped);
}

export function colorScaleAt(colors: string[], t: number): string {
  if (colors.length === 0) return 'FFFFFF';
  if (colors.length === 1) return colors[0];
  if (colors.length === 2) return interpolateColor(colors[0], colors[1], t);
  if (t <= 0.5) return interpolateColor(colors[0], colors[1], t * 2);
  return interpolateColor(colors[1], colors[2], (t - 0.5) * 2);
}

function numericValue(engine: FormulaEngine, sheet: number, r: number, c: number): number | null {
  const value = engine.getFormulaValue(sheet, r, c);
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof FormulaError) return null;
  return null;
}

function textValue(engine: FormulaEngine, sheet: number, r: number, c: number): string {
  const value = engine.getFormulaValue(sheet, r, c);
  if (value instanceof FormulaError) return value.code;
  return String(value);
}

function resolveRuleNumber(engine: FormulaEngine, sheet: number, rule: ConditionalFormatRule, raw: string | undefined, r: number, c: number): number | null {
  if (raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (Number.isFinite(num)) return num;
  if (raw.startsWith('=')) {
    const result = engine.evaluateFormula(raw, sheet, r, c);
    if (typeof result === 'number') return result;
    if (typeof result === 'string' && Number.isFinite(Number(result))) return Number(result);
  }
  return null;
}

interface RangeCache {
  values: string[];
  numbers: number[];
  counts: Map<string, number>;
  average: number;
  sortedNumbers: number[];
}

function rangeStats(engine: FormulaEngine, sheet: number, range: string): RangeCache {
  const ref = parseRangeRef(range);
  const values: string[] = [];
  const numbers: number[] = [];
  const counts = new Map<string, number>();
  if (ref) {
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      for (let c = ref.c1; c <= ref.c2; c += 1) {
        const text = textValue(engine, sheet, r, c);
        values.push(text);
        counts.set(text.toLowerCase(), (counts.get(text.toLowerCase()) ?? 0) + 1);
        const n = numericValue(engine, sheet, r, c);
        if (n !== null) numbers.push(n);
      }
    }
  }
  const sortedNumbers = [...numbers].sort((a, b) => a - b);
  const average = numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : 0;
  return { values, numbers, counts, average, sortedNumbers };
}

function compareNumeric(op: string, value: number, a: number, b?: number | null): boolean {
  switch (op) {
    case 'greaterThan': return value > a;
    case 'lessThan': return value < a;
    case 'equalTo': return value === a;
    case 'notEqual': return value !== a;
    case 'between': return b !== null && b !== undefined ? value >= Math.min(a, b) && value <= Math.max(a, b) : false;
    default: return false;
  }
}

/**
 * Evaluate all conditional formatting rules for a sheet.
 * Returns a map keyed by "row:col" with the final computed style.
 */
export function evaluateConditionalFormatting(
  engine: FormulaEngine,
  sheetIndex: number,
  sheet: SheetData,
): Record<string, ConditionalResult> {
  const out: Record<string, ConditionalResult> = {};
  const rules = [...(sheet.conditionalFormats || [])].sort((a, b) => a.priority - b.priority);
  if (!rules.length) return out;
  const statsCache = new Map<string, RangeCache>();
  const statsFor = (range: string): RangeCache => {
    if (!statsCache.has(range)) statsCache.set(range, rangeStats(engine, sheetIndex, range));
    return statsCache.get(range)!;
  };
  for (const rule of rules) {
    const ref = parseRangeRef(rule.range);
    if (!ref) continue;
    const stats = statsFor(rule.range);
    // Precompute top/bottom thresholds.
    let threshold: number | null = null;
    if (rule.type === 'top10' || rule.type === 'bottom10') {
      const n = Math.max(1, Math.floor(rule.topN ?? 10));
      if (rule.type === 'top10') threshold = stats.sortedNumbers[Math.max(0, stats.sortedNumbers.length - n)] ?? null;
      else threshold = stats.sortedNumbers[Math.min(stats.sortedNumbers.length - 1, n - 1)] ?? null;
    }
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      for (let c = ref.c1; c <= ref.c2; c += 1) {
        const key = `${r}:${c}`;
        const existing = out[key] || { style: {}, matchedRules: [] };
        if (existing.matchedRules.some((id) => {
          const prior = rules.find((x) => x.id === id);
          return prior?.stopIfTrue;
        })) continue;
        const num = numericValue(engine, sheetIndex, r, c);
        const text = textValue(engine, sheetIndex, r, c);
        const style: ConditionalStyle = {};
        const baseStyle = { ...(rule.style || {}) };
        if (baseStyle.fill) style.fill = baseStyle.fill;
        if (baseStyle.color) style.color = baseStyle.color;
        if (baseStyle.bold) style.bold = true;
        if (baseStyle.italic) style.italic = true;
        if (rule.textColor) style.color = rule.textColor;
        if (rule.fill) style.fill = rule.fill;
        if (rule.color && !['dataBar', 'colorScale', 'iconSet'].includes(rule.type)) style.fill = rule.color;

        let matched = false;
        switch (rule.type) {
          case 'greaterThan':
          case 'lessThan':
          case 'equalTo':
          case 'notEqual':
          case 'between': {
            if (num === null) break;
            const a = resolveRuleNumber(engine, sheetIndex, rule, rule.value1, r, c);
            const b = resolveRuleNumber(engine, sheetIndex, rule, rule.value2, r, c);
            if (a === null) break;
            matched = compareNumeric(rule.type, num, a, b);
            break;
          }
          case 'textContains': {
            const needle = (rule.text ?? rule.value1 ?? '').toLowerCase();
            matched = needle !== '' && text.toLowerCase().includes(needle);
            break;
          }
          case 'duplicate':
            matched = stats.counts.get(text.toLowerCase())! > 1 && text !== '';
            break;
          case 'unique':
            matched = stats.counts.get(text.toLowerCase())! === 1 && text !== '';
            break;
          case 'top10':
            matched = num !== null && threshold !== null && num >= threshold;
            break;
          case 'bottom10':
            matched = num !== null && threshold !== null && num <= threshold;
            break;
          case 'aboveAverage':
            matched = num !== null && num > stats.average;
            break;
          case 'belowAverage':
            matched = num !== null && num < stats.average;
            break;
          case 'formula': {
            if (rule.value1) {
              const base = rule.value1.startsWith('=') ? rule.value1 : `=${rule.value1}`;
              const shifted = shiftRelativeFormula(base, r - ref.r1, c - ref.c1);
              const result = engine.evaluateFormula(shifted, sheetIndex, r, c);
              matched = result === true || (typeof result === 'number' && result !== 0);
            }
            break;
          }
          case 'dataBar': {
            if (num === null) break;
            const min = stats.sortedNumbers[0] ?? 0;
            const max = stats.sortedNumbers[stats.sortedNumbers.length - 1] ?? 1;
            const percent = max === min ? 1 : (num - min) / (max - min);
            style.dataBar = {
              percent: Math.max(0, Math.min(1, percent)),
              color: rule.dataBar?.color || rule.color || '638EC6',
              gradient: rule.dataBar?.gradient ?? true,
              showValue: rule.dataBar?.showValue ?? true,
            };
            matched = true;
            break;
          }
          case 'colorScale': {
            if (num === null) break;
            const min = stats.sortedNumbers[0] ?? 0;
            const max = stats.sortedNumbers[stats.sortedNumbers.length - 1] ?? 1;
            const t = max === min ? 0.5 : (num - min) / (max - min);
            style.colorScaleFill = colorScaleAt(rule.colorScale?.colors || ['F8696B', 'FFEB84', '63BE7B'], t);
            matched = true;
            break;
          }
          case 'iconSet': {
            if (num === null) break;
            const set = rule.iconSet?.set || '3TrafficLights';
            const table = ICON_SETS[set] || ICON_SETS['3TrafficLights'];
            const symbols = table[0];
            const min = stats.sortedNumbers[0] ?? 0;
            const max = stats.sortedNumbers[stats.sortedNumbers.length - 1] ?? 1;
            const t = max === min ? 0.5 : (num - min) / (max - min);
            const index = Math.min(symbols.length - 1, Math.floor(t * symbols.length));
            style.icon = { set, index, symbol: symbols[index], total: symbols.length };
            matched = true;
            break;
          }
          default:
            break;
        }
        if (!matched) continue;
        const mergedStyle: ConditionalStyle = { ...existing.style, ...style };
        out[key] = { style: mergedStyle, matchedRules: [...existing.matchedRules, rule.id] };
        void makeCriteria;
      }
    }
  }
  return out;
}

export function addConditionalRule(sheet: SheetData, rule: Omit<ConditionalFormatRule, 'id' | 'priority'> & { id?: string; priority?: number }): ConditionalFormatRule {
  const rules = sheet.conditionalFormats || [];
  const created: ConditionalFormatRule = {
    ...rule,
    id: rule.id || `cf-${Date.now().toString(36)}-${rules.length + 1}`,
    priority: rule.priority ?? rules.length,
  };
  sheet.conditionalFormats = [...rules, created].map((r, i) => ({ ...r, priority: i }));
  return created;
}

export function removeConditionalRule(sheet: SheetData, ruleId: string): boolean {
  const rules = sheet.conditionalFormats || [];
  const next = rules.filter((r) => r.id !== ruleId);
  if (next.length === rules.length) return false;
  sheet.conditionalFormats = next.map((r, i) => ({ ...r, priority: i + 1 }));
  return true;
}

export function reorderConditionalRules(sheet: SheetData, idsInOrder: string[]): string[] {
  const rules = sheet.conditionalFormats || [];
  const byId = new Map(rules.map((r) => [r.id, r]));
  const ordered: ConditionalFormatRule[] = [];
  for (const id of idsInOrder) {
    const rule = byId.get(id);
    if (rule) {
      ordered.push(rule);
      byId.delete(id);
    }
  }
  ordered.push(...byId.values());
  sheet.conditionalFormats = ordered.map((r, i) => ({ ...r, priority: i + 1 }));
  return ordered.map((r) => r.id);
}
