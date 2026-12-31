import React, { useMemo, useRef, useState } from 'react';
import {
  Circle,
  Grid3X3,
  Minus as LineIcon,
  MousePointer2,
  Square,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { GhostHintBar } from '../../components/GhostHintBar';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import {
  makeShape,
  vectorDocumentSpec,
  vectorToSvg,
  type VectorShape,
  type VectorShapeKind,
} from '../../core/vectorDocument';
import { alignShapes, distributeShapes, snapValue } from '../../core/vectorProEngine';

type Tool = 'select' | 'rect' | 'ellipse' | 'line' | 'text';
const TOOLS: { id: Tool; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'select', label: 'Select (V)', icon: MousePointer2 },
  { id: 'rect', label: 'Rectangle (R)', icon: Square },
  { id: 'ellipse', label: 'Ellipse (E)', icon: Circle },
  { id: 'line', label: 'Line (L)', icon: LineIcon },
  { id: 'text', label: 'Text (T)', icon: Type },
];
const NUMERIC_FIELDS = ['x', 'y', 'w', 'h', 'strokeWidth'] as const;

function nextId(): string {
  return `shape-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

/** Project-backed vector editor: tools, drag editing, alignment, layers, SVG export and Ghost shapes. */
export const HiVectorProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(vectorDocumentSpec);
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [showGrid, setShowGrid] = useState(true);
  const [snap, setSnap] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [drawBox, setDrawBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null);

  const ghost = useGhostSketch({
    workspace: 'vector',
    prompt:
      'Propose one or two flat vector shapes that improve the composition. Use the current palette, valid hex colors, and keep them inside the artboard.',
    context: doc
      ? {
          width: doc.state.width,
          height: doc.state.height,
          shapes: doc.state.shapes.map((shape) => ({ kind: shape.kind, x: shape.x, y: shape.y, w: shape.w, h: shape.h, fill: shape.fill })),
        }
      : {},
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (!doc || suggestion.workspace !== 'vector') return;
      const proposed = Array.isArray(suggestion.data.shapes) ? suggestion.data.shapes : [];
      for (const item of proposed) {
        const value = item as Partial<VectorShape>;
        const kind = ['rect', 'ellipse', 'line', 'text'].includes(String(value.kind))
          ? (value.kind as VectorShapeKind)
          : 'rect';
        const id = nextId();
        const base = makeShape(kind, id, doc.state.shapes.length);
        await doc.execute('vector.addShape', {
          shape: {
            ...base,
            x: Number.isFinite(value.x) ? Number(value.x) : base.x,
            y: Number.isFinite(value.y) ? Number(value.y) : base.y,
            w: Number.isFinite(value.w) ? Math.max(0, Number(value.w)) : base.w,
            h: Number.isFinite(value.h) ? Math.max(0, Number(value.h)) : base.h,
            fill: typeof value.fill === 'string' ? value.fill : base.fill,
            stroke: typeof value.stroke === 'string' ? value.stroke : base.stroke,
            strokeWidth: Number.isFinite(value.strokeWidth) ? Math.max(0, Number(value.strokeWidth)) : base.strokeWidth,
            text: typeof value.text === 'string' ? value.text : base.text,
          },
        });
        setSelectedId(id);
      }
    },
  });

  const svg = useMemo(() => (doc ? vectorToSvg(doc.state) : ''), [doc]);
  const selected = doc?.state.shapes.find((shape) => shape.id === selectedId) ?? doc?.state.shapes[0];

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Vector</h2>
          <p className="text-sm opacity-70">Open or create a project to draw on a saved canvas.</p>
        </div>
      </div>
    );
  }

  const toWorld = (event: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = ((event.clientX - rect.left) / rect.width) * doc.state.width;
    const y = ((event.clientY - rect.top) / rect.height) * doc.state.height;
    return {
      x: snap ? snapValue(x, 8) : Math.round(x),
      y: snap ? snapValue(y, 8) : Math.round(y),
    };
  };

  const updateShape = async (id: string, patch: Partial<VectorShape>) => {
    await doc.execute('vector.updateShape', { id, patch });
  };

  const addShape = async (kind: VectorShapeKind, x: number, y: number, w = 0, h = 0) => {
    const id = nextId();
    const base = makeShape(kind, id, doc.state.shapes.length);
    const shape: VectorShape = {
      ...base,
      x: Math.max(0, Math.min(x, doc.state.width - 1)),
      y: Math.max(0, Math.min(y, doc.state.height - 1)),
      w: Math.max(kind === 'text' ? 120 : 8, w || base.w),
      h: Math.max(kind === 'text' ? 20 : 8, h || base.h),
    };
    await doc.execute('vector.addShape', { shape });
    setSelectedId(id);
    setTool('select');
  };

  const onPointerDown = async (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const world = toWorld(event);
    if (tool === 'text') {
      await addShape('text', world.x, world.y);
      return;
    }
    if (tool !== 'select') {
      startRef.current = world;
      setDrawBox({ x: world.x, y: world.y, w: 0, h: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (!selected) return;
    const hit = (event.target as SVGElement).closest('[data-shape-id]');
    const id = hit?.getAttribute('data-shape-id');
    if (!id) return;
    setSelectedId(id);
    dragRef.current = { id, pointerId: event.pointerId };
    startRef.current = world;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!startRef.current) return;
    const world = toWorld(event);
    if (drawBox && tool !== 'select') {
      const { x, y } = startRef.current;
      setDrawBox({ x: Math.min(x, world.x), y: Math.min(y, world.y), w: Math.abs(world.x - x), h: Math.abs(world.y - y) });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const shape = doc.state.shapes.find((item) => item.id === drag.id);
    if (shape) setDragPreview({ id: drag.id, dx: world.x - startRef.current.x, dy: world.y - startRef.current.y });
  };

  const onPointerUp = async (event: React.PointerEvent<SVGSVGElement>) => {
    const start = startRef.current;
    if (!start) return;
    const world = toWorld(event);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    startRef.current = null;
    if (drawBox && tool !== 'select') {
      const x = Math.min(start.x, world.x);
      const y = Math.min(start.y, world.y);
      const w = Math.max(8, Math.abs(world.x - start.x));
      const h = Math.max(8, Math.abs(world.y - start.y));
      setDrawBox(null);
      if (tool === 'rect' || tool === 'ellipse') await addShape(tool, x, y, w, h);
      if (tool === 'line') await addShape('line', start.x, start.y, world.x - start.x, world.y - start.y);
      return;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && dragPreview) {
      const shape = doc.state.shapes.find((item) => item.id === drag.id);
      if (shape) await updateShape(drag.id, { x: Math.max(0, shape.x + dragPreview.dx), y: Math.max(0, shape.y + dragPreview.dy) });
    }
    setDragPreview(null);
  };

  const setField = async (field: (typeof NUMERIC_FIELDS)[number] | 'fill' | 'stroke' | 'text', raw: string) => {
    if (!selected) return;
    const patch: Partial<VectorShape> = {};
    if (NUMERIC_FIELDS.includes(field as (typeof NUMERIC_FIELDS)[number])) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      if ((field === 'w' || field === 'h' || field === 'strokeWidth') && value < 0) return;
      patch[field as (typeof NUMERIC_FIELDS)[number]] = value;
    } else {
      patch[field as 'fill' | 'stroke' | 'text'] = raw;
    }
    await updateShape(selected.id, patch);
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[`${selected.id}:${field}`];
      return next;
    });
  };

  const applyLayout = async (patches: Record<string, Partial<Pick<VectorShape, 'x' | 'y'>>>) => {
    for (const [id, patch] of Object.entries(patches)) await updateShape(id, patch);
  };

  const exportSvg = () => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'vector'}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const ghostShapes = ghost.suggestion?.workspace === 'vector' && Array.isArray(ghost.suggestion.data.shapes)
    ? (ghost.suggestion.data.shapes as Partial<VectorShape>[])
    : [];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--hi-border)] px-3 py-2 text-xs">
        <span className="mr-1 text-sm font-bold">{doc.state.title}</span>
        <button type="button" onClick={() => void doc.undo()} disabled={!doc.canUndo} className="rounded border border-[var(--hi-border)] px-2 py-1 disabled:opacity-40">Undo</button>
        <button type="button" onClick={() => void doc.redo()} disabled={!doc.canRedo} className="rounded border border-[var(--hi-border)] px-2 py-1 disabled:opacity-40">Redo</button>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        {(['left', 'center', 'right'] as const).map((mode) => (
          <button key={mode} type="button" disabled={doc.state.shapes.length < 2} onClick={() => void applyLayout(alignShapes(doc.state.shapes, mode))} className="rounded border border-[var(--hi-border)] px-2 py-1 text-[10px] disabled:opacity-40">Align {mode}</button>
        ))}
        <button type="button" disabled={doc.state.shapes.length < 3} onClick={() => void applyLayout(distributeShapes(doc.state.shapes, 'horizontal'))} className="rounded border border-[var(--hi-border)] px-2 py-1 text-[10px] disabled:opacity-40">Distribute</button>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" title="Toggle grid" aria-pressed={showGrid} onClick={() => setShowGrid((value) => !value)} className={`rounded border p-1.5 ${showGrid ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'}`}><Grid3X3 size={14} /></button>
          <button type="button" aria-pressed={snap} onClick={() => setSnap((value) => !value)} className={`rounded border px-2 py-1 text-[10px] ${snap ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'}`}>Snap 8</button>
          <button type="button" title="Zoom out" onClick={() => setZoom((value) => Math.max(40, value - 10))} className="rounded border border-[var(--hi-border)] p-1.5"><ZoomOut size={14} /></button>
          <span className="w-10 text-center text-[10px] text-[var(--hi-text-muted)]">{zoom}%</span>
          <button type="button" title="Zoom in" onClick={() => setZoom((value) => Math.min(200, value + 10))} className="rounded border border-[var(--hi-border)] p-1.5"><ZoomIn size={14} /></button>
          <button type="button" onClick={exportSvg} className="ml-1 rounded border border-[var(--hi-border)] px-2 py-1">Export SVG</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2" aria-label="Vector tools">
          {TOOLS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" title={label} aria-pressed={tool === id} onClick={() => setTool(id)} className={`flex h-10 w-10 items-center justify-center rounded-lg ${tool === id ? 'bg-[var(--hi-navy-accent)] text-white' : 'text-[var(--hi-text-muted)] hover:bg-white/5'}`}><Icon size={17} /></button>
          ))}
        </nav>

        <main className="relative min-w-0 flex-1 overflow-auto bg-[var(--hi-bg-raised)] p-5">
          <div className="mx-auto" style={{ width: `${zoom}%`, minWidth: 320 }}>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${doc.state.width} ${doc.state.height}`}
              width="100%"
              className="block select-none rounded-sm bg-white shadow-xl"
              style={{ aspectRatio: `${doc.state.width} / ${doc.state.height}`, touchAction: 'none', cursor: tool === 'select' ? 'default' : 'crosshair' }}
              onPointerDown={(event) => void onPointerDown(event)}
              onPointerMove={onPointerMove}
              onPointerUp={(event) => void onPointerUp(event)}
              onPointerCancel={() => { startRef.current = null; dragRef.current = null; setDrawBox(null); setDragPreview(null); }}
            >
              <defs>
                <pattern id="vector-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                </pattern>
              </defs>
              {showGrid && <rect width={doc.state.width} height={doc.state.height} fill="url(#vector-grid)" />}
              {doc.state.shapes.map((shape) => {
                const drag = dragPreview?.id === shape.id ? dragPreview : null;
                const x = shape.x + (drag?.dx ?? 0);
                const y = shape.y + (drag?.dy ?? 0);
                return (
                  <g key={shape.id} data-shape-id={shape.id} transform={`translate(${x} ${y})`} opacity={drag ? 0.8 : 1}>
                    {shape.kind === 'rect' && <rect x={0} y={0} width={shape.w} height={shape.h} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.strokeWidth} />}
                    {shape.kind === 'ellipse' && <ellipse cx={shape.w / 2} cy={shape.h / 2} rx={shape.w / 2} ry={shape.h / 2} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.strokeWidth} />}
                    {shape.kind === 'line' && <line x1={0} y1={0} x2={shape.w} y2={shape.h} stroke={shape.stroke} strokeWidth={shape.strokeWidth} />}
                    {shape.kind === 'text' && <text x={0} y={Math.max(18, shape.h)} fill={shape.fill} fontSize={Math.max(16, shape.h)} fontFamily="Inter, Arial, sans-serif">{shape.text ?? ''}</text>}
                    {selectedId === shape.id && <rect x={-5} y={-5} width={shape.w + 10} height={shape.h + 10} fill="none" stroke="#2563eb" strokeWidth="1" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
                  </g>
                );
              })}
              {drawBox && <rect x={drawBox.x} y={drawBox.y} width={drawBox.w} height={drawBox.h} fill="#2563eb22" stroke="#2563eb" strokeWidth="1" strokeDasharray="4 3" pointerEvents="none" />}
              {ghostShapes.map((shape, index) => (
                <rect key={`ghost-${index}`} x={shape.x ?? 40} y={shape.y ?? 40} width={shape.w ?? 80} height={shape.h ?? 80} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none" />
              ))}
            </svg>
          </div>
          <div className="pointer-events-none absolute left-4 top-4 rounded border border-[var(--hi-border)] bg-[var(--hi-bg)]/90 px-2 py-1 text-[10px] text-[var(--hi-text-muted)]">
            {doc.state.width} × {doc.state.height} · {doc.state.shapes.length} layers · {tool}
          </div>
        </main>

        <aside className="w-72 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] p-3 text-xs">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Layers</div>
          <div className="mb-4 space-y-1">
            {doc.state.shapes.slice().reverse().map((shape) => (
              <button key={shape.id} type="button" onClick={() => setSelectedId(shape.id)} className={`flex w-full items-center justify-between rounded border px-2 py-1.5 text-left ${selected?.id === shape.id ? 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-accent)]/10' : 'border-[var(--hi-border)]'}`}>
                <span className="truncate">{shape.kind}{shape.text ? ` · ${shape.text}` : ''}</span>
                <span className="ml-2 h-3 w-3 rounded-sm border border-black/20" style={{ background: shape.fill === 'none' ? 'transparent' : shape.fill }} />
              </button>
            ))}
          </div>
          {selected ? (
            <>
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
                <span>Inspector</span><span>{selected.kind}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {NUMERIC_FIELDS.map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-[10px] text-[var(--hi-text-muted)]">
                    {field}
                    <input type="number" value={drafts[`${selected.id}:${field}`] ?? String(selected[field])} onChange={(event) => setDrafts((previous) => ({ ...previous, [`${selected.id}:${field}`]: event.target.value }))} onBlur={(event) => void setField(field, event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void setField(field, event.currentTarget.value); }} className="rounded border border-[var(--hi-border)] bg-transparent px-2 py-1 text-[var(--hi-text)]" />
                  </label>
                ))}
                {(['fill', 'stroke'] as const).map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-[10px] text-[var(--hi-text-muted)]">
                    {field}
                    <div className="flex gap-1">
                      <input type="color" value={selected[field] === 'none' ? '#ffffff' : selected[field]} onChange={(event) => void setField(field, event.target.value)} className="h-7 w-8 rounded border border-[var(--hi-border)] bg-transparent" />
                      <input type="text" value={drafts[`${selected.id}:${field}`] ?? selected[field]} onChange={(event) => setDrafts((previous) => ({ ...previous, [`${selected.id}:${field}`]: event.target.value }))} onBlur={(event) => void setField(field, event.target.value)} className="min-w-0 flex-1 rounded border border-[var(--hi-border)] bg-transparent px-2 py-1 text-[var(--hi-text)]" />
                    </div>
                  </label>
                ))}
              </div>
              {selected.kind === 'text' && (
                <label className="mt-2 flex flex-col gap-1 text-[10px] text-[var(--hi-text-muted)]">
                  text
                  <input type="text" value={drafts[`${selected.id}:text`] ?? selected.text ?? ''} onChange={(event) => setDrafts((previous) => ({ ...previous, [`${selected.id}:text`]: event.target.value }))} onBlur={(event) => void setField('text', event.target.value)} className="rounded border border-[var(--hi-border)] bg-transparent px-2 py-1 text-[var(--hi-text)]" />
                </label>
              )}
              <button type="button" onClick={() => { void doc.execute('vector.removeShape', { id: selected.id }); setSelectedId(null); }} className="mt-3 w-full rounded border border-[var(--hi-border)] px-2 py-1.5 hover:border-red-500">Remove layer</button>
            </>
          ) : (
            <p className="text-[11px] text-[var(--hi-text-muted)]">Draw a shape or select a layer to edit it.</p>
          )}
        </aside>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-[var(--hi-border)] px-3 py-1.5 text-[10px] text-[var(--hi-text-muted)]">
        <span>{doc.state.shapes.length} layers · {tool} · zoom {zoom}%</span>
        {ghost.suggestion || ghost.status === 'thinking' ? (
          <GhostHintBar suggestion={ghost.suggestion} status={ghost.status} isLocal={ghost.isLocal} onAccept={() => void ghost.accept()} onRefresh={ghost.refresh} onDismiss={ghost.dismiss} />
        ) : <span>Ghost · {tool === 'select' ? 'drag selected shapes' : 'drag to draw'}</span>}
      </div>
    </div>
  );
};
