import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownAZ,
  ArrowUpZA,
  BarChart3,
  Bold,
  Check,
  DollarSign,
  Download,
  FileSpreadsheet,
  FunctionSquare,
  Grid3X3,
  Italic,
  LineChart,
  PaintBucket,
  Percent,
  Plus,
  Sigma,
  Trash2,
  WrapText,
  Table2,
  Upload,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  CellGrid,
  colIndexToLetter,
  evaluateCell,
  formatCellValue,
  gridToCsv,
  parseCellRef,
} from '../../utils/spreadsheetEngine';
import { computeSheetsGhostForecast } from '../../utils/dynamicSketchEngine';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';

type SheetFormat = 'general' | 'currency' | 'percent' | 'number';
type RibbonTab = 'home' | 'insert' | 'formulas' | 'data' | 'view';

interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  bg?: string;
  color?: string;
  border?: boolean;
  wrap?: boolean;
}

interface SheetData {
  id: string;
  name: string;
  grid: CellGrid;
  formats: Record<string, SheetFormat>;
  styles: Record<string, CellStyle>;
}

const ROWS = 24;
const COLS = 14;

const FILL_SWATCHES = ['transparent', '#dcfce7', '#dbeafe', '#fef9c3', '#fee2e2', '#f1f5f9'];
const TEXT_SWATCHES = ['#0f172a', '#15803d', '#1d4ed8', '#b91c1c', '#475569'];

const INITIAL_SHEETS: SheetData[] = [
  {
    id: 's1',
    name: 'Q4 Operating Ledger',
    grid: {
      A1: 'Cost Center',
      B1: 'Oct',
      C1: 'Nov',
      D1: 'Dec',
      E1: 'Q4 Total',
      F1: 'Budget',
      G1: 'Variance',
      H1: 'Utilization',
      A2: 'Engineering Systems',
      B2: '48200',
      C2: '51400',
      D2: '54900',
      E2: '=SUM(B2:D2)',
      F2: '160000',
      G2: '=F2-E2',
      H2: '=E2/F2',
      A3: 'CAD & BIM Licensing',
      B3: '18600',
      C3: '18600',
      D3: '19200',
      E3: '=SUM(B3:D3)',
      F3: '55000',
      G3: '=F3-E3',
      H3: '=E3/F3',
      A4: 'Structural Testing Lab',
      B4: '22400',
      C4: '27800',
      D4: '24100',
      E4: '=SUM(B4:D4)',
      F4: '78000',
      G4: '=F4-E4',
      H4: '=E4/F4',
      A5: 'Facility Power & HVAC',
      B5: '31500',
      C5: '33200',
      D5: '36800',
      E5: '=SUM(B5:D5)',
      F5: '105000',
      G5: '=F5-E5',
      H5: '=E5/F5',
      A6: 'Clinical Workstation Ops',
      B6: '26900',
      C6: '28400',
      D6: '29100',
      E6: '=SUM(B6:D6)',
      F6: '86000',
      G6: '=F6-E6',
      H6: '=E6/F6',
      A7: 'Field Instrumentation',
      B7: '14800',
      C7: '16200',
      D7: '15300',
      E7: '=SUM(B7:D7)',
      F7: '49000',
      G7: '=F7-E7',
      H7: '=E7/F7',
      A8: 'Total Operating Cost',
      B8: '=SUM(B2:B7)',
      C8: '=SUM(C2:C7)',
      D8: '=SUM(D2:D7)',
      E8: '=SUM(E2:E7)',
      F8: '=SUM(F2:F7)',
      G8: '=SUM(G2:G7)',
      H8: '=E8/F8',
      A10: 'Average Monthly Spend',
      B10: '=AVERAGE(B2:B7)',
      C10: '=AVERAGE(C2:C7)',
      D10: '=AVERAGE(D2:D7)',
      A11: 'Peak Single Line Item',
      B11: '=MAX(B2:B7)',
      C11: '=MAX(C2:C7)',
      D11: '=MAX(D2:D7)',
      A12: 'Lowest Line Item',
      B12: '=MIN(B2:B7)',
      C12: '=MIN(C2:C7)',
      D12: '=MIN(D2:D7)',
    },
    formats: {
      B2: 'currency', C2: 'currency', D2: 'currency', E2: 'currency', F2: 'currency', G2: 'currency', H2: 'percent',
      B3: 'currency', C3: 'currency', D3: 'currency', E3: 'currency', F3: 'currency', G3: 'currency', H3: 'percent',
      B4: 'currency', C4: 'currency', D4: 'currency', E4: 'currency', F4: 'currency', G4: 'currency', H4: 'percent',
      B5: 'currency', C5: 'currency', D5: 'currency', E5: 'currency', F5: 'currency', G5: 'currency', H5: 'percent',
      B6: 'currency', C6: 'currency', D6: 'currency', E6: 'currency', F6: 'currency', G6: 'currency', H6: 'percent',
      B7: 'currency', C7: 'currency', D7: 'currency', E7: 'currency', F7: 'currency', G7: 'currency', H7: 'percent',
      B8: 'currency', C8: 'currency', D8: 'currency', E8: 'currency', F8: 'currency', G8: 'currency', H8: 'percent',
      B10: 'currency', C10: 'currency', D10: 'currency',
      B11: 'currency', C11: 'currency', D11: 'currency',
      B12: 'currency', C12: 'currency', D12: 'currency',
    },
    styles: {
      A1: { bold: true, bg: '#e2e8f0' }, B1: { bold: true, bg: '#e2e8f0', align: 'right' },
      C1: { bold: true, bg: '#e2e8f0', align: 'right' }, D1: { bold: true, bg: '#e2e8f0', align: 'right' },
      E1: { bold: true, bg: '#dcfce7', align: 'right' }, F1: { bold: true, bg: '#e2e8f0', align: 'right' },
      G1: { bold: true, bg: '#e2e8f0', align: 'right' }, H1: { bold: true, bg: '#e2e8f0', align: 'right' },
      A8: { bold: true, bg: '#f1f5f9', border: true }, B8: { bold: true, bg: '#f1f5f9', border: true },
      C8: { bold: true, bg: '#f1f5f9', border: true }, D8: { bold: true, bg: '#f1f5f9', border: true },
      E8: { bold: true, bg: '#dcfce7', border: true }, F8: { bold: true, bg: '#f1f5f9', border: true },
      G8: { bold: true, bg: '#f1f5f9', border: true }, H8: { bold: true, bg: '#f1f5f9', border: true },
    },
  },
  {
    id: 's2',
    name: 'Headcount & Rates',
    grid: {
      A1: 'Discipline', B1: 'FTE', C1: 'Rate ($/hr)', D1: 'Monthly Hrs', E1: 'Monthly Cost',
      A2: 'Software Engineers', B2: '12', C2: '95', D2: '160', E2: '=B2*C2*D2',
      A3: 'Architects (BIM)', B3: '6', C3: '105', D3: '160', E3: '=B3*C3*D3',
      A4: 'Structural Engineers', B4: '5', C4: '115', D4: '160', E4: '=B4*C4*D4',
      A5: 'Clinical Specialists', B5: '4', C5: '130', D5: '160', E5: '=B5*C5*D5',
      A6: 'Total', B6: '=SUM(B2:B5)', C6: '=AVERAGE(C2:C5)', D6: '160', E6: '=SUM(E2:E5)',
    },
    formats: {
      C2: 'currency', E2: 'currency', C3: 'currency', E3: 'currency',
      C4: 'currency', E4: 'currency', C5: 'currency', E5: 'currency',
      C6: 'currency', E6: 'currency',
    },
    styles: {
      A1: { bold: true, bg: '#e2e8f0' }, B1: { bold: true, bg: '#e2e8f0' }, C1: { bold: true, bg: '#e2e8f0' },
      D1: { bold: true, bg: '#e2e8f0' }, E1: { bold: true, bg: '#dcfce7' },
      A6: { bold: true, bg: '#f1f5f9' }, E6: { bold: true, bg: '#dcfce7' },
    },
  },
];

export const HiSheetsWorkspace: React.FC = () => {
  const [sheets, setSheets] = useState<SheetData[]>(INITIAL_SHEETS);
  const [activeSheetId, setActiveSheetId] = useState('s1');
  const [activeCell, setActiveCell] = useState('E8');
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState('');
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [showGridlines, setShowGridlines] = useState(true);
  const [heatmap, setHeatmap] = useState(false);
  const [chartType, setChartType] = useState<'bar' | 'line' | 'none'>('bar');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [tableName, setTableName] = useState('LedgerTable_Q4');
  const [showTableModal, setShowTableModal] = useState(false);
  const [sheetMode, setSheetMode] = useState<'grid' | 'bi' | 'schedule' | 'finance'>('grid');
  const [biMetric, setBiMetric] = useState<'actual' | 'budget' | 'variance'>('actual');
  const [biFilter, setBiFilter] = useState('All');
  const [ganttCriticalOnly, setGanttCriticalOnly] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const [ganttTasks, setGanttTasks] = useState<Array<{ id: string; task: string; start: number; width: number; owner: string; pct: number; dep: string; critical: boolean }>>([
    { id: 'gt1', task: 'Structural Frame Fabrication', start: 0, width: 42, owner: 'R. Patel', pct: 100, dep: '—', critical: true },
    { id: 'gt2', task: 'MEP Coordination & Clash Closeout', start: 25, width: 38, owner: 'M. Okafor', pct: 68, dep: 'GT1', critical: true },
    { id: 'gt3', task: 'Clinical Workstation Commissioning', start: 52, width: 40, owner: 'Dr. H. Sato', pct: 30, dep: 'GT2', critical: false },
  ]);
  const [financeTab, setFinanceTab] = useState<'ledger' | 'boq'>('ledger');
  const [newLedgerTitle, setNewLedgerTitle] = useState('');
  const [newLedgerAmt, setNewLedgerAmt] = useState('');
  const [ledgerRows, setLedgerRows] = useState<Array<{ id: string; item: string; stage: 'Approved' | 'Negotiation' | 'Pending Pay' | 'Draft'; amount: number }>>([
    { id: 'fn1', item: 'PO-2026-411 · Steel Supply', stage: 'Approved', amount: 142800 },
    { id: 'fn2', item: 'CRM-882 · Regional Clinic Retainer', stage: 'Negotiation', amount: 86000 },
    { id: 'fn3', item: 'INV-904 · BIM Coordination Audit', stage: 'Pending Pay', amount: 29400 },
  ]);

  const sheet = sheets.find((s) => s.id === activeSheetId) ?? sheets[0];
  const rawValue = sheet.grid[activeCell] ?? '';
  const activeStyle = sheet.styles[activeCell] ?? {};
  const activeFormat = sheet.formats[activeCell] ?? 'general';
  const activeComputed = evaluateCell(activeCell, sheet.grid);
  const activeError = typeof activeComputed === 'string' && activeComputed.startsWith('#') ? activeComputed : null;

  const updateSheet = (updater: (s: SheetData) => SheetData) => {
    setSheets((prev) => prev.map((s) => (s.id === sheet.id ? updater(s) : s)));
  };

  const setCellValue = (ref: string, val: string) => {
    updateSheet((s) => ({ ...s, grid: { ...s.grid, [ref]: val } }));
  };

  const patchStyle = (patch: Partial<CellStyle>) => {
    updateSheet((s) => ({
      ...s,
      styles: { ...s.styles, [activeCell]: { ...(s.styles[activeCell] ?? {}), ...patch } },
    }));
  };

  const setFormat = (fmt: SheetFormat) => {
    updateSheet((s) => ({ ...s, formats: { ...s.formats, [activeCell]: fmt } }));
  };

  const startEditing = (ref: string, initial?: string) => {
    setEditingCell(ref);
    setEditBuffer(initial !== undefined ? initial : sheet.grid[ref] ?? '');
  };

  const commitEdit = () => {
    if (editingCell) {
      setCellValue(editingCell, editBuffer);
      setEditingCell(null);
    }
  };

  const moveSelection = (dRow: number, dCol: number) => {
    const parsed = parseCellRef(activeCell);
    if (!parsed) return;
    const nextCol = Math.max(0, Math.min(COLS - 1, parsed.col + dCol));
    const nextRow = Math.max(0, Math.min(ROWS - 1, parsed.row + dRow));
    setActiveCell(`${colIndexToLetter(nextCol)}${nextRow + 1}`);
  };

  const sortColumnA = (dir: 'asc' | 'desc') => {
    if (sheet.id !== 's1') return;
    const rows: Record<string, string>[] = [];
    for (let r = 2; r <= 7; r++) {
      const obj: Record<string, string> = {};
      for (let c = 0; c < 4; c++) {
        const col = colIndexToLetter(c);
        obj[col] = sheet.grid[`${col}${r}`] ?? '';
      }
      rows.push(obj);
    }
    rows.sort((a, b) => (dir === 'asc' ? a.A.localeCompare(b.A) : b.A.localeCompare(a.A)));
    const nextGrid = { ...sheet.grid };
    rows.forEach((rowObj, idx) => {
      const r = idx + 2;
      ['A', 'B', 'C', 'D'].forEach((col) => {
        nextGrid[`${col}${r}`] = rowObj[col];
      });
    });
    updateSheet((s) => ({ ...s, grid: nextGrid }));
    setStatusMsg(`Sorted rows ${dir === 'asc' ? 'A→Z' : 'Z→A'}`);
    setTimeout(() => setStatusMsg(null), 1800);
  };

  const insertFormula = (fn: 'SUM' | 'AVERAGE' | 'MIN' | 'MAX' | 'COUNT') => {
    const parsed = parseCellRef(activeCell);
    if (!parsed) return;
    const col = colIndexToLetter(parsed.col);
    const endRow = Math.max(1, parsed.row);
    setCellValue(activeCell, `=${fn}(${col}2:${col}${endRow})`);
  };

  const addSheet = () => {
    const id = `s-${Date.now()}`;
    setSheets((prev) => [
      ...prev,
      { id, name: `Sheet${prev.length + 1}`, grid: { A1: 'Item', B1: 'Value' }, formats: {}, styles: { A1: { bold: true, bg: '#e2e8f0' }, B1: { bold: true, bg: '#e2e8f0' } } },
    ]);
    setActiveSheetId(id);
    setActiveCell('A1');
  };

  const exportCsv = () => {
    const csv = gridToCsv(sheet.grid, ROWS, COLS);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheet.name.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportWorkbookJson = () => {
    const blob = new Blob([JSON.stringify({ workbook: 'Q4_Operating_Ledger', sheets }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Q4_Operating_Ledger.workbook.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported workbook JSON');
    setTimeout(() => setStatusMsg(null), 1800);
  };

  const ghostForecast = useMemo(() => {
    const vals = [2, 3, 4].map((colIdx) => {
      const ref = `${colIndexToLetter(colIdx - 1)}8`;
      const v = evaluateCell(ref, sheet.grid);
      return typeof v === 'number' ? v : 0;
    });
    return computeSheetsGhostForecast(vals);
  }, [sheet.grid]);

  const applyForecastRow = () => {
    updateSheet((s) => ({
      ...s,
      grid: {
        ...s.grid,
        A15: 'Q1 Projected Run-Rate',
        B15: String(ghostForecast[0]),
        C15: String(ghostForecast[1]),
        D15: String(ghostForecast[2]),
        E15: '=SUM(B15:D15)',
      },
      formats: {
        ...s.formats,
        B15: 'currency',
        C15: 'currency',
        D15: 'currency',
        E15: 'currency',
      },
    }));
    setActiveCell('E15');
    setStatusMsg('Applied Q1 ghost forecast row');
    setTimeout(() => setStatusMsg(null), 2000);
  };

  const chartData = useMemo(() => {
    const items: { label: string; value: number }[] = [];
    for (let r = 2; r <= 7; r++) {
      const label = sheet.grid[`A${r}`] ?? '';
      const raw = evaluateCell(`E${r}`, sheet.grid);
      const val = typeof raw === 'number' ? raw : 0;
      if (label && val > 0) items.push({ label: label.split(' ')[0], value: val });
    }
    return items;
  }, [sheet]);

  const maxChartVal = Math.max(1, ...chartData.map((d) => d.value));

  const numericSelectionStats = useMemo(() => {
    const vals: number[] = [];
    Object.keys(sheet.grid).forEach((k) => {
      if (k.startsWith('E') && parseInt(k.slice(1), 10) >= 2 && parseInt(k.slice(1), 10) <= 7) {
        const v = evaluateCell(k, sheet.grid);
        if (typeof v === 'number') vals.push(v);
      }
    });
    const sum = vals.reduce((a, b) => a + b, 0);
    return { count: vals.length, sum, avg: vals.length ? sum / vals.length : 0 };
  }, [sheet]);

  const getHeatmapBg = (val: string | number) => {
    if (!heatmap || typeof val !== 'number' || val <= 0) return undefined;
    const ratio = Math.min(1, val / 160000);
    if (ratio > 0.7) return 'rgba(239, 68, 68, 0.16)';
    if (ratio > 0.35) return 'rgba(245, 158, 11, 0.16)';
    return 'rgba(16, 185, 129, 0.14)';
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#070c16] text-slate-900 dark:text-slate-100 overflow-hidden select-none">
      <div className="h-9 bg-[#0f2c59] text-white flex items-center justify-between px-3 shrink-0 border-b border-[#1d4ed8]/35">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 pr-2 border-r border-white/25">
            <FileSpreadsheet className="w-4 h-4 text-[#38bdf8]" />
            <span className="text-[12px] font-semibold tracking-tight whitespace-nowrap">Hi Sheets</span>
          </div>
          <span className="text-[12px] font-medium truncate">Q4_Operating_Ledger.xlsx</span>
          {statusMsg && (
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded flex items-center gap-1">
              <Check className="w-3 h-3" /> {statusMsg}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={exportWorkbookJson}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            .JSON
          </button>
          <button
            onClick={exportCsv}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Discipline Mode Bar (covers 22 mapped systems: BI, Scheduling, Finance/CRM) */}
      <div className="h-7 px-3 bg-[#0a1222] border-b border-[#1e3256] flex items-center justify-between gap-2 shrink-0 text-[10px] font-mono">
        <div className="flex items-center gap-1">
          {([
            { id: 'grid', label: 'Spreadsheet Grid' },
            { id: 'bi', label: 'Pivot & BI' },
            { id: 'schedule', label: 'Schedule & Tasks' },
            { id: 'finance', label: 'Finance & CRM' },
          ] as const).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSheetMode(m.id)}
              className={`px-2 py-0.5 uppercase tracking-[0.06em] border cursor-pointer ${
                sheetMode === m.id
                  ? 'bg-[#1d4ed8] border-[#38bdf8] text-white'
                  : 'border-transparent text-[#8ea4c6] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={applyForecastRow}
          className="px-2 py-0.5 bg-[#0f2c59] hover:bg-[#1d4ed8] border border-[#38bdf8]/60 text-[#38bdf8] flex items-center gap-1 cursor-pointer"
        >
          <Sparkles className="w-2.5 h-2.5" /> Ghost Q1 Forecast: ${ghostForecast[0].toLocaleString()} / ${ghostForecast[1].toLocaleString()} / ${ghostForecast[2].toLocaleString()}
        </button>
      </div>

      <div className="bg-[#fafbfc] dark:bg-[#252526] border-b border-slate-200 dark:border-slate-700 shrink-0">
        <div className="flex items-center gap-1 px-3 h-7 border-b border-slate-200/80 dark:border-slate-700 text-[11.5px] bg-white dark:bg-[#252526]">
          {(
            [
              ['home', 'Home'],
              ['insert', 'Insert'],
              ['formulas', 'Formulas'],
              ['data', 'Data'],
              ['view', 'View'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`px-3 h-full border-b-2 transition-colors ${
                activeTab === id
                  ? 'border-[#1d4ed8] text-[#0f2c59] dark:text-[#38bdf8] font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-[70px] px-3 py-1.5 flex items-stretch gap-3 overflow-x-auto">
          {activeTab === 'home' && (
            <>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    onClick={() => patchStyle({ bold: !activeStyle.bold })}
                    className={`p-1.5 rounded ${activeStyle.bold ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                    title="Bold"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => patchStyle({ italic: !activeStyle.italic })}
                    className={`p-1.5 rounded ${activeStyle.italic ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                    title="Italic"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => patchStyle({ border: !activeStyle.border })}
                    className={`p-1.5 rounded ${activeStyle.border ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                    title="Toggle cell border"
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex items-center gap-0.5 ml-1 pl-1.5 border-l border-slate-200 dark:border-slate-700" title="Cell fill">
                    <PaintBucket className="w-3 h-3 text-slate-400 mr-0.5" />
                    {FILL_SWATCHES.map((sw) => (
                      <button
                        key={sw}
                        onClick={() => patchStyle({ bg: sw === 'transparent' ? undefined : sw })}
                        style={{ backgroundColor: sw === 'transparent' ? '#ffffff' : sw }}
                        className="w-4 h-4 rounded-sm border border-slate-300"
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-0.5 ml-1 pl-1.5 border-l border-slate-200 dark:border-slate-700" title="Text color">
                    {TEXT_SWATCHES.map((sw) => (
                      <button
                        key={sw}
                        onClick={() => patchStyle({ color: sw })}
                        style={{ backgroundColor: sw }}
                        className="w-3.5 h-3.5 rounded-full border border-slate-300"
                      />
                    ))}
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Font & Fill</span>
              </div>

              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-0.5 pt-0.5">
                  <button
                    onClick={() => patchStyle({ align: 'left' })}
                    className={`p-1.5 rounded ${activeStyle.align === 'left' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                  >
                    <AlignLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => patchStyle({ align: 'center' })}
                    className={`p-1.5 rounded ${activeStyle.align === 'center' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                  >
                    <AlignCenter className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => patchStyle({ align: 'right' })}
                    className={`p-1.5 rounded ${activeStyle.align === 'right' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                  >
                    <AlignRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => patchStyle({ wrap: !activeStyle.wrap })}
                    className={`p-1.5 rounded ml-1 ${activeStyle.wrap ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                    title="Wrap text"
                  >
                    <WrapText className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      patchStyle({ align: 'center', bg: '#f1f5f9', bold: true });
                      setStatusMsg('Applied Center Across Selection');
                      setTimeout(() => setStatusMsg(null), 1800);
                    }}
                    className="px-1.5 py-1 rounded text-[10px] border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                    title="Center Across Selection"
                  >
                    Center Across
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Alignment</span>
              </div>

              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-1 pt-0.5">
                  <select
                    value={activeFormat}
                    onChange={(e) => setFormat(e.target.value as SheetFormat)}
                    className="h-7 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5"
                  >
                    <option value="general">General</option>
                    <option value="currency">Currency ($)</option>
                    <option value="number">Number (0.00)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                  <button
                    onClick={() => setFormat('currency')}
                    className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                    title="Currency"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setFormat('percent')}
                    className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                    title="Percent"
                  >
                    <Percent className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Number</span>
              </div>

              <div className="flex flex-col justify-between shrink-0">
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    onClick={() => insertFormula('SUM')}
                    className="flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-emerald-50 text-[11px]"
                  >
                    <Sigma className="w-3.5 h-3.5 text-[#107c41]" /> AutoSum
                  </button>
                  <button
                    onClick={() => setHeatmap((v) => !v)}
                    className={`px-2 py-1 rounded border text-[11px] ${
                      heatmap
                        ? 'bg-amber-100 border-amber-400 text-amber-900 font-medium'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    Heatmap Scale
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Editing</span>
              </div>
            </>
          )}

          {activeTab === 'insert' && (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => setChartType('bar')}
                className={`flex flex-col items-center px-3 py-1 rounded text-[10.5px] gap-1 ${
                  chartType === 'bar' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70'
                }`}
              >
                <BarChart3 className="w-4 h-4" /> Column Chart
              </button>
              <button
                onClick={() => setChartType('line')}
                className={`flex flex-col items-center px-3 py-1 rounded text-[10.5px] gap-1 ${
                  chartType === 'line' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70'
                }`}
              >
                <LineChart className="w-4 h-4" /> Line Chart
              </button>
              <button
                onClick={() => setChartType('none')}
                className={`flex flex-col items-center px-3 py-1 rounded text-[10.5px] gap-1 ${
                  chartType === 'none' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200/70'
                }`}
              >
                Hide Chart
              </button>
              <button
                onClick={() => setShowTableModal(true)}
                className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 text-[10.5px] gap-1 border-l border-slate-200 pl-3 ml-1"
              >
                <Table2 className="w-4 h-4 text-[#107c41]" /> Named Table (Ctrl+T)
              </button>
            </div>
          )}

          {activeTab === 'formulas' && (
            <div className="flex items-center gap-2 pt-1">
              {(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'] as const).map((fn) => (
                <button
                  key={fn}
                  onClick={() => insertFormula(fn)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-emerald-50 text-[11px] font-mono"
                >
                  <FunctionSquare className="w-3.5 h-3.5 text-[#107c41]" />
                  ={fn}()
                </button>
              ))}
              <button
                onClick={() => setCellValue(activeCell, 'HAS(A2:A7,"CAD")')}
                className="px-2 py-1.5 rounded border border-emerald-300 bg-emerald-50 text-[#107c41] text-[10.5px] font-mono"
              >
                HAS()
              </button>
              <button
                onClick={() => setCellValue(activeCell, 'FLATTEN(A2:B3)')}
                className="px-2 py-1.5 rounded border border-emerald-300 bg-emerald-50 text-[#107c41] text-[10.5px] font-mono"
              >
                FLATTEN()
              </button>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => sortColumnA('asc')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 text-[11px]"
              >
                <ArrowDownAZ className="w-4 h-4 text-[#107c41]" /> Sort A → Z
              </button>
              <button
                onClick={() => sortColumnA('desc')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 text-[11px]"
              >
                <ArrowUpZA className="w-4 h-4 text-[#107c41]" /> Sort Z → A
              </button>
              <button
                onClick={() => {
                  updateSheet((s) => ({
                    ...s,
                    grid: { ...s.grid, A14: 'IMPORTCSV Feed', B14: '14200', C14: '15800', D14: '16400', E14: '=SUM(B14:D14)' },
                  }));
                  setActiveCell('E14');
                  setStatusMsg('Imported CSV rows via IMPORTCSV');
                  setTimeout(() => setStatusMsg(null), 2000);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-emerald-400 bg-emerald-50 text-[#107c41] text-[11px] font-medium"
              >
                <Upload className="w-3.5 h-3.5" /> IMPORTCSV Demo
              </button>
            </div>
          )}

          {activeTab === 'view' && (
            <div className="flex items-center gap-4 pt-2 text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGridlines}
                  onChange={(e) => setShowGridlines(e.target.checked)}
                  className="accent-[#107c41]"
                />
                Gridlines
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={heatmap}
                  onChange={(e) => setHeatmap(e.target.checked)}
                  className="accent-[#107c41]"
                />
                Conditional Heatmap
              </label>
            </div>
          )}
        </div>
      </div>

      <div className="px-2 py-1.5 bg-[#f4f7fc] dark:bg-[#050911] border-b border-slate-200 dark:border-[#1a2b4c] shrink-0">
        <WorkspaceGhostBanner compact />
      </div>

      <div className="h-8 bg-white dark:bg-[#0c1425] border-b border-slate-200 dark:border-[#1a2b4c] flex items-center gap-1.5 px-2 shrink-0 text-[12px]">
        <div className="w-16 h-6 border border-slate-300 dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-800 flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums">
          {activeCell}
        </div>
        <span className="px-1.5 text-slate-400 italic font-serif font-bold border-r border-slate-200 dark:border-slate-700">fx</span>
        <input
          value={editingCell === activeCell ? editBuffer : rawValue}
          onChange={(e) => {
            if (editingCell === activeCell) setEditBuffer(e.target.value);
            else setCellValue(activeCell, e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitEdit();
              moveSelection(1, 0);
            }
          }}
          placeholder="Enter value or formula (e.g. =SUM(B2:D2))"
          className="flex-1 h-6 bg-transparent outline-none font-mono text-[11.5px] px-1"
        />
        {activeError && (
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] shrink-0">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>
              <strong>{activeError}</strong>:{' '}
              {activeError === '#DIV/0!'
                ? 'Denominator is zero or empty.'
                : activeError === '#CYCLE!'
                  ? 'Circular reference detected.'
                  : 'Formula syntax or type mismatch.'}
            </span>
          </div>
        )}
      </div>

      {showTableModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setShowTableModal(false)}>
          <div className="bg-white dark:bg-[#252526] border border-slate-300 dark:border-slate-600 rounded-md p-4 w-full max-w-xs space-y-3 shadow-xl text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="font-bold text-sm">Create &amp; Name Table</div>
            <label className="block space-y-1">
              <span className="text-slate-500">Table Name</span>
              <input value={tableName} onChange={(e) => setTableName(e.target.value)} className="w-full px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-800 font-mono" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTableModal(false)} className="px-3 py-1 rounded border border-slate-300 dark:border-slate-600">Cancel</button>
              <button type="button" onClick={() => { setShowTableModal(false); setStatusMsg(`Named table "${tableName}"`); setTimeout(() => setStatusMsg(null), 2000); }} className="px-3 py-1 rounded bg-[#107c41] text-white font-medium">Create</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sheetMode === 'bi' ? (() => {
          const rows = chartData.map((d, idx) => {
            const budget = Number(evaluateCell(`F${idx + 2}`, sheet.grid)) || Math.round(d.value * 1.04);
            const variance = budget - d.value;
            return { ...d, actual: d.value, budget, variance };
          });
          const filteredRows = biFilter === 'All' ? rows : rows.filter((r) => r.label === biFilter);
          const pickVal = (r: (typeof rows)[number]) => (biMetric === 'budget' ? r.budget : biMetric === 'variance' ? Math.abs(r.variance) : r.actual);
          const maxBi = Math.max(1, ...filteredRows.map(pickVal));
          return (
            <div className="flex-1 overflow-auto p-6 bg-slate-50 dark:bg-[#070d19] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Pivot &amp; BI Rollup — Live Cost Center Variance</h2>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <select
                    aria-label="Filter Cost Center"
                    value={biFilter}
                    onChange={(e) => setBiFilter(e.target.value)}
                    className="px-2 py-1 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#0c1425]"
                  >
                    <option value="All">All Cost Centers</option>
                    {rows.map((r) => <option key={r.label} value={r.label}>{r.label}</option>)}
                  </select>
                  {(['actual', 'budget', 'variance'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBiMetric(m)}
                      className={`px-2.5 py-1 uppercase border cursor-pointer ${biMetric === m ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]' : 'bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256]'}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {filteredRows.map((d) => {
                  const val = biMetric === 'budget' ? d.budget : biMetric === 'variance' ? d.variance : d.actual;
                  return (
                    <div key={d.label} className="p-4 bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256]">
                      <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-[#8ea4c6]">{d.label}</div>
                      <div className={`text-xl font-bold font-mono mt-1 tabular-nums ${biMetric === 'variance' && val < 0 ? 'text-rose-500' : ''}`}>
                        {val < 0 ? '-' : ''}${Math.abs(val).toLocaleString()}
                      </div>
                      <div className="h-2 bg-slate-200 dark:bg-[#16243d] mt-3 overflow-hidden">
                        <div className={biMetric === 'variance' && val < 0 ? 'h-full bg-rose-500' : 'h-full bg-[#1d4ed8]'} style={{ width: `${Math.round((Math.abs(val) / maxBi) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })() : sheetMode === 'schedule' ? (
          <div className="flex-1 overflow-auto p-6 bg-slate-50 dark:bg-[#070d19] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Project Schedule &amp; Critical Path</h2>
              <label className="flex items-center gap-1.5 text-xs font-mono cursor-pointer">
                <input type="checkbox" checked={ganttCriticalOnly} onChange={(e) => setGanttCriticalOnly(e.target.checked)} className="accent-[#1d4ed8]" />
                <span>Critical Path Only</span>
              </label>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTaskName.trim()) return;
                setGanttTasks((prev) => [...prev, { id: `gt-${Date.now()}`, task: newTaskName.trim(), start: 10 + (prev.length * 15) % 50, width: 32, owner: 'Assigned', pct: 0, dep: `GT${prev.length}`, critical: false }]);
                setNewTaskName('');
              }}
              className="flex gap-2 max-w-xl text-xs"
            >
              <input value={newTaskName} onChange={(e) => setNewTaskName(e.target.value)} placeholder="Add milestone or task..." aria-label="New schedule task" className="flex-1 px-2.5 py-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#0c1425]" />
              <button type="submit" className="px-3 py-1.5 bg-[#1d4ed8] text-white font-semibold cursor-pointer">Add Task</button>
            </form>
            {ganttTasks.filter((r) => !ganttCriticalOnly || r.critical).map((row) => (
              <div key={row.id} className="p-3 bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium">{row.task} {row.critical && <span className="ml-1.5 text-[10px] font-mono text-rose-500">CRITICAL</span>}</span>
                  <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                    <span className="text-slate-500">Dep: {row.dep}</span>
                    <span className="text-[#0f2c59] dark:text-[#38bdf8]">{row.owner} · {row.pct}%</span>
                  </div>
                </div>
                <div className="relative h-4 bg-slate-100 dark:bg-[#111c32]">
                  <div className={`absolute top-0 bottom-0 ${row.critical ? 'bg-rose-600' : 'bg-[#1d4ed8]'}`} style={{ left: `${row.start}%`, width: `${row.width}%` }} />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={row.pct}
                  aria-label={`Completion for ${row.task}`}
                  onChange={(e) => setGanttTasks((prev) => prev.map((x) => (x.id === row.id ? { ...x, pct: Number(e.target.value) } : x)))}
                  className="w-48 accent-[#1d4ed8]"
                />
              </div>
            ))}
          </div>
        ) : sheetMode === 'finance' ? (() => {
          const totalVal = ledgerRows.reduce((s, r) => s + r.amount, 0);
          return (
            <div className="flex-1 overflow-auto p-6 bg-slate-50 dark:bg-[#070d19] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Finance Ledger, PO Pipeline &amp; BOQ (Preview)</h2>
                <div className="flex gap-1 font-mono text-[10.5px]">
                  <button type="button" onClick={() => setFinanceTab('ledger')} className={`px-2.5 py-1 border cursor-pointer ${financeTab === 'ledger' ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]' : 'bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256]'}`}>Ledger &amp; POs</button>
                  <button type="button" onClick={() => setFinanceTab('boq')} className={`px-2.5 py-1 border cursor-pointer ${financeTab === 'boq' ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]' : 'bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256]'}`}>Bill of Quantities</button>
                </div>
              </div>
              {financeTab === 'ledger' ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const amt = Number(newLedgerAmt);
                      if (!newLedgerTitle.trim() || !amt) return;
                      setLedgerRows((prev) => [{ id: `fn-${Date.now()}`, item: newLedgerTitle.trim(), stage: 'Draft', amount: amt }, ...prev]);
                      setNewLedgerTitle('');
                      setNewLedgerAmt('');
                    }}
                    className="flex flex-wrap gap-2 text-xs"
                  >
                    <input value={newLedgerTitle} onChange={(e) => setNewLedgerTitle(e.target.value)} placeholder="Account / PO description" aria-label="New ledger entry description" className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#0c1425]" />
                    <input type="number" value={newLedgerAmt} onChange={(e) => setNewLedgerAmt(e.target.value)} placeholder="Amount USD" aria-label="New ledger entry amount" className="w-36 px-2.5 py-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#0c1425] tabular-nums" />
                    <button type="submit" className="px-3 py-1.5 bg-[#107c41] text-white font-semibold cursor-pointer">Add Entry</button>
                  </form>
                  <table className="w-full text-xs bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] font-mono">
                    <thead className="bg-slate-100 dark:bg-[#0a1222]">
                      <tr>
                        <th className="py-2 px-3 text-left">Account / PO</th>
                        <th className="py-2 px-3 text-left">Stage</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1e3256] tabular-nums">
                      {ledgerRows.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2 px-3">{row.item}</td>
                          <td className="py-2 px-3">
                            <select
                              value={row.stage}
                              aria-label={`Stage for ${row.item}`}
                              onChange={(e) => setLedgerRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, stage: e.target.value as typeof row.stage } : x)))}
                              className="px-2 py-0.5 bg-slate-50 dark:bg-[#070d19] border border-slate-300 dark:border-[#1e3256] text-[11px]"
                            >
                              <option value="Draft">Draft</option>
                              <option value="Negotiation">Negotiation</option>
                              <option value="Pending Pay">Pending Pay</option>
                              <option value="Approved">Approved</option>
                            </select>
                          </td>
                          <td className="py-2 px-3 text-right">${row.amount.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 dark:bg-[#0a1222] font-bold tabular-nums">
                      <tr>
                        <td colSpan={2} className="py-2 px-3 text-right">Pipeline Total</td>
                        <td className="py-2 px-3 text-right text-[#107c41] dark:text-[#38bdf8]">${totalVal.toLocaleString()}</td>
                      </tr>
                    </tfoot>
                  </table>
                </>
              ) : (
                <table className="w-full text-xs bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] font-mono tabular-nums">
                  <thead className="bg-slate-100 dark:bg-[#0a1222]">
                    <tr>
                      <th className="py-2 px-3 text-left">Item</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#1e3256]">
                    <tr><td className="py-2 px-3">HEB 280 Structural Steel</td><td className="py-2 px-3 text-right">18 t</td><td className="py-2 px-3 text-right">$2,950</td><td className="py-2 px-3 text-right">$53,100</td></tr>
                    <tr><td className="py-2 px-3">Precast Concrete Wall Panels</td><td className="py-2 px-3 text-right">280 m²</td><td className="py-2 px-3 text-right">$215</td><td className="py-2 px-3 text-right">$60,200</td></tr>
                    <tr><td className="py-2 px-3">Triple-Glazed Curtain Wall</td><td className="py-2 px-3 text-right">42 m²</td><td className="py-2 px-3 text-right">$680</td><td className="py-2 px-3 text-right">$28,560</td></tr>
                  </tbody>
                </table>
              )}
            </div>
          );
        })() : (
        <div className="flex-1 overflow-auto bg-white dark:bg-[#1e1e1e]">
          <table className="border-collapse table-fixed w-max text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-[#f1f5f9] dark:bg-[#2d2d30]">
              <tr>
                <th className="w-10 h-6 border border-slate-300 dark:border-slate-600 bg-[#e2e8f0] dark:bg-[#333337]" />
                {Array.from({ length: COLS }, (_, c) => {
                  const letter = colIndexToLetter(c);
                  const isActiveCol = activeCell.replace(/\d+/, '') === letter;
                  return (
                    <th
                      key={c}
                      className={`h-6 border border-slate-300 dark:border-slate-600 font-semibold text-[11px] ${
                        c === 0 ? 'w-[175px]' : 'w-[104px]'
                      } ${
                        isActiveCol
                          ? 'bg-emerald-100 text-[#107c41] dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {letter}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: ROWS }, (_, r) => {
                const rowNum = r + 1;
                const isActiveRow = activeCell.replace(/[A-Z]+/, '') === String(rowNum);
                return (
                  <tr key={r}>
                    <td
                      className={`h-6 border border-slate-300 dark:border-slate-600 text-center text-[10.5px] font-medium tabular-nums sticky left-0 z-[5] ${
                        isActiveRow
                          ? 'bg-emerald-100 text-[#107c41] dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-[#f1f5f9] dark:bg-[#2d2d30] text-slate-500'
                      }`}
                    >
                      {rowNum}
                    </td>
                    {Array.from({ length: COLS }, (_, c) => {
                      const ref = `${colIndexToLetter(c)}${rowNum}`;
                      const isSel = activeCell === ref;
                      const isEditing = editingCell === ref;
                      const computed = evaluateCell(ref, sheet.grid);
                      const fmt = sheet.formats[ref] ?? 'general';
                      const display = formatCellValue(computed, fmt);
                      const st = sheet.styles[ref] ?? {};
                      const isNum = typeof computed === 'number';
                      const alignClass =
                        st.align === 'center'
                          ? 'text-center'
                          : st.align === 'right' || (!st.align && isNum)
                          ? 'text-right'
                          : 'text-left';
                      const heatBg = getHeatmapBg(computed);
                      return (
                        <td
                          key={c}
                          tabIndex={0}
                          onClick={() => {
                            if (editingCell && editingCell !== ref) commitEdit();
                            setActiveCell(ref);
                          }}
                          onDoubleClick={() => startEditing(ref)}
                          onKeyDown={(e) => {
                            if (isEditing) return;
                            if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1, 0); }
                            else if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1, 0); }
                            else if (e.key === 'ArrowRight' || e.key === 'Tab') { e.preventDefault(); moveSelection(0, 1); }
                            else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(0, -1); }
                            else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEditing(ref); }
                            else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); setCellValue(ref, ''); }
                            else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
                              e.preventDefault();
                              startEditing(ref, e.key);
                            }
                          }}
                          style={{
                            backgroundColor: st.bg ?? heatBg,
                            color: st.color,
                          }}
                          className={`h-6 px-1.5 relative outline-none tabular-nums ${
                            showGridlines ? 'border border-slate-200 dark:border-slate-700/80' : 'border border-transparent'
                          } ${st.border ? 'border-t-2 border-b-2 border-t-slate-700 border-b-slate-700' : ''} ${
                            isSel ? 'ring-2 ring-inset ring-[#107c41] z-[2]' : ''
                          } ${st.bold ? 'font-bold' : ''} ${st.italic ? 'italic' : ''} ${alignClass} ${
                            st.wrap ? 'whitespace-normal' : 'whitespace-nowrap overflow-hidden text-ellipsis'
                          }`}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              value={editBuffer}
                              onChange={(e) => setEditBuffer(e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitEdit();
                                  moveSelection(1, 0);
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full h-full bg-white dark:bg-slate-900 outline-none font-mono text-[11px] px-0.5"
                            />
                          ) : (
                            <span className={typeof computed === 'string' && computed.startsWith('#') ? 'text-rose-600 font-semibold' : ''}>
                              {display}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}

        {chartType !== 'none' && sheetMode === 'grid' && sheet.id === 's1' && (
          <aside className="w-[300px] border-l border-slate-200 dark:border-slate-700 bg-[#fafbfc] dark:bg-[#252526] p-3 flex flex-col shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11.5px] font-semibold">Q4 Cost Distribution</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setChartType('bar')}
                  className={`p-1 rounded ${chartType === 'bar' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200'}`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setChartType('line')}
                  className={`p-1 rounded ${chartType === 'line' ? 'bg-emerald-100 text-[#107c41]' : 'hover:bg-slate-200'}`}
                >
                  <LineChart className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-3 flex-1 max-h-[260px]">
              {chartType === 'bar' ? (
                <div className="h-full flex items-end justify-between gap-2 pt-4 pb-1">
                  {chartData.map((d) => {
                    const pct = Math.max(8, Math.round((d.value / maxChartVal) * 100));
                    return (
                      <div key={d.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[9px] text-slate-500 tabular-nums">${Math.round(d.value / 1000)}k</span>
                        <div className="w-full rounded-t bg-[#107c41] transition-all" style={{ height: `${pct}%` }} />
                        <span className="text-[9px] text-slate-600 dark:text-slate-400 truncate max-w-full">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <svg viewBox="0 0 240 160" className="w-full h-full">
                  {[30, 65, 100, 135].map((y) => (
                    <line key={y} x1="16" y1={y} x2="228" y2={y} stroke="#e2e8f0" strokeWidth="1" />
                  ))}
                  <polyline
                    fill="none"
                    stroke="#107c41"
                    strokeWidth="2.5"
                    points={chartData
                      .map((d, i) => {
                        const x = 22 + (i / Math.max(1, chartData.length - 1)) * 200;
                        const y = 135 - (d.value / maxChartVal) * 105;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                  {chartData.map((d, i) => {
                    const x = 22 + (i / Math.max(1, chartData.length - 1)) * 200;
                    const y = 135 - (d.value / maxChartVal) * 105;
                    return (
                      <g key={d.label}>
                        <circle cx={x} cy={y} r="3.5" fill="#107c41" />
                        <text x={x} y="152" textAnchor="middle" fontSize="8" fill="#64748b">
                          {d.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>

            <div className="mt-3 p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1.5 text-[11px] tabular-nums">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Linked Totals (E2:E7)</div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sum</span>
                <span className="font-semibold">${numericSelectionStats.sum.toLocaleString('en-US')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Average</span>
                <span>${Math.round(numericSelectionStats.avg).toLocaleString('en-US')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Count</span>
                <span>{numericSelectionStats.count} rows</span>
              </div>
            </div>
          </aside>
        )}
      </div>

      <footer className="h-7 bg-[#f1f5f9] dark:bg-[#252526] border-t border-slate-300 dark:border-slate-700 flex items-center justify-between px-2 shrink-0 text-[11px]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {sheets.map((s) => (
            <div key={s.id} className="flex items-center">
              {renamingId === s.id ? (
                <input
                  autoFocus
                  value={s.name}
                  onChange={(e) =>
                    setSheets((prev) => prev.map((item) => (item.id === s.id ? { ...item, name: e.target.value } : item)))
                  }
                  onBlur={() => setRenamingId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setRenamingId(null);
                  }}
                  className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-800 border border-[#107c41] rounded-sm outline-none"
                />
              ) : (
                <button
                  onClick={() => setActiveSheetId(s.id)}
                  onDoubleClick={() => setRenamingId(s.id)}
                  className={`px-3 py-1 border-b-2 whitespace-nowrap flex items-center gap-1.5 ${
                    s.id === activeSheetId
                      ? 'bg-white dark:bg-[#1e1e1e] border-[#107c41] text-[#107c41] dark:text-emerald-400 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{s.name}</span>
                  {sheets.length > 1 && s.id === activeSheetId && (
                    <Trash2
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = sheets.filter((x) => x.id !== s.id);
                        setSheets(next);
                        setActiveSheetId(next[0].id);
                      }}
                      className="w-3 h-3 opacity-60 hover:opacity-100 hover:text-rose-600"
                    />
                  )}
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addSheet}
            className="p-1 ml-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
            title="Add worksheet"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-4 text-[10.5px] text-slate-600 dark:text-slate-400 tabular-nums shrink-0 pr-1">
          <span>Ready</span>
          <span>Avg: ${Math.round(numericSelectionStats.avg).toLocaleString('en-US')}</span>
          <span>Count: {numericSelectionStats.count}</span>
          <span>Sum: ${numericSelectionStats.sum.toLocaleString('en-US')}</span>
        </div>
      </footer>
    </div>
  );
};
