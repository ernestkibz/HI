import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent, type ReactNode } from 'react';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';
import { backend, base64ToBytes, bytesToBase64 } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { exportDocxFromModel, importDocxToModel } from '../lib/document-docx';
import { exportOdtFromModel, importOdtToModel } from '../lib/document-odt';
import { autocorrectText, grammarCheck, spellCheck, thesaurusLookup } from '../lib/spelling';
import '../styles/document-editor.css';
import {
  acceptAllRevisions,
  acceptRevision,
  addBookmarkAt,
  addComment,
  addStyle,
  addTableColumn,
  addTableRow,
  applyList,
  applyMarkToRange,
  applyParagraphStyle,
  applyTextToBlock,
  cellText,
  clearFormattingAtRange,
  cloneDocument,
  compareDocuments,
  createParagraph,
  deleteComment,
  deleteStyle,
  deleteTableColumn,
  deleteTableRow,
  estimatePages,
  generateMergedDocuments,
  getBlock,
  getStyle,
  getTableCell,
  insertCrossReference,
  insertField,
  insertHyperlink,
  insertImage,
  insertIndex,
  insertIndexMark,
  insertMergeField,
  insertNote,
  insertPageBreak,
  insertParagraphAfter,
  insertShape,
  insertTable,
  insertToc,
  listBookmarks,
  listRevisions,
  mergeTableCells,
  nextCaptionNumber,
  noteNumber,
  nowIso,
  PAGE_SIZES,
  rejectAllRevisions,
  rejectRevision,
  removeBlock,
  replyToComment,
  replaceRange,
  resolveStyle,
  resolvedRunMarks,
  runsPlainText,
  setAlignment,
  setCellShading,
  setCommentResolved,
  sortTable,
  splitTableCell,
  tableVisualGrid,
  updateFields,
  updateTableFormulas,
  wordCount,
  type Alignment,
  type HiDocument,
  type ImageBlock,
  type ListNumberStyle,
  type ParagraphBlock,
  type Run,
  type RunMarks,
  type TableBlock,
  type TableCell,
  type WrapKind,
} from '../lib/document-model';

export interface DocumentEditorProps {
  workspace: string;
  path: string;
  format: 'docx' | 'odt';
}

type PanelTab = 'review' | 'insert' | 'styles' | 'layout' | 'tools';
type DialogKind = 'table' | 'link' | 'bookmark' | 'xref' | 'field' | 'indexMark' | 'mergeField';

interface SelectionState {
  blockId: string | null;
  start: number;
  end: number;
}

interface XrefTargetOption {
  value: string;
  label: string;
}

const FONT_OPTIONS = ['Calibri', 'Arial', 'Georgia', 'Times New Roman', 'Courier New'];
const LIST_STYLES: Array<{ value: ListNumberStyle; label: string }> = [
  { value: 'decimal', label: '1, 2, 3' },
  { value: 'lowerAlpha', label: 'a, b, c' },
  { value: 'upperAlpha', label: 'A, B, C' },
  { value: 'lowerRoman', label: 'i, ii, iii' },
  { value: 'upperRoman', label: 'I, II, III' },
];

function hexFromInput(value: string): string {
  return value.replace('#', '').toUpperCase();
}

function inputFromHex(value: string | undefined): string {
  return `#${(value || '000000').replace('#', '').padStart(6, '0').slice(0, 6)}`;
}

function visibleText(block: ParagraphBlock): string {
  return runsPlainText(block.runs, false);
}

function visibleToFull(runs: Run[], visibleOffset: number): number {
  let vis = 0;
  let full = 0;
  for (const run of runs) {
    const len = run.type === 'break' ? 0 : run.type === 'note' || run.type === 'bookmark' || run.type === 'indexMark' ? 0 : run.type === 'text' ? run.text.length : run.text.length;
    if (run.type === 'text' && run.change?.kind === 'delete') {
      full += len;
      continue;
    }
    if (visibleOffset <= vis + len) return full + Math.max(0, visibleOffset - vis);
    vis += len;
    full += len;
  }
  return full;
}

function targetParagraph(doc: HiDocument, activeBlockId: string | null): ParagraphBlock {
  const active = activeBlockId ? getBlock(doc, activeBlockId) : undefined;
  if (active && active.type === 'paragraph') return active;
  const existing = doc.blocks.find((block): block is ParagraphBlock => block.type === 'paragraph');
  if (existing) return existing;
  const paragraph = createParagraph(doc, []);
  doc.blocks.push(paragraph);
  return paragraph;
}

function toRoman(value: number): string {
  const numerals: Array<[number, string]> = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let remaining = Math.max(1, value);
  let out = '';
  for (const [number, numeral] of numerals) {
    while (remaining >= number) {
      out += numeral;
      remaining -= number;
    }
  }
  return out;
}

function formatListNumber(value: number, style: ListNumberStyle): string {
  if (style === 'lowerAlpha' || style === 'upperAlpha') {
    let n = Math.max(1, value);
    let label = '';
    while (n > 0) {
      n -= 1;
      label = String.fromCharCode(97 + (n % 26)) + label;
      n = Math.floor(n / 26);
    }
    return style === 'upperAlpha' ? label.toUpperCase() : label;
  }
  if (style === 'lowerRoman' || style === 'upperRoman') {
    const roman = toRoman(value);
    return style === 'upperRoman' ? roman.toUpperCase() : roman;
  }
  return String(value);
}

function marksToCss(marks: RunMarks): CSSProperties {
  return {
    fontWeight: marks.bold ? 700 : undefined,
    fontStyle: marks.italic ? 'italic' : undefined,
    textDecoration: [marks.underline ? 'underline' : '', marks.strike ? 'line-through' : ''].filter(Boolean).join(' ') || undefined,
    color: marks.color ? `#${marks.color}` : undefined,
    backgroundColor: marks.highlight ? `#${marks.highlight}` : undefined,
    fontFamily: marks.font ? `'${marks.font}', sans-serif` : undefined,
    fontSize: marks.sizePt ? `${marks.sizePt}pt` : undefined,
    verticalAlign: marks.superscript ? 'super' : marks.subscript ? 'sub' : undefined,
  };
}

function selectionHasMark(block: ParagraphBlock, start: number, end: number, key: keyof RunMarks): boolean {
  if (end <= start) return false;
  const [, rest] = splitRunsAtSafe(block.runs, start);
  const [mid] = splitRunsAtSafe(rest, end - start);
  const runs = mid.filter((run) => run.type === 'text' || run.type === 'hyperlink' || run.type === 'field' || run.type === 'xref');
  if (!runs.length) return false;
  return runs.every((run) => Boolean((run as { marks?: RunMarks }).marks?.[key]));
}

function splitRunsAtSafe(runs: Run[], offset: number): [Run[], Run[]] {
  // Local trim-safe splitter mirrors the model's offset semantics for visible text runs.
  const clamped = Math.max(0, offset);
  let consumed = 0;
  const left: Run[] = [];
  const right: Run[] = [];
  for (const run of runs) {
    const len = run.type === 'break' || run.type === 'note' || run.type === 'bookmark' || run.type === 'indexMark' ? 0 : run.type === 'text' ? run.text.length : run.text.length;
    if (consumed + len <= clamped) {
      left.push(run);
      consumed += len;
      continue;
    }
    if (consumed >= clamped) {
      right.push(run);
      continue;
    }
    const take = clamped - consumed;
    if (run.type === 'text') {
      left.push({ ...run, text: run.text.slice(0, take) });
      right.push({ ...run, text: run.text.slice(take) });
    } else if (run.type === 'hyperlink' || run.type === 'field' || run.type === 'xref') {
      left.push({ ...run, text: run.text.slice(0, take) });
      right.push({ ...run, text: run.text.slice(take) });
    } else if (run.type === 'note' || run.type === 'bookmark' || run.type === 'indexMark' || run.type === 'break') {
      left.push(run);
    }
    consumed += len;
  }
  return [left, right];
}

function renderPreviewRuns(doc: HiDocument, runs: Run[], paragraphStyle: string | undefined) {
  const nodes: ReactNode[] = [];
  runs.forEach((run, index) => {
    if (run.type === 'text') {
      if (run.change?.kind === 'delete') {
        nodes.push(
          <span key={index} className="doc-preview-deleted" style={marksToCss(resolvedRunMarks(doc, run, paragraphStyle))}>
            {run.text}
          </span>,
        );
        return;
      }
      const className = run.change?.kind === 'insert' ? 'doc-preview-inserted' : undefined;
      nodes.push(
        <span key={index} className={className} style={marksToCss(resolvedRunMarks(doc, run, paragraphStyle))}>
          {run.text}
        </span>,
      );
    } else if (run.type === 'field' || run.type === 'xref') {
      nodes.push(
        <span key={index} className="doc-preview-field" style={marksToCss({ ...resolvedRunMarks(doc, run, paragraphStyle), ...(run.marks || {}) })}>
          {run.text}
        </span>,
      );
    } else if (run.type === 'hyperlink') {
      const marks = resolvedRunMarks(doc, run, paragraphStyle);
      nodes.push(
        <a
          key={index}
          className="doc-preview-link"
          href={run.url || (run.bookmark ? `#${run.bookmark}` : undefined)}
          title={run.url || (run.bookmark ? `Bookmark: ${run.bookmark}` : undefined)}
          onClick={(event) => event.preventDefault()}
          style={marksToCss({ ...marks, color: marks.color || '1A5FB4', underline: true })}
        >
          {run.text}
        </a>,
      );
    } else if (run.type === 'note') {
      nodes.push(
        <sup key={index} className="doc-preview-note">
          [{noteNumber(doc, run.noteKind, run.noteId)}]
        </sup>,
      );
    } else if (run.type === 'break') {
      nodes.push(<br key={index} />);
    }
  });
  return nodes;
}

function insertDialogSubmit(
  kind: DialogKind,
  values: Record<string, string>,
  doc: HiDocument,
  onClose: () => void,
  onCreated: (blockId?: string) => void,
) {
  try {
    if (kind === 'table') {
      const rows = Math.max(1, Math.min(30, Number(values.rows || '3')));
      const cols = Math.max(1, Math.min(12, Number(values.cols || '3')));
      const table = insertTable(doc, rows, cols, {
        headerRow: values.headerRow === 'true',
        caption: values.caption?.trim() || undefined,
      });
      if (table.caption) table.captionNumber = nextCaptionNumber(doc, 'table');
      onCreated(table.id);
    } else if (kind === 'link') {
      const paragraph = targetParagraph(doc, values.blockId || null);
      const text = visibleText(paragraph);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), text.length));
      if (values.target === 'bookmark') {
        if (!values.bookmark) throw new Error('Choose a bookmark.');
        insertHyperlink(doc, paragraph.id, offset, values.label || 'Link', { bookmark: values.bookmark });
      } else {
        if (!values.url?.trim()) throw new Error('Enter an http(s) or mailto URL.');
        insertHyperlink(doc, paragraph.id, offset, values.label || values.url, { url: values.url.trim() });
      }
      onCreated(paragraph.id);
    } else if (kind === 'bookmark') {
      const name = (values.name || '').trim();
      if (!name) throw new Error('Bookmark name is required.');
      const paragraph = targetParagraph(doc, values.blockId || null);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), visibleText(paragraph).length));
      addBookmarkAt(doc, paragraph.id, offset, name);
      onCreated(paragraph.id);
    } else if (kind === 'xref') {
      const [targetKind, ...rest] = (values.target || '').split('|');
      const targetKey = rest.join('|');
      if (!targetKind || !targetKey) throw new Error('Choose a cross-reference target.');
      const paragraph = targetParagraph(doc, values.blockId || null);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), visibleText(paragraph).length));
      insertCrossReference(
        doc,
        paragraph.id,
        offset,
        targetKind as 'heading' | 'figure' | 'table' | 'footnote' | 'bookmark',
        targetKey,
        (values.format as 'text' | 'number' | 'page') || 'page',
      );
      onCreated(paragraph.id);
    } else if (kind === 'field') {
      const paragraph = targetParagraph(doc, values.blockId || null);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), visibleText(paragraph).length));
      insertField(doc, paragraph.id, offset, (values.fieldKind as 'page' | 'pages' | 'date' | 'author' | 'filename' | 'wordcount' | 'seq') || 'page', values.seqName || undefined);
      onCreated(paragraph.id);
    } else if (kind === 'indexMark') {
      const paragraph = targetParagraph(doc, values.blockId || null);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), visibleText(paragraph).length));
      insertIndexMark(doc, paragraph.id, offset, values.term || '', values.subterm || undefined);
      onCreated(paragraph.id);
    } else if (kind === 'mergeField') {
      const paragraph = targetParagraph(doc, values.blockId || null);
      const offset = visibleToFull(paragraph.runs, Math.min(Number(values.offset || '0'), visibleText(paragraph).length));
      insertMergeField(doc, paragraph.id, offset, values.name || '');
      onCreated(paragraph.id);
    }
    onClose();
  } catch (err) {
    throw err;
  }
}

function InsertDialog({
  kind,
  fields,
  xrefTargets,
  bookmarks,
  onCancel,
  onSubmit,
}: {
  kind: DialogKind;
  fields: { blockId: string | null; offset: number };
  xrefTargets: XrefTargetOption[];
  bookmarks: string[];
  onCancel: () => void;
  onSubmit: (values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> => {
    if (kind === 'table') return { rows: '3', cols: '3', headerRow: 'true', caption: '' };
    if (kind === 'field') return { fieldKind: 'page', seqName: '' };
    if (kind === 'xref') return { target: xrefTargets[0]?.value || '', format: 'page' };
    if (kind === 'link') return { target: 'url', url: 'https://', label: '', bookmark: bookmarks[0] || '' };
    if (kind === 'mergeField') return { name: '' };
    return {};
  });
  const [error, setError] = useState('');
  const set = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const submit = () => {
    try {
      setError('');
      onSubmit({ ...values, blockId: fields.blockId || '', offset: String(fields.offset) });
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <div className="doc-dialog-backdrop" role="presentation" onMouseDown={onCancel}>
      <div className="doc-dialog" role="dialog" aria-modal="true" aria-label={`Insert ${kind}`} onMouseDown={(event) => event.stopPropagation()}>
        <h3>{kind === 'table' ? 'Insert table' : kind === 'link' ? 'Insert hyperlink' : kind === 'bookmark' ? 'Insert bookmark' : kind === 'xref' ? 'Insert cross-reference' : kind === 'field' ? 'Insert field' : kind === 'indexMark' ? 'Mark index entry' : 'Insert merge field'}</h3>
        {kind === 'table' && (
          <div className="doc-dialog-grid">
            <label>Rows<input type="number" min={1} max={30} value={values.rows} onChange={(event) => set('rows', event.target.value)} /></label>
            <label>Columns<input type="number" min={1} max={12} value={values.cols} onChange={(event) => set('cols', event.target.value)} /></label>
            <label className="doc-check"><input type="checkbox" checked={values.headerRow === 'true'} onChange={(event) => set('headerRow', String(event.target.checked))} /> Header row</label>
            <label>Caption<input value={values.caption} onChange={(event) => set('caption', event.target.value)} placeholder="Optional table caption" /></label>
          </div>
        )}
        {kind === 'link' && (
          <div className="doc-dialog-grid">
            <label>Link to<select value={values.target} onChange={(event) => set('target', event.target.value)}><option value="url">Web address / email</option><option value="bookmark">Bookmark in this document</option></select></label>
            {values.target === 'url' ? (
              <label>URL<input value={values.url} onChange={(event) => set('url', event.target.value)} placeholder="https://example.com" /></label>
            ) : (
              <label>Bookmark<select value={values.bookmark} onChange={(event) => set('bookmark', event.target.value)}>{bookmarks.length ? bookmarks.map((name) => <option key={name}>{name}</option>) : <option value="">No bookmarks in document</option>}</select></label>
            )}
            <label>Text<input value={values.label} onChange={(event) => set('label', event.target.value)} placeholder="Link text" /></label>
          </div>
        )}
        {kind === 'bookmark' && (
          <div className="doc-dialog-grid"><label>Bookmark name<input value={values.name || ''} onChange={(event) => set('name', event.target.value)} placeholder="e.g. section-2" /></label></div>
        )}
        {kind === 'xref' && (
          <div className="doc-dialog-grid">
            <label>Target<select value={values.target} onChange={(event) => set('target', event.target.value)}>{xrefTargets.length ? xrefTargets.map((item) => <option key={item.value} value={item.value}>{item.label}</option>) : <option value="">No targets in document</option>}</select></label>
            <label>Show<select value={values.format} onChange={(event) => set('format', event.target.value)}><option value="page">Page number</option><option value="number">Number</option><option value="text">Text</option></select></label>
          </div>
        )}
        {kind === 'field' && (
          <div className="doc-dialog-grid">
            <label>Field<select value={values.fieldKind} onChange={(event) => set('fieldKind', event.target.value)}><option value="page">Page number</option><option value="pages">Page count</option><option value="date">Date</option><option value="author">Author</option><option value="filename">Document title</option><option value="wordcount">Word count</option><option value="seq">Sequence number</option></select></label>
            {values.fieldKind === 'seq' && <label>Sequence name<input value={values.seqName} onChange={(event) => set('seqName', event.target.value)} placeholder="SEQ" /></label>}
          </div>
        )}
        {kind === 'indexMark' && (
          <div className="doc-dialog-grid">
            <label>Term<input value={values.term || ''} onChange={(event) => set('term', event.target.value)} placeholder="Index term" /></label>
            <label>Subterm<input value={values.subterm || ''} onChange={(event) => set('subterm', event.target.value)} placeholder="Optional subterm" /></label>
          </div>
        )}
        {kind === 'mergeField' && (
          <div className="doc-dialog-grid"><label>Field name<input value={values.name || ''} onChange={(event) => set('name', event.target.value)} placeholder="e.g. Name" /></label></div>
        )}
        {error && <div className="doc-dialog-error">{error}</div>}
        <div className="doc-dialog-actions">
          <button className="btn ghost small" onClick={onCancel}>Cancel</button>
          <button className="btn primary small" onClick={submit}>Insert</button>
        </div>
      </div>
    </div>
  );
}

export function DocumentEditor({ workspace, path, format }: DocumentEditorProps) {
  const { notify, refreshWorkspaceFiles, addRecent } = useApp();
  const [doc, setDocState] = useState<HiDocument | null>(null);
  const docRef = useRef<HiDocument | null>(null);
  const [baseline, setBaseline] = useState<HiDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionState>({ blockId: null, start: 0, end: 0 });
  const [activeCell, setActiveCell] = useState<{ blockId: string; r: number; c: number } | null>(null);
  const [panel, setPanel] = useState<PanelTab | null>(null);
  const [preview, setPreview] = useState(false);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [customWords, setCustomWords] = useState<string[]>([]);
  const [listLevel, setListLevel] = useState(0);
  const [listStyle, setListStyle] = useState<ListNumberStyle>('decimal');
  const [tocLevels, setTocLevels] = useState('3');
  const [formulaDraft, setFormulaDraft] = useState('');
  const [cellShadeColor, setCellShadeColor] = useState('#dbe7e1');
  const [mergeCsv, setMergeCsv] = useState('');
  const [mergeFieldName, setMergeFieldName] = useState('');
  const [thesaurusWord, setThesaurusWord] = useState('');
  const [newStyle, setNewStyle] = useState({ name: '', basedOn: 'Normal', bold: false, italic: false, sizePt: '12', color: '#1f3a33', alignment: 'left' });
  const imageInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const commit = useCallback(
    (mutator: (draft: HiDocument) => void) => {
      const base = docRef.current;
      if (!base) return;
      try {
        const next = cloneDocument(base);
        mutator(next);
        updateFields(next);
        next.modifiedAt = nowIso();
        docRef.current = next;
        setDocState(next);
        setDirty(true);
      } catch (err) {
        notify('error', 'Document action failed', String(err));
      }
    },
    [notify],
  );

  const setDocDirect = useCallback((next: HiDocument) => {
    docRef.current = next;
    setDocState(next);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setWarnings([]);
    try {
      const bytes = base64ToBytes(await workspaceStore.readBinary(workspace, path));
      const imported = format === 'docx' ? await importDocxToModel(bytes) : await importOdtToModel(bytes);
      setDocDirect(imported.doc);
      setBaseline(cloneDocument(imported.doc));
      setWarnings(imported.unsupported);
      setDirty(false);
      setActiveBlockId(imported.doc.blocks[0]?.id || null);
      setSelection({ blockId: null, start: 0, end: 0 });
      setActiveCell(null);
      setPanel(null);
      setPreview(false);
    } catch (err) {
      notify('error', 'Could not open document', String(err));
    } finally {
      setLoading(false);
    }
  }, [workspace, path, format, notify, setDocDirect]);

  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(async () => {
    const current = docRef.current;
    if (!current || saving) return false;
    if (!dirty) return true;
    setSaving(true);
    try {
      const next = cloneDocument(current);
      updateFields(next);
      const bytes = format === 'docx' ? await exportDocxFromModel(next) : await exportOdtFromModel(next);
      await workspaceStore.writeBinary(workspace, path, bytesToBase64(bytes), true);
      setBaseline(cloneDocument(next));
      setDirty(false);
      addRecent(workspace as never, path);
      notify('success', 'Document saved', path);
      return true;
    } catch (err) {
      notify('error', 'Save failed', String(err));
      return false;
    } finally {
      setSaving(false);
    }
  }, [dirty, saving, format, workspace, path, addRecent, notify]);

  const exportCopy = async () => {
    if (!(await save())) return;
    try {
      const name = path.split('/').pop() || `document.${format}`;
      if (backend.isDesktop) {
        const destination = await backend.saveDialog(name);
        if (!destination) return;
        await workspaceStore.exportFile(workspace, path, destination);
        notify('success', 'Exported document', destination);
      } else {
        const bytes = base64ToBytes(await workspaceStore.readBinary(workspace, path));
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const url = URL.createObjectURL(new Blob([buffer]));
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
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
      if (event.key === 'Escape' && dialog) setDialog(null);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save, dialog]);

  const stats = useMemo(() => (doc ? wordCount(doc) : null), [doc]);

  /**
   * Genuine pagination for the Preview view: blocks are assigned to pages by
   * the layout-aware paginator (estimatePages) and each page is rendered as
   * its own page box with per-page header/footer text and page numbering.
   * Tables and images that do not fit on the remainder of a page are placed
   * on the page where they start (recorded limitation).
   */
  const pagination = useMemo(
    () => (doc ? estimatePages(doc) : { totalPages: 1, pageByBlock: {} as Record<string, number> }),
    [doc],
  );

  const listMarkers = useMemo(() => {
    const markers = new Map<string, string>();
    if (!doc) return markers;
    const counters: number[] = [];
    for (const block of doc.blocks) {
      if (block.type === 'paragraph' && block.list) {
        const level = Math.max(0, Math.min(5, block.list.level));
        counters[level] = (counters[level] || 0) + 1;
        for (let deeper = level + 1; deeper < 6; deeper += 1) counters[deeper] = 0;
        markers.set(
          block.id,
          block.list.kind === 'unordered' ? '\u2022' : `${formatListNumber(counters[level], block.list.style || 'decimal')}.`,
        );
      }
    }
    return markers;
  }, [doc]);

  const activeParagraph = useMemo(() => {
    if (!doc) return null;
    const active = activeBlockId ? getBlock(doc, activeBlockId) : undefined;
    if (active && active.type === 'paragraph') return active;
    return doc.blocks.find((block): block is ParagraphBlock => block.type === 'paragraph') || null;
  }, [doc, activeBlockId]);

  const activeStyle = activeParagraph && doc ? resolveStyle(doc, activeParagraph.style) : null;

  const startMarks = useMemo(() => {
    if (!doc || !activeParagraph) return {} as RunMarks;
    const text = visibleText(activeParagraph);
    const same = selection.blockId === activeParagraph.id;
    const pos = same ? Math.min(selection.start, text.length) : 0;
    const full = visibleToFull(activeParagraph.runs, pos);
    const [, rest] = splitRunsAtSafe(activeParagraph.runs, full);
    const run = rest.find((candidate) => candidate.type === 'text' || candidate.type === 'hyperlink' || candidate.type === 'field' || candidate.type === 'xref');
    return run ? resolvedRunMarks(doc, run, activeParagraph.style) : {};
  }, [doc, activeParagraph, selection]);

  const selectedText = useMemo(() => {
    if (!doc || !activeParagraph) return '';
    if (selection.blockId !== activeParagraph.id) return '';
    const text = visibleText(activeParagraph);
    const start = Math.min(selection.start, selection.end, text.length);
    const end = Math.min(Math.max(selection.start, selection.end), text.length);
    return text.slice(start, end);
  }, [doc, activeParagraph, selection]);

  const xrefTargets = useMemo<XrefTargetOption[]>(() => {
    if (!doc) return [];
    const options: XrefTargetOption[] = [];
    for (const block of doc.blocks) {
      if (block.type === 'paragraph') {
        const style = resolveStyle(doc, block.style);
        if (style.outlineLevel !== undefined || block.style?.startsWith('Heading')) {
          options.push({ value: `heading|${block.id}`, label: `Heading: ${runsPlainText(block.runs, false).slice(0, 60) || 'Untitled'}` });
        }
      } else if (block.type === 'image') {
        options.push({ value: `figure|${block.id}`, label: `Figure ${block.captionNumber || 1}: ${block.caption || block.alt || block.fileName || 'Image'}` });
      } else if (block.type === 'table') {
        options.push({ value: `table|${block.id}`, label: `Table ${block.captionNumber || 1}: ${block.caption || 'Table'}` });
      }
    }
    for (const item of listBookmarks(doc)) options.push({ value: `bookmark|${item.name}`, label: `Bookmark: ${item.name}` });
    for (const note of doc.footnotes) options.push({ value: `footnote|${note.id}`, label: `Footnote ${noteNumber(doc, 'footnote', note.id)}: ${runsPlainText(note.runs, false).slice(0, 50)}` });
    return options;
  }, [doc]);

  const bookmarks = useMemo(() => (doc ? listBookmarks(doc).map((item) => item.name) : []), [doc]);

  const revisions = useMemo(() => {
    if (!doc) return [];
    const seen = new Set<string>();
    return listRevisions(doc).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [doc]);

  const spellingIssues = useMemo(() => {
    if (!doc) return [];
    const out: Array<{ blockId: string; kind: 'spelling' | 'grammar'; word: string; start: number; end: number; message: string; suggestions: string[] }> = [];
    for (const block of doc.blocks) {
      if (block.type !== 'paragraph') continue;
      const text = runsPlainText(block.runs, false);
      if (!text.trim()) continue;
      for (const issue of spellCheck(text, customWords)) {
        out.push({ blockId: block.id, kind: 'spelling', word: issue.word, start: issue.start, end: issue.end, message: `Spelling: ${issue.word}`, suggestions: issue.suggestions });
      }
      for (const issue of grammarCheck(text)) {
        out.push({ blockId: block.id, kind: 'grammar', word: text.slice(issue.start, issue.end), start: issue.start, end: issue.end, message: issue.message, suggestions: issue.suggestion ? [issue.suggestion] : [] });
      }
    }
    return out;
  }, [doc, customWords]);

  const synonyms = useMemo(() => thesaurusLookup(thesaurusWord), [thesaurusWord]);

  if (loading) {
    return <div className="doc-editor"><div className="pane-message">Opening document…</div></div>;
  }

  if (!doc) {
    return <div className="doc-editor"><div className="pane-message">This document could not be opened. Check the file and try again.</div></div>;
  }

  const applyParagraphAlignment = (alignment: Alignment | undefined) => {
    if (!activeParagraph) return;
    commit((draft) => setAlignment(draft, activeParagraph.id, alignment));
  };

  const selectionRangeForAction = () => {
    if (!activeParagraph) throw new Error('Open a paragraph first.');
    const text = visibleText(activeParagraph);
    const same = selection.blockId === activeParagraph.id;
    const rawStart = same ? Math.min(selection.start, text.length) : 0;
    const rawEnd = same ? Math.min(selection.end, text.length) : 0;
    const start = Math.min(rawStart, rawEnd);
    const end = Math.max(rawStart, rawEnd);
    return {
      blockId: activeParagraph.id,
      start,
      end,
      fullStart: visibleToFull(activeParagraph.runs, start),
      fullEnd: visibleToFull(activeParagraph.runs, end),
    };
  };

  const applyMark = (key: keyof RunMarks, value: string | number | boolean | undefined) => {
    if (!doc || !activeParagraph) return;
    const range = selectionRangeForAction();
    let start = range.fullStart;
    let end = range.fullEnd;
    if (start === end) {
      start = 0;
      end = runsPlainText(activeParagraph.runs, true).length;
    }
    if (end <= start) {
      notify('info', 'Nothing selected', 'Select text inside a paragraph, or type some text first.');
      return;
    }
    const active = selectionHasMark(activeParagraph, start, end, key);
    const nextValue = active ? undefined : value;
    commit((draft) => applyMarkToRange(draft, activeParagraph.id, start, end, { [key]: nextValue } as Partial<RunMarks>, { actor: draft.author }));
  };

  const applyStyleToActive = (styleId: string) => {
    if (!activeParagraph) return;
    commit((draft) => {
      const target = targetParagraph(draft, activeBlockId);
      applyParagraphStyle(draft, target.id, styleId);
    });
  };

  const toggleList = (kind: 'ordered' | 'unordered' | null) => {
    if (!activeParagraph) return;
    commit((draft) => {
      const target = targetParagraph(draft, activeBlockId);
      if (!kind) {
        applyList(draft, target.id, null);
        return;
      }
      if (target.list && target.list.kind === kind && target.list.level === listLevel) {
        applyList(draft, target.id, null);
        return;
      }
      applyList(draft, target.id, kind, listLevel, kind === 'ordered' ? listStyle : undefined);
    });
  };

  const addParagraph = () => {
    commit((draft) => {
      const next = insertParagraphAfter(draft, activeBlockId || undefined);
      setActiveBlockId(next.id);
    });
  };

  const removeActiveBlock = () => {
    if (!activeBlockId) return;
    commit((draft) => {
      const removed = removeBlock(draft, activeBlockId);
      if (!removed) throw new Error('Block not found.');
      setActiveBlockId(draft.blocks[0]?.id || null);
    });
  };

  const handleDialogSubmit = (values: Record<string, string>) => {
    if (!dialog || !doc) return;
    commit((draft) => {
      insertDialogSubmit(dialog, values, draft, () => setDialog(null), (createdId) => {
        if (createdId) setActiveBlockId(createdId);
      });
    });
  };

  const addCommentFromSelection = () => {
    if (!doc || !activeParagraph) return;
    const textDraft = commentDraft.trim();
    if (!textDraft) {
      notify('info', 'Comment text required', 'Write a comment before adding it.');
      return;
    }
    if (selection.blockId !== activeParagraph.id || selection.end <= selection.start) {
      notify('info', 'Select text first', 'Highlight the text to anchor the comment, then add the comment.');
      return;
    }
    commit((draft) => {
      addComment(draft, { blockId: activeParagraph.id, start: selection.start, end: selection.end, text: textDraft, author: draft.author });
    });
    setCommentDraft('');
  };

  const addReply = (rootId: string) => {
    const textDraft = (replyDrafts[rootId] || '').trim();
    if (!textDraft) return;
    commit((draft) => {
      replyToComment(draft, rootId, textDraft, draft.author);
    });
    setReplyDrafts((current) => ({ ...current, [rootId]: '' }));
  };

  const insertNoteAtSelection = (kind: 'footnote' | 'endnote') => {
    if (!activeParagraph) return;
    const range = selectionRangeForAction();
    commit((draft) => {
      const target = targetParagraph(draft, activeBlockId);
      const offset = visibleToFull(target.runs, Math.min(selection.blockId === target.id ? selection.end : visibleText(target).length, visibleText(target).length));
      insertNote(draft, target.id, offset, kind);
      setPanel('insert');
    });
    void range;
  };

  const replaceSelectionWith = (replacement: string) => {
    if (!activeParagraph) return;
    const range = selectionRangeForAction();
    if (range.fullEnd <= range.fullStart) {
      notify('info', 'Select a word or phrase', 'Highlight the text to replace first.');
      return;
    }
    commit((draft) => replaceRange(draft, activeParagraph.id, range.fullStart, range.fullEnd, replacement, { actor: draft.author }));
  };

  const replaceSpellingIssue = (blockId: string, visStart: number, visEnd: number, replacement: string) => {
    const block = getBlock(docRef.current || doc, blockId);
    if (!block || block.type !== 'paragraph') return;
    const fullStart = visibleToFull(block.runs, visStart);
    const fullEnd = visibleToFull(block.runs, visEnd);
    commit((draft) => replaceRange(draft, blockId, fullStart, fullEnd, replacement, { actor: draft.author }));
  };

  const applyAutocorrect = () => {
    if (!doc || !activeParagraph) return;
    commit((draft) => {
      const target = targetParagraph(draft, activeBlockId);
      applyTextToBlock(draft, target.id, autocorrectText(visibleText(target), draft.settings.autocorrect), { actor: draft.author });
    });
  };

  const handleImageFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|gif|webp)$/i.test(file.type)) {
      notify('info', 'Unsupported image', 'Use a PNG, JPEG, GIF or WebP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const probe = new Image();
      probe.onload = () => {
        const maxWidth = 460;
        const scale = probe.naturalWidth > maxWidth ? maxWidth / probe.naturalWidth : 1;
        const afterBlockId = activeBlockId && docRef.current?.blocks.some((block) => block.id === activeBlockId) ? activeBlockId : undefined;
        commit((draft) => {
          const inserted = insertImage(draft, {
            dataUrl,
            fileName: file.name,
            alt: file.name.replace(/\.[^.]+$/, ''),
            widthPx: Math.max(1, Math.round(probe.naturalWidth * scale)),
            heightPx: Math.max(1, Math.round((probe.naturalHeight || 200) * scale)),
            afterBlockId,
          });
          setActiveBlockId(inserted.id);
        });
      };
      probe.onerror = () => notify('error', 'Could not read image', 'The selected file is not a readable image.');
      probe.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const insertShapeBlock = () => {
    const afterBlockId = activeBlockId && doc.blocks.some((block) => block.id === activeBlockId) ? activeBlockId : undefined;
    commit((draft) => {
      const shape = insertShape(draft, { shape: 'rectangle', text: 'Text', afterBlockId });
      setActiveBlockId(shape.id);
    });
  };

  const tableAction = (tableId: string, action: (table: TableBlock, r: number, c: number) => void) => {
    if (!doc) return;
    if (!activeCell || activeCell.blockId !== tableId) {
      notify('info', 'Select a table cell', 'Click a cell in the table first.');
      return;
    }
    commit((draft) => {
      const table = getBlock(draft, tableId);
      if (!table || table.type !== 'table') return;
      action(table, activeCell.r, activeCell.c);
      updateTableFormulas(table);
    });
  };

  const applyCellFormula = (tableId: string) => {
    tableAction(tableId, (table, r, c) => {
      const cell = getTableCell(table, r, c);
      if (!cell) return;
      const formula = formulaDraft.trim();
      if (formula) cell.formula = formula;
      else delete cell.formula;
    });
  };

  const runMailMerge = async () => {
    const current = docRef.current;
    if (!current) return;
    try {
      const { documents } = generateMergedDocuments(current, mergeCsv);
      const stem = path.split('/').pop()?.replace(/\.[^.]+$/, '') || 'document';
      for (let index = 0; index < documents.length; index += 1) {
        const bytes = format === 'docx' ? await exportDocxFromModel(documents[index]) : await exportOdtFromModel(documents[index]);
        await workspaceStore.writeBinary(workspace, `${stem}-merged-${index + 1}.${format}`, bytesToBase64(bytes), false);
      }
      await refreshWorkspaceFiles(workspace);
      notify('success', `${documents.length} merged document${documents.length === 1 ? '' : 's'} created`, `Saved beside this file as ${stem}-merged-1.${format} …`);
    } catch (err) {
      notify('error', 'Mail merge failed', String(err));
    }
  };

  const compareWithBaseline = () => {
    const current = docRef.current;
    if (!baseline || !current) return;
    const compared = compareDocuments(baseline, current, 'HI Compare');
    compared.modifiedAt = nowIso();
    setDocDirect(compared);
    setDirty(true);
    notify('info', 'Compared with saved version', 'Differences are listed as tracked changes in the Review panel.');
    setPanel('review');
    setPreview(false);
  };

  const activeImage = activeBlockId ? doc.blocks.find((block): block is ImageBlock => block.type === 'image' && block.id === activeBlockId) : undefined;
  const activeTable = activeBlockId ? doc.blocks.find((block): block is TableBlock => block.type === 'table' && block.id === activeBlockId) : undefined;

  const layout = doc.layout;
  const pageStyle: CSSProperties = {
    paddingTop: `${Math.max(24, layout.margins.top * 2.2)}px`,
    paddingBottom: `${Math.max(24, layout.margins.bottom * 2.2)}px`,
    paddingLeft: `${Math.max(24, layout.margins.left * 2.6)}px`,
    paddingRight: `${Math.max(24, layout.margins.right * 2.6)}px`,
  };

  const renderParagraphBlock = (block: ParagraphBlock) => {
    const style = resolveStyle(doc, block.style);
    const marks = style.marks || {};
    const text = visibleText(block);
    const indentPx = ((block.indentLeft ?? style.indentLeft ?? 0) / 15) + (block.list ? (block.list.level + 1) * 20 : 0);
    const styleId = block.style || 'Normal';
    return (
      <div
        key={block.id}
        className={`doc-block doc-paragraph ${activeBlockId === block.id ? 'active' : ''} ${block.pageBreakBefore ? 'page-break-before' : ''}`}
        data-style={styleId}
        onClick={() => setActiveBlockId(block.id)}
      >
        <div className="doc-paragraph-row" style={{ marginLeft: `${indentPx}px`, textAlign: block.alignment || style.alignment || 'left' }}>
          {block.list && (
            <span className="doc-list-marker" style={{ color: marks.color ? `#${marks.color}` : undefined }}>
              {listMarkers.get(block.id) || '\u2022'}
            </span>
          )}
          <textarea
            className="doc-paragraph-input"
            aria-label={`Paragraph ${style.name}`}
            value={text}
            rows={1}
            spellCheck={false}
            style={{
              fontWeight: marks.bold ? 700 : 400,
              fontStyle: marks.italic ? 'italic' : 'normal',
              color: marks.color ? `#${marks.color}` : undefined,
              fontFamily: marks.font ? `'${marks.font}', sans-serif` : undefined,
              fontSize: marks.sizePt ? `${marks.sizePt}pt` : undefined,
              lineHeight: block.lineSpacing ?? style.lineSpacing ?? 1.5,
              minHeight: marks.sizePt ? `${Math.round(marks.sizePt * 1.8)}px` : '24px',
            }}
            onFocus={(event) => {
              setActiveBlockId(block.id);
              setSelection({ blockId: block.id, start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd });
              setActiveCell(null);
            }}
            onSelect={(event) => {
              setActiveBlockId(block.id);
              setSelection({ blockId: block.id, start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd });
            }}
            onKeyUp={(event) => setSelection({ blockId: block.id, start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd })}
            onMouseUp={(event) => setSelection({ blockId: block.id, start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd })}
            onChange={(event) => {
              const value = event.target.value;
              setActiveBlockId(block.id);
              commit((draft) => {
                applyTextToBlock(draft, block.id, value, { actor: draft.author });
              });
            }}
          />
        </div>
        {block.shading && <div className="doc-paragraph-shading" aria-hidden="true" />}
      </div>
    );
  };

  const renderImageBlock = (image: ImageBlock) => {
    const active = activeBlockId === image.id;
    const updateImage = (mutator: (draft: HiDocument, target: ImageBlock) => void) => {
      commit((draft) => {
        const target = draft.blocks.find((block): block is ImageBlock => block.type === 'image' && block.id === image.id);
        if (target) mutator(draft, target);
      });
    };
    return (
      <div key={image.id} className={`doc-block doc-image-block ${active ? 'active' : ''}`} onClick={() => setActiveBlockId(image.id)}>
        <figure className={`doc-figure wrap-${image.wrap}`}>
          <img
            src={image.dataUrl}
            alt={image.alt || image.fileName || 'Embedded image'}
            style={{
              width: `${image.widthPx}px`,
              maxWidth: '100%',
              height: 'auto',
              border: image.border ? `${image.border.widthPt || 1}px ${image.border.style || 'single'} #${image.border.color || '888888'}` : undefined,
              display: 'inline-block',
            }}
          />
          {image.caption && (
            <figcaption style={{ fontStyle: 'italic', fontSize: '10pt', color: 'var(--muted)' }}>
              Figure {image.captionNumber || 1}: {image.caption}
            </figcaption>
          )}
        </figure>
        {active && !preview && (
          <div className="doc-object-inspector" onClick={(event) => event.stopPropagation()}>
            <div className="doc-inspector-row">
              <label>Alt text<input value={image.alt || ''} onChange={(event) => updateImage((_draft, target) => { target.alt = event.target.value || undefined; })} /></label>
              <label>Caption<input value={image.caption || ''} onChange={(event) => updateImage((draft, target) => { target.caption = event.target.value || undefined; target.captionNumber = target.caption ? target.captionNumber || nextCaptionNumber(draft, 'figure') : undefined; })} /></label>
            </div>
            <div className="doc-inspector-row">
              <label>Width (px)<input type="number" min={16} value={image.widthPx} onChange={(event) => updateImage((_draft, target) => { const value = Math.max(16, Number(event.target.value) || 16); const ratio = target.heightPx / Math.max(1, target.widthPx); target.widthPx = value; if (target.lockAspect !== false) target.heightPx = Math.max(1, Math.round(value * ratio)); })} /></label>
              <label>Height (px)<input type="number" min={16} value={image.heightPx} onChange={(event) => updateImage((_draft, target) => { target.heightPx = Math.max(16, Number(event.target.value) || 16); })} /></label>
              <label>Wrap
                <select value={image.wrap} onChange={(event) => updateImage((_draft, target) => { target.wrap = event.target.value as WrapKind; })}>
                  <option value="inline">Inline</option>
                  <option value="square">Square</option>
                  <option value="tight">Tight</option>
                  <option value="through">Through</option>
                  <option value="topBottom">Top and bottom</option>
                  <option value="behind">Behind text</option>
                  <option value="inFront">In front of text</option>
                </select>
              </label>
            </div>
            <div className="doc-inspector-row">
              <label>Border colour<input type="color" value={inputFromHex(image.border?.color || '888888')} onChange={(event) => updateImage((_draft, target) => { target.border = { ...(target.border || { widthPt: 1, style: 'single' }), color: hexFromInput(event.target.value) }; })} /></label>
              <label>Border width<input type="number" step={0.25} min={0} value={image.border?.widthPt ?? 1} onChange={(event) => updateImage((_draft, target) => { target.border = { ...(target.border || { color: '888888', style: 'single' }), widthPt: Math.max(0, Number(event.target.value) || 0) }; })} /></label>
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <label key={side}>Crop {side} %<input type="number" min={0} max={90} value={image.crop?.[side] ?? 0} onChange={(event) => updateImage((_draft, target) => { target.crop = { ...(target.crop || {}), [side]: Math.max(0, Math.min(90, Number(event.target.value) || 0)) }; })} /></label>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderTableBlock = (table: TableBlock) => {
    const grid = tableVisualGrid(table);
    const coordMap = new Map<TableCell, { r: number; c: number }>();
    grid.forEach((row, r) => row.forEach((cell, c) => { if (cell && !coordMap.has(cell)) coordMap.set(cell, { r, c }); }));
    const active = activeBlockId === table.id;
    return (
      <div key={table.id} className={`doc-block doc-table-block ${active ? 'active' : ''}`} onClick={() => setActiveBlockId(table.id)}>
        <input
          className="doc-caption-input"
          placeholder="Table caption (optional)"
          value={table.caption || ''}
          onChange={(event) => {
            const value = event.target.value;
            commit((draft) => {
              const target = draft.blocks.find((block): block is TableBlock => block.type === 'table' && block.id === table.id);
              if (!target) return;
              target.caption = value.trim() || undefined;
              target.captionNumber = target.caption ? target.captionNumber || nextCaptionNumber(draft, 'table') : undefined;
            });
            setActiveBlockId(table.id);
          }}
        />
        {active && !preview && (
          <div className="doc-table-bar" onClick={(event) => event.stopPropagation()}>
            <span className="doc-table-cell-label">{activeCell?.blockId === table.id ? `Cell R${activeCell.r + 1} C${activeCell.c + 1}` : 'Select a cell'}</span>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r) => addTableRow(target, r + 1))}>+ Row below</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r) => addTableRow(target, r))}>+ Row above</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, _r, c) => addTableColumn(target, c + 1))}>+ Column right</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r) => deleteTableRow(target, r))}>Delete row</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, _r, c) => deleteTableColumn(target, c))}>Delete column</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r, c) => mergeTableCells(target, r, c, r, c + 1))}>Merge right</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r, c) => splitTableCell(target, r, c))}>Split cell</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r, c) => sortTable(target, c, 'asc'))}>Sort A–Z</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r, c) => sortTable(target, c, 'desc'))}>Sort Z–A</button>
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target) => { const row = target.rows[0]; if (row) { row.header = !row.header || undefined; target.headerRepeat = Boolean(row.header) || undefined; } })}>Toggle header</button>
            <input className="doc-formula-input" value={formulaDraft} onChange={(event) => setFormulaDraft(event.target.value)} placeholder="=SUM(B2:B3)" aria-label="Cell formula" />
            <button className="btn ghost small" onClick={() => applyCellFormula(table.id)}>Apply formula</button>
            <input type="color" value={cellShadeColor} onChange={(event) => setCellShadeColor(event.target.value)} aria-label="Cell shading colour" />
            <button className="btn ghost small" onClick={() => tableAction(table.id, (target, r, c) => { const cell = getTableCell(target, r, c); if (cell) setCellShading(cell, hexFromInput(cellShadeColor)); })}>Shade cell</button>
          </div>
        )}
        <div className="doc-table-scroll">
          <table className="doc-table">
            <tbody>
              {table.rows.map((row, storedRow) => (
                <tr key={storedRow}>
                  {row.cells.map((cell, storedCell) => {
                    const visual = coordMap.get(cell) || { r: storedRow, c: storedCell };
                    const isActiveCell = activeCell?.blockId === table.id && activeCell.r === visual.r && activeCell.c === visual.c;
                    return (
                      <td
                        key={storedCell}
                        rowSpan={cell.rowSpan}
                        colSpan={cell.colSpan}
                        style={{
                          backgroundColor: cell.shading ? `#${cell.shading}` : undefined,
                          textAlign: cell.align,
                          verticalAlign: cell.verticalAlign,
                        }}
                        className={`${row.header ? 'doc-table-header' : ''} ${isActiveCell ? 'active-cell' : ''}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setActiveBlockId(table.id);
                          setActiveCell({ blockId: table.id, r: visual.r, c: visual.c });
                          setFormulaDraft(cell.formula || '');
                        }}
                      >
                        <textarea
                          className="doc-cell-input"
                          rows={1}
                          aria-label={`Cell row ${visual.r + 1} column ${visual.c + 1}`}
                          value={cellText(cell, false)}
                          onFocus={() => {
                            setActiveBlockId(table.id);
                            setActiveCell({ blockId: table.id, r: visual.r, c: visual.c });
                            setFormulaDraft(cell.formula || '');
                          }}
                          onChange={(event) => {
                            const value = event.target.value;
                            commit((draft) => {
                              const target = draft.blocks.find((block): block is TableBlock => block.type === 'table' && block.id === table.id);
                              const targetCell = target?.rows[storedRow]?.cells[storedCell];
                              if (!target || !targetCell) return;
                              targetCell.runs = value ? [{ type: 'text', text: value }] : [];
                              delete targetCell.formula;
                              updateTableFormulas(target);
                            });
                          }}
                        />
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

  const resolveChromeText = (text: string | undefined, page: number): string | undefined =>
    text
      ? text.replace(/\{page\}/g, String(page)).replace(/\{pages\}/g, String(pagination.totalPages))
      : undefined;

  const renderPreviewBlock = (block: HiDocument['blocks'][number]) => {
    if (block.type === 'pageBreak') return null;
    if (block.type === 'paragraph') {
          const style = resolveStyle(doc, block.style);
          const marks = style.marks || {};
          const indentPx = ((block.indentLeft ?? style.indentLeft ?? 0) / 15) + (block.list ? (block.list.level + 1) * 20 : 0);
          return (
            <div
              key={block.id}
              className={`doc-preview-block ${block.pageBreakBefore ? 'page-break-before' : ''}`}
              style={{
                marginLeft: `${indentPx}px`,
                marginTop: block.spaceBefore ? `${block.spaceBefore / 15}px` : undefined,
                marginBottom: block.spaceAfter ? `${block.spaceAfter / 15}px` : undefined,
                textAlign: block.alignment || style.alignment || 'left',
                fontWeight: marks.bold ? 700 : 400,
                fontStyle: marks.italic ? 'italic' : 'normal',
                color: marks.color ? `#${marks.color}` : undefined,
                fontFamily: marks.font ? `'${marks.font}', sans-serif` : undefined,
                fontSize: marks.sizePt ? `${marks.sizePt}pt` : undefined,
                lineHeight: block.lineSpacing ?? style.lineSpacing ?? 1.5,
                background: block.shading ? `#${block.shading}` : undefined,
              }}
            >
              {block.list && <span className="doc-list-marker">{listMarkers.get(block.id) || '\u2022'}</span>}
              {renderPreviewRuns(doc, block.runs, block.style)}
            </div>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={block.id} className="doc-preview-table-wrap">
              <table className="doc-table doc-table-preview">
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.cells.map((cell, c) => (
                        <td key={c} rowSpan={cell.rowSpan} colSpan={cell.colSpan} style={{ backgroundColor: cell.shading ? `#${cell.shading}` : undefined, textAlign: cell.align }}>
                          {renderPreviewRuns(doc, cell.runs, 'Normal')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {block.caption && <div className="doc-preview-caption">Table {block.captionNumber || 1}: {block.caption}</div>}
            </div>
          );
        }
        if (block.type === 'image') {
          return (
            <figure key={block.id} className="doc-preview-figure">
              <img src={block.dataUrl} alt={block.alt || block.fileName || 'Image'} style={{ width: `${block.widthPx}px`, maxWidth: '100%', height: 'auto', border: block.border ? `${block.border.widthPt || 1}px solid #${block.border.color || '888888'}` : undefined }} />
              {block.caption && <figcaption>Figure {block.captionNumber || 1}: {block.caption}</figcaption>}
            </figure>
          );
        }
        if (block.type === 'shape') {
          return (
            <div key={block.id} className="doc-preview-shape" style={{ width: `${block.widthPx}px`, minHeight: `${block.heightPx}px`, background: block.fill ? `#${block.fill}` : 'var(--accent-soft)' }}>
              {block.text}
            </div>
          );
        }
        if (block.type === 'toc') {
          return (
            <div key={block.id} className="doc-preview-toc">
              <div className="doc-preview-toc-title">{block.title}</div>
              {block.entries.map((entry, index) => (
                <div key={index} className="doc-preview-toc-entry" style={{ paddingLeft: `${(entry.level - 1) * 18}px` }}>
                  <span>{entry.text}</span>
                  <span>{entry.page}</span>
                </div>
              ))}
            </div>
          );
        }
        if (block.type === 'index') {
          return (
            <div key={block.id} className="doc-preview-toc">
              <div className="doc-preview-toc-title">{block.title}</div>
              {block.entries.map((entry, index) => (
                <div key={index} className="doc-preview-toc-entry">
                  <span>{entry.term}{entry.subterm ? `, ${entry.subterm}` : ''}</span>
                  <span>{entry.page}</span>
                </div>
              ))}
            </div>
          );
        }
        return null;
  };

  const renderPreview = () => {
    const bodyStyle: CSSProperties = {
      columnCount: layout.columns > 1 ? layout.columns : undefined,
      columnGap: layout.columnGutterMm ? `${Math.max(8, layout.columnGutterMm * 2.6)}px` : undefined,
    };
    const pageMinHeight = Math.max(
      400,
      (layout.orientation === 'landscape' ? layout.pageWidthMm : layout.pageHeightMm) * 3.2,
    );
    const pages: ReactNode[] = [];
    for (let page = 1; page <= pagination.totalPages; page += 1) {
      const pageBlocks = doc.blocks.filter(
        (block) => (pagination.pageByBlock[block.id] ?? pagination.totalPages) === page,
      );
      const headerText =
        page === 1 && layout.firstPageHeader
          ? resolveChromeText(layout.firstPageHeader, page)
          : resolveChromeText(layout.header, page);
      const footerText =
        page === 1 && layout.firstPageFooter
          ? resolveChromeText(layout.firstPageFooter, page)
          : resolveChromeText(layout.footer, page);
      pages.push(
        <section
          key={page}
          className="doc-page doc-preview-page"
          aria-label={`Page ${page} of ${pagination.totalPages}`}
          style={{ ...pageStyle, minHeight: `${pageMinHeight}px` }}
        >
          {headerText && <div className="doc-page-header">{headerText}</div>}
          <div className="doc-preview-body" style={bodyStyle}>
            {pageBlocks.map((block) => renderPreviewBlock(block))}
          </div>
          {footerText && <div className="doc-page-footer">{footerText}</div>}
          <div className="doc-preview-page-number">Page {page} of {pagination.totalPages}</div>
        </section>,
      );
    }
    return <div className="doc-preview-pages">{pages}</div>;
  };

  return (
    <div className="document-tool doc-editor">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="file" size={15} />
          <strong>{path}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
          <span className="doc-format-badge">{format.toUpperCase()}</span>
        </div>
        <div className="toolbar-group">
          <div className="segmented">
            <button className={!preview ? 'active' : ''} onClick={() => setPreview(false)}>Write</button>
            <button className={preview ? 'active' : ''} onClick={() => { setPreview(true); setPanel(null); }}>Preview</button>
          </div>
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn ghost small" onClick={exportCopy} disabled={saving}>Export copy</button>
          <button className="btn primary small" onClick={() => void save()} disabled={!dirty || saving}>
            <Icon name="save" size={14} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="doc-warning-banner" role="status">
          <strong>Import notes:</strong> {warnings.join(' ')}
          <button className="btn ghost small" onClick={() => setWarnings([])}>Dismiss</button>
        </div>
      )}

      {!preview && (
        <div className="doc-ribbon" role="toolbar" aria-label="Document ribbon">
          <div className="doc-ribbon-group">
            <span className="doc-ribbon-label">Styles</span>
            <select aria-label="Paragraph style" value={activeParagraph?.style || 'Normal'} onChange={(event) => applyStyleToActive(event.target.value)}>
              {doc.styles.filter((style) => style.type === 'paragraph').map((style) => (
                <option key={style.id} value={style.id}>{style.name}</option>
              ))}
            </select>
          </div>
          <div className="doc-ribbon-group">
            <span className="doc-ribbon-label">Format</span>
            <button className={`rich-format-button ${startMarks.bold ? 'active' : ''}`} title="Bold" onClick={() => applyMark('bold', true)}><strong>B</strong></button>
            <button className={`rich-format-button ${startMarks.italic ? 'active' : ''}`} title="Italic" onClick={() => applyMark('italic', true)}><em>I</em></button>
            <button className={`rich-format-button ${startMarks.underline ? 'active' : ''}`} title="Underline" onClick={() => applyMark('underline', true)}><u>U</u></button>
            <button className={`rich-format-button ${startMarks.strike ? 'active' : ''}`} title="Strikethrough" onClick={() => applyMark('strike', true)}><s>S</s></button>
            <button className={`rich-format-button ${startMarks.superscript ? 'active' : ''}`} title="Superscript" onClick={() => applyMark('superscript', true)}>x²</button>
            <button className={`rich-format-button ${startMarks.subscript ? 'active' : ''}`} title="Subscript" onClick={() => applyMark('subscript', true)}>x₂</button>
            <label className="doc-color-label" title="Text colour"><input type="color" value={inputFromHex(startMarks.color || '1f3a33')} onChange={(event) => applyMark('color', hexFromInput(event.target.value))} /> Colour</label>
            <label className="doc-color-label" title="Highlight"><input type="color" value={inputFromHex(startMarks.highlight || 'fff3a3')} onChange={(event) => applyMark('highlight', hexFromInput(event.target.value))} /> Highlight</label>
            <select aria-label="Font" value={startMarks.font || ''} onChange={(event) => applyMark('font', event.target.value || undefined)}>
              <option value="">Font</option>
              {FONT_OPTIONS.map((font) => <option key={font} value={font}>{font}</option>)}
            </select>
            <input className="doc-size-input" type="number" min={6} max={96} aria-label="Font size" value={startMarks.sizePt || 11} onChange={(event) => applyMark('sizePt', Number(event.target.value) || 11)} />
            <button className="rich-format-button" title="Clear direct formatting" onClick={() => { if (activeParagraph) { const range = selectionRangeForAction(); commit((draft) => clearFormattingAtRange(draft, activeParagraph.id, range.fullStart === range.fullEnd ? undefined : range.fullStart, range.fullEnd === range.fullStart ? undefined : range.fullEnd)); } }}>Clear</button>
          </div>
          <div className="doc-ribbon-group">
            <span className="doc-ribbon-label">Paragraph</span>
            <select aria-label="Alignment" value={activeParagraph?.alignment || activeStyle?.alignment || 'left'} onChange={(event) => applyParagraphAlignment(event.target.value as Alignment)}>
              <option value="left">Left</option>
              <option value="center">Centre</option>
              <option value="right">Right</option>
              <option value="justify">Justify</option>
            </select>
            <button className="rich-format-button" title="Bulleted list" onClick={() => toggleList('unordered')}>• List</button>
            <button className="rich-format-button" title="Numbered list" onClick={() => toggleList('ordered')}>1. List</button>
            <select aria-label="List level" value={listLevel} onChange={(event) => setListLevel(Number(event.target.value))}>
              {[0, 1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>Level {level + 1}</option>)}
            </select>
            <select aria-label="Number style" value={listStyle} onChange={(event) => setListStyle(event.target.value as ListNumberStyle)}>
              {LIST_STYLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <button className="rich-format-button" title="Remove list" onClick={() => toggleList(null)}>No list</button>
          </div>
          <div className="doc-ribbon-group">
            <span className="doc-ribbon-label">Insert</span>
            <button className="rich-format-button" onClick={() => setDialog('table')}>Table</button>
            <button className="rich-format-button" onClick={() => imageInputRef.current?.click()}>Image</button>
            <button className="rich-format-button" onClick={insertShapeBlock}>Shape</button>
            <button className="rich-format-button" onClick={() => setDialog('link')}>Link</button>
            <button className="rich-format-button" onClick={() => setDialog('bookmark')}>Bookmark</button>
            <button className="rich-format-button" onClick={() => setDialog('xref')}>Cross-ref</button>
            <button className="rich-format-button" onClick={() => setDialog('field')}>Field</button>
            <button className="rich-format-button" onClick={() => setDialog('indexMark')}>Index mark</button>
            <button className="rich-format-button" onClick={() => insertNoteAtSelection('footnote')}>Footnote</button>
            <button className="rich-format-button" onClick={() => insertNoteAtSelection('endnote')}>Endnote</button>
            <button className="rich-format-button" onClick={() => { commit((draft) => { const toc = insertToc(draft, activeBlockId || undefined, Math.max(1, Math.min(9, Number(tocLevels) || 3))); setActiveBlockId(toc.id); }); }}>Contents</button>
            <button className="rich-format-button" onClick={() => { commit((draft) => { const index = insertIndex(draft, activeBlockId || undefined); setActiveBlockId(index.id); }); }}>Index</button>
            <button className="rich-format-button" onClick={() => { commit((draft) => { const pageBreak = insertPageBreak(draft, activeBlockId || undefined); setActiveBlockId(pageBreak.id); }); }}>Page break</button>
            <button className="rich-format-button" onClick={addParagraph}>+ Paragraph</button>
            <button className="rich-format-button" onClick={removeActiveBlock} title="Delete active block">Delete block</button>
          </div>
          <div className="doc-ribbon-group doc-ribbon-panels">
            <span className="doc-ribbon-label">Panels</span>
            {([
              ['review', 'Review'],
              ['insert', 'Insert'],
              ['styles', 'Styles'],
              ['layout', 'Layout'],
              ['tools', 'Tools'],
            ] as const).map(([id, label]) => (
              <button key={id} className={`rich-format-button ${panel === id ? 'active' : ''}`} onClick={() => setPanel(panel === id ? null : id)}>{label}</button>
            ))}
          </div>
        </div>
      )}

      <div className="doc-editor-body">
        <div className="rich-document-scroll doc-editor-scroll">
          {preview ? renderPreview() : (
            <div className={`doc-page ${layout.orientation === 'landscape' ? 'doc-page-landscape' : ''}`} style={pageStyle}>
              {layout.header && <div className="doc-page-header">{layout.header}</div>}
              {doc.blocks.map((block) => {
                if (block.type === 'paragraph') return renderParagraphBlock(block);
                if (block.type === 'table') return renderTableBlock(block);
                if (block.type === 'image') return renderImageBlock(block);
                if (block.type === 'shape') {
                  return (
                    <div key={block.id} className={`doc-block doc-shape-block ${activeBlockId === block.id ? 'active' : ''}`} onClick={() => setActiveBlockId(block.id)} style={{ width: `${block.widthPx}px`, minHeight: `${block.heightPx}px`, background: block.fill ? `#${block.fill}` : 'var(--accent-soft)' }}>
                      <textarea
                        className="doc-shape-input"
                        aria-label="Shape text"
                        value={block.text || ''}
                        onChange={(event) => {
                          const value = event.target.value;
                          commit((draft) => {
                            const target = draft.blocks.find((candidate) => candidate.id === block.id);
                            if (target && target.type === 'shape') target.text = value;
                          });
                        }}
                      />
                    </div>
                  );
                }
                if (block.type === 'toc') {
                  return (
                    <div key={block.id} className={`doc-block doc-toc-block ${activeBlockId === block.id ? 'active' : ''}`} onClick={() => setActiveBlockId(block.id)}>
                      <div className="doc-preview-toc-title">{block.title}</div>
                      {block.entries.length === 0 ? <div className="doc-muted">Add headings, then update fields — entries appear here automatically.</div> : block.entries.map((entry, index) => (
                        <div key={index} className="doc-preview-toc-entry" style={{ paddingLeft: `${(entry.level - 1) * 18}px` }}><span>{entry.text}</span><span>{entry.page}</span></div>
                      ))}
                      <div className="doc-block-hint">Table of contents · updates from heading styles</div>
                    </div>
                  );
                }
                if (block.type === 'index') {
                  return (
                    <div key={block.id} className={`doc-block doc-toc-block ${activeBlockId === block.id ? 'active' : ''}`} onClick={() => setActiveBlockId(block.id)}>
                      <div className="doc-preview-toc-title">{block.title}</div>
                      {block.entries.length === 0 ? <div className="doc-muted">Mark index entries in the text, then they appear here.</div> : block.entries.map((entry, index) => (
                        <div key={index} className="doc-preview-toc-entry"><span>{entry.term}{entry.subterm ? `, ${entry.subterm}` : ''}</span><span>{entry.page}</span></div>
                      ))}
                      <div className="doc-block-hint">Index · built from index marks</div>
                    </div>
                  );
                }
                return (
                  <div key={block.id} className={`doc-block doc-page-break ${activeBlockId === block.id ? 'active' : ''}`} onClick={() => setActiveBlockId(block.id)}>
                    <span>Page break</span>
                  </div>
                );
              })}
              {layout.footer && <div className="doc-page-footer">{layout.footer.replace('{page}', '1').replace('{pages}', String(stats?.pages || 1))}</div>}
            </div>
          )}
        </div>

        {panel && !preview && (
          <aside className="doc-panel" aria-label={`${panel} panel`}>
            <div className="doc-panel-header">
              <strong>{panel === 'review' ? 'Review' : panel === 'insert' ? 'Insert & references' : panel === 'styles' ? 'Styles' : panel === 'layout' ? 'Page setup' : 'Tools'}</strong>
              <button className="btn ghost small" onClick={() => setPanel(null)} aria-label="Close panel"><Icon name="close" size={13} /></button>
            </div>

            {panel === 'review' && (
              <div className="doc-panel-body">
                <section className="doc-panel-section">
                  <h4>Track changes</h4>
                  <label className="doc-check"><input type="checkbox" checked={doc.settings.trackChanges} onChange={(event) => commit((draft) => { draft.settings.trackChanges = event.target.checked; })} /> Record edits as revisions</label>
                  <div className="doc-panel-row">
                    <button className="btn ghost small" onClick={compareWithBaseline} disabled={!baseline || !dirty}>Compare with saved</button>
                    <button className="btn ghost small" onClick={() => commit((draft) => { acceptAllRevisions(draft); })} disabled={!revisions.length}>Accept all</button>
                    <button className="btn ghost small" onClick={() => commit((draft) => { rejectAllRevisions(draft); })} disabled={!revisions.length} title="Reject every tracked change">Reject all</button>
                  </div>
                  {revisions.length === 0 ? <div className="doc-muted">No tracked changes.</div> : (
                    <ul className="doc-revision-list">
                      {revisions.map((revision) => (
                        <li key={revision.id}>
                          <div><span className={`doc-rev-kind ${revision.kind}`}>{revision.kind}</span> <strong>{revision.author}</strong> <span className="doc-muted">{revision.date.slice(0, 16).replace('T', ' ')}</span></div>
                          <div className="doc-rev-text">{revision.text}</div>
                          <div className="doc-panel-row">
                            <button className="btn ghost small" onClick={() => commit((draft) => acceptRevision(draft, revision.id))}>Accept</button>
                            <button className="btn ghost small" onClick={() => commit((draft) => rejectRevision(draft, revision.id))}>Reject</button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="doc-panel-section">
                  <h4>Comments</h4>
                  <div className="doc-muted">{selectedText ? `Selected: “${selectedText.slice(0, 80)}”` : 'Select text in a paragraph, then write a comment.'}</div>
                  <textarea className="doc-panel-textarea" rows={2} value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} placeholder="New comment" />
                  <button className="btn primary small" onClick={addCommentFromSelection}>Add comment</button>
                  {doc.comments.filter((comment) => !comment.parentId).length === 0 ? <div className="doc-muted">No comments yet.</div> : doc.comments.filter((comment) => !comment.parentId).map((root) => (
                    <div key={root.id} className="doc-comment-card">
                      <div className="doc-comment-meta"><strong>{root.author}</strong> <span className="doc-muted">{root.date.slice(0, 10)}</span>{root.resolved && <span className="doc-resolved">Resolved</span>}</div>
                      <div className="doc-comment-quote">“{root.quote}”</div>
                      <div>{root.text}</div>
                      {doc.comments.filter((comment) => comment.parentId === root.id).map((reply) => (
                        <div key={reply.id} className="doc-comment-reply"><strong>{reply.author}:</strong> {reply.text}</div>
                      ))}
                      <div className="doc-panel-row">
                        <input className="doc-reply-input" value={replyDrafts[root.id] || ''} onChange={(event) => setReplyDrafts((current) => ({ ...current, [root.id]: event.target.value }))} placeholder="Reply" />
                        <button className="btn ghost small" onClick={() => addReply(root.id)}>Reply</button>
                      </div>
                      <div className="doc-panel-row">
                        <button className="btn ghost small" onClick={() => commit((draft) => setCommentResolved(draft, root.id, !root.resolved))}>{root.resolved ? 'Reopen' : 'Resolve'}</button>
                        <button className="btn ghost small" onClick={() => commit((draft) => deleteComment(draft, root.id))}>Delete</button>
                      </div>
                    </div>
                  ))}
                </section>
              </div>
            )}

            {panel === 'insert' && (
              <div className="doc-panel-body">
                <section className="doc-panel-section">
                  <h4>Insert at cursor</h4>
                  <div className="doc-panel-row wrap">
                    <button className="btn ghost small" onClick={() => setDialog('link')}>Hyperlink</button>
                    <button className="btn ghost small" onClick={() => setDialog('bookmark')}>Bookmark</button>
                    <button className="btn ghost small" onClick={() => setDialog('xref')}>Cross-reference</button>
                    <button className="btn ghost small" onClick={() => setDialog('field')}>Field</button>
                    <button className="btn ghost small" onClick={() => setDialog('indexMark')}>Index mark</button>
                    <button className="btn ghost small" onClick={() => setDialog('mergeField')}>Merge field</button>
                    <button className="btn ghost small" onClick={() => insertNoteAtSelection('footnote')}>Footnote</button>
                    <button className="btn ghost small" onClick={() => insertNoteAtSelection('endnote')}>Endnote</button>
                  </div>
                </section>
                <section className="doc-panel-section">
                  <h4>Table of contents & index</h4>
                  <label>Outline levels<input type="number" min={1} max={9} value={tocLevels} onChange={(event) => setTocLevels(event.target.value)} /></label>
                  <div className="doc-panel-row">
                    <button className="btn ghost small" onClick={() => commit((draft) => { const toc = insertToc(draft, activeBlockId || undefined, Math.max(1, Math.min(9, Number(tocLevels) || 3))); setActiveBlockId(toc.id); })}>Insert contents</button>
                    <button className="btn ghost small" onClick={() => commit((draft) => { const index = insertIndex(draft, activeBlockId || undefined); setActiveBlockId(index.id); })}>Insert index</button>
                  </div>
                </section>
                <section className="doc-panel-section">
                  <h4>Footnotes ({doc.footnotes.length})</h4>
                  {doc.footnotes.length === 0 && <div className="doc-muted">No footnotes.</div>}
                  {doc.footnotes.map((note) => (
                    <label key={note.id} className="doc-note-editor">Footnote {noteNumber(doc, 'footnote', note.id)}
                      <textarea rows={2} value={runsPlainText(note.runs, false)} onChange={(event) => {
                        const value = event.target.value;
                        commit((draft) => { const target = draft.footnotes.find((item) => item.id === note.id); if (target) target.runs = value ? [{ type: 'text', text: value }] : []; });
                      }} />
                    </label>
                  ))}
                </section>
                <section className="doc-panel-section">
                  <h4>Endnotes ({doc.endnotes.length})</h4>
                  {doc.endnotes.length === 0 && <div className="doc-muted">No endnotes.</div>}
                  {doc.endnotes.map((note) => (
                    <label key={note.id} className="doc-note-editor">Endnote {noteNumber(doc, 'endnote', note.id)}
                      <textarea rows={2} value={runsPlainText(note.runs, false)} onChange={(event) => {
                        const value = event.target.value;
                        commit((draft) => { const target = draft.endnotes.find((item) => item.id === note.id); if (target) target.runs = value ? [{ type: 'text', text: value }] : []; });
                      }} />
                    </label>
                  ))}
                </section>
                <section className="doc-panel-section">
                  <h4>Bookmarks ({bookmarks.length})</h4>
                  {bookmarks.length === 0 ? <div className="doc-muted">No bookmarks.</div> : <div className="doc-tag-list">{bookmarks.map((name) => <span key={name} className="doc-tag">{name}</span>)}</div>}
                </section>
              </div>
            )}

            {panel === 'styles' && (
              <div className="doc-panel-body">
                <section className="doc-panel-section">
                  <h4>Apply paragraph style</h4>
                  <select value={activeParagraph?.style || 'Normal'} onChange={(event) => applyStyleToActive(event.target.value)}>
                    {doc.styles.filter((style) => style.type === 'paragraph').map((style) => <option key={style.id} value={style.id}>{style.name}</option>)}
                  </select>
                  <ul className="doc-style-list">
                    {doc.styles.filter((style) => style.type === 'paragraph').map((style) => (
                      <li key={style.id}>
                        <span><strong>{style.name}</strong>{style.isDefault ? ' · default' : ''}{style.outlineLevel !== undefined ? ` · outline ${style.outlineLevel + 1}` : ''}</span>
                        <span className="doc-panel-row">
                          <button className="btn ghost small" onClick={() => applyStyleToActive(style.id)}>Apply</button>
                          {!style.isDefault && <button className="btn ghost small" onClick={() => commit((draft) => deleteStyle(draft, style.id))}>Delete</button>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="doc-panel-section">
                  <h4>New paragraph style</h4>
                  <label>Name<input value={newStyle.name} onChange={(event) => setNewStyle({ ...newStyle, name: event.target.value })} placeholder="e.g. Callout" /></label>
                  <label>Based on<select value={newStyle.basedOn} onChange={(event) => setNewStyle({ ...newStyle, basedOn: event.target.value })}>{doc.styles.filter((style) => style.type === 'paragraph').map((style) => <option key={style.id} value={style.id}>{style.name}</option>)}</select></label>
                  <div className="doc-panel-row">
                    <label className="doc-check"><input type="checkbox" checked={newStyle.bold} onChange={(event) => setNewStyle({ ...newStyle, bold: event.target.checked })} /> Bold</label>
                    <label className="doc-check"><input type="checkbox" checked={newStyle.italic} onChange={(event) => setNewStyle({ ...newStyle, italic: event.target.checked })} /> Italic</label>
                  </div>
                  <div className="doc-panel-row">
                    <label>Size (pt)<input type="number" min={6} max={96} value={newStyle.sizePt} onChange={(event) => setNewStyle({ ...newStyle, sizePt: event.target.value })} /></label>
                    <label>Colour<input type="color" value={newStyle.color} onChange={(event) => setNewStyle({ ...newStyle, color: event.target.value })} /></label>
                    <label>Align<select value={newStyle.alignment} onChange={(event) => setNewStyle({ ...newStyle, alignment: event.target.value })}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option><option value="justify">Justify</option></select></label>
                  </div>
                  <button className="btn primary small" onClick={() => {
                    const name = newStyle.name.trim();
                    if (!name) { notify('info', 'Style name required', 'Enter a name for the new style.'); return; }
                    commit((draft) => {
                      const style = addStyle(draft, {
                        name,
                        type: 'paragraph',
                        basedOn: newStyle.basedOn,
                        alignment: newStyle.alignment as Alignment,
                        marks: {
                          bold: newStyle.bold || undefined,
                          italic: newStyle.italic || undefined,
                          sizePt: Number(newStyle.sizePt) || undefined,
                          color: hexFromInput(newStyle.color),
                        },
                      });
                      if (activeParagraph) applyParagraphStyle(draft, activeParagraph.id, style.id);
                    });
                    setNewStyle({ ...newStyle, name: '' });
                  }}>Create style</button>
                </section>
              </div>
            )}

            {panel === 'layout' && (
              <div className="doc-panel-body">
                <section className="doc-panel-section">
                  <h4>Document</h4>
                  <label>Title<input value={doc.title} onChange={(event) => commit((draft) => { draft.title = event.target.value; })} /></label>
                  <label>Author<input value={doc.author} onChange={(event) => commit((draft) => { draft.author = event.target.value; })} /></label>
                </section>
                <section className="doc-panel-section">
                  <h4>Page</h4>
                  <div className="doc-panel-row">
                    <label>Size<select value={layout.pageSize} onChange={(event) => {
                      const size = event.target.value as HiDocument['layout']['pageSize'];
                      commit((draft) => {
                        draft.layout.pageSize = size;
                        if (size !== 'Custom') {
                          draft.layout.pageWidthMm = PAGE_SIZES[size].width;
                          draft.layout.pageHeightMm = PAGE_SIZES[size].height;
                        }
                      });
                    }}>
                      {['A4', 'A3', 'Letter', 'Legal', 'Custom'].map((size) => <option key={size} value={size}>{size}</option>)}
                    </select></label>
                    <label>Orientation<select value={layout.orientation} onChange={(event) => commit((draft) => { draft.layout.orientation = event.target.value as 'portrait' | 'landscape'; })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
                  </div>
                  <div className="doc-panel-row">
                    <label>Columns<input type="number" min={1} max={6} value={layout.columns} onChange={(event) => commit((draft) => { draft.layout.columns = Math.max(1, Math.min(6, Number(event.target.value) || 1)); })} /></label>
                    <label>Column gap (mm)<input type="number" min={0} value={layout.columnGutterMm} onChange={(event) => commit((draft) => { draft.layout.columnGutterMm = Math.max(0, Number(event.target.value) || 0); })} /></label>
                  </div>
                  <div className="doc-margins-grid">
                    {(['top', 'bottom', 'left', 'right', 'gutter'] as const).map((side) => (
                      <label key={side}>{side[0].toUpperCase() + side.slice(1)} (mm)<input type="number" min={0} value={layout.margins[side]} onChange={(event) => commit((draft) => { draft.layout.margins[side] = Math.max(0, Number(event.target.value) || 0); })} /></label>
                    ))}
                  </div>
                  <div className="doc-panel-row">
                    <label>Vertical alignment<select value={layout.verticalAlign} onChange={(event) => commit((draft) => { draft.layout.verticalAlign = event.target.value as HiDocument['layout']['verticalAlign']; })}><option value="top">Top</option><option value="center">Centre</option><option value="bottom">Bottom</option><option value="both">Both</option></select></label>
                  </div>
                  <label className="doc-check"><input type="checkbox" checked={layout.differentFirstPage} onChange={(event) => commit((draft) => { draft.layout.differentFirstPage = event.target.checked; })} /> Different first page</label>
                  <label>Page border
                    <select value={layout.pageBorder?.style || 'none'} onChange={(event) => commit((draft) => { draft.layout.pageBorder = event.target.value === 'none' ? undefined : { style: event.target.value as 'single' | 'double', color: draft.layout.pageBorder?.color || '444444', widthPt: draft.layout.pageBorder?.widthPt || 1 }; })}>
                      <option value="none">None</option>
                      <option value="single">Single</option>
                      <option value="double">Double</option>
                    </select>
                  </label>
                  {layout.pageBorder && (
                    <div className="doc-panel-row">
                      <label>Colour<input type="color" value={inputFromHex(layout.pageBorder.color)} onChange={(event) => commit((draft) => { if (draft.layout.pageBorder) draft.layout.pageBorder.color = hexFromInput(event.target.value); })} /></label>
                      <label>Width (pt)<input type="number" step={0.25} min={0.25} value={layout.pageBorder.widthPt} onChange={(event) => commit((draft) => { if (draft.layout.pageBorder) draft.layout.pageBorder.widthPt = Math.max(0.25, Number(event.target.value) || 1); })} /></label>
                    </div>
                  )}
                </section>
                <section className="doc-panel-section">
                  <h4>Headers & footers</h4>
                  <label>Header<input value={layout.header} onChange={(event) => commit((draft) => { draft.layout.header = event.target.value; })} placeholder="Use {page} and {pages}" /></label>
                  <label>Footer<input value={layout.footer} onChange={(event) => commit((draft) => { draft.layout.footer = event.target.value; })} placeholder="Page {page} of {pages}" /></label>
                  <label>First-page header<input value={layout.firstPageHeader} onChange={(event) => commit((draft) => { draft.layout.firstPageHeader = event.target.value; })} /></label>
                  <label>First-page footer<input value={layout.firstPageFooter} onChange={(event) => commit((draft) => { draft.layout.firstPageFooter = event.target.value; })} /></label>
                  <label className="doc-check"><input type="checkbox" checked={layout.differentOddEven} onChange={(event) => commit((draft) => { draft.layout.differentOddEven = event.target.checked; })} /> Different odd and even pages</label>
                  {layout.differentOddEven && (
                    <>
                      <label>Even-page header<input value={layout.evenHeader} onChange={(event) => commit((draft) => { draft.layout.evenHeader = event.target.value; })} /></label>
                      <label>Even-page footer<input value={layout.evenFooter} onChange={(event) => commit((draft) => { draft.layout.evenFooter = event.target.value; })} /></label>
                    </>
                  )}
                </section>
              </div>
            )}

            {panel === 'tools' && (
              <div className="doc-panel-body">
                <section className="doc-panel-section">
                  <h4>Word count</h4>
                  {stats && (
                    <div className="doc-stats-grid">
                      <div><strong>{stats.words}</strong><span>Words</span></div>
                      <div><strong>{stats.characters}</strong><span>Characters</span></div>
                      <div><strong>{stats.paragraphs}</strong><span>Paragraphs</span></div>
                      <div><strong>{stats.pages}</strong><span>Estimated pages</span></div>
                    </div>
                  )}
                </section>
                <section className="doc-panel-section">
                  <h4>Spelling & grammar ({spellingIssues.length})</h4>
                  <div className="doc-muted">Built-in HI dictionary and basic grammar rules. {customWords.length > 0 ? `${customWords.length} ignored word(s).` : ''}</div>
                  {spellingIssues.length === 0 && <div className="doc-muted">No issues found in paragraphs.</div>}
                  <ul className="doc-issue-list">
                    {spellingIssues.slice(0, 40).map((issue, index) => (
                      <li key={`${issue.blockId}-${issue.start}-${index}`}>
                        <div><span className={`doc-rev-kind ${issue.kind}`}>{issue.kind}</span> {issue.message}</div>
                        <div className="doc-panel-row wrap">
                          {issue.suggestions.slice(0, 5).map((suggestion) => (
                            <button key={suggestion} className="btn ghost small" onClick={() => replaceSpellingIssue(issue.blockId, issue.start, issue.end, suggestion)}>{suggestion}</button>
                          ))}
                          {issue.kind === 'spelling' && (
                            <button className="btn ghost small" onClick={() => { const word = issue.word.toLowerCase(); if (!customWords.includes(word)) setCustomWords([...customWords, word]); }}>Ignore</button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="doc-panel-section">
                  <h4>Autocorrect</h4>
                  <label className="doc-check"><input type="checkbox" checked={doc.settings.autocorrect.smartQuotes} onChange={(event) => commit((draft) => { draft.settings.autocorrect.smartQuotes = event.target.checked; })} /> Smart quotes</label>
                  <label className="doc-check"><input type="checkbox" checked={doc.settings.autocorrect.emDash} onChange={(event) => commit((draft) => { draft.settings.autocorrect.emDash = event.target.checked; })} /> Em dashes</label>
                  <label className="doc-check"><input type="checkbox" checked={doc.settings.autocorrect.capitalizeSentences} onChange={(event) => commit((draft) => { draft.settings.autocorrect.capitalizeSentences = event.target.checked; })} /> Capitalise sentences</label>
                  <label className="doc-check"><input type="checkbox" checked={doc.settings.autocorrect.fixTwoInitialCapitals} onChange={(event) => commit((draft) => { draft.settings.autocorrect.fixTwoInitialCapitals = event.target.checked; })} /> Fix two initial capitals</label>
                  <button className="btn ghost small" onClick={applyAutocorrect}>Apply autocorrect to active paragraph</button>
                </section>
                <section className="doc-panel-section">
                  <h4>Thesaurus</h4>
                  <label>Word<input value={thesaurusWord} onChange={(event) => setThesaurusWord(event.target.value)} placeholder="e.g. improve" /></label>
                  {synonyms.length === 0 ? <div className="doc-muted">No synonyms for this word in the built-in thesaurus.</div> : (
                    <div className="doc-panel-row wrap">
                      {synonyms.map((word) => <button key={word} className="btn ghost small" onClick={() => replaceSelectionWith(word)}>{word}</button>)}
                    </div>
                  )}
                </section>
                <section className="doc-panel-section">
                  <h4>Mail merge</h4>
                  <div className="doc-muted">Fields in document: {(() => { const fields = new Set<string>(); for (const block of doc.blocks) { const text = block.type === 'paragraph' ? runsPlainText(block.runs, false) : block.type === 'table' ? block.rows.flatMap((row) => row.cells.map((cell) => cellText(cell, false))).join(' ') : ''; for (const match of text.matchAll(/\{\{\s*([A-Za-z0-9_. -]+?)\s*\}\}/g)) fields.add(match[1]); } return fields.size ? [...fields].join(', ') : 'none'; })()}</div>
                  <div className="doc-panel-row">
                    <input value={mergeFieldName} onChange={(event) => setMergeFieldName(event.target.value)} placeholder="Field name, e.g. Name" />
                    <button className="btn ghost small" onClick={() => { if (!mergeFieldName.trim()) return; commit((draft) => { const target = targetParagraph(draft, activeBlockId); const offset = visibleToFull(target.runs, visibleText(target).length); insertMergeField(draft, target.id, offset, mergeFieldName); }); setMergeFieldName(''); }}>Insert field</button>
                  </div>
                  <label>CSV data source<textarea rows={4} value={mergeCsv} onChange={(event) => setMergeCsv(event.target.value)} placeholder="Name,Company&#10;Ada Lovelace,Analytical Engines&#10;Alan Turing,Bletchley Park" /></label>
                  <div className="doc-panel-row">
                    <button className="btn ghost small" onClick={() => csvInputRef.current?.click()}>Load CSV file</button>
                    <button className="btn primary small" onClick={() => void runMailMerge()} disabled={!mergeCsv.trim()}>Generate merged documents</button>
                  </div>
                </section>
              </div>
            )}
          </aside>
        )}
      </div>

      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={handleImageFile} />
      <input ref={csvInputRef} type="file" accept=".csv,text/csv" hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => setMergeCsv(String(reader.result || ''));
        reader.readAsText(file);
      }} />

      {dialog && (
        <InsertDialog
          kind={dialog}
          fields={{ blockId: activeParagraph?.id || null, offset: selection.blockId === activeParagraph?.id ? selection.end : activeParagraph ? visibleText(activeParagraph).length : 0 }}
          xrefTargets={xrefTargets}
          bookmarks={bookmarks}
          onCancel={() => setDialog(null)}
          onSubmit={handleDialogSubmit}
        />
      )}

      <div className="editor-status">
        <span>{stats?.words ?? 0} words</span>
        <span>{stats?.characters ?? 0} characters</span>
        <span>{stats?.pages ?? 1} page{stats?.pages === 1 ? '' : 's'}</span>
        <span>{format.toUpperCase()} · HI Office document model</span>
        {stats && <span>Word count includes tables; grammar and thesaurus are basic built-in rules.</span>}
      </div>
    </div>
  );
}
