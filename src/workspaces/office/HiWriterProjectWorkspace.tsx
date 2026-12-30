import React, { useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { writerToDocx } from '../../core/docxWriter';
import { readDocx } from '../../core/docxReader';
import {
  WRITER_BLOCK_STYLES,
  writerDocumentSpec,
  writerToMarkdown,
  type WriterBlockStyle,
} from '../../core/writerDocument';

const STYLE_CLASS: Record<WriterBlockStyle, string> = {
  title: 'text-3xl font-extrabold',
  subtitle: 'text-xl font-semibold opacity-80',
  h1: 'text-2xl font-bold',
  h2: 'text-xl font-bold',
  h3: 'text-lg font-semibold',
  normal: 'text-sm',
  quote: 'text-sm italic border-l-2 border-[#1d4ed8] dark:border-[#38bdf8] pl-3 opacity-80',
};

/** Hi Writer on the real project document: blocks, styles, autosave, undo/redo, Markdown export. */
export const HiWriterProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(writerDocumentSpec);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [cellDrafts, setCellDrafts] = useState<Record<string, string>>({});
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const markdown = useMemo(() => (doc ? writerToMarkdown(doc.state) : ''), [doc]);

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

  const importDocx = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const imported = readDocx(bytes);
      const reports: string[] = [];
      if (imported.report.tables > 0) reports.push(`${imported.report.tables} table(s)`);
      if (imported.report.images > 0) reports.push(`${imported.report.images} image(s) skipped`);
      if (imported.report.revisions > 0) reports.push('tracked changes read as current text');
      await doc.execute('writer.replaceDocument', {
        blocks: imported.state.blocks,
        title: imported.state.title,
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
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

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

      <div className="flex-1 overflow-auto px-4 py-6">
        <div className="max-w-3xl mx-auto space-y-3">
          {doc.state.blocks.map((block) => (
            <div key={block.id} className="group relative">
              {block.table ? (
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
        </div>
      </div>
    </div>
  );
};
