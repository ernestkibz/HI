import { useEffect, useRef, useState } from 'react';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { hexToRgba } from '../lib/raster';
import {
  BRUSH_CONFIG_PATH,
  DEFAULT_BRUSHES,
  brushDabsAt,
  mulberry32,
  parseBrushPresets,
  serializeBrushPresets,
  stabilizePoint,
  stampPoints,
  type BrushDab,
  type BrushPoint,
  type BrushPreset,
  type BrushTip,
} from '../lib/brush';

const MAX_PAINT_DIMENSION = 1200;
const MAX_HISTORY = 8;

function rgbaString(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgba(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** HI dab renderer (S9 DS-5): brush, eraser, undo/redo and reloadable presets. */
export function PaintEditor({ assetPath, onSaved }: { assetPath: string | null; onSaved?: () => void }) {
  const { notify } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<BrushPoint | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const historyIndexRef = useRef(-1);
  const rngRef = useRef(mulberry32(Math.floor(Date.now() % 2147483647)));
  const [historyState, setHistoryState] = useState({ index: -1, count: 0 });
  const [presets, setPresets] = useState<BrushPreset[]>(DEFAULT_BRUSHES);
  const [selectedId, setSelectedId] = useState(DEFAULT_BRUSHES[0].id);
  const [brush, setBrush] = useState<BrushPreset>(DEFAULT_BRUSHES[0]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remember = (canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const history = historyRef.current.slice(0, historyIndexRef.current + 1);
    history.push(image);
    while (history.length > MAX_HISTORY) history.shift();
    historyRef.current = history;
    historyIndexRef.current = history.length - 1;
    setHistoryState({ index: historyIndexRef.current, count: history.length });
  };

  const restoreHistory = (index: number) => {
    const canvas = canvasRef.current;
    const image = historyRef.current[index];
    if (!canvas || !image) return;
    const context = canvas.getContext('2d');
    context?.putImageData(image, 0, 0);
    historyIndexRef.current = index;
    setHistoryState({ index, count: historyRef.current.length });
  };

  useEffect(() => {
    const saved = [...DEFAULT_BRUSHES];
    void (async () => {
      try {
        const text = await workspaceStore.readText('design', BRUSH_CONFIG_PATH);
        const loaded = parseBrushPresets(text);
        saved.splice(0, saved.length, ...loaded);
      } catch {
        /* no saved presets yet */
      }
      setPresets(saved);
      const initial = saved[0] || DEFAULT_BRUSHES[0];
      setSelectedId(initial.id);
      setBrush({ ...initial });
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setLoading(true);
    setError(null);
    historyRef.current = [];
    historyIndexRef.current = -1;
    setHistoryState({ index: -1, count: 0 });
    void (async () => {
      try {
        let width = 1000;
        let height = 700;
        let image: HTMLImageElement | null = null;
        if (assetPath) {
          const b64 = await workspaceStore.readBinary('design', assetPath);
          image = new Image();
          image.src = `data:image/*;base64,${b64}`;
          await image.decode();
          const scale = Math.min(1, MAX_PAINT_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
          width = Math.max(1, Math.round(image.naturalWidth * scale));
          height = Math.max(1, Math.round(image.naturalHeight * scale));
        }
        if (cancelled) return;
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('This browser cannot render a 2D canvas.');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        if (image) context.drawImage(image, 0, 0, width, height);
        remember(canvas);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [assetPath]);

  const pointerPoint = (event: React.PointerEvent<HTMLCanvasElement>): BrushPoint => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * canvas.width) / Math.max(1, bounds.width),
      y: ((event.clientY - bounds.top) * canvas.height) / Math.max(1, bounds.height),
    };
  };

  const dab = (dabs: BrushDab[]) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!context) return;
    for (const item of dabs) {
      context.save();
      context.globalAlpha = item.alpha;
      context.globalCompositeOperation = item.erase ? 'destination-out' : 'source-over';
      const hardness = item.tip === 'round-hard' ? Math.max(0.9, item.hardness) : item.hardness;
      if (item.tip === 'fan') {
        // Fan tip: a row of bristles fanned out along the brush angle.
        const bristles = 5;
        const spread = (item.radius * 2) / bristles;
        for (let index = 0; index < bristles; index += 1) {
          const offset = (index - (bristles - 1) / 2) * spread;
          const radians = (item.angle * Math.PI) / 180;
          const bx = item.x + Math.cos(radians) * offset;
          const by = item.y + Math.sin(radians) * offset;
          context.globalAlpha = item.alpha / bristles + item.alpha * 0.4;
          context.fillStyle = rgbaString(item.color, 1);
          context.beginPath();
          context.arc(bx, by, Math.max(0.5, item.radius / 2.4), 0, Math.PI * 2);
          context.fill();
        }
      } else {
        context.translate(item.x, item.y);
        context.rotate((item.angle * Math.PI) / 180);
        context.scale(1, item.roundness);
        const gradient = context.createRadialGradient(0, 0, 0, 0, 0, item.radius);
        gradient.addColorStop(0, rgbaString(item.color, 1));
        gradient.addColorStop(Math.min(0.999, Math.max(0, hardness)), rgbaString(item.color, 1));
        gradient.addColorStop(1, rgbaString(item.color, 0));
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(0, 0, item.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }
  };

  const drawTo = (point: BrushPoint) => {
    const previous = lastPointRef.current;
    const stabilized = stabilizePoint(previous, point, brush.stabilizer);
    const rng = rngRef.current;
    if (!previous) {
      dab(brushDabsAt(brush, stabilized, rng));
      lastPointRef.current = stabilized;
      return;
    }
    const points = stampPoints(previous, stabilized, brush.size, brush.spacing);
    const dabs: BrushDab[] = [];
    for (const next of points) dabs.push(...brushDabsAt(brush, next, rng));
    dab(dabs);
    lastPointRef.current = stabilized;
  };

  const savePng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true);
    try {
      const b64 = canvas.toDataURL('image/png').split(',')[1];
      const target = assetPath
        ? `${assetPath.replace(/\.[^.]+$/, '')}-paint.png`
        : 'painting.png';
      await workspaceStore.writeBinary('design', target, b64);
      notify('success', 'Painting saved', target);
      onSaved?.();
    } catch (err) {
      notify('error', 'Could not save painting', String(err));
    } finally {
      setBusy(false);
    }
  };

  const savePresets = async () => {
    setBusy(true);
    try {
      const next = presets.map((preset) => (preset.id === selectedId ? { ...brush } : preset));
      const updated = next.length ? next : [brush];
      await workspaceStore.writeText(
        'design',
        BRUSH_CONFIG_PATH,
        serializeBrushPresets(updated),
        true,
      );
      setPresets(updated);
      notify('success', 'Brush preset saved', BRUSH_CONFIG_PATH);
    } catch (err) {
      notify('error', 'Could not save brush preset', String(err));
    } finally {
      setBusy(false);
    }
  };

  const choosePreset = (preset: BrushPreset) => {
    setSelectedId(preset.id);
    setBrush({ ...preset });
  };

  const newPreset = () => {
    const id = `brush-${Date.now().toString(36)}`;
    const preset = { ...brush, id, label: brush.label.trim() || 'Custom brush' };
    setPresets((current) => [...current, preset]);
    setSelectedId(id);
    setBrush(preset);
  };

  const deletePreset = () => {
    if (presets.length <= 1) return;
    const updated = presets.filter((preset) => preset.id !== selectedId);
    setPresets(updated);
    choosePreset(updated[0]);
  };

  return (
    <div className="paint-layout">
      <div className="paint-canvas-pane">
        {error && (
          <div className="error-card" role="alert">
            {error}
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="paint-canvas"
          aria-label="HI paint canvas"
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drawingRef.current = true;
            lastPointRef.current = null;
            drawTo(pointerPoint(event));
          }}
          onPointerMove={(event) => {
            if (drawingRef.current) drawTo(pointerPoint(event));
          }}
          onPointerUp={(event) => {
            if (!drawingRef.current) return;
            drawingRef.current = false;
            lastPointRef.current = null;
            event.currentTarget.releasePointerCapture(event.pointerId);
            remember(event.currentTarget);
          }}
          onPointerCancel={() => {
            drawingRef.current = false;
            lastPointRef.current = null;
          }}
        />
        <div className="raster-canvas-meta">
          <span>{assetPath ? `Painting over ${assetPath}` : 'Blank painting'}</span>
          <span>{loading ? 'Preparing canvas…' : 'Pointer drag to paint'}</span>
        </div>
      </div>

      <aside className="raster-controls">
        <section>
          <div className="eyebrow">Brush presets</div>
          <div className="paint-presets">
            {presets.map((preset) => (
              <button
                key={preset.id}
                className={`btn ghost small ${selectedId === preset.id ? 'active' : ''}`}
                onClick={() => choosePreset(preset)}
                title={`${preset.size}px · ${Math.round(preset.hardness * 100)}% hard`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <label className="raster-slider">
            <span>Size</span>
            <input
              type="range"
              min={1}
              max={400}
              value={brush.size}
              onChange={(event) =>
                setBrush((current) => ({ ...current, size: Number(event.target.value) }))
              }
            />
            <output>{brush.size}px</output>
          </label>
          <label className="raster-slider">
            <span>Hardness</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(brush.hardness * 100)}
              onChange={(event) =>
                setBrush((current) => ({ ...current, hardness: Number(event.target.value) / 100 }))
              }
            />
            <output>{Math.round(brush.hardness * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Opacity</span>
            <input
              type="range"
              min={1}
              max={100}
              value={Math.round(brush.opacity * 100)}
              onChange={(event) =>
                setBrush((current) => ({ ...current, opacity: Number(event.target.value) / 100 }))
              }
            />
            <output>{Math.round(brush.opacity * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Spacing</span>
            <input
              type="range"
              min={5}
              max={200}
              value={Math.round(brush.spacing * 100)}
              onChange={(event) =>
                setBrush((current) => ({ ...current, spacing: Number(event.target.value) / 100 }))
              }
            />
            <output>{Math.round(brush.spacing * 100)}%</output>
          </label>
          <label className="raster-select">
            <span>Tip</span>
            <select
              value={brush.tip}
              onChange={(event) => setBrush((current) => ({ ...current, tip: event.target.value as BrushTip }))}
            >
              <option value="round-soft">Round soft</option>
              <option value="round-hard">Round hard</option>
              <option value="flat">Flat</option>
              <option value="fan">Fan</option>
            </select>
          </label>
          <label className="raster-slider">
            <span>Flow</span>
            <input
              type="range"
              min={1}
              max={100}
              value={Math.round(brush.flow * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, flow: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.flow * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Angle</span>
            <input
              type="range"
              min={-180}
              max={180}
              value={Math.round(brush.angle)}
              onChange={(event) => setBrush((current) => ({ ...current, angle: Number(event.target.value) }))}
            />
            <output>{Math.round(brush.angle)}°</output>
          </label>
          <label className="raster-slider">
            <span>Roundness</span>
            <input
              type="range"
              min={5}
              max={100}
              value={Math.round(brush.roundness * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, roundness: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.roundness * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Scatter</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(brush.scatter * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, scatter: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.scatter * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Scatter dabs</span>
            <input
              type="range"
              min={1}
              max={8}
              value={brush.scatterCount}
              onChange={(event) => setBrush((current) => ({ ...current, scatterCount: Number(event.target.value) }))}
            />
            <output>{brush.scatterCount}</output>
          </label>
          <label className="raster-slider">
            <span>Opacity jitter</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(brush.opacityJitter * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, opacityJitter: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.opacityJitter * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Hue jitter</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(brush.hueJitter * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, hueJitter: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.hueJitter * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Brightness jitter</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(brush.brightnessJitter * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, brightnessJitter: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.brightnessJitter * 100)}%</output>
          </label>
          <label className="raster-slider">
            <span>Stabilizer</span>
            <input
              type="range"
              min={0}
              max={95}
              value={Math.round(brush.stabilizer * 100)}
              onChange={(event) => setBrush((current) => ({ ...current, stabilizer: Number(event.target.value) / 100 }))}
            />
            <output>{Math.round(brush.stabilizer * 100)}%</output>
          </label>
          <label className="raster-select">
            <span>Preset name</span>
            <input
              value={brush.label}
              onChange={(event) => setBrush((current) => ({ ...current, label: event.target.value }))}
            />
          </label>
          <div className="raster-row">
            <input
              type="color"
              value={brush.color}
              disabled={brush.erase}
              onChange={(event) => setBrush((current) => ({ ...current, color: event.target.value }))}
              aria-label="Brush colour"
            />
            <label className="raster-toggles">
              <input
                type="checkbox"
                checked={brush.erase}
                onChange={(event) => setBrush((current) => ({ ...current, erase: event.target.checked }))}
              />
              Eraser
            </label>
          </div>
        </section>

        <section className="raster-actions">
          <button
            className="btn ghost small"
            disabled={historyState.index <= 0}
            onClick={() => restoreHistory(historyState.index - 1)}
          >
            Undo
          </button>
          <button
            className="btn ghost small"
            disabled={historyState.index < 0 || historyState.index >= historyState.count - 1}
            onClick={() => restoreHistory(historyState.index + 1)}
          >
            Redo
          </button>
          <button className="btn ghost small" disabled={busy} onClick={() => void savePresets()}>
            Save preset
          </button>
          <button className="btn ghost small" disabled={busy} onClick={newPreset}>
            New preset
          </button>
          <button className="btn ghost small" disabled={busy || presets.length <= 1} onClick={deletePreset}>
            Delete preset
          </button>
          <button className="btn primary small" disabled={busy} onClick={() => void savePng()}>
            {busy ? 'Saving…' : 'Save PNG'}
          </button>
        </section>
        <p className="muted small-text">
          Brush stamps use HI&apos;s own dab renderer. Presets are stored in {BRUSH_CONFIG_PATH};
          undo history is capped at {MAX_HISTORY} strokes. Paint exports a new PNG and never
          overwrites the source image.
        </p>
      </aside>
    </div>
  );
}
