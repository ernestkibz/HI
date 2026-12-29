import { useEffect, useRef, useState } from 'react';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import {
  DEFAULT_FILTER,
  FILTER_GALLERY,
  type FilterSettings,
} from '../lib/filters';
import {
  DEFAULT_ADJUSTMENTS,
  flattenPipeline,
  imageFrom,
  selectionMask,
  shapeMask,
  type Adjustments,
  type BlendMode,
  type MaskShape,
  type RgbaImage,
  type SelectionRegion,
  type SelectionShape,
} from '../lib/raster';

const MAX_EDIT_DIMENSION = 1200;

async function decodeImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

function toImageData(pixels: RgbaImage): ImageData {
  const copy = new Uint8ClampedArray(pixels.width * pixels.height * 4);
  copy.set(pixels.data);
  return new ImageData(copy, pixels.width, pixels.height);
}

function canvasBase64(width: number, height: number, pixels?: RgbaImage): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot render a 2D canvas.');
  if (pixels) context.putImageData(toImageData(pixels), 0, 0);
  return canvas.toDataURL('image/png').split(',')[1];
}

/** Raster editor (S9 DS-1..DS-4): pixel adjustments, transforms and layers with masks. */
export function RasterEditor({
  assetPath,
  onSaved,
}: {
  assetPath: string | null;
  onSaved?: () => void;
}) {
  const { notify } = useApp();
  const [original, setOriginal] = useState<RgbaImage | null>(null);
  const [adjustments, setAdjustments] = useState<Adjustments>(DEFAULT_ADJUSTMENTS);
  const [geometry, setGeometry] = useState<{
    rotate: 0 | 90 | 180 | 270;
    flipHorizontal: boolean;
    flipVertical: boolean;
  }>({ rotate: 0, flipHorizontal: false, flipVertical: false });
  const [layer, setLayer] = useState<{
    enabled: boolean;
    color: string;
    opacity: number;
    blend: BlendMode;
    mask: MaskShape;
  }>({ enabled: true, color: '#4f8cff', opacity: 0.35, blend: 'normal', mask: 'radial' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<RgbaImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<FilterSettings>(DEFAULT_FILTER);
  const [selection, setSelection] = useState<SelectionRegion | null>(null);
  const [selectionShape, setSelectionShape] = useState<SelectionShape>('rectangle');
  const [feather, setFeather] = useState(0);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    setOriginal(null);
    setOutput(null);
    setError(null);
    if (!assetPath) return;
    setLoading(true);
    void (async () => {
      try {
        const b64 = await workspaceStore.readBinary('design', assetPath);
        const image = await decodeImage(`data:image/*;base64,${b64}`);
        if (cancelled) return;
        const scale = Math.min(1, MAX_EDIT_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('This browser cannot render a 2D canvas.');
        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height);
        if (cancelled) return;
        setOriginal(imageFrom(pixels.data, width, height));
        setAdjustments(DEFAULT_ADJUSTMENTS);
        setGeometry({ rotate: 0, flipHorizontal: false, flipVertical: false });
        setFilter(DEFAULT_FILTER);
        setSelection(null);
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

  // Render the non-destructive pipeline after a short debounce while sliders move.
  useEffect(() => {
    if (!original) return;
    const timer = window.setTimeout(() => {
      try {
        setOutput(flattenPipeline(original, adjustments, geometry, layer, selection, filter));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [original, adjustments, geometry, layer, selection, filter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !output) return;
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.putImageData(toImageData(output), 0, 0);
    if (selection) {
      context.save();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2;
      context.setLineDash([6, 4]);
      context.beginPath();
      if (selection.shape === 'ellipse') {
        context.ellipse(
          selection.x + selection.width / 2,
          selection.y + selection.height / 2,
          Math.abs(selection.width) / 2,
          Math.abs(selection.height) / 2,
          0,
          0,
          Math.PI * 2,
        );
      } else {
        context.rect(selection.x, selection.y, selection.width, selection.height);
      }
      context.stroke();
      context.restore();
    }
  }, [output, selection]);

  useEffect(() => {
    setSelection(null);
  }, [geometry]);

  const pointerPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * canvas.width) / Math.max(1, bounds.width),
      y: ((event.clientY - bounds.top) * canvas.height) / Math.max(1, bounds.height),
    };
  };

  const saveEdited = async () => {
    if (!assetPath || !original) return;
    setBusy(true);
    try {
      const rendered =
        output || flattenPipeline(original, adjustments, geometry, layer, selection, filter);
      const b64 = canvasBase64(rendered.width, rendered.height, rendered);
      const target = `${assetPath.replace(/\.[^.]+$/, '')}-edited.png`;
      await workspaceStore.writeBinary('design', target, b64);
      notify('success', 'Raster image saved', target);
      onSaved?.();
    } catch (err) {
      notify('error', 'Could not save raster image', String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportMask = async () => {
    if (!assetPath || !original || layer.mask === 'none') return;
    setBusy(true);
    try {
      const mask = shapeMask(original.width, original.height, layer.mask);
      const b64 = canvasBase64(mask.width, mask.height, mask);
      const target = `${assetPath.replace(/\.[^.]+$/, '')}-${layer.mask}-mask.png`;
      await workspaceStore.writeBinary('design', target, b64);
      notify('success', 'Layer mask exported', target);
      onSaved?.();
    } catch (err) {
      notify('error', 'Could not export mask', String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportSelection = async () => {
    if (!assetPath || !output || !selection) return;
    setBusy(true);
    try {
      const mask = selectionMask(output.width, output.height, selection);
      const b64 = canvasBase64(mask.width, mask.height, mask);
      const target = `${assetPath.replace(/\.[^.]+$/, '')}-selection-mask.png`;
      await workspaceStore.writeBinary('design', target, b64);
      notify('success', 'Selection mask exported', target);
      onSaved?.();
    } catch (err) {
      notify('error', 'Could not export selection mask', String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!assetPath) {
    return (
      <div className="raster-empty">
        <strong>Raster editor</strong>
        <p>Select an image in the Assets module, then return to Raster to edit it.</p>
      </div>
    );
  }

  return (
    <div className="raster-layout">
      <div className="raster-canvas-pane">
        {loading && <p className="pane-message">Opening raster image…</p>}
        {error && (
          <div className="error-card" role="alert">
            {error}
          </div>
        )}
        {!loading && original && (
          <>
            <canvas
              ref={canvasRef}
              className="raster-canvas"
              aria-label="Raster editor preview"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                const point = pointerPoint(event);
                dragRef.current = point;
                setSelection({
                  shape: selectionShape,
                  x: point.x,
                  y: point.y,
                  width: 0,
                  height: 0,
                  feather,
                });
              }}
              onPointerMove={(event) => {
                const start = dragRef.current;
                if (!start) return;
                const point = pointerPoint(event);
                const x = Math.min(start.x, point.x);
                const y = Math.min(start.y, point.y);
                setSelection({
                  shape: selectionShape,
                  x,
                  y,
                  width: Math.abs(point.x - start.x),
                  height: Math.abs(point.y - start.y),
                  feather,
                });
              }}
              onPointerUp={(event) => {
                const start = dragRef.current;
                dragRef.current = null;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                if (!start || !selection || selection.width < 2 || selection.height < 2) {
                  setSelection(null);
                }
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
            />
            <div className="raster-canvas-meta">
              <span>{assetPath}</span>
              {output && (
                <span>
                  {output.width} × {output.height}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      <aside className="raster-controls">
        <section>
          <div className="eyebrow">Colour and filter</div>
          <label className="raster-slider">
            <span>Brightness</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={adjustments.brightness}
              onChange={(event) =>
                setAdjustments((current) => ({ ...current, brightness: Number(event.target.value) }))
              }
            />
            <output>{adjustments.brightness}</output>
          </label>
          <label className="raster-slider">
            <span>Contrast</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={adjustments.contrast}
              onChange={(event) =>
                setAdjustments((current) => ({ ...current, contrast: Number(event.target.value) }))
              }
            />
            <output>{adjustments.contrast}</output>
          </label>
          <label className="raster-slider">
            <span>Saturation</span>
            <input
              type="range"
              min={0}
              max={200}
              value={adjustments.saturation}
              onChange={(event) =>
                setAdjustments((current) => ({ ...current, saturation: Number(event.target.value) }))
              }
            />
            <output>{adjustments.saturation}%</output>
          </label>
          <label className="raster-slider">
            <span>Blur</span>
            <input
              type="range"
              min={0}
              max={8}
              value={adjustments.blur}
              onChange={(event) =>
                setAdjustments((current) => ({ ...current, blur: Number(event.target.value) }))
              }
            />
            <output>{adjustments.blur}px</output>
          </label>
          <div className="raster-toggles">
            <label>
              <input
                type="checkbox"
                checked={adjustments.grayscale}
                onChange={(event) =>
                  setAdjustments((current) => ({ ...current, grayscale: event.target.checked }))
                }
              />
              Grayscale
            </label>
            <label>
              <input
                type="checkbox"
                checked={adjustments.sepia}
                onChange={(event) =>
                  setAdjustments((current) => ({ ...current, sepia: event.target.checked }))
                }
              />
              Sepia
            </label>
            <label>
              <input
                type="checkbox"
                checked={adjustments.invert}
                onChange={(event) =>
                  setAdjustments((current) => ({ ...current, invert: event.target.checked }))
                }
              />
              Invert
            </label>
          </div>
        </section>

        <section>
          <div className="eyebrow">Geometry</div>
          <div className="raster-button-grid">
            <button
              className="btn ghost small"
              onClick={() =>
                setGeometry((current) => ({
                  ...current,
                  rotate: ((current.rotate + 90) % 360) as 0 | 90 | 180 | 270,
                }))
              }
            >
              Rotate 90° clockwise
            </button>
            <button
              className="btn ghost small"
              onClick={() =>
                setGeometry((current) => ({ ...current, flipHorizontal: !current.flipHorizontal }))
              }
            >
              Flip {geometry.flipHorizontal ? 'back' : 'horizontally'}
            </button>
            <button
              className="btn ghost small"
              onClick={() =>
                setGeometry((current) => ({ ...current, flipVertical: !current.flipVertical }))
              }
            >
              Flip {geometry.flipVertical ? 'back' : 'vertically'}
            </button>
          </div>
        </section>

        <section>
          <div className="eyebrow">Filter gallery · live preview</div>
          <select
            aria-label="Filter"
            value={filter.kind}
            onChange={(event) =>
              setFilter({ ...filter, kind: event.target.value as FilterSettings['kind'] })
            }
          >
            {FILTER_GALLERY.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
          <p className="muted small-text">
            {FILTER_GALLERY.find((entry) => entry.id === filter.kind)?.detail}
          </p>
          {(filter.kind === 'gaussian' ||
            filter.kind === 'unsharp' ||
            filter.kind === 'motion' ||
            filter.kind === 'median') && (
            <label className="raster-slider">
              <span>{filter.kind === 'motion' ? 'Distance' : 'Radius'}</span>
              <input
                type="range"
                min={filter.kind === 'motion' ? 1 : 0.5}
                max={filter.kind === 'median' ? 3 : 30}
                step={filter.kind === 'median' ? 1 : 0.5}
                value={filter.radius}
                onChange={(event) => setFilter({ ...filter, radius: Number(event.target.value) })}
              />
              <output>{filter.radius}</output>
            </label>
          )}
          {filter.kind === 'unsharp' && (
            <>
              <label className="raster-slider">
                <span>Amount</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={filter.amount}
                  onChange={(event) => setFilter({ ...filter, amount: Number(event.target.value) })}
                />
                <output>{Math.round(filter.amount * 100)}%</output>
              </label>
              <label className="raster-slider">
                <span>Threshold</span>
                <input
                  type="range"
                  min={0}
                  max={255}
                  value={filter.threshold}
                  onChange={(event) => setFilter({ ...filter, threshold: Number(event.target.value) })}
                />
                <output>{filter.threshold}</output>
              </label>
            </>
          )}
          {filter.kind === 'motion' && (
            <label className="raster-slider">
              <span>Angle</span>
              <input
                type="range"
                min={0}
                max={179}
                value={filter.angle}
                onChange={(event) => setFilter({ ...filter, angle: Number(event.target.value) })}
              />
              <output>{filter.angle}°</output>
            </label>
          )}
          {filter.kind === 'noise' && (
            <>
              <label className="raster-slider">
                <span>Strength</span>
                <input
                  type="range"
                  min={0}
                  max={128}
                  value={filter.amount}
                  onChange={(event) => setFilter({ ...filter, amount: Number(event.target.value) })}
                />
                <output>{filter.amount}</output>
              </label>
              <label className="raster-toggles">
                <input
                  type="checkbox"
                  checked={filter.monochrome}
                  onChange={(event) => setFilter({ ...filter, monochrome: event.target.checked })}
                />
                <span>Monochromatic</span>
              </label>
            </>
          )}
          {filter.kind === 'posterize' && (
            <label className="raster-slider">
              <span>Levels</span>
              <input
                type="range"
                min={2}
                max={16}
                value={filter.levels}
                onChange={(event) => setFilter({ ...filter, levels: Number(event.target.value) })}
              />
              <output>{filter.levels}</output>
            </label>
          )}
          {filter.kind === 'solarize' && (
            <label className="raster-slider">
              <span>Threshold</span>
              <input
                type="range"
                min={0}
                max={255}
                value={filter.threshold}
                onChange={(event) => setFilter({ ...filter, threshold: Number(event.target.value) })}
              />
              <output>{filter.threshold}</output>
            </label>
          )}
          <p className="muted small-text">
            Preview and PNG export use the same pure filter pipeline; selections restrict the
            filter to their soft-edged mask.
          </p>
        </section>

        <section>
          <div className="eyebrow">Selection</div>
          <p className="muted small-text">Drag on the canvas to select a region.</p>
          <div className="raster-row">
            <select
              value={selectionShape}
              onChange={(event) => setSelectionShape(event.target.value as SelectionShape)}
              aria-label="Selection shape"
            >
              <option value="rectangle">Rectangle</option>
              <option value="ellipse">Ellipse</option>
            </select>
            <label className="raster-toggles">
              <span>Feather</span>
              <input
                type="range"
                min={0}
                max={40}
                value={feather}
                onChange={(event) => setFeather(Number(event.target.value))}
              />
              <output>{feather}px</output>
            </label>
          </div>
          <div className="raster-button-grid">
            <button
              className="btn ghost small"
              disabled={!output}
              onClick={() =>
                output &&
                setSelection({
                  shape: 'rectangle',
                  x: 0,
                  y: 0,
                  width: output.width,
                  height: output.height,
                  feather: 0,
                })
              }
            >
              Select all
            </button>
            <button
              className="btn ghost small"
              disabled={!selection}
              onClick={() => setSelection(null)}
            >
              Clear
            </button>
            <button
              className="btn ghost small"
              disabled={!selection || busy}
              onClick={() => void exportSelection()}
            >
              Export selection mask
            </button>
          </div>
        </section>

        <section>
          <div className="eyebrow">Hi layer · fill + mask</div>
          <label className="raster-toggles">
            <input
              type="checkbox"
              checked={layer.enabled}
              onChange={(event) => setLayer((current) => ({ ...current, enabled: event.target.checked }))}
            />
            Show layer
          </label>
          <div className="raster-row">
            <input
              type="color"
              value={layer.color.slice(0, 7)}
              onChange={(event) => setLayer((current) => ({ ...current, color: event.target.value }))}
              aria-label="Layer colour"
            />
            <select
              value={layer.blend}
              onChange={(event) =>
                setLayer((current) => ({ ...current, blend: event.target.value as BlendMode }))
              }
              aria-label="Layer blend mode"
            >
              <option value="normal">Normal</option>
              <option value="multiply">Multiply</option>
              <option value="screen">Screen</option>
              <option value="overlay">Overlay</option>
            </select>
            <select
              value={layer.mask}
              onChange={(event) =>
                setLayer((current) => ({ ...current, mask: event.target.value as MaskShape }))
              }
              aria-label="Layer mask shape"
            >
              <option value="none">No mask</option>
              <option value="radial">Radial mask</option>
              <option value="linear">Linear mask</option>
            </select>
          </div>
          <label className="raster-slider">
            <span>Opacity</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(layer.opacity * 100)}
              onChange={(event) =>
                setLayer((current) => ({ ...current, opacity: Number(event.target.value) / 100 }))
              }
            />
            <output>{Math.round(layer.opacity * 100)}%</output>
          </label>
          <button
            className="btn ghost small"
            onClick={() => void exportMask()}
            disabled={layer.mask === 'none' || busy}
          >
            Export mask PNG
          </button>
        </section>

        <section className="raster-actions">
          <button
            className="btn ghost small"
            onClick={() => {
              setAdjustments(DEFAULT_ADJUSTMENTS);
              setGeometry({ rotate: 0, flipHorizontal: false, flipVertical: false });
              setLayer({ enabled: true, color: '#4f8cff', opacity: 0.35, blend: 'normal', mask: 'radial' });
              setFilter(DEFAULT_FILTER);
              setSelection(null);
              setFeather(0);
            }}
          >
            Reset pipeline
          </button>
          <button className="btn primary small" onClick={() => void saveEdited()} disabled={busy}>
            {busy ? 'Saving…' : 'Save PNG to workspace'}
          </button>
        </section>
        <p className="muted small-text">
          Edits use HI&apos;s pixel pipeline and export a new PNG in the Design workspace. The source
          file is not overwritten. Images larger than {MAX_EDIT_DIMENSION}px are previewed at reduced
          resolution.
        </p>
      </aside>
    </div>
  );
}
