import React, { useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { slidesDocumentSpec, slidesToText } from '../../core/slidesDocument';
import { slidesToPptx } from '../../core/pptxWriter';
import { readPptx } from '../../core/pptxReader';

/** Hi Slides on the real project document: ordered slides, autosave, undo/redo, outline export. */
export const HiSlidesProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(slidesDocumentSpec);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [slideTitle, setSlideTitle] = useState<string | null>(null);
  const [slideBody, setSlideBody] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Slides</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to edit a real, saved deck.
          </p>
        </div>
      </div>
    );
  }

  const slides = doc.state.slides;
  const active = slides.find((slide) => slide.id === selectedId) ?? slides[0];

  const selectSlide = (id: string) => {
    setSelectedId(id);
    setSlideTitle(null);
    setSlideBody(null);
  };

  const exportOutline = () => {
    const blob = new Blob([slidesToText(doc.state)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'deck'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportPptx = () => {
    const bytes = slidesToPptx(doc.state);
    const blob = new Blob([bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'deck'}.pptx`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importPptx = async (file: File) => {
    try {
      const imported = readPptx(new Uint8Array(await file.arrayBuffer()));
      const notes: string[] = [];
      if (imported.report.tables > 0) notes.push(`${imported.report.tables} table(s) skipped`);
      if (imported.report.images > 0) notes.push(`${imported.report.images} picture(s) skipped`);
      await doc.execute('slides.replaceDeck', {
        slides: imported.state.slides,
        title: imported.state.title,
      });
      setSelectedId(imported.state.slides[0]?.id ?? null);
      setImportNote(
        `Imported ${imported.report.slides} slide(s)` + (notes.length ? ` — ${notes.join(', ')}` : ''),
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
            title="Rename deck"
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
                await doc.execute('slides.rename', { title: titleDraft });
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
          onClick={exportOutline}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export outline
        </button>
        <button
          type="button"
          onClick={exportPptx}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export PPTX
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Import PPTX
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importPptx(file);
          }}
        />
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

      <div className="flex-1 flex min-h-0">
        <aside className="w-48 shrink-0 border-r border-[#c9d5e6] dark:border-[#1b2a47] overflow-auto p-2 space-y-1">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => selectSlide(slide.id)}
              className={`w-full text-left px-2 py-1.5 border text-xs truncate ${
                active.id === slide.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
            >
              <span className="opacity-50 mr-1">{index + 1}</span>
              {slide.title || '(untitled)'}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              void doc.execute('slides.addSlide', {
                id: `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                afterSlideId: active.id,
              })
            }
            className="w-full px-2 py-1.5 border border-dashed border-[#c9d5e6] dark:border-[#1b2a47] text-xs"
          >
            + Add slide
          </button>
        </aside>

        <div className="flex-1 min-w-0 p-6 overflow-auto">
          <div className="max-w-2xl mx-auto space-y-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={slides.findIndex((slide) => slide.id === active.id) === 0}
                onClick={() => void doc.execute('slides.moveSlide', { slideId: active.id, direction: 'up' })}
                className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
              >
                Move up
              </button>
              <button
                type="button"
                disabled={slides.findIndex((slide) => slide.id === active.id) === slides.length - 1}
                onClick={() => void doc.execute('slides.moveSlide', { slideId: active.id, direction: 'down' })}
                className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
              >
                Move down
              </button>
              <button
                type="button"
                disabled={slides.length <= 1}
                onClick={() => void doc.execute('slides.removeSlide', { slideId: active.id })}
                className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40 hover:border-red-500"
              >
                Remove slide
              </button>
            </div>

            <input
              value={slideTitle ?? active.title}
              onChange={(event) => setSlideTitle(event.target.value)}
              onBlur={async () => {
                if (slideTitle !== null && slideTitle !== active.title) {
                  await doc.execute('slides.setSlideTitle', { slideId: active.id, title: slideTitle });
                }
                setSlideTitle(null);
              }}
              placeholder="Slide title"
              className="w-full px-3 py-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-2xl font-bold"
            />
            <textarea
              value={slideBody ?? active.body}
              onChange={(event) => setSlideBody(event.target.value)}
              onBlur={async () => {
                if (slideBody !== null && slideBody !== active.body) {
                  await doc.execute('slides.setSlideBody', { slideId: active.id, body: slideBody });
                }
                setSlideBody(null);
              }}
              rows={10}
              placeholder="Slide body"
              className="w-full px-3 py-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
