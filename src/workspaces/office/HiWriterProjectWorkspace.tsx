import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { writerToDocx } from '../../core/docxWriter';
import { writerToPdf } from '../../core/pdfWriter';
import { readDocx } from '../../core/docxReader';
import {
  BUILTIN_DICTIONARY,
  createDictionary,
  findSpellingIssues,
  parseWordList,
} from '../../core/spellcheck';
import { bytesToBase64, imageDimensions } from '../../core/imageData';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';
import { PdfStudioModule } from './PdfStudioModule';
import {
  WRITER_BLOCK_STYLES,
  findWriterMatches,
  writerDocumentSpec,
  writerPageSetup,
  writerToMarkdown,
  type WriterBlockStyle,
  type WriterMatch,
  type WriterOrientation,
  type WriterPageSize,
} from '../../core/writerDocument';

const STYLE_CLASS: Record<WriterBlockStyle, string> = {
  title: 'text-3xl font-extrabold',
  subtitle: 'text-xl font-semibold opacity-80',
  h1: 'text-2xl font-bold',
  h2: 'text-xl font-bold',
  h3: 'text-lg font-semibold',
  normal: 'text-sm',
  quote: 'text-sm italic border-l-2 border-[#1d4ed8] dark:border-[#38bdf8] pl-3 opacity-80',
  bullet: 'text-sm',
  numbered: 'text-sm',
};

/** Hi Writer on the real project document: blocks, styles, autosave, undo/redo, Markdown export. */
export const HiWriterProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(writerDocumentSpec);
  const [mode, setMode] = useState<'document' | 'pdf'>('document');
  const [ribbonTab, setRibbonTab] = useState<'home' | 'insert' | 'layout' | 'review'>('home');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [cellDrafts, setCellDrafts] = useState<Record<string, string>>({});
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [matchIndex, setMatchIndex] = useState(0);
  const [pageOpen, setPageOpen] = useState(false);
  const [headerDraft, setHeaderDraft] = useState<string | null>(null);
  const [footerDraft, setFooterDraft] = useState<string | null>(null);
  const [spellOpen, setSpellOpen] = useState(false);
  const [spellWords, setSpellWords] = useState<string[]>([]);
  const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
  const [spellNote, setSpellNote] = useState<string | null>(null);
  const dictInputRef = useRef<HTMLInputElement>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentBlockId, setCommentBlockId] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const markdown = useMemo(() => (doc ? writerToMarkdown(doc.state) : ''), [doc]);
  const spellDictionary = useMemo(
    () => createDictionary([...BUILTIN_DICTIONARY, ...spellWords, ...ignoredWords]),
    [spellWords, ignoredWords],
  );
  const spellingIssues = useMemo(
    () => (doc && spellOpen ? findSpellingIssues(doc.state, spellDictionary) : []),
    [doc, spellOpen, spellDictionary],
  );
  const outline = useMemo(
    () =>
      (doc?.state.blocks ?? [])
        .filter((block) => block.style === 'title' || block.style === 'h1' || block.style === 'h2')
        .map((block) => ({ id: block.id, level: block.style, label: block.text.trim() || 'Untitled heading' })),
    [doc],
  );
  const stats = useMemo(() => {
    const blocks = doc?.state.blocks ?? [];
    const text = blocks
      .map((block) => (block.table ? block.table.rows.flat().join(' ') : block.text ?? ''))
      .join(' ');
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return { words, chars: text.length, blocks: blocks.length, minutes: Math.max(1, Math.ceil(words / 220)) };
  }, [doc]);

  const ghost = useGhostSketch({
    workspace: 'writer',
    prompt:
      'Continue the current prose for 1-2 sentences, matching the voice and the last visible block. Return the continuation only, not a heading.',
    context: doc
      ? {
          title: doc.state.title,
          blockCount: doc.state.blocks.length,
          last: doc.state.blocks.slice(-3).map((block) => block.text).filter(Boolean),
        }
      : {},
    enabled: mode === 'document' && !!doc,
    onAccept: async (suggestion) => {
      if (!doc || suggestion.workspace !== 'writer') return;
      const text = typeof suggestion.data.text === 'string' ? suggestion.data.text : '';
      if (!text.trim()) return;
      const last = doc.state.blocks[doc.state.blocks.length - 1];
      await doc.execute('writer.addBlock', {
        id: `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        afterId: last?.id,
        style: 'normal',
        text,
      });
    },
  });

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Writer</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to write in a real, saved document.
          </p>
        </div>
      </div>
    );
  }

  const commitBlock = async (blockId: string) => {
    const draft = drafts[blockId];
    const existing = doc.state.blocks.find((block) => block.id === blockId);
    if (draft === undefined || !existing || draft === existing.text) return;
    await doc.execute('writer.setBlockText', { blockId, text: draft });
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[blockId];
      return next;
    });
  };

  const commitCell = async (blockId: string, row: number, column: number, original: string) => {
    const key = `${blockId}:${row}:${column}`;
    const draft = cellDrafts[key];
    if (draft === undefined || draft === original) return;
    await doc.execute('writer.setTableCell', { blockId, row, column, text: draft });
    setCellDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const insertTable = () => {
    const last = doc.state.blocks[doc.state.blocks.length - 1];
    void doc.execute('writer.insertTable', {
      id: `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      afterId: last?.id,
      rows: [
        ['', ''],
        ['', ''],
      ],
    });
  };

  const matches = findWriterMatches(doc.state, query, { matchCase });
  const currentMatch = matches.length > 0 ? matches[matchIndex % matches.length] : null;

  const sourceOfMatch = (match: WriterMatch): string => {
    const block = doc.state.blocks.find((item) => item.id === match.blockId);
    if (!block) return '';
    if (match.row !== undefined && match.column !== undefined) {
      return block.table?.rows[match.row]?.[match.column] ?? '';
    }
    return block.text;
  };

  const replaceCurrent = async () => {
    if (!currentMatch) return;
    const source = sourceOfMatch(currentMatch);
    const updated =
      source.slice(0, currentMatch.start) + replacement + source.slice(currentMatch.end);
    const { blockId, row, column } = currentMatch;
    if (row !== undefined && column !== undefined) {
      await doc.execute('writer.setTableCell', { blockId, row, column, text: updated });
      const key = `${blockId}:${row}:${column}`;
      setCellDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      await doc.execute('writer.setBlockText', { blockId, text: updated });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[blockId];
        return next;
      });
    }
  };

  const replaceEverywhere = async () => {
    if (!query || matches.length === 0) return;
    await doc.execute('writer.replaceAll', { query, replacement, matchCase });
    setDrafts({});
    setCellDrafts({});
  };

  const insertImage = async (file: File) => {
    try {
      if (file.size > 4 * 1024 * 1024) {
        setImportNote('Image not inserted: files above 4 MB are not supported yet');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const size = imageDimensions(bytes);
      if (!size) {
        setImportNote('Image not inserted: only PNG, JPEG and GIF files are supported');
        return;
      }
      const last = doc.state.blocks[doc.state.blocks.length - 1];
      await doc.execute('writer.insertImage', {
        id: `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        afterId: last?.id,
        image: {
          mime: size.mime,
          data: bytesToBase64(bytes),
          alt: file.name,
          widthPx: size.width,
          heightPx: size.height,
        },
      });
      setImportNote(`Inserted image ${file.name} (${size.width}×${size.height})`);
    } catch (error) {
      setImportNote(`Image not inserted: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const exportMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'document'}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportDocx = () => {
    const bytes = writerToDocx(doc.state);
    const blob = new Blob([bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'document'}.docx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const { bytes, report } = writerToPdf(doc.state);
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'document'}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
    const notes: string[] = [`Exported PDF (${report.pages} page${report.pages === 1 ? '' : 's'})`];
    if (report.skippedImages > 0) {
      notes.push(`${report.skippedImages} image(s) were not included in the PDF`);
    }
    if (report.replacedCharacters > 0) {
      notes.push(`${report.replacedCharacters} character(s) outside the PDF font set became '?'`);
    }
    if (report.comments > 0) {
      notes.push(`${report.comments} comment(s) added in a Comments section`);
    }
    setImportNote(notes.join(' — '));
  };

  const importDocx = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const imported = readDocx(bytes);
      const reports: string[] = [];
      if (imported.report.tables > 0) reports.push(`${imported.report.tables} table(s)`);
      if (imported.report.images > 0) reports.push(`${imported.report.images} image(s) skipped`);
      if (imported.report.revisions > 0) reports.push('tracked changes read as current text');
      if ((imported.report.comments ?? 0) > 0) reports.push(`${imported.report.comments} comment(s)`);
      await doc.execute('writer.replaceDocument', {
        blocks: imported.state.blocks,
        title: imported.state.title,
        page: imported.state.page,
        header: imported.state.header ?? '',
        footer: imported.state.footer ?? '',
        comments: imported.state.comments ?? [],
      });
      setImportNote(
        `Imported ${imported.report.paragraphs} paragraph(s)` +
          (reports.length ? ` — ${reports.join(', ')}` : ''),
      );
    } catch (error) {
      setImportNote(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--hi-border)] px-3">
        <button
          type="button"
          onClick={() => setMode('document')}
          aria-pressed={mode === 'document'}
          className={`h-7 border px-2 text-[10px] font-semibold ${mode === 'document' ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-transparent text-[var(--hi-text-muted)]'}`}
        >
          Document
        </button>
        <button
          type="button"
          onClick={() => setMode('pdf')}
          aria-pressed={mode === 'pdf'}
          className={`h-7 border px-2 text-[10px] font-semibold ${mode === 'pdf' ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-transparent text-[var(--hi-text-muted)]'}`}
        >
          PDF Studio
        </button>
      </div>
      {mode === 'pdf' ? (
        <PdfStudioModule />
      ) : (
      <div className="flex-1 flex flex-col min-h-0">
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--hi-border)] px-3 py-1" role="tablist" aria-label="Writer ribbon">
        {(['home', 'insert', 'layout', 'review'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={ribbonTab === tab}
            onClick={() => {
              setRibbonTab(tab);
              if (tab === 'home') { setPageOpen(false); setCommentsOpen(false); setSpellOpen(false); setFindOpen(false); }
              if (tab === 'layout') setPageOpen(true);
              if (tab === 'review') setCommentsOpen(true);
              if (tab === 'insert') imageInputRef.current?.click();
            }}
            className={`px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${ribbonTab === tab ? 'border-b-2 border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'text-[var(--hi-text-muted)]'}`}
          >
            {tab === 'home' ? 'Home' : tab === 'insert' ? 'Insert' : tab === 'layout' ? 'Layout' : 'Review'}
          </button>
        ))}
        <span className="ml-auto text-[10px] text-[var(--hi-text-muted)]">Document · {doc.state.blocks.length} blocks</span>
      </div>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        {titleDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setTitleDraft(doc.state.title)}
            title="Rename document"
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
                await doc.execute('writer.rename', { title: titleDraft });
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
          onClick={exportMarkdown}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export Markdown
        </button>
        <button
          type="button"
          onClick={exportDocx}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export DOCX
        </button>
        <button
          type="button"
          onClick={exportPdf}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Export a text-and-table PDF (images are not embedded yet)"
        >
          Export PDF
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Import DOCX
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importDocx(file);
          }}
        />
        <button
          type="button"
          onClick={insertTable}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Insert a 2×2 table at the end of the document"
        >
          Insert table
        </button>
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Insert a PNG, JPEG or GIF image"
        >
          Insert image
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void insertImage(file);
          }}
        />
        <button
          type="button"
          onClick={() => setFindOpen((open) => !open)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Find and replace (Ctrl+F)"
        >
          Find
        </button>
        <button
          type="button"
          onClick={() => setPageOpen((open) => !open)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Page size, margins, header and footer"
        >
          Page setup
        </button>
        <button
          type="button"
          onClick={() => setSpellOpen((open) => !open)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Check spelling against the built-in word list and a dictionary file"
        >
          Spellcheck
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen((open) => !open)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          title="Review comments attached to blocks"
        >
          Comments{doc.state.comments?.length ? ` (${doc.state.comments.length})` : ''}
        </button>
        <input
          ref={dictInputRef}
          type="file"
          accept=".txt,.dic,text/plain"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            const words = parseWordList(await file.text());
            setSpellWords((previous) => [...new Set([...previous, ...words.map((w) => w.toLowerCase())])]);
            setSpellNote(`Loaded ${words.length} dictionary word(s) from ${file.name}`);
          }}
        />
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      {findOpen && (
        <div
          role="search"
          aria-label="Find and replace"
          className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          <input
            autoFocus
            value={query}
            placeholder="Find"
            aria-label="Find text"
            onChange={(event) => {
              setQuery(event.target.value);
              setMatchIndex(0);
            }}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent w-40"
          />
          <input
            value={replacement}
            placeholder="Replace with"
            aria-label="Replace text"
            onChange={(event) => setReplacement(event.target.value)}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent w-40"
          />
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={matchCase}
              onChange={(event) => {
                setMatchCase(event.target.checked);
                setMatchIndex(0);
              }}
            />
            Match case
          </label>
          <span className="opacity-70" aria-live="polite">
            {query
              ? matches.length > 0
                ? `${(matchIndex % matches.length) + 1} of ${matches.length}`
                : 'No matches'
              : ''}
          </span>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => setMatchIndex((index) => (index + 1) % Math.max(matches.length, 1))}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
          >
            Next
          </button>
          <button
            type="button"
            disabled={!currentMatch}
            onClick={() => void replaceCurrent()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
          >
            Replace
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => void replaceEverywhere()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
          >
            Replace all
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          >
            Close
          </button>
        </div>
      )}

      {pageOpen && (() => {
        const page = writerPageSetup(doc.state);
        return (
          <div
            role="group"
            aria-label="Page setup"
            className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]"
          >
            <label className="flex items-center gap-1">
              Size
              <select
                value={page.size}
                aria-label="Page size"
                onChange={(event) =>
                  void doc.execute('writer.setPageSetup', {
                    size: event.target.value as WriterPageSize,
                  })
                }
                className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
              >
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              Orientation
              <select
                value={page.orientation}
                aria-label="Page orientation"
                onChange={(event) =>
                  void doc.execute('writer.setPageSetup', {
                    orientation: event.target.value as WriterOrientation,
                  })
                }
                className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              Margin (mm)
              <input
                type="number"
                min={5}
                max={50}
                value={page.marginMm}
                aria-label="Page margin in millimetres"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value) && value >= 5 && value <= 50) {
                    void doc.execute('writer.setPageSetup', { marginMm: value });
                  }
                }}
                className="w-16 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
              />
            </label>
            <label className="flex items-center gap-1">
              Header
              <input
                value={headerDraft ?? doc.state.header ?? ''}
                placeholder="Running header"
                aria-label="Header text"
                onChange={(event) => setHeaderDraft(event.target.value)}
                onBlur={async () => {
                  if (headerDraft !== null && headerDraft !== (doc.state.header ?? '')) {
                    await doc.execute('writer.setHeaderFooter', { header: headerDraft });
                  }
                  setHeaderDraft(null);
                }}
                className="w-36 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
              />
            </label>
            <label className="flex items-center gap-1">
              Footer
              <input
                value={footerDraft ?? doc.state.footer ?? ''}
                placeholder="Running footer"
                aria-label="Footer text"
                onChange={(event) => setFooterDraft(event.target.value)}
                onBlur={async () => {
                  if (footerDraft !== null && footerDraft !== (doc.state.footer ?? '')) {
                    await doc.execute('writer.setHeaderFooter', { footer: footerDraft });
                  }
                  setFooterDraft(null);
                }}
                className="w-36 px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
              />
            </label>
            <button
              type="button"
              onClick={() => setPageOpen(false)}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Close
            </button>
          </div>
        );
      })()}

      {spellOpen && (
        <div
          role="group"
          aria-label="Spellcheck"
          className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          <span>
            {spellingIssues.length === 0
              ? 'No spelling issues found'
              : `${spellingIssues.length} possible spelling issue${spellingIssues.length === 1 ? '' : 's'}`}
          </span>
          <button
            type="button"
            onClick={() => dictInputRef.current?.click()}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            title="Load a word list (one word per line) for this session"
          >
            Load dictionary…
          </button>
          <button
            type="button"
            onClick={() => setSpellOpen(false)}
            className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
          >
            Close
          </button>
          {spellNote && <span className="opacity-70">{spellNote}</span>}
          {spellingIssues.length > 0 && (
            <div className="w-full max-h-40 overflow-auto space-y-1">
              {spellingIssues.slice(0, 100).map((issue) => (
                <div key={`${issue.blockId}:${issue.start}:${issue.word}`} className="flex items-center gap-2">
                  <span className="font-semibold">{issue.word}</span>
                  <span className="opacity-70">
                    {issue.suggestions.length > 0 ? issue.suggestions.join(', ') : 'no suggestions'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setIgnoredWords((previous) => [
                        ...new Set([...previous, issue.word.toLowerCase()]),
                      ])
                    }
                    className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                  >
                    Add word
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {commentsOpen && (
        <div
          role="group"
          aria-label="Comments"
          className="space-y-1 px-3 py-1.5 text-xs border-b border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Comment target block"
              value={commentBlockId || doc.state.blocks[0]?.id || ''}
              onChange={(event) => setCommentBlockId(event.target.value)}
              className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent max-w-56"
            >
              {doc.state.blocks.map((block) => (
                <option key={block.id} value={block.id}>
                  {block.table
                    ? `[table] ${block.id}`
                    : block.image
                      ? `[image] ${block.id}`
                      : block.text.slice(0, 36) || `[empty] ${block.id}`}
                </option>
              ))}
            </select>
            <input
              aria-label="Comment text"
              placeholder="Add a comment"
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
              className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent w-48"
            />
            <button
              type="button"
              disabled={!commentDraft.trim()}
              onClick={async () => {
                const blockId = commentBlockId || doc.state.blocks[0]?.id;
                if (!blockId) return;
                await doc.execute('writer.addComment', {
                  id: `comment-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  blockId,
                  text: commentDraft,
                  author: 'Human',
                });
                setCommentDraft('');
              }}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
            >
              Add comment
            </button>
            <button
              type="button"
              onClick={() => setCommentsOpen(false)}
              className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
            >
              Close
            </button>
          </div>
          {(doc.state.comments ?? []).length === 0 ? (
            <p className="opacity-60">No comments yet.</p>
          ) : (
            <ul className="space-y-1 max-h-40 overflow-auto">
              {(doc.state.comments ?? []).map((comment) => {
                const block = doc.state.blocks.find((item) => item.id === comment.blockId);
                return (
                  <li key={comment.id} className="flex items-start gap-2">
                    <span className="opacity-60">
                      {comment.resolved ? '[resolved]' : '[open]'} {comment.author} on "
                      {block?.text ? block.text.slice(0, 24) : comment.blockId}":
                    </span>
                    <span className="flex-1">{comment.text}</span>
                    <button
                      type="button"
                      onClick={() =>
                        void doc.execute('writer.setCommentResolved', {
                          commentId: comment.id,
                          resolved: !comment.resolved,
                        })
                      }
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                    >
                      {comment.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void doc.execute('writer.removeComment', { commentId: comment.id })
                      }
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                    >
                      Delete
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {importNote && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3 py-1 text-[11px] border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-[#eef4fd] dark:bg-[#0c1730]"
        >
          <span>{importNote}</span>
          <button
            type="button"
            onClick={() => setImportNote(null)}
            className="text-[10px] uppercase tracking-[0.08em] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="w-48 shrink-0 overflow-y-auto border-r border-[var(--hi-border)] px-3 py-3" aria-label="Document outline">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Outline</div>
          {outline.length === 0 ? (
            <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">Mark a block as Title, H1 or H2 to build the table of contents.</p>
          ) : (
            <ul className="space-y-1 text-[11px]">
              {outline.map((item) => (
                <li key={item.id} className={item.level === 'title' ? 'font-semibold' : item.level === 'h2' ? 'pl-3 text-[var(--hi-text-muted)]' : 'pl-1.5'}>
                  <a href={`#writer-${item.id}`} className="block truncate hover:underline">{item.label}</a>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 border-t border-[var(--hi-border)] pt-2 text-[10px] text-[var(--hi-text-muted)]">
            <div>{stats.words.toLocaleString()} words</div>
            <div>{stats.chars.toLocaleString()} characters</div>
            <div>{stats.blocks} blocks</div>
            <div>~{stats.minutes} min read at 220 wpm</div>
          </div>
        </aside>
        <div className="flex-1 overflow-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-3">
          {doc.state.blocks.map((block) => (
            <div key={block.id} id={`writer-${block.id}`} className="group relative">
              {block.image ? (
                <figure className="space-y-1">
                  <img
                    src={`data:${block.image.mime};base64,${block.image.data}`}
                    alt={block.image.alt}
                    style={{ maxWidth: '100%', height: 'auto' }}
                    className="border border-[#c9d5e6] dark:border-[#1b2a47]"
                  />
                  <figcaption className="text-[10px] opacity-60">
                    {block.image.alt || 'Image'} — {block.image.widthPx}×{block.image.heightPx}
                  </figcaption>
                </figure>
              ) : block.table ? (
                <div className="space-y-1">
                  <table className="w-full border-collapse text-sm">
                    <tbody>
                      {block.table.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.map((cell, column) => {
                            const key = `${block.id}:${rowIndex}:${column}`;
                            return (
                              <td
                                key={column}
                                className="border border-[#c9d5e6] dark:border-[#1b2a47] p-0 align-top"
                              >
                                <input
                                  value={cellDrafts[key] ?? cell}
                                  onChange={(event) =>
                                    setCellDrafts((prev) => ({
                                      ...prev,
                                      [key]: event.target.value,
                                    }))
                                  }
                                  onBlur={() => void commitCell(block.id, rowIndex, column, cell)}
                                  aria-label={`Cell row ${rowIndex + 1} column ${column + 1}`}
                                  className="w-full bg-transparent px-2 py-1 outline-none"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    <button
                      type="button"
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                      onClick={() => void doc.execute('writer.addTableRow', { blockId: block.id })}
                    >
                      + row
                    </button>
                    <button
                      type="button"
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                      onClick={() => void doc.execute('writer.addTableColumn', { blockId: block.id })}
                    >
                      + column
                    </button>
                    <button
                      type="button"
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                      onClick={() =>
                        void doc.execute('writer.removeTableRow', {
                          blockId: block.id,
                          row: block.table!.rows.length - 1,
                        })
                      }
                    >
                      − row
                    </button>
                    <button
                      type="button"
                      className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                      onClick={() =>
                        void doc.execute('writer.removeTableColumn', {
                          blockId: block.id,
                          column: block.table!.rows[0].length - 1,
                        })
                      }
                    >
                      − column
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <select
                    value={block.style}
                    onChange={(event) =>
                      void doc.execute('writer.setBlockStyle', {
                        blockId: block.id,
                        style: event.target.value as WriterBlockStyle,
                      })
                    }
                    aria-label={`Style for block ${block.id}`}
                    className="mt-1 text-[10px] uppercase tracking-[0.08em] px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent opacity-60 group-hover:opacity-100"
                  >
                    {WRITER_BLOCK_STYLES.map((style) => (
                      <option key={style} value={style}>
                        {style}
                      </option>
                    ))}
                  </select>
                  {(block.style === 'bullet' || block.style === 'numbered') && (
                    <span
                      aria-hidden
                      className="mt-0.5 text-sm opacity-70 select-none w-4 text-right"
                    >
                      {block.style === 'bullet' ? '•' : '1.'}
                    </span>
                  )}
                  <textarea
                    value={drafts[block.id] ?? block.text}
                    onChange={(event) =>
                      setDrafts((prev) => ({ ...prev, [block.id]: event.target.value }))
                    }
                    onBlur={() => void commitBlock(block.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        void commitBlock(block.id);
                      }
                    }}
                    rows={Math.max(1, Math.min(12, (drafts[block.id] ?? block.text).split('\n').length))}
                    className={`flex-1 resize-none bg-transparent outline-none px-1 py-0.5 ${STYLE_CLASS[block.style]}`}
                  />
                </div>
              )}
              <div className="flex gap-1 mt-1 pl-16 text-[10px] opacity-0 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() =>
                    void doc.execute('writer.addBlock', {
                      id: `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                      afterId: block.id,
                    })
                  }
                  className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47]"
                >
                  + block below
                </button>
                <button
                  type="button"
                  onClick={() => void doc.execute('writer.removeBlock', { blockId: block.id })}
                  className="px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                >
                  remove
                </button>
              </div>
            </div>
          ))}
          {ghost.suggestion?.workspace === 'writer' && typeof ghost.suggestion.data.text === 'string' && (
            <div className="ml-16 border-l border-dashed border-[var(--hi-navy-accent)]/50 pl-3 text-sm italic leading-relaxed text-[var(--hi-text-muted)]">
              {ghost.suggestion.data.text}
            </div>
          )}
        </div>
      </div>
      </div>
      {ghost.suggestion || ghost.status === 'thinking' ? (
        <div className="flex shrink-0 justify-end border-t border-[var(--hi-border)] px-4 py-1.5">
          <GhostHintBar
            suggestion={ghost.suggestion}
            status={ghost.status}
            isLocal={ghost.isLocal}
            onAccept={() => void ghost.accept()}
            onRefresh={ghost.refresh}
            onDismiss={ghost.dismiss}
          />
        </div>
      ) : null}
      </div>
      )}
    </div>
  );
};
