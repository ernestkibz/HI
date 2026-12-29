import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { base64ToBytes, bytesToBase64, fileBaseName, fileExt } from '../lib/backend';
import {
  assetBasename,
  linkImageAsset,
  linkedAssetStale,
  type LinkedImageRef,
} from '../lib/assetLinks';
import {
  SLIDE_LAYOUTS,
  SLIDE_ANIMATION_DIRECTIONS,
  SLIDE_ANIMATION_EFFECTS,
  SLIDE_ANIMATION_TARGETS,
  SLIDE_ANIMATION_TRIGGERS,
  SLIDE_SHAPES,
  SLIDE_THEMES,
  SLIDE_TRANSITIONS,
  animationSteps,
  appendSlide,
  applyDeckTheme,
  applySpeakerNoteFormat,
  createDeck,
  duplicateSlide,
  exportPptx,
  importPptx,
  isOpenShapeKind,
  moveSlide,
  newSlideAnimation,
  newSlideShape,
  normaliseDeck,
  parseSpeakerNotes,
  removeSlide,
  slideAnimationView,
  slideInk,
} from '../lib/office-slides';
import type {
  Slide,
  SlideAnimation,
  SlideAnimationDirection,
  SlideAnimationEffect,
  SlideAnimationPlayback,
  SlideAnimationTarget,
  SlideAnimationTrigger,
  SlideDeck,
  SlideShape,
  SlideShapeKind,
  SlideTransition,
  SlideTransitionKind,
  SpeakerNoteFormat,
} from '../lib/office-slides';
import type { FileEntry } from '../lib/types';
import { EmptyState } from './Common';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
const NOTE_FORMATS: { id: SpeakerNoteFormat; label: string; title: string }[] = [
  { id: 'bold', label: 'B', title: 'Bold (Ctrl+B)' },
  { id: 'italic', label: 'I', title: 'Italic (Ctrl+I)' },
  { id: 'underline', label: 'U', title: 'Underline (Ctrl+U)' },
  { id: 'bullet', label: '•', title: 'Toggle bullet list' },
];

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

const RANDOM_TRANSITIONS: SlideTransitionKind[] = [
  'fade',
  'push-left',
  'push-right',
  'push-up',
  'push-down',
  'wipe-left',
  'wipe-right',
  'wipe-up',
  'wipe-down',
  'split',
  'cover',
  'uncover',
  'zoom',
  'dissolve',
];

function transitionClassName(kind: SlideTransitionKind | undefined, seed: number): string {
  if (!kind || kind === 'none') return '';
  const resolved = kind === 'random' ? RANDOM_TRANSITIONS[Math.abs(seed) % RANDOM_TRANSITIONS.length] : kind;
  return `slide-transition-${resolved}`;
}

function clampMotionNumber(value: string, fallback: number, max: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(0, Math.round(parsed))) : fallback;
}

function directionVector(direction?: SlideAnimationDirection): { x: string; y: string } {
  switch (direction) {
    case 'left':
      return { x: '-120%', y: '0%' };
    case 'right':
      return { x: '120%', y: '0%' };
    case 'top':
      return { x: '0%', y: '-120%' };
    case 'bottom':
      return { x: '0%', y: '120%' };
    case 'top-left':
      return { x: '-120%', y: '-120%' };
    case 'top-right':
      return { x: '120%', y: '-120%' };
    case 'bottom-left':
      return { x: '-120%', y: '120%' };
    case 'bottom-right':
      return { x: '120%', y: '120%' };
    default:
      return { x: '0%', y: '0%' };
  }
}

function clampShapeNumber(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function starPoints(outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    return `${(50 + Math.cos(angle) * radius).toFixed(1)},${(50 + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(' ');
}

function SlideShapeArt({ shape, gradientId }: { shape: SlideShape; gradientId?: string }) {
  const fill = shape.fill === 'none' ? 'none' : gradientId ? `url(#${gradientId})` : shape.fill;
  const stroke = shape.outline === 'none' || shape.outlineWidth <= 0 ? 'none' : shape.outline;
  const strokeProps = {
    stroke,
    strokeWidth: shape.outlineWidth,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  };
  switch (shape.kind) {
    case 'rect':
    case 'roundRect':
      return (
        <rect
          x={3}
          y={3}
          width={94}
          height={94}
          rx={shape.kind === 'roundRect' ? 14 : 0}
          fill={fill}
          {...strokeProps}
        />
      );
    case 'ellipse':
      return <ellipse cx={50} cy={50} rx={47} ry={47} fill={fill} {...strokeProps} />;
    case 'triangle':
      return <polygon points="50,3 97,97 3,97" fill={fill} {...strokeProps} />;
    case 'diamond':
      return <polygon points="50,3 97,50 50,97 3,50" fill={fill} {...strokeProps} />;
    case 'parallelogram':
      return <polygon points="21,4 97,4 79,96 3,96" fill={fill} {...strokeProps} />;
    case 'trapezoid':
      return <polygon points="23,4 77,4 97,96 3,96" fill={fill} {...strokeProps} />;
    case 'pentagon':
      return <polygon points="50,3 96,38 79,97 21,97 4,38" fill={fill} {...strokeProps} />;
    case 'hexagon':
      return <polygon points="25,4 75,4 97,50 75,96 25,96 3,50" fill={fill} {...strokeProps} />;
    case 'star5':
      return <polygon points={starPoints(46, 20)} fill={fill} {...strokeProps} />;
    case 'line':
      return <line x1={3} y1={50} x2={97} y2={50} fill="none" {...strokeProps} />;
    case 'arrow':
      return (
        <>
          <line x1={3} y1={50} x2={82} y2={50} fill="none" {...strokeProps} />
          <polygon points="97,50 78,36 78,64" fill={stroke} />
        </>
      );
    case 'elbowConnector':
      return <polyline points="3,50 50,50 50,97 97,97" fill="none" {...strokeProps} />;
    default:
      return null;
  }
}

function SlideCanvas({
  slide,
  imageSrc,
  compact = false,
  playback,
  shapeEditing = false,
  selectedShapeId = null,
  onSelectShape,
  onUpdateShape,
}: {
  slide: Slide;
  imageSrc?: string;
  compact?: boolean;
  playback?: SlideAnimationPlayback;
  shapeEditing?: boolean;
  selectedShapeId?: string | null;
  onSelectShape?: (shapeId: string | null) => void;
  onUpdateShape?: (shapeId: string, patch: Partial<SlideShape>) => void;
}) {
  const ink = slideInk(slide.background);
  const gradientPrefix = useId();
  const shapes = slide.shapes ?? [];
  const startShapeDrag = (shape: SlideShape, event: ReactPointerEvent<SVGGElement>) => {
    if (!shapeEditing) return;
    event.preventDefault();
    event.stopPropagation();
    onSelectShape?.(shape.id);
    if (!onUpdateShape) return;
    const canvas = event.currentTarget.closest('.slide-canvas');
    if (!(canvas instanceof HTMLElement)) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = shape.x;
    const originY = shape.y;
    const move = (moveEvent: PointerEvent) => {
      onUpdateShape(shape.id, {
        x: Math.min(100 - shape.w, Math.max(0, originX + ((moveEvent.clientX - startX) / bounds.width) * 100)),
        y: Math.min(100 - shape.h, Math.max(0, originY + ((moveEvent.clientY - startY) / bounds.height) * 100)),
      });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };
  const targetStyle = (target: SlideAnimationTarget): { className: string; style?: CSSProperties } => {
    if (!playback) return { className: '' };
    const active = playback.active[target];
    if (active) {
      const effect = active.animation.effect;
      const vector = directionVector(active.animation.direction);
      const style = {
        animationDuration: `${active.animation.duration}ms`,
        animationDelay: `${active.startDelay}ms`,
        ...(effect === 'fly-in' ? { '--hi-from-x': vector.x, '--hi-from-y': vector.y } : {}),
        ...(effect === 'fly-out' ? { '--hi-to-x': vector.x, '--hi-to-y': vector.y } : {}),
      } as CSSProperties;
      return { className: `slide-anim slide-anim-${effect}`, style };
    }
    if (playback.hidden.includes(target)) return { className: 'slide-anim slide-anim-hidden' };
    return { className: '' };
  };
  const titleState = targetStyle('title');
  const bodyState = targetStyle('body');
  const imageState = targetStyle('image');
  const captionState = targetStyle('caption');
  return (
    <div
      className={`slide-canvas slide-layout-${slide.layout}${imageSrc ?? slide.image ? ' has-image' : ''}${compact ? ' compact' : ''}`}
      style={{ background: slide.background, color: ink }}
      onPointerDown={shapeEditing ? () => onSelectShape?.(null) : undefined}
    >
      <span className="slide-canvas-accent" style={{ background: slide.accent }} aria-hidden="true" />
      {(imageSrc ?? slide.image) && (
        <img
          className={`slide-canvas-image${imageState.className ? ` ${imageState.className}` : ''}`}
          style={imageState.style}
          data-motion-target="image"
          src={imageSrc ?? slide.image}
          alt={slide.imageCaption || slide.title || 'Slide image'}
        />
      )}
      <div className="slide-canvas-copy">
        <div
          className={`slide-canvas-title${titleState.className ? ` ${titleState.className}` : ''}`}
          style={titleState.style}
          data-motion-target="title"
        >
          {slide.title || 'Untitled slide'}
        </div>
        {slide.body && (
          <div
            className={`slide-canvas-body${bodyState.className ? ` ${bodyState.className}` : ''}`}
            style={bodyState.style}
            data-motion-target="body"
          >
            {slide.body}
          </div>
        )}
      </div>
      {slide.imageCaption && (
        <div
          className={`slide-canvas-caption${captionState.className ? ` ${captionState.className}` : ''}`}
          style={captionState.style}
          data-motion-target="caption"
        >
          {slide.imageCaption}
        </div>
      )}
      {shapes.length > 0 && (
        <div className={`slide-shapes${shapeEditing ? ' is-editable' : ''}`} aria-hidden="true">
          {shapes.map((shape) => {
            const selected = shape.id === selectedShapeId;
            const gradientId =
              shape.gradient && shape.fill !== 'none' && !isOpenShapeKind(shape.kind)
                ? `${gradientPrefix}-${shape.id}`
                : undefined;
            return (
              <svg
                key={shape.id}
                className={`slide-shape${selected ? ' is-selected' : ''}${shape.shadow ? ' has-shadow' : ''}`}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{
                  left: `${shape.x}%`,
                  top: `${shape.y}%`,
                  width: `${shape.w}%`,
                  height: `${shape.h}%`,
                  overflow: 'visible',
                  ...(shape.shadow ? { filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.35))' } : {}),
                }}
              >
                {gradientId && (
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={shape.fill} />
                      <stop offset="1" stopColor={shape.gradient} />
                    </linearGradient>
                  </defs>
                )}
                <g className="slide-shape-group" onPointerDown={(event) => startShapeDrag(shape, event)}>
                  <rect className="slide-shape-hit" x={0} y={0} width={100} height={100} fill="transparent" />
                  <SlideShapeArt shape={shape} gradientId={gradientId} />
                  {selected && (
                    <rect
                      className="slide-shape-selection"
                      x={-2}
                      y={-2}
                      width={104}
                      height={104}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              </svg>
            );
          })}
        </div>
      )}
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
  const { notify, refreshWorkspaceFiles, addRecent, filesByWorkspace } = useApp();
  const [deck, setDeckState] = useState<SlideDeck | null>(null);
  const [deckPath, setDeckPath] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);
  const [presentStep, setPresentStep] = useState(0);
  const [presentElapsed, setPresentElapsed] = useState(0);
  const [presentBlank, setPresentBlank] = useState(false);
  const [notesPrintOpen, setNotesPrintOpen] = useState(false);
  const [previewStep, setPreviewStep] = useState<number | null>(null);
  const [newTarget, setNewTarget] = useState<SlideAnimationTarget>('title');
  const [newEffect, setNewEffect] = useState<SlideAnimationEffect>('fade-in');
  const [newTrigger, setNewTrigger] = useState<SlideAnimationTrigger>('on-click');
  const [newShapeKind, setNewShapeKind] = useState<SlideShapeKind>('rect');
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [designReady, setDesignReady] = useState(false);
  const [linkedSources, setLinkedSources] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const presentRef = useRef<HTMLDivElement>(null);
  const previewTimers = useRef<number[]>([]);

  const presentations = useMemo(
    () => files.filter((f) => !f.isDir && ['hislides', 'pptx'].includes(fileExt(f.path))).sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  );
  const imageFiles = useMemo(
    () => files.filter((f) => !f.isDir && IMAGE_EXTENSIONS.includes(fileExt(f.path))).sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  );
  const designImageFiles = useMemo(
    () =>
      (filesByWorkspace.design || [])
        .filter((f) => !f.isDir && IMAGE_EXTENSIONS.includes(fileExt(f.path)))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [filesByWorkspace.design],
  );
  const imageSourceFor = (slide: Slide | undefined): string | undefined =>
    slide?.image ||
    (slide?.linkedImage ? linkedSources[`${slide.linkedImage.path}@${slide.linkedImage.version}`] : undefined);

  useEffect(() => {
    void refreshWorkspaceFiles('design')
      .catch(() => [])
      .finally(() => setDesignReady(true));
  }, [refreshWorkspaceFiles, refreshTick]);

  const linkedKey = useMemo(
    () =>
      (deck?.slides ?? [])
        .map((slide) =>
          slide.linkedImage
            ? `${slide.linkedImage.path}@${slide.linkedImage.version}`
            : '',
        )
        .filter(Boolean)
        .join('|'),
    [deck],
  );

  useEffect(() => {
    let cancelled = false;
    const refs = new Map<string, LinkedImageRef>();
    for (const slide of deck?.slides ?? []) {
      if (!slide.linkedImage) continue;
      const key = `${slide.linkedImage.path}@${slide.linkedImage.version}`;
      if (!refs.has(key)) refs.set(key, slide.linkedImage);
    }
    if (refs.size === 0) {
      setLinkedSources({});
      return;
    }
    void (async () => {
      const next: Record<string, string> = {};
      for (const [key, ref] of refs) {
        try {
          const base64 = await workspaceStore.readBinary('design', ref.path);
          next[key] = `data:${mimeFor(fileExt(ref.path))};base64,${base64}`;
        } catch {
          /* a missing source is reported by the stale-link indicator */
        }
      }
      if (!cancelled) setLinkedSources(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [linkedKey, refreshTick]);

  const staleLinks = useMemo(() => {
    const stale = new Set<string>();
    if (!deck || !designReady) return stale;
    for (const slide of deck.slides) {
      if (!slide.linkedImage) continue;
      const entry = (filesByWorkspace.design || []).find((file) => file.path === slide.linkedImage?.path);
      if (linkedAssetStale(slide.linkedImage, entry)) stale.add(slide.id);
    }
    return stale;
  }, [deck, designReady, filesByWorkspace.design]);
  const slides = deck?.slides || [];
  const current = slides[selected];
  const currentSteps = current ? animationSteps(current) : [];
  const currentMotion = current?.animations ?? [];
  const currentShapes = current?.shapes ?? [];
  const selectedShape = currentShapes.find((shape) => shape.id === selectedShapeId);
  const currentTransition: SlideTransition = current?.transition ?? {
    kind: 'none',
    duration: 500,
    trigger: 'on-click',
    after: 3000,
  };
  const presentSlide = presenting ? slides[presentIndex] : undefined;
  const presentSteps = presentSlide ? animationSteps(presentSlide) : [];

  useEffect(() => {
    previewTimers.current.forEach((timer) => window.clearTimeout(timer));
    previewTimers.current = [];
    setPreviewStep(null);
    setSelectedShapeId(null);
  }, [selected, path]);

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

  const updateShape = useCallback(
    (shapeId: string, patch: Partial<SlideShape>) => {
      mutate((draft) => ({
        ...draft,
        slides: draft.slides.map((slide, index) => {
          if (index !== selected) return slide;
          return {
            ...slide,
            shapes: (slide.shapes ?? []).map((shape) => {
              if (shape.id !== shapeId) return shape;
              const merged = { ...shape, ...patch };
              const w = Math.min(100, Math.max(1, merged.w));
              const h = Math.min(100, Math.max(1, merged.h));
              return {
                ...merged,
                w,
                h,
                x: Math.min(100 - w, Math.max(0, merged.x)),
                y: Math.min(100 - h, Math.max(0, merged.y)),
                outlineWidth: Math.min(20, Math.max(0, merged.outlineWidth)),
              };
            }),
          };
        }),
      }));
    },
    [mutate, selected],
  );

  const addShape = () => {
    if (!current || currentShapes.length >= 120) return;
    const shape = newSlideShape(newShapeKind, current.accent || '#9a6b2f', slideInk(current.background));
    mutate((draft) => ({
      ...draft,
      slides: draft.slides.map((slide, index) =>
        index === selected ? { ...slide, shapes: [...(slide.shapes ?? []), shape] } : slide,
      ),
    }));
    setSelectedShapeId(shape.id);
  };

  const removeShape = (shapeId: string) => {
    mutate((draft) => ({
      ...draft,
      slides: draft.slides.map((slide, index) =>
        index === selected
          ? { ...slide, shapes: (slide.shapes ?? []).filter((shape) => shape.id !== shapeId) }
          : slide,
      ),
    }));
    if (selectedShapeId === shapeId) setSelectedShapeId(null);
  };

  const moveShape = (shapeId: string, direction: -1 | 1) => {
    mutate((draft) => ({
      ...draft,
      slides: draft.slides.map((slide, index) => {
        if (index !== selected) return slide;
        const shapes = [...(slide.shapes ?? [])];
        const at = shapes.findIndex((shape) => shape.id === shapeId);
        const target = at + direction;
        if (at < 0 || target < 0 || target >= shapes.length) return slide;
        [shapes[at], shapes[target]] = [shapes[target], shapes[at]];
        return { ...slide, shapes };
      }),
    }));
  };

  const formatSpeakerNotes = (format: SpeakerNoteFormat) => {
    if (!current) return;
    const area = notesRef.current;
    const result = applySpeakerNoteFormat(
      current.notes,
      area?.selectionStart ?? current.notes.length,
      area?.selectionEnd ?? current.notes.length,
      format,
    );
    patchSlide(selected, { notes: result.text });
    window.requestAnimationFrame(() => {
      const nextArea = notesRef.current;
      if (!nextArea) return;
      nextArea.focus();
      nextArea.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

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
      patchSlide(index, { image: undefined, linkedImage: undefined, imageCaption: undefined });
      return;
    }
    try {
      const ext = fileExt(imagePath);
      const base64 = await workspaceStore.readBinary(workspace, imagePath);
      patchSlide(index, { image: `data:${mimeFor(ext)};base64,${base64}`, linkedImage: undefined });
    } catch (err) {
      notify('error', 'Could not load image', err instanceof Error ? err.message : String(err));
    }
  };

  const chooseLinkedImage = (imagePath: string) => {
    if (!current) return;
    if (!imagePath) return;
    const entry = designImageFiles.find((file) => file.path === imagePath);
    if (!entry) {
      notify('error', 'Design asset unavailable', imagePath);
      return;
    }
    patchSlide(selected, {
      image: undefined,
      linkedImage: linkImageAsset(entry),
    });
    notify('success', 'Design asset linked', `${assetBasename(entry.path)} · ${entry.path}`);
  };

  const refreshLinkedImage = (index: number) => {
    const slide = deck?.slides[index];
    if (!slide?.linkedImage) return;
    const entry = designImageFiles.find((file) => file.path === slide.linkedImage?.path);
    if (!entry) {
      notify('error', 'Design asset missing', slide.linkedImage.path);
      return;
    }
    patchSlide(index, { linkedImage: linkImageAsset(entry) });
    setRefreshTick((tick) => tick + 1);
    notify('success', 'Asset link refreshed', assetBasename(entry.path));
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

  const updateAnimation = (id: string, patch: Partial<SlideAnimation>) => {
    if (!current) return;
    patchSlide(selected, {
      animations: (current.animations ?? []).map((animation) =>
        animation.id === id ? { ...animation, ...patch } : animation,
      ),
    });
  };

  const removeAnimation = (id: string) => {
    if (!current) return;
    patchSlide(selected, {
      animations: (current.animations ?? []).filter((animation) => animation.id !== id),
    });
  };

  const moveAnimation = (index: number, delta: number) => {
    if (!current) return;
    const animations = [...(current.animations ?? [])];
    const target = index + delta;
    if (target < 0 || target >= animations.length) return;
    [animations[index], animations[target]] = [animations[target], animations[index]];
    patchSlide(selected, { animations });
  };

  const previewCurrentMotion = () => {
    if (!current) return;
    previewTimers.current.forEach((timer) => window.clearTimeout(timer));
    previewTimers.current = [];
    if (currentSteps.length === 0) {
      notify('info', 'No animations to preview');
      return;
    }
    setPreviewStep(0);
    let elapsed = 250;
    currentSteps.forEach((step, index) => {
      const timer = window.setTimeout(() => setPreviewStep(index + 1), elapsed);
      previewTimers.current.push(timer);
      elapsed += Math.max(400, step.duration);
    });
    const reset = window.setTimeout(() => {
      setPreviewStep(null);
      previewTimers.current = [];
    }, elapsed + 600);
    previewTimers.current.push(reset);
  };

  const advancePresent = useCallback(() => {
    const slide = slides[presentIndex];
    if (!slide) return;
    setPresentBlank(false);
    const steps = animationSteps(slide).length;
    if (presentStep < steps) {
      setPresentStep(presentStep + 1);
      return;
    }
    if (presentIndex < slides.length - 1) {
      setPresentIndex(presentIndex + 1);
      setPresentStep(0);
    }
  }, [slides, presentIndex, presentStep]);

  const retreatPresent = useCallback(() => {
    setPresentBlank(false);
    if (presentStep > 0) {
      setPresentStep(presentStep - 1);
      return;
    }
    if (presentIndex > 0) {
      const previous = slides[presentIndex - 1];
      setPresentIndex(presentIndex - 1);
      setPresentStep(previous ? animationSteps(previous).length : 0);
    }
  }, [slides, presentIndex, presentStep]);

  const goToPresentSlide = (index: number) => {
    setPresentIndex(Math.max(0, Math.min(index, slides.length - 1)));
    setPresentStep(0);
    setPresentBlank(false);
  };

  const openPresent = () => {
    if (!deck) return;
    setPresentIndex(selected);
    setPresentStep(0);
    setPresentElapsed(0);
    setPresentBlank(false);
    setNotesPrintOpen(false);
    setPresenting(true);
  };

  useEffect(() => {
    if (!presenting) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setPresentElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [presenting]);

  useEffect(() => {
    if (!presenting) return;
    const onKey = (event: KeyboardEvent) => {
      if (notesPrintOpen || document.querySelector('.presentation-notes-sheet')) {
        if (event.key === 'Escape') setNotesPrintOpen(false);
        return;
      }
      if (event.key === 'Escape') {
        setPresenting(false);
      } else if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        setPresentBlank((value) => !value);
      } else if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') {
        event.preventDefault();
        advancePresent();
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        retreatPresent();
      }
    };
    window.addEventListener('keydown', onKey);
    presentRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [presenting, advancePresent, retreatPresent, notesPrintOpen]);

  useEffect(() => {
    if (!presenting || notesPrintOpen) return;
    const slide = slides[presentIndex];
    const transition = slide?.transition;
    if (!transition || transition.trigger !== 'after' || presentIndex >= slides.length - 1) return;
    const steps = animationSteps(slide).length;
    if (presentStep < steps) return;
    const timer = window.setTimeout(() => {
      setPresentIndex((index) => Math.min(index + 1, slides.length - 1));
      setPresentStep(0);
    }, Math.max(0, transition.after));
    return () => window.clearTimeout(timer);
  }, [presenting, presentIndex, presentStep, slides, notesPrintOpen]);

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
            <SlideCanvas
              slide={current}
              imageSrc={imageSourceFor(current)}
              playback={previewStep === null ? undefined : slideAnimationView(current, previewStep)}
              shapeEditing={previewStep === null}
              selectedShapeId={previewStep === null ? selectedShapeId : null}
              onSelectShape={setSelectedShapeId}
              onUpdateShape={updateShape}
            />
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
            Use <kbd>Present</kbd> for a full-screen slideshow. Arrow keys advance animations and slides; Esc exits.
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
            <label className="field-label" htmlFor="presentation-design-image">Linked asset from Design</label>
            <select
              id="presentation-design-image"
              value=""
              onChange={(event) => {
                const chosen = event.target.value;
                event.target.value = '';
                chooseLinkedImage(chosen);
              }}
            >
              <option value="">
                {current.linkedImage ? 'Replace linked asset…' : 'Link a Design asset…'}
              </option>
              {designImageFiles.map((file) => (
                <option key={file.path} value={file.path}>{file.path}</option>
              ))}
            </select>
            {current.linkedImage && (
              <div className="asset-link-status" role="status">
                <span>
                  Linked to Design/{current.linkedImage.path}
                  {staleLinks.has(current.id) ? ' · source changed or missing' : ' · current'}
                </span>
                <button
                  className={`btn small ${staleLinks.has(current.id) ? 'primary' : 'ghost'}`}
                  onClick={() => refreshLinkedImage(selected)}
                >
                  Refresh link
                </button>
              </div>
            )}
            {(current.image || current.linkedImage) && (
              <button
                className="btn ghost small"
                onClick={() =>
                  patchSlide(selected, {
                    image: undefined,
                    linkedImage: undefined,
                    imageCaption: undefined,
                  })
                }
              >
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
            <div className="slide-notes-editor">
              <div className="slide-notes-head">
                <label className="field-label" htmlFor="presentation-notes">Speaker notes</label>
                <div className="slide-notes-format" role="group" aria-label="Format speaker notes">
                  {NOTE_FORMATS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className="btn ghost small"
                      title={entry.title}
                      aria-label={entry.title}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => formatSpeakerNotes(entry.id)}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                id="presentation-notes"
                ref={notesRef}
                className="text-area"
                rows={4}
                value={current.notes}
                placeholder="Notes appear in presenter view. Select text and use B, I, U or the bullet button."
                onChange={(event) => patchSlide(selected, { notes: event.target.value })}
                onKeyDown={(event) => {
                  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
                  const shortcut = event.key.toLowerCase();
                  const format =
                    shortcut === 'b' ? 'bold' :
                    shortcut === 'i' ? 'italic' :
                    shortcut === 'u' ? 'underline' : null;
                  if (!format) return;
                  event.preventDefault();
                  formatSpeakerNotes(format);
                }}
              />
              {current.notes.trim() && (
                <div className="slide-notes-preview" aria-label="Formatted speaker notes preview">
                  <SpeakerNotes notes={current.notes} />
                </div>
              )}
            </div>
          </div>
          <div className="presentation-inspector-section">
            <div className="presentation-inspector-title">Shapes</div>
            <div className="presentation-shape-insert">
              <select
                id="presentation-shape-kind"
                aria-label="Shape to insert"
                value={newShapeKind}
                onChange={(event) => setNewShapeKind(event.target.value as SlideShapeKind)}
              >
                {SLIDE_SHAPES.map((shape) => (
                  <option key={shape.id} value={shape.id}>{shape.label}</option>
                ))}
              </select>
              <button className="btn small" type="button" onClick={addShape} disabled={currentShapes.length >= 120}>
                Add shape
              </button>
            </div>
            {currentShapes.length > 0 ? (
              <div className="presentation-shape-list" aria-label="Shapes on this slide">
                {currentShapes.map((shape, index) => (
                  <button
                    key={shape.id}
                    type="button"
                    className={`presentation-shape-item${selectedShapeId === shape.id ? ' active' : ''}`}
                    onClick={() => setSelectedShapeId(shape.id)}
                    aria-pressed={selectedShapeId === shape.id}
                  >
                    <span>{index + 1}</span>
                    <span>{SLIDE_SHAPES.find((entry) => entry.id === shape.kind)?.label ?? 'Shape'}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="muted">No shapes on this slide yet. Add one, then drag it on the canvas.</div>
            )}
            {selectedShape && (
              <div className="slide-shape-editor">
                <div className="presentation-motion-head">
                  <span>{SLIDE_SHAPES.find((entry) => entry.id === selectedShape.kind)?.label ?? 'Shape'}</span>
                  <div className="presentation-motion-actions">
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => moveShape(selectedShape.id, -1)}
                      disabled={currentShapes.findIndex((shape) => shape.id === selectedShape.id) === 0}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => moveShape(selectedShape.id, 1)}
                      disabled={currentShapes.findIndex((shape) => shape.id === selectedShape.id) === currentShapes.length - 1}
                    >
                      Front
                    </button>
                    <button type="button" className="btn ghost small" onClick={() => removeShape(selectedShape.id)}>
                      Delete
                    </button>
                  </div>
                </div>
                <div className="presentation-shape-fields">
                  <label>
                    X %
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, 100 - selectedShape.w)}
                      step={0.5}
                      value={selectedShape.x}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          x: clampShapeNumber(event.target.value, selectedShape.x, 0, 100 - selectedShape.w),
                        })
                      }
                    />
                  </label>
                  <label>
                    Y %
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, 100 - selectedShape.h)}
                      step={0.5}
                      value={selectedShape.y}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          y: clampShapeNumber(event.target.value, selectedShape.y, 0, 100 - selectedShape.h),
                        })
                      }
                    />
                  </label>
                  <label>
                    Width %
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, 100 - selectedShape.x)}
                      step={0.5}
                      value={selectedShape.w}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          w: clampShapeNumber(event.target.value, selectedShape.w, 1, 100 - selectedShape.x),
                        })
                      }
                    />
                  </label>
                  <label>
                    Height %
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, 100 - selectedShape.y)}
                      step={0.5}
                      value={selectedShape.h}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          h: clampShapeNumber(event.target.value, selectedShape.h, 1, 100 - selectedShape.y),
                        })
                      }
                    />
                  </label>
                </div>
                <div className="presentation-shape-paint">
                  <label className="slide-shape-check">
                    <input
                      type="checkbox"
                      checked={selectedShape.fill !== 'none'}
                      disabled={isOpenShapeKind(selectedShape.kind)}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          fill: event.target.checked ? (current.accent || '#9a6b2f') : 'none',
                        })
                      }
                    />
                    Fill
                  </label>
                  <input
                    type="color"
                    aria-label="Shape fill colour"
                    value={selectedShape.fill === 'none' ? (current.accent || '#9a6b2f') : selectedShape.fill}
                    disabled={selectedShape.fill === 'none' || isOpenShapeKind(selectedShape.kind)}
                    onChange={(event) =>
                      updateShape(selectedShape.id, { fill: event.target.value, gradient: '' })
                    }
                  />
                  <label>
                    Gradient to
                    <input
                      type="color"
                      aria-label="Shape gradient end colour"
                      value={selectedShape.gradient || selectedShape.fill}
                      disabled={selectedShape.fill === 'none' || isOpenShapeKind(selectedShape.kind)}
                      onChange={(event) => updateShape(selectedShape.id, { gradient: event.target.value })}
                    />
                  </label>
                  <label className="slide-shape-check">
                    <input
                      type="checkbox"
                      checked={selectedShape.shadow === true}
                      onChange={(event) => updateShape(selectedShape.id, { shadow: event.target.checked })}
                    />
                    Shadow
                  </label>
                  <label>
                    Outline
                    <input
                      type="color"
                      value={selectedShape.outline === 'none' ? slideInk(current.background) : selectedShape.outline}
                      onChange={(event) => updateShape(selectedShape.id, { outline: event.target.value })}
                    />
                  </label>
                  <label>
                    Outline width
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.5}
                      value={selectedShape.outlineWidth}
                      onChange={(event) =>
                        updateShape(selectedShape.id, {
                          outlineWidth: clampShapeNumber(event.target.value, selectedShape.outlineWidth, 0, 20),
                        })
                      }
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
          <div className="presentation-inspector-section">
            <div className="presentation-inspector-title">Motion</div>
            <label className="field-label" htmlFor="presentation-transition">Slide transition</label>
            <select
              id="presentation-transition"
              value={currentTransition.kind}
              onChange={(event) =>
                patchSlide(selected, {
                  transition: { ...currentTransition, kind: event.target.value as SlideTransitionKind },
                })
              }
            >
              {SLIDE_TRANSITIONS.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.label}</option>
              ))}
            </select>
            <div className="presentation-motion-timing">
              <label htmlFor="presentation-transition-duration">
                Duration (ms)
                <input
                  id="presentation-transition-duration"
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={currentTransition.duration}
                  onChange={(event) =>
                    patchSlide(selected, {
                      transition: {
                        ...currentTransition,
                        duration: clampMotionNumber(event.target.value, currentTransition.duration, 10000),
                      },
                    })
                  }
                />
              </label>
              <label htmlFor="presentation-transition-trigger">
                Advance
                <select
                  id="presentation-transition-trigger"
                  value={currentTransition.trigger}
                  onChange={(event) =>
                    patchSlide(selected, {
                      transition: { ...currentTransition, trigger: event.target.value as SlideTransition['trigger'] },
                    })
                  }
                >
                  <option value="on-click">On click</option>
                  <option value="after">After delay</option>
                </select>
              </label>
              {currentTransition.trigger === 'after' && (
                <label htmlFor="presentation-transition-after">
                  Wait (ms)
                  <input
                    id="presentation-transition-after"
                    type="number"
                    min={0}
                    max={120000}
                    step={250}
                    value={currentTransition.after}
                    onChange={(event) =>
                      patchSlide(selected, {
                        transition: {
                          ...currentTransition,
                          after: clampMotionNumber(event.target.value, currentTransition.after, 120000),
                        },
                      })
                    }
                  />
                </label>
              )}
            </div>
            <div className="presentation-motion-head">
              <span>Animations</span>
              <button
                className="btn ghost small"
                onClick={previewCurrentMotion}
                disabled={currentMotion.length === 0}
              >
                Preview
              </button>
            </div>
            <div className="presentation-motion-add">
              <select
                aria-label="New animation target"
                value={newTarget}
                onChange={(event) => setNewTarget(event.target.value as SlideAnimationTarget)}
              >
                {SLIDE_ANIMATION_TARGETS.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.label}</option>
                ))}
              </select>
              <select
                aria-label="New animation effect"
                value={newEffect}
                onChange={(event) => setNewEffect(event.target.value as SlideAnimationEffect)}
              >
                {SLIDE_ANIMATION_EFFECTS.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.label}</option>
                ))}
              </select>
              <select
                aria-label="New animation trigger"
                value={newTrigger}
                onChange={(event) => setNewTrigger(event.target.value as SlideAnimationTrigger)}
              >
                {SLIDE_ANIMATION_TRIGGERS.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.label}</option>
                ))}
              </select>
              <button
                className="btn small"
                onClick={() =>
                  patchSlide(selected, {
                    animations: [...currentMotion, newSlideAnimation(newTarget, newEffect, newTrigger)],
                  })
                }
              >
                Add
              </button>
            </div>
            {currentMotion.length === 0 ? (
              <div className="muted small">No animations on this slide.</div>
            ) : (
              <div className="presentation-motion-list">
                {currentMotion.map((animation, index) => {
                  const meta = SLIDE_ANIMATION_EFFECTS.find((entry) => entry.id === animation.effect);
                  return (
                    <div className="presentation-motion-row" key={animation.id}>
                      <span className={`presentation-motion-phase phase-${meta?.phase ?? 'entrance'}`}>
                        {meta?.phase ?? 'motion'}
                      </span>
                      <div className="presentation-motion-fields">
                        <select
                          aria-label={`Animation ${index + 1} target`}
                          value={animation.target}
                          onChange={(event) =>
                            updateAnimation(animation.id, { target: event.target.value as SlideAnimationTarget })
                          }
                        >
                          {SLIDE_ANIMATION_TARGETS.map((entry) => (
                            <option key={entry.id} value={entry.id}>{entry.label}</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Animation ${index + 1} effect`}
                          value={animation.effect}
                          onChange={(event) => {
                            const effect = event.target.value as SlideAnimationEffect;
                            updateAnimation(animation.id, {
                              effect,
                              ...(effect === 'fly-in' || effect === 'fly-out'
                                ? { direction: animation.direction ?? 'left' }
                                : {}),
                            });
                          }}
                        >
                          {SLIDE_ANIMATION_EFFECTS.map((entry) => (
                            <option key={entry.id} value={entry.id}>{entry.label}</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Animation ${index + 1} trigger`}
                          value={animation.trigger}
                          onChange={(event) =>
                            updateAnimation(animation.id, { trigger: event.target.value as SlideAnimationTrigger })
                          }
                        >
                          {SLIDE_ANIMATION_TRIGGERS.map((entry) => (
                            <option key={entry.id} value={entry.id}>{entry.label}</option>
                          ))}
                        </select>
                        {(animation.effect === 'fly-in' || animation.effect === 'fly-out') && (
                          <select
                            aria-label={`Animation ${index + 1} direction`}
                            value={animation.direction ?? 'left'}
                            onChange={(event) =>
                              updateAnimation(animation.id, {
                                direction: event.target.value as SlideAnimationDirection,
                              })
                            }
                          >
                            {SLIDE_ANIMATION_DIRECTIONS.map((entry) => (
                              <option key={entry.id} value={entry.id}>{entry.label}</option>
                            ))}
                          </select>
                        )}
                        <label>
                          Duration
                          <input
                            aria-label={`Animation ${index + 1} duration`}
                            type="number"
                            min={0}
                            max={10000}
                            step={50}
                            value={animation.duration}
                            onChange={(event) =>
                              updateAnimation(animation.id, {
                                duration: clampMotionNumber(event.target.value, animation.duration, 10000),
                              })
                            }
                          />
                        </label>
                        <label>
                          Delay
                          <input
                            aria-label={`Animation ${index + 1} delay`}
                            type="number"
                            min={0}
                            max={10000}
                            step={50}
                            value={animation.delay}
                            onChange={(event) =>
                              updateAnimation(animation.id, {
                                delay: clampMotionNumber(event.target.value, animation.delay, 10000),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="presentation-motion-actions">
                        <button
                          className="btn ghost small"
                          aria-label={`Move animation ${index + 1} up`}
                          title="Move animation up"
                          onClick={() => moveAnimation(index, -1)}
                          disabled={index === 0}
                        >
                          ↑
                        </button>
                        <button
                          className="btn ghost small"
                          aria-label={`Move animation ${index + 1} down`}
                          title="Move animation down"
                          onClick={() => moveAnimation(index, 1)}
                          disabled={index === currentMotion.length - 1}
                        >
                          ↓
                        </button>
                        <button
                          className="btn ghost small danger"
                          aria-label={`Remove animation ${index + 1}`}
                          title="Remove animation"
                          onClick={() => removeAnimation(animation.id)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="presentation-limits">
            HI presentations keep text, images, themes, notes, transitions and animations natively.
            PPTX import reconstructs slide text; shapes and motion are not yet imported or exported.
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
          <div className={`presentation-overlay-main ${presentBlank ? 'is-blank' : ''}`}>
            <div className="presentation-overlay-stage">
              <div
                key={presentIndex}
                className={`presentation-overlay-canvas ${transitionClassName(presentSlide?.transition?.kind, presentIndex)}`}
                style={
                  presentSlide?.transition
                    ? ({ '--hi-transition-ms': `${presentSlide.transition.duration}ms` } as CSSProperties)
                    : undefined
                }
              >
                <SlideCanvas
                  slide={slides[presentIndex]}
                  imageSrc={imageSourceFor(slides[presentIndex])}
                  playback={slideAnimationView(slides[presentIndex], presentStep)}
                />
              </div>
              {presentBlank && (
                <div className="presentation-overlay-blank" role="status">
                  <span className="presentation-overlay-blank-mark" aria-hidden="true" />
                  <strong>Screen blanked</strong>
                  <span>Press B or choose Resume to show the slide.</span>
                </div>
              )}
            </div>
            <div className="presentation-overlay-controls">
              <button
                className="btn ghost small"
                onClick={retreatPresent}
                disabled={presentIndex === 0 && presentStep === 0}
              >
                Previous
              </button>
              <span>{presentIndex + 1} / {slides.length}</span>
              {presentSteps.length > 0 && (
                <span className="presentation-overlay-step">
                  Motion {Math.min(presentStep, presentSteps.length)} / {presentSteps.length}
                </span>
              )}
              <span className="presentation-overlay-timer">
                Elapsed {formatElapsed(presentElapsed)}
              </span>
              <button
                className="btn ghost small"
                onClick={advancePresent}
                disabled={presentIndex === slides.length - 1 && presentStep >= presentSteps.length}
              >
                Next
              </button>
              <button
                className="btn ghost small"
                onClick={() => setPresentBlank((value) => !value)}
                aria-pressed={presentBlank}
              >
                {presentBlank ? 'Resume' : 'Blank'}
              </button>
              <button className="btn small" onClick={() => setPresenting(false)}>
                <Icon name="close" size={14} /> Exit
              </button>
            </div>
          </div>
          <aside className="presentation-overlay-side">
            <div className="presentation-overlay-side-head">
              <div className="presentation-overlay-label">Speaker notes</div>
              <button className="btn ghost small" onClick={() => setNotesPrintOpen(true)}>
                Notes pages
              </button>
            </div>
            <div className="presentation-overlay-notes">
              <SpeakerNotes notes={slides[presentIndex].notes} placeholder="No notes for this slide." />
            </div>
            <div className="presentation-overlay-label">Up next</div>
            {slides[presentIndex + 1] ? (
              <SlideCanvas
                slide={slides[presentIndex + 1]}
                imageSrc={imageSourceFor(slides[presentIndex + 1])}
                compact
              />
            ) : (
              <div className="muted">End of presentation</div>
            )}
            <div className="presentation-overlay-label">Slides</div>
            <div className="presentation-slide-nav">
              {slides.map((slide, index) => (
                <button
                  key={slide.id ?? index}
                  type="button"
                  className={`presentation-slide-nav-item ${index === presentIndex ? 'is-current' : ''}`}
                  onClick={() => goToPresentSlide(index)}
                  aria-current={index === presentIndex ? 'true' : undefined}
                >
                  <span className="presentation-slide-nav-number">{index + 1}</span>
                  <span className="presentation-slide-nav-title">
                    {slide.title || `Slide ${index + 1}`}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {notesPrintOpen && (
        <div
          className="presentation-notes-sheet-layer"
          role="dialog"
          aria-modal="true"
          aria-label="Notes pages"
        >
          <div className="presentation-notes-sheet">
            <div className="presentation-notes-sheet-header">
              <div>
                <div className="presentation-notes-sheet-title">Notes pages</div>
                <div className="presentation-notes-sheet-subtitle">
                  {deck?.title || 'Presentation'} · {slides.length} slides
                </div>
              </div>
              <div className="presentation-notes-sheet-actions">
                <button className="btn ghost small" onClick={() => setNotesPrintOpen(false)}>
                  Close
                </button>
                <button className="btn small" onClick={() => window.print()}>
                  Print notes
                </button>
              </div>
            </div>
            <div className="presentation-notes-pages">
              {slides.map((slide, index) => (
                <section key={slide.id ?? index} className="presentation-notes-page">
                  <div className="presentation-notes-page-head">
                    <span className="presentation-notes-page-number">Slide {index + 1}</span>
                    <span className="presentation-notes-page-title">
                      {slide.title || 'Untitled slide'}
                    </span>
                  </div>
                  <div className="presentation-notes-page-body">
                    <SpeakerNotes notes={slide.notes} placeholder="No speaker notes for this slide." />
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SpeakerNotes({ notes, placeholder = '' }: { notes: string; placeholder?: string }) {
  if (!notes.trim()) return <span className="rich-notes-empty">{placeholder}</span>;
  return (
    <div className="rich-notes">
      {parseSpeakerNotes(notes).map((block, blockIndex) => {
        const runs = block.runs.map((run, runIndex) => {
          const classes = [
            run.bold ? 'rich-note-bold' : '',
            run.italic ? 'rich-note-italic' : '',
            run.underline ? 'rich-note-underline' : '',
          ].filter(Boolean).join(' ');
          return (
            <span key={runIndex} className={classes || undefined}>
              {run.text}
            </span>
          );
        });
        return block.type === 'bullet' ? (
          <ul key={blockIndex}>
            <li>{block.runs.length ? runs : '\u00a0'}</li>
          </ul>
        ) : (
          <p key={blockIndex}>{block.runs.length ? runs : '\u00a0'}</p>
        );
      })}
    </div>
  );
}

function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function baseNameFromTitle(title: string): string {
  return (title || 'Presentation').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Presentation';
}
