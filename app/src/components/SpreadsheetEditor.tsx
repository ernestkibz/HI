import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { base64ToBytes, bytesToBase64, backend } from '../lib/backend';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';
import type { FileEntry } from '../lib/types';
import {
  addSheet,
  addressOf,
  cloneWorkbook,
  createTableFromRange,
  createWorkbook,
  deleteDefinedName,
  deleteSheet,
  getCellFormat,
  getCellRaw,
  moveSheet,
  parseCellAddress,
  parseRangeRef,
  patchCellFormat,
  rangeFromCells,
  renameSheet,
  setCellFormat,
  setCellRaw,
  setDefinedName,
  setSheetColor,
  setSheetHidden,
  type ChartSpec,
  type ConditionalFormatRule,
  type ConditionalRuleType,
  type DataValidation,
  type SheetData,
  type WorkbookData,
} from '../lib/spreadsheet/model.ts';
import {
  FormulaEngine,
  FUNCTION_NAMES,
  FUNCTION_SIGNATURES,
  formulaAutocomplete,
} from '../lib/spreadsheet/formula.ts';
import { BUILTIN_NUMBER_FORMATS } from '../lib/spreadsheet/number-format.ts';
import { evaluateConditionalFormatting } from '../lib/spreadsheet/conditional.ts';
import {
  addConditionalRule,
  removeConditionalRule,
  reorderConditionalRules,
} from '../lib/spreadsheet/conditional.ts';
import {
  addDataValidation,
  addSparkline,
  circleInvalidData,
  computeAutoFilter,
  computeSparklineValues,
  removeDataValidation,
  removeSparkline,
  renderSparklineSvg,
  sortSheetRange,
  validateCellValue,
} from '../lib/spreadsheet/data-ops.ts';
import {
  chartSvgToPngDataUrl,
  createChart,
  renderChartSvg,
} from '../lib/spreadsheet/charts.ts';
import {
  computePivot,
  createPivotSpec,
  refreshPivot,
  refreshAllPivots,
  writePivotResultToSheet,
} from '../lib/spreadsheet/pivot.ts';
import {
  exportWorkbookPdf,
  layoutPrintPages,
  renderPrintPreviewHtml,
} from '../lib/spreadsheet/print.ts';
import { extOf, readWorkbookFromBytes, writeWorkbookBytes } from '../lib/office-sheets.ts';
import '../styles/spreadsheet.css';

type Panel = 'home' | 'insert' | 'data' | 'formulas' | 'print';
type RangeSel = { r1: number; c1: number; r2: number; c2: number };

const PANELS: { id: Panel; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'insert', label: 'Insert' },
  { id: 'data', label: 'Data' },
  { id: 'formulas', label: 'Formulas' },
  { id: 'print', label: 'Print' },
];

const CHART_TYPES: { value: ChartSpec['type']; label: string }[] = [
  { value: 'column', label: 'Column' },
  { value: 'bar', label: 'Bar' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Pie' },
  { value: 'doughnut', label: 'Doughnut' },
  { value: 'scatter', label: 'Scatter' },
  { value: 'radar', label: 'Radar' },
  { value: 'combo', label: 'Combo' },
];

const CF_TYPES: { value: ConditionalRuleType; label: string }[] = [
  { value: 'greaterThan', label: 'Greater than' },
  { value: 'lessThan', label: 'Less than' },
  { value: 'between', label: 'Between' },
  { value: 'equalTo', label: 'Equal to' },
  { value: 'textContains', label: 'Text contains' },
  { value: 'duplicate', label: 'Duplicate values' },
  { value: 'unique', label: 'Unique values' },
  { value: 'top10', label: 'Top N' },
  { value: 'bottom10', label: 'Bottom N' },
  { value: 'aboveAverage', label: 'Above average' },
  { value: 'belowAverage', label: 'Below average' },
  { value: 'dataBar', label: 'Data bar' },
  { value: 'colorScale', label: '3-color scale' },
  { value: 'iconSet', label: 'Icon set' },
  { value: 'formula', label: 'Formula' },
];

function colorInput(color: string | undefined): string {
  if (!color) return '#ffffff';
  const hex = color.replace('#', '');
  const six = hex.length === 8 ? hex.slice(2) : hex;
  return /^[0-9a-fA-F]{6}$/.test(six) ? `#${six}` : '#ffffff';
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function padRange(range: RangeSel): string {
  return rangeFromCells(range.r1, range.c1, range.r2, range.c2);
}

export function SpreadsheetEditor({
  workspace,
  files,
  path,
  onPick,
}: {
  workspace: string;
  files: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify, refreshWorkspaceFiles, addRecent } = useApp();
  const [workbook, setWorkbookState] = useState<WorkbookData>(() => createWorkbook('xlsx'));
  const [savedJson, setSavedJson] = useState<string>('');
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [active, setActive] = useState({ r: 0, c: 0 });
  const [rangeEnd, setRangeEnd] = useState({ r: 0, c: 0 });
  const [formulaInput, setFormulaInput] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [panel, setPanel] = useState<Panel>('home');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [selectedChartId, setSelectedChartId] = useState<string | null>(null);
  const [selectedPivotId, setSelectedPivotId] = useState<string | null>(null);
  const [funcSearch, setFuncSearch] = useState('');
  const [nameBox, setNameBox] = useState('A1');

  // Shared editor drafts.
  const [sortDraft, setSortDraft] = useState({ column: 1, order: 'asc' as 'asc' | 'desc', hasHeader: true });
  const [filterRange, setFilterRange] = useState('');
  const [filterText, setFilterText] = useState('');
  const [tableName, setTableName] = useState('Table1');
  const [cfDraft, setCfDraft] = useState({
    type: 'greaterThan' as ConditionalRuleType,
    range: '',
    value1: '0',
    value2: '100',
    text: '',
    fill: '#ffc7ce',
    textColor: '#9c0006',
    bold: true,
    topN: 10,
    iconSet: '3TrafficLights',
    stopIfTrue: false,
    ruleFormula: '=A1>0',
  });
  const [dvDraft, setDvDraft] = useState({
    type: 'whole' as DataValidation['type'],
    operator: 'between' as NonNullable<DataValidation['operator']>,
    range: '',
    formula1: '0',
    formula2: '100',
    errorTitle: 'Invalid entry',
    errorMessage: '',
    errorStyle: 'stop' as NonNullable<DataValidation['errorStyle']>,
    allowBlank: true,
  });
  const [chartDraft, setChartDraft] = useState({
    type: 'column' as ChartSpec['type'],
    title: 'Chart',
    valuesRange: '',
    categoriesRange: '',
    dataLabels: true,
    trendline: '' as '' | 'linear' | 'exponential',
    stacked: false,
  });
  const [sparkDraft, setSparkDraft] = useState({ cell: '', range: '', type: 'line' as 'line' | 'column' | 'winloss' });
  const [pivotDraft, setPivotDraft] = useState({
    name: 'Pivot',
    sourceRange: '',
    rowField: '',
    columnField: '',
    valueField: '',
    aggregate: 'sum' as 'sum' | 'count' | 'average' | 'min' | 'max',
    showAs: 'value' as 'value' | 'percentOfGrandTotal' | 'percentOfRow' | 'percentOfColumn' | 'runningTotal',
  });
  const [nameDraft, setNameDraft] = useState({ name: '', refersTo: '' });

  const workbookRef = useRef(workbook);
  const historyRef = useRef<{ undo: WorkbookData[]; redo: WorkbookData[] }>({ undo: [], redo: [] });
  const formulaRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const csvImportRef = useRef<HTMLInputElement>(null);
  const loadingRef = useRef(false);

  const sheet: SheetData = workbook.sheets[activeSheetIdx] ?? workbook.sheets[0] ?? { name: 'Sheet1', rows: [['']] };
  const dirty = useMemo(() => JSON.stringify(workbook) !== savedJson && savedJson !== '', [workbook, savedJson]);
  const engine = useMemo(() => {
    const e = new FormulaEngine(workbook);
    e.recalc();
    return e;
  }, [workbook]);

  const selection = useMemo<RangeSel>(() => {
    const r1 = Math.min(active.r, rangeEnd.r);
    const r2 = Math.max(active.r, rangeEnd.r);
    const c1 = Math.min(active.c, rangeEnd.c);
    const c2 = Math.max(active.c, rangeEnd.c);
    return { r1, c1, r2, c2 };
    void historyTick;
  }, [active, rangeEnd, historyTick]);
  const selectionRef = useMemo(() => padRange(selection), [selection]);

  const applyWorkbook = useCallback((next: WorkbookData, options: { resetHistory?: boolean; saved?: boolean } = {}) => {
    workbookRef.current = next;
    setWorkbookState(next);
    if (options.resetHistory) {
      historyRef.current = { undo: [], redo: [] };
      setHistoryTick((t) => t + 1);
    }
    if (options.saved) setSavedJson(JSON.stringify(next));
  }, []);

  const mutate = useCallback(
    (fn: (copy: WorkbookData) => void) => {
      const prev = workbookRef.current;
      const copy = cloneWorkbook(prev);
      fn(copy);
      if (JSON.stringify(copy) === JSON.stringify(prev)) return;
      historyRef.current.undo.push(prev);
      if (historyRef.current.undo.length > 60) historyRef.current.undo.shift();
      historyRef.current.redo = [];
      workbookRef.current = copy;
      setWorkbookState(copy);
      setHistoryTick((t) => t + 1);
    },
    [],
  );

  const undo = () => {
    const stack = historyRef.current.undo;
    if (!stack.length) return;
    const prev = stack.pop()!;
    historyRef.current.redo.push(workbookRef.current);
    workbookRef.current = prev;
    setWorkbookState(prev);
    setHistoryTick((t) => t + 1);
    setActiveSheetIdx((idx) => Math.min(idx, prev.sheets.length - 1));
  };
  const redo = () => {
    const stack = historyRef.current.redo;
    if (!stack.length) return;
    const next = stack.pop()!;
    historyRef.current.undo.push(workbookRef.current);
    workbookRef.current = next;
    setWorkbookState(next);
    setHistoryTick((t) => t + 1);
    setActiveSheetIdx((idx) => Math.min(idx, next.sheets.length - 1));
  };

  const load = useCallback(async () => {
    if (!path) {
      const fresh = createWorkbook('xlsx');
      applyWorkbook(fresh, { resetHistory: true, saved: true });
      setActiveSheetIdx(0);
      setActive({ r: 0, c: 0 });
      setRangeEnd({ r: 0, c: 0 });
      setStatusMessage('');
      return;
    }
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const ext = extOf(path);
      let wb: WorkbookData;
      if (ext === 'csv' || ext === 'tsv') {
        const text = await workspaceStore.readText(workspace, path);
        wb = await readWorkbookFromBytes(path, new Uint8Array(), text);
      } else {
        const bytes = base64ToBytes(await workspaceStore.readBinary(workspace, path));
        wb = await readWorkbookFromBytes(path, bytes);
      }
      applyWorkbook(wb, { resetHistory: true, saved: true });
      setActiveSheetIdx(0);
      setActive({ r: 0, c: 0 });
      setRangeEnd({ r: 0, c: 0 });
      setStatusMessage(`Opened ${path}`);
      setFilterRange(wb.sheets[0]?.autoFilter?.range || '');
    } catch (err) {
      notify('error', 'Could not open spreadsheet', err instanceof Error ? err.message : String(err));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [workspace, path, notify, applyWorkbook]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setFormulaInput(getCellRaw(sheet, active.r, active.c));
    setActiveSheetIdx((idx) => Math.min(idx, Math.max(0, workbook.sheets.length - 1)));
  }, [active, sheet, activeSheetIdx]);

  useEffect(() => {
    setNameBox(addressOf(active.r, active.c) + (selection.r1 !== selection.r2 || selection.c1 !== selection.c2 ? `:${addressOf(selection.r2, selection.c2)}` : ''));
  }, [active, selection]);

  const activeFormat = useMemo(() => getCellFormat(sheet, active.r, active.c), [sheet, active, workbook]);
  const cfMap = useMemo(() => evaluateConditionalFormatting(engine, activeSheetIdx, sheet), [engine, activeSheetIdx, sheet]);
  const autoFilterResult = useMemo(() => computeAutoFilter(engine, activeSheetIdx, sheet), [engine, activeSheetIdx, sheet, workbook]);
  const hiddenRowSet = useMemo(() => new Set(autoFilterResult.hiddenRows), [autoFilterResult]);
  const sparkByCell = useMemo(() => {
    const map = new Map<string, (typeof sheet.sparklines extends (infer T)[] | undefined ? T : never)>();
    for (const spark of sheet.sparklines || []) map.set(spark.cell.toUpperCase(), spark);
    return map;
  }, [sheet]);
  const sheetCharts = sheet.charts || [];
  const selectedChart = sheetCharts.find((c) => c.id === selectedChartId) || sheetCharts[0] || null;
  const sheetPivots = sheet.pivots || [];
  const selectedPivot = sheetPivots.find((p) => p.id === selectedPivotId) || sheetPivots[0] || null;

  const rowsTotal = Math.max(sheet.rows.length + 12, 80);
  const colsTotal = Math.max(10, ...sheet.rows.slice(0, 200).map((row) => row.length)) + 4;
  const maxDisplayCols = Math.min(colsTotal, 30);
  const maxDisplayRows = Math.min(rowsTotal, 500);
  const colWidthPx = (c: number) => Math.max(56, (sheet.colWidths?.[c] ?? 12) * 8);
  const rowHeightPx = (r: number) => Math.max(22, sheet.rowHeights?.[r] ?? 24);

  const commitFormula = useCallback(
    (value: string = formulaInput, moveDown = false) => {
      const current = getCellRaw(sheet, active.r, active.c);
      if (value !== current) {
        mutate((copy) => {
          const target = copy.sheets[activeSheetIdx];
          if (!target) return;
          setCellRaw(target, active.r, active.c, value);
        });
      }
      setIsEditing(false);
      if (moveDown) moveBy(1, 0);
    },
    [formulaInput, sheet, active, activeSheetIdx, mutate],
  );

  const selectCell = (r: number, c: number, extend = false) => {
    if (isEditing) commitFormula(formulaInput, false);
    setActive({ r, c });
    if (extend) setRangeEnd({ r, c });
    else setRangeEnd({ r, c });
    setIsEditing(false);
  };

  const moveBy = (dr: number, dc: number, extend = false) => {
    const nextR = Math.min(Math.max(0, active.r + dr), Math.max(0, rowsTotal - 1));
    const nextC = Math.min(Math.max(0, active.c + dc), Math.max(0, colsTotal - 1));
    setActive({ r: nextR, c: nextC });
    if (extend) setRangeEnd({ r: nextR, c: nextC });
    else setRangeEnd({ r: nextR, c: nextC });
  };

  const focusFormula = () => {
    formulaRef.current?.focus();
    setIsEditing(true);
  };

  const applyFormat = (patch: Parameters<typeof patchCellFormat>[2]) => {
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (!target) return;
      patchCellFormat(target, selectionRef, patch);
    });
  };

  const clearFormat = () => {
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (!target) return;
      for (let r = selection.r1; r <= selection.r2; r += 1) for (let c = selection.c1; c <= selection.c2; c += 1) setCellFormat(target, r, c, null);
    });
  };

  const sheetOps = {
    addSheet: () => {
      mutate((copy) => {
        const created = addSheet(copy);
        copy.activeSheet = copy.sheets.length - 1;
        void created;
      });
      setActiveSheetIdx(workbookRef.current.sheets.length - 1);
      setActive({ r: 0, c: 0 });
      setRangeEnd({ r: 0, c: 0 });
    },
    rename: () => {
      const next = window.prompt('Sheet name', sheet.name);
      if (!next) return;
      try {
        mutate((copy) => renameSheet(copy, activeSheetIdx, next));
      } catch (err) {
        notify('error', 'Cannot rename sheet', err instanceof Error ? err.message : String(err));
      }
    },
    remove: () => {
      if (workbook.sheets.length <= 1) {
        notify('error', 'Cannot delete sheet', 'A workbook must keep at least one sheet.');
        return;
      }
      if (window.confirm(`Delete sheet "${sheet.name}"?`)) {
        mutate((copy) => deleteSheet(copy, activeSheetIdx));
        setActiveSheetIdx((idx) => Math.max(0, idx - 1));
        setActive({ r: 0, c: 0 });
        setRangeEnd({ r: 0, c: 0 });
      }
    },
    move: (dir: -1 | 1) => {
      const to = activeSheetIdx + dir;
      if (to < 0 || to >= workbook.sheets.length) return;
      mutate((copy) => moveSheet(copy, activeSheetIdx, to));
      setActiveSheetIdx(to);
    },
    toggleHidden: () => {
      try {
        mutate((copy) => setSheetHidden(copy, activeSheetIdx, !sheet.hidden));
      } catch (err) {
        notify('error', 'Cannot hide sheet', err instanceof Error ? err.message : String(err));
      }
    },
  };

  const save = useCallback(async () => {
    if (!path) return;
    setSaving(true);
    try {
      const ext = extOf(path);
      if (ext === 'csv' || ext === 'tsv') {
        const bytes = await writeWorkbookBytes(workbookRef.current, 'csv');
        const text = new TextDecoder().decode(bytes);
        await workspaceStore.writeText(workspace, path, ext === 'tsv' ? text.replace(/,/g, '\t') : text, true);
      } else {
        const format = ext === 'ods' ? 'ods' : 'xlsx';
        const bytes = await writeWorkbookBytes(workbookRef.current, format);
        await workspaceStore.writeBinary(workspace, path, bytesToBase64(bytes), true);
      }
      setSavedJson(JSON.stringify(workbookRef.current));
      addRecent(workspace as never, path);
      notify('success', 'Spreadsheet saved', path);
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [workspace, path, notify, addRecent]);

  useEffect(() => {
    if (!path) return;
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [path, save]);

  const exportAs = async (format: WorkbookData['format']) => {
    try {
      const stem = (path || 'Workbook').split('/').pop()?.replace(/\.[^.]+$/, '') || 'Workbook';
      const bytes = await writeWorkbookBytes(workbook, format);
      const mime = format === 'csv' ? 'text/csv' : format === 'ods' ? 'application/vnd.oasis.opendocument.spreadsheet' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      downloadBlob(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mime }), `${stem}.${format}`);
      notify('success', `${format.toUpperCase()} exported`, `${stem}.${format}`);
    } catch (err) {
      notify('error', 'Export failed', err instanceof Error ? err.message : String(err));
    }
  };

  const importWorkbookFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const wb = await readWorkbookFromBytes(file.name, bytes);
      const stem = file.name.replace(/\.[^.]+$/, '') || 'Workbook';
      const ext = extOf(file.name) || 'xlsx';
      const existing = new Set(files.map((f) => f.path));
      let name = `${stem}.${ext}`;
      for (let i = 2; existing.has(name); i += 1) name = `${stem}-${i}.${ext}`;
      if (ext === 'csv' || ext === 'tsv') {
        await workspaceStore.writeText(workspace, name, new TextDecoder().decode(await writeWorkbookBytes(wb, 'csv')), false);
      } else {
        const out = await writeWorkbookBytes(wb, ext === 'ods' ? 'ods' : 'xlsx');
        await workspaceStore.writeBinary(workspace, name, bytesToBase64(out), false);
      }
      await refreshWorkspaceFiles(workspace);
      onPick(name);
      notify('success', 'Workbook imported', `${wb.sheets.length} sheet(s) — ${name}`);
    } catch (err) {
      notify('error', 'Import failed', err instanceof Error ? err.message : String(err));
    }
  };

  const createWorkbookFile = async (format: 'xlsx' | 'csv') => {
    try {
      const names = new Set(files.map((f) => f.path.toLowerCase()));
      const ext = format === 'csv' ? 'csv' : 'xlsx';
      let base = format === 'csv' ? 'Sheet' : 'Workbook';
      for (let i = 2; names.has(`${base}.${ext}`.toLowerCase()); i += 1) base = `${format === 'csv' ? 'Sheet' : 'Workbook'}-${i}`;
      const name = `${base}.${ext}`;
      const wb = createWorkbook(format);
      wb.sheets[0].rows = [['']];
      if (format === 'csv') {
        await workspaceStore.writeText(workspace, name, '', false);
      } else {
        await workspaceStore.writeBinary(workspace, name, bytesToBase64(await writeWorkbookBytes(wb, 'xlsx')), false);
      }
      await refreshWorkspaceFiles(workspace);
      onPick(name);
      notify('success', 'Created spreadsheet', name);
    } catch (err) {
      notify('error', 'Could not create spreadsheet', err instanceof Error ? err.message : String(err));
    }
  };

  /* ----------------------------- Panel actions ---------------------------- */

  const addCfRule = () => {
    const range = cfDraft.range.trim() || selectionRef;
    const existing = sheet.conditionalFormats || [];
    const priority = existing.reduce((m, r) => Math.max(m, r.priority), 0) + 1;
    const base: Omit<ConditionalFormatRule, 'id' | 'priority'> & { id?: string; priority?: number } = {
      type: cfDraft.type,
      range,
      priority,
      stopIfTrue: cfDraft.stopIfTrue,
    };
    if (cfDraft.type === 'formula') base.value1 = cfDraft.ruleFormula;
    else if (['greaterThan', 'lessThan', 'equalTo', 'between', 'top10', 'bottom10'].includes(cfDraft.type)) {
      base.value1 = cfDraft.value1;
      if (cfDraft.type === 'between') base.value2 = cfDraft.value2;
      if (cfDraft.type === 'top10' || cfDraft.type === 'bottom10') base.topN = cfDraft.topN;
    } else if (cfDraft.type === 'textContains') {
      base.text = cfDraft.text;
      base.value1 = cfDraft.text;
    }
    if (cfDraft.type === 'dataBar') base.dataBar = { color: cfDraft.fill.replace('#', '').toUpperCase(), gradient: true };
    else if (cfDraft.type === 'colorScale') base.colorScale = { colors: ['F8696B', 'FFEB84', '63BE7B'] };
    else if (cfDraft.type === 'iconSet') base.iconSet = { set: cfDraft.iconSet as NonNullable<ConditionalFormatRule['iconSet']>['set'] };
    else base.style = { fill: cfDraft.fill, color: cfDraft.textColor, bold: cfDraft.bold };
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) addConditionalRule(target, base);
    });
    setStatusMessage(`Conditional rule added to ${range}`);
  };

  const moveRule = (id: string, dir: -1 | 1) => {
    const rules = sheet.conditionalFormats || [];
    const idx = rules.findIndex((r) => r.id === id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= rules.length) return;
    const ids = rules.map((r) => r.id);
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) reorderConditionalRules(target, ids);
    });
  };

  const addValidationDraft = () => {
    const range = dvDraft.range.trim() || selectionRef;
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (!target) return;
      addDataValidation(target, {
        range,
        type: dvDraft.type,
        operator: dvDraft.type === 'list' || dvDraft.type === 'custom' ? undefined : dvDraft.operator,
        formula1: dvDraft.formula1 || undefined,
        formula2: dvDraft.operator === 'between' || dvDraft.operator === 'notBetween' ? dvDraft.formula2 || undefined : undefined,
        allowBlank: dvDraft.allowBlank,
        showErrorMessage: true,
        errorStyle: dvDraft.errorStyle,
        errorTitle: dvDraft.errorTitle || 'Invalid entry',
        errorMessage: dvDraft.errorMessage || undefined,
      });
    });
    setStatusMessage(`Validation added to ${range}`);
  };

  const runSort = () => {
    const range = selectionRef;
    const ref = parseRangeRef(range);
    if (!ref) return;
    const keyCol = Math.min(Math.max(0, sortDraft.column - 1), ref.c2 - ref.c1);
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) sortSheetRange(target, range, [{ column: keyCol, order: sortDraft.order }], { hasHeader: sortDraft.hasHeader });
    });
    setStatusMessage(`Sorted ${range} by column ${sortDraft.column + 1}`);
  };

  const applyAutoFilter = () => {
    const range = filterRange.trim() || selectionRef;
    const criteria: Record<number, string> = {};
    for (const part of filterText.split(';')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = Number(trimmed.slice(0, eq).trim());
      const val = trimmed.slice(eq + 1).trim();
      if (Number.isFinite(key) && key >= 0 && val) criteria[key] = val;
    }
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (!target) return;
      target.autoFilter = Object.keys(criteria).length ? { range, criteria } : { range };
    });
    setFilterRange(range);
    setStatusMessage(Object.keys(criteria).length ? 'Filter applied' : 'Filter cleared');
  };

  const clearAutoFilter = () => {
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) delete target.autoFilter;
    });
    setFilterText('');
    setFilterRange('');
    setStatusMessage('Filter cleared');
  };

  const createTableDraft = () => {
    const range = selectionRef;
    const name = tableName.trim() || `Table${(sheet.tables?.length || 0) + 1}`;
    try {
      mutate((copy) => {
        createTableFromRange(copy, activeSheetIdx, range, name);
      });
      setStatusMessage(`Table ${name} created over ${range}`);
    } catch (err) {
      notify('error', 'Could not create table', err instanceof Error ? err.message : String(err));
    }
  };

  const removeTable = (id: string) => {
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) target.tables = (target.tables || []).filter((t) => t.id !== id);
    });
  };

  const addChartDraft = () => {
    const values = chartDraft.valuesRange.trim();
    if (!values) {
      notify('error', 'Chart needs a data range', 'Select a values range such as D2:D10.');
      return;
    }
    const chart = createChart(
      sheet.name,
      [{ name: chartDraft.title || 'Series 1', valuesRange: values, categories: chartDraft.categoriesRange.trim() || undefined, dataLabels: chartDraft.dataLabels, trendline: chartDraft.trendline ? { type: chartDraft.trendline } : undefined }],
      chartDraft.type,
      {
        title: chartDraft.title || 'Chart',
        anchor: addressOf(active.r, active.c),
        stacked: chartDraft.type === 'column' || chartDraft.type === 'bar' ? chartDraft.stacked : undefined,
        legend: 'bottom',
        dataLabels: chartDraft.dataLabels ? { showValue: true, showCategory: true } : undefined,
      } as Partial<ChartSpec>,
    );
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) target.charts = [...(target.charts || []), chart];
    });
    setSelectedChartId(chart.id);
    setStatusMessage(`Chart "${chart.name}" added`);
  };

  const exportChart = async (chart: ChartSpec, png: boolean) => {
    try {
      const svg = renderChartSvg(workbook, chart, engine);
      if (!png) {
        downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${chart.name.replace(/[^A-Za-z0-9_-]+/g, '-') || 'chart'}.svg`);
        notify('success', 'Chart exported', 'SVG');
        return;
      }
      const dataUrl = await chartSvgToPngDataUrl(svg);
      if (!dataUrl) {
        notify('error', 'PNG export is not available', 'Your environment does not support canvas rendering. Export SVG instead.');
        return;
      }
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${chart.name.replace(/[^A-Za-z0-9_-]+/g, '-') || 'chart'}.png`;
      link.click();
      notify('success', 'Chart exported', 'PNG');
    } catch (err) {
      notify('error', 'Chart export failed', err instanceof Error ? err.message : String(err));
    }
  };

  const addSparkDraft = () => {
    const cell = sparkDraft.cell.trim() || addressOf(active.r, active.c);
    const range = sparkDraft.range.trim();
    if (!range) {
      notify('error', 'Sparkline needs a source range', 'Enter a range such as B2:B10.');
      return;
    }
    const created = addSparkline(sheet, { sheet: sheet.name, cell, range, type: sparkDraft.type, markers: { high: true, low: true }, color: '2563EB' });
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) target.sparklines = [...(target.sparklines || []), created];
    });
    setStatusMessage(`Sparkline added at ${cell}`);
  };

  const addPivotDraft = () => {
    const source = pivotDraft.sourceRange.trim() || selectionRef;
    const valueField = pivotDraft.valueField.trim();
    if (!valueField) {
      notify('error', 'Pivot needs a value field', 'Enter a numeric column header name from the source range.');
      return;
    }
    const spec = createPivotSpec(
      sheet.name,
      sheet.name,
      source,
      pivotDraft.rowField.trim() ? [{ field: pivotDraft.rowField.trim() }] : [],
      pivotDraft.columnField.trim() ? [{ field: pivotDraft.columnField.trim() }] : [],
      [{ field: valueField, aggregate: pivotDraft.aggregate, showAs: pivotDraft.showAs }],
      { name: pivotDraft.name.trim() || 'Pivot', anchor: addressOf(active.r, active.c) },
    );
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (target) target.pivots = [...(target.pivots || []), spec];
    });
    setSelectedPivotId(spec.id);
    setStatusMessage(`Pivot "${spec.name}" added`);
  };

  const writePivot = (spec: NonNullable<typeof selectedPivot>) => {
    try {
      const result = computePivot(workbook, spec, engine);
      mutate((copy) => {
        const targetCopy = copy.sheets.find((s) => s.name === spec.sheet) || copy.sheets[activeSheetIdx];
        const specCopy = targetCopy?.pivots?.find((p) => p.id === spec.id) || spec;
        writePivotResultToSheet(copy, { ...specCopy, anchor: specCopy.anchor || addressOf(active.r, active.c) }, result);
      });
      setStatusMessage('Pivot result written to sheet');
    } catch (err) {
      notify('error', 'Pivot refresh failed', err instanceof Error ? err.message : String(err));
    }
  };

  const refreshAll = () => {
    try {
      const results = refreshAllPivots(workbook, engine);
      setStatusMessage(results.length ? `Refreshed ${results.length} pivot table(s)` : 'No pivot tables to refresh');
    } catch (err) {
      notify('error', 'Pivot refresh failed', err instanceof Error ? err.message : String(err));
    }
  };

  const setPrintSetting = (patch: Partial<NonNullable<SheetData['print']>>) => {
    mutate((copy) => {
      const target = copy.sheets[activeSheetIdx];
      if (!target) return;
      target.print = { ...(target.print || {}), ...patch };
    });
  };

  const openPreview = () => {
    setPreviewHtml(renderPrintPreviewHtml(workbook, activeSheetIdx, engine));
  };

  const exportPdf = async () => {
    try {
      const stem = (path || 'Workbook').split('/').pop()?.replace(/\.[^.]+$/, '') || 'Workbook';
      const bytes = await exportWorkbookPdf(workbook, { engine, fileName: path || 'workbook' });
      downloadBlob(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'application/pdf' }), `${stem}.pdf`);
      notify('success', 'PDF exported', `${stem}.pdf`);
    } catch (err) {
      notify('error', 'PDF export failed', err instanceof Error ? err.message : String(err));
    }
  };

  const addDefinedNameDraft = () => {
    const name = nameDraft.name.trim();
    const refersTo = nameDraft.refersTo.trim();
    if (!name || !refersTo) return;
    try {
      mutate((copy) => {
        setDefinedName(copy, name, refersTo, sheet.name);
      });
      setNameDraft({ name: '', refersTo: '' });
      setStatusMessage(`Defined name ${name} saved`);
    } catch (err) {
      notify('error', 'Invalid defined name', err instanceof Error ? err.message : String(err));
    }
  };

  const insertFunction = (fnName: string) => {
    const next = `${formulaInput === '=' ? '=' : formulaInput}${fnName}(`;
    setFormulaInput(next);
    focusFormula();
  };

  const handleFormulaChange = (value: string) => {
    setFormulaInput(value);
    setIsEditing(true);
  };

  const confirmEditing = () => {
    commitFormula(formulaInput, false);
  };

  const autocomplete = useMemo(() => {
    if (!isEditing) return [];
    const match = /([A-Za-z][A-Za-z0-9.]*)$/.exec(formulaInput);
    if (!match) return [];
    return formulaAutocomplete(match[1], 8);
  }, [formulaInput, isEditing]);

  const applyAutocomplete = (fnName: string) => {
    const replaced = formulaInput.replace(/([A-Za-z][A-Za-z0-9.]*)$/, `${fnName}(`);
    setFormulaInput(replaced);
    formulaRef.current?.focus();
  };

  const numericSummary = useMemo(() => {
    let count = 0;
    let sum = 0;
    let numericCount = 0;
    for (let r = selection.r1; r <= Math.min(selection.r2, selection.r1 + 5000); r += 1) {
      for (let c = selection.c1; c <= Math.min(selection.c2, selection.c1 + 200); c += 1) {
        const raw = getCellRaw(sheet, r, c);
        if (raw !== '') count += 1;
        const v = engine.getFormulaValue(activeSheetIdx, r, c);
        if (typeof v === 'number') {
          numericCount += 1;
          sum += v;
        }
      }
    }
    return { count, sum, numericCount };
  }, [selection, sheet, engine, activeSheetIdx, workbook]);

  const gridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
    if (isEditing) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); moveBy(1, 0, event.shiftKey); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); moveBy(-1, 0, event.shiftKey); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); moveBy(0, 1, event.shiftKey); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); moveBy(0, -1, event.shiftKey); }
    else if (event.key === 'Tab') { event.preventDefault(); moveBy(0, event.shiftKey ? -1 : 1); }
    else if (event.key === 'Enter') { event.preventDefault(); moveBy(event.shiftKey ? -1 : 1, 0); }
    else if (event.key === 'Home') { event.preventDefault(); moveBy(-active.r, 0, event.shiftKey); }
    else if (event.key === 'End' && event.ctrlKey) { event.preventDefault(); moveBy(0, colsTotal - 1 - active.c, event.shiftKey); }
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      mutate((copy) => {
        const targetSheet = copy.sheets[activeSheetIdx];
        if (!targetSheet) return;
        for (let r = selection.r1; r <= selection.r2; r += 1) for (let c = selection.c1; c <= selection.c2; c += 1) setCellRaw(targetSheet, r, c, '');
      });
    } else if (event.key === 'F2') { event.preventDefault(); focusFormula(); }
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setFormulaInput(event.key);
      setIsEditing(true);
      formulaRef.current?.focus();
    }
  };

  if (!path) {
    const sheets = files.filter((file) => /\.(csv|tsv|xlsx|xls|ods)$/i.test(file.name));
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Office · Spreadsheets</div>
            <h2>Start a workbook</h2>
            <p className="muted small-text">
              Create a multi-sheet workbook or a CSV sheet, import one, or reopen a file from this workspace.
            </p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">New or import</div>
            <p className="muted small-text">Cells hold values, text or formulas such as =SUM(A1:A5).</p>
            <div className="document-create-actions">
              <button className="btn primary" onClick={() => createWorkbookFile('xlsx')}>
                <Icon name="plus" size={14} /> New workbook (.xlsx)
              </button>
              <button className="btn ghost" onClick={() => createWorkbookFile('csv')}>
                <Icon name="plus" size={14} /> New CSV sheet
              </button>
              <button className="btn ghost" onClick={() => importRef.current?.click()}>
                <Icon name="upload" size={14} /> Import .xlsx / .ods / .csv
              </button>
            </div>
            <input ref={importRef} type="file" accept=".csv,.tsv,.xlsx,.ods" hidden onChange={importWorkbookFile} />
          </section>
          <section className="start-card">
            <div className="eyebrow">Sheets in this workspace</div>
            {sheets.length === 0 ? (
              <p className="muted small-text">No sheets yet — create or import one.</p>
            ) : (
              <div className="start-list">
                {sheets.map((file) => (
                  <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                    <Icon name="table" size={14} />
                    <span className="start-row-name">{file.name}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  const selectedChartSvg = selectedChart ? renderChartSvg(workbook, selectedChart, engine) : '';
  const selectedPivotResult = selectedPivot ? (() => { try { return computePivot(workbook, selectedPivot, engine); } catch { return null; } })() : null;
  const printLayout = (() => { try { return layoutPrintPages(workbook, activeSheetIdx, { engine, fileName: path }); } catch { return null; } })();
  const filteredFunctions = (funcSearch.trim() ? FUNCTION_NAMES.filter((name) => name.toLowerCase().includes(funcSearch.trim().toLowerCase())) : FUNCTION_NAMES).slice(0, 80);

  return (
    <div className="sheet-tool xl-tool">
      <div className="editor-toolbar xl-topbar">
        <div className="doc-title">
          <Icon name="table" size={15} />
          <strong>{path}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          <button className="btn ghost small" onClick={undo} disabled={!historyTick || historyRef.current.undo.length === 0} title="Undo">Undo</button>
          <button className="btn ghost small" onClick={redo} disabled={historyRef.current.redo.length === 0} title="Redo">Redo</button>
          <button className="btn ghost small" onClick={() => importRef.current?.click()} title="Import a workbook file"><Icon name="upload" size={14} /> Import</button>
          <input ref={importRef} type="file" accept=".csv,.tsv,.xlsx,.ods" hidden onChange={importWorkbookFile} />
          <button className="btn ghost small" onClick={() => exportAs('xlsx')} title="Export XLSX"><Icon name="download" size={14} /> XLSX</button>
          <button className="btn ghost small" onClick={() => exportAs('ods')} title="Export ODS"><Icon name="download" size={14} /> ODS</button>
          <button className="btn ghost small" onClick={() => exportAs('csv')} title="Export active sheet as CSV"><Icon name="download" size={14} /> CSV</button>
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn primary small" onClick={save} disabled={!dirty || saving}>
            <Icon name="save" size={14} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      <div className="xl-ribbon-tabs">
        {PANELS.map((item) => (
          <button key={item.id} className={`xl-ribbon-tab ${panel === item.id ? 'active' : ''}`} onClick={() => setPanel(item.id)}>{item.label}</button>
        ))}
        <span className="xl-ribbon-hint">{statusMessage || 'Select cells, then edit in the formula bar or use the panels below.'}</span>
      </div>

      {panel === 'home' && (
        <div className="xl-ribbon">
          <div className="xl-group">
            <span className="xl-group-label">Font</span>
            <div className="xl-row">
              <button className={`xl-btn ${activeFormat.bold ? 'active' : ''}`} onClick={() => applyFormat({ bold: !activeFormat.bold })} title="Bold"><b>B</b></button>
              <button className={`xl-btn ${activeFormat.italic ? 'active' : ''}`} onClick={() => applyFormat({ italic: !activeFormat.italic })} title="Italic"><i>I</i></button>
              <button className={`xl-btn ${activeFormat.underline ? 'active' : ''}`} onClick={() => applyFormat({ underline: !activeFormat.underline })} title="Underline"><u>U</u></button>
              <button className={`xl-btn ${activeFormat.strike ? 'active' : ''}`} onClick={() => applyFormat({ strike: !activeFormat.strike })} title="Strikethrough"><s>S</s></button>
              <select className="xl-select" value={activeFormat.fontSize || 11} onChange={(e) => applyFormat({ fontSize: Number(e.target.value) })} title="Font size">
                {[9, 10, 11, 12, 14, 16, 18, 20, 24].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </div>
          </div>
          <div className="xl-group">
            <span className="xl-group-label">Colour</span>
            <div className="xl-row">
              <label className="xl-color-label">Fill <input type="color" value={colorInput(activeFormat.fill)} onChange={(e) => applyFormat({ fill: e.target.value })} /></label>
              <label className="xl-color-label">Text <input type="color" value={colorInput(activeFormat.color || '#111827')} onChange={(e) => applyFormat({ color: e.target.value })} /></label>
              <button className="xl-btn" onClick={() => applyFormat({ fill: undefined, color: undefined })} title="Clear fill and text colour">Clear</button>
            </div>
          </div>
          <div className="xl-group">
            <span className="xl-group-label">Alignment</span>
            <div className="xl-row">
              {(['left', 'center', 'right'] as const).map((align) => (
                <button key={align} className={`xl-btn ${activeFormat.hAlign === align ? 'active' : ''}`} onClick={() => applyFormat({ hAlign: align })} title={`Align ${align}`}>{align === 'left' ? '⯇' : align === 'center' ? '≡' : '⯈'}</button>
              ))}
              <button className={`xl-btn ${activeFormat.wrapText ? 'active' : ''}`} onClick={() => applyFormat({ wrapText: !activeFormat.wrapText })} title="Wrap text">Wrap</button>
              <button className="xl-btn" onClick={() => applyFormat({ borders: { ...(activeFormat.borders || {}), bottom: { style: 'thin', color: '#374151' } } })} title="Bottom border">Bottom</button>
            </div>
          </div>
          <div className="xl-group">
            <span className="xl-group-label">Number format</span>
            <div className="xl-row">
              <select className="xl-select" value={activeFormat.numFmt || 'General'} onChange={(e) => applyFormat({ numFmt: e.target.value === 'General' ? undefined : e.target.value })}>
                {BUILTIN_NUMBER_FORMATS.map((fmt) => <option key={fmt.id} value={fmt.code}>{fmt.label}</option>)}
              </select>
              <button className="xl-btn" onClick={clearFormat} title="Clear formatting in selection">Clear format</button>
            </div>
          </div>
          <div className="xl-group">
            <span className="xl-group-label">Cells & sheet</span>
            <div className="xl-row">
              <button className="xl-btn" onClick={() => mutate((copy) => { const target = copy.sheets[activeSheetIdx]; if (target) { const ref = parseRangeRef(selectionRef); if (ref) target.mergedCells = [...(target.mergedCells || []), padRange(ref)]; } })} title="Merge selection">Merge</button>
              <button className="xl-btn" onClick={() => mutate((copy) => { const target = copy.sheets[activeSheetIdx]; if (target) target.mergedCells = (target.mergedCells || []).filter((m) => m !== selectionRef); })} title="Unmerge selection">Unmerge</button>
              <label className="xl-inline">Freeze rows <input className="xl-num" type="number" min={0} max={100} value={sheet.frozenRows ?? 0} onChange={(e) => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) t.frozenRows = Math.max(0, Number(e.target.value) || 0); })} /></label>
              <label className="xl-inline">cols <input className="xl-num" type="number" min={0} max={50} value={sheet.frozenColumns ?? 0} onChange={(e) => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) t.frozenColumns = Math.max(0, Number(e.target.value) || 0); })} /></label>
            </div>
          </div>
        </div>
      )}

      {panel === 'insert' && (
        <div className="xl-ribbon xl-panel-scroll">
          <div className="xl-group xl-card">
            <span className="xl-group-label">Chart</span>
            <div className="xl-row">
              <select className="xl-select" value={chartDraft.type} onChange={(e) => setChartDraft({ ...chartDraft, type: e.target.value as ChartSpec['type'] })}>{CHART_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
              <input className="xl-input" placeholder="Chart title" value={chartDraft.title} onChange={(e) => setChartDraft({ ...chartDraft, title: e.target.value })} />
            </div>
            <div className="xl-row">
              <input className="xl-input" placeholder="Values range e.g. B2:B10" value={chartDraft.valuesRange} onChange={(e) => setChartDraft({ ...chartDraft, valuesRange: e.target.value })} />
              <input className="xl-input" placeholder="Category labels range e.g. A2:A10" value={chartDraft.categoriesRange} onChange={(e) => setChartDraft({ ...chartDraft, categoriesRange: e.target.value })} />
            </div>
            <div className="xl-row">
              <label className="xl-inline"><input type="checkbox" checked={chartDraft.dataLabels} onChange={(e) => setChartDraft({ ...chartDraft, dataLabels: e.target.checked })} /> Data labels</label>
              <label className="xl-inline"><input type="checkbox" checked={chartDraft.stacked} onChange={(e) => setChartDraft({ ...chartDraft, stacked: e.target.checked })} /> Stacked</label>
              <select className="xl-select" value={chartDraft.trendline} onChange={(e) => setChartDraft({ ...chartDraft, trendline: e.target.value as typeof chartDraft.trendline })}>
                <option value="">No trendline</option>
                <option value="linear">Linear trendline</option>
                <option value="exponential">Exponential trendline</option>
              </select>
              <button className="xl-btn primary" onClick={addChartDraft}>Add chart</button>
            </div>
            {selectedChart && (
              <div className="xl-chart-card">
                <div className="xl-row">
                  <select className="xl-select" value={selectedChart.id} onChange={(e) => setSelectedChartId(e.target.value)}>
                    {sheetCharts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button className="xl-btn" onClick={() => exportChart(selectedChart, false)}>Export SVG</button>
                  <button className="xl-btn" onClick={() => exportChart(selectedChart, true)}>Export PNG</button>
                  <button className="xl-btn" onClick={() => { mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) t.charts = (t.charts || []).filter((c) => c.id !== selectedChart.id); }); setSelectedChartId(null); }}>Delete</button>
                </div>
                <div className="xl-chart-preview" dangerouslySetInnerHTML={{ __html: selectedChartSvg }} />
              </div>
            )}
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Sparkline</span>
            <div className="xl-row">
              <input className="xl-input xl-short" placeholder="Target cell" value={sparkDraft.cell} onChange={(e) => setSparkDraft({ ...sparkDraft, cell: e.target.value })} />
              <input className="xl-input" placeholder="Source range" value={sparkDraft.range} onChange={(e) => setSparkDraft({ ...sparkDraft, range: e.target.value })} />
              <select className="xl-select" value={sparkDraft.type} onChange={(e) => setSparkDraft({ ...sparkDraft, type: e.target.value as typeof sparkDraft.type })}>
                <option value="line">Line</option><option value="column">Column</option><option value="winloss">Win/Loss</option>
              </select>
              <button className="xl-btn primary" onClick={addSparkDraft}>Add sparkline</button>
            </div>
            {(sheet.sparklines || []).map((spark) => (
              <div key={spark.id} className="xl-row xl-list-row">
                <span>{spark.cell} · {spark.range} ({spark.type})</span>
                <button className="xl-btn" onClick={() => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) removeSparkline(t, spark.id); })}>Remove</button>
              </div>
            ))}
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Table & defined names</span>
            <div className="xl-row">
              <input className="xl-input xl-short" placeholder="Table name" value={tableName} onChange={(e) => setTableName(e.target.value)} />
              <button className="xl-btn primary" onClick={createTableDraft}>Convert selection to table</button>
            </div>
            {(sheet.tables || []).map((table) => (
              <div key={table.id} className="xl-row xl-list-row"><span><strong>{table.name}</strong> {table.range}</span><button className="xl-btn" onClick={() => removeTable(table.id)}>Remove</button></div>
            ))}
            <div className="xl-row">
              <input className="xl-input xl-short" placeholder="Name" value={nameDraft.name} onChange={(e) => setNameDraft({ ...nameDraft, name: e.target.value })} />
              <input className="xl-input" placeholder="Refers to e.g. Sales!B2:B10" value={nameDraft.refersTo} onChange={(e) => setNameDraft({ ...nameDraft, refersTo: e.target.value })} />
              <button className="xl-btn" onClick={addDefinedNameDraft}>Add name</button>
            </div>
            {(workbook.definedNames || []).map((dn) => (
              <div key={dn.name} className="xl-row xl-list-row"><span><strong>{dn.name}</strong> = {dn.refersTo}</span><button className="xl-btn" onClick={() => mutate((copy) => deleteDefinedName(copy, dn.name))}>Remove</button></div>
            ))}
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Pivot table</span>
            <div className="xl-row">
              <input className="xl-input" placeholder="Source range e.g. A1:E50" value={pivotDraft.sourceRange} onChange={(e) => setPivotDraft({ ...pivotDraft, sourceRange: e.target.value })} />
              <input className="xl-input xl-short" placeholder="Row field" value={pivotDraft.rowField} onChange={(e) => setPivotDraft({ ...pivotDraft, rowField: e.target.value })} />
              <input className="xl-input xl-short" placeholder="Column field" value={pivotDraft.columnField} onChange={(e) => setPivotDraft({ ...pivotDraft, columnField: e.target.value })} />
              <input className="xl-input xl-short" placeholder="Value field" value={pivotDraft.valueField} onChange={(e) => setPivotDraft({ ...pivotDraft, valueField: e.target.value })} />
              <select className="xl-select" value={pivotDraft.aggregate} onChange={(e) => setPivotDraft({ ...pivotDraft, aggregate: e.target.value as typeof pivotDraft.aggregate })}>
                <option value="sum">Sum</option><option value="count">Count</option><option value="average">Average</option><option value="min">Min</option><option value="max">Max</option>
              </select>
              <select className="xl-select" value={pivotDraft.showAs} onChange={(e) => setPivotDraft({ ...pivotDraft, showAs: e.target.value as typeof pivotDraft.showAs })}>
                <option value="value">Value</option><option value="percentOfGrandTotal">% of grand total</option><option value="percentOfRow">% of row</option><option value="percentOfColumn">% of column</option><option value="runningTotal">Running total</option>
              </select>
              <button className="xl-btn primary" onClick={addPivotDraft}>Add pivot</button>
              <button className="xl-btn" onClick={refreshAll}>Refresh all</button>
            </div>
            {sheetPivots.length > 0 && (
              <div className="xl-row">
                <select className="xl-select" value={selectedPivot?.id || ''} onChange={(e) => setSelectedPivotId(e.target.value)}>
                  {sheetPivots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {selectedPivot && (
                  <>
                    <button className="xl-btn" onClick={() => { refreshPivot(workbook, selectedPivot.id, engine); setStatusMessage('Pivot refreshed'); }}>Refresh</button>
                    <button className="xl-btn" onClick={() => writePivot(selectedPivot)}>Write result to sheet</button>
                    <button className="xl-btn" onClick={() => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) t.pivots = (t.pivots || []).filter((p) => p.id !== selectedPivot.id); })}>Delete</button>
                  </>
                )}
              </div>
            )}
            {selectedPivotResult && (
              <div className="xl-pivot-preview">
                <table className="xl-mini-table">
                  <thead>
                    <tr>
                      <th>{selectedPivotResult.rowFieldLabels.join(' / ') || 'Row'}</th>
                      {selectedPivotResult.columns.map((col, i) => <th key={i}>{col.labels.join(' / ')}</th>)}
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPivotResult.rows.map((row) => (
                      <tr key={row.key}>
                        <td>{row.labels.join(' / ')}</td>
                        {row.values.map((v, i) => <td key={i}>{v === null ? '' : Math.round(v * 100) / 100}</td>)}
                        <td>{row.total === null ? '' : Math.round(row.total * 100) / 100}</td>
                      </tr>
                    ))}
                    <tr className="xl-total-row">
                      <td>Grand total</td>
                      {selectedPivotResult.grandTotals.map((v, i) => <td key={i}>{v === null ? '' : Math.round(v * 100) / 100}</td>)}
                      <td>{selectedPivotResult.grandTotal === null ? '' : Math.round(selectedPivotResult.grandTotal * 100) / 100}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {panel === 'data' && (
        <div className="xl-ribbon xl-panel-scroll">
          <div className="xl-group xl-card">
            <span className="xl-group-label">Sort selection ({selectionRef})</span>
            <div className="xl-row">
              <label className="xl-inline">Column <input className="xl-num" type="number" min={1} max={50} value={sortDraft.column} onChange={(e) => setSortDraft({ ...sortDraft, column: Math.max(1, Number(e.target.value) || 1) })} /></label>
              <select className="xl-select" value={sortDraft.order} onChange={(e) => setSortDraft({ ...sortDraft, order: e.target.value as 'asc' | 'desc' })}><option value="asc">Ascending</option><option value="desc">Descending</option></select>
              <label className="xl-inline"><input type="checkbox" checked={sortDraft.hasHeader} onChange={(e) => setSortDraft({ ...sortDraft, hasHeader: e.target.checked })} /> Header row</label>
              <button className="xl-btn primary" onClick={runSort}>Sort</button>
            </div>
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">AutoFilter</span>
            <div className="xl-row">
              <input className="xl-input" placeholder="Range e.g. A1:D50" value={filterRange} onChange={(e) => setFilterRange(e.target.value)} />
              <input className="xl-input" placeholder="Criteria e.g. 2=>=100; 3=Active" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
              <button className="xl-btn primary" onClick={applyAutoFilter}>Apply filter</button>
              <button className="xl-btn" onClick={clearAutoFilter}>Clear</button>
            </div>
            <div className="xl-hint">Filter syntax: column offset (0 = first column) = criteria. Supports &gt;10, =Active, contains:text, top10:5, bottom10:5.</div>
            {autoFilterResult.filtered && <div className="xl-hint">{autoFilterResult.visibleRows.length} of {autoFilterResult.visibleRows.length + autoFilterResult.hiddenRows.length} data rows visible.</div>}
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Conditional formatting</span>
            <div className="xl-row">
              <select className="xl-select" value={cfDraft.type} onChange={(e) => setCfDraft({ ...cfDraft, type: e.target.value as ConditionalRuleType })}>{CF_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
              <input className="xl-input xl-short" placeholder="Range (default selection)" value={cfDraft.range} onChange={(e) => setCfDraft({ ...cfDraft, range: e.target.value })} />
              {cfDraft.type === 'formula' ? (
                <input className="xl-input" placeholder="Formula e.g. =$B2>80" value={cfDraft.ruleFormula} onChange={(e) => setCfDraft({ ...cfDraft, ruleFormula: e.target.value })} />
              ) : cfDraft.type === 'textContains' ? (
                <input className="xl-input xl-short" placeholder="Text" value={cfDraft.text} onChange={(e) => setCfDraft({ ...cfDraft, text: e.target.value })} />
              ) : ['greaterThan', 'lessThan', 'equalTo', 'between', 'top10', 'bottom10'].includes(cfDraft.type) ? (
                <>
                  <input className="xl-input xl-short" placeholder={cfDraft.type === 'top10' || cfDraft.type === 'bottom10' ? 'N' : 'Value'} value={cfDraft.type === 'top10' || cfDraft.type === 'bottom10' ? String(cfDraft.topN) : cfDraft.value1} onChange={(e) => cfDraft.type === 'top10' || cfDraft.type === 'bottom10' ? setCfDraft({ ...cfDraft, topN: Number(e.target.value) || 10 }) : setCfDraft({ ...cfDraft, value1: e.target.value })} />
                  {cfDraft.type === 'between' && <input className="xl-input xl-short" placeholder="Max" value={cfDraft.value2} onChange={(e) => setCfDraft({ ...cfDraft, value2: e.target.value })} />}
                </>
              ) : null}
              {cfDraft.type === 'iconSet' && (
                <select className="xl-select" value={cfDraft.iconSet} onChange={(e) => setCfDraft({ ...cfDraft, iconSet: e.target.value })}>
                  <option value="3TrafficLights">Traffic lights</option><option value="3Arrows">Arrows</option><option value="3Symbols">Symbols</option><option value="4Rating">4 stars</option><option value="5Rating">5 stars</option>
                </select>
              )}
              {!['formula', 'dataBar', 'colorScale', 'iconSet', 'textContains', 'duplicate', 'unique', 'top10', 'bottom10', 'aboveAverage', 'belowAverage'].includes(cfDraft.type) && (
                <>
                  <label className="xl-color-label">Fill <input type="color" value={cfDraft.fill} onChange={(e) => setCfDraft({ ...cfDraft, fill: e.target.value })} /></label>
                  <label className="xl-color-label">Text <input type="color" value={cfDraft.textColor} onChange={(e) => setCfDraft({ ...cfDraft, textColor: e.target.value })} /></label>
                  <label className="xl-inline"><input type="checkbox" checked={cfDraft.bold} onChange={(e) => setCfDraft({ ...cfDraft, bold: e.target.checked })} /> Bold</label>
                </>
              )}
              <label className="xl-inline"><input type="checkbox" checked={cfDraft.stopIfTrue} onChange={(e) => setCfDraft({ ...cfDraft, stopIfTrue: e.target.checked })} /> Stop if true</label>
              <button className="xl-btn primary" onClick={addCfRule}>Add rule</button>
            </div>
            {(sheet.conditionalFormats || []).map((rule) => (
              <div key={rule.id} className="xl-row xl-list-row">
                <span><strong>{rule.type}</strong> on {rule.range}{rule.style?.fill ? ` · fill ${rule.style.fill}` : ''}{rule.stopIfTrue ? ' · stop if true' : ''}</span>
                <button className="xl-btn" onClick={() => moveRule(rule.id, -1)} title="Higher priority">↑</button>
                <button className="xl-btn" onClick={() => moveRule(rule.id, 1)} title="Lower priority">↓</button>
                <button className="xl-btn" onClick={() => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) removeConditionalRule(t, rule.id); })}>Remove</button>
              </div>
            ))}
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Data validation</span>
            <div className="xl-row">
              <select className="xl-select" value={dvDraft.type} onChange={(e) => setDvDraft({ ...dvDraft, type: e.target.value as DataValidation['type'] })}>
                {(['whole', 'decimal', 'list', 'date', 'time', 'textLength', 'custom'] as const).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              {!['list', 'custom'].includes(dvDraft.type) && (
                <select className="xl-select" value={dvDraft.operator} onChange={(e) => setDvDraft({ ...dvDraft, operator: e.target.value as NonNullable<DataValidation['operator']> })}>
                  {(['between', 'notBetween', 'equal', 'notEqual', 'greaterThan', 'lessThan', 'greaterThanOrEqual', 'lessThanOrEqual'] as const).map((op) => <option key={op} value={op}>{op}</option>)}
                </select>
              )}
              <input className="xl-input xl-short" placeholder="Range (default selection)" value={dvDraft.range} onChange={(e) => setDvDraft({ ...dvDraft, range: e.target.value })} />
              <input className="xl-input xl-short" placeholder={dvDraft.type === 'list' ? 'East,West,North' : dvDraft.type === 'custom' ? '=A1>0' : 'Formula 1'} value={dvDraft.formula1} onChange={(e) => setDvDraft({ ...dvDraft, formula1: e.target.value })} />
              {!['list', 'custom'].includes(dvDraft.type) && (dvDraft.operator === 'between' || dvDraft.operator === 'notBetween') && <input className="xl-input xl-short" placeholder="Formula 2" value={dvDraft.formula2} onChange={(e) => setDvDraft({ ...dvDraft, formula2: e.target.value })} />}
              <input className="xl-input xl-short" placeholder="Error title" value={dvDraft.errorTitle} onChange={(e) => setDvDraft({ ...dvDraft, errorTitle: e.target.value })} />
              <input className="xl-input xl-short" placeholder="Error message" value={dvDraft.errorMessage} onChange={(e) => setDvDraft({ ...dvDraft, errorMessage: e.target.value })} />
              <select className="xl-select" value={dvDraft.errorStyle} onChange={(e) => setDvDraft({ ...dvDraft, errorStyle: e.target.value as NonNullable<DataValidation['errorStyle']> })}><option value="stop">Stop</option><option value="warning">Warning</option><option value="information">Information</option></select>
              <label className="xl-inline"><input type="checkbox" checked={dvDraft.allowBlank} onChange={(e) => setDvDraft({ ...dvDraft, allowBlank: e.target.checked })} /> Allow blank</label>
              <button className="xl-btn primary" onClick={addValidationDraft}>Add validation</button>
              <button className="xl-btn" onClick={() => { const invalid = circleInvalidData(workbook, activeSheetIdx, engine); setStatusMessage(invalid.length ? `Invalid cells: ${invalid.join(', ')}` : 'No invalid cells found'); }}>Circle invalid data</button>
            </div>
            {(sheet.validations || []).map((validation) => (
              <div key={validation.id} className="xl-row xl-list-row">
                <span><strong>{validation.type}</strong> on {validation.range} · {validation.formula1 || ''}{validation.formula2 ? ` .. ${validation.formula2}` : ''} ({validation.errorStyle || 'stop'})</span>
                <button className="xl-btn" onClick={() => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (t) removeDataValidation(t, validation.id); })}>Remove</button>
              </div>
            ))}
            <div className="xl-row">
              <input className="xl-input" placeholder="Test a value for active cell" value={formulaInput} onChange={(e) => handleFormulaChange(e.target.value)} />
              <button className="xl-btn" onClick={() => { const res = validateCellValue(sheet, activeSheetIdx, active.r, active.c, formulaInput, engine); setStatusMessage(res.valid ? 'Value is valid' : `${res.title || 'Invalid'}: ${res.message || ''}`); }}>Validate active cell</button>
            </div>
          </div>
        </div>
      )}

      {panel === 'formulas' && (
        <div className="xl-ribbon xl-panel-scroll">
          <div className="xl-group xl-card xl-functions">
            <span className="xl-group-label">Functions ({FUNCTION_NAMES.length})</span>
            <div className="xl-row">
              <input className="xl-input" placeholder="Search functions" value={funcSearch} onChange={(e) => setFuncSearch(e.target.value)} />
            </div>
            <div className="xl-func-list">
              {filteredFunctions.map((name) => (
                <button key={name} className="xl-func-item" onClick={() => insertFunction(name)} title={FUNCTION_SIGNATURES[name] || name}>
                  <strong>{name}</strong><span>{FUNCTION_SIGNATURES[name] || `${name}(…)`}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Quick reference</span>
            <div className="xl-hint">Start a formula with =. Use A1 references, Sheet!A1 cross-sheet references, $ absolute references, names and table references such as Sales[Amount]. Dynamic arrays such as FILTER, SORT and SEQUENCE spill into neighbouring cells. Circular references show #CYCLE!; enable iterative calculation in the engine options if needed.</div>
            <div className="xl-row">
              <button className="xl-btn" onClick={() => { setFormulaInput('=SUM()'); focusFormula(); }}>SUM</button>
              <button className="xl-btn" onClick={() => { setFormulaInput('=XLOOKUP(, )'); focusFormula(); }}>XLOOKUP</button>
              <button className="xl-btn" onClick={() => { setFormulaInput('=FILTER(, )'); focusFormula(); }}>FILTER</button>
              <button className="xl-btn" onClick={() => { setFormulaInput('=IF(, , )'); focusFormula(); }}>IF</button>
              <button className="xl-btn" onClick={() => { setFormulaInput('=SUMIFS(, , )'); focusFormula(); }}>SUMIFS</button>
            </div>
          </div>
          <div className="xl-group xl-card">
            <span className="xl-group-label">Sheet & range tools</span>
            <div className="xl-row">
              <button className="xl-btn" onClick={() => mutate((copy) => { const t = copy.sheets[activeSheetIdx]; if (!t) return; for (let r = selection.r1; r <= selection.r2; r += 1) { for (let c = selection.c1; c <= selection.c2; c += 1) { const raw = getCellRaw(t, r, c); if (raw.startsWith('=')) { const computed = engine.getFormulaValue(activeSheetIdx, r, c); setCellRaw(t, r, c, typeof computed === 'string' ? computed : typeof computed === 'number' ? String(computed) : typeof computed === 'boolean' ? (computed ? 'TRUE' : 'FALSE') : String((computed as { code?: string }).code || '')); } } } })}>Convert selection formulas to values</button>
              <button className="xl-btn" onClick={() => { setPanel('print'); openPreview(); }}>Print preview</button>
              <button className="xl-btn" onClick={exportPdf}>Export PDF</button>
            </div>
          </div>
        </div>
      )}

      {panel === 'print' && (
        <div className="xl-ribbon xl-panel-scroll">
          <div className="xl-group xl-card">
            <span className="xl-group-label">Page setup</span>
            <div className="xl-row">
              <input className="xl-input xl-short" placeholder="Print area e.g. A1:F30" value={sheet.print?.printArea || ''} onChange={(e) => setPrintSetting({ printArea: e.target.value || undefined })} />
              <select className="xl-select" value={sheet.print?.orientation || 'portrait'} onChange={(e) => setPrintSetting({ orientation: e.target.value as 'portrait' | 'landscape' })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>
              <select className="xl-select" value={sheet.print?.pageSize || 'a4'} onChange={(e) => setPrintSetting({ pageSize: e.target.value as NonNullable<SheetData['print']>['pageSize'] })}><option value="a4">A4</option><option value="letter">Letter</option><option value="legal">Legal</option><option value="a3">A3</option></select>
              <label className="xl-inline">Scale % <input className="xl-num" type="number" min={10} max={400} value={sheet.print?.scale ?? 100} onChange={(e) => setPrintSetting({ scale: Math.max(10, Number(e.target.value) || 100) })} /></label>
              <label className="xl-inline">Fit width <input className="xl-num" type="number" min={0} max={10} value={sheet.print?.fitToWidth ?? 0} onChange={(e) => setPrintSetting({ fitToWidth: Math.max(0, Number(e.target.value) || 0) })} /></label>
            </div>
            <div className="xl-row">
              <input className="xl-input" placeholder="Header e.g. &A Report &D" value={sheet.print?.header || ''} onChange={(e) => setPrintSetting({ header: e.target.value || undefined })} />
              <input className="xl-input" placeholder="Footer e.g. Page &P of &N" value={sheet.print?.footer || ''} onChange={(e) => setPrintSetting({ footer: e.target.value || undefined })} />
              <input className="xl-input xl-short" placeholder="Row breaks e.g. 20,40" value={(sheet.print?.pageBreaks || []).join(',')} onChange={(e) => setPrintSetting({ pageBreaks: e.target.value.split(',').map((v) => Number(v.trim())).filter((v) => Number.isFinite(v) && v > 0) })} />
            </div>
            <div className="xl-row">
              <label className="xl-inline"><input type="checkbox" checked={Boolean(sheet.print?.showGridlines)} onChange={(e) => setPrintSetting({ showGridlines: e.target.checked })} /> Gridlines</label>
              <label className="xl-inline"><input type="checkbox" checked={Boolean(sheet.print?.showRowColHeadings)} onChange={(e) => setPrintSetting({ showRowColHeadings: e.target.checked })} /> Row & column headings</label>
              <button className="xl-btn primary" onClick={openPreview}>Preview</button>
              <button className="xl-btn" onClick={exportPdf}><Icon name="download" size={13} /> Export PDF</button>
            </div>
            {printLayout && <div className="xl-hint">{printLayout.pages.length} page(s) · {printLayout.pages[0]?.header || 'no header'} · {printLayout.pages[0]?.footer || 'no footer'}</div>}
          </div>
        </div>
      )}

      <div className="formula-bar xl-formula-bar">
        <input
          className="xl-namebox"
          value={nameBox}
          onChange={(e) => setNameBox(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const ref = parseRangeRef(nameBox.trim());
              if (ref) {
                setActive({ r: ref.r1, c: ref.c1 });
                setRangeEnd({ r: ref.r2, c: ref.c2 });
                (e.target as HTMLInputElement).blur();
              }
            }
          }}
          title="Name box — type a cell or range such as B2 or A1:C10 and press Enter"
        />
        <span className="fx">fx</span>
        <input
          ref={formulaRef}
          className="formula-input"
          value={formulaInput}
          onChange={(event) => handleFormulaChange(event.target.value)}
          onFocus={() => setIsEditing(true)}
          onBlur={() => { if (isEditing) confirmEditing(); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitFormula(formulaInput, true);
              formulaRef.current?.blur();
            } else if (event.key === 'Tab') {
              event.preventDefault();
              commitFormula(`${formulaInput}(`, false);
            } else if (event.key === 'Escape') {
              setFormulaInput(getCellRaw(sheet, active.r, active.c));
              setIsEditing(false);
              formulaRef.current?.blur();
            }
          }}
          placeholder="Value, text or formula (for example =SUM(B2:B5) or =XLOOKUP(...))"
          spellCheck={false}
        />
        <span className="cell-result">= {engine.getDisplay(activeSheetIdx, active.r, active.c) || '—'}</span>
        {autocomplete.length > 0 && (
          <div className="xl-autocomplete">
            {autocomplete.map((item) => (
              <button key={item.name} onMouseDown={(e) => { e.preventDefault(); applyAutocomplete(item.name); }}>
                <strong>{item.name}</strong><span>{item.signature}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="xl-sheet-tabs">
        <div className="xl-sheet-tab-list">
          {workbook.sheets.map((s, idx) => (
            <button
              key={`${s.name}-${idx}`}
              className={`sheet-tab ${idx === activeSheetIdx ? 'active' : ''} ${s.hidden ? 'xl-hidden-tab' : ''}`}
              onClick={() => { setActiveSheetIdx(idx); setActive({ r: 0, c: 0 }); setRangeEnd({ r: 0, c: 0 }); }}
              title={`${s.name}${s.hidden ? ' (hidden)' : ''}`}
              style={s.color ? { borderBottomColor: colorInput(s.color), borderBottomWidth: 3 } : undefined}
            >
              {s.hidden ? '◌ ' : ''}{s.name}
            </button>
          ))}
        </div>
        <div className="xl-sheet-actions">
          <button className="xl-btn" onClick={sheetOps.addSheet} title="Add sheet"><Icon name="plus" size={12} /> Sheet</button>
          <button className="xl-btn" onClick={sheetOps.rename} title="Rename sheet">Rename</button>
          <button className="xl-btn" onClick={() => sheetOps.move(-1)} title="Move sheet left">←</button>
          <button className="xl-btn" onClick={() => sheetOps.move(1)} title="Move sheet right">→</button>
          <button className="xl-btn" onClick={sheetOps.toggleHidden} title="Hide or unhide sheet">{sheet.hidden ? 'Unhide' : 'Hide'}</button>
          <label className="xl-color-label">Tab <input type="color" value={colorInput(sheet.color || '#ffffff')} onChange={(e) => mutate((copy) => setSheetColor(copy, activeSheetIdx, e.target.value))} /></label>
          <button className="xl-btn" onClick={sheetOps.remove} title="Delete sheet">Delete</button>
        </div>
      </div>

      <div className="sheet-scroll xl-grid-scroll" tabIndex={0} onKeyDown={gridKeyDown}>
        {loading ? (
          <div className="pane-message">Opening workbook…</div>
        ) : (
          <table className="sheet-grid xl-grid">
            <colgroup>
              <col style={{ width: 46 }} />
              {Array.from({ length: maxDisplayCols }, (_, c) => <col key={c} style={{ width: colWidthPx(c) }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className="corner" style={{ position: 'sticky', top: 0, left: 0, zIndex: 6 }} />
                {Array.from({ length: maxDisplayCols }, (_, c) => (
                  <th key={c} className={`${active.c === c ? 'active-col' : ''} ${(sheet.frozenColumns ?? 0) > c ? 'xl-frozen-head' : ''}`} style={{ position: 'sticky', top: 0, zIndex: 4 }}>
                    {addressOf(0, c).replace(/\d+/g, '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxDisplayRows }, (_, r) => r)
                .filter((r) => !hiddenRowSet.has(r) || r === 0)
                .map((r) => {
                  const frozenRow = (sheet.frozenRows ?? 0) > r;
                  return (
                    <tr key={r} style={{ height: rowHeightPx(r) }}>
                      <th className={`row-head ${active.r === r ? 'active-row' : ''}`} style={{ position: 'sticky', left: 0, zIndex: 3, background: 'var(--surface)' }}>{r + 1}</th>
                      {Array.from({ length: maxDisplayCols }, (_, c) => {
                        const raw = getCellRaw(sheet, r, c);
                        const format = getCellFormat(sheet, r, c);
                        const cf = cfMap[`${r}:${c}`];
                        const cfStyle = cf?.style;
                        const spark = sparkByCell.get(addressOf(r, c));
                        const computed = spark ? '' : engine.getDisplay(activeSheetIdx, r, c);
                        const isFormula = raw.startsWith('=');
                        const isSelected = r >= selection.r1 && r <= selection.r2 && c >= selection.c1 && c <= selection.c2;
                        const isActiveCell = r === active.r && c === active.c;
                        const fill = cfStyle?.colorScaleFill ? `#${cfStyle.colorScaleFill}` : cfStyle?.fill || format.fill;
                        const style: React.CSSProperties = {
                          backgroundColor: fill,
                          color: cfStyle?.color || format.color,
                          fontWeight: cfStyle?.bold || format.bold ? 700 : undefined,
                          fontStyle: cfStyle?.italic || format.italic ? 'italic' : undefined,
                          textDecoration: `${cfStyle?.bold && format.underline ? '' : ''}${format.underline ? 'underline ' : ''}${format.strike ? 'line-through' : ''}`.trim() || undefined,
                          textAlign: format.hAlign,
                          fontSize: format.fontSize ? Math.max(9, format.fontSize) : undefined,
                          whiteSpace: format.wrapText ? 'normal' : 'nowrap',
                          verticalAlign: format.vAlign === 'top' ? 'top' : format.vAlign === 'center' ? 'middle' : 'bottom',
                        };
                        if (format.borders?.bottom) style.borderBottom = `1px solid ${format.borders.bottom.color || '#374151'}`;
                        if (format.borders?.top) style.borderTop = `1px solid ${format.borders.top.color || '#374151'}`;
                        if (format.borders?.left) style.borderLeft = `1px solid ${format.borders.left.color || '#374151'}`;
                        if (format.borders?.right) style.borderRight = `1px solid ${format.borders.right.color || '#374151'}`;
                        if (cfStyle?.dataBar) style.backgroundImage = `linear-gradient(to right, #${cfStyle.dataBar.color.replace('#', '')} ${Math.round(cfStyle.dataBar.percent * 100)}%, transparent ${Math.round(cfStyle.dataBar.percent * 100)}%)`;
                        if (frozenRow) { style.position = 'sticky'; style.top = 28; style.zIndex = 2; }
                        const frozenCol = (sheet.frozenColumns ?? 0) > c;
                        if (frozenCol) { style.position = 'sticky'; style.left = 46; style.zIndex = 2; }
                        return (
                          <td
                            key={c}
                            className={`${isActiveCell ? 'active-cell' : ''} ${isSelected && !isActiveCell ? 'xl-selected' : ''} ${isFormula ? 'formula-cell' : ''} ${frozenRow ? 'xl-frozen-row' : ''} ${frozenCol ? 'xl-frozen-col' : ''}`}
                            style={style}
                            onClick={(event) => selectCell(r, c, event.shiftKey)}
                            onDoubleClick={() => { setActive({ r, c }); setRangeEnd({ r, c }); focusFormula(); }}
                            title={isFormula ? raw : undefined}
                          >
                            {spark ? (
                              <span
                                className="xl-spark-cell"
                                dangerouslySetInnerHTML={{
                                  __html: renderSparklineSvg(spark, computeSparklineValues(engine, activeSheetIdx, spark.range), Math.max(40, colWidthPx(c) - 8), Math.max(14, rowHeightPx(r) - 6)),
                                }}
                              />
                            ) : (
                              <>
                                {cfStyle?.icon && <span className="xl-cf-icon">{cfStyle.icon.symbol}</span>}
                                {computed}
                              </>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
        {sheet.rows.length > maxDisplayRows && <div className="xl-grid-note">Showing first {maxDisplayRows} of {sheet.rows.length} rows. Use the name box or formulas to work with larger sheets.</div>}
      </div>

      <div className="editor-status">
        <span>Active {addressOf(active.r, active.c)} · {selectionRef}</span>
        <span>{sheet.name}{sheet.hidden ? ' (hidden)' : ''}</span>
        <span>Selection: {numericSummary.count} cells · {numericSummary.numericCount} numeric · sum {Math.round(numericSummary.sum * 1e6) / 1e6}</span>
        <span>{sheet.charts?.length || 0} chart(s) · {sheet.pivots?.length || 0} pivot(s) · {sheet.sparklines?.length || 0} sparkline(s)</span>
        <span>{FUNCTION_NAMES.length} formula functions · Arrow keys move · F2 edits · Delete clears</span>
      </div>

      {previewHtml !== null && (
        <div className="xl-modal-backdrop" onClick={() => setPreviewHtml(null)}>
          <div className="xl-modal" onClick={(e) => e.stopPropagation()}>
            <div className="xl-modal-head">
              <strong>Print preview — {sheet.name}</strong>
              <div className="xl-row">
                <button className="xl-btn primary" onClick={exportPdf}>Export PDF</button>
                <button className="xl-btn" onClick={() => setPreviewHtml(null)}>Close</button>
              </div>
            </div>
            <div className="xl-print-preview" dangerouslySetInnerHTML={{ __html: previewHtml }} />
          </div>
        </div>
      )}
    </div>
  );
}

export default SpreadsheetEditor;
