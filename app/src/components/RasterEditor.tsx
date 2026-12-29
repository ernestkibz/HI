import { useEffect, useRef, useState } from 'react';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import {
  DEFAULT_ADJUSTMENTS,
  flattenPipeline,
  imageFrom,
  shapeMask,
  type Adjustments,
  type BlendMode,
  type MaskShape,
  type RgbaImage,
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
        setOutput(flattenPipeline(original, adjustments, geometry, layer));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [original, adjustments, geometry, layer]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !output) return;
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext('2d');
    if (context) context.putImageData(toImageData(output), 0, 0);
  }, [output]);

  const saveEdited = async () => {
    if (!assetPath || !original) return;
    setBusy(true);
    try {
      const rendered = output || flattenPipeline(original, adjustments, geometry, layer);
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
            <canvas ref={canvasRef} className="raster-canvas" aria-label="Raster editor preview" />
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
