import React, { useEffect, useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CELL_NUMBER_FORMATS,
  SHEET_COLS,
  SHEET_ROWS,
  initialSheetState,
  nextSheetId,
  normalizeSheetState,
  sheetDocumentSpec,
  sheetResolver,
  type CellFormat,
  type CellNumberFormat,
  type SheetTab,
} from '../../core/sheetsDocument';
import {
  chartData,
  nextChartId,
  sheetChartSvg,
  SHEET_CHART_KINDS,
  type SheetChart,
  type SheetChartKind,
} from '../../core/sheetCharts';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';
import { sheetToXlsx } from '../../core/xlsxWriter';
import { readXlsx } from '../../core/xlsxReader';
import {
  colIndexToLetter,
  evaluateCell,
  expandRange,
  formatCellValue,
  gridToCsv,
  parseCellRef,
  type SheetResolver,
} from '../../utils/spreadsheetEngine';

const COLS = Array.from({ length: SHEET_COLS }, (_, i) => colIndexToLetter(i));
const ROWS = Array.from({ length: SHEET_ROWS }, (_, i) => i + 1);
const CHART_KIND_LABELS: Record<SheetChartKind, string> = {
  bar: 'Bar',
  line: 'Line',
  pie: 'Pie',
};
const FORMAT_LABELS: Record<CellNumberFormat, string> = {
  general: 'General',
  number: 'Number',
  currency: 'Currency',
  percent: 'Percent',
};
const EMPTY_FORMATS: Record<string, CellFormat> = {};

function selectionLabel(anchor: string, focus: string): string {
  const a = parseCellRef(anchor);
  const b = parseCellRef(focus);
  if (!a || !b) return focus;
  const c0 = Math.min(a.col, b.col);
  const c1 = Math.max(a.col, b.col);
  const r0 = Math.min(a.row, b.row);
  const r1 = Math.max(a.row, b.row);
  const start = `${colIndexToLetter(c0)}${r0 + 1}`;
  const end = `${colIndexToLetter(c1)}${r1 + 1}`;
  return start === end ? start : `${start}:${end}`;
}

function downloadFile(filename: string, type: string, content: BlobPart): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

interface ChartCardProps {
  chart: SheetChart;
  grid: Record<string, string>;
  resolver: SheetResolver;
  onUpdate: (args: {
    chartId: string;
    kind: SheetChartKind;
    title: string;
    range: string;
  }) => Promise<void>;
  onRemove: () => Promise<void>;
}

const ChartCard: React.FC<ChartCardProps> = ({ chart, grid, resolver, onUpdate, onRemove }) => {
  const [kind, setKind] = useState<SheetChartKind>(chart.kind);
  const [title, setTitle] = useState(chart.title);
  const [range, setRange] = useState(chart.range);

  // Keep the editor in step with undo/redo, which replaces the chart object.
  useEffect(() => {
    setKind(chart.kind);
    setTitle(chart.title);
    setRange(chart.range);
  }, [chart.id, chart.kind, chart.title, chart.range]);

  const data = chartData(grid, chart.range, resolver);
  const svg = data ? sheetChartSvg(chart, data) : null;
  const imageSrc = svg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    : null;

  const saveSvg = () => {
    if (!svg) return;
    downloadFile(`${chart.title.trim() || chart.id}.svg`, 'image/svg+xml;charset=utf-8', svg);
  };

  return (
    <div className="border border-[#c9d5e6] dark:border-[#1b2a47] p-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide opacity-60">
          {CHART_KIND_LABELS[chart.kind]}
        </span>
        <span className="ml-auto text-[10px] opacity-40 font-mono">{chart.id}</span>
      </div>

      {imageSrc ? (
        <img
          src={imageSrc}
          width={480}
          height={280}
          alt={`${chart.title || 'Untitled chart'}: ${chart.kind} chart of ${chart.range}`}
          className="w-full h-auto border border-[#e5e7eb] dark:border-[#22304d] bg-white"
        />
      ) : (
        <div className="h-32 flex items-center justify-center border border-dashed border-[#c9d5e6] dark:border-[#1b2a47] text-xs opacity-60">
          {range ? 'No data in this range' : 'No range'}
        </div>
      )}

      <label className="block text-[10px] uppercase tracking-wide opacity-60">
        Title
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
        />
      </label>
      <div className="flex gap-1.5">
        <label className="flex-1 text-[10px] uppercase tracking-wide opacity-60">
          Kind
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as SheetChartKind)}
            className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
          >
            {SHEET_CHART_KINDS.map((item) => (
              <option key={item} value={item}>
                {CHART_KIND_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex-1 text-[10px] uppercase tracking-wide opacity-60">
          Range
          <input
            value={range}
            onChange={(event) => setRange(event.target.value)}
            placeholder="A1:B5"
            className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal font-mono"
          />
        </label>
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => void onUpdate({ chartId: chart.id, kind, title, range })}
          className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs"
        >
          Update chart
        </button>
        <button
          type="button"
          onClick={saveSvg}
          disabled={!svg}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs disabled:opacity-40"
        >
          SVG
        </button>
        <button
          type="button"
          onClick={() => void onRemove()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs text-red-600"
        >
          Remove
        </button>
      </div>
    </div>
  );
};

const TAB_BUTTON =
  'px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs disabled:opacity-40';

/**
 * Hi Sheets on the real project document: edits go through the document host,
 * autosave to the project, and survive reopening. A workbook holds multiple
 * sheets with cross-sheet formulas; charts are saved data bindings over
 * ranges, not flattened images.
 */
export const HiSheetsProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(sheetDocumentSpec);
  const [activeSheetId, setActiveSheetId] = useState('sheet-1');
  const [selected, setSelected] = useState('A1');
  const [selectionAnchor, setSelectionAnchor] = useState('A1');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [sheetNameDraft, setSheetNameDraft] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [chartKind, setChartKind] = useState<SheetChartKind>('bar');
  const [chartTitle, setChartTitle] = useState('Chart');
  const [chartRange, setChartRange] = useState('A1:B5');
  const [filterText, setFilterText] = useState('');
  const [filterCol, setFilterCol] = useState('A');

  const workbook = useMemo(
    () => normalizeSheetState(doc?.state ?? initialSheetState),
    [doc?.state],
  );
  const sheets = workbook.sheets;
  const activeSheet = sheets.find((sheet) => sheet.id === activeSheetId) ?? sheets[0];
  const grid = activeSheet?.grid ?? {};
  const formats = activeSheet?.formats ?? EMPTY_FORMATS;
  const resolver = useMemo(() => sheetResolver(workbook), [workbook]);
  const evaluated = useMemo(() => {
    const out: Record<string, string> = {};
    for (const ref of Object.keys(grid)) {
      const format = formats[ref]?.format ?? 'general';
      out[ref] = String(formatCellValue(evaluateCell(ref, grid, new Set(), resolver), format));
    }
    return out;
  }, [grid, formats, resolver]);

  const selectionRange = useMemo(
    () => selectionLabel(selectionAnchor, selected),
    [selectionAnchor, selected],
  );
  const selectedCells = useMemo(() => {
    if (!selectionRange.includes(':')) return new Set([selected]);
    const [start, end] = selectionRange.split(':');
    return new Set(expandRange(start, end));
  }, [selectionRange, selected]);

  const ghost = useGhostSketch({
    workspace: 'sheets',
    prompt:
      'Suggest the next useful spreadsheet formula for the selected cell or range. Use real sheet names and cell references only.',
    context: {
      sheet: activeSheet.name,
      selection: selectionRange,
      selected,
      headers: Object.keys(grid).slice(0, 12),
      rows: ROWS.filter((row) => grid[`A${row}`] || grid[`B${row}`]).slice(0, 8).map((row) => ({
        row,
        values: COLS.slice(0, 4).map((col) => grid[`${col}${row}`] ?? ''),
      })),
    },
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (suggestion.workspace !== 'sheets') return;
      const formula = typeof suggestion.data.formula === 'string' ? suggestion.data.formula.trim() : '';
      if (!doc || !formula) return;
      await doc.execute('sheet.setCell', { sheet: activeSheet.id, ref: selected, value: formula });
      setDraft(formula);
    },
  });

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Sheets</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to edit a real, saved workbook.
          </p>
        </div>
      </div>
    );
  }

  const sheetRef = activeSheet.id;
  const activeFormat = formats[selected] ?? {};

  const applyFormat = async (patch: CellFormat) => {
    await doc.execute('sheet.formatCells', { sheet: sheetRef, range: selectionRange, patch });
  };

  const clearFormat = async () => {
    await doc.execute('sheet.clearCellFormat', { sheet: sheetRef, range: selectionRange });
  };

  const sortSelection = async (descending: boolean) => {
    const [start, end] = (selectionRange.includes(':') ? selectionRange.split(':') : [selected, selected]) as [string, string];
    const a = parseCellRef(start);
    const b = parseCellRef(end);
    if (!a || !b) return;
    const c0 = Math.min(a.col, b.col);
    const c1 = Math.max(a.col, b.col);
    let r0 = Math.min(a.row, b.row);
    let r1 = Math.max(a.row, b.row);
    if (!selectionRange.includes(':')) {
      const used = Object.keys(grid)
        .map((ref) => parseCellRef(ref))
        .filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.col === c0)
        .map((cell) => cell.row);
      r0 = 0;
      r1 = used.length ? Math.max(...used) : r1;
    }
    const rows = Array.from({ length: r1 - r0 + 1 }, (_, index) => r0 + index);
    const keyCol = colIndexToLetter(c0);
    const compare = (rowA: number, rowB: number): number => {
      const aRaw = grid[`${keyCol}${rowA + 1}`] ?? '';
      const bRaw = grid[`${keyCol}${rowB + 1}`] ?? '';
      const aNumber = Number(evaluated[`${keyCol}${rowA + 1}`] ?? aRaw);
      const bNumber = Number(evaluated[`${keyCol}${rowB + 1}`] ?? bRaw);
      const result =
        Number.isFinite(aNumber) && Number.isFinite(bNumber)
          ? aNumber - bNumber
          : String(aRaw).localeCompare(String(bRaw), undefined, { numeric: true, sensitivity: 'base' });
      return descending ? -result : result;
    };
    rows.sort(compare);
    const nextGrid = { ...grid };
    for (let c = c0; c <= c1; c += 1) {
      const col = colIndexToLetter(c);
      rows.forEach((sourceRow, index) => {
        const targetRow = r0 + index + 1;
        nextGrid[`${col}${targetRow}`] = grid[`${col}${sourceRow + 1}`] ?? '';
      });
    }
    await doc.execute('sheet.replaceGrid', { sheet: sheetRef, grid: nextGrid });
  };

  const filteredRows = ROWS.filter((row) => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return true;
    return String(grid[`${filterCol}${row}`] ?? '').toLowerCase().includes(needle);
  });

  const selectedPosition = parseCellRef(selected);
  const selectedRow = (selectedPosition?.row ?? 0) + 1;
  const selectedCol = (selectedPosition?.col ?? 0) + 1;
  const insertRow = async () => {
    await doc.execute('sheet.insertRow', { sheet: sheetRef, row: selectedRow });
  };
  const deleteRow = async () => {
    await doc.execute('sheet.deleteRow', { sheet: sheetRef, row: selectedRow });
  };
  const insertColumn = async () => {
    await doc.execute('sheet.insertColumn', { sheet: sheetRef, column: selectedCol });
  };
  const deleteColumn = async () => {
    await doc.execute('sheet.deleteColumn', { sheet: sheetRef, column: selectedCol });
  };

  /** Show a sheet tab and reset the cell selection to A1. */
  const activateSheet = (id: string, nextGrid?: Record<string, string>) => {
    const targetGrid = nextGrid ?? sheets.find((sheet) => sheet.id === id)?.grid ?? {};
    setActiveSheetId(id);
    setSelected('A1');
    setSelectionAnchor('A1');
    setEditing(null);
    setDraft(targetGrid.A1 ?? '');
  };

  const selectCell = (ref: string, extend = false) => {
    setSelected(ref);
    if (!extend) setSelectionAnchor(ref);
    setDraft(grid[ref] ?? '');
    setEditing(null);
  };

  const commitDraft = async () => {
    await doc.execute('sheet.setCell', { sheet: sheetRef, cell: selected, value: draft });
  };

  const startEdit = (ref: string) => {
    setSelected(ref);
    setSelectionAnchor(ref);
    setEditing(ref);
    setEditValue(grid[ref] ?? '');
  };

  const commitEdit = async (ref: string) => {
    await doc.execute('sheet.setCell', { sheet: sheetRef, cell: ref, value: editValue });
    setEditing(null);
    setDraft(editValue);
  };

  const addSheet = async () => {
    const id = nextSheetId(sheets);
    await doc.execute('sheet.addSheet', { id });
    activateSheet(id, {});
  };

  const duplicateSheet = async () => {
    const id = nextSheetId(sheets);
    await doc.execute('sheet.duplicateSheet', { sheetId: sheetRef, id });
    activateSheet(id, activeSheet.grid);
  };

  const removeSheet = async () => {
    if (sheets.length <= 1) return;
    const index = sheets.findIndex((sheet) => sheet.id === sheetRef);
    const remaining = sheets.filter((sheet) => sheet.id !== sheetRef);
    const neighbor = remaining[Math.min(index, remaining.length - 1)];
    await doc.execute('sheet.removeSheet', { sheetId: sheetRef });
    activateSheet(neighbor.id, neighbor.grid);
  };

  const moveSheet = async (delta: number) => {
    const index = sheets.findIndex((sheet) => sheet.id === sheetRef);
    const toIndex = index + delta;
    if (toIndex < 0 || toIndex >= sheets.length) return;
    await doc.execute('sheet.moveSheet', { sheetId: sheetRef, toIndex });
  };

  const startRenameSheet = (sheet: SheetTab) => {
    setRenamingSheetId(sheet.id);
    setSheetNameDraft(sheet.name);
  };

  const commitSheetRename = async () => {
    if (!renamingSheetId) return;
    const sheetId = renamingSheetId;
    const name = sheetNameDraft.trim();
    setRenamingSheetId(null);
    const current = sheets.find((sheet) => sheet.id === sheetId);
    if (!name || !current || name === current.name) return;
    await doc.execute('sheet.renameSheet', { sheetId, name });
  };

  const exportCsv = () => {
    const csv = gridToCsv(grid, SHEET_ROWS, SHEET_COLS, resolver);
    downloadFile(
      `${doc.state.title || 'workbook'}-${activeSheet.name}.csv`,
      'text/csv;charset=utf-8',
      csv,
    );
  };

  const exportXlsx = () => {
    const bytes = sheetToXlsx(doc.state);
    downloadFile(
      `${doc.state.title || 'workbook'}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes as BlobPart,
    );
  };

  /** Import every worksheet of an .xlsx file as one reversible command. */
  const importXlsxFile = async (file: File) => {
    setImporting(true);
    setImportError(null);
    setImportNotice(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { state, warnings } = readXlsx(bytes);
      await doc.execute('sheet.replaceContent', { title: state.title, sheets: state.sheets });
      const first = state.sheets[0];
      setActiveSheetId(first?.id ?? 'sheet-1');
      setSelected('A1');
      setSelectionAnchor('A1');
      setEditing(null);
      setDraft(first?.grid.A1 ?? '');
      if (warnings.length > 0) setImportNotice(warnings.join(' '));
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    } finally {
      setImporting(false);
    }
  };

  const addChart = async () => {
    const range = chartRange.trim();
    if (!range.includes(':')) {
      return;
    }
    await doc.execute('sheet.addChart', {
      sheet: sheetRef,
      id: nextChartId(activeSheet.charts),
      kind: chartKind,
      title: chartTitle,
      range,
    });
  };

  const charts = activeSheet.charts;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        {titleDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setTitleDraft(doc.state.title)}
            title="Rename workbook"
          >
            {doc.state.title}
          </button>
        ) : (
          <input
            autoFocus
            value={titleDraft}
            aria-label="Workbook title"
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => setTitleDraft(null)}
            onKeyDown={async (event) => {
              if (event.key === 'Enter') {
                await doc.execute('sheet.rename', { title: titleDraft });
                setTitleDraft(null);
              }
              if (event.key === 'Escape') setTitleDraft(null);
            }}
            className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm font-bold"
          />
        )}
        <button
          type="button"
          onClick={() => void doc.undo()}
          disabled={!doc.canUndo}
          className={TAB_BUTTON}
        >
          Undo
        </button>
        <button
          type="button"
          onClick={() => void doc.redo()}
          disabled={!doc.canRedo}
          className={TAB_BUTTON}
        >
          Redo
        </button>
        <button type="button" onClick={exportCsv} className={TAB_BUTTON}>
          Export CSV
        </button>
        <button type="button" onClick={exportXlsx} className={TAB_BUTTON}>
          Export XLSX
        </button>
        <label
          className={`${TAB_BUTTON} cursor-pointer ${
            importing ? 'opacity-40 pointer-events-none' : ''
          }`}
        >
          {importing ? 'Importing…' : 'Import XLSX'}
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importXlsxFile(file);
            }}
          />
        </label>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
        {importError && <span className="text-red-500">{importError}</span>}
        {importNotice && <span className="text-amber-600">{importNotice}</span>}
      </div>

      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        <span className="w-12 font-mono font-bold">{selected}</span>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void commitDraft();
            if (event.key === 'Escape') setDraft(grid[selected] ?? '');
          }}
          placeholder="Value or =FORMULA(...) or =Sheet2!A1"
          aria-label="Selected cell value or formula"
          className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent font-mono"
        />
        <button type="button" onClick={() => void commitDraft()} className={TAB_BUTTON}>
          Set
        </button>
      </div>

      <div
        className="flex items-center gap-1.5 px-3 py-1 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs"
        role="toolbar"
        aria-label="Cell formatting"
      >
        <span className="text-[10px] uppercase tracking-wide opacity-60">
          Format {selectionRange}
        </span>
        <button
          type="button"
          aria-pressed={activeFormat.bold === true}
          onClick={() => void applyFormat({ bold: activeFormat.bold !== true })}
          className={`px-2 py-1 border font-bold ${
            activeFormat.bold
              ? 'bg-[#dbeafe] dark:bg-[#13284a] border-[#1d4ed8] dark:border-[#38bdf8]'
              : 'border-[#c9d5e6] dark:border-[#1b2a47]'
          }`}
          title="Bold the selected cells"
        >
          Bold
        </button>
        <button
          type="button"
          aria-pressed={activeFormat.italic === true}
          onClick={() => void applyFormat({ italic: activeFormat.italic !== true })}
          className={`px-2 py-1 border italic ${
            activeFormat.italic
              ? 'bg-[#dbeafe] dark:bg-[#13284a] border-[#1d4ed8] dark:border-[#38bdf8]'
              : 'border-[#c9d5e6] dark:border-[#1b2a47]'
          }`}
          title="Italicise the selected cells"
        >
          Italic
        </button>
        <label className="flex items-center gap-1 text-[10px] uppercase tracking-wide opacity-60">
          Number
          <select
            aria-label="Number format"
            value={activeFormat.format ?? 'general'}
            onChange={(event) =>
              void applyFormat({ format: event.target.value as CellNumberFormat })
            }
            className="px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
          >
            {CELL_NUMBER_FORMATS.map((item) => (
              <option key={item} value={item}>
                {FORMAT_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void clearFormat()}
          className={TAB_BUTTON}
          title="Remove bold, italic and number format from the selected cells"
        >
          Clear format
        </button>
        <span className="w-px h-4 bg-[#c9d5e6] dark:bg-[#1b2a47] mx-1" />
        <button
          type="button"
          onClick={() => void insertRow()}
          className={TAB_BUTTON}
          title={`Insert a row at row ${selectedRow}`}
        >
          + Row
        </button>
        <button
          type="button"
          onClick={() => void deleteRow()}
          className={TAB_BUTTON}
          title={`Delete row ${selectedRow}`}
        >
          - Row
        </button>
        <button
          type="button"
          onClick={() => void insertColumn()}
          className={TAB_BUTTON}
          title={`Insert a column at column ${colIndexToLetter(selectedCol - 1)}`}
        >
          + Col
        </button>
        <button
          type="button"
          onClick={() => void deleteColumn()}
          className={TAB_BUTTON}
          title={`Delete column ${colIndexToLetter(selectedCol - 1)}`}
        >
          - Col
        </button>
      </div>

      <div
        className="flex items-center gap-1 px-3 py-1.5 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs overflow-x-auto"
        role="tablist"
        aria-label="Workbook sheets"
      >
        {sheets.map((sheet) =>
          renamingSheetId === sheet.id ? (
            <input
              key={sheet.id}
              autoFocus
              value={sheetNameDraft}
              aria-label="Sheet name"
              onChange={(event) => setSheetNameDraft(event.target.value)}
              onBlur={() => void commitSheetRename()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void commitSheetRename();
                if (event.key === 'Escape') setRenamingSheetId(null);
              }}
              className="w-28 px-2 py-1 border border-[#1d4ed8] dark:border-[#38bdf8] bg-transparent text-xs"
            />
          ) : (
            <button
              key={sheet.id}
              type="button"
              role="tab"
              aria-selected={sheet.id === activeSheet.id}
              onClick={() => activateSheet(sheet.id)}
              onDoubleClick={() => startRenameSheet(sheet)}
              title="Double-click to rename"
              className={`px-2 py-1 border whitespace-nowrap ${
                sheet.id === activeSheet.id
                  ? 'font-bold bg-[#dbeafe] dark:bg-[#13284a] border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              {sheet.name}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => void addSheet()}
          className={TAB_BUTTON}
          title="Add a new sheet"
        >
          + Sheet
        </button>
        <button
          type="button"
          onClick={() => startRenameSheet(activeSheet)}
          className={TAB_BUTTON}
          title="Rename the current sheet"
        >
          Rename
        </button>
        <button
          type="button"
          onClick={() => void duplicateSheet()}
          className={TAB_BUTTON}
          title="Copy the current sheet"
        >
          Duplicate
        </button>
        <button
          type="button"
          onClick={() => void moveSheet(-1)}
          disabled={sheets[0]?.id === activeSheet.id}
          className={TAB_BUTTON}
          title="Move the current sheet left"
        >
          Move left
        </button>
        <button
          type="button"
          onClick={() => void moveSheet(1)}
          disabled={sheets[sheets.length - 1]?.id === activeSheet.id}
          className={TAB_BUTTON}
          title="Move the current sheet right"
        >
          Move right
        </button>
        <button
          type="button"
          onClick={() => void removeSheet()}
          disabled={sheets.length <= 1}
          className={`${TAB_BUTTON} text-red-600`}
          title={sheets.length <= 1 ? 'A workbook must keep at least one sheet' : 'Delete the current sheet'}
        >
          Delete
        </button>
      </div>

      <div className="flex flex-1 min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          <div className="px-3 py-1 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-[11px] opacity-70">
            Sheet: <span className="font-mono">{activeSheet.name}</span> · Selection:{' '}
            <span className="font-mono">{selectionRange}</span> · Shift+click to select a range for
            a chart · Formula example: <span className="font-mono">=Sheet2!A1</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#c9d5e6] px-3 py-1 text-[10px] dark:border-[#1b2a47]">
            <button type="button" onClick={() => void sortSelection(false)} className={TAB_BUTTON} title="Sort selected rows ascending by the first selected column">
              Sort ↑
            </button>
            <button type="button" onClick={() => void sortSelection(true)} className={TAB_BUTTON} title="Sort selected rows descending by the first selected column">
              Sort ↓
            </button>
            <span className="mx-1 h-3 w-px bg-[var(--hi-border)]" />
            <label className="flex items-center gap-1">
              Filter rows
              <select value={filterCol} onChange={(event) => setFilterCol(event.target.value)} className="border border-[#c9d5e6] bg-transparent px-1 py-0.5 dark:border-[#1b2a47]" aria-label="Filter column">
                {COLS.map((col) => <option key={col} value={col}>{col}</option>)}
              </select>
              <input
                value={filterText}
                onChange={(event) => setFilterText(event.target.value)}
                placeholder="text…"
                aria-label="Filter rows by text"
                className="w-28 border border-[#c9d5e6] bg-transparent px-1 py-0.5 dark:border-[#1b2a47]"
              />
            </label>
            {filterText && <span className="text-[var(--hi-text-muted)]">{filteredRows.length} of {ROWS.length} rows</span>}
            <button type="button" onClick={() => setFilterText('')} className={TAB_BUTTON} disabled={!filterText}>Clear</button>
          </div>
          {ghost.suggestion && (
            <div className="flex items-center gap-2 border-b border-[var(--hi-border)] px-3 py-1">
              <GhostHintBar
                suggestion={ghost.suggestion}
                status={ghost.status}
                isLocal={ghost.isLocal}
                onAccept={() => void ghost.accept()}
                onRefresh={ghost.refresh}
                onDismiss={ghost.dismiss}
              />
              <span className="font-mono text-[10px] text-[var(--hi-text-muted)]">
                {typeof ghost.suggestion.data.formula === 'string' ? ghost.suggestion.data.formula : ''}
              </span>
            </div>
          )}
          <div className="flex-1 overflow-auto">
            <table className="border-collapse text-xs font-mono select-none">
              <thead>
                <tr>
                  <th className="sticky top-0 left-0 z-20 w-10 bg-[#eef3fb] dark:bg-[#0b1324] border border-[#c9d5e6] dark:border-[#1b2a47]" />
                  {COLS.map((col) => (
                    <th
                      key={col}
                      className="sticky top-0 z-10 w-28 min-w-28 bg-[#eef3fb] dark:bg-[#0b1324] border border-[#c9d5e6] dark:border-[#1b2a47] font-bold"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row}>
                    <td className="sticky left-0 z-10 bg-[#eef3fb] dark:bg-[#0b1324] border border-[#c9d5e6] dark:border-[#1b2a47] text-center w-10">
                      {row}
                    </td>
                    {COLS.map((col) => {
                      const ref = `${col}${row}`;
                      const raw = grid[ref] ?? '';
                      const isEditing = editing === ref;
                      const inSelection = selectedCells.has(ref);
                      const cellFormat = formats[ref];
                      return (
                        <td
                          key={ref}
                          onClick={(event) => selectCell(ref, event.shiftKey)}
                          onDoubleClick={() => startEdit(ref)}
                          className={`h-6 px-1 border border-[#dbe4f0] dark:border-[#16233c] overflow-hidden whitespace-nowrap cursor-cell ${
                            cellFormat?.bold ? 'font-bold' : ''
                          } ${cellFormat?.italic ? 'italic' : ''} ${
                            inSelection ? 'bg-[#dbeafe] dark:bg-[#13284a]' : ''
                          } ${
                            selected === ref
                              ? 'outline outline-2 outline-[#1d4ed8] dark:outline-[#38bdf8]'
                              : ''
                          }`}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              value={editValue}
                              onChange={(event) => setEditValue(event.target.value)}
                              onBlur={() => void commitEdit(ref)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') void commitEdit(ref);
                                if (event.key === 'Escape') setEditing(null);
                              }}
                              className="w-full bg-transparent outline-none"
                            />
                          ) : (
                            (evaluated[ref] ?? '') || (raw === '' ? '' : raw)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="w-80 shrink-0 border-l border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-3 space-y-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide">
              Charts · {activeSheet.name}
            </h3>
            <p className="text-[11px] opacity-60 mt-1">
              First column = category labels, remaining columns = numeric series. An optional first
              row of text names the series. Charts belong to the current sheet.
            </p>
          </div>

          <div className="border border-[#c9d5e6] dark:border-[#1b2a47] p-2 space-y-2">
            <label className="block text-[10px] uppercase tracking-wide opacity-60">
              Chart title
              <input
                value={chartTitle}
                onChange={(event) => setChartTitle(event.target.value)}
                className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
              />
            </label>
            <div className="flex gap-1.5">
              <label className="flex-1 text-[10px] uppercase tracking-wide opacity-60">
                Kind
                <select
                  value={chartKind}
                  onChange={(event) => setChartKind(event.target.value as SheetChartKind)}
                  className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
                >
                  {SHEET_CHART_KINDS.map((item) => (
                    <option key={item} value={item}>
                      {CHART_KIND_LABELS[item]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex-1 text-[10px] uppercase tracking-wide opacity-60">
                Range
                <input
                  value={chartRange}
                  onChange={(event) => setChartRange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void addChart();
                  }}
                  placeholder="A1:B5"
                  className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal font-mono"
                />
              </label>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!selectionRange.includes(':')}
                onClick={() => setChartRange(selectionRange)}
                className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs disabled:opacity-40"
                title="Select a range with Shift+click first"
              >
                Use {selectionRange}
              </button>
              <button
                type="button"
                onClick={() => void addChart()}
                className="px-3 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs font-bold"
              >
                Add chart
              </button>
            </div>
          </div>

          {charts.length === 0 ? (
            <p className="text-xs opacity-60">
              No charts on this sheet yet. Select a range that includes labels and numbers, then
              add one.
            </p>
          ) : (
            <div className="space-y-3">
              {charts.map((chart) => (
                <ChartCard
                  key={chart.id}
                  chart={chart}
                  grid={grid}
                  resolver={resolver}
                  onUpdate={(args) =>
                    doc.execute('sheet.updateChart', { ...args, sheet: sheetRef })
                  }
                  onRemove={() =>
                    doc.execute('sheet.removeChart', { sheet: sheetRef, chartId: chart.id })
                  }
                />
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
