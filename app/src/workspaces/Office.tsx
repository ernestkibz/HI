import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer } from '../components/FileExplorer';
import { PdfViewer } from '../components/PdfViewer';
import { HistoryMenu } from '../components/HistoryMenu';
import { EmptyState } from '../components/Common';
import { Icon } from '../components/Icon';
import { backend, base64ToBytes, bytesToBase64, fileExt } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { renderMarkdown } from '../lib/markdown';
import { columnName, evaluateCell, parseCSV, toCSV } from '../lib/csv';
import { exportDocx, exportOdt, htmlToPlainText, importDocx, importOdt } from '../lib/office-docs';
import type { FileEntry } from '../lib/types';
import '../styles/office.css';

type OfficeTool = 'documents' | 'sheets' | 'pdf' | 'diagrams';

const TOOL_LIST: { id: OfficeTool; label: string; icon: 'file' | 'table' | 'pdf' | 'diagram'; hint: string }[] = [
  { id: 'documents', label: 'Documents', icon: 'file', hint: 'Markdown, text, DOCX and ODT documents' },
  { id: 'sheets', label: 'Sheets', icon: 'table', hint: 'CSV tables with formulas' },
  { id: 'pdf', label: 'PDF', icon: 'pdf', hint: 'Read PDF files with PDF.js' },
  { id: 'diagrams', label: 'Diagrams', icon: 'diagram', hint: 'draw.io diagrams saved in this workspace' },
];

function toolForPath(path: string): OfficeTool {
  const ext = fileExt(path);
  if (ext === 'pdf') return 'pdf';
  if (ext === 'csv' || ext === 'tsv') return 'sheets';
  if (ext === 'drawio' || ext === 'xml') return 'diagrams';
  return 'documents';
}

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((f) => f.path));
  if (!names.has(`${base}.${ext}`)) return `${base}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${base}-${i}.${ext}`)) return `${base}-${i}.${ext}`;
  }
  return `${base}-${Date.now()}.${ext}`;
}

export default function Office() {
  const { filesByWorkspace, refreshWorkspaceFiles, openRequest, consumeOpenRequest, notify, openFile, setWorkspace } = useApp();
  const [tool, setTool] = useState<OfficeTool>('documents');
  const [docPath, setDocPath] = useState<string | null>(null);
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [diagramPath, setDiagramPath] = useState<string | null>(null);

  const files = filesByWorkspace.office || [];
  const pdfs = useMemo(() => files.filter((f) => !f.isDir && fileExt(f.path) === 'pdf'), [files]);
  const diagrams = useMemo(
    () => files.filter((f) => !f.isDir && ['drawio', 'xml'].includes(fileExt(f.path))),
    [files],
  );

  const openPath = useCallback(
    (path: string, forcedTool?: string) => {
      const nextTool = (forcedTool as OfficeTool | undefined) || toolForPath(path);
      const resolved: OfficeTool = TOOL_LIST.some((t) => t.id === nextTool) ? nextTool : toolForPath(path);
      setTool(resolved);
      if (resolved === 'documents') setDocPath(path);
      if (resolved === 'sheets') setSheetPath(path);
      if (resolved === 'pdf') setPdfPath(path);
      if (resolved === 'diagrams') setDiagramPath(path);
    },
    [],
  );

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'office') {
      if (openRequest.path) openPath(openRequest.path, openRequest.tool);
      else if (openRequest.tool && TOOL_LIST.some((t) => t.id === openRequest.tool)) setTool(openRequest.tool as OfficeTool);
      consumeOpenRequest();
    }
  }, [openRequest, openPath, consumeOpenRequest]);

  const createDocument = async () => {
    try {
      const name = uniqueName(files, 'Untitled', 'md');
      await workspaceStore.writeText('office', name, '# New document\n\n', false);
      await refreshWorkspaceFiles('office');
      openFile('office', name, 'document');
      notify('success', 'Document created', name);
    } catch (err) {
      notify('error', 'Could not create document', String(err));
    }
  };

  const createDiagram = async () => {
    try {
      const name = uniqueName(files, 'diagram', 'drawio');
      await workspaceStore.writeText('office', name, BLANK_DRAWIO, false);
      await refreshWorkspaceFiles('office');
      setDiagramPath(name);
      notify('success', 'Diagram created', name);
    } catch (err) {
      notify('error', 'Could not create diagram', String(err));
    }
  };

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <FileExplorer workspace="office" onOpen={(path) => openPath(path)} activePath={activePath(tool, { docPath, sheetPath, pdfPath, diagramPath })} />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Connected services</div>
          <p>Collaboration, data, mail and calendar services can be connected from Shared Infrastructure.</p>
          <button className="btn ghost small" onClick={() => setWorkspace('shared-infrastructure')}>
            Check services <Icon name="chevron-right" size={12} />
          </button>
        </div>
      </div>
      <div className="ws-main">
        <div className="tool-tabs">
          {TOOL_LIST.map((item) => (
            <button
              key={item.id}
              className={`tool-tab ${tool === item.id ? 'active' : ''}`}
              onClick={() => setTool(item.id)}
              title={item.hint}
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </button>
          ))}
        </div>
        <div className="tool-surface">
          {tool === 'documents' && (
            <DocumentsTool
              workspace="office"
              files={files}
              path={docPath}
              onPick={setDocPath}
            />
          )}
          {tool === 'sheets' && (
            <SheetsTool workspace="office" files={files} path={sheetPath} onPick={setSheetPath} />
          )}
          {tool === 'pdf' && (
            <PdfTool workspace="office" pdfs={pdfs} path={pdfPath} onPick={setPdfPath} />
          )}
          {tool === 'diagrams' && (
            <DiagramsTool
              workspace="office"
              diagrams={diagrams}
              path={diagramPath}
              onPick={setDiagramPath}
              onCreate={createDiagram}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function activePath(
  tool: OfficeTool,
  paths: { docPath: string | null; sheetPath: string | null; pdfPath: string | null; diagramPath: string | null },
): string | null {
  if (tool === 'documents') return paths.docPath;
  if (tool === 'sheets') return paths.sheetPath;
  if (tool === 'pdf') return paths.pdfPath;
  return paths.diagramPath;
}

/* ----------------------------- Documents ----------------------------- */

function DocumentsTool({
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
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [richHtml, setRichHtml] = useState('');
  const [richFormat, setRichFormat] = useState<'docx' | 'odt' | null>(null);
  const [richRevision, setRichRevision] = useState(0);
  const [savedRichRevision, setSavedRichRevision] = useState(0);
  const [conversionNotes, setConversionNotes] = useState(0);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'edit' | 'split' | 'preview'>('split');
  const [saving, setSaving] = useState(false);
  const richEditorRef = useRef<HTMLDivElement>(null);
  const dirty = richFormat ? richRevision !== savedRichRevision : content !== saved;

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setRichFormat(null);
    setConversionNotes(0);
    setContent('');
    setSaved('');
    setRichRevision(0);
    setSavedRichRevision(0);
    try {
      const ext = fileExt(path);
      if (ext === 'docx' || ext === 'odt') {
        const bytes = base64ToBytes(await workspaceStore.readBinary(workspace, path));
        let html: string;
        let notes = 0;
        if (ext === 'docx') {
          const imported = await importDocx(bytes);
          html = imported.html;
          notes = imported.messages.length;
        } else {
          html = (await importOdt(bytes)).html;
        }
        setRichHtml(html);
        setRichFormat(ext);
        setRichRevision(0);
        setSavedRichRevision(0);
        setConversionNotes(notes);
        setContent('');
        setSaved('');
      } else {
        const text = await workspaceStore.readText(workspace, path);
        setContent(text);
        setSaved(text);
        setRichHtml('');
      }
    } catch (err) {
      notify('error', 'Could not open document', String(err));
    } finally {
      setLoading(false);
    }
  }, [workspace, path, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(async () => {
    if (!path || !dirty) return true;
    setSaving(true);
    try {
      if (richFormat) {
        const html = richEditorRef.current?.innerHTML || richHtml || '<p></p>';
        const title = path.split('/').pop()?.replace(/\.(docx|odt)$/i, '') || 'Document';
        const bytes = richFormat === 'docx' ? await exportDocx(html, title) : await exportOdt(html, title);
        await workspaceStore.writeBinary(workspace, path, bytesToBase64(bytes), true);
        setSavedRichRevision(richRevision);
      } else {
        await workspaceStore.writeText(workspace, path, content, true);
        setSaved(content);
      }
      addRecent(workspace as never, path);
      notify('success', 'Document saved', path);
      return true;
    } catch (err) {
      notify('error', 'Save failed', String(err));
      return false;
    } finally {
      setSaving(false);
    }
  }, [workspace, path, content, dirty, richFormat, richHtml, richRevision, notify, addRecent]);

  const exportCopy = async () => {
    if (!path || !(await save())) return;
    try {
      const name = path.split('/').pop() || 'document';
      if (backend.isDesktop) {
        const destination = await backend.saveDialog(name);
        if (!destination) return;
        await workspaceStore.exportFile(workspace, path, destination);
        notify('success', 'Exported document', destination);
      } else {
        const bytes = base64ToBytes(await workspaceStore.readBinary(workspace, path));
        const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const url = URL.createObjectURL(new Blob([arrayBuffer]));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        URL.revokeObjectURL(url);
        notify('success', 'Exported document', name);
      }
    } catch (err) {
      notify('error', 'Export failed', String(err));
    }
  };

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

  const create = async (format: 'md' | 'docx' | 'odt' = 'md') => {
    const ext = format;
    const name = uniqueName(files, format === 'md' ? 'Untitled' : 'Document', ext);
    try {
      if (format === 'md') {
        await workspaceStore.writeText(workspace, name, '# New document\n\n', false);
      } else {
        const html = '<h1>New document</h1><p></p>';
        const bytes = format === 'docx' ? await exportDocx(html, 'New document') : await exportOdt(html, 'New document');
        await workspaceStore.writeBinary(workspace, name, bytesToBase64(bytes), false);
      }
      await refreshWorkspaceFiles(workspace);
      onPick(name);
    } catch (err) {
      notify('error', 'Could not create document', String(err));
    }
  };

  if (!path) {
    return (
      <EmptyState icon="file" title="Start a document" text="Create a Markdown, DOCX or ODT file, or import a document from the workspace file list.">
        <div className="document-create-actions">
          <button className="btn primary" onClick={() => create('md')}><Icon name="plus" size={14} /> New Markdown</button>
          <button className="btn ghost" onClick={() => create('docx')}><Icon name="file" size={14} /> New DOCX</button>
          <button className="btn ghost" onClick={() => create('odt')}><Icon name="file" size={14} /> New ODT</button>
        </div>
      </EmptyState>
    );
  }

  const visibleText = richFormat ? htmlToPlainText(richEditorRef.current?.innerHTML || richHtml) : content;
  const words = visibleText.trim() ? visibleText.trim().split(/\s+/).length : 0;
  const applyFormat = (command: string, value?: string) => {
    richEditorRef.current?.focus();
    document.execCommand(command, false, value);
    setRichRevision((revision) => revision + 1);
  };

  return (
    <div className="document-tool">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="file" size={15} />
          <strong>{path}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          {!richFormat && (
            <div className="segmented">
              {(['edit', 'split', 'preview'] as const).map((mode) => (
                <button key={mode} className={view === mode ? 'active' : ''} onClick={() => setView(mode)}>
                  {mode === 'edit' ? 'Write' : mode === 'split' ? 'Split' : 'Preview'}
                </button>
              ))}
            </div>
          )}
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn ghost small" onClick={exportCopy} disabled={saving} title="Export a copy of this saved document">
            Export copy
          </button>
          <button className="btn primary small" onClick={save} disabled={!dirty || saving}>
            <Icon name="save" size={14} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {richFormat && (
        <div className="rich-format-toolbar" role="toolbar" aria-label="Document formatting">
          <button className="rich-format-button" aria-label="Bold" title="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('bold')}><strong>B</strong></button>
          <button className="rich-format-button" aria-label="Italic" title="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('italic')}><em>I</em></button>
          <button className="rich-format-button" aria-label="Underline" title="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('underline')}><u>U</u></button>
          <span className="rich-format-divider" />
          <button className="rich-format-button" aria-label="Heading" title="Heading" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('formatBlock', '<h2>')}>H</button>
          <button className="rich-format-button" aria-label="Bulleted list" title="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('insertUnorderedList')}>• List</button>
          <button className="rich-format-button" aria-label="Numbered list" title="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('insertOrderedList')}>1. List</button>
          <span className="rich-format-help">Formatting is converted into an editable document; page layout and advanced objects can change.</span>
        </div>
      )}
      <div className={richFormat ? 'doc-body rich-doc-body' : `doc-body mode-${view}`}>
        {loading ? (
          <div className="pane-message">Opening document…</div>
        ) : (
          <>
            {richFormat ? (
              <div className="rich-document-scroll">
                <div
                  className="rich-editor-page"
                  role="textbox"
                  aria-label={`${richFormat.toUpperCase()} document editor`}
                  aria-multiline="true"
                  contentEditable
                  suppressContentEditableWarning
                  ref={richEditorRef}
                  dangerouslySetInnerHTML={{ __html: richHtml }}
                  onInput={() => setRichRevision((revision) => revision + 1)}
                />
              </div>
            ) : (view === 'edit' || view === 'split') && (
              <textarea
                className="doc-textarea"
                spellCheck={false}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Write in Markdown…"
              />
            )}
            {!richFormat && (view === 'preview' || view === 'split') && (
              <article className="doc-preview markdown-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
            )}
          </>
        )}
      </div>
      <div className="editor-status">
        <span>{words} words</span>
        <span>{visibleText.length} characters</span>
        <span>{richFormat ? `${richFormat.toUpperCase()} · saved in HI Office` : 'Markdown · saved versions kept in history'}</span>
        {conversionNotes > 0 && <span>{conversionNotes} import note{conversionNotes === 1 ? '' : 's'} · check complex formatting after import</span>}
      </div>
    </div>
  );
}

/* ------------------------------- Sheets ------------------------------ */

function SheetsTool({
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
  const [rows, setRows] = useState<string[][]>([['']]);
  const [savedRows, setSavedRows] = useState<string[][]>([['']]);
  const [active, setActive] = useState({ r: 0, c: 0 });
  const [formula, setFormula] = useState('');
  const [loading, setLoading] = useState(false);
  const formulaRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(rows) !== JSON.stringify(savedRows);

  const rowCount = Math.max(rows.length + 4, 14);
  const colCount = Math.max(2, ...rows.map((r) => r.length)) + 2;

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const text = await workspaceStore.readText(workspace, path);
      const parsed = parseCSV(text);
      const safe = parsed.length ? parsed : [['']];
      setRows(safe);
      setSavedRows(safe);
      setActive({ r: 0, c: 0 });
    } catch (err) {
      notify('error', 'Could not open sheet', String(err));
    } finally {
      setLoading(false);
    }
  }, [workspace, path, notify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setFormula(rows[active.r]?.[active.c] ?? '');
  }, [active, rows]);

  const computed = useMemo(
    () => Array.from({ length: rowCount }, (_, r) => Array.from({ length: colCount }, (_, c) => evaluateCell(rows, r, c))),
    [rows, rowCount, colCount],
  );

  const setCell = (r: number, c: number, value: string) => {
    setRows((current) => {
      const next = current.map((row) => [...row]);
      while (next.length <= r) next.push([]);
      while (next[r].length <= c) next[r].push('');
      next[r][c] = value;
      return next;
    });
  };

  const commitFormula = () => {
    setCell(active.r, active.c, formula);
  };

  const save = async () => {
    if (!path) return;
    try {
      const width = Math.max(1, ...rows.map((r) => r.length));
      const padded = rows.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? ''));
      const csv = toCSV(padded);
      await workspaceStore.writeText(workspace, path, csv, true);
      setSavedRows(padded);
      addRecent(workspace as never, path);
      notify('success', 'Sheet saved', path);
    } catch (err) {
      notify('error', 'Save failed', String(err));
    }
  };

  const create = async () => {
    const name = uniqueName(files, 'Sheet', 'csv');
    try {
      await workspaceStore.writeText(workspace, name, '', false);
      await refreshWorkspaceFiles(workspace);
      onPick(name);
    } catch (err) {
      notify('error', 'Could not create sheet', String(err));
    }
  };

  const move = (dr: number, dc: number) => {
    setActive((current) => ({
      r: Math.min(rowCount - 1, Math.max(0, current.r + dr)),
      c: Math.min(colCount - 1, Math.max(0, current.c + dc)),
    }));
  };

  if (!path) {
    return (
      <EmptyState icon="table" title="Start a sheet" text="Create a CSV sheet or select a CSV file. Cells can hold values, text or formulas like =SUM(A1:A5).">
        <button className="btn primary" onClick={create}>
          <Icon name="plus" size={14} /> New sheet
        </button>
      </EmptyState>
    );
  }

  return (
    <div className="sheet-tool">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="table" size={15} />
          <strong>{path}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          <button
            className="btn ghost small"
            onClick={() => setRows((current) => [...current, []])}
            title="Add a row"
          >
            + Row
          </button>
          <button
            className="btn ghost small"
            onClick={() => setRows((current) => (current.length ? current.map((r) => [...r, '']) : [['']]))}
            title="Add a column"
          >
            + Column
          </button>
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn primary small" onClick={save} disabled={!dirty}>
            <Icon name="save" size={14} /> Save
          </button>
        </div>
      </div>
      <div className="formula-bar">
        <span className="cell-ref">{columnName(active.c)}{active.r + 1}</span>
        <span className="fx">fx</span>
        <input
          ref={formulaRef}
          className="formula-input"
          value={formula}
          onChange={(event) => setFormula(event.target.value)}
          onBlur={commitFormula}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitFormula();
              move(1, 0);
              formulaRef.current?.blur();
            } else if (event.key === 'Escape') {
              setFormula(rows[active.r]?.[active.c] ?? '');
              formulaRef.current?.blur();
            }
          }}
          placeholder="Value, text or formula (for example =SUM(B2:B5))"
          spellCheck={false}
        />
        <span className="cell-result">= {evaluateCell(rows, active.r, active.c) || '—'}</span>
      </div>
      <div className="sheet-scroll">
        <table className="sheet-grid">
          <thead>
            <tr>
              <th className="corner" />
              {Array.from({ length: colCount }, (_, c) => (
                <th key={c} className={active.c === c ? 'active-col' : ''}>
                  {columnName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colCount + 1} className="pane-message">
                  Opening sheet…
                </td>
              </tr>
            ) : (
              Array.from({ length: rowCount }, (_, r) => (
                <tr key={r}>
                  <th className={`row-head ${active.r === r ? 'active-row' : ''}`}>{r + 1}</th>
                  {Array.from({ length: colCount }, (_, c) => {
                    const raw = rows[r]?.[c] ?? '';
                    const isFormula = raw.startsWith('=');
                    return (
                      <td
                        key={c}
                        className={`${active.r === r && active.c === c ? 'active-cell' : ''} ${isFormula ? 'formula-cell' : ''}`}
                        onClick={() => setActive({ r, c })}
                        onDoubleClick={() => {
                          setActive({ r, c });
                          formulaRef.current?.focus();
                        }}
                        title={isFormula ? raw : undefined}
                      >
                        {computed[r]?.[c] ?? ''}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="editor-status">
        <span>Active cell {columnName(active.c)}{active.r + 1}</span>
        <span>Formulas: SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, PRODUCT</span>
        <span>Click a cell, then edit in the formula bar. Press Enter to move down.</span>
      </div>
    </div>
  );
}

/* -------------------------------- PDF -------------------------------- */

function PdfTool({
  workspace,
  pdfs,
  path,
  onPick,
}: {
  workspace: string;
  pdfs: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify } = useApp();
  const [base64, setBase64] = useState('');
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!path && pdfs.length) onPick(pdfs[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfs, path]);

  useEffect(() => {
    if (!path) {
      setBase64('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    backend
      .readWorkspaceBinary(workspace, path)
      .then((data) => {
        if (!cancelled) setBase64(data);
      })
      .catch((err) => {
        if (!cancelled) notify('error', 'Could not open PDF', String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspace, path, reloadKey, notify]);

  if (!path) {
    return (
      <EmptyState icon="pdf" title="No PDF selected" text="Import a PDF with the upload button in the file list, then select it here." />
    );
  }

  return (
    <div className="pdf-tool">
      <div className="doc-title pdf-title">
        <Icon name="pdf" size={15} />
        <strong>{path}</strong>
        {pdfs.length > 1 && (
          <select className="select small" value={path} onChange={(event) => onPick(event.target.value)}>
            {pdfs.map((file) => (
              <option key={file.path} value={file.path}>
                {file.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn ghost small" onClick={() => setReloadKey((k) => k + 1)}>
          <Icon name="refresh" size={13} /> Reload
        </button>
      </div>
      {loading && <div className="pane-message">Loading PDF…</div>}
      {!loading && base64 && <PdfViewer base64={base64} fileKey={`${path}-${reloadKey}`} />}
    </div>
  );
}

/* ------------------------------ Diagrams ----------------------------- */

const BLANK_DRAWIO =
  '<mxfile host="HI"><diagram id="hi-diagram" name="Page-1"><mxGraphModel dx="0" dy="0" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

function DiagramsTool({
  workspace,
  diagrams,
  path,
  onPick,
  onCreate,
}: {
  workspace: string;
  diagrams: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
  onCreate: () => void;
}) {
  if (!path) {
    return (
      <EmptyState icon="diagram" title="Draw a diagram" text="Create a diagram with the embedded draw.io editor. Diagrams are saved as .drawio files in this workspace.">
        <button className="btn primary" onClick={onCreate}>
          <Icon name="plus" size={14} /> New diagram
        </button>
        {diagrams.length > 0 && (
          <div className="chip-row">
            {diagrams.slice(0, 6).map((file) => (
              <button key={file.path} className="chip" onClick={() => onPick(file.path)}>
                {file.name}
              </button>
            ))}
          </div>
        )}
      </EmptyState>
    );
  }
  return (
    <div className="diagram-tool">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="diagram" size={15} />
          <strong>{path}</strong>
        </div>
        <div className="toolbar-group">
          {diagrams.length > 1 && (
            <select className="select small" value={path} onChange={(event) => onPick(event.target.value)}>
              {diagrams.map((file) => (
                <option key={file.path} value={file.path}>
                  {file.name}
                </option>
              ))}
            </select>
          )}
          <button className="btn ghost small" onClick={onCreate}>
            <Icon name="plus" size={13} /> New
          </button>
        </div>
      </div>
      <DrawioEmbed workspace={workspace} path={path} />
    </div>
  );
}

function DrawioEmbed({ workspace, path }: { workspace: string; path: string }) {
  const { notify } = useApp();
  const [baseUrl, setBaseUrl] = useState('');
  const [xml, setXml] = useState<string | null>(null);
  const [status, setStatus] = useState('Connecting to draw.io…');
  const [error, setError] = useState('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const xmlRef = useRef<string | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setXml(null);
    setError('');
    setStatus('Connecting to draw.io…');
    Promise.all([backend.drawioBaseUrl(), workspaceStore.readText(workspace, path)])
      .then(([url, text]) => {
        if (cancelled) return;
        setBaseUrl(url);
        xmlRef.current = text;
        setXml(text);
        setStatus('Ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err));
        setStatus('draw.io is not available');
      });
    return () => {
      cancelled = true;
    };
  }, [workspace, path]);

  useEffect(() => {
    const persist = async (nextXml: string) => {
      try {
        setStatus('Saving…');
        await workspaceStore.writeText(workspace, path, nextXml, true);
        setStatus(`Saved ${new Date().toLocaleTimeString()}`);
      } catch (err) {
        setStatus('Save failed');
        notify('error', 'Could not save diagram', String(err));
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      let data: Record<string, unknown>;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      const post = (payload: Record<string, unknown>) => {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify(payload), '*');
      };
      if (data.event === 'init') {
        post({ action: 'load', xml: xmlRef.current || BLANK_DRAWIO, autosave: 1 });
      } else if (data.event === 'configure') {
        post({ action: 'configure', config: {} });
      } else if (data.event === 'save' || data.event === 'autosave') {
        const next = typeof data.xml === 'string' ? data.xml : null;
        if (next && next !== xmlRef.current) {
          xmlRef.current = next;
          setXml(next);
          if (saveTimer.current) window.clearTimeout(saveTimer.current);
          saveTimer.current = window.setTimeout(() => persist(next), 500);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [workspace, path, notify]);

  if (error) {
    return (
      <EmptyState icon="diagram" title="draw.io is not available" text={error}>
        <p className="muted">Run git submodule update --init projects/office/drawio, then reload the app.</p>
      </EmptyState>
    );
  }

  return (
    <div className="drawio-wrap">
      <div className="drawio-status">
        <span className={`status-dot ${status.startsWith('Saved') ? 'ok' : status.startsWith('Save failed') ? 'err' : ''}`} />
        {status}
        <span className="muted">· draw.io engine runs locally from the submodule. Changes save back to this workspace file.</span>
      </div>
      {(!baseUrl || xml === null) && <div className="pane-message">Starting draw.io…</div>}
      {baseUrl && xml !== null && (
        <iframe
          ref={iframeRef}
          className="drawio-frame"
          title={`draw.io editor — ${path}`}
          src={`${baseUrl}/index.html?embed=1&proto=json&spin=0&noSaveBtn=1&noExitBtn=1`}
        />
      )}
    </div>
  );
}
