import React, { useEffect, useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { SHEET_COLS, SHEET_ROWS, sheetDocumentSpec } from '../../core/sheetsDocument';
import {
  chartData,
  nextChartId,
  sheetChartSvg,
  SHEET_CHART_KINDS,
  type SheetChart,
  type SheetChartKind,
} from '../../core/sheetCharts';
import { sheetToXlsx } from '../../core/xlsxWriter';
import { readXlsx } from '../../core/xlsxReader';
import {
  colIndexToLetter,
  evaluateCell,
  expandRange,
  formatCellValue,
  gridToCsv,
  parseCellRef,
} from '../../utils/spreadsheetEngine';

const COLS = Array.from({ length: SHEET_COLS }, (_, i) => colIndexToLetter(i));
const ROWS = Array.from({ length: SHEET_ROWS }, (_, i) => i + 1);
const CHART_KIND_LABELS: Record<SheetChartKind, string> = {
  bar: 'Bar',
  line: 'Line',
  pie: 'Pie',
};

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
  onUpdate: (args: {
    chartId: string;
    kind: SheetChartKind;
    title: string;
    range: string;
  }) => Promise<void>;
  onRemove: () => Promise<void>;
}

const ChartCard: React.FC<ChartCardProps> = ({ chart, grid, onUpdate, onRemove }) => {
  const [kind, setKind] = useState<SheetChartKind>(chart.kind);
  const [title, setTitle] = useState(chart.title);
  const [range, setRange] = useState(chart.range);

  // Keep the editor in step with undo/redo, which replaces the chart object.
  useEffect(() => {
    setKind(chart.kind);
    setTitle(chart.title);
    setRange(chart.range);
  }, [chart.id, chart.kind, chart.title, chart.range]);

  const data = chartData(grid, chart.range);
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

/**
 * Hi Sheets on the real project document: edits go through the document host,
 * autosave to the project, and survive reopening. Charts are saved data
 * bindings over ranges, not flattened images.
 */
export const HiSheetsProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(sheetDocumentSpec);
  const [selected, setSelected] = useState('A1');
  const [selectionAnchor, setSelectionAnchor] = useState('A1');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [chartKind, setChartKind] = useState<SheetChartKind>('bar');
  const [chartTitle, setChartTitle] = useState('Chart');
  const [chartRange, setChartRange] = useState('A1:B5');

  const grid = doc?.state.grid ?? {};
  const evaluated = useMemo(() => {
    const out: Record<string, string> = {};
    for (const ref of Object.keys(grid)) {
      out[ref] = String(formatCellValue(evaluateCell(ref, grid), 'general'));
    }
    return out;
  }, [grid]);

  const selectionRange = useMemo(
    () => selectionLabel(selectionAnchor, selected),
    [selectionAnchor, selected],
  );
  const selectedCells = useMemo(() => {
    if (!selectionRange.includes(':')) return new Set([selected]);
    const [start, end] = selectionRange.split(':');
    return new Set(expandRange(start, end));
  }, [selectionRange, selected]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Sheets</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to edit a real, saved sheet.
          </p>
        </div>
      </div>
    );
  }

  const selectCell = (ref: string, extend = false) => {
    setSelected(ref);
    if (!extend) setSelectionAnchor(ref);
    setDraft(grid[ref] ?? '');
    setEditing(null);
  };

  const commitDraft = async () => {
    await doc.execute('sheet.setCell', { cell: selected, value: draft });
  };

  const startEdit = (ref: string) => {
    setSelected(ref);
    setSelectionAnchor(ref);
    setEditing(ref);
    setEditValue(grid[ref] ?? '');
  };

  const commitEdit = async (ref: string) => {
    await doc.execute('sheet.setCell', { cell: ref, value: editValue });
    setEditing(null);
    setDraft(editValue);
  };

  const exportCsv = () => {
    const csv = gridToCsv(grid, SHEET_ROWS, SHEET_COLS);
    downloadFile(`${doc.state.title || 'sheet'}.csv`, 'text/csv;charset=utf-8', csv);
  };

  const exportXlsx = () => {
    const bytes = sheetToXlsx(doc.state);
    downloadFile(
      `${doc.state.title || 'sheet'}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes as BlobPart,
    );
  };

  /** Import the first worksheet of an .xlsx file as one reversible command. */
  const importXlsxFile = async (file: File) => {
    setImporting(true);
    setImportError(null);
    setImportNotice(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { state, warnings } = readXlsx(bytes);
      await doc.execute('sheet.replaceContent', {
        title: state.title,
        grid: state.grid,
        charts: state.charts ?? [],
      });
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
      id: nextChartId(doc.state.charts ?? []),
      kind: chartKind,
      title: chartTitle,
      range,
    });
  };

  const charts = doc.state.charts ?? [];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        {titleDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setTitleDraft(doc.state.title)}
            title="Rename sheet"
          >
            {doc.state.title}
          </button>
        ) : (
          <input
            autoFocus
            value={titleDraft}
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
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={() => void doc.redo()}
          disabled={!doc.canRedo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Redo
        </button>
        <button
          type="button"
          onClick={exportCsv}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export CSV
        </button>
        <button
          type="button"
          onClick={exportXlsx}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export XLSX
        </button>
        <label
          className={`px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] cursor-pointer ${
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
          placeholder="Value or =FORMULA(...)"
          aria-label="Selected cell value or formula"
          className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent font-mono"
        />
        <button
          type="button"
          onClick={() => void commitDraft()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Set
        </button>
      </div>

      <div className="flex flex-1 min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          <div className="px-3 py-1 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-[11px] opacity-70">
            Selection: <span className="font-mono">{selectionRange}</span> · Shift+click to select a
            range for a chart
          </div>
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
                {ROWS.map((row) => (
                  <tr key={row}>
                    <td className="sticky left-0 z-10 bg-[#eef3fb] dark:bg-[#0b1324] border border-[#c9d5e6] dark:border-[#1b2a47] text-center w-10">
                      {row}
                    </td>
                    {COLS.map((col) => {
                      const ref = `${col}${row}`;
                      const raw = grid[ref] ?? '';
                      const isEditing = editing === ref;
                      const inSelection = selectedCells.has(ref);
                      return (
                        <td
                          key={ref}
                          onClick={(event) => selectCell(ref, event.shiftKey)}
                          onDoubleClick={() => startEdit(ref)}
                          className={`h-6 px-1 border border-[#dbe4f0] dark:border-[#16233c] overflow-hidden whitespace-nowrap cursor-cell ${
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
            <h3 className="text-xs font-bold uppercase tracking-wide">Charts</h3>
            <p className="text-[11px] opacity-60 mt-1">
              First column = category labels, remaining columns = numeric series. An optional first
              row of text names the series.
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
              No charts yet. Select a range that includes labels and numbers, then add one.
            </p>
          ) : (
            <div className="space-y-3">
              {charts.map((chart) => (
                <ChartCard
                  key={chart.id}
                  chart={chart}
                  grid={grid}
                  onUpdate={(args) => doc.execute('sheet.updateChart', args)}
                  onRemove={() => doc.execute('sheet.removeChart', { chartId: chart.id })}
                />
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
