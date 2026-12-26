/** HI-owned pivot table aggregation engine (OF-16). */
import type { FormulaEngine } from './formula.ts';
import { FormulaError } from './formula-types.ts';
import { serialParts, toDateSerialFromValue, variance } from './formula-types.ts';
import {
  addressOf,
  parseRangeRef,
  setCellRaw,
  type PivotAggregate,
  type PivotFieldSpec,
  type PivotShowAs,
  type PivotSpec,
  type PivotValueSpec,
  type WorkbookData,
} from './model.ts';

export interface PivotOutputColumn {
  labels: string[];
  valueSpec: PivotValueSpec;
  columnKey: string;
  valueIndex: number;
}

export interface PivotResultRow {
  key: string;
  labels: string[];
  values: (number | null)[];
  total: number | null;
}

export interface PivotResult {
  pivotId: string;
  name: string;
  rowFieldLabels: string[];
  columnFieldLabels: string[];
  columns: PivotOutputColumn[];
  rows: PivotResultRow[];
  grandTotals: (number | null)[];
  grandTotal: number | null;
  sourceRowCount: number;
  refreshedAt: string;
}

interface SourceData {
  headers: string[];
  records: Record<string, unknown>[];
}

function cellToPrimitive(value: unknown): unknown {
  if (value instanceof FormulaError) return value.code;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return '';
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
    if (/^(TRUE|FALSE)$/i.test(trimmed)) return trimmed.toUpperCase() === 'TRUE';
    return value;
  }
  return value;
}

function readSource(engine: FormulaEngine, spec: PivotSpec): SourceData {
  const sheetIdx = engine.findSheet(spec.sourceSheet);
  if (sheetIdx === null) throw new Error(`Pivot source sheet not found: ${spec.sourceSheet}`);
  const ref = parseRangeRef(spec.sourceRange);
  if (!ref) throw new Error(`Invalid pivot source range: ${spec.sourceRange}`);
  const headers: string[] = [];
  for (let c = ref.c1; c <= ref.c2; c += 1) {
    headers.push((engine.getCellRaw(sheetIdx, ref.r1, c) || `Column${c - ref.c1 + 1}`).trim());
  }
  // Map header -> column index (keep duplicate headers distinct by suffixing).
  const uniqueHeaders: string[] = [];
  const seen = new Map<string, number>();
  for (const header of headers) {
    const base = header || 'Column';
    const count = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), count + 1);
    uniqueHeaders.push(count === 0 ? base : `${base}_${count + 1}`);
  }
  const records: Record<string, unknown>[] = [];
  for (let r = ref.r1 + 1; r <= ref.r2; r += 1) {
    const record: Record<string, unknown> = {};
    let any = false;
    for (let c = ref.c1; c <= ref.c2; c += 1) {
      const value = engine.getFormulaValue(sheetIdx, r, c);
      const prim = cellToPrimitive(value);
      record[uniqueHeaders[c - ref.c1]] = prim;
      if (prim !== '' && prim !== null && prim !== undefined) any = true;
    }
    if (any) records.push(record);
  }
  return { headers: uniqueHeaders, records };
}

export function groupPivotValue(value: unknown, field: PivotFieldSpec): string {
  if (value === '' || value === null || value === undefined) return '(blank)';
  if (!field.group) return String(value);
  if (field.group === 'number') {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return '(blank)';
    const interval = Math.max(1, field.interval || 10);
    const bucket = Math.floor(n / interval) * interval;
    return `${bucket}–${bucket + interval - 1}`;
  }
  let serial: number;
  try {
    serial = toDateSerialFromValue(typeof value === 'number' ? value : String(value));
  } catch {
    return String(value);
  }
  const parts = serialParts(Math.floor(serial));
  const mm = String(parts.month).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  switch (field.group) {
    case 'year':
      return String(parts.year);
    case 'quarter':
      return `${parts.year} Q${Math.floor((parts.month - 1) / 3) + 1}`;
    case 'month':
      return `${parts.year}-${mm}`;
    case 'day':
      return `${parts.year}-${mm}-${dd}`;
    default:
      return String(value);
  }
}

function aggregate(values: unknown[], aggregate: PivotAggregate): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const nonEmpty = values.filter((v) => v !== '' && v !== null && v !== undefined);
  switch (aggregate) {
    case 'sum':
      return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
    case 'count':
      return nums.length;
    case 'counta':
      return nonEmpty.length;
    case 'average':
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    case 'min':
      return nums.length ? Math.min(...nums) : null;
    case 'max':
      return nums.length ? Math.max(...nums) : null;
    case 'product':
      return nums.length ? nums.reduce((a, b) => a * b, 1) : null;
    case 'stdev':
      try {
        return Math.sqrt(variance(nums, true));
      } catch {
        return null;
      }
    case 'var':
      try {
        return variance(nums, true);
      } catch {
        return null;
      }
    default:
      return null;
  }
}

function combosFor(records: Record<string, unknown>[], fields: PivotFieldSpec[]): { key: string; labels: string[] }[] {
  if (!fields.length) return [{ key: '', labels: [] }];
  const keys = new Map<string, string[]>();
  for (const record of records) {
    const labels = fields.map((field) => groupPivotValue(record[field.field], field));
    const key = labels.join('\u001f');
    if (!keys.has(key)) keys.set(key, labels);
  }
  return Array.from(keys.entries())
    .map(([key, labels]) => ({ key, labels }))
    .sort((a, b) => a.labels.join('\u001f').localeCompare(b.labels.join('\u001f'), undefined, { numeric: true }));
}

/** Compute a pivot table result from current workbook data. */
export function computePivot(workbook: WorkbookData, spec: PivotSpec, engine?: FormulaEngine): PivotResult {
  // Import lazily to avoid a cycle at module load.
  const eng = engine || createEngine(workbook);
  const source = readSource(eng, spec);
  let records = source.records;
  for (const filter of spec.filters || []) {
    if (!filter.values || !filter.values.length) continue;
    const allowed = new Set(filter.values.map((v) => String(v)));
    records = records.filter((record) => allowed.has(String(record[filter.field] ?? '')));
  }
  const rowCombos = combosFor(records, spec.rows);
  const columnCombos = combosFor(records, spec.columns);
  const outputColumns: PivotOutputColumn[] = [];
  columnCombos.forEach((combo) => {
    spec.values.forEach((valueSpec, valueIndex) => {
      outputColumns.push({
        labels: [...combo.labels, valueSpec.field],
        valueSpec,
        columnKey: combo.key,
        valueIndex,
      });
    });
  });

  const rowMap = new Map<string, string[]>(rowCombos.map((c) => [c.key, c.labels]));
  const colMap = new Map<string, string[]>(columnCombos.map((c) => [c.key, c.labels]));

  // Collect raw values per row/column/value field.
  const buckets = new Map<string, unknown[]>();
  const bucketKey = (rowKey: string, colKey: string, field: string): string => `${rowKey}\u001e${colKey}\u001e${field}`;
  for (const record of records) {
    const rowKey = spec.rows.length ? spec.rows.map((f) => groupPivotValue(record[f.field], f)).join('\u001f') : '';
    const colKey = spec.columns.length ? spec.columns.map((f) => groupPivotValue(record[f.field], f)).join('\u001f') : '';
    if (!rowMap.has(rowKey)) rowMap.set(rowKey, spec.rows.map((f) => groupPivotValue(record[f.field], f)));
    if (!colMap.has(colKey)) colMap.set(colKey, spec.columns.map((f) => groupPivotValue(record[f.field], f)));
    for (const valueSpec of spec.values) {
      const k = bucketKey(rowKey, colKey, valueSpec.field);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(record[valueSpec.field]);
    }
  }

  const sortedRowKeys = Array.from(rowMap.keys()).sort((a, b) => {
    const al = rowMap.get(a) || [];
    const bl = rowMap.get(b) || [];
    return al.join('\u001f').localeCompare(bl.join('\u001f'), undefined, { numeric: true });
  });
  const sortedColCombos = Array.from(colMap.entries())
    .map(([key, labels]) => ({ key, labels }))
    .sort((a, b) => a.labels.join('\u001f').localeCompare(b.labels.join('\u001f'), undefined, { numeric: true }));

  // Ensure columns are ordered identically to sorted column combos.
  const orderedColumns: PivotOutputColumn[] = [];
  sortedColCombos.forEach((combo) => {
    spec.values.forEach((valueSpec, valueIndex) => {
      orderedColumns.push({ labels: [...combo.labels, valueSpec.field], valueSpec, columnKey: combo.key, valueIndex });
    });
  });

  const valueCount = spec.values.length;
  const colCount = orderedColumns.length;
  const rawMatrix: (number | null)[][] = sortedRowKeys.map((rowKey) =>
    orderedColumns.map((col) => aggregate(buckets.get(bucketKey(rowKey, col.columnKey, col.valueSpec.field)) || [], col.valueSpec.aggregate)),
  );
  const rowTotals: (number | null)[] = sortedRowKeys.map((rowKey) => {
    if (!valueCount) return null;
    // Row total for the first value specification (additional values add columns but one total per row is shown for the first).
    const field = spec.values[0];
    const rowRecords = records.filter((record) => (spec.rows.length ? spec.rows.map((f) => groupPivotValue(record[f.field], f)).join('\u001f') : '') === rowKey);
    return aggregate(rowRecords.map((record) => record[field.field]), field.aggregate);
  });
  const colGrandTotals: (number | null)[] = orderedColumns.map((col) => {
    const all: unknown[] = [];
    for (const rowKey of sortedRowKeys) all.push(...(buckets.get(bucketKey(rowKey, col.columnKey, col.valueSpec.field)) || []));
    return aggregate(all, col.valueSpec.aggregate);
  });
  const grandTotal = valueCount
    ? aggregate(records.map((record) => record[spec.values[0].field]), spec.values[0].aggregate)
    : null;

  // Apply showAs transformations per value specification.
  const resultRows: PivotResultRow[] = sortedRowKeys.map((rowKey, rowIndex) => ({
    key: rowKey,
    labels: rowMap.get(rowKey) || [],
    values: [...rawMatrix[rowIndex]],
    total: rowTotals[rowIndex],
  }));

  const valueGrandTotals: (number | null)[] = spec.values.map((valueSpec) => aggregate(records.map((record) => record[valueSpec.field]), valueSpec.aggregate));
  for (let colIndex = 0; colIndex < colCount; colIndex += 1) {
    const col = orderedColumns[colIndex];
    const showAs: PivotShowAs = col.valueSpec.showAs || 'value';
    if (showAs === 'value') continue;
    if (showAs === 'percentOfGrandTotal') {
      const gt = valueGrandTotals[col.valueIndex];
      for (const row of resultRows) {
        const v = row.values[colIndex];
        row.values[colIndex] = v === null || !gt ? null : (v / gt) * 100;
      }
      continue;
    }
    if (showAs === 'percentOfColumn') {
      const ct = colGrandTotals[colIndex];
      for (const row of resultRows) {
        const v = row.values[colIndex];
        row.values[colIndex] = v === null || !ct ? null : (v / ct) * 100;
      }
      continue;
    }
    if (showAs === 'percentOfRow') {
      for (const row of resultRows) {
        const rowTotal = row.total;
        const v = row.values[colIndex];
        row.values[colIndex] = v === null || !rowTotal ? null : (v / rowTotal) * 100;
      }
      continue;
    }
    if (showAs === 'runningTotal') {
      let running = 0;
      for (const row of resultRows) {
        const v = row.values[colIndex];
        if (v !== null) running += v;
        row.values[colIndex] = v === null ? null : running;
      }
      continue;
    }
    if (showAs === 'differenceFrom') {
      let previous: number | null = null;
      for (const row of resultRows) {
        const v = row.values[colIndex];
        if (v === null) continue;
        const diff = previous === null ? 0 : v - previous;
        previous = v;
        row.values[colIndex] = diff;
      }
      continue;
    }
    if (showAs === 'rank') {
      const values = resultRows.map((row) => row.values[colIndex]).filter((v): v is number => v !== null);
      const sorted = [...values].sort((a, b) => b - a);
      for (const row of resultRows) {
        const v = row.values[colIndex];
        row.values[colIndex] = v === null ? null : sorted.indexOf(v) + 1;
      }
    }
  }
  // Also apply showAs to column grand totals for percentOfGrandTotal.
  const finalColGrandTotals = colGrandTotals.map((total, colIndex) => {
    const showAs = orderedColumns[colIndex].valueSpec.showAs || 'value';
    if (showAs === 'percentOfGrandTotal' && total !== null) {
      const gt = valueGrandTotals[orderedColumns[colIndex].valueIndex];
      return gt ? (total / gt) * 100 : null;
    }
    return total;
  });

  return {
    pivotId: spec.id,
    name: spec.name,
    rowFieldLabels: spec.rows.map((f) => `${f.field}${f.group ? ` (${f.group})` : ''}`),
    columnFieldLabels: spec.columns.map((f) => `${f.field}${f.group ? ` (${f.group})` : ''}`),
    columns: orderedColumns,
    rows: resultRows,
    grandTotals: finalColGrandTotals,
    grandTotal,
    sourceRowCount: records.length,
    refreshedAt: new Date().toISOString(),
  };
}

import { FormulaEngine as EngineClass } from './formula.ts';

function createEngine(workbook: WorkbookData): FormulaEngine {
  const engine = new EngineClass(workbook);
  engine.recalc();
  return engine;
}

/** Refresh a pivot by id across the workbook. */
export function refreshPivot(workbook: WorkbookData, pivotId: string, engine?: FormulaEngine): PivotResult {
  for (const sheet of workbook.sheets) {
    for (const pivot of sheet.pivots || []) {
      if (pivot.id === pivotId) {
        const result = computePivot(workbook, pivot, engine);
        return result;
      }
    }
  }
  throw new Error(`Pivot table not found: ${pivotId}`);
}

export function refreshAllPivots(workbook: WorkbookData, engine?: FormulaEngine): PivotResult[] {
  const eng = engine || createEngine(workbook);
  const results: PivotResult[] = [];
  for (const sheet of workbook.sheets) {
    for (const pivot of sheet.pivots || []) {
      const result = computePivot(workbook, pivot, eng);
      results.push(result);
    }
  }
  return results;
}

/** Write a computed pivot result into a sheet at the pivot anchor (raw values). */
export function writePivotResultToSheet(workbook: WorkbookData, spec: PivotSpec, result: PivotResult): void {
  const sheet = workbook.sheets.find((s) => s.name === spec.sheet);
  if (!sheet) throw new Error(`Pivot target sheet not found: ${spec.sheet}`);
  const anchor = parseRangeRef(spec.anchor || 'A1');
  if (!anchor) throw new Error('Invalid pivot anchor');
  let r = anchor.r1;
  const c0 = anchor.c1;
  // Header row.
  let c = c0;
  for (const label of result.rowFieldLabels) {
    setCellRaw(sheet, r, c, label);
    c += 1;
  }
  for (const col of result.columns) setCellRaw(sheet, r, c++, col.labels.join(' / '));
  setCellRaw(sheet, r, c, 'Grand Total');
  r += 1;
  for (const row of result.rows) {
    c = c0;
    for (const label of row.labels) setCellRaw(sheet, r, c++, label);
    for (const value of row.values) setCellRaw(sheet, r, c++, value === null ? '' : String(value));
    setCellRaw(sheet, r, c, row.total === null ? '' : String(row.total));
    r += 1;
  }
  c = c0;
  for (let i = 0; i < result.rowFieldLabels.length; i += 1) {
    setCellRaw(sheet, r, c++, 'Grand Total');
  }
  for (const value of result.grandTotals) setCellRaw(sheet, r, c++, value === null ? '' : String(value));
  setCellRaw(sheet, r, c, result.grandTotal === null ? '' : String(result.grandTotal));
  void addressOf;
}

export function createPivotSpec(
  sheet: string,
  sourceSheet: string,
  sourceRange: string,
  rows: PivotFieldSpec[],
  columns: PivotFieldSpec[],
  values: PivotValueSpec[],
  options: Partial<PivotSpec> = {},
): PivotSpec {
  return {
    id: options.id || `pivot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: options.name || 'PivotTable',
    sheet,
    sourceSheet,
    sourceRange,
    rows,
    columns,
    values,
    filters: options.filters,
    anchor: options.anchor || 'A1',
  };
}
