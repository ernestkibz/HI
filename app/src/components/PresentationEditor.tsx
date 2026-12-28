import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { base64ToBytes, bytesToBase64, fileBaseName, fileExt } from '../lib/backend';
import {
  SLIDE_LAYOUTS,
  SLIDE_THEMES,
  appendSlide,
  applyDeckTheme,
  createDeck,
  duplicateSlide,
  exportPptx,
  importPptx,
  moveSlide,
  normaliseDeck,
  removeSlide,
  slideInk,
} from '../lib/office-slides';
import type { Slide, SlideDeck } from '../lib/office-slides';
import type { FileEntry } from '../lib/types';
import { EmptyState } from './Common';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((f) => f.path));
  const safeBase = base.trim() || 'Presentation';
  if (!names.has(`${safeBase}.${ext}`)) return `${safeBase}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${safeBase}-${i}.${ext}`)) return `${safeBase}-${i}.${ext}`;
  }
  return `${safeBase}-${Date.now()}.${ext}`;
}

function baseName(path: string | null, fallback = 'Presentation'): string {
  if (!path) return fallback;
  const name = fileBaseName(path);
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).replace(/[\\/:*?"<>|]+/g, '-').trim() || fallback;
}

function mimeFor(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'application/octet-stream';
}

function SlideCanvas({ slide, compact = false }: { slide: Slide; compact?: boolean }) {
  const ink = slideInk(slide.background);
  return (
    <div
      className={`slide-canvas slide-layout-${slide.layout}${slide.image ? ' has-image' : ''}${compact ? ' compact' : ''}`}
      style={{ background: slide.background, color: ink }}
    >
      <span className="slide-canvas-accent" style={{ background: slide.accent }} aria-hidden="true" />
      {slide.image && (
        <img
          className="slide-canvas-image"
          src={slide.image}
          alt={slide.imageCaption || slide.title || 'Slide image'}
        />
      )}
      <div className="slide-canvas-copy">
        <div className="slide-canvas-title">{slide.title || 'Untitled slide'}</div>
        {slide.body && <div className="slide-canvas-body">{slide.body}</div>}
      </div>
      {slide.imageCaption && <div className="slide-canvas-caption">{slide.imageCaption}</div>}
    </div>
  );
}

export function PresentationEditor({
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
  const [deck, setDeckState] = useState<SlideDeck | null>(null);
  const [deckPath, setDeckPath] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const presentRef = useRef<HTMLDivElement>(null);

  const presentations = useMemo(
    () => files.filter((f) => !f.isDir && ['hislides', 'pptx'].includes(fileExt(f.path))).sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  );
  const imageFiles = useMemo(
    () => files.filter((f) => !f.isDir && IMAGE_EXTENSIONS.includes(fileExt(f.path))).sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  );
  const slides = deck?.slides || [];
  const current = slides[selected];

  useEffect(() => {
    let cancelled = false;
    if (!path) {
      setDeckState(null);
      setDeckPath(null);
      setSelected(0);
      setDirty(false);
      setLoading(false);
      return;
    }
    const load = async () => {
      setLoading(true);
      try {
        const ext = fileExt(path);
        let next: SlideDeck;
        if (ext === 'hislides') {
          next = normaliseDeck(JSON.parse(await workspaceStore.readText(workspace, path)));
        } else if (ext === 'pptx') {
          next = await importPptx(base64ToBytes(await workspaceStore.readBinary(workspace, path)));
          next.title = baseName(path, next.title);
        } else {
          throw new Error('This file is not a HI presentation or PPTX deck.');
        }
        if (cancelled) return;
        setDeckState(next);
        setDeckPath(ext === 'hislides' ? path : null);
        setSelected(0);
        setDirty(false);
        if (ext === 'pptx') {
          notify('info', 'PPTX imported', 'Save the deck as .hislides to keep full HI editing data.');
        }
      } catch (err) {
        if (cancelled) return;
        setDeckState(null);
        setDeckPath(null);
        notify('error', 'Could not open presentation', err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [workspace, path, refreshTick, notify]);

  const mutate = useCallback((change: (draft: SlideDeck) => SlideDeck) => {
    setDeckState((draft) => (draft ? change(draft) : draft));
    setDirty(true);
  }, []);

  const patchSlide = useCallback(
    (index: number, patch: Partial<Slide>) => {
      mutate((draft) => ({
        ...draft,
        slides: draft.slides.map((slide, i) => (i === index ? { ...slide, ...patch } : slide)),
      }));
    },
    [mutate],
  );

  const confirmDiscard = () =>
    !dirty || window.confirm('This presentation has unsaved changes. Discard them?');

  const createNew = async () => {
    if (busy || !confirmDiscard()) return;
    setBusy(true);
    try {
      const next = createDeck('Untitled presentation');
      const target = uniqueName(files, 'Presentation', 'hislides');
      await workspaceStore.writeText(workspace, target, JSON.stringify(next, null, 2), false);
      setDeckState(next);
      setDeckPath(target);
      setSelected(0);
      setDirty(false);
      await refreshWorkspaceFiles(workspace);
      onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Presentation created', target);
    } catch (err) {
      notify('error', 'Could not create presentation', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!deck || busy) return;
    setBusy(true);
    try {
      const existing = deckPath && fileExt(deckPath) === 'hislides' ? deckPath : null;
      const target = existing || uniqueName(files, baseName(path, baseNameFromTitle(deck.title)), 'hislides');
      const content = JSON.stringify(deck, null, 2);
      await workspaceStore.writeText(workspace, target, content, Boolean(existing && target === path));
      setDeckPath(target);
      setDirty(false);
      await refreshWorkspaceFiles(workspace);
      onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Presentation saved', target);
    } catch (err) {
      notify('error', 'Could not save presentation', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportPresentation = async () => {
    if (!deck || busy) return;
    setBusy(true);
    try {
      const bytes = await exportPptx(deck);
      const target = uniqueName(files, baseName(deckPath || path, baseNameFromTitle(deck.title)), 'pptx');
      await workspaceStore.writeBinary(workspace, target, bytesToBase64(bytes), false);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'PPTX exported', target);
    } catch (err) {
      notify('error', 'Could not export PPTX', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const importPresentation = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy || !confirmDiscard()) return;
    setBusy(true);
    try {
      const ext = fileExt(file.name);
      let next: SlideDeck;
      if (ext === 'pptx') {
        next = await importPptx(new Uint8Array(await file.arrayBuffer()));
      } else if (ext === 'hislides') {
        next = normaliseDeck(JSON.parse(await file.text()));
      } else {
        throw new Error('Choose a .pptx or .hislides file.');
      }
      const sourceBase = file.name.replace(/\.(pptx|hislides)$/i, '') || 'Imported presentation';
      const target = uniqueName(files, sourceBase, 'hislides');
      next.title = next.title || sourceBase;
      await workspaceStore.writeText(workspace, target, JSON.stringify(next, null, 2), false);
      setDeckState(next);
      setDeckPath(target);
      setSelected(0);
      setDirty(false);
      await refreshWorkspaceFiles(workspace);
      onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Presentation imported', target);
    } catch (err) {
      notify('error', 'Could not import presentation', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const chooseImage = async (imagePath: string) => {
    if (!current) return;
    const index = selected;
    if (!imagePath) {
      patchSlide(index, { image: undefined, imageCaption: undefined });
      return;
    }
    try {
      const ext = fileExt(imagePath);
      const base64 = await workspaceStore.readBinary(workspace, imagePath);
      patchSlide(index, { image: `data:${mimeFor(ext)};base64,${base64}` });
    } catch (err) {
      notify('error', 'Could not load image', err instanceof Error ? err.message : String(err));
    }
  };

  const removeCurrentSlide = () => {
    if (!deck || !current) return;
    if (deck.slides.length <= 1) {
      notify('info', 'At least one slide is required');
      return;
    }
    if (!window.confirm(`Delete slide ${selected + 1}?`)) return;
    mutate((draft) => removeSlide(draft, selected));
    setSelected((index) => Math.min(index, deck.slides.length - 2));
  };

  const openPresent = () => {
    if (!deck) return;
    setPresentIndex(selected);
    setPresenting(true);
  };

  useEffect(() => {
    if (!presenting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPresenting(false);
      } else if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') {
        event.preventDefault();
        setPresentIndex((index) => Math.min(index + 1, slides.length - 1));
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        setPresentIndex((index) => Math.max(index - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    presentRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [presenting, slides.length]);

  if (loading) {
    return (
      <div className="presentation-panel">
        <div className="presentation-empty muted">Loading presentation…</div>
      </div>
    );
  }

  if (!deck || !current) {
    return (
      <div className="presentation-panel">
        <div className="presentation-empty">
          <EmptyState
            icon="slides"
            title="Presentations"
            text="Create an editable HI deck, open a native .hislides presentation, or import PPTX text and notes."
          >
            <div className="presentation-empty-actions">
              <button className="btn primary" onClick={createNew} disabled={busy}>
                <Icon name="plus" size={15} /> New presentation
              </button>
              <button className="btn" onClick={() => fileInput.current?.click()} disabled={busy}>
                <Icon name="upload" size={15} /> Import
              </button>
            </div>
            {presentations.length > 0 && (
              <div className="presentation-recent">
                <div className="presentation-recent-label">In this workspace</div>
                {presentations.slice(0, 8).map((file) => (
                  <button className="presentation-file" key={file.path} onClick={() => onPick(file.path)}>
                    <Icon name={fileExt(file.path) === 'pptx' ? 'upload' : 'slides'} size={15} />
                    <span>{file.path}</span>
                  </button>
                ))}
              </div>
            )}
          </EmptyState>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".pptx,.hislides"
          style={{ display: 'none' }}
          onChange={importPresentation}
        />
      </div>
    );
  }

  return (
    <div className="presentation-panel">
      <div className="presentation-toolbar">
        <div className="presentation-heading">
          <Icon name="slides" size={17} />
          <div>
            <strong>{deck.title || 'Untitled presentation'}</strong>
            <span className="presentation-file-label">
              {deckPath || (path ? `${fileBaseName(path)} (imported)` : 'Not saved')}
              {dirty ? ' · unsaved changes' : ''}
            </span>
          </div>
        </div>
        <div className="presentation-actions">
          <button className="btn ghost small" onClick={createNew} disabled={busy}>
            <Icon name="plus" size={14} /> New
          </button>
          <button className="btn ghost small" onClick={() => fileInput.current?.click()} disabled={busy}>
            <Icon name="upload" size={14} /> Import
          </button>
          <button className="btn ghost small" onClick={save} disabled={busy || !dirty}>
            <Icon name="save" size={14} /> Save
          </button>
          <button className="btn ghost small" onClick={exportPresentation} disabled={busy}>
            <Icon name="download" size={14} /> Export PPTX
          </button>
          <button className="btn primary small" onClick={openPresent}>
            <Icon name="play" size={14} /> Present
          </button>
          {deckPath && (
            <HistoryMenu
              workspace={workspace}
              path={deckPath}
              onRestored={() => setRefreshTick((value) => value + 1)}
            />
          )}
        </div>
      </div>

      <div className="presentation-grid">
        <aside className="presentation-filmstrip" aria-label="Slides">
          <div className="presentation-filmstrip-head">
            <span>{slides.length} slide{slides.length === 1 ? '' : 's'}</span>
            <button
              className="icon-button"
              title="Add slide"
              aria-label="Add slide"
              onClick={() => {
                const nextIndex = slides.length;
                mutate((draft) => appendSlide(draft, 'title-body'));
                setSelected(nextIndex);
              }}
            >
              <Icon name="plus" size={15} />
            </button>
          </div>
          <div className="presentation-slide-list">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                className={`slide-thumb${index === selected ? ' active' : ''}`}
                style={{ background: slide.background, color: slideInk(slide.background) }}
                onClick={() => setSelected(index)}
                aria-current={index === selected ? 'true' : undefined}
              >
                <span className="slide-thumb-number">{index + 1}</span>
                <span className="slide-thumb-title">{slide.title || 'Untitled slide'}</span>
                <span className="slide-thumb-accent" style={{ background: slide.accent }} />
              </button>
            ))}
          </div>
        </aside>

        <section className="presentation-stage-column" aria-label="Slide canvas">
          <div className="presentation-stage">
            <SlideCanvas slide={current} />
          </div>
          <div className="presentation-stage-actions">
            <button
              className="btn ghost small"
              onClick={() => {
                if (selected <= 0) return;
                if (moveSlide(deck, selected, -1) === deck) return;
                mutate((draft) => moveSlide(draft, selected, -1));
                setSelected(selected - 1);
              }}
              disabled={selected <= 0}
            >
              Move earlier
            </button>
            <button
              className="btn ghost small"
              onClick={() => {
                if (selected >= slides.length - 1) return;
                mutate((draft) => moveSlide(draft, selected, 1));
                setSelected(selected + 1);
              }}
              disabled={selected >= slides.length - 1}
            >
              Move later
            </button>
            <button
              className="btn ghost small"
              onClick={() => {
                mutate((draft) => duplicateSlide(draft, selected));
                setSelected(selected + 1);
              }}
            >
              Duplicate
            </button>
            <button className="btn ghost small danger" onClick={removeCurrentSlide}>
              <Icon name="trash" size={14} /> Delete
            </button>
          </div>
          <div className="presentation-tip">
            Use <kbd>Present</kbd> for a full-screen slideshow. Arrow keys move between slides; Esc exits.
          </div>
        </section>

        <aside className="presentation-inspector" aria-label="Presentation inspector">
          <div className="presentation-inspector-section">
            <label className="field-label" htmlFor="presentation-title">Deck title</label>
            <input
              id="presentation-title"
              className="text-input"
              value={deck.title}
              onChange={(event) => {
                setDeckState({ ...deck, title: event.target.value });
                setDirty(true);
              }}
            />
            <label className="field-label" htmlFor="presentation-theme">Theme</label>
            <select
              id="presentation-theme"
              value={deck.theme}
              onChange={(event) => {
                mutate((draft) => applyDeckTheme(draft, event.target.value as SlideDeck['theme']));
              }}
            >
              {Object.entries(SLIDE_THEMES).map(([id, theme]) => (
                <option key={id} value={id}>{theme.label}</option>
              ))}
            </select>
          </div>

          <div className="presentation-inspector-section">
            <div className="presentation-inspector-title">Slide {selected + 1}</div>
            <label className="field-label" htmlFor="presentation-layout">Layout</label>
            <select
              id="presentation-layout"
              value={current.layout}
              onChange={(event) => patchSlide(selected, { layout: event.target.value as Slide['layout'] })}
            >
              {SLIDE_LAYOUTS.map((layout) => (
                <option key={layout.id} value={layout.id}>{layout.label}</option>
              ))}
            </select>
            <label className="field-label" htmlFor="presentation-slide-title">Title</label>
            <input
              id="presentation-slide-title"
              className="text-input"
              value={current.title}
              onChange={(event) => patchSlide(selected, { title: event.target.value })}
            />
            <label className="field-label" htmlFor="presentation-body">Content</label>
            <textarea
              id="presentation-body"
              className="text-area"
              rows={6}
              value={current.body}
              placeholder="One thought per line. Use • for explicit bullets."
              onChange={(event) => patchSlide(selected, { body: event.target.value })}
            />
            <div className="presentation-colours">
              <div>
                <label className="field-label" htmlFor="presentation-bg">Background</label>
                <input
                  id="presentation-bg"
                  type="color"
                  value={current.background || '#fbf8f2'}
                  onChange={(event) => patchSlide(selected, { background: event.target.value })}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="presentation-accent">Accent</label>
                <input
                  id="presentation-accent"
                  type="color"
                  value={current.accent || '#9a6b2f'}
                  onChange={(event) => patchSlide(selected, { accent: event.target.value })}
                />
              </div>
            </div>
            <label className="field-label" htmlFor="presentation-image">Image from workspace</label>
            <select
              id="presentation-image"
              value=""
              onChange={(event) => {
                const chosen = event.target.value;
                event.target.value = '';
                void chooseImage(chosen);
              }}
            >
              <option value="">{current.image ? 'Replace image…' : 'Choose an image…'}</option>
              {imageFiles.map((file) => (
                <option key={file.path} value={file.path}>{file.path}</option>
              ))}
            </select>
            {current.image && (
              <button className="btn ghost small" onClick={() => patchSlide(selected, { image: undefined, imageCaption: undefined })}>
                Remove image
              </button>
            )}
            <label className="field-label" htmlFor="presentation-caption">Image caption</label>
            <input
              id="presentation-caption"
              className="text-input"
              value={current.imageCaption || ''}
              onChange={(event) => patchSlide(selected, { imageCaption: event.target.value })}
            />
            <label className="field-label" htmlFor="presentation-notes">Speaker notes</label>
            <textarea
              id="presentation-notes"
              className="text-area"
              rows={4}
              value={current.notes}
              placeholder="Notes appear in the presenter view."
              onChange={(event) => patchSlide(selected, { notes: event.target.value })}
            />
          </div>
          <div className="presentation-limits">
            HI presentations keep text, images, themes and notes natively. PPTX import reconstructs
            slide text; complex shapes, animations and transitions are not yet reconstructed.
          </div>
        </aside>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".pptx,.hislides"
        style={{ display: 'none' }}
        onChange={importPresentation}
      />

      {presenting && (
        <div
          ref={presentRef}
          className="presentation-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Presenter view"
          tabIndex={-1}
        >
          <div className="presentation-overlay-main">
            <div className="presentation-overlay-canvas">
              <SlideCanvas slide={slides[presentIndex]} />
            </div>
            <div className="presentation-overlay-controls">
              <button
                className="btn ghost small"
                onClick={() => setPresentIndex((index) => Math.max(0, index - 1))}
                disabled={presentIndex === 0}
              >
                Previous
              </button>
              <span>{presentIndex + 1} / {slides.length}</span>
              <button
                className="btn ghost small"
                onClick={() => setPresentIndex((index) => Math.min(slides.length - 1, index + 1))}
                disabled={presentIndex === slides.length - 1}
              >
                Next
              </button>
              <button className="btn small" onClick={() => setPresenting(false)}>
                <Icon name="close" size={14} /> Exit
              </button>
            </div>
          </div>
          <aside className="presentation-overlay-side">
            <div className="presentation-overlay-label">Speaker notes</div>
            <div className="presentation-overlay-notes">
              {slides[presentIndex].notes || 'No notes for this slide.'}
            </div>
            <div className="presentation-overlay-label">Up next</div>
            {slides[presentIndex + 1] ? (
              <SlideCanvas slide={slides[presentIndex + 1]} compact />
            ) : (
              <div className="muted">End of presentation</div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function baseNameFromTitle(title: string): string {
  return (title || 'Presentation').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Presentation';
}
