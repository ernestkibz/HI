import React, { useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { SHEET_COLS, SHEET_ROWS, sheetDocumentSpec } from '../../core/sheetsDocument';
import { sheetToXlsx } from '../../core/xlsxWriter';
import { readXlsx } from '../../core/xlsxReader';
import {
  colIndexToLetter,
  evaluateCell,
  formatCellValue,
  gridToCsv,
} from '../../utils/spreadsheetEngine';

const COLS = Array.from({ length: SHEET_COLS }, (_, i) => colIndexToLetter(i));
const ROWS = Array.from({ length: SHEET_ROWS }, (_, i) => i + 1);

/**
 * Hi Sheets on the real project document: edits go through the document host,
 * autosave to the project, and survive reopening.
 */
export const HiSheetsProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(sheetDocumentSpec);
  const [selected, setSelected] = useState('A1');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const grid = doc?.state.grid ?? {};
  const evaluated = useMemo(() => {
    const out: Record<string, string> = {};
    for (const ref of Object.keys(grid)) {
      out[ref] = String(formatCellValue(evaluateCell(ref, grid), 'general'));
    }
    return out;
  }, [grid]);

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

  const selectCell = (ref: string) => {
    setSelected(ref);
    setDraft(grid[ref] ?? '');
    setEditing(null);
  };

  const commitDraft = async () => {
    await doc.execute('sheet.setCell', { cell: selected, value: draft });
  };

  const startEdit = (ref: string) => {
    setSelected(ref);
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
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'sheet'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportXlsx = () => {
    const bytes = sheetToXlsx(doc.state);
    const blob = new Blob([bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'sheet'}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /** Import the first worksheet of a .xlsx file as one reversible command. */
  const importXlsxFile = async (file: File) => {
    setImporting(true);
    setImportError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { state } = readXlsx(bytes);
      await doc.execute('sheet.replaceGrid', { grid: state.grid });
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    } finally {
      setImporting(false);
    }
  };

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
                  return (
                    <td
                      key={ref}
                      onClick={() => selectCell(ref)}
                      onDoubleClick={() => startEdit(ref)}
                      className={`h-6 px-1 border border-[#dbe4f0] dark:border-[#16233c] overflow-hidden whitespace-nowrap cursor-cell ${
                        selected === ref ? 'outline outline-2 outline-[#1d4ed8] dark:outline-[#38bdf8]' : ''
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
  );
};
