/**
 * HI-owned relational data engine (OF-27..OF-29).
 * Typed tables, HI expression formulas (no Python execution), lookup formulas,
 * saved views, forms, reports and per-table access rules.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { parseCSV, toCSV } from '../csv.ts';
import { createId } from './model.ts';

export type RelationalColumnType =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'choice'
  | 'choiceList'
  | 'reference'
  | 'attachment'
  | 'formula';

export interface RelationalColumn {
  id: string;
  name: string;
  type: RelationalColumnType;
  required?: boolean;
  defaultValue?: unknown;
  description?: string;
  choices?: string[];
  referenceTableId?: string;
  formula?: string;
}

export interface RelationalRow {
  id: string;
  [key: string]: unknown;
}

export type AccessLevel = 'read-write' | 'read-only' | 'no-access';

export interface AccessRule {
  role: string;
  level: AccessLevel;
}

export interface ViewSpec {
  id: string;
  name: string;
  type: 'grid' | 'card' | 'gallery' | 'link';
  filter?: string;
  visibleColumns?: string[];
  linkColumnId?: string;
  linkRowId?: string;
}

export interface FormVisibility {
  columnId: string;
  operator: 'equals' | 'notEquals' | 'contains' | 'gt' | 'lt' | 'gte' | 'lte' | 'empty' | 'notEmpty';
  value?: string;
}

export interface FormField {
  columnId: string;
  label?: string;
  helpText?: string;
  required?: boolean;
  visibleWhen?: FormVisibility;
}

export interface FormSpec {
  id: string;
  name: string;
  fields: FormField[];
}

export type ReportWidget =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'metric'; label: string; columnId: string; aggregate: 'count' | 'sum' | 'average' | 'min' | 'max' }
  | { id: string; type: 'summary'; label?: string; groupBy: string; valueColumn?: string; aggregate: 'count' | 'sum' | 'average' | 'min' | 'max' }
  | { id: string; type: 'chart'; label?: string; groupBy: string; valueColumn?: string; aggregate: 'count' | 'sum' | 'average' | 'min' | 'max' };

export interface ReportSpec {
  id: string;
  name: string;
  widgets: ReportWidget[];
}

export interface RelationalTable {
  id: string;
  name: string;
  columns: RelationalColumn[];
  rows: RelationalRow[];
  displayFieldId?: string;
  accessRules: AccessRule[];
  views: ViewSpec[];
  forms: FormSpec[];
  reports: ReportSpec[];
}

export interface RelationalDb {
  version: 1;
  tables: RelationalTable[];
  undoStack?: string[];
  redoStack?: string[];
}

export class PermissionDeniedError extends Error {
  code = 'permission-denied';
  role: string;
  action: string;
  table: string;
  constructor(table: string, role: string, action: string) {
    super(`Permission denied: role "${role}" cannot ${action} table "${table}"`);
    this.name = 'PermissionDeniedError';
    this.table = table;
    this.role = role;
    this.action = action;
  }
}

export class RelationalValidationError extends Error {
  code = 'validation-failed';
}

/* ----------------------------- Expression core ---------------------------- */

interface ExprContext {
  row: Record<string, unknown>;
  db: RelationalDb;
  table: RelationalTable | null;
  outerRow?: Record<string, unknown>;
  depth: number;
}

type ExprNode =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'null' }
  | { type: 'column'; name: string }
  | { type: 'unary'; op: string; arg: ExprNode }
  | { type: 'binary'; op: string; left: ExprNode; right: ExprNode }
  | { type: 'call'; name: string; args: ExprNode[] };

type ExprValue = number | string | boolean | null | ExprValue[];

class ExpressionParser {
  private src: string;
  private pos = 0;
  constructor(src: string) {
    this.src = src;
  }
  parse(): ExprNode {
    this.skip();
    const node = this.parseComparison();
    this.skip();
    if (this.pos < this.src.length) throw new Error(`Unexpected token at ${this.pos}: ${this.src.slice(this.pos, this.pos + 10)}`);
    return node;
  }
  private skip(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos += 1;
  }
  private peek(): string {
    return this.src[this.pos] ?? '';
  }
  private parseComparison(): ExprNode {
    let left = this.parseConcat();
    for (;;) {
      this.skip();
      const two = this.src.slice(this.pos, this.pos + 2);
      let op = '';
      if (['==', '!=', '<>', '<=', '>='].includes(two)) op = two;
      else if (this.peek() === '=' || this.peek() === '<' || this.peek() === '>') op = this.peek();
      if (!op) break;
      this.pos += op.length;
      left = { type: 'binary', op, left, right: this.parseConcat() };
    }
    return left;
  }
  private parseConcat(): ExprNode {
    let left = this.parseAdd();
    for (;;) {
      this.skip();
      if (this.peek() === '&') {
        this.pos += 1;
        left = { type: 'binary', op: '&', left, right: this.parseAdd() };
      } else break;
    }
    return left;
  }
  private parseAdd(): ExprNode {
    let left = this.parseMul();
    for (;;) {
      this.skip();
      const ch = this.peek();
      if (ch === '+' || ch === '-') {
        this.pos += 1;
        left = { type: 'binary', op: ch, left, right: this.parseMul() };
      } else break;
    }
    return left;
  }
  private parseMul(): ExprNode {
    let left = this.parseUnary();
    for (;;) {
      this.skip();
      const ch = this.peek();
      if (ch === '*' || ch === '/' || ch === '%') {
        this.pos += 1;
        left = { type: 'binary', op: ch, left, right: this.parseUnary() };
      } else break;
    }
    return left;
  }
  private parseUnary(): ExprNode {
    this.skip();
    if (this.peek() === '-') {
      this.pos += 1;
      return { type: 'unary', op: '-', arg: this.parseUnary() };
    }
    if (this.peek() === '+') {
      this.pos += 1;
      return this.parseUnary();
    }
    if (this.peek() === '!') {
      this.pos += 1;
      return { type: 'unary', op: '!', arg: this.parseUnary() };
    }
    return this.parsePrimary();
  }
  private parsePrimary(): ExprNode {
    this.skip();
    const ch = this.peek();
    if (ch === '(') {
      this.pos += 1;
      const node = this.parseComparison();
      this.skip();
      if (this.peek() !== ')') throw new Error('Expected )');
      this.pos += 1;
      return node;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      this.pos += 1;
      let text = '';
      while (this.pos < this.src.length) {
        const current = this.src[this.pos];
        if (current === '\\' && this.pos + 1 < this.src.length) {
          text += this.src[this.pos + 1];
          this.pos += 2;
          continue;
        }
        if (current === quote) {
          if (this.src[this.pos + 1] === quote) {
            text += quote;
            this.pos += 2;
            continue;
          }
          this.pos += 1;
          return { type: 'string', value: text };
        }
        text += current;
        this.pos += 1;
      }
      throw new Error('Unterminated string');
    }
    if (ch === '$') {
      this.pos += 1;
      if (this.peek() === '[') {
        this.pos += 1;
        let name = '';
        while (this.pos < this.src.length && this.src[this.pos] !== ']') name += this.src[this.pos++];
        if (this.peek() !== ']') throw new Error('Expected ]');
        this.pos += 1;
        return { type: 'column', name };
      }
      const match = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(this.src.slice(this.pos));
      if (!match) throw new Error('Expected column name after $');
      this.pos += match[0].length;
      return { type: 'column', name: match[0] };
    }
    if (/[0-9.]/.test(ch)) {
      const match = /^(?:\d+\.?\d*|\.\d+)/.exec(this.src.slice(this.pos));
      if (!match) throw new Error('Invalid number');
      this.pos += match[0].length;
      return { type: 'number', value: Number(match[0]) };
    }
    const ident = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.src.slice(this.pos));
    if (ident) {
      this.pos += ident[0].length;
      this.skip();
      if (this.peek() === '(') {
        this.pos += 1;
        const args: ExprNode[] = [];
        this.skip();
        if (this.peek() !== ')') {
          for (;;) {
            args.push(this.parseComparison());
            this.skip();
            if (this.peek() === ',') {
              this.pos += 1;
              continue;
            }
            break;
          }
        }
        if (this.peek() !== ')') throw new Error('Expected )');
        this.pos += 1;
        return { type: 'call', name: ident[0].toUpperCase(), args };
      }
      const upper = ident[0].toUpperCase();
      if (upper === 'TRUE') return { type: 'boolean', value: true };
      if (upper === 'FALSE') return { type: 'boolean', value: false };
      if (upper === 'NULL' || upper === 'NONE') return { type: 'null' };
      return { type: 'column', name: ident[0] };
    }
    throw new Error(`Unexpected character at ${this.pos}: ${ch}`);
  }
}

function isArrayValue(value: ExprValue): value is ExprValue[] {
  return Array.isArray(value);
}

function valueText(value: ExprValue): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(valueText).join(', ');
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(12)));
  return String(value);
}

function valueNumber(value: ExprValue): number {
  if (Array.isArray(value)) return valueNumber(value[0] ?? null);
  if (value === null || value === '') return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function valueBool(value: ExprValue): boolean {
  if (Array.isArray(value)) return value.some(valueBool);
  if (value === null || value === undefined) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const lower = value.trim().toLowerCase();
  if (lower === '' || lower === 'false' || lower === '0') return false;
  return true;
}

function lookupRowValue(row: Record<string, unknown>, name: string): ExprValue {
  const needle = name.toLowerCase();
  if (needle.startsWith('rec.')) return null;
  for (const key of Object.keys(row)) {
    if (key.toLowerCase() === needle) {
      const value = row[key];
      if (value === null || value === undefined) return null;
      if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' || Array.isArray(value)) return value as ExprValue;
      return String(value);
    }
  }
  return null;
}

function looseEqual(a: ExprValue, b: ExprValue): boolean {
  if (a === null || a === undefined) return b === null || b === undefined || b === '';
  if (b === null || b === undefined) return a === '' || a === null;
  if (Array.isArray(a)) return a.some((item) => looseEqual(item, b));
  if (Array.isArray(b)) return b.some((item) => looseEqual(a, item));
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (typeof a === 'string' && typeof b === 'number') return a !== '' && Number(a) === b;
  if (typeof b === 'string' && typeof a === 'number') return b !== '' && Number(b) === a;
  if (typeof a === 'boolean' || typeof b === 'boolean') return valueBool(a) === valueBool(b);
  return String(a).toLowerCase() === String(b).toLowerCase();
}

function compareValues(a: ExprValue, b: ExprValue): number {
  const an = typeof a === 'number' || (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a))) ? Number(a) : null;
  const bn = typeof b === 'number' || (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b))) ? Number(b) : null;
  if (an !== null && bn !== null && typeof a !== 'boolean' && typeof b !== 'boolean') return an - bn;
  const as = valueText(a).toLowerCase();
  const bs = valueText(b).toLowerCase();
  return as < bs ? -1 : as > bs ? 1 : 0;
}

function findTable(db: RelationalDb, ref: string): RelationalTable | null {
  const needle = ref.trim().toLowerCase();
  return db.tables.find((t) => t.id.toLowerCase() === needle || t.name.toLowerCase() === needle) ?? null;
}

function evalNode(node: ExprNode, ctx: ExprContext): ExprValue {
  switch (node.type) {
    case 'number':
    case 'string':
    case 'boolean':
      return node.value;
    case 'null':
      return null;
    case 'column': {
      if (node.name.toLowerCase().startsWith('rec.')) {
        const key = node.name.slice(4);
        return ctx.outerRow ? lookupRowValue(ctx.outerRow, key) : null;
      }
      return lookupRowValue(ctx.row, node.name);
    }
    case 'unary': {
      const value = evalNode(node.arg, ctx);
      if (node.op === '-') return -valueNumber(value);
      if (node.op === '!') return !valueBool(value);
      return value;
    }
    case 'binary': {
      const left = evalNode(node.left, ctx);
      const right = evalNode(node.right, ctx);
      switch (node.op) {
        case '=':
        case '==':
          return looseEqual(left, right);
        case '!=':
        case '<>':
          return !looseEqual(left, right);
        case '<':
          return compareValues(left, right) < 0;
        case '<=':
          return compareValues(left, right) <= 0;
        case '>':
          return compareValues(left, right) > 0;
        case '>=':
          return compareValues(left, right) >= 0;
        case '&':
          return valueText(left) + valueText(right);
        case '+':
          if (typeof left === 'string' || typeof right === 'string') return valueText(left) + valueText(right);
          return valueNumber(left) + valueNumber(right);
        case '-':
          return valueNumber(left) - valueNumber(right);
        case '*':
          return valueNumber(left) * valueNumber(right);
        case '/': {
          const divisor = valueNumber(right);
          if (divisor === 0) throw new Error('#DIV/0!');
          return valueNumber(left) / divisor;
        }
        case '%': {
          const divisor = valueNumber(right);
          if (divisor === 0) throw new Error('#DIV/0!');
          return valueNumber(left) % divisor;
        }
        default:
          throw new Error(`Unknown operator ${node.op}`);
      }
    }
    case 'call':
      return evalCall(node.name, node.args, ctx);
    default:
      return null;
  }
}

function flattenArgs(values: ExprValue[]): ExprValue[] {
  const out: ExprValue[] = [];
  for (const v of values) {
    if (Array.isArray(v)) out.push(...v);
    else out.push(v);
  }
  return out;
}

function evalCall(name: string, argNodes: ExprNode[], ctx: ExprContext): ExprValue {
  // Lazy functions first.
  if (name === 'IF') {
    const cond = argNodes[0] ? valueBool(evalNode(argNodes[0], ctx)) : false;
    if (cond) return argNodes[1] ? evalNode(argNodes[1], ctx) : null;
    return argNodes[2] ? evalNode(argNodes[2], ctx) : null;
  }
  if (name === 'IFERROR') {
    try {
      return argNodes[0] ? evalNode(argNodes[0], ctx) : null;
    } catch {
      return argNodes[1] ? evalNode(argNodes[1], ctx) : null;
    }
  }
  if (name === 'COALESCE') {
    for (const arg of argNodes) {
      const v = evalNode(arg, ctx);
      if (v !== null && v !== '') return v;
    }
    return null;
  }
  if (name === 'AND') {
    return argNodes.every((arg) => valueBool(evalNode(arg, ctx)));
  }
  if (name === 'OR') {
    return argNodes.some((arg) => valueBool(evalNode(arg, ctx)));
  }
  if (name === 'FIND') {
    const first = argNodes[0] ? valueText(evalNode(argNodes[0], ctx)) : '';
    const firstStatic = argNodes[0] && argNodes[0].type === 'column' ? argNodes[0].name : first;
    const target = findTable(ctx.db, firstStatic) || findTable(ctx.db, first);
    if (target && argNodes.length >= 2) {
      if (ctx.depth > 12) return null;
      const targetRows = effectiveRowsInternal(ctx.db, target, ctx.depth + 1);
      const outerAliased = ctx.table ? aliasRow(ctx.row, ctx.table) : ctx.row;
      for (const row of targetRows) {
        const merged: Record<string, unknown> = { ...outerAliased, ...aliasRow(row, target) };
        const cond = valueBool(evalNode(argNodes[1], { ...ctx, row: merged, table: target, outerRow: ctx.row, depth: ctx.depth + 1 }));
        if (!cond) continue;
        const fieldNode = argNodes[2];
        if (fieldNode) {
          const field = fieldNode.type === 'column' ? fieldNode.name : valueText(evalNode(fieldNode, ctx));
          const hit = target.columns.find((c) => c.id === field || c.name.toLowerCase() === field.toLowerCase());
          if (!hit) return null;
          return (extractField(row, hit) ?? null) as ExprValue;
        }
        return rowDisplayValue(ctx.db, target, row);
      }
      return null;
    }
    // Text FIND(needle, haystack[, start]).
    const haystack = argNodes[1] ? valueText(evalNode(argNodes[1], ctx)) : '';
    const start = argNodes[2] ? Math.max(1, Math.floor(valueNumber(evalNode(argNodes[2], ctx)))) : 1;
    const pos = haystack.indexOf(first, start - 1);
    return pos === -1 ? 0 : pos + 1;
  }
  if (name === 'LIST') {
    const first = argNodes[0] ? valueText(evalNode(argNodes[0], ctx)) : '';
    const firstStatic = argNodes[0] && argNodes[0].type === 'column' ? argNodes[0].name : first;
    const target = findTable(ctx.db, firstStatic) || findTable(ctx.db, first);
    if (!target) throw new Error(`Unknown table in LIST: ${firstStatic || first}`);
    if (ctx.depth > 12) return [];
    const fieldName = argNodes[2] ? (argNodes[2].type === 'column' ? argNodes[2].name : valueText(evalNode(argNodes[2], ctx))) : '';
    const fieldColumn = fieldName ? target.columns.find((c) => c.id === fieldName || c.name.toLowerCase() === fieldName.toLowerCase()) : undefined;
    const targetRows = effectiveRowsInternal(ctx.db, target, ctx.depth + 1);
    const out: ExprValue[] = [];
    const outerAliased = ctx.table ? aliasRow(ctx.row, ctx.table) : ctx.row;
    for (const row of targetRows) {
      const merged: Record<string, unknown> = { ...outerAliased, ...aliasRow(row, target) };
      const cond = argNodes[1] ? valueBool(evalNode(argNodes[1], { ...ctx, row: merged, table: target, outerRow: ctx.row, depth: ctx.depth + 1 })) : true;
      if (!cond) continue;
      if (fieldColumn) out.push(extractField(row, fieldColumn) as ExprValue);
      else out.push(rowDisplayValue(ctx.db, target, row));
    }
    return out;
  }

  const args = argNodes.map((arg) => evalNode(arg, ctx));
  switch (name) {
    case 'CONCAT':
    case 'CONCATENATE':
      return flattenArgs(args).map(valueText).join('');
    case 'LEFT':
      return valueText(args[0] ?? null).slice(0, Math.max(0, Math.floor(valueNumber(args[1] ?? 1))));
    case 'RIGHT': {
      const text = valueText(args[0] ?? null);
      const n = Math.max(0, Math.floor(valueNumber(args[1] ?? 1)));
      return n === 0 ? '' : text.slice(Math.max(0, text.length - n));
    }
    case 'MID': {
      const text = valueText(args[0] ?? null);
      const start = Math.max(0, Math.floor(valueNumber(args[1] ?? 1)) - 1);
      const len = Math.max(0, Math.floor(valueNumber(args[2] ?? 0)));
      return text.slice(start, start + len);
    }
    case 'LEN':
      return valueText(args[0] ?? null).length;
    case 'UPPER':
      return valueText(args[0] ?? null).toUpperCase();
    case 'LOWER':
      return valueText(args[0] ?? null).toLowerCase();
    case 'TRIM':
      return valueText(args[0] ?? null).trim();
    case 'SUBSTITUTE':
      return valueText(args[0] ?? null).split(valueText(args[1] ?? null)).join(valueText(args[2] ?? null));
    case 'REPLACE':
      return valueText(args[0] ?? null).replace(valueText(args[1] ?? null), valueText(args[2] ?? null));
    case 'ROUND': {
      const factor = 10 ** Math.floor(valueNumber(args[1] ?? 0));
      return Math.round(valueNumber(args[0] ?? 0) * factor) / factor;
    }
    case 'ABS':
      return Math.abs(valueNumber(args[0] ?? 0));
    case 'FLOOR':
      return Math.floor(valueNumber(args[0] ?? 0));
    case 'CEIL':
    case 'CEILING':
      return Math.ceil(valueNumber(args[0] ?? 0));
    case 'POWER':
      return valueNumber(args[0] ?? 0) ** valueNumber(args[1] ?? 0);
    case 'MOD':
      return valueNumber(args[0] ?? 0) % valueNumber(args[1] ?? 0);
    case 'MIN': {
      const nums = flattenArgs(args).map(valueNumber).filter((n) => Number.isFinite(n));
      return nums.length ? Math.min(...nums) : null;
    }
    case 'MAX': {
      const nums = flattenArgs(args).map(valueNumber).filter((n) => Number.isFinite(n));
      return nums.length ? Math.max(...nums) : null;
    }
    case 'SUM': {
      const nums = flattenArgs(args).map(valueNumber).filter((n) => Number.isFinite(n));
      return nums.reduce((a, b) => a + b, 0);
    }
    case 'AVERAGE': {
      const nums = flattenArgs(args).map(valueNumber).filter((n) => Number.isFinite(n));
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    }
    case 'COUNT':
      return flattenArgs(args).filter((v) => v !== null && v !== '').length;
    case 'ISBLANK':
      return args[0] === null || args[0] === '' || args[0] === undefined;
    case 'NOT':
      return !valueBool(args[0] ?? null);
    case 'XOR':
      return args.filter((a) => valueBool(a)).length % 2 === 1;
    case 'TEXT':
      return valueText(args[0] ?? null);
    case 'NUMBER':
    case 'VALUE':
      return valueNumber(args[0] ?? null);
    case 'TODAY': {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    case 'NOW':
      return new Date().toISOString();
    default:
      throw new Error(`Unknown function ${name}`);
  }
}

function lookupFieldKey(row: Record<string, unknown>, column: RelationalColumn): string | undefined {
  if (column.id in row) return column.id;
  const needle = column.name.toLowerCase();
  return Object.keys(row).find((k) => k.toLowerCase() === needle) || Object.keys(row).find((k) => k.toLowerCase().startsWith(`${needle}_`));
}

function extractField(row: Record<string, unknown>, column: RelationalColumn): unknown {
  const key = lookupFieldKey(row, column);
  return key ? row[key] : undefined;
}

function toDisplayValue(db: RelationalDb, table: RelationalTable, columnId: string, value: unknown): string {
  void db;
  void table;
  void columnId;
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}

function rowDisplayValue(db: RelationalDb, table: RelationalTable, row: RelationalRow): string {
  const displayColumn = (table.displayFieldId ? table.columns.find((c) => c.id === table.displayFieldId) : undefined)
    || table.columns.find((c) => c.type === 'text')
    || table.columns[0];
  if (!displayColumn) return row.id;
  const key = lookupFieldKey(row, displayColumn);
  const value = key ? row[key] : '';
  if (displayColumn.type === 'formula' && value !== undefined) {
    const evaluated = evaluateFormulaValue(db, table, row, displayColumn.formula || '', 0);
    return valueText(evaluated as ExprValue);
  }
  return toDisplayValue(db, table, displayColumn.id, value);
}

/** Resolve a reference value to the linked row's display value. */
export function getReferenceDisplay(db: RelationalDb, table: RelationalTable, column: RelationalColumn, value: unknown): string {
  if (!column.referenceTableId || value === null || value === undefined || value === '') return toDisplayValue(db, table, column.id, value);
  const target = db.tables.find((t) => t.id === column.referenceTableId);
  if (!target) return String(value);
  const linked = target.rows.find((r) => r.id === String(value) || lookupRowValue(r, 'id') === value);
  if (!linked) return String(value);
  return rowDisplayValue(db, target, linked);
}

/** Evaluate one formula expression with the given row context. */
export function evaluateRelationalExpression(expression: string, context: { row: Record<string, unknown>; db: RelationalDb; table?: RelationalTable | null; outerRow?: Record<string, unknown> }): unknown {
  const cleaned = expression.trim().replace(/^=/, '');
  if (!cleaned) return '';
  const node = new ExpressionParser(cleaned).parse();
  return evalNode(node, {
    row: context.row,
    db: context.db,
    table: context.table ?? null,
    outerRow: context.outerRow,
    depth: 0,
  });
}

function evaluateFormulaValue(db: RelationalDb, table: RelationalTable, row: Record<string, unknown>, formula: string, depth: number): unknown {
  try {
    const node = new ExpressionParser(formula.trim().replace(/^=/, '')).parse();
    return evalNode(node, { row, db, table, depth });
  } catch (err) {
    if (err instanceof Error && err.message === '#DIV/0!') return '#DIV/0!';
    return '#ERROR!';
  }
}

/** Add column-name aliases to a row so expressions can use $ColumnName. */
function aliasRow(row: Record<string, unknown>, table: RelationalTable): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const column of table.columns) {
    const key = lookupFieldKey(row, column);
    if (key !== undefined) out[column.name] = row[key];
    else if (!(column.name in out)) out[column.name] = column.id in row ? row[column.id] : '';
  }
  return out;
}

function computeRow(db: RelationalDb, table: RelationalTable, row: RelationalRow, depth: number): RelationalRow {
  const computed: RelationalRow = { ...row };
  for (const column of table.columns) {
    if (column.type !== 'formula') continue;
    const evalRow = aliasRow(computed, table);
    const value = evaluateFormulaValue(db, table, evalRow, column.formula || '', depth);
    computed[column.id] = value;
  }
  return computed;
}

function effectiveRowsInternal(db: RelationalDb, table: RelationalTable, depth: number): RelationalRow[] {
  return table.rows.map((row) => computeRow(db, table, row, depth));
}

/** Return rows with formula columns evaluated. */
export function getEffectiveRows(db: RelationalDb, tableId: string, options: { role?: string } = {}): RelationalRow[] {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'read');
  return effectiveRowsInternal(db, table, 0);
}

/* ------------------------------ Access control ---------------------------- */

export function getAccessLevel(table: RelationalTable, role: string): AccessLevel {
  const exact = table.accessRules.find((r) => r.role.toLowerCase() === role.toLowerCase());
  if (exact) return exact.level;
  const wildcard = table.accessRules.find((r) => r.role === '*');
  if (wildcard) return wildcard.level;
  return 'read-write';
}

export function canAccess(table: RelationalTable, role: string, action: 'read' | 'write' | 'delete'): boolean {
  const level = getAccessLevel(table, role);
  if (level === 'no-access') return false;
  if (level === 'read-only') return action === 'read';
  return true;
}

export function assertPermission(table: RelationalTable, role: string, action: 'read' | 'write' | 'delete'): void {
  if (!canAccess(table, role, action)) throw new PermissionDeniedError(table.name, role, action);
}

export function setAccessRule(table: RelationalTable, role: string, level: AccessLevel): void {
  const existing = table.accessRules.find((r) => r.role.toLowerCase() === role.toLowerCase());
  if (existing) existing.level = level;
  else table.accessRules.push({ role, level });
}

export function removeAccessRule(table: RelationalTable, role: string): boolean {
  const before = table.accessRules.length;
  table.accessRules = table.accessRules.filter((r) => r.role.toLowerCase() !== role.toLowerCase());
  return table.accessRules.length !== before;
}

/* ------------------------------- Table model ------------------------------ */

function requireTable(db: RelationalDb, tableId: string): RelationalTable {
  const table = db.tables.find((t) => t.id === tableId || t.name.toLowerCase() === tableId.toLowerCase());
  if (!table) throw new Error(`Table not found: ${tableId}`);
  return table;
}

export function createDatabase(): RelationalDb {
  return { version: 1, tables: [], undoStack: [], redoStack: [] };
}

function snapshotTables(db: RelationalDb): string {
  return JSON.stringify({
    tables: db.tables.map((t) => ({ ...t, rows: t.rows })),
  });
}

export function pushUndo(db: RelationalDb): void {
  const stack = db.undoStack || [];
  stack.push(snapshotTables(db));
  if (stack.length > 50) stack.shift();
  db.undoStack = stack;
  db.redoStack = [];
}

/** Replace tables from a snapshot while preserving object identity for tables that still exist. */
function restoreTablesInPlace(db: RelationalDb, tables: RelationalTable[]): void {
  const existingById = new Map(db.tables.map((t) => [t.id, t]));
  db.tables = tables.map((restored) => {
    const existing = existingById.get(restored.id);
    if (!existing) return restored;
    for (const key of Object.keys(existing)) {
      if (!(key in restored)) delete (existing as unknown as Record<string, unknown>)[key];
    }
    Object.assign(existing, restored);
    return existing;
  });
}

export function undoRelational(db: RelationalDb): boolean {
  const stack = db.undoStack || [];
  if (!stack.length) return false;
  const current = snapshotTables(db);
  const previous = stack.pop()!;
  db.undoStack = stack;
  db.redoStack = [...(db.redoStack || []), current];
  restoreTablesInPlace(db, (JSON.parse(previous) as { tables: RelationalTable[] }).tables);
  return true;
}

export function redoRelational(db: RelationalDb): boolean {
  const stack = db.redoStack || [];
  if (!stack.length) return false;
  const current = snapshotTables(db);
  const next = stack.pop()!;
  db.redoStack = stack;
  db.undoStack = [...(db.undoStack || []), current];
  restoreTablesInPlace(db, (JSON.parse(next) as { tables: RelationalTable[] }).tables);
  return true;
}

export function createRelationalTable(
  db: RelationalDb,
  name: string,
  columns: Array<Partial<RelationalColumn> & { name: string; type: RelationalColumnType }> = [],
): RelationalTable {
  const cleaned = name.trim();
  if (!cleaned) throw new Error('Table name cannot be empty');
  if (db.tables.some((t) => t.name.toLowerCase() === cleaned.toLowerCase())) throw new Error(`Table "${cleaned}" already exists`);
  pushUndo(db);
  const table: RelationalTable = {
    id: createId('tbl'),
    name: cleaned,
    columns: columns.map((col) => ({
      id: col.id || createId('col'),
      name: col.name,
      type: col.type,
      required: col.required,
      defaultValue: col.defaultValue,
      description: col.description,
      choices: col.choices,
      referenceTableId: col.referenceTableId,
      formula: col.formula,
    })),
    rows: [],
    accessRules: [],
    views: [],
    forms: [],
    reports: [],
  };
  db.tables.push(table);
  return table;
}

export function addRelationalColumn(
  db: RelationalDb,
  tableId: string,
  column: Partial<RelationalColumn> & { name: string; type: RelationalColumnType },
  options: { role?: string } = {},
): RelationalColumn {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const name = column.name.trim();
  if (!name) throw new Error('Column name cannot be empty');
  if (table.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error(`Column "${name}" already exists`);
  pushUndo(db);
  const created: RelationalColumn = {
    id: column.id || createId('col'),
    name,
    type: column.type,
    required: column.required,
    defaultValue: column.defaultValue,
    description: column.description,
    choices: column.choices,
    referenceTableId: column.referenceTableId,
    formula: column.formula,
  };
  table.columns.push(created);
  return created;
}

export function updateRelationalColumn(
  db: RelationalDb,
  tableId: string,
  columnId: string,
  patch: Partial<RelationalColumn>,
  options: { role?: string } = {},
): RelationalColumn {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const column = table.columns.find((c) => c.id === columnId || c.name.toLowerCase() === columnId.toLowerCase());
  if (!column) throw new Error(`Column not found: ${columnId}`);
  pushUndo(db);
  Object.assign(column, patch);
  return column;
}

export function deleteRelationalColumn(db: RelationalDb, tableId: string, columnId: string, options: { role?: string } = {}): void {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const index = table.columns.findIndex((c) => c.id === columnId);
  if (index === -1) throw new Error(`Column not found: ${columnId}`);
  pushUndo(db);
  const [removed] = table.columns.splice(index, 1);
  for (const row of table.rows) {
    delete row[removed.id];
    delete row[`__col__${removed.id}`];
  }
}

export function reorderRelationalColumns(db: RelationalDb, tableId: string, columnIds: string[], options: { role?: string } = {}): void {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const map = new Map(table.columns.map((c) => [c.id, c]));
  const next: RelationalColumn[] = [];
  for (const id of columnIds) {
    const col = map.get(id);
    if (col) {
      next.push(col);
      map.delete(id);
    }
  }
  next.push(...map.values());
  pushUndo(db);
  table.columns = next;
}

function coerceColumnValue(db: RelationalDb, table: RelationalTable, column: RelationalColumn, value: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    if (column.defaultValue !== undefined && column.defaultValue !== null) value = column.defaultValue;
    else {
      if (column.required) throw new RelationalValidationError(`Column "${column.name}" is required`);
      if (column.type === 'choiceList') return [];
      if (column.type === 'boolean') return false;
      return '';
    }
  }
  switch (column.type) {
    case 'integer': {
      const n = Number(value);
      if (!Number.isInteger(n)) throw new RelationalValidationError(`Column "${column.name}" expects an integer`);
      return n;
    }
    case 'decimal': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new RelationalValidationError(`Column "${column.name}" expects a decimal number`);
      return n;
    }
    case 'boolean':
      return value === true || value === 'TRUE' || value === 'true' || value === 1 || value === '1';
    case 'date':
    case 'datetime': {
      const text = String(value).trim();
      if (!/^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(text) || Number.isNaN(new Date(text).getTime())) {
        throw new RelationalValidationError(`Column "${column.name}" expects a date (YYYY-MM-DD)`);
      }
      return text;
    }
    case 'choice': {
      const text = String(value);
      if (column.choices && column.choices.length && !column.choices.includes(text)) {
        throw new RelationalValidationError(`Column "${column.name}" must be one of: ${column.choices.join(', ')}`);
      }
      return text;
    }
    case 'choiceList': {
      const list = Array.isArray(value) ? value.map(String) : String(value).split(/[,;]/).map((v) => v.trim()).filter(Boolean);
      if (column.choices && column.choices.length) {
        for (const item of list) if (!column.choices.includes(item)) throw new RelationalValidationError(`Column "${column.name}" choice "${item}" is not allowed`);
      }
      return list;
    }
    case 'reference': {
      const refId = String(value);
      if (column.referenceTableId) {
        const target = db.tables.find((t) => t.id === column.referenceTableId);
        if (target) {
          const exists = target.rows.some((row) => row.id === refId);
          if (!exists) {
            // Allow passing the linked row's display name during CSV import.
            const byDisplay = target.rows.find((row) => rowDisplayValue(db, target, row).toLowerCase() === refId.toLowerCase());
            if (byDisplay) return byDisplay.id;
            throw new RelationalValidationError(`Column "${column.name}" references a row that does not exist in "${target.name}"`);
          }
        }
      }
      return refId;
    }
    default:
      return String(value);
  }
}

export function addRelationalRow(
  db: RelationalDb,
  tableId: string,
  values: Record<string, unknown>,
  options: { role?: string; id?: string } = {},
): RelationalRow {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const row: RelationalRow = { id: options.id || createId('row') };
  // Accept column names or ids in the incoming values.
  for (const column of table.columns) {
    if (column.type === 'formula') continue;
    let raw: unknown = undefined;
    if (column.id in values) raw = values[column.id];
    else {
      const key = Object.keys(values).find((k) => k.toLowerCase() === column.name.toLowerCase());
      if (key) raw = values[key];
    }
    row[column.id] = coerceColumnValue(db, table, column, raw);
  }
  pushUndo(db);
  table.rows.push(row);
  return row;
}

export function updateRelationalRow(
  db: RelationalDb,
  tableId: string,
  rowId: string,
  values: Record<string, unknown>,
  options: { role?: string } = {},
): RelationalRow {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const row = table.rows.find((r) => r.id === rowId);
  if (!row) throw new Error(`Row not found: ${rowId}`);
  const next: RelationalRow = { ...row };
  for (const column of table.columns) {
    if (column.type === 'formula') continue;
    let provided = false;
    let raw: unknown = undefined;
    if (column.id in values) {
      raw = values[column.id];
      provided = true;
    } else {
      const key = Object.keys(values).find((k) => k.toLowerCase() === column.name.toLowerCase());
      if (key) {
        raw = values[key];
        provided = true;
      }
    }
    if (provided) next[column.id] = coerceColumnValue(db, table, column, raw);
  }
  pushUndo(db);
  Object.assign(row, next);
  return row;
}

export function deleteRelationalRow(db: RelationalDb, tableId: string, rowId: string, options: { role?: string } = {}): boolean {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'delete');
  const index = table.rows.findIndex((r) => r.id === rowId);
  if (index === -1) return false;
  pushUndo(db);
  table.rows.splice(index, 1);
  return true;
}

export function duplicateRelationalRow(db: RelationalDb, tableId: string, rowId: string, options: { role?: string } = {}): RelationalRow {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const row = table.rows.find((r) => r.id === rowId);
  if (!row) throw new Error(`Row not found: ${rowId}`);
  const copy: RelationalRow = { ...row, id: createId('row') };
  pushUndo(db);
  table.rows.push(copy);
  return copy;
}

/* ------------------------------- CSV bridge ------------------------------ */

export function exportTableToCsv(db: RelationalDb, tableId: string, options: { role?: string; columns?: string[] } = {}): string {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'read');
  const columns = options.columns?.length
    ? table.columns.filter((c) => options.columns!.includes(c.id) || options.columns!.some((n) => n.toLowerCase() === c.name.toLowerCase()))
    : table.columns;
  const rows = effectiveRowsInternal(db, table, 0);
  const header = columns.map((c) => c.name);
  const body = rows.map((row) =>
    columns.map((column) => {
      const raw = extractField(row, column);
      if (column.type === 'reference') return getReferenceDisplay(db, table, column, raw);
      if (column.type === 'choiceList') return Array.isArray(raw) ? raw.join('; ') : toDisplayValue(db, table, column.id, raw);
      if (column.type === 'formula') return valueText((raw ?? null) as ExprValue);
      return toDisplayValue(db, table, column.id, raw);
    }),
  );
  return toCSV([header, ...body]);
}

export function importTableFromCsv(
  db: RelationalDb,
  tableId: string,
  csvText: string,
  options: { role?: string; createColumns?: boolean } = {},
): { imported: number; createdColumns: string[] } {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const rows = parseCSV(csvText);
  if (!rows.length) return { imported: 0, createdColumns: [] };
  const header = rows[0].map((h) => h.trim());
  const createdColumns: string[] = [];
  const snapshot = JSON.stringify(table);
  const undoSnapshot = db.undoStack ? [...db.undoStack] : undefined;
  let imported = 0;
  try {
    if (options.createColumns !== false) {
      for (const name of header) {
        if (!name) continue;
        if (!table.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          const created = addRelationalColumn(db, table.id, { name, type: 'text' }, { role: options.role });
          createdColumns.push(created.name);
        }
      }
    }
    pushUndo(db);
    for (let r = 1; r < rows.length; r += 1) {
      const cells = rows[r];
      if (cells.every((c) => c.trim() === '')) continue;
      const values: Record<string, unknown> = {};
      header.forEach((name, i) => {
        if (!name) return;
        values[name] = cells[i] ?? '';
      });
      // addRelationalRow pushes undo per row; remove duplicates later by restoring stack length.
      const stackLength = db.undoStack?.length ?? 0;
      addRelationalRow(db, table.id, values, { role: options.role });
      if (db.undoStack && db.undoStack.length > stackLength) db.undoStack.pop();
      imported += 1;
    }
    return { imported, createdColumns };
  } catch (err) {
    // Restore the table exactly so a failed import never leaves partial rows or columns.
    const restored = JSON.parse(snapshot) as RelationalTable;
    Object.assign(table, restored);
    db.undoStack = undoSnapshot;
    throw err;
  }
}

/* ---------------------------------- Views -------------------------------- */

export function createView(db: RelationalDb, tableId: string, spec: Omit<ViewSpec, 'id'> & { id?: string }): ViewSpec {
  const table = requireTable(db, tableId);
  const view: ViewSpec = { ...spec, id: spec.id || createId('view') };
  table.views.push(view);
  return view;
}

export function deleteView(db: RelationalDb, tableId: string, viewId: string): boolean {
  const table = requireTable(db, tableId);
  const before = table.views.length;
  table.views = table.views.filter((v) => v.id !== viewId);
  return table.views.length !== before;
}

export interface ResolvedView {
  view: ViewSpec;
  columns: RelationalColumn[];
  rows: RelationalRow[];
}

export function resolveView(db: RelationalDb, tableId: string, viewId: string, options: { role?: string } = {}): ResolvedView {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'read');
  const view = table.views.find((v) => v.id === viewId || v.name.toLowerCase() === viewId.toLowerCase());
  if (!view) throw new Error(`View not found: ${viewId}`);
  let rows = effectiveRowsInternal(db, table, 0);
  if (view.filter && view.filter.trim()) {
    rows = rows.filter((row) => {
      try {
        return valueBool(evaluateRelationalExpression(view.filter!, { row: aliasRow(row, table), db, table }) as ExprValue);
      } catch {
        return false;
      }
    });
  }
  if (view.type === 'link' && view.linkColumnId && view.linkRowId) {
    const linkColumn = table.columns.find((c) => c.id === view.linkColumnId || c.name.toLowerCase() === view.linkColumnId!.toLowerCase());
    if (linkColumn) rows = rows.filter((row) => String(extractField(row, linkColumn) ?? '') === view.linkRowId);
  }
  let columns = table.columns;
  if (view.visibleColumns && view.visibleColumns.length) {
    const picked: RelationalColumn[] = [];
    for (const ref of view.visibleColumns) {
      const col = table.columns.find((c) => c.id === ref || c.name.toLowerCase() === ref.toLowerCase());
      if (col && !picked.includes(col)) picked.push(col);
    }
    if (picked.length) columns = picked;
  }
  return { view, columns, rows };
}

/* ---------------------------------- Forms -------------------------------- */

export function createForm(db: RelationalDb, tableId: string, name: string, fields: FormField[] = [], options: { id?: string } = {}): FormSpec {
  const table = requireTable(db, tableId);
  const form: FormSpec = { id: options.id || createId('form'), name: name.trim() || 'Form', fields };
  table.forms.push(form);
  return form;
}

export function buildFormField(table: RelationalTable, column: string | RelationalColumn, patch: Partial<FormField> = {}): FormField {
  const col = typeof column === 'string' ? table.columns.find((c) => c.id === column || c.name.toLowerCase() === column.toLowerCase()) : column;
  if (!col) throw new Error(`Column not found: ${String(column)}`);
  return {
    columnId: col.id,
    label: patch.label || col.name,
    helpText: patch.helpText || col.description,
    required: patch.required ?? col.required ?? false,
    visibleWhen: patch.visibleWhen,
  };
}

function formValuesLookup(table: RelationalTable, values: Record<string, unknown>, columnId: string): unknown {
  if (columnId in values) return values[columnId];
  const column = table.columns.find((c) => c.id === columnId || c.name.toLowerCase() === columnId.toLowerCase());
  if (!column) return undefined;
  if (column.id in values) return values[column.id];
  const key = Object.keys(values).find((k) => k.toLowerCase() === column.name.toLowerCase());
  return key ? values[key] : undefined;
}

export function isFormFieldVisible(table: RelationalTable, field: FormField, values: Record<string, unknown>): boolean {
  if (!field.visibleWhen) return true;
  const current = formValuesLookup(table, values, field.visibleWhen.columnId);
  const left = current === null || current === undefined ? '' : String(current);
  const right = field.visibleWhen.value ?? '';
  switch (field.visibleWhen.operator) {
    case 'equals': return left.toLowerCase() === right.toLowerCase();
    case 'notEquals': return left.toLowerCase() !== right.toLowerCase();
    case 'contains': return left.toLowerCase().includes(right.toLowerCase());
    case 'gt': return Number(left) > Number(right);
    case 'lt': return Number(left) < Number(right);
    case 'gte': return Number(left) >= Number(right);
    case 'lte': return Number(left) <= Number(right);
    case 'empty': return left === '';
    case 'notEmpty': return left !== '';
    default: return true;
  }
}

export function visibleFormFields(table: RelationalTable, form: FormSpec, values: Record<string, unknown>): FormField[] {
  return form.fields.filter((field) => isFormFieldVisible(table, field, values));
}

/** Submit a form value object and append a row to the table. */
export function submitForm(
  db: RelationalDb,
  tableId: string,
  formId: string,
  values: Record<string, unknown>,
  options: { role?: string } = {},
): RelationalRow {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'write');
  const form = table.forms.find((f) => f.id === formId || f.name.toLowerCase() === formId.toLowerCase());
  if (!form) throw new Error(`Form not found: ${formId}`);
  const visible = new Set(visibleFormFields(table, form, values).map((f) => f.columnId));
  const normalized: Record<string, unknown> = {};
  for (const field of form.fields) {
    const column = table.columns.find((c) => c.id === field.columnId || c.name.toLowerCase() === field.columnId.toLowerCase());
    if (!column) continue;
    const raw = formValuesLookup(table, values, field.columnId);
    if (!visible.has(field.columnId)) continue;
    if (field.required && (raw === undefined || raw === null || raw === '')) {
      throw new RelationalValidationError(`Field "${field.label || column.name}" is required`);
    }
    if (raw !== undefined) normalized[column.id] = raw;
  }
  return addRelationalRow(db, table.id, normalized, { role: options.role });
}

/** Serialisable descriptor for a local form URL / preview. */
export function buildPublicFormDescriptor(table: RelationalTable, form: FormSpec): {
  formId: string;
  tableId: string;
  title: string;
  fields: { columnId: string; label: string; type: RelationalColumnType; required: boolean; helpText?: string; choices?: string[]; visibleWhen?: FormVisibility }[];
} {
  return {
    formId: form.id,
    tableId: table.id,
    title: form.name,
    fields: form.fields.map((field) => {
      const column = table.columns.find((c) => c.id === field.columnId || c.name.toLowerCase() === field.columnId.toLowerCase());
      return {
        columnId: field.columnId,
        label: field.label || column?.name || field.columnId,
        type: column?.type || 'text',
        required: Boolean(field.required),
        helpText: field.helpText,
        choices: column?.choices,
        visibleWhen: field.visibleWhen,
      };
    }),
  };
}

/* --------------------------------- Reports ------------------------------- */

export function createReport(db: RelationalDb, tableId: string, name: string, widgets: ReportWidget[] = [], options: { id?: string } = {}): ReportSpec {
  const table = requireTable(db, tableId);
  const report: ReportSpec = { id: options.id || createId('report'), name: name.trim() || 'Report', widgets };
  table.reports.push(report);
  return report;
}

function aggregateValues(values: unknown[], aggregate: 'count' | 'sum' | 'average' | 'min' | 'max'): number {
  const nums = values.map((v) => (typeof v === 'number' ? v : Number(v))).filter((n) => Number.isFinite(n));
  switch (aggregate) {
    case 'count': return values.filter((v) => v !== null && v !== undefined && v !== '').length;
    case 'sum': return nums.reduce((a, b) => a + b, 0);
    case 'average': return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    case 'min': return nums.length ? Math.min(...nums) : 0;
    case 'max': return nums.length ? Math.max(...nums) : 0;
    default: return 0;
  }
}

function findColumn(table: RelationalTable, ref: string): RelationalColumn | undefined {
  return table.columns.find((c) => c.id === ref || c.name.toLowerCase() === ref.toLowerCase());
}

export interface ResolvedReportWidget {
  id: string;
  type: ReportWidget['type'];
  label: string;
  text?: string;
  value?: number;
  rows?: { group: string; value: number }[];
  chart?: { labels: string[]; values: number[]; svg: string };
}

export interface ResolvedReport {
  report: ReportSpec;
  tableName: string;
  widgets: ResolvedReportWidget[];
}

export function renderBarChartSvg(labels: string[], values: number[], title: string): string {
  const width = 480;
  const height = 220;
  const margin = { left: 40, right: 16, top: 28, bottom: 34 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const max = Math.max(...values, 0) || 1;
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const slot = plotW / Math.max(1, labels.length);
  const barW = Math.min(40, slot * 0.65);
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="report-chart">`];
  parts.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  parts.push(`<text x="${width / 2}" y="18" text-anchor="middle" font-size="13" font-weight="600" fill="#111827">${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`);
  const zeroY = margin.top + plotH - ((0 - min) / range) * plotH;
  parts.push(`<line x1="${margin.left}" y1="${zeroY}" x2="${margin.left + plotW}" y2="${zeroY}" stroke="#9ca3af"/>`);
  labels.forEach((label, i) => {
    const value = values[i] ?? 0;
    const x = margin.left + i * slot + (slot - barW) / 2;
    const y = margin.top + plotH - ((value - min) / range) * plotH;
    const top = Math.min(zeroY, y);
    const h = Math.max(1, Math.abs(y - zeroY));
    parts.push(`<rect class="report-bar" data-label="${label.replace(/"/g, '&quot;')}" x="${x.toFixed(2)}" y="${top.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" fill="#3B82F6"/>`);
    parts.push(`<text x="${(x + barW / 2).toFixed(2)}" y="${margin.top + plotH + 14}" text-anchor="middle" font-size="10" fill="#374151">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`);
    parts.push(`<text x="${(x + barW / 2).toFixed(2)}" y="${(top - 4).toFixed(2)}" text-anchor="middle" font-size="9" fill="#374151">${value}</text>`);
  });
  parts.push('</svg>');
  return parts.join('');
}

export function buildReport(db: RelationalDb, tableId: string, reportId: string, options: { role?: string } = {}): ResolvedReport {
  const table = requireTable(db, tableId);
  if (options.role !== undefined) assertPermission(table, options.role, 'read');
  const report = table.reports.find((r) => r.id === reportId || r.name.toLowerCase() === reportId.toLowerCase());
  if (!report) throw new Error(`Report not found: ${reportId}`);
  const rows = effectiveRowsInternal(db, table, 0);
  const widgets: ResolvedReportWidget[] = report.widgets.map((widget) => {
    if (widget.type === 'text') {
      return { id: widget.id, type: 'text', label: 'Text', text: widget.text };
    }
    if (widget.type === 'metric') {
      const column = findColumn(table, widget.columnId);
      const values = rows.map((row) => (column ? extractField(row, column) : null));
      return {
        id: widget.id,
        type: 'metric',
        label: widget.label,
        value: aggregateValues(values, widget.aggregate),
      };
    }
    const groupCol = findColumn(table, widget.groupBy);
    const valueCol = widget.valueColumn ? findColumn(table, widget.valueColumn) : undefined;
    const groups = new Map<string, unknown[]>();
    for (const row of rows) {
      const key = groupCol ? valueText((extractField(row, groupCol) ?? null) as ExprValue) : '(all)';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(valueCol ? extractField(row, valueCol) : 1);
    }
    const summaryRows = Array.from(groups.entries())
      .map(([group, values]) => ({ group, value: aggregateValues(values, widget.aggregate) }))
      .sort((a, b) => b.value - a.value || a.group.localeCompare(b.group));
    if (widget.type === 'summary') {
      return { id: widget.id, type: 'summary', label: widget.label || `${widget.aggregate} by ${groupCol?.name || widget.groupBy}`, rows: summaryRows };
    }
    const labels = summaryRows.map((r) => r.group);
    const values = summaryRows.map((r) => r.value);
    return {
      id: widget.id,
      type: 'chart',
      label: widget.label || `${widget.aggregate} by ${groupCol?.name || widget.groupBy}`,
      rows: summaryRows,
      chart: { labels, values, svg: renderBarChartSvg(labels, values, widget.label || 'Chart') },
    };
  });
  return { report, tableName: table.name, widgets };
}

function safeText(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

/** Export a report as a PDF document using pdf-lib. */
export async function exportReportPdf(db: RelationalDb, tableId: string, reportId: string, options: { role?: string } = {}): Promise<Uint8Array> {
  const resolved = buildReport(db, tableId, reportId, options);
  const pdf = await PDFDocument.create();
  pdf.setTitle(resolved.report.name);
  pdf.setProducer('HI Relational Data');
  pdf.setCreator('HI');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595.28, 841.89]);
  const margin = 48;
  let y = 841.89 - margin;
  const drawLine = (text: string, size: number, useBold = false, color = rgb(0.1, 0.1, 0.1)): void => {
    if (y < margin + 30) {
      page = pdf.addPage([595.28, 841.89]);
      y = 841.89 - margin;
    }
    page.drawText(safeText(text), { x: margin, y, size, font: useBold ? bold : font, color });
    y -= size + 8;
  };
  drawLine(resolved.report.name, 18, true);
  drawLine(`${resolved.tableName} · generated ${new Date().toISOString().slice(0, 10)}`, 9, false, rgb(0.4, 0.4, 0.4));
  y -= 8;
  for (const widget of resolved.widgets) {
    if (widget.type === 'text') {
      drawLine(widget.text || '', 11);
    } else if (widget.type === 'metric') {
      drawLine(widget.label, 10, true, rgb(0.3, 0.3, 0.3));
      drawLine(String(widget.value ?? 0), 22, true);
    } else if (widget.type === 'summary' && widget.rows) {
      drawLine(widget.label, 11, true);
      for (const row of widget.rows) drawLine(`${row.group}: ${row.value}`, 10);
    } else if (widget.type === 'chart' && widget.chart) {
      drawLine(widget.label, 11, true);
      const { labels, values } = widget.chart;
      const max = Math.max(...values, 1);
      const chartW = 420;
      const chartH = 140;
      const baseX = margin + 30;
      const baseY = Math.max(margin + 40, y - chartH);
      if (baseY < margin + 40) {
        page = pdf.addPage([595.28, 841.89]);
        y = 841.89 - margin;
      }
      const startY = y - 6;
      const slot = chartW / Math.max(1, labels.length);
      const barW = Math.min(36, slot * 0.6);
      labels.forEach((label, i) => {
        const value = values[i] ?? 0;
        const barH = (Math.max(0, value) / max) * chartH;
        const x = baseX + i * slot + (slot - barW) / 2;
        page.drawRectangle({ x, y: startY - barH, width: barW, height: Math.max(1, barH), color: rgb(0.23, 0.51, 0.96) });
        page.drawText(safeText(String(value)), { x: x + 2, y: startY - barH - 10, size: 8, font, color: rgb(0.25, 0.25, 0.25) });
        page.drawText(safeText(label.slice(0, 10)), { x, y: startY - chartH - 20, size: 8, font, color: rgb(0.25, 0.25, 0.25) });
      });
      y = startY - chartH - 36;
    }
  }
  return pdf.save();
}

/* ------------------------------- Persistence ----------------------------- */

export function serializeRelationalDb(db: RelationalDb): string {
  return JSON.stringify({ version: 1, tables: db.tables }, null, 2);
}

export function deserializeRelationalDb(text: string): RelationalDb {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Malformed relational data file: invalid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { tables?: unknown }).tables)) {
    throw new Error('Malformed relational data file: missing tables');
  }
  const db = parsed as RelationalDb;
  if (db.version !== 1) throw new Error(`Unsupported relational data version: ${String(db.version)}`);
  for (const table of db.tables) {
    if (!table || typeof table.id !== 'string' || typeof table.name !== 'string' || !Array.isArray(table.columns) || !Array.isArray(table.rows)) {
      throw new Error('Malformed relational data file: invalid table');
    }
    table.accessRules = table.accessRules || [];
    table.views = table.views || [];
    table.forms = table.forms || [];
    table.reports = table.reports || [];
  }
  return { version: 1, tables: db.tables, undoStack: [], redoStack: [] };
}

export { createId };
