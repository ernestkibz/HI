import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Circle,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  ImagePlus,
  MousePointer2,
  Square,
} from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { GhostHintBar } from '../../components/GhostHintBar';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import {
  drawRasterDocument,
  makeRasterOp,
  rasterDocumentSpec,
  type RasterOp,
} from '../../core/rasterDocument';
import {
  clampGrade,
  gradePixel,
  histogram48,
  NEUTRAL_GRADE,
  type RasterGrade,
  type RasterHistogram,
} from '../../core/rasterProEngine';

type Tool = 'move' | 'brush' | 'eraser' | 'rect' | 'ellipse' | 'eyedrop';
type ExportFormat = 'image/png' | 'image/jpeg' | 'image/webp';

const TOOLS: { id: Tool; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'move', label: 'Move / Select (V)', icon: MousePointer2 },
  { id: 'brush', label: 'Brush (B)', icon: Brush },
  { id: 'eraser', label: 'Eraser (E)', icon: Eraser },
  { id: 'rect', label: 'Rectangle (R)', icon: Square },
  { id: 'ellipse', label: 'Ellipse (O)', icon: Circle },
  { id: 'eyedrop', label: 'Eyedropper (I)', icon: Droplet },
];

const PRESETS: { name: string; grade: RasterGrade }[] = [
  { name: 'Neutral', grade: NEUTRAL_GRADE },
  { name: 'Warm Film', grade: { exposure: 4, contrast: 14, saturation: -6, temperature: 28, highlights: -8, shadows: 10 } },
  { name: 'Cool Mist', grade: { exposure: 8, contrast: -6, saturation: -10, temperature: -24, highlights: 4, shadows: 18 } },
  { name: 'High Key', grade: { exposure: 18, contrast: 8, saturation: -4, temperature: 4, highlights: 20, shadows: 36 } },
  { name: 'Night Grade', grade: { exposure: -18, contrast: 26, saturation: 8, temperature: -12, highlights: -16, shadows: -26 } },
  { name: 'Matte Fade', grade: { exposure: 2, contrast: -14, saturation: -18, temperature: 6, highlights: 8, shadows: 30 } },
];

const GRADE_FIELDS: (keyof RasterGrade)[] = ['exposure', 'contrast', 'saturation', 'temperature', 'highlights', 'shadows'];
const EMPTY_HISTOGRAM: RasterHistogram = {
  r: new Array<number>(48).fill(0),
  g: new Array<number>(48).fill(0),
  b: new Array<number>(48).fill(0),
  luma: new Array<number>(48).fill(0),
};

const HISTOGRAM_CHANNELS: { key: keyof RasterHistogram; color: string; label: string }[] = [
  { key: 'r', color: '#ef4444', label: 'R' },
  { key: 'g', color: '#22c55e', label: 'G' },
  { key: 'b', color: '#3b82f6', label: 'B' },
  { key: 'luma', color: '#e5e7eb', label: 'L' },
];

const HistogramPanel: React.FC<{ data: RasterHistogram }> = ({ data }) => {
  const peak = Math.max(1, ...HISTOGRAM_CHANNELS.flatMap(({ key }) => data[key]));
  return (
    <div className="grid grid-cols-4 gap-2">
      {HISTOGRAM_CHANNELS.map(({ key, color, label }) => (
        <div key={key} className="flex flex-col gap-1">
          <svg viewBox="0 0 48 100" preserveAspectRatio="none" className="h-20 w-full rounded-sm bg-black/40" aria-label={`${label} 48-bin histogram`}>
            {data[key].map((count, index) => {
              const height = Math.max(1, (count / peak) * 96);
              return <rect key={index} x={index + 0.1} y={100 - height} width="0.8" height={height} fill={color} opacity="0.72" />;
            })}
          </svg>
          <span className="text-center text-[9px] text-[var(--hi-text-muted)]">{label}{key === 'luma' ? 'uma' : ''}</span>
        </div>
      ))}
    </div>
  );
};

/** Project-backed photo editor: real pixel tools, six-axis grade, 48-bin histogram and layered shape ops. */
export const HiRasterProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(rasterDocumentSpec);
  const displayRef = useRef<HTMLCanvasElement | null>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [tool, setTool] = useState<Tool>('brush');
  const [color, setColor] = useState('#f97316');
  const [brushSize, setBrushSize] = useState(24);
  const [grade, setGrade] = useState<RasterGrade>(NEUTRAL_GRADE);
  const [preset, setPreset] = useState('Neutral');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/png');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [histogram, setHistogram] = useState<RasterHistogram>(EMPTY_HISTOGRAM);
  const [note, setNote] = useState('Live preview');
  const [history, setHistory] = useState<ImageData[]>([]);
  const [future, setFuture] = useState<ImageData[]>([]);
  const drawingRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const draftRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  const ghost = useGhostSketch({
    workspace: 'raster',
    prompt: 'Propose one restrained tonal grade for the current image. Keep every adjustment between -100 and 100.',
    context: doc ? { grade, width: doc.state.width, height: doc.state.height, operations: doc.state.ops.length } : {},
    enabled: !!doc,
    onAccept: (suggestion) => {
      if (suggestion.workspace !== 'raster') return;
      const adjustments = (suggestion.data.adjustments ?? {}) as Partial<RasterGrade>;
      setGrade(clampGrade(adjustments));
      setPreset('Ghost grade');
    },
  });

  const docState = doc?.state ?? null;
  const visibleState = useMemo(
    () => (docState ? { ...docState, ops: docState.ops.filter((op) => !hidden.has(op.id)) } : null),
    [docState, hidden],
  );

  const rebuildSource = useCallback(() => {
    if (!docState || !sourceRef.current || !visibleState) return;
    const source = sourceRef.current;
    if (source.width !== docState.width) source.width = docState.width;
    if (source.height !== docState.height) source.height = docState.height;
    const context = source.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, source.width, source.height);
    drawRasterDocument(visibleState, context);
  }, [docState, visibleState]);

  const redraw = useCallback(() => {
    const display = displayRef.current;
    const source = sourceRef.current;
    if (!display || !source || !docState) return;
    if (display.width !== docState.width) display.width = docState.width;
    if (display.height !== docState.height) display.height = docState.height;
    const context = display.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, display.width, display.height);
    context.drawImage(source, 0, 0);
    const image = context.getImageData(0, 0, display.width, display.height);
    const data = image.data;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] === 0) continue;
      const [r, g, b] = gradePixel(data[index], data[index + 1], data[index + 2], grade);
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
    }
    context.putImageData(image, 0, 0);
    setHistogram(histogram48(context.getImageData(0, 0, display.width, display.height).data));
  }, [docState, grade]);

  useEffect(() => {
    if (!docState) return;
    rebuildSource();
    redraw();
    // Brush pixels are painted into the source after this document-owned rebuild.
  }, [docState, grade, hidden, rebuildSource, redraw]);

  useEffect(() => {
    if (!doc) return;
    setNote(`${doc.state.width} × ${doc.state.height} · ${doc.state.ops.length} vector layers`);
  }, [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Raster</h2>
          <p className="text-sm opacity-70">Open or create a project to paint a saved image.</p>
        </div>
      </div>
    );
  }

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(doc.state.width - 1, ((event.clientX - rect.left) / rect.width) * doc.state.width)),
      y: Math.max(0, Math.min(doc.state.height - 1, ((event.clientY - rect.top) / rect.height) * doc.state.height)),
    };
  };

  const pushHistory = () => {
    const context = sourceRef.current?.getContext('2d');
    if (!context) return;
    setHistory((previous) => [...previous.slice(-14), context.getImageData(0, 0, doc.state.width, doc.state.height)]);
    setFuture([]);
  };

  const undoStroke = () => {
    const context = sourceRef.current?.getContext('2d');
    const previous = history[history.length - 1];
    if (!context || !previous) return;
    const current = context.getImageData(0, 0, doc.state.width, doc.state.height);
    context.putImageData(previous, 0, 0);
    setHistory((items) => items.slice(0, -1));
    setFuture((items) => [current, ...items]);
    redraw();
    setNote('Stroke undone');
  };

  const redoStroke = () => {
    const context = sourceRef.current?.getContext('2d');
    const next = future[0];
    if (!context || !next) return;
    const current = context.getImageData(0, 0, doc.state.width, doc.state.height);
    context.putImageData(next, 0, 0);
    setHistory((items) => [...items.slice(-14), current]);
    setFuture((items) => items.slice(1));
    redraw();
    setNote('Stroke restored');
  };

  const paint = (x: number, y: number, from?: { x: number; y: number }) => {
    const context = sourceRef.current?.getContext('2d');
    if (!context) return;
    context.save();
    context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = brushSize;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(from?.x ?? x, from?.y ?? y);
    context.lineTo(x, y);
    context.stroke();
    context.beginPath();
    context.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    redraw();
  };

  const onPointerDown = async (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const point = pointFromEvent(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'move') {
      const hit = doc.state.ops.slice().reverse().find((op) => point.x >= op.x && point.x <= op.x + op.w && point.y >= op.y && point.y <= op.y + op.h);
      setSelectedId(hit?.id ?? null);
      return;
    }
    if (tool === 'eyedrop') {
      const context = displayRef.current?.getContext('2d');
      const sample = context?.getImageData(Math.floor(point.x), Math.floor(point.y), 1, 1).data;
      if (sample) setColor(`#${[sample[0], sample[1], sample[2]].map((value) => value.toString(16).padStart(2, '0')).join('')}`);
      return;
    }
    if (tool === 'brush' || tool === 'eraser') {
      pushHistory();
      drawingRef.current = { id: event.pointerId, ...point };
      paint(point.x, point.y);
      return;
    }
    draftRef.current = { x: point.x, y: point.y, w: 0, h: 0 };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointFromEvent(event);
    const drawing = drawingRef.current;
    if (drawing && (tool === 'brush' || tool === 'eraser')) {
      paint(point.x, point.y, drawing);
      drawingRef.current = { id: drawing.id, ...point };
      return;
    }
    const draft = draftRef.current;
    if (draft) {
      draft.w = point.x - draft.x;
      draft.h = point.y - draft.y;
    }
  };

  const onPointerUp = async (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const drawing = drawingRef.current;
    if (drawing) {
      drawingRef.current = null;
      redraw();
      setNote(tool === 'eraser' ? 'Eraser stroke' : `${brushSize}px brush stroke`);
      return;
    }
    const draft = draftRef.current;
    draftRef.current = null;
    if (!draft || (tool !== 'rect' && tool !== 'ellipse')) return;
    const x = Math.min(draft.x, draft.x + draft.w);
    const y = Math.min(draft.y, draft.y + draft.h);
    const w = Math.max(4, Math.abs(draft.w));
    const h = Math.max(4, Math.abs(draft.h));
    const id = `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const base = makeRasterOp(tool, id, doc.state.ops.length);
    await doc.execute('raster.addOp', { op: { ...base, x, y, w, h, color } });
    setSelectedId(id);
    setNote(`${tool} layer added`);
  };

  const setOpField = async (field: keyof RasterOp, raw: string) => {
    if (!selectedId) return;
    if (field === 'color') {
      await doc.execute('raster.updateOp', { id: selectedId, patch: { color: raw } });
      return;
    }
    if (field === 'id' || field === 'kind') return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    await doc.execute('raster.updateOp', { id: selectedId, patch: { [field]: field === 'w' || field === 'h' ? Math.max(1, value) : value } });
  };

  const changeGrade = (field: keyof RasterGrade, raw: string) => {
    setGrade(clampGrade({ ...grade, [field]: Number(raw) }));
    setPreset('Custom');
  };

  const selectPreset = (name: string) => {
    const found = PRESETS.find((item) => item.name === name);
    if (!found) return;
    setGrade(found.grade);
    setPreset(name);
  };

  const importImage = (file: File) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const source = sourceRef.current;
      if (!source) return;
      const context = source.getContext('2d');
      if (!context) return;
      const scale = Math.max(doc.state.width / image.naturalWidth, doc.state.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.drawImage(image, (doc.state.width - width) / 2, (doc.state.height - height) / 2, width, height);
      setHistory([]);
      setFuture([]);
      redraw();
      setNote(`Image opened · ${file.name}`);
      URL.revokeObjectURL(url);
    };
    image.src = url;
  };

  const exportImage = () => {
    displayRef.current?.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const extension = exportFormat === 'image/png' ? 'png' : exportFormat === 'image/jpeg' ? 'jpg' : 'webp';
      link.href = url;
      link.download = `${doc.state.title || 'raster'}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    }, exportFormat, 0.92);
  };

  const selected = doc.state.ops.find((op) => op.id === selectedId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--hi-border)] px-3 py-2 text-xs">
        <span className="mr-1 text-sm font-bold">{doc.state.title}</span>
        <button type="button" onClick={() => void doc.undo()} disabled={!doc.canUndo} className="rounded border border-[var(--hi-border)] px-2 py-1 disabled:opacity-40">Undo</button>
        <button type="button" onClick={() => void doc.redo()} disabled={!doc.canRedo} className="rounded border border-[var(--hi-border)] px-2 py-1 disabled:opacity-40">Redo</button>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        <button type="button" onClick={undoStroke} disabled={history.length === 0} className="rounded border border-[var(--hi-border)] px-2 py-1 text-[10px] disabled:opacity-40">Undo stroke</button>
        <button type="button" onClick={redoStroke} disabled={future.length === 0} className="rounded border border-[var(--hi-border)] px-2 py-1 text-[10px] disabled:opacity-40">Redo stroke</button>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) importImage(file); event.target.value = ''; }} />
        <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded border border-[var(--hi-border)] px-2 py-1"><ImagePlus size={13} /> Open Image</button>
        <div className="ml-auto flex items-center gap-1.5">
          <select value={exportFormat} onChange={(event) => setExportFormat(event.target.value as ExportFormat)} aria-label="Export format" className="rounded border border-[var(--hi-border)] bg-[var(--hi-bg)] px-2 py-1">
            <option value="image/png">PNG</option>
            <option value="image/jpeg">JPG</option>
            <option value="image/webp">WebP</option>
          </select>
          <button type="button" onClick={exportImage} className="rounded border border-[var(--hi-border)] px-2 py-1">Export image</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2" aria-label="Raster tools">
          {TOOLS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" title={label} aria-pressed={tool === id} onClick={() => setTool(id)} className={`flex h-10 w-10 items-center justify-center rounded-lg ${tool === id ? 'bg-[var(--hi-navy-accent)] text-white' : 'text-[var(--hi-text-muted)] hover:bg-white/5'}`}><Icon size={17} /></button>
          ))}
          <div className="mt-auto flex flex-col items-center gap-2 border-t border-[var(--hi-border)] pt-3">
            <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Brush color" className="h-8 w-8 cursor-pointer rounded border border-[var(--hi-border)] bg-transparent" />
            <span className="text-[9px] text-[var(--hi-text-muted)]">{brushSize}px</span>
          </div>
        </nav>

        <main className="flex min-w-0 flex-1 flex-col items-center justify-center overflow-auto bg-[var(--hi-bg-raised)] p-6" style={{ backgroundImage: 'linear-gradient(45deg, rgba(127,127,127,.08) 25%, transparent 25%), linear-gradient(-45deg, rgba(127,127,127,.08) 25%, transparent 25%)', backgroundSize: '16px 16px' }}>
          <canvas
            ref={displayRef}
            width={doc.state.width}
            height={doc.state.height}
            className="block max-h-full max-w-full cursor-crosshair rounded-sm bg-black shadow-2xl"
            style={{ width: 'min(100%, 760px)', aspectRatio: `${doc.state.width} / ${doc.state.height}`, touchAction: 'none' }}
            onPointerDown={(event) => void onPointerDown(event)}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => void onPointerUp(event)}
            onPointerCancel={() => { drawingRef.current = null; draftRef.current = null; }}
          />
          <canvas ref={sourceRef} width={doc.state.width} height={doc.state.height} className="hidden" aria-hidden="true" />
          <div className="mt-3 flex items-center gap-4 text-[10px] text-[var(--hi-text-muted)]">
            <span>{doc.state.width} × {doc.state.height}px</span>
            <span>Grade: {preset}</span>
            <span>{tool === 'brush' || tool === 'eraser' ? `${brushSize}px ${color}` : tool}</span>
          </div>
        </main>

        <aside className="w-72 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] p-3 text-xs">
          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
            <span>Histogram · 48 bins</span><span>{histogram.luma.reduce((total, count) => total + count, 0).toLocaleString()} px</span>
          </div>
          <HistogramPanel data={histogram} />

          <div className="mb-2 mt-4 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
            <span>Grade</span>
            <button type="button" onClick={() => { setGrade(NEUTRAL_GRADE); setPreset('Neutral'); }} className="normal-case tracking-normal">Reset</button>
          </div>
          <select value={preset} onChange={(event) => selectPreset(event.target.value)} aria-label="Grade preset" className="mb-2 w-full rounded border border-[var(--hi-border)] bg-[var(--hi-bg)] px-2 py-1.5">
            {[...PRESETS.map((item) => item.name), ...(preset === 'Custom' || preset === 'Ghost grade' ? [preset] : [])].map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <div className="space-y-2">
            {GRADE_FIELDS.map((field) => (
              <label key={field} className="grid grid-cols-[62px_1fr_30px] items-center gap-2 text-[10px] text-[var(--hi-text-muted)]">
                <span className="capitalize">{field}</span>
                <input type="range" min="-100" max="100" value={grade[field]} onChange={(event) => changeGrade(field, event.target.value)} className="h-1 accent-[var(--hi-navy-accent)]" />
                <span className="text-right text-[var(--hi-text)]">{grade[field]}</span>
              </label>
            ))}
          </div>
          <label className="mt-3 grid grid-cols-[62px_1fr_30px] items-center gap-2 text-[10px] text-[var(--hi-text-muted)]">
            <span>Size</span>
            <input type="range" min="4" max="96" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} className="h-1 accent-[var(--hi-navy-accent)]" />
            <span className="text-right text-[var(--hi-text)]">{brushSize}</span>
          </label>

          <div className="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">Layers</div>
          <div className="space-y-1">
            {doc.state.ops.slice().reverse().map((op) => (
              <div key={op.id} className={`flex items-center gap-1 rounded border px-1.5 py-1 ${selectedId === op.id ? 'border-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'}`}>
                <button type="button" aria-label={hidden.has(op.id) ? 'Show layer' : 'Hide layer'} onClick={() => setHidden((previous) => { const next = new Set(previous); if (next.has(op.id)) next.delete(op.id); else next.add(op.id); return next; })} className="p-0.5 text-[var(--hi-text-muted)]">
                  {hidden.has(op.id) ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
                <button type="button" onClick={() => { setTool('move'); setSelectedId(op.id); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="h-3 w-3 rounded-sm border border-black/20" style={{ background: op.color }} />
                  <span className="truncate">{op.kind} · {Math.round(op.w)}×{Math.round(op.h)}</span>
                </button>
              </div>
            ))}
          </div>
          {selected && (
            <div className="mt-3 border-t border-[var(--hi-border)] pt-3">
              <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--hi-text-muted)]"><span>Layer</span><button type="button" onClick={() => { void doc.execute('raster.removeOp', { id: selected.id }); setSelectedId(null); }} className="normal-case tracking-normal hover:text-red-400">Remove</button></div>
              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-[10px] text-[var(--hi-text-muted)]">
                    {field}
                    <input type="number" key={`${selected.id}-${field}-${selected[field]}`} defaultValue={Math.round(selected[field])} onBlur={(event) => void setOpField(field, event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void setOpField(field, event.currentTarget.value); }} className="rounded border border-[var(--hi-border)] bg-transparent px-2 py-1 text-[var(--hi-text)]" />
                  </label>
                ))}
              </div>
              <label className="mt-2 flex items-center gap-2 text-[10px] text-[var(--hi-text-muted)]">
                color
                <input type="color" value={selected.color} onChange={(event) => { setColor(event.target.value); void setOpField('color', event.target.value); }} className="h-7 w-10 rounded border border-[var(--hi-border)] bg-transparent" />
              </label>
            </div>
          )}
        </aside>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-[var(--hi-border)] px-3 py-1.5 text-[10px] text-[var(--hi-text-muted)]">
        <span>{note}</span>
        {ghost.suggestion || ghost.status === 'thinking' ? (
          <GhostHintBar suggestion={ghost.suggestion} status={ghost.status} isLocal={ghost.isLocal} onAccept={() => void ghost.accept()} onRefresh={ghost.refresh} onDismiss={ghost.dismiss} />
        ) : <span>Brush, eraser, shapes and eyedropper work on the live image.</span>}
      </div>
    </div>
  );
};
