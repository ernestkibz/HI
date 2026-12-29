import { useEffect, useRef, useState } from 'react';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { stampPoints, type BrushPoint } from '../lib/brush';
import { bytesToBase64, encodeGif } from '../lib/gif';
import { hexToRgba } from '../lib/raster';

const MAX_ANIMATION_DIMENSION = 640;

function freshFrame(width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);
  return new ImageData(data, width, height);
}

/** HI frame animation editor (S9 DS-8, PARTIAL): paint frames, play and export GIF. */
export function AnimationEditor({ assetPath, onSaved }: { assetPath: string | null; onSaved?: () => void }) {
  const { notify } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastRef = useRef<BrushPoint | null>(null);
  const [selected, setSelected] = useState(0);
  const [frameCount, setFrameCount] = useState(0);
  const [size, setSize] = useState({ width: 480, height: 360 });
  const [playing, setPlaying] = useState(false);
  const [fps, setFps] = useState(8);
  const [brushSize, setBrushSize] = useState(10);
  const [color, setColor] = useState('#111827');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        let frame: ImageData;
        if (assetPath) {
          const b64 = await workspaceStore.readBinary('design', assetPath);
          const image = new Image();
          image.src = `data:image/*;base64,${b64}`;
          await image.decode();
          const scale = Math.min(1, MAX_ANIMATION_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
          const width = Math.max(1, Math.round(image.naturalWidth * scale));
          const height = Math.max(1, Math.round(image.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('This browser cannot render a 2D canvas.');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, width, height);
          context.drawImage(image, 0, 0, width, height);
          frame = context.getImageData(0, 0, width, height);
        } else {
          frame = freshFrame(480, 360);
        }
        if (cancelled) return;
        framesRef.current = [frame];
        setSize({ width: frame.width, height: frame.height });
        setSelected(0);
        setFrameCount(1);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [assetPath]);

  const drawFrame = (index: number) => {
    const canvas = canvasRef.current;
    const frame = framesRef.current[index];
    if (!canvas || !frame) return;
    canvas.width = frame.width;
    canvas.height = frame.height;
    canvas.getContext('2d')?.putImageData(frame, 0, 0);
  };

  useEffect(() => {
    drawFrame(selected);
  }, [selected, frameCount]);

  useEffect(() => {
    if (!playing || frameCount < 2) return;
    const timer = window.setInterval(() => {
      setSelected((current) => (current + 1) % frameCount);
    }, Math.max(40, 1000 / fps));
    return () => window.clearInterval(timer);
  }, [playing, frameCount, fps]);

  const pointerPoint = (event: React.PointerEvent<HTMLCanvasElement>): BrushPoint => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * canvas.width) / Math.max(1, bounds.width),
      y: ((event.clientY - bounds.top) * canvas.height) / Math.max(1, bounds.height),
    };
  };

  const dab = (point: BrushPoint) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!context) return;
    const radius = Math.max(0.5, brushSize / 2);
    const [r, g, b] = hexToRgba(color);
    const gradient = context.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    gradient.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, 1)`);
    gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fill();
  };

  const strokeTo = (point: BrushPoint) => {
    if (!lastRef.current) {
      dab(point);
    } else {
      for (const next of stampPoints(lastRef.current, point, brushSize, 0.2)) dab(next);
    }
    lastRef.current = point;
  };

  const commitFrame = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    framesRef.current[selected] = canvas
      .getContext('2d', { willReadFrequently: true })
      ?.getImageData(0, 0, canvas.width, canvas.height) as ImageData;
  };

  const addFrame = (duplicate: boolean) => {
    const current = framesRef.current[selected];
    if (!current) return;
    const frame = duplicate
      ? new ImageData(new Uint8ClampedArray(current.data), current.width, current.height)
      : freshFrame(current.width, current.height);
    const insertAt = selected + 1;
    framesRef.current.splice(insertAt, 0, frame);
    setFrameCount(framesRef.current.length);
    setSelected(insertAt);
  };

  const deleteFrame = () => {
    if (framesRef.current.length <= 1) return;
    framesRef.current.splice(selected, 1);
    const next = Math.min(selected, framesRef.current.length - 1);
    setFrameCount(framesRef.current.length);
    setSelected(next);
  };

  const exportGif = async () => {
    if (framesRef.current.length === 0) return;
    setBusy(true);
    try {
      const bytes = encodeGif(
        framesRef.current.map((frame) => ({
          width: frame.width,
          height: frame.height,
          data: frame.data,
        })),
        1000 / fps,
      );
      const b64 = bytesToBase64(bytes);
      const target = assetPath
        ? `${assetPath.replace(/\.[^.]+$/, '')}-animation.gif`
        : 'animation.gif';
      await workspaceStore.writeBinary('design', target, b64);
      notify('success', 'Animation exported', `${target} · ${framesRef.current.length} frames`);
      onSaved?.();
    } catch (err) {
      notify('error', 'Could not export GIF', String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="raster-layout animation-layout">
      <div className="animation-stage">
        <div className="raster-canvas-pane">
          {error && (
            <div className="error-card" role="alert">
              {error}
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="paint-canvas"
            aria-label="Animation frame canvas"
            onPointerDown={(event) => {
              if (playing) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              drawingRef.current = true;
              lastRef.current = null;
              strokeTo(pointerPoint(event));
            }}
            onPointerMove={(event) => {
              if (drawingRef.current && !playing) strokeTo(pointerPoint(event));
            }}
            onPointerUp={(event) => {
              if (!drawingRef.current) return;
              drawingRef.current = false;
              lastRef.current = null;
              event.currentTarget.releasePointerCapture(event.pointerId);
              commitFrame();
              setFrameCount(framesRef.current.length);
            }}
            onPointerCancel={() => {
              drawingRef.current = false;
              lastRef.current = null;
            }}
          />
          <div className="raster-canvas-meta">
            <span>
              {assetPath ? `Animation over ${assetPath}` : 'Blank animation'} · {size.width} × {size.height}
            </span>
            <span>
              {playing ? 'Playing' : `Frame ${selected + 1} of ${frameCount}`}
            </span>
          </div>
        </div>
        <div className="animation-timeline" aria-label="Animation frames">
          {Array.from({ length: frameCount }, (_, index) => (
            <button
              key={index}
              className={`animation-frame ${selected === index ? 'active' : ''}`}
              onClick={() => {
                setPlaying(false);
                setSelected(index);
              }}
            >
              {index + 1}
            </button>
          ))}
          <button className="btn ghost small" disabled={playing} onClick={() => addFrame(false)}>
            + Frame
          </button>
          <button className="btn ghost small" disabled={playing} onClick={() => addFrame(true)}>
            Duplicate
          </button>
          <button
            className="btn ghost small"
            disabled={playing || frameCount <= 1}
            onClick={deleteFrame}
          >
            Delete
          </button>
        </div>
      </div>

      <aside className="raster-controls">
        <section>
          <div className="eyebrow">Playback</div>
          <div className="raster-actions">
            <button
              className="btn primary small"
              disabled={frameCount < 2}
              onClick={() => setPlaying((current) => !current)}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              className="btn ghost small"
              onClick={() => {
                setPlaying(false);
                drawFrame(selected);
              }}
            >
              Stop
            </button>
          </div>
          <label className="raster-slider">
            <span>Frames/sec</span>
            <input
              type="range"
              min={1}
              max={24}
              value={fps}
              onChange={(event) => setFps(Number(event.target.value))}
            />
            <output>{fps}</output>
          </label>
          <span className="muted small-text">{framesRef.current.length} frame(s) · GIF delay {Math.round(100 / fps)} cs</span>
        </section>

        <section>
          <div className="eyebrow">Draw on frame</div>
          <label className="raster-slider">
            <span>Brush size</span>
            <input
              type="range"
              min={1}
              max={120}
              value={brushSize}
              onChange={(event) => setBrushSize(Number(event.target.value))}
            />
            <output>{brushSize}px</output>
          </label>
          <div className="raster-row">
            <input
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              aria-label="Animation brush colour"
            />
            <span className="muted small-text">Soft round brush</span>
          </div>
        </section>

        <section className="raster-actions">
          <button className="btn primary small" disabled={busy || frameCount === 0} onClick={() => void exportGif()}>
            {busy ? 'Encoding…' : 'Export GIF'}
          </button>
        </section>
        <p className="muted small-text">
          Frames are painted in HI, stored in memory and encoded by HI&apos;s GIF89a writer with a
          216-colour palette. The GIF is saved into the Design workspace; editing frames is capped at
          640px and no source file is overwritten.
        </p>
      </aside>
    </div>
  );
}
