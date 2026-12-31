import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  slidesDocumentSpec,
  slidesToText,
  type SlideShape,
  type SlideShapeKind,
} from '../../core/slidesDocument';
import {
  SLIDE_LAYOUTS,
  SLIDE_LAYOUT_LABELS,
  slideLayoutOf,
  slideToSvg,
} from '../../core/slidesRender';
import { slidesToPptx } from '../../core/pptxWriter';
import { readPptx } from '../../core/pptxReader';
import { slidesToPdf } from '../../core/slidesPdf';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';

const SHAPE_KIND_LABELS: Record<SlideShapeKind, string> = {
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  text: 'Text',
};

function nextShapeId(shapes: readonly SlideShape[]): string {
  const used = new Set(shapes.map((shape) => shape.id));
  let index = 1;
  while (used.has(`shape-${index}`)) index += 1;
  return `shape-${index}`;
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

interface ShapeCardProps {
  shape: SlideShape;
  onUpdate: (patch: Partial<Omit<SlideShape, 'id'>>) => Promise<void>;
  onRemove: () => Promise<void>;
}

const ShapeCard: React.FC<ShapeCardProps> = ({ shape, onUpdate, onRemove }) => {
  const [kind, setKind] = useState<SlideShapeKind>(shape.kind);
  const [x, setX] = useState(String(shape.x));
  const [y, setY] = useState(String(shape.y));
  const [w, setW] = useState(String(shape.w));
  const [h, setH] = useState(String(shape.h));
  const [fill, setFill] = useState(shape.fill);
  const [text, setText] = useState(shape.text);

  // Keep the editor in step with undo/redo, which replaces the shape object.
  useEffect(() => {
    setKind(shape.kind);
    setX(String(shape.x));
    setY(String(shape.y));
    setW(String(shape.w));
    setH(String(shape.h));
    setFill(shape.fill);
    setText(shape.text);
  }, [shape.id, shape.kind, shape.x, shape.y, shape.w, shape.h, shape.fill, shape.text]);

  const num = (value: string) => Number(value);
  const frameValid = [x, y, w, h].every((value) => value.trim() !== '' && Number.isFinite(Number(value)));

  return (
    <div className="border border-[#c9d5e6] dark:border-[#1b2a47] p-2 space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide opacity-60">
          {SHAPE_KIND_LABELS[shape.kind]}
        </span>
        <span className="ml-auto text-[10px] opacity-40 font-mono">{shape.id}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="text-[10px] uppercase tracking-wide opacity-60">
          Kind
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as SlideShapeKind)}
            className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
          >
            {(Object.keys(SHAPE_KIND_LABELS) as SlideShapeKind[]).map((item) => (
              <option key={item} value={item}>
                {SHAPE_KIND_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[10px] uppercase tracking-wide opacity-60">
          Color
          <input
            type="color"
            value={fill}
            onChange={(event) => setFill(event.target.value)}
            aria-label="Shape color"
            className="mt-0.5 w-full h-7 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
          />
        </label>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {(
          [
            ['X', x, setX],
            ['Y', y, setY],
            ['W', w, setW],
            ['H', h, setH],
          ] as const
        ).map(([label, value, setter]) => (
          <label key={label} className="text-[10px] uppercase tracking-wide opacity-60">
            {label}%
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={value}
              onChange={(event) => setter(event.target.value)}
              className="mt-0.5 w-full px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal font-mono"
            />
          </label>
        ))}
      </div>
      <label className="block text-[10px] uppercase tracking-wide opacity-60">
        Text
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={kind === 'text' ? 'Text content' : 'Optional label'}
          className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
        />
      </label>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!frameValid}
          onClick={() =>
            void onUpdate({ kind, x: num(x), y: num(y), w: num(w), h: num(h), fill, text })
          }
          className="flex-1 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs disabled:opacity-40"
        >
          Update shape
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
 * Hi Slides on the real project document: ordered slides, autosave, undo/redo,
 * outline export and PPTX import/export. Slides carry a layout, a background
 * color and positioned shapes; the preview is rendered by HI's own SVG code.
 */
export const HiSlidesProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(slidesDocumentSpec);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [slideTitle, setSlideTitle] = useState<string | null>(null);
  const [slideBody, setSlideBody] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [shapeKind, setShapeKind] = useState<SlideShapeKind>('rect');
  const [shapeColor, setShapeColor] = useState('#1d4ed8');
  const [shapeX, setShapeX] = useState('10');
  const [shapeY, setShapeY] = useState('35');
  const [shapeW, setShapeW] = useState('30');
  const [shapeH, setShapeH] = useState('20');
  const [shapeText, setShapeText] = useState('');
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [presenting, setPresenting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ shape: SlideShape; startX: number; startY: number; rect: DOMRect } | null>(null);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });

  const slides = doc?.state.slides ?? [];
  const active = slides.find((slide) => slide.id === selectedId) ?? slides[0];
  const previewSvg = useMemo(() => (active ? slideToSvg(active) : null), [active]);
  const activeIndex = slides.findIndex((slide) => slide.id === active?.id);

  const ghost = useGhostSketch({
    workspace: 'slides',
    prompt: `Continue the current slide with one short title and 1-3 concise bullets. Current title: ${active?.title ?? ''}.`,
    context: {
      title: active?.title ?? '',
      body: active?.body ?? '',
      slideNumber: activeIndex + 1,
      slideCount: slides.length,
    },
    enabled: !!doc && !!active,
    onAccept: async (suggestion) => {
      if (!doc || !active || suggestion.workspace !== 'slides') return;
      const bullets = Array.isArray(suggestion.data.bullets)
        ? suggestion.data.bullets.filter((item): item is string => typeof item === 'string')
        : [];
      if (bullets.length === 0) return;
      const body = [active.body, ...bullets.map((item) => `• ${item}`)].filter(Boolean).join('\n');
      await doc.execute('slides.setSlideBody', { slideId: active.id, body });
      setSlideBody(null);
    },
  });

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

  const beginShapeDrag = (event: React.PointerEvent<HTMLDivElement>, shape: SlideShape) => {
    if (!stageRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedShapeId(shape.id);
    dragOffsetRef.current = { dx: 0, dy: 0 };
    dragRef.current = {
      shape,
      startX: event.clientX,
      startY: event.clientY,
      rect: stageRef.current.getBoundingClientRect(),
    };
    setDragPreview({ id: shape.id, dx: 0, dy: 0 });
  };

  const moveShapeDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100;
    dragOffsetRef.current = { dx, dy };
    setDragPreview({ id: drag.shape.id, dx, dy });
  };

  const endShapeDrag = async () => {
    const drag = dragRef.current;
    if (!drag) return;
    const { dx, dy } = dragOffsetRef.current;
    dragRef.current = null;
    setDragPreview(null);
    if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return;
    await doc.execute('slides.updateShape', {
      slideId: active.id,
      shapeId: drag.shape.id,
      patch: {
        x: Math.max(0, Math.min(100 - drag.shape.w, drag.shape.x + dx)),
        y: Math.max(0, Math.min(100 - drag.shape.h, drag.shape.y + dy)),
      },
    });
  };

  const selectSlide = (id: string) => {
    setSelectedId(id);
    setSlideTitle(null);
    setSlideBody(null);
  };

  const exportOutline = () => {
    downloadFile(`${doc.state.title || 'deck'}.txt`, 'text/plain;charset=utf-8', slidesToText(doc.state));
  };

  const exportPptx = () => {
    const bytes = slidesToPptx(doc.state);
    downloadFile(
      `${doc.state.title || 'deck'}.pptx`,
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      bytes as BlobPart,
    );
  };

  const exportPdf = () => {
    const { bytes } = slidesToPdf(doc.state);
    downloadFile(
      `${doc.state.title || 'deck'}.pdf`,
      'application/pdf',
      bytes as BlobPart,
    );
  };

  const exportSvg = () => {
    if (!previewSvg || !active) return;
    downloadFile(
      `${doc.state.title || 'deck'} - slide ${slides.findIndex((slide) => slide.id === active.id) + 1}.svg`,
      'image/svg+xml;charset=utf-8',
      previewSvg,
    );
  };

  const importPptx = async (file: File) => {
    try {
      const imported = readPptx(new Uint8Array(await file.arrayBuffer()));
      const notes: string[] = [];
      if (imported.report.shapes > 0) notes.push(`${imported.report.shapes} shape(s) imported`);
      if (imported.report.shapesSkipped > 0) notes.push(`${imported.report.shapesSkipped} shape(s) skipped`);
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

  const addShape = async () => {
    if (!active) return;
    const shape: SlideShape = {
      id: nextShapeId(active.shapes ?? []),
      kind: shapeKind,
      x: Number(shapeX),
      y: Number(shapeY),
      w: Number(shapeW),
      h: Number(shapeH),
      fill: shapeColor,
      text: shapeText,
    };
    await doc.execute('slides.addShape', { slideId: active.id, shape });
  };

  const shapeDraftValid = [shapeX, shapeY, shapeW, shapeH].every(
    (value) => value.trim() !== '' && Number.isFinite(Number(value)),
  );
  const shapes = active.shapes ?? [];
  const layout = slideLayoutOf(active);
  const layoutFrames = SLIDE_LAYOUT_LABELS[layout];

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
          onClick={exportSvg}
          disabled={!previewSvg}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Export slide SVG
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
          onClick={exportPdf}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export PDF
        </button>
        <button
          type="button"
          onClick={() => setPresenting(true)}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Present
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
            className="text-[10px] uppercase tracking-[0.1em] underline"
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
              className={`w-full text-left p-1.5 border text-xs ${
                active.id === slide.id
                  ? 'border-[#1d4ed8] dark:border-[#38bdf8]'
                  : 'border-[#c9d5e6] dark:border-[#1b2a47]'
              }`}
              aria-label={`Slide ${index + 1}: ${slide.title || 'untitled'}`}
            >
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(slideToSvg(slide, 240, 135))}`}
                width={240}
                height={135}
                alt=""
                className="mb-1 aspect-video w-full border border-[#dbe4f0] bg-white object-cover dark:border-[#263a5d]"
              />
              <span className="block truncate">
                <span className="mr-1 opacity-50">{index + 1}</span>
                {slide.title || '(untitled)'}
              </span>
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
          <div className="max-w-3xl mx-auto space-y-3">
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

            {previewSvg && (
              <div ref={stageRef} className="relative aspect-video w-full overflow-hidden border border-[#c9d5e6] bg-white dark:border-[#1b2a47]">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`}
                  width={960}
                  height={540}
                  alt={`Slide ${activeIndex + 1} preview: ${active.title || 'untitled'}`}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  draggable={false}
                />
                {(active.shapes ?? []).map((shape) => {
                  const drag = dragPreview?.id === shape.id ? dragPreview : { dx: 0, dy: 0 };
                  const selectedShape = selectedShapeId === shape.id;
                  return (
                    <div
                      key={shape.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Select ${shape.kind} shape: ${shape.text || 'no text'}`}
                      onPointerDown={(event) => beginShapeDrag(event, shape)}
                      onPointerMove={moveShapeDrag}
                      onPointerUp={() => void endShapeDrag()}
                      onPointerCancel={() => void endShapeDrag()}
                      onKeyDown={(event) => {
                        if (event.key === 'Delete' || event.key === 'Backspace') {
                          void doc.execute('slides.removeShape', { slideId: active.id, shapeId: shape.id });
                        }
                      }}
                      style={{
                        left: `${shape.x + drag.dx}%`,
                        top: `${shape.y + drag.dy}%`,
                        width: `${shape.w}%`,
                        height: `${shape.h}%`,
                      }}
                      className={`absolute cursor-move border ${
                        selectedShape ? 'border-[#38bdf8] shadow-[0_0_0_1px_#38bdf8]' : 'border-transparent'
                      } ${shape.kind === 'ellipse' ? 'rounded-full' : ''}`}
                    />
                  );
                })}
              </div>
            )}
            {ghost.suggestion?.workspace === 'slides' && Array.isArray(ghost.suggestion.data.bullets) && (
              <div className="space-y-1 border-l border-dashed border-[var(--hi-navy-accent)]/50 pl-3 text-sm italic text-[var(--hi-text-muted)]">
                {(ghost.suggestion.data.bullets as unknown[])
                  .filter((item): item is string => typeof item === 'string')
                  .map((item, index) => (
                    <div key={`${index}-${item}`}>• {item}</div>
                  ))}
              </div>
            )}
            <div className="flex justify-end">
              <GhostHintBar
                suggestion={ghost.suggestion}
                status={ghost.status}
                isLocal={ghost.isLocal}
                onAccept={() => void ghost.accept()}
                onRefresh={ghost.refresh}
                onDismiss={ghost.dismiss}
              />
            </div>

            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="text-[10px] uppercase tracking-wide opacity-60">
                Layout
                <select
                  value={layout}
                  onChange={(event) =>
                    void doc.execute('slides.setSlideLayout', {
                      slideId: active.id,
                      layout: event.target.value,
                    })
                  }
                  className="mt-0.5 block px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
                >
                  {SLIDE_LAYOUTS.map((item) => (
                    <option key={item} value={item}>
                      {SLIDE_LAYOUT_LABELS[item]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[10px] uppercase tracking-wide opacity-60">
                Background
                <input
                  type="color"
                  value={active.background ?? '#ffffff'}
                  onChange={(event) =>
                    void doc.execute('slides.setSlideBackground', {
                      slideId: active.id,
                      background: event.target.value,
                    })
                  }
                  aria-label="Slide background color"
                  className="mt-0.5 block w-16 h-7 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                />
              </label>
              {active.background && (
                <button
                  type="button"
                  onClick={() =>
                    void doc.execute('slides.setSlideBackground', { slideId: active.id, background: '' })
                  }
                  className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
                >
                  Reset background
                </button>
              )}
              <span className="text-[11px] opacity-60">Layout: {layoutFrames}</span>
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
              aria-label="Slide title"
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
              rows={6}
              placeholder="Slide body"
              aria-label="Slide body"
              className="w-full px-3 py-2 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm"
            />

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide">Shapes</h3>
              <p className="text-[11px] opacity-60">
                Positions and sizes are percent of the slide. A shape placed on the slide stays
                a native shape in PPTX export.
              </p>
              <div className="border border-[#c9d5e6] dark:border-[#1b2a47] p-2 space-y-2">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="text-[10px] uppercase tracking-wide opacity-60">
                    Kind
                    <select
                      value={shapeKind}
                      onChange={(event) => setShapeKind(event.target.value as SlideShapeKind)}
                      className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
                    >
                      {(Object.keys(SHAPE_KIND_LABELS) as SlideShapeKind[]).map((item) => (
                        <option key={item} value={item}>
                          {SHAPE_KIND_LABELS[item]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[10px] uppercase tracking-wide opacity-60">
                    Color
                    <input
                      type="color"
                      value={shapeColor}
                      onChange={(event) => setShapeColor(event.target.value)}
                      aria-label="New shape color"
                      className="mt-0.5 w-full h-7 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['X', shapeX, setShapeX],
                      ['Y', shapeY, setShapeY],
                      ['W', shapeW, setShapeW],
                      ['H', shapeH, setShapeH],
                    ] as const
                  ).map(([label, value, setter]) => (
                    <label key={label} className="text-[10px] uppercase tracking-wide opacity-60">
                      {label}%
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={value}
                        onChange={(event) => setter(event.target.value)}
                        className="mt-0.5 w-full px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal font-mono"
                      />
                    </label>
                  ))}
                </div>
                <label className="block text-[10px] uppercase tracking-wide opacity-60">
                  Text
                  <input
                    value={shapeText}
                    onChange={(event) => setShapeText(event.target.value)}
                    placeholder="Optional label"
                    className="mt-0.5 w-full px-1.5 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs normal-case tracking-normal"
                  />
                </label>
                <button
                  type="button"
                  disabled={!shapeDraftValid}
                  onClick={() => void addShape()}
                  className="px-3 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs font-bold disabled:opacity-40"
                >
                  Add shape
                </button>
              </div>

              {shapes.length === 0 ? (
                <p className="text-xs opacity-60">No shapes on this slide.</p>
              ) : (
                <div className="space-y-2">
                  {shapes.map((shape) => (
                    <ShapeCard
                      key={`${active.id}:${shape.id}`}
                      shape={shape}
                      onUpdate={(patch) =>
                        doc.execute('slides.updateShape', {
                          slideId: active.id,
                          shapeId: shape.id,
                          patch,
                        })
                      }
                      onRemove={() =>
                        doc.execute('slides.removeShape', {
                          slideId: active.id,
                          shapeId: shape.id,
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {presenting && active && previewSvg && (
        <div
          role="dialog"
          aria-label="Presenter preview"
          className="fixed inset-0 z-50 flex flex-col bg-[#0b1220] p-4 text-white"
        >
          <div className="mb-3 flex items-center gap-2 text-xs">
            <span className="font-semibold">Presenter · Slide {activeIndex + 1} of {slides.length}</span>
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => selectSlide(slides[activeIndex - 1].id)}
              className="border border-white/25 px-2 py-1 disabled:opacity-30"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={activeIndex >= slides.length - 1}
              onClick={() => selectSlide(slides[activeIndex + 1].id)}
              className="border border-white/25 px-2 py-1 disabled:opacity-30"
            >
              Next
            </button>
            <button type="button" onClick={() => setPresenting(false)} className="ml-auto border border-white/25 px-2 py-1">
              Exit presenter
            </button>
          </div>
          <div className="flex min-h-0 flex-1 gap-4">
            <div className="flex min-w-0 flex-1 items-center justify-center">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`}
                alt={`Presenting ${active.title || 'untitled'}`}
                className="max-h-full max-w-full border border-white/15 bg-white object-contain"
              />
            </div>
            <aside className="w-64 shrink-0 overflow-auto rounded-sm border border-white/15 bg-white/5 p-3 text-xs leading-relaxed">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/50">Speaker notes</div>
              <div className="whitespace-pre-wrap text-white/80">{active.body || 'No speaker notes on this slide.'}</div>
              <div className="mt-4 text-[10px] text-white/40">Next: {slides[activeIndex + 1]?.title || 'End of deck'}</div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
};
