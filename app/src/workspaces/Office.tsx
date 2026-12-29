import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileExplorer, formatSize } from '../components/FileExplorer';
import { PdfViewer } from '../components/PdfViewer';
import { DocumentEditor } from '../components/DocumentEditor';
import { SpreadsheetEditor } from '../components/SpreadsheetEditor';
import { PresentationEditor } from '../components/PresentationEditor';
import { CalendarPanel } from '../components/CalendarPanel';
import { TaskPanel } from '../components/TaskPanel';
import { RelationalDataTool } from '../components/RelationalDataTool';
import { DiagramPanel } from '../components/DiagramPanel';
import { HistoryMenu } from '../components/HistoryMenu';
import { WorkspaceModuleBar, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { EmptyState } from '../components/Common';
import { PaneResizer, usePersistedSize } from '../components/Workbench';
import { Icon } from '../components/Icon';
import { backend, base64ToBytes, bytesToBase64, fileExt } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { renderMarkdown } from '../lib/markdown';
import { columnName, evaluateCell, parseCSV, toCSV } from '../lib/csv';
import { exportDocx, exportOdt, htmlToPlainText, importDocx, importOdt } from '../lib/office-docs';
import { exportDocxFromModel } from '../lib/document-docx';
import { exportOdtFromModel } from '../lib/document-odt';
import { createFromTemplate, listBuiltinTemplates } from '../lib/document-model';
import { extOf, readWorkbookFromBytes, writeWorkbookBytes } from '../lib/office-sheets';
import {
  exportAnnotatedPdf,
  normaliseInkPoints,
  type PdfAnnotation,
  type PdfInkPoint,
  type PdfRect,
} from '../lib/pdf-annotate';
import type { WorkbookData, SheetData } from '../lib/office-sheets';
import type { FileEntry } from '../lib/types';
import '../styles/office.css';
import '../styles/planning.css';
import '../styles/diagram.css';

type OfficeTool = 'documents' | 'sheets' | 'presentations' | 'calendar' | 'tasks' | 'pdf' | 'data' | 'diagrams';

const OFFICE_MODULES = WORKSPACE_MODULES.office;

function toolForPath(path: string): OfficeTool {
  const ext = fileExt(path);
  if (ext === 'pdf') return 'pdf';
  if (['csv', 'tsv', 'xlsx', 'xls', 'ods'].includes(ext)) return 'sheets';
  if (ext === 'hislides' || ext === 'pptx') return 'presentations';
  if (ext === 'hicalendar' || ext === 'ics') return 'calendar';
  if (ext === 'hitasks') return 'tasks';
  if (ext === 'hidb') return 'data';
  if (ext === 'hidiagram' || ext === 'drawio' || ext === 'xml') return 'diagrams';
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
  const [sidebarWidth, setSidebarWidth, resetSidebarWidth] = usePersistedSize('office.sidebar', 268, 200, 460);
  const { filesByWorkspace, refreshWorkspaceFiles, openRequest, consumeOpenRequest, notify, openFile, openOverlay } = useApp();
  const [moduleId, selectModule] = useWorkspaceModule('office');
  const tool = moduleId as OfficeTool;
  const setTool = (id: string | OfficeTool) => selectModule(id);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const [slidePath, setSlidePath] = useState<string | null>(null);
  const [calendarPath, setCalendarPath] = useState<string | null>(null);
  const [taskPath, setTaskPath] = useState<string | null>(null);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [dataPath, setDataPath] = useState<string | null>(null);
  const [diagramPath, setDiagramPath] = useState<string | null>(null);

  const files = filesByWorkspace.office || [];
  const pdfs = useMemo(() => files.filter((f) => !f.isDir && fileExt(f.path) === 'pdf'), [files]);

  const openPath = useCallback(
    (path: string, forcedTool?: string) => {
      const nextTool = (forcedTool as OfficeTool | undefined) || toolForPath(path);
      const resolved: OfficeTool = OFFICE_MODULES.some((m) => m.id === nextTool) ? nextTool : toolForPath(path);
      setTool(resolved);
      if (resolved === 'documents') setDocPath(path);
      if (resolved === 'sheets') setSheetPath(path);
      if (resolved === 'presentations') setSlidePath(path);
      if (resolved === 'calendar') setCalendarPath(path);
      if (resolved === 'tasks') setTaskPath(path);
      if (resolved === 'pdf') setPdfPath(path);
      if (resolved === 'data') setDataPath(path);
      if (resolved === 'diagrams') setDiagramPath(path);
    },
    [],
  );

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'office') {
      if (openRequest.path) openPath(openRequest.path, openRequest.tool);
      else if (openRequest.tool && OFFICE_MODULES.some((m) => m.id === openRequest.tool)) setTool(openRequest.tool as OfficeTool);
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

  return (
    <div className="workspace">
      <div className="ws-sidebar" style={{ width: sidebarWidth }}>
        <FileExplorer workspace="office" onOpen={(path) => openPath(path)} activePath={activePath(tool, { docPath, sheetPath, slidePath, calendarPath, taskPath, pdfPath, dataPath, diagramPath })} />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Connected services</div>
          <p>Collaboration, data, mail and calendar services can be connected from Shared Infrastructure.</p>
          <button className="btn ghost small" onClick={() => openOverlay('services')}>
            Check services <Icon name="chevron-right" size={12} />
          </button>
        </div>
      </div>
      <PaneResizer
        label="Resize file panel"
        value={sidebarWidth}
        min={200}
        max={460}
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
      <div className="ws-main">
        <WorkspaceModuleBar
          workspace="office"
          modules={OFFICE_MODULES}
          active={tool}
          onSelect={(id) => setTool(id)}
        />
        <div className="tool-surface">
          {tool === 'documents' && (
            docPath && ['docx', 'odt'].includes(fileExt(docPath)) ? (
              <DocumentEditor
                key={docPath}
                workspace="office"
                path={docPath}
                format={fileExt(docPath) as 'docx' | 'odt'}
              />
            ) : (
              <DocumentsTool
                workspace="office"
                files={files}
                path={docPath}
                onPick={setDocPath}
              />
            )
          )}
          {tool === 'sheets' && (
            <SpreadsheetEditor workspace="office" files={files} path={sheetPath} onPick={setSheetPath} />
          )}
          {tool === 'presentations' && (
            <PresentationEditor
              workspace="office"
              files={files}
              path={slidePath}
              onPick={setSlidePath}
            />
          )}
          {tool === 'calendar' && (
            <CalendarPanel workspace="office" files={files} path={calendarPath} onPick={setCalendarPath} />
          )}
          {tool === 'tasks' && (
            <TaskPanel workspace="office" files={files} path={taskPath} onPick={setTaskPath} />
          )}
          {tool === 'pdf' && (
            <PdfTool workspace="office" pdfs={pdfs} path={pdfPath} onPick={setPdfPath} />
          )}
          {tool === 'data' && (
            <RelationalDataTool workspace="office" files={files} path={dataPath} onPick={setDataPath} />
          )}
          {tool === 'diagrams' && (
            <DiagramPanel
              workspace="office"
              files={files}
              path={diagramPath}
              onPick={setDiagramPath}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function activePath(
  tool: OfficeTool,
  paths: {
    docPath: string | null;
    sheetPath: string | null;
    slidePath: string | null;
    calendarPath: string | null;
    taskPath: string | null;
    pdfPath: string | null;
    dataPath: string | null;
    diagramPath: string | null;
  },
): string | null {
  if (tool === 'documents') return paths.docPath;
  if (tool === 'sheets') return paths.sheetPath;
  if (tool === 'presentations') return paths.slidePath;
  if (tool === 'calendar') return paths.calendarPath;
  if (tool === 'tasks') return paths.taskPath;
  if (tool === 'pdf') return paths.pdfPath;
  if (tool === 'data') return paths.dataPath;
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
  const [templateId, setTemplateId] = useState('blank');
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
    try {
      if (format === 'md') {
        const name = uniqueName(files, 'Untitled', ext);
        await workspaceStore.writeText(workspace, name, '# New document\n\n', false);
        await refreshWorkspaceFiles(workspace);
        onPick(name);
        return;
      }
      const template = listBuiltinTemplates().find((item) => item.id === templateId) || listBuiltinTemplates()[0];
      const doc = createFromTemplate(template.id, 'Author');
      const bytes = format === 'docx' ? await exportDocxFromModel(doc) : await exportOdtFromModel(doc);
      const base = template.id === 'blank' ? 'Document' : template.name.replace(/[^A-Za-z0-9]+/g, '-');
      const name = uniqueName(files, base, ext);
      await workspaceStore.writeBinary(workspace, name, bytesToBase64(bytes), false);
      await refreshWorkspaceFiles(workspace);
      onPick(name);
    } catch (err) {
      notify('error', 'Could not create document', String(err));
    }
  };

  if (!path) {
    const templates = listBuiltinTemplates();
    const documents = files.filter((file) => ['md', 'docx', 'odt'].includes(fileExt(file.path)));
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Office · Documents</div>
            <h2>Start a document</h2>
            <p className="muted small-text">Choose a template, create a file, or reopen one from this workspace.</p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">Templates</div>
            <div className="template-grid" role="listbox" aria-label="Document templates">
              {templates.map((template) => (
                <button
                  key={template.id}
                  role="option"
                  aria-selected={templateId === template.id}
                  className={`template-card ${templateId === template.id ? 'active' : ''}`}
                  onClick={() => setTemplateId(template.id)}
                >
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                </button>
              ))}
            </div>
            <div className="document-create-actions">
              <button className="btn primary" onClick={() => create('md')}><Icon name="plus" size={14} /> New Markdown</button>
              <button className="btn ghost" onClick={() => create('docx')}><Icon name="file" size={14} /> New DOCX</button>
              <button className="btn ghost" onClick={() => create('odt')}><Icon name="file" size={14} /> New ODT</button>
            </div>
          </section>
          <section className="start-card">
            <div className="eyebrow">Documents in this workspace</div>
            {documents.length === 0 ? (
              <p className="muted small-text">No documents yet — create one from a template.</p>
            ) : (
              <div className="start-list">
                {documents.map((doc) => (
                  <button key={doc.path} className="start-row" onClick={() => onPick(doc.path)}>
                    <Icon name="file" size={14} />
                    <span className="start-row-name">{doc.name}</span>
                    <span className="start-row-meta">
                      {fileExt(doc.path).toUpperCase()} · {formatSize(doc.size)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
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

const MAX_VISIBLE_SHEETS = 8;

/**
 * SheetsTool — multi-sheet spreadsheet editor for HI Office.
 *
 * Formats supported for open/import: .csv, .tsv, .xlsx, .ods
 * Formats supported for save/export: .csv (native), .xlsx (via SheetJS)
 *
 * Formula engine notice: HI evaluates formulas with its own engine
 * (SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, PRODUCT, and more).
 * XLSX formula round-trip is NOT guaranteed — cells containing
 * formulas are stored as formula strings in the XLSX output;
 * whether the receiving application evaluates them depends on that
 * application's own engine. HI does not embed Excel or any
 * reference-project spreadsheet engine.
 */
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
  // Workbook holds multiple sheets; activeSheetIdx selects the current sheet.
  const [workbook, setWorkbook] = useState<WorkbookData>({ sheets: [{ name: 'Sheet1', rows: [['']] }], format: 'csv' });
  const [savedWorkbook, setSavedWorkbook] = useState<WorkbookData>({ sheets: [{ name: 'Sheet1', rows: [['']] }], format: 'csv' });
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [active, setActive] = useState({ r: 0, c: 0 });
  const [formula, setFormula] = useState('');
  const [loading, setLoading] = useState(false);
  const formulaRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const sheetCount = Math.min(workbook.sheets.length, MAX_VISIBLE_SHEETS);
  const sheet: SheetData = workbook.sheets[activeSheetIdx] ?? workbook.sheets[0] ?? { name: 'Sheet1', rows: [['']] };
  const rows = sheet.rows;
  const dirty = JSON.stringify(workbook) !== JSON.stringify(savedWorkbook);

  const rowCount = Math.max(rows.length + 4, 14);
  const colCount = Math.max(2, ...rows.map((r) => r.length)) + 2;

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const ext = extOf(path);
      let wb: WorkbookData;
      if (ext === 'csv' || ext === 'tsv') {
        const text = await workspaceStore.readText(workspace, path);
        wb = await readWorkbookFromBytes(path, new Uint8Array(), text);
      } else {
        // xlsx / ods — read as binary
        const b64 = await workspaceStore.readBinary(workspace, path);
        const bytes = base64ToBytes(b64);
        wb = await readWorkbookFromBytes(path, bytes);
      }
      setWorkbook(wb);
      setSavedWorkbook(wb);
      setActiveSheetIdx(0);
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

  const updateSheet = (updater: (current: string[][]) => string[][]) => {
    setWorkbook((wb) => {
      const sheets = wb.sheets.map((s, i) =>
        i === activeSheetIdx ? { ...s, rows: updater(s.rows) } : s,
      );
      return { ...wb, sheets };
    });
  };

  const setCell = (r: number, c: number, value: string) => {
    updateSheet((current) => {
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

  /** Persist the workbook back to the workspace in its native format. */
  const save = async () => {
    if (!path) return;
    try {
      const ext = extOf(path);
      if (ext === 'csv') {
        // CSV is single-sheet; save the active sheet.
        const width = Math.max(1, ...rows.map((r) => r.length));
        const padded = rows.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? ''));
        await workspaceStore.writeText(workspace, path, toCSV(padded), true);
      } else {
        // XLSX / ODS — write full workbook via SheetJS.
        const saveFormat = ext === 'ods' ? 'ods' : 'xlsx';
        const bytes = await writeWorkbookBytes(workbook, saveFormat);
        await workspaceStore.writeBinary(workspace, path, bytesToBase64(bytes), true);
      }
      setSavedWorkbook(workbook);
      addRecent(workspace as never, path);
      notify('success', 'Sheet saved', path);
    } catch (err) {
      notify('error', 'Save failed', String(err));
    }
  };

  /** Export the workbook as an XLSX file chosen via the save dialog. */
  const exportXlsx = async () => {
    if (!path) return;
    try {
      const stem = path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'Sheet';
      const bytes = await writeWorkbookBytes(workbook, 'xlsx');
      if (backend.isDesktop) {
        const dest = await backend.saveDialog(`${stem}.xlsx`);
        if (!dest) return;
        // Write to a temp workspace path then export to the chosen location.
        const tmpRel = `exports/${stem}.xlsx`;
        await workspaceStore.writeBinary(workspace, tmpRel, bytesToBase64(bytes), false);
        await workspaceStore.exportFile(workspace, tmpRel, dest);
        await refreshWorkspaceFiles(workspace);
        notify('success', 'XLSX exported', dest);
      } else {
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${stem}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
        notify('success', 'XLSX exported', `${stem}.xlsx`);
      }
    } catch (err) {
      notify('error', 'Export failed', String(err));
    }
  };

  /** Import a workbook file from the user's device (outside of the workspace). */
  const importWorkbookFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const wb = await readWorkbookFromBytes(file.name, bytes);
      // Save to workspace under the original filename.
      const name = uniqueName(files, file.name.replace(/\.[^.]+$/, ''), extOf(file.name) || 'xlsx');
      if (wb.format === 'csv') {
        await workspaceStore.writeText(workspace, name, toCSV(wb.sheets[0]?.rows ?? [[]]), false);
      } else {
        const outBytes = await writeWorkbookBytes(wb, wb.format);
        await workspaceStore.writeBinary(workspace, name, bytesToBase64(outBytes), false);
      }
      await refreshWorkspaceFiles(workspace);
      onPick(name);
      notify('success', 'Workbook imported', `${wb.sheets.length} sheet(s) — ${name}`);
    } catch (err) {
      notify('error', 'Import failed', String(err));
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

  const isXlsxLike = workbook.format === 'xlsx' || workbook.format === 'ods';

  if (!path) {
    return (
      <EmptyState icon="table" title="Start a sheet" text="Create a CSV sheet, or import a .xlsx or .ods workbook. Cells can hold values, text or formulas like =SUM(A1:A5).">
        <div className="document-create-actions">
          <button className="btn primary" onClick={create}>
            <Icon name="plus" size={14} /> New CSV sheet
          </button>
          <button className="btn ghost" onClick={() => importRef.current?.click()}>
            <Icon name="upload" size={14} /> Import .xlsx / .ods / .csv
          </button>
        </div>
        <input ref={importRef} type="file" accept=".csv,.tsv,.xlsx,.xls,.ods" hidden onChange={importWorkbookFile} />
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
            onClick={() => updateSheet((current) => [...current, []])}
            title="Add a row"
          >
            + Row
          </button>
          <button
            className="btn ghost small"
            onClick={() => updateSheet((current) => (current.length ? current.map((r) => [...r, '']) : [['']]))}
            title="Add a column"
          >
            + Column
          </button>
          <button className="btn ghost small" onClick={() => importRef.current?.click()} title="Import a workbook file">
            <Icon name="upload" size={14} /> Import
          </button>
          <input ref={importRef} type="file" accept=".csv,.tsv,.xlsx,.xls,.ods" hidden onChange={importWorkbookFile} />
          <button className="btn ghost small" onClick={exportXlsx} title="Export workbook as XLSX">
            <Icon name="download" size={14} /> Export XLSX
          </button>
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn primary small" onClick={save} disabled={!dirty}>
            <Icon name="save" size={14} /> Save
          </button>
        </div>
      </div>

      {isXlsxLike && (
        <div className="banner info sheet-formula-notice">
          <div>
            XLSX formula round-trip not guaranteed — HI uses its own formula engine. Formulas are stored as formula strings in the XLSX output; the receiving application evaluates them with its own engine.
          </div>
        </div>
      )}

      {sheetCount > 1 && (
        <div className="sheet-tabs">
          {workbook.sheets.slice(0, MAX_VISIBLE_SHEETS).map((s, i) => (
            <button
              key={`${s.name}-${i}`}
              className={`sheet-tab ${i === activeSheetIdx ? 'active' : ''}`}
              onClick={() => { setActiveSheetIdx(i); setActive({ r: 0, c: 0 }); }}
              title={s.name}
            >
              {s.name}
            </button>
          ))}
          {workbook.sheets.length > MAX_VISIBLE_SHEETS && (
            <span className="sheet-tab-more muted small-text">+{workbook.sheets.length - MAX_VISIBLE_SHEETS} more</span>
          )}
        </div>
      )}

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
        {sheetCount > 1 && <span>Sheet {activeSheetIdx + 1} of {sheetCount}</span>}
        <span>Formulas: SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, PRODUCT and more</span>
        <span>Click a cell, then edit in the formula bar. Press Enter to move down.</span>
      </div>
    </div>
  );
}

/* -------------------------------- PDF -------------------------------- */

const OFFICE_ANNOTATIONS_FILE = 'annotations.json';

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
  const { notify, refreshWorkspaceFiles } = useApp();
  const [base64, setBase64] = useState('');
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [gotoPage, setGotoPage] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!path && pdfs.length) onPick(pdfs[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfs, path]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const text = await workspaceStore.readText(workspace, OFFICE_ANNOTATIONS_FILE);
        const parsed = JSON.parse(text);
        if (!cancelled && Array.isArray(parsed)) setAnnotations(parsed);
      } catch {
        if (!cancelled) setAnnotations([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspace]);

  useEffect(() => {
    if (!path) {
      setBase64('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setGotoPage(undefined);
    setCurrentPage(1);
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

  const persistAnnotations = async (next: PdfAnnotation[]) => {
    setAnnotations(next);
    try {
      await workspaceStore.writeText(workspace, OFFICE_ANNOTATIONS_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not save annotations', String(err));
    }
  };

  const addPageNote = async () => {
    if (!path || !note.trim()) return;
    const entry: PdfAnnotation = {
      id: `a${Date.now()}`,
      file: path,
      page: currentPage,
      note: note.trim(),
      created: Date.now(),
    };
    await persistAnnotations([entry, ...annotations]);
    setNote('');
    notify('success', 'Page note saved', `${path} · page ${currentPage}`);
  };

  const addHighlight = async (page: number, rect: PdfRect, highlightNote: string) => {
    if (!path) return;
    const entry: PdfAnnotation = {
      id: `a${Date.now()}`,
      file: path,
      page,
      note: highlightNote,
      created: Date.now(),
      kind: 'highlight',
      color: '#ffe066',
      rect,
    };
    await persistAnnotations([entry, ...annotations]);
    notify('success', highlightNote ? 'Highlight and note saved' : 'Highlight saved', `${path} · page ${page}`);
  };

  const addInk = async (page: number, points: PdfInkPoint[], inkNote: string) => {
    if (!path) return;
    const entry: PdfAnnotation = {
      id: `a${Date.now()}`,
      file: path,
      page,
      note: inkNote,
      created: Date.now(),
      kind: 'ink',
      color: '#d43a3a',
      width: 2,
      points: normaliseInkPoints(points),
    };
    if ((entry.points?.length ?? 0) < 2) return;
    await persistAnnotations([entry, ...annotations]);
    notify('success', 'Ink stroke saved', `${path} · page ${page}`);
  };

  const removeAnnotation = async (id: string) => {
    await persistAnnotations(annotations.filter((item) => item.id !== id));
  };

  const openAnnotation = (item: PdfAnnotation) => {
    if (item.file !== path) onPick(item.file);
    setGotoPage(item.page);
  };

  const exportAnnotated = async () => {
    if (!path || !base64 || exporting) return;
    const fileAnnotations = annotations.filter((item) => item.file === path);
    if (!fileAnnotations.length) return;
    setExporting(true);
    try {
      const bytes = await exportAnnotatedPdf(base64, fileAnnotations);
      const base = path.replace(/\.pdf$/i, '');
      let dest = `${base}-annotated.pdf`;
      let index = 2;
      while (pdfs.some((file) => file.path === dest)) dest = `${base}-annotated-${index++}.pdf`;
      await workspaceStore.writeBinary(workspace, dest, bytesToBase64(bytes));
      await refreshWorkspaceFiles(workspace);
      notify('success', 'Annotated PDF exported', dest);
    } catch (err) {
      notify('error', 'Could not export annotated PDF', String(err));
    } finally {
      setExporting(false);
    }
  };

  if (!path) {
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Office · PDF reader</div>
            <h2>Open a PDF</h2>
            <p className="muted small-text">
              Read, annotate and export PDFs; annotations stay on this device.
            </p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">PDFs in this workspace</div>
            {pdfs.length === 0 ? (
              <p className="muted small-text">No PDFs yet — use the upload button in the workspace files list.</p>
            ) : (
              <div className="start-list">
                {pdfs.map((file) => (
                  <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                    <Icon name="pdf" size={14} />
                    <span className="start-row-name">{file.name}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
          <section className="start-card">
            <div className="eyebrow">Annotations</div>
            <p className="muted small-text">
              Highlight and note pages, then export an annotated copy. Nothing is uploaded.
            </p>
          </section>
        </div>
      </div>
    );
  }

  const fileAnnotations = annotations.filter((item) => item.file === path);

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
        <button
          className="btn ghost small"
          onClick={exportAnnotated}
          disabled={!fileAnnotations.length || exporting}
          title="Write a flattened copy with notes and highlights drawn into the page"
        >
          {exporting ? 'Exporting…' : 'Export annotated PDF'}
        </button>
      </div>
      {loading && <div className="pane-message">Loading PDF…</div>}
      {!loading && base64 && (
        <div className="pdf-library">
          <div className="pdf-reader-pane">
            <PdfViewer
              base64={base64}
              fileKey={`${path}-${reloadKey}`}
              gotoPage={gotoPage}
              onPageChange={(page) => setCurrentPage(page)}
              annotations={fileAnnotations}
              onAddHighlight={addHighlight}
              onAddInk={addInk}
              onSavePdf={async (bytes) => {
                try {
                  await workspaceStore.writeBinary(workspace, path, bytesToBase64(bytes));
                  notify('success', 'Filled PDF saved', path);
                  setReloadKey((key) => key + 1);
                } catch (err) {
                  notify('error', 'Could not save PDF', String(err));
                  throw err;
                }
              }}
            />
          </div>
          <aside className="annotation-pane" aria-label="PDF annotations">
            <div className="pane-heading compact">
              <h3>Annotations</h3>
              <span className="muted small-text">{fileAnnotations.length}</span>
            </div>
            <div className="annotation-form">
              <div className="annotation-target">
                Page {currentPage} · {path.split('/').pop()}
              </div>
              <textarea
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Write a note about this page…"
              />
              <button className="btn primary small" onClick={addPageNote} disabled={!note.trim()}>
                Pin note to page {currentPage}
              </button>
            </div>
            <div className="annotation-list">
              {fileAnnotations.length === 0 && (
                <div className="list-empty">
                  No annotations yet. Pin a page note, or choose Highlight or Ink and draw on the page.
                </div>
              )}
              {fileAnnotations.map((item) => (
                <div key={item.id} className="annotation-card">
                  <button className="annotation-body" onClick={() => openAnnotation(item)} title="Go to this page">
                    <span className="annotation-meta">
                      {item.kind === 'highlight' ? 'Highlight' : item.kind === 'ink' ? 'Ink' : 'Page note'} · page {item.page}
                    </span>
                    <span className="annotation-note">
                      {item.note || (item.kind === 'ink' ? 'Freehand stroke' : 'Highlighted region')}
                    </span>
                  </button>
                  <button
                    className="icon-btn tiny"
                    onClick={() => removeAnnotation(item.id)}
                    title="Delete annotation"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              ))}
            </div>
            <div className="list-foot">Saved in {OFFICE_ANNOTATIONS_FILE}</div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Diagrams ----------------------------- */
