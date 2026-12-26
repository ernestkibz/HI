/**
 * HI-owned spreadsheet formula engine (OF-12).
 *
 * AST parser + evaluator with cross-sheet references, defined names,
 * structured table references, dynamic array spilling, dependency tracking,
 * circular-reference detection and optional iterative calculation.
 */
import type { ArrayValue, RefValue, Scalar, Value } from './formula-types.ts';
import {
  FormulaError,
  isArrayValue,
  isRef,
  makeArray,
  makeRef,
  parseErrorLiteral,
  scalarToNumberRaw,
  scalarToTextRaw,
  truthy,
} from './formula-types.ts';
import {
  FUNCTION_IMPLS,
  FUNCTION_NAMES,
  FUNCTION_SIGNATURES,
  type FnContext,
} from './formula-functions.ts';
import { formatValue } from './number-format.ts';
import {
  addressOf,
  parseCellAddress,
  parseRangeRef,
  getCellFormat,
} from './model.ts';
import type { SpreadsheetTable, WorkbookData } from './model.ts';

/* ------------------------------- AST types ------------------------------- */

type Node =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'error'; code: string }
  | { type: 'missing' }
  | { type: 'ref'; sheet?: string; r1: number; c1: number; r2: number; c2: number }
  | { type: 'name'; name: string; sheet?: string }
  | { type: 'structRef'; table: string; spec: string }
  | { type: 'array'; rows: Node[][] }
  | { type: 'unary'; op: '-' | '+'; arg: Node }
  | { type: 'percent'; arg: Node }
  | { type: 'binary'; op: string; left: Node; right: Node }
  | { type: 'call'; name: string; args: Node[] };

/* -------------------------------- Parser --------------------------------- */

const CELL_REF_RE = /^\$?([A-Za-z]{1,3})\$?(\d+)/;

class FormulaParser {
  private src: string;
  private pos = 0;

  constructor(src: string) {
    this.src = src;
  }

  parse(): Node {
    this.skipWs();
    if (this.pos >= this.src.length) return { type: 'missing' };
    const node = this.parseComparison();
    this.skipWs();
    if (this.pos < this.src.length) throw new FormulaError('#ERROR!');
    return node;
  }

  private skipWs(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos += 1;
  }

  private peek(): string {
    return this.src[this.pos] ?? '';
  }

  private startsWith(text: string): boolean {
    return this.src.startsWith(text, this.pos);
  }

  private parseComparison(): Node {
    let left = this.parseConcat();
    for (;;) {
      this.skipWs();
      const two = this.src.slice(this.pos, this.pos + 2);
      let op = '';
      if (two === '<>' || two === '<=' || two === '>=') op = two;
      else if (this.peek() === '=' || this.peek() === '<' || this.peek() === '>') op = this.peek();
      if (!op) break;
      this.pos += op.length;
      const right = this.parseConcat();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseConcat(): Node {
    let left = this.parseAdd();
    for (;;) {
      this.skipWs();
      if (this.peek() === '&') {
        this.pos += 1;
        left = { type: 'binary', op: '&', left, right: this.parseAdd() };
      } else break;
    }
    return left;
  }

  private parseAdd(): Node {
    let left = this.parseTerm();
    for (;;) {
      this.skipWs();
      const ch = this.peek();
      if (ch === '+' || ch === '-') {
        this.pos += 1;
        left = { type: 'binary', op: ch, left, right: this.parseTerm() };
      } else break;
    }
    return left;
  }

  private parseTerm(): Node {
    let left = this.parsePower();
    for (;;) {
      this.skipWs();
      const ch = this.peek();
      if (ch === '*' || ch === '/') {
        this.pos += 1;
        left = { type: 'binary', op: ch, left, right: this.parsePower() };
      } else break;
    }
    return left;
  }

  private parsePower(): Node {
    let base = this.parseUnary();
    this.skipWs();
    while (this.peek() === '^') {
      this.pos += 1;
      const exponent = this.parseUnary();
      base = { type: 'binary', op: '^', left: base, right: exponent };
      this.skipWs();
    }
    return base;
  }

  private parseUnary(): Node {
    this.skipWs();
    if (this.peek() === '-') {
      this.pos += 1;
      return { type: 'unary', op: '-', arg: this.parseUnary() };
    }
    if (this.peek() === '+') {
      this.pos += 1;
      return { type: 'unary', op: '+', arg: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Node {
    let node = this.parsePrimary();
    for (;;) {
      this.skipWs();
      if (this.peek() === '%') {
        this.pos += 1;
        node = { type: 'percent', arg: node };
      } else break;
    }
    return node;
  }

  private readIdentifier(): string {
    const match = /^[$A-Za-z_][A-Za-z0-9_.$]*/.exec(this.src.slice(this.pos));
    if (!match) return '';
    // A leading $ only belongs to a cell reference.
    if (match[0].startsWith('$') && !CELL_REF_RE.test(match[0])) return '';
    return match[0];
  }

  /** Attempt to parse a cell/range reference at the current position. */
  private tryParseReference(): { sheet?: string; r1: number; c1: number; r2: number; c2: number } | null {
    const start = this.pos;
    let sheet: string | undefined;
    this.skipWs();
    if (this.peek() === "'") {
      // Quoted sheet name.
      let i = this.pos + 1;
      let name = '';
      let closed = false;
      while (i < this.src.length) {
        if (this.src[i] === "'") {
          if (this.src[i + 1] === "'") {
            name += "'";
            i += 2;
            continue;
          }
          closed = true;
          i += 1;
          break;
        }
        name += this.src[i];
        i += 1;
      }
      if (closed && this.src[i] === '!') {
        sheet = name;
        this.pos = i + 1;
      } else {
        this.pos = start;
        return null;
      }
    } else {
      const saved = this.pos;
      const ident = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(this.src.slice(this.pos));
      if (ident) {
        let i = this.pos + ident[0].length;
        while (i < this.src.length && /\s/.test(this.src[i])) i += 1;
        if (this.src[i] === '!') {
          sheet = ident[0];
          this.pos = i + 1;
        } else {
          this.pos = saved;
        }
      }
    }
    this.skipWs();
    const rest = this.src.slice(this.pos);

    // Whole-column range A:C.
    const colRange = /^\$?([A-Za-z]{1,3})\s*:\s*\$?([A-Za-z]{1,3})(?![A-Za-z0-9_(])/.exec(rest);
    if (colRange && !/^\d/.test(rest.slice(colRange[0].length))) {
      const c1 = colIndexFromLetters(colRange[1]);
      const c2 = colIndexFromLetters(colRange[2]);
      if (c1 >= 0 && c2 >= 0) {
        this.pos += colRange[0].length;
        return { sheet, r1: 0, c1: Math.min(c1, c2), r2: 1048575, c2: Math.max(c1, c2) };
      }
    }
    // Whole-row range 1:3.
    const rowRange = /^(\d+)\s*:\s*(\d+)/.exec(rest);
    if (rowRange && !sheet) {
      const r1 = Number(rowRange[1]) - 1;
      const r2 = Number(rowRange[2]) - 1;
      if (r1 >= 0 && r2 >= 0) {
        this.pos += rowRange[0].length;
        return { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: 0, c2: 16383 };
      }
    }

    const first = CELL_REF_RE.exec(this.src.slice(this.pos));
    if (!first) {
      if (sheet) throw new FormulaError('#REF!');
      this.pos = start;
      return null;
    }
    const firstAddr = parseCellAddress(first[0]);
    if (!firstAddr) {
      this.pos = start;
      return null;
    }
    let endPos = this.pos + first[0].length;
    let after = this.src.slice(endPos);
    let r2 = firstAddr.r;
    let c2 = firstAddr.c;
    const colon = /^\s*:\s*/.exec(after);
    if (colon) {
      const secondStart = endPos + colon[0].length;
      const second = CELL_REF_RE.exec(this.src.slice(secondStart));
      if (second) {
        const secondAddr = parseCellAddress(second[0]);
        if (secondAddr) {
          r2 = secondAddr.r;
          c2 = secondAddr.c;
          endPos = secondStart + second[0].length;
        }
      }
    }
    // Reject identifiers such as A1B2 or LOG10(...)-style names followed by more letters.
    const nextChar = this.src[endPos] ?? '';
    if (/[A-Za-z0-9_.]/.test(nextChar)) {
      this.pos = start;
      return null;
    }
    this.pos = endPos;
    return { sheet, r1: firstAddr.r, c1: firstAddr.c, r2, c2 };
  }

  private parsePrimary(): Node {
    this.skipWs();
    const ch = this.peek();
    if (ch === '') throw new FormulaError('#ERROR!');
    if (ch === '(') {
      this.pos += 1;
      const node = this.parseComparison();
      this.skipWs();
      if (this.peek() !== ')') throw new FormulaError('#ERROR!');
      this.pos += 1;
      return node;
    }
    if (ch === '"') {
      this.pos += 1;
      let text = '';
      while (this.pos < this.src.length) {
        if (this.src[this.pos] === '"') {
          if (this.src[this.pos + 1] === '"') {
            text += '"';
            this.pos += 2;
            continue;
          }
          this.pos += 1;
          return { type: 'string', value: text };
        }
        text += this.src[this.pos];
        this.pos += 1;
      }
      throw new FormulaError('#ERROR!');
    }
    if (ch === '#') {
      const match = /^#[A-Za-z0-9/!]+/.exec(this.src.slice(this.pos));
      if (!match) throw new FormulaError('#ERROR!');
      this.pos += match[0].length;
      return { type: 'error', code: match[0].toUpperCase() };
    }
    if (ch === '{') {
      return this.parseArrayConstant();
    }
    if (ch === '-' || ch === '+') {
      return this.parseUnary();
    }
    if (/[0-9.]/.test(ch)) {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.src.slice(this.pos));
      if (!match) throw new FormulaError('#ERROR!');
      this.pos += match[0].length;
      return { type: 'number', value: Number(match[0]) };
    }

    // Try a reference (possibly sheet-qualified / range).
    const ref = this.tryParseReference();
    if (ref) {
      return { type: 'ref', sheet: ref.sheet, r1: ref.r1, c1: ref.c1, r2: ref.r2, c2: ref.c2 };
    }

    const ident = this.readIdentifier();
    if (!ident) throw new FormulaError('#ERROR!');
    this.pos += ident.length;
    this.skipWs();
    if (this.peek() === '(') {
      if (ident.includes('$')) throw new FormulaError('#NAME?');
      this.pos += 1;
      const args = this.parseArgs();
      this.skipWs();
      if (this.peek() !== ')') throw new FormulaError('#ERROR!');
      this.pos += 1;
      return { type: 'call', name: ident.toUpperCase(), args };
    }
    if (this.peek() === '[') {
      // Structured table reference.
      const spec = this.readBracketSpec();
      return { type: 'structRef', table: ident, spec };
    }
    const upper = ident.toUpperCase();
    if (upper === 'TRUE') return { type: 'boolean', value: true };
    if (upper === 'FALSE') return { type: 'boolean', value: false };
    return { type: 'name', name: ident };
  }

  private parseArgs(): Node[] {
    const args: Node[] = [];
    this.skipWs();
    if (this.peek() === ')') return args;
    for (;;) {
      this.skipWs();
      if (this.peek() === ',') {
        args.push({ type: 'missing' });
        this.pos += 1;
        this.skipWs();
        if (this.peek() === ')') {
          args.push({ type: 'missing' });
          break;
        }
        continue;
      }
      if (this.peek() === ')') break;
      args.push(this.parseComparison());
      this.skipWs();
      if (this.peek() === ',') {
        this.pos += 1;
        this.skipWs();
        if (this.peek() === ')') {
          args.push({ type: 'missing' });
          break;
        }
        continue;
      }
      break;
    }
    return args;
  }

  private parseArrayConstant(): Node {
    this.pos += 1;
    const rows: Node[][] = [];
    let row: Node[] = [];
    for (;;) {
      this.skipWs();
      if (this.peek() === '}') {
        this.pos += 1;
        if (row.length) rows.push(row);
        break;
      }
      row.push(this.parseComparison());
      this.skipWs();
      if (this.peek() === ',') {
        this.pos += 1;
        continue;
      }
      if (this.peek() === ';') {
        this.pos += 1;
        rows.push(row);
        row = [];
        continue;
      }
      if (this.peek() === '}') {
        this.pos += 1;
        if (row.length) rows.push(row);
        break;
      }
      throw new FormulaError('#ERROR!');
    }
    if (!rows.length) throw new FormulaError('#ERROR!');
    return { type: 'array', rows };
  }

  private readBracketSpec(): string {
    // this.peek() === '['
    let depth = 0;
    let spec = '';
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      this.pos += 1;
      if (ch === '[') {
        depth += 1;
        if (depth > 1) spec += ch;
      } else if (ch === ']') {
        depth -= 1;
        if (depth === 0) return spec;
        spec += ch;
      } else {
        spec += ch;
      }
    }
    throw new FormulaError('#ERROR!');
  }
}

function colIndexFromLetters(letters: string): number {
  let col = 0;
  for (const ch of letters.toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return col - 1;
}

const astCache = new Map<string, Node | FormulaError>();

export function parseFormula(expression: string): Node {
  const source = expression.startsWith('=') ? expression.slice(1) : expression;
  const cached = astCache.get(source);
  if (cached) {
    if (cached instanceof FormulaError) throw cached;
    return cached as Node;
  }
  let parsed: Node | FormulaError;
  try {
    parsed = new FormulaParser(source).parse();
  } catch (err) {
    parsed = err instanceof FormulaError ? err : new FormulaError('#ERROR!');
  }
  if (astCache.size > 5000) astCache.clear();
  astCache.set(source, parsed);
  if (parsed instanceof FormulaError) throw parsed;
  return parsed;
}

/** Collect referenced cells for a formula (static parse; dynamic refs excluded). */
export function listFormulaReferences(expression: string): { sheet?: string; range: string }[] {
  const out: { sheet?: string; range: string }[] = [];
  const walk = (node: Node): void => {
    if (node.type === 'ref') {
      const range = node.r1 === node.r2 && node.c1 === node.c2 ? addressOf(node.r1, node.c1) : `${addressOf(node.r1, node.c1)}:${addressOf(node.r2, node.c2)}`;
      out.push({ sheet: node.sheet, range });
    } else if (node.type === 'binary') {
      walk(node.left);
      walk(node.right);
    } else if (node.type === 'unary' || node.type === 'percent') walk(node.arg);
    else if (node.type === 'call') node.args.forEach(walk);
    else if (node.type === 'array') node.rows.forEach((row) => row.forEach(walk));
  };
  try {
    walk(parseFormula(expression));
  } catch {
    // Malformed formulas simply have no references.
  }
  return out;
}

/* ------------------------- Engine types & helpers ------------------------ */

export interface RecalcOptions {
  now?: Date;
  iterative?: boolean;
  maxIterations?: number;
  tolerance?: number;
  randomSeed?: number;
}

export interface CircularReference {
  sheet: string;
  sheetIndex: number;
  cells: string[];
  references: string[];
}

export interface CellComputed {
  value: Scalar;
  display: string;
  formula: boolean;
  error?: string;
  spillOrigin?: { sheet: number; r: number; c: number };
}

interface EvalRoot {
  sheet: number;
  row: number;
  col: number;
  nodes: Node[];
  depth: number;
}

function cellId(sheet: number, r: number, c: number): string {
  return `${sheet}:${r}:${c}`;
}

function parseCellId(id: string): { sheet: number; r: number; c: number } {
  const [sheet, r, c] = id.split(':').map(Number);
  return { sheet, r, c };
}

function literalScalar(raw: string): Scalar {
  if (raw === '') return '';
  if (raw.startsWith("'")) return raw.slice(1);
  const error = parseErrorLiteral(raw);
  if (error) return error;
  const trimmed = raw.trim();
  if (trimmed === '') return raw;
  if (/^(TRUE|FALSE)$/i.test(trimmed)) return trimmed.toUpperCase() === 'TRUE';
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
  if (/^[+-]?\d+(?:\.\d+)?%$/.test(trimmed)) return Number(trimmed.slice(0, -1)) / 100;
  return raw;
}

export class FormulaEngine implements FnContext {
  workbook: WorkbookData;
  now: Date;
  sheetIndex = 0;
  currentRow = 0;
  currentCol = 0;
  iterationsUsed = 0;

  private options: RecalcOptions;
  private cache = new Map<string, Scalar>();
  private spillCells = new Map<string, { owner: string; value: Scalar }>();
  private parsed = new Map<string, Node | FormulaError>();
  private deps = new Map<string, Set<string>>();
  private cycles: CircularReference[] = [];
  private cycleKeys = new Set<string>();
  private activeStack: string[] = [];
  private activeCollectors: Set<string>[] = [];
  private evaluatingKeys = new Set<string>();
  private evaluatingIterative = false;
  private previousValues = new Map<string, Scalar>();
  private order: string[] = [];
  private nameAsts = new Map<string, Node | FormulaError>();
  private expressionDeps = new Set<string>();
  private collectDeps = false;

  constructor(workbook: WorkbookData, options: RecalcOptions = {}) {
    this.workbook = workbook;
    this.options = options;
    this.now = options.now ?? new Date();
  }

  setOptions(options: RecalcOptions): void {
    this.options = { ...this.options, ...options };
    if (options.now) this.now = options.now;
  }

  /* --------------------------- FnContext surface -------------------------- */

  get sheetCount(): number {
    return this.workbook.sheets.length;
  }

  sheetName(index: number): string {
    return this.workbook.sheets[index]?.name ?? '';
  }

  findSheet(name: string): number | null {
    const needle = name.trim().toLowerCase();
    const idx = this.workbook.sheets.findIndex((s) => s.name.toLowerCase() === needle);
    return idx === -1 ? null : idx;
  }

  maxRow(sheet: number): number {
    return Math.max(0, (this.workbook.sheets[sheet]?.rows.length ?? 1) - 1);
  }

  maxCol(sheet: number): number {
    const rows = this.workbook.sheets[sheet]?.rows ?? [];
    let max = 0;
    for (const row of rows) if (row.length - 1 > max) max = row.length - 1;
    return max;
  }

  getCellRaw(sheet: number, r: number, c: number): string {
    return this.workbook.sheets[sheet]?.rows[r]?.[c] ?? '';
  }

  makeRef(sheet: number, r1: number, c1: number, r2: number = r1, c2: number = c1): RefValue {
    return makeRef(sheet, Math.max(0, r1), Math.max(0, c1), Math.max(0, r2), Math.max(0, c2));
  }

  materialize(value: Value): Scalar | ArrayValue {
    if (isRef(value)) {
      if (value.r1 === value.r2 && value.c1 === value.c2) return this.getCellValue(value.sheet, value.r1, value.c1);
      return this.resolveRef(value);
    }
    return value;
  }

  resolveRef(ref: RefValue): ArrayValue {
    const rows: Scalar[][] = [];
    const r1 = Math.max(0, ref.r1);
    const c1 = Math.max(0, ref.c1);
    const r2 = Math.max(r1, ref.r2);
    const c2 = Math.max(c1, ref.c2);
    if ((r2 - r1 + 1) * (c2 - c1 + 1) > 2_000_000) {
      throw new FormulaError('#NUM!', 'Reference range is too large');
    }
    for (let r = r1; r <= r2; r += 1) {
      const row: Scalar[] = [];
      for (let c = c1; c <= c2; c += 1) {
        row.push(this.getCellValue(ref.sheet, r, c));
      }
      rows.push(row);
    }
    return makeArray(rows);
  }

  parseReference(text: string, defaultSheet: number): Value {
    const trimmed = text.trim();
    if (!trimmed) throw new FormulaError('#REF!');
    // Defined name used inside INDIRECT.
    const nameDef = this.findDefinedName(trimmed);
    if (nameDef) return this.resolveDefinedName(nameDef.name, defaultSheet);
    let sheet = defaultSheet;
    let rest = trimmed;
    let match = /^'((?:[^']|'')+)'!(.+)$/.exec(trimmed);
    if (!match) match = /^([A-Za-z_][A-Za-z0-9_.]*)!(.+)$/.exec(trimmed);
    if (match) {
      const sheetName = match[1].replace(/''/g, "'");
      const idx = this.findSheet(sheetName);
      if (idx === null) throw new FormulaError('#REF!', `Unknown sheet ${sheetName}`);
      sheet = idx;
      rest = match[2];
    } else if (trimmed.includes('!')) {
      throw new FormulaError('#REF!');
    }
    // Whole column/row forms.
    const colRange = /^\$?([A-Za-z]{1,3})\s*:\s*\$?([A-Za-z]{1,3})$/.exec(rest);
    if (colRange) {
      const c1 = colIndexFromLetters(colRange[1]);
      const c2 = colIndexFromLetters(colRange[2]);
      return makeRef(sheet, 0, c1, Math.max(this.maxRow(sheet), 0), c2);
    }
    const rowRange = /^\$?(\d+)\s*:\s*\$?(\d+)$/.exec(rest);
    if (rowRange) {
      const r1 = Number(rowRange[1]) - 1;
      const r2 = Number(rowRange[2]) - 1;
      return makeRef(sheet, r1, 0, r2, Math.max(this.maxCol(sheet), 0));
    }
    const cellRange = /^(\$?[A-Za-z]{1,3}\$?\d+)\s*:\s*(\$?[A-Za-z]{1,3}\$?\d+)$/.exec(rest);
    if (cellRange) {
      const a = parseCellAddress(cellRange[1]);
      const b = parseCellAddress(cellRange[2]);
      if (!a || !b) throw new FormulaError('#REF!');
      return makeRef(sheet, a.r, a.c, b.r, b.c);
    }
    const single = CELL_REF_RE.exec(rest);
    if (!single || single[0].length !== rest.length) throw new FormulaError('#REF!');
    const addr = parseCellAddress(single[0]);
    if (!addr) throw new FormulaError('#REF!');
    return makeRef(sheet, addr.r, addr.c, addr.r, addr.c);
  }

  resolveName(name: string, defaultSheet: number): Value {
    const def = this.findDefinedName(name);
    if (!def) throw new FormulaError('#NAME?');
    return this.resolveDefinedName(def.name, defaultSheet);
  }

  /* ------------------------------ Core lookup ----------------------------- */

  private findDefinedName(name: string): { name: string; refersTo: string; sheet?: string } | undefined {
    const needle = name.trim().toLowerCase();
    return (this.workbook.definedNames || []).find((n) => n.name.toLowerCase() === needle);
  }

  private resolveDefinedName(name: string, defaultSheet: number): Value {
    const def = this.findDefinedName(name);
    if (!def) throw new FormulaError('#NAME?');
    let refersTo = def.refersTo.trim();
    if (refersTo.startsWith('=')) refersTo = refersTo.slice(1);
    // Try as a reference first when it looks like one.
    if (/^'?[A-Za-z_][A-Za-z0-9_. ']*'?!|^\$?[A-Za-z]{1,3}\$?\d+(\s*:\s*\$?[A-Za-z]{1,3}\$?\d+)?$/.test(refersTo)) {
      try {
        const sheetIdx = def.sheet && !refersTo.includes('!') ? (this.findSheet(def.sheet) ?? defaultSheet) : defaultSheet;
        return this.parseReference(refersTo, sheetIdx);
      } catch {
        // Fall through to expression evaluation (e.g. a formula name).
      }
    }
    let ast = this.nameAsts.get(name.toLowerCase());
    if (!ast) {
      try {
        ast = parseFormula(refersTo);
      } catch (err) {
        ast = err instanceof FormulaError ? err : new FormulaError('#NAME?');
      }
      this.nameAsts.set(name.toLowerCase(), ast);
    }
    if (ast instanceof FormulaError) throw ast;
    const root = this.currentRoot();
    return this.evalNode(ast, {
      sheet: root?.sheet ?? defaultSheet,
      row: root?.row ?? 0,
      col: root?.col ?? 0,
      nodes: root?.nodes ?? [],
      depth: (root?.depth ?? 0) + 1,
    });
  }

  private currentRoot(): EvalRoot | null {
    return this.rootStack[this.rootStack.length - 1] ?? null;
  }

  private rootStack: EvalRoot[] = [];

  /* --------------------------- Cell value lookup -------------------------- */

  getCellValue(sheet: number, r: number, c: number): Scalar {
    if (r < 0 || c < 0 || sheet < 0 || sheet >= this.workbook.sheets.length) return new FormulaError('#REF!');
    const id = cellId(sheet, r, c);
    const collector = this.activeCollectors[this.activeCollectors.length - 1];
    if (collector) collector.add(id);
    if (this.collectDeps) this.expressionDeps.add(id);
    if (this.cache.has(id)) return this.cache.get(id) as Scalar;
    const spill = this.spillCells.get(id);
    if (spill) {
      this.cache.set(id, spill.value);
      return spill.value;
    }
    const raw = this.getCellRaw(sheet, r, c);
    if (!raw.startsWith('=')) {
      if (raw === '' && this.spillCells.has(id)) {
        const s = this.spillCells.get(id)!;
        this.cache.set(id, s.value);
        return s.value;
      }
      const value = literalScalar(raw);
      this.cache.set(id, value);
      return value;
    }
    return this.evaluateFormulaCell(sheet, r, c);
  }

  private parseCellFormula(raw: string): Node | FormulaError {
    const cached = this.parsed.get(raw);
    if (cached) return cached;
    let node: Node | FormulaError;
    try {
      node = parseFormula(raw);
    } catch (err) {
      node = err instanceof FormulaError ? err : new FormulaError('#ERROR!');
    }
    if (this.parsed.size > 20000) this.parsed.clear();
    this.parsed.set(raw, node);
    return node;
  }

  private evaluateFormulaCell(sheet: number, r: number, c: number): Scalar {
    const id = cellId(sheet, r, c);
    if (this.activeStack.includes(id)) {
      this.recordCycle(id);
      if (this.options.iterative) return this.previousValues.get(id) ?? 0;
      const ref = `${this.sheetName(sheet)}!${addressOf(r, c)}`;
      throw new FormulaError('#CYCLE!', `Circular reference detected at ${ref}`, ref);
    }
    const raw = this.getCellRaw(sheet, r, c);
    const node = this.parseCellFormula(raw);
    if (node instanceof FormulaError) {
      this.cache.set(id, node);
      return node;
    }
    this.activeStack.push(id);
    const collector = new Set<string>();
    this.activeCollectors.push(collector);
    const root: EvalRoot = { sheet, row: r, col: c, nodes: [], depth: 0 };
    this.rootStack.push(root);
    try {
      let value = this.evalNode(node, root);
      // A formula may return a reference range; materialise it as an array.
      if (isRef(value)) {
        const ref = value;
        value = ref.r1 === ref.r2 && ref.c1 === ref.c2 ? this.getCellValue(ref.sheet, ref.r1, ref.c1) : this.resolveRef(ref);
      }
      let scalarResult: Scalar;
      if (isArrayValue(value)) {
        scalarResult = this.storeSpill(sheet, r, c, value);
      } else {
        scalarResult = value;
      }
      this.cache.set(id, scalarResult);
      this.deps.set(id, collector);
      return scalarResult;
    } catch (err) {
      const error = err instanceof FormulaError ? err : new FormulaError('#ERROR!');
      this.cache.set(id, error);
      this.deps.set(id, collector);
      return error;
    } finally {
      this.rootStack.pop();
      this.activeCollectors.pop();
      this.activeStack.pop();
    }
  }

  private storeSpill(sheet: number, r: number, c: number, array: ArrayValue): Scalar {
    const owner = cellId(sheet, r, c);
    const rows = array.rows;
    const cols = Math.max(0, ...rows.map((row) => row.length));
    const anchorValue = rows[0]?.[0] ?? '';
    // Check every target before writing any value.
    for (let dr = 0; dr < rows.length; dr += 1) {
      for (let dc = 0; dc < cols; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const target = cellId(sheet, r + dr, c + dc);
        const existingOwner = this.spillCells.get(target)?.owner;
        const raw = this.getCellRaw(sheet, r + dr, c + dc);
        if (existingOwner !== owner && (raw !== '' || existingOwner !== undefined)) {
          return new FormulaError('#SPILL!', `Spill range blocked at ${addressOf(r + dr, c + dc)}`);
        }
      }
    }
    for (let dr = 0; dr < rows.length; dr += 1) {
      for (let dc = 0; dc < cols; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const target = cellId(sheet, r + dr, c + dc);
        this.spillCells.set(target, { owner, value: rows[dr][dc] ?? '' });
        this.cache.delete(target);
      }
    }
    return anchorValue;
  }

  private recordCycle(repeatedId: string): void {
    const start = this.activeStack.indexOf(repeatedId);
    const cycleIds = [...this.activeStack.slice(start), repeatedId];
    const key = [...new Set(cycleIds)].sort().join('|');
    if (this.cycleKeys.has(key)) return;
    this.cycleKeys.add(key);
    const cells = cycleIds.map((id) => {
      const { sheet, r, c } = parseCellId(id);
      return `${this.sheetName(sheet)}!${addressOf(r, c)}`;
    });
    const first = parseCellId(cycleIds[0]);
    this.cycles.push({
      sheet: this.sheetName(first.sheet),
      sheetIndex: first.sheet,
      cells,
      references: cells,
    });
  }

  /* ------------------------------ Evaluator ------------------------------ */

  private evalNode(node: Node, root: EvalRoot): Value {
    switch (node.type) {
      case 'number':
        return node.value;
      case 'string':
        return node.value;
      case 'boolean':
        return node.value;
      case 'missing':
        return '';
      case 'error':
        return new FormulaError(node.code);
      case 'ref': {
        let sheet = root.sheet;
        if (node.sheet !== undefined) {
          const idx = this.findSheet(node.sheet);
          if (idx === null) throw new FormulaError('#REF!', `Unknown sheet ${node.sheet}`);
          sheet = idx;
        }
        return makeRef(sheet, node.r1, node.c1, node.r2, node.c2);
      }
      case 'name':
        return this.resolveName(node.name, root.sheet);
      case 'structRef':
        return this.resolveStructuredRef(node.table, node.spec, root.sheet, root.row);
      case 'array': {
        const rows: Scalar[][] = node.rows.map((row) =>
          row.map((item) => {
            const value = this.evalNode(item, root);
            if (isArrayValue(value)) return value.rows[0]?.[0] ?? '';
            if (isRef(value)) {
              const m = this.materialize(value);
              return isArrayValue(m) ? m.rows[0]?.[0] ?? '' : m;
            }
            return value;
          }),
        );
        return makeArray(rows);
      }
      case 'unary': {
        const operand = this.evalNode(node.arg, root);
        return this.mapUnary(operand, node.op, root);
      }
      case 'percent': {
        const operand = this.evalNode(node.arg, root);
        return this.mapUnary(operand, '%', root);
      }
      case 'binary': {
        const left = this.evalNode(node.left, root);
        const right = this.evalNode(node.right, root);
        return this.evalBinaryValue(node.op, left, right);
      }
      case 'call':
        return this.evalCall(node.name, node.args, root);
      default:
        throw new FormulaError('#ERROR!');
    }
  }

  private deref(value: Value): Scalar | ArrayValue {
    const m = this.materialize(value);
    return m as Scalar | ArrayValue;
  }

  private mapUnary(operand: Value, op: '-' | '+' | '%', root: EvalRoot): Value {
    const m = this.deref(operand);
    const apply = (v: Scalar): Scalar => {
      try {
        if (v instanceof FormulaError) return v;
        const n = scalarToNumberRaw(v);
        if (op === '-') return -n;
        if (op === '%') return n / 100;
        return n;
      } catch (err) {
        return err instanceof FormulaError ? err : new FormulaError('#VALUE!');
      }
    };
    if (isArrayValue(m)) return makeArray(m.rows.map((row) => row.map(apply)));
    return apply(m);
  }

  private evalBinaryValue(op: string, leftValue: Value, rightValue: Value): Value {
    const left = this.deref(leftValue);
    const right = this.deref(rightValue);
    if (isArrayValue(left) || isArrayValue(right)) {
      const lrows = isArrayValue(left) ? left.rows : [[left]];
      const rrows = isArrayValue(right) ? right.rows : [[right]];
      const rows = Math.max(lrows.length, rrows.length);
      const cols = Math.max(...lrows.map((r) => r.length), ...rrows.map((r) => r.length));
      const out: Scalar[][] = [];
      for (let r = 0; r < rows; r += 1) {
        const row: Scalar[] = [];
        for (let c = 0; c < cols; c += 1) {
          const lv = lrows[r]?.[c] ?? lrows[0]?.[c] ?? new FormulaError('#N/A');
          const rv = rrows[r]?.[c] ?? rrows[0]?.[c] ?? new FormulaError('#N/A');
          row.push(this.binaryScalar(op, lv, rv));
        }
        out.push(row);
      }
      return makeArray(out);
    }
    return this.binaryScalar(op, left, right);
  }

  private binaryScalar(op: string, left: Scalar, right: Scalar): Scalar {
    if (left instanceof FormulaError) return left;
    if (right instanceof FormulaError) return right;
    try {
      if (op === '&') return scalarToTextRaw(left) + scalarToTextRaw(right);
      if (op === '=' || op === '<>' || op === '<' || op === '<=' || op === '>' || op === '>=') {
        const leftNumeric = typeof left === 'number' || (typeof left === 'string' && left.trim() !== '' && Number.isFinite(Number(left)));
        const rightNumeric = typeof right === 'number' || (typeof right === 'string' && right.trim() !== '' && Number.isFinite(Number(right)));
        let cmp: number;
        if (leftNumeric && rightNumeric && typeof left !== 'boolean' && typeof right !== 'boolean') {
          cmp = Number(left) - Number(right);
        } else if (typeof left === 'boolean' && typeof right === 'boolean') {
          cmp = Number(left) - Number(right);
        } else if (typeof left === 'number' && typeof right === 'string') {
          cmp = String(left).localeCompare(right.toLowerCase());
        } else if (typeof right === 'number' && typeof left === 'string') {
          cmp = left.toLowerCase().localeCompare(String(right));
        } else {
          cmp = String(left).toLowerCase().localeCompare(String(right).toLowerCase());
        }
        switch (op) {
          case '=': return cmp === 0;
          case '<>': return cmp !== 0;
          case '<': return cmp < 0;
          case '<=': return cmp <= 0;
          case '>': return cmp > 0;
          default: return cmp >= 0;
        }
      }
      const a = scalarToNumberRaw(left);
      const b = scalarToNumberRaw(right);
      switch (op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/':
          if (b === 0) return new FormulaError('#DIV/0!');
          return a / b;
        case '^': {
          const result = a ** b;
          return Number.isFinite(result) ? result : new FormulaError('#NUM!');
        }
        default: return new FormulaError('#ERROR!');
      }
    } catch (err) {
      return err instanceof FormulaError ? err : new FormulaError('#VALUE!');
    }
  }

  private evalCall(name: string, argNodes: Node[], root: EvalRoot): Value {
    const lazy = (index: number): Value => {
      if (index >= argNodes.length) return '';
      const node = argNodes[index];
      if (node.type === 'missing') return '';
      return this.evalNode(node, root);
    };
    const scalarArg = (index: number): Scalar => {
      const v = lazy(index);
      const m = this.materialize(v);
      return isArrayValue(m) ? m.rows[0]?.[0] ?? '' : m;
    };
    const lazyTruthy = (value: Value): boolean => {
      const m = this.materialize(value);
      const s = isArrayValue(m) ? m.rows[0]?.[0] ?? '' : m;
      if (s instanceof FormulaError) throw s;
      return truthy(s);
    };

    switch (name) {
      case 'IF': {
        const cond = lazy(0);
        const test = lazyTruthy(cond);
        if (test) {
          if (argNodes.length < 2 || argNodes[1].type === 'missing') return true;
          return lazy(1);
        }
        if (argNodes.length < 3 || argNodes[2].type === 'missing') return false;
        return lazy(2);
      }
      case 'IFERROR': {
        try {
          const value = lazy(0);
          const m = this.materialize(value);
          if (m instanceof FormulaError) return lazy(1);
          if (isArrayValue(m)) {
            if (m.rows.some((row) => row.some((cell) => cell instanceof FormulaError))) {
              const fallbackValue = lazy(1);
              const fm = this.materialize(fallbackValue);
              const fallback: Scalar = isArrayValue(fm) ? fm.rows[0]?.[0] ?? '' : fm;
              return makeArray(m.rows.map((row) => row.map((cell) => (cell instanceof FormulaError ? fallback : cell))));
            }
          }
          return m;
        } catch (err) {
          if (err instanceof FormulaError) return lazy(1);
          throw err;
        }
      }
      case 'IFNA': {
        try {
          const value = lazy(0);
          const m = this.materialize(value);
          if (m instanceof FormulaError && m.code === '#N/A') return lazy(1);
          return m;
        } catch (err) {
          if (err instanceof FormulaError && err.code === '#N/A') return lazy(1);
          throw err;
        }
      }
      case 'IFS': {
        for (let i = 0; i + 1 < argNodes.length; i += 2) {
          if (lazyTruthy(lazy(i))) return lazy(i + 1);
        }
        return new FormulaError('#N/A');
      }
      case 'SWITCH': {
        const subject = scalarArg(0);
        const pairs = Math.floor((argNodes.length - 1) / 2);
        for (let i = 0; i < pairs; i += 1) {
          const candidate = scalarArg(1 + i * 2);
          const equal = this.binaryScalar('=', subject, candidate);
          if (equal === true) return lazy(2 + i * 2);
        }
        if ((argNodes.length - 1) % 2 === 1) return lazy(argNodes.length - 1);
        return new FormulaError('#N/A');
      }
      case 'CHOOSE': {
        const index = Math.floor(scalarToNumberRaw(scalarArg(0)));
        if (index < 1 || index >= argNodes.length) return new FormulaError('#VALUE!');
        return lazy(index);
      }
      default:
        break;
    }

    const impl = FUNCTION_IMPLS[name];
    if (!impl) {
      throw new FormulaError('#NAME?', `Unknown function ${name}`);
    }
    const args: Value[] = argNodes.map((node) => {
      if (node.type === 'missing') return '';
      return this.evalNode(node, root);
    });
    const result = impl(this, args);
    return result;
  }

  /* ----------------------- Structured table references -------------------- */

  private resolveStructuredRef(tableName: string, specRaw: string, defaultSheet: number, currentRow: number): RefValue {
    let found: { table: SpreadsheetTable; sheetIndex: number } | null = null;
    for (let i = 0; i < this.workbook.sheets.length; i += 1) {
      const sheet = this.workbook.sheets[i];
      for (const table of sheet.tables || []) {
        if (table.name.toLowerCase() === tableName.toLowerCase()) {
          if (!found || i === defaultSheet) found = { table, sheetIndex: i };
        }
      }
    }
    if (!found) throw new FormulaError('#NAME?', `Unknown table ${tableName}`);
    const { table, sheetIndex } = found;
    const ref = parseRangeRef(table.range);
    if (!ref) throw new FormulaError('#REF!');
    const headerRow = table.headerRow ? 1 : 0;
    const totalsRow = table.totalsRow ? 1 : 0;
    const dataR1 = ref.r1 + headerRow;
    const dataR2 = ref.r2 - totalsRow;

    const spec = specRaw.trim();
    const specLower = spec.toLowerCase();
    if (specLower === '#all' || specLower === '') {
      return makeRef(sheetIndex, ref.r1, ref.c1, ref.r2, ref.c2);
    }
    if (specLower === '#headers') return makeRef(sheetIndex, ref.r1, ref.c1, ref.r1, ref.c2);
    if (specLower === '#totals') {
      if (!table.totalsRow) throw new FormulaError('#REF!');
      return makeRef(sheetIndex, ref.r2, ref.c1, ref.r2, ref.c2);
    }
    if (specLower === '#data') return makeRef(sheetIndex, dataR1, ref.c1, dataR2, ref.c2);

    const isCurrentRow = spec.startsWith('@');
    const cleaned = spec.replace(/^@/, '');
    // Normalise nested [[#Data],[Column]] to tokens.
    const tokens = cleaned
      .replace(/^\[/, '')
      .replace(/\]$/, '')
      .split(/\]\s*,\s*\[/)
      .map((token) => token.replace(/^\[|\]$/g, '').replace(/^@/, '').trim())
      .filter(Boolean);
    let headerQualifier = false;
    let totalsQualifier = false;
    let dataQualifier = false;
    let columnName = '';
    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (lower === '#headers') headerQualifier = true;
      else if (lower === '#totals') totalsQualifier = true;
      else if (lower === '#data' || lower === '#all') dataQualifier = true;
      else if (lower === '#this row') dataQualifier = true;
      else columnName = token;
    }
    let c1 = ref.c1;
    let c2 = ref.c2;
    if (columnName) {
      const colNames = (table.columns || []).map((c) => c.name);
      if (!colNames.length) {
        // Derive from the sheet header row.
        for (let c = ref.c1; c <= ref.c2; c += 1) colNames.push((this.getCellRaw(sheetIndex, ref.r1, c) || `Column${c - ref.c1 + 1}`).trim());
      }
      const colIdx = colNames.findIndex((n) => n.toLowerCase() === columnName.toLowerCase());
      if (colIdx === -1) throw new FormulaError('#REF!', `Unknown column ${columnName}`);
      c1 = ref.c1 + colIdx;
      c2 = c1;
    }
    if (isCurrentRow) {
      if (currentRow < dataR1 || currentRow > dataR2) {
        throw new FormulaError('#VALUE!', 'Current row is outside the table data');
      }
      return makeRef(sheetIndex, currentRow, c1, currentRow, c2);
    }
    if (headerQualifier) return makeRef(sheetIndex, ref.r1, c1, ref.r1, c2);
    if (totalsQualifier) {
      if (!table.totalsRow) throw new FormulaError('#REF!');
      return makeRef(sheetIndex, ref.r2, c1, ref.r2, c2);
    }
    // #Data or a plain [Column] reference addresses the data body.
    void dataQualifier;
    return makeRef(sheetIndex, dataR1, c1, dataR2, c2);
  }

  /* ---------------------------- Recalculation ----------------------------- */

  private clearCalculation(keepSpills = false): void {
    this.cache.clear();
    if (!keepSpills) this.spillCells.clear();
    this.deps.clear();
    this.cycles = [];
    this.cycleKeys.clear();
    this.order = [];
    this.activeStack = [];
    this.activeCollectors = [];
    this.rootStack = [];
  }

  private formulaCellKeys(): string[] {
    const keys: string[] = [];
    this.workbook.sheets.forEach((sheet, sheetIdx) => {
      sheet.rows.forEach((row, r) => {
        row.forEach((raw, c) => {
          if (typeof raw === 'string' && raw.startsWith('=')) keys.push(cellId(sheetIdx, r, c));
        });
      });
    });
    return keys;
  }

  private computeAll(): void {
    for (const id of this.formulaCellKeys()) {
      const { sheet, r, c } = parseCellId(id);
      try {
        this.getCellValue(sheet, r, c);
      } catch (err) {
        this.cache.set(id, err instanceof FormulaError ? err : new FormulaError('#ERROR!'));
      }
    }
    // Same computation refreshes spilled targets that were blocked in pass 1.
    for (const id of this.formulaCellKeys()) {
      const { sheet, r, c } = parseCellId(id);
      const spill = this.spillCells.get(id);
      if (spill) this.cache.set(id, spill.value);
      else if (!this.cache.has(id)) this.cache.set(id, this.getCellValue(sheet, r, c));
    }
    this.order = this.computeOrder();
  }

  private computeOrder(): string[] {
    const formulaKeys = this.formulaCellKeys();
    const formulaSet = new Set(formulaKeys);
    const indegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();
    for (const key of formulaKeys) {
      indegree.set(key, 0);
      adjacency.set(key, []);
    }
    for (const key of formulaKeys) {
      for (const dep of this.deps.get(key) || []) {
        if (dep === key || !formulaSet.has(dep)) continue;
        adjacency.get(dep)!.push(key);
        indegree.set(key, (indegree.get(key) ?? 0) + 1);
      }
    }
    const queue = formulaKeys.filter((k) => (indegree.get(k) ?? 0) === 0);
    const out: string[] = [];
    while (queue.length) {
      const key = queue.shift()!;
      out.push(key);
      for (const next of adjacency.get(key) || []) {
        const remaining = (indegree.get(next) ?? 1) - 1;
        indegree.set(next, remaining);
        if (remaining === 0) queue.push(next);
      }
    }
    // Append cyclic cells so the order still covers every formula cell.
    for (const key of formulaKeys) if (!out.includes(key)) out.push(key);
    return out;
  }

  /** Recalculate the whole workbook. */
  recalc(): void {
    this.clearCalculation(false);
    this.iterationsUsed = 0;
    if (this.options.iterative) {
      this.evaluatingIterative = true;
      const maxIterations = Math.max(1, Math.min(10000, this.options.maxIterations ?? 100));
      const tolerance = this.options.tolerance ?? 1e-9;
      this.previousValues = new Map();
      for (const key of this.formulaCellKeys()) this.previousValues.set(key, 0);
      for (let iter = 1; iter <= maxIterations; iter += 1) {
        this.clearCalculation(false);
        this.computeAll();
        let maxDelta = 0;
        const next = new Map<string, Scalar>();
        for (const key of this.formulaCellKeys()) {
          const value = this.cache.get(key) ?? '';
          next.set(key, value);
          const prev = this.previousValues.get(key);
          if (typeof value === 'number' && typeof prev === 'number') {
            maxDelta = Math.max(maxDelta, Math.abs(value - prev));
          } else if (value !== prev) maxDelta = Infinity;
        }
        this.previousValues = next;
        this.iterationsUsed = iter;
        if (maxDelta <= tolerance) break;
      }
      this.evaluatingIterative = false;
      // Final pass computes dependency order with converged previous values.
      const converged = new Map(this.previousValues);
      this.clearCalculation(false);
      this.previousValues = converged;
      this.computeAll();
      return;
    }
    this.computeAll();
  }

  /** Recalculate only cells affected by a change, using the dependency graph. */
  recalcFrom(changed: { sheet: number; r: number; c: number }[]): string[] {
    if (!this.order.length) this.recalc();
    const changedIds = new Set(changed.map((item) => cellId(item.sheet, item.r, item.c)));
    // Find transitive dependents from cached dependency map.
    const affected = new Set<string>();
    let added = true;
    while (added) {
      added = false;
      for (const [key, deps] of this.deps) {
        if (affected.has(key)) continue;
        let hit = false;
        for (const dep of deps) {
          if (changedIds.has(dep) || affected.has(dep)) {
            hit = true;
            break;
          }
        }
        if (hit) {
          affected.add(key);
          added = true;
        }
      }
    }
    // The changed cells themselves may be plain values; drop their cached values too.
    for (const id of changedIds) {
      this.cache.delete(id);
      this.spillCells.delete(id);
      for (const [target, spill] of [...this.spillCells]) {
        if (spill.owner === id) {
          this.spillCells.delete(target);
          this.cache.delete(target);
        }
      }
    }
    // Simple reliable strategy: clear only affected cells and their spills, then evaluate.
    for (const key of affected) {
      this.cache.delete(key);
      this.spillCells.delete(key);
      for (const [target, spill] of [...this.spillCells]) {
        if (spill.owner === key) {
          this.spillCells.delete(target);
          this.cache.delete(target);
        }
      }
    }
    const evaluated: string[] = [];
    for (const key of this.order) {
      if (!affected.has(key)) continue;
      const { sheet, r, c } = parseCellId(key);
      this.evaluateFormulaCell(sheet, r, c);
      evaluated.push(key);
    }
    return evaluated;
  }

  /* --------------------------- Public queries ----------------------------- */

  getFormulaValue(sheetIndex: number, row: number, col: number): Scalar {
    if (this.cache.size === 0 && this.formulaCellKeys().length) this.recalc();
    return this.getCellValue(sheetIndex, row, col);
  }

  getDisplay(sheetIndex: number, row: number, col: number): string {
    const raw = this.getCellRaw(sheetIndex, row, col);
    if (raw === '') {
      // A spilled cell has no raw formula but may hold a computed value.
      const spill = this.spillCells.get(cellId(sheetIndex, row, col));
      if (!spill) return '';
    }
    const value = this.getFormulaValue(sheetIndex, row, col);
    if (value instanceof FormulaError) return value.code;
    const sheet = this.workbook.sheets[sheetIndex];
    const format = sheet ? getCellFormat(sheet, row, col) : {};
    if (typeof value === 'number') return formatValue(value, format.numFmt);
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    return String(value);
  }

  /** Get the computed grid for a sheet as display strings. */
  getSheetDisplay(sheetIndex: number, rows: number, cols: number): string[][] {
    const out: string[][] = [];
    for (let r = 0; r < rows; r += 1) {
      const row: string[] = [];
      for (let c = 0; c < cols; c += 1) row.push(this.getDisplay(sheetIndex, r, c));
      out.push(row);
    }
    return out;
  }

  /** Evaluate a standalone expression without caching it in the workbook. */
  evaluateFormula(expression: string, sheetIndex = 0, row = 0, col = 0): Scalar | ArrayValue {
    const trimmed = expression.trim();
    const node = parseFormula(trimmed);
    const savedCollect = this.collectDeps;
    const savedStack = this.activeStack;
    const savedCollectors = this.activeCollectors;
    this.activeStack = [];
    this.activeCollectors = [];
    this.rootStack = this.rootStack || [];
    const root: EvalRoot = { sheet: sheetIndex, row, col, nodes: [], depth: 0 };
    this.rootStack.push(root);
    try {
      let value = this.evalNode(node, root);
      if (isRef(value)) {
        const ref = value;
        value = ref.r1 === ref.r2 && ref.c1 === ref.c2 ? this.getCellValue(ref.sheet, ref.r1, ref.c1) : this.resolveRef(ref);
      }
      if (isArrayValue(value)) return value;
      return value;
    } catch (err) {
      return err instanceof FormulaError ? err : new FormulaError('#ERROR!');
    } finally {
      this.rootStack.pop();
      this.activeStack = savedStack;
      this.activeCollectors = savedCollectors;
      this.collectDeps = savedCollect;
    }
  }

  /** Evaluate a formula located at a given cell. */
  evaluateCellFormula(sheetIndex: number, row: number, col: number, expression: string): Scalar | ArrayValue {
    const node = parseFormula(expression);
    const savedStack = this.activeStack;
    const savedCollectors = this.activeCollectors;
    this.activeStack = savedStack;
    this.activeCollectors = savedCollectors;
    const root: EvalRoot = { sheet: sheetIndex, row, col, nodes: [], depth: 0 };
    this.rootStack.push(root);
    try {
      let value = this.evalNode(node, root);
      if (isRef(value)) {
        const ref = value;
        value = ref.r1 === ref.r2 && ref.c1 === ref.c2 ? this.getCellValue(ref.sheet, ref.r1, ref.c1) : this.resolveRef(ref);
      }
      if (isArrayValue(value)) return value;
      return value;
    } catch (err) {
      return err instanceof FormulaError ? err : new FormulaError('#ERROR!');
    } finally {
      this.rootStack.pop();
    }
  }

  /** Return all cells referenced by the formula in (sheet, row, col). */
  getDependencies(sheet: number, row: number, col: number): { sheet: number; r: number; c: number }[] {
    if (this.cache.size === 0 && this.formulaCellKeys().length) this.recalc();
    const key = cellId(sheet, row, col);
    if (!this.deps.has(key)) {
      const raw = this.getCellRaw(sheet, row, col);
      if (raw.startsWith('=')) {
        // Evaluate only this cell to populate its dependency set.
        this.cache.delete(key);
        this.evaluateFormulaCell(sheet, row, col);
      }
    }
    return Array.from(this.deps.get(key) || []).map(parseCellId);
  }

  /** Return formula cells that depend directly on (sheet, row, col). */
  getDependents(sheet: number, row: number, col: number): { sheet: number; r: number; c: number }[] {
    if (this.cache.size === 0 && this.formulaCellKeys().length) this.recalc();
    const target = cellId(sheet, row, col);
    const out: { sheet: number; r: number; c: number }[] = [];
    for (const [key, deps] of this.deps) {
      if (deps.has(target)) out.push(parseCellId(key));
    }
    return out;
  }

  getEvaluationOrder(): string[] {
    if (!this.order.length && this.formulaCellKeys().length) this.recalc();
    return [...this.order];
  }

  findCircularReferences(): CircularReference[] {
    if (this.cache.size === 0 && this.formulaCellKeys().length) this.recalc();
    return [...this.cycles];
  }

  getComputed(sheet: number, row: number, col: number): CellComputed {
    const raw = this.getCellRaw(sheet, row, col);
    const value = this.getFormulaValue(sheet, row, col);
    const spill = this.spillCells.get(cellId(sheet, row, col));
    return {
      value,
      display: this.getDisplay(sheet, row, col),
      formula: raw.startsWith('='),
      error: value instanceof FormulaError ? value.code : undefined,
      spillOrigin: spill ? parseCellId(spill.owner) : undefined,
    };
  }

  getSpillCells(sheet: number): Record<string, string> {
    const out: Record<string, string> = {};
    const prefix = `${sheet}:`;
    for (const [key, value] of this.spillCells) {
      if (!key.startsWith(prefix)) continue;
      const { r, c } = parseCellId(key);
      out[`${r}:${c}`] = addressOf(parseCellId(value.owner).r, parseCellId(value.owner).c);
    }
    return out;
  }
}

export function createFormulaEngine(workbook: WorkbookData, options: RecalcOptions = {}): FormulaEngine {
  const engine = new FormulaEngine(workbook, options);
  engine.recalc();
  return engine;
}

export { FUNCTION_NAMES, FUNCTION_SIGNATURES };

/** Return autocomplete candidates for a partial formula (after "="). */
export function formulaAutocomplete(prefix: string, limit = 12): { name: string; signature: string }[] {
  const needle = prefix.replace(/^=/, '').trim().toUpperCase();
  // Only suggest while typing a function name (no opening parenthesis yet).
  if (/[0-9(]$/.test(needle)) return [];
  const matches = FUNCTION_NAMES.filter((name) => (needle ? name.startsWith(needle) : true)).slice(0, limit);
  return matches.map((name) => ({ name, signature: FUNCTION_SIGNATURES[name] || `${name}(…)` }));
}

/** Convenience helper used by tests and UI: evaluate a single cell in rows. */
export function evaluateCellInWorkbook(workbook: WorkbookData, sheet: number, row: number, col: number): string {
  const engine = new FormulaEngine(workbook);
  engine.recalc();
  return engine.getDisplay(sheet, row, col);
}
