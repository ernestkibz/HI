import React, { useMemo, useRef, useState } from 'react';
import { Box, Camera, Download, Plus, RotateCcw, Sun, Trash2 } from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  makeRenderSphere,
  renderDocumentSpec,
  type RenderSphere,
} from '../../core/renderDocument';
import {
  CAMERA_PRESETS,
  DEFAULT_CAMERA,
  LIGHTING_MOODS,
  cameraBasis,
  clampCamera,
  hexToRgb,
  orbitCamera,
  projectSphere,
  sanitizeMaterial,
  shadeMaterial,
  sunVector,
  type LightingMood,
  type RenderCamera,
  type SceneLighting,
} from '../../core/renderProEngine';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import { GhostHintBar } from '../../components/GhostHintBar';
import { StudioField, StudioSection, studioButton, studioInput } from '../../components/studio/StudioKit';

const VIEW_W = 960;
const VIEW_H = 600;

function lerpColor(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  return `rgb(${Math.round(r + (target - r) * t)} ${Math.round(g + (target - g) * t)} ${Math.round(b + (target - b) * t)})`;
}

const RenderSvg: React.FC<{
  spheres: RenderSphere[];
  camera: RenderCamera;
  lighting: SceneLighting;
  selectedId: string | null;
  onSelect: (id: string) => void;
}> = ({ spheres, camera, lighting, selectedId, onSelect }) => {
  const projected = useMemo(
    () =>
      spheres
        .map((sphere) => ({ sphere, point: projectSphere(sphere, camera, VIEW_W, VIEW_H) }))
        .filter((item) => item.point.visible)
        .sort((a, b) => b.point.depth - a.point.depth),
    [spheres, camera],
  );
  const sun = sunVector(lighting.azimuth, lighting.elevation);
  const mood = LIGHTING_MOODS[lighting.mood];
  const horizon = VIEW_H * 0.58;

  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="h-full w-full" role="img" aria-label="Interactive 3D look development viewport">
      <defs>
        <linearGradient id="render-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`rgb(${mood.tint[0] * 42} ${mood.tint[1] * 58} ${mood.tint[2] * 92})`} />
          <stop offset="1" stopColor="#dbe7f5" />
        </linearGradient>
        <linearGradient id="render-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d6e2f2" />
          <stop offset="1" stopColor="#9fb2cd" />
        </linearGradient>
        <radialGradient id="render-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        {projected.map(({ sphere }) => {
          const material = sanitizeMaterial(sphere.color, sphere.roughness ?? 0.45, sphere.metalness ?? 0.05);
          const shade = shadeMaterial(sphere.color, { x: 0.42, y: 0.62, z: 0.67 }, sun, lighting, material);
          return (
            <radialGradient key={sphere.id} id={`render-sphere-${sphere.id}`} cx="32%" cy="24%" r="82%">
              <stop offset="0" stopColor={lerpColor(sphere.color, 0.72)} />
              <stop offset="0.45" stopColor={shade} />
              <stop offset="1" stopColor={lerpColor(sphere.color, -0.72)} />
            </radialGradient>
          );
        })}
      </defs>
      <rect width={VIEW_W} height={VIEW_H} fill="url(#render-sky)" />
      <rect y={horizon} width={VIEW_W} height={VIEW_H - horizon} fill="url(#render-floor)" />
      <ellipse cx={VIEW_W / 2} cy={horizon + 8} rx={VIEW_W * 0.55} ry={96} fill="url(#render-glow)" />
      {Array.from({ length: 13 }, (_, index) => {
        const t = index / 12;
        return (
          <line
            key={`grid-v-${index}`}
            x1={VIEW_W / 2 + (t - 0.5) * 1750}
            y1={horizon + 6}
            x2={VIEW_W / 2 + (t - 0.5) * 520}
            y2={VIEW_H}
            stroke="#7890ac"
            strokeOpacity={0.32}
          />
        );
      })}
      {Array.from({ length: 7 }, (_, index) => {
        const t = index / 7;
        const y = horizon + 8 + t * (VIEW_H - horizon);
        return <line key={`grid-h-${index}`} x1="0" x2={VIEW_W} y1={y} y2={y} stroke="#7890ac" strokeOpacity={0.28} />;
      })}
      {projected.map(({ sphere, point }) => (
        <g key={sphere.id}>
          <ellipse cx={point.x + point.radius * 0.45} cy={horizon + point.radius * 1.15} rx={point.radius * 1.15} ry={point.radius * 0.3} fill="#14233d" opacity={0.22} />
          <circle
            cx={point.x}
            cy={point.y}
            r={Math.max(1, point.radius)}
            fill={`url(#render-sphere-${sphere.id})`}
            stroke={sphere.id === selectedId ? '#38bdf8' : '#0f172a55'}
            strokeWidth={sphere.id === selectedId ? 3 : 1}
            className="cursor-pointer"
            onClick={(event) => {
              event.stopPropagation();
              onSelect(sphere.id);
            }}
          />
          <circle
            cx={point.x - point.radius * 0.25}
            cy={point.y - point.radius * 0.32}
            r={point.radius * 0.18}
            fill="#fff"
            opacity={0.28 + (sphere.metalness ?? 0) * 0.4}
            className="pointer-events-none"
          />
          {sphere.id === selectedId && (
            <text x={point.x + point.radius + 8} y={point.y - point.radius} fontSize="11" fill="#0f172a" className="pointer-events-none">
              {sphere.id}
            </text>
          )}
        </g>
      ))}
      <text x="18" y="26" fontSize="11" fill="#172033" opacity="0.65">
        {lighting.mood} · sun {lighting.azimuth}° / {lighting.elevation}° · orbit {Math.round(camera.yaw)}° / {Math.round(camera.pitch)}°
      </text>
    </svg>
  );
};

/** Hi Render: interactive look-dev viewport backed by the saved project scene. */
export const HiRenderProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(renderDocumentSpec);
  const [camera, setCamera] = useState<RenderCamera>(DEFAULT_CAMERA);
  const [lighting, setLighting] = useState<SceneLighting>({ azimuth: 315, elevation: 48, mood: 'Day' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [aspect, setAspect] = useState<'none' | '16:9' | '1:1'>('none');
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const spheres = doc?.state.spheres ?? [];
  const selected = spheres.find((sphere) => sphere.id === selectedId) ?? spheres[0];

  const ghost = useGhostSketch({
    workspace: 'render',
    prompt: 'Suggest a physically plausible material for the selected object and a lighting direction that shows its form.',
    context: {
      title: doc?.state.title ?? '',
      objects: spheres.map((sphere) => ({ id: sphere.id, color: sphere.color, roughness: sphere.roughness, metalness: sphere.metalness })),
      selected: selected?.id ?? null,
      mood: lighting.mood,
    },
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (!doc || suggestion.workspace !== 'render') return;
      const material = suggestion.data.material as { color?: string; roughness?: number; metalness?: number } | undefined;
      const light = suggestion.data.lighting as { azimuth?: number; elevation?: number; mood?: string } | undefined;
      if (material && selected) {
        const safe = sanitizeMaterial(material.color ?? selected.color, material.roughness ?? selected.roughness ?? 0.45, material.metalness ?? selected.metalness ?? 0.05);
        await doc.execute('render.updateSphere', { id: selected.id, patch: { color: safe.color, roughness: safe.roughness, metalness: safe.metalness } });
      }
      if (light) {
        setLighting((current) => ({
          azimuth: Number.isFinite(light.azimuth) ? Number(light.azimuth) : current.azimuth,
          elevation: Number.isFinite(light.elevation) ? mathClamp(Number(light.elevation), 0, 90) : current.elevation,
          mood: (light.mood && light.mood in LIGHTING_MOODS ? light.mood : current.mood) as LightingMood,
        }));
      }
    },
  });

  if (!doc) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Render</h2>
          <p className="text-sm opacity-70">Open or create a project from the project bar above to light and render a saved scene.</p>
        </div>
      </div>
    );
  }

  const updateSphere = async (id: string, patch: Partial<RenderSphere>) => {
    await doc.execute('render.updateSphere', { id, patch });
  };

  const currentSvg = (): string => {
    const sun = sunVector(lighting.azimuth, lighting.elevation);
    const mood = LIGHTING_MOODS[lighting.mood];
    const projected = spheres
      .map((sphere) => ({ sphere, point: projectSphere(sphere, camera, VIEW_W, VIEW_H) }))
      .filter((item) => item.point.visible)
      .sort((a, b) => b.point.depth - a.point.depth);
    const shapes = projected
      .map(({ sphere, point }) => {
        const material = sanitizeMaterial(sphere.color, sphere.roughness ?? 0.45, sphere.metalness ?? 0.05);
        const shade = shadeMaterial(sphere.color, { x: 0.42, y: 0.62, z: 0.67 }, sun, lighting, material);
        return `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${Math.max(1, point.radius).toFixed(1)}" fill="${shade}" stroke="#0f172a" stroke-opacity="0.35" />`;
      })
      .join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${VIEW_W}" height="${VIEW_H}" viewBox="0 0 ${VIEW_W} ${VIEW_H}">
<rect width="${VIEW_W}" height="${VIEW_H}" fill="#dfe8f4" />
<rect y="${VIEW_H * 0.58}" width="${VIEW_W}" height="${VIEW_H * 0.42}" fill="#b7c6da" />
<rect width="${VIEW_W}" height="${VIEW_H}" fill="#ffffff" opacity="${(1 - mood.key) * 0.1}" />
${shapes}
<text x="18" y="26" font-family="sans-serif" font-size="11" fill="#172033">Hi Render · ${escapeXml(doc.state.title)} · ${lighting.mood}</text>
</svg>`;
  };

  const downloadSvg = () => {
    const blob = new Blob([currentSvg()], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${doc.state.title || 'render'}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const svg = currentSvg();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = VIEW_W;
      canvas.height = VIEW_H;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((png) => {
        if (!png) return;
        const link = URL.createObjectURL(png);
        const anchor = document.createElement('a');
        anchor.href = link;
        anchor.download = `${doc.state.title || 'render'}.png`;
        anchor.click();
        URL.revokeObjectURL(link);
      }, 'image/png');
    };
    image.src = url;
  };

  const applyMood = (mood: LightingMood) => {
    const preset = LIGHTING_MOODS[mood];
    setLighting({ mood, azimuth: preset.azimuth, elevation: preset.elevation });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--hi-border)] px-2 py-1.5 text-xs">
        <span className="font-semibold">{doc.state.title}</span>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        {CAMERA_PRESETS.map((preset) => (
          <button key={preset.id} type="button" className={studioButton} onClick={() => setCamera(preset.camera)} title={`Camera preset: ${preset.label}`}>
            {preset.label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        <select value={lighting.mood} onChange={(event) => applyMood(event.target.value as LightingMood)} className={studioInput} aria-label="Lighting mood">
          {(Object.keys(LIGHTING_MOODS) as LightingMood[]).map((mood) => <option key={mood} value={mood}>{mood}</option>)}
        </select>
        <button type="button" className={studioButton} onClick={downloadSvg}><Download className="h-3 w-3" /> SVG</button>
        <button type="button" className={studioButton} onClick={downloadPng}><Download className="h-3 w-3" /> PNG</button>
        <span className="ml-auto text-[10px] text-[var(--hi-text-muted)]">rev {doc.revision}</span>
        <button type="button" className={studioButton} onClick={() => void doc.undo()} disabled={!doc.canUndo}>Undo</button>
        <button type="button" className={studioButton} onClick={() => void doc.redo()} disabled={!doc.canRedo}>Redo</button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2">
          <button
            type="button"
            title="Add sphere"
            aria-label="Add sphere"
            className="flex h-8 w-8 items-center justify-center border border-[var(--hi-border)] text-[var(--hi-navy-accent)]"
            onClick={async () => {
              const id = `sphere-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              await doc.execute('render.addSphere', { sphere: makeRenderSphere(id, spheres.length) });
              setSelectedId(id);
            }}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Remove selected"
            aria-label="Remove selected sphere"
            disabled={!selected}
            className="flex h-8 w-8 items-center justify-center border border-[var(--hi-border)] text-red-600 disabled:opacity-30"
            onClick={() => { if (selected) { void doc.execute('render.removeSphere', { id: selected.id }); setSelectedId(null); } }}
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button type="button" title="Reset camera" aria-label="Reset camera" className="mt-2 flex h-8 w-8 items-center justify-center border border-[var(--hi-border)]" onClick={() => setCamera(DEFAULT_CAMERA)}>
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div
            className={`relative min-h-0 flex-1 overflow-hidden bg-[#dce6f3] ${aspect === '16:9' ? 'p-4' : aspect === '1:1' ? 'p-8' : 'p-2'}`}
            onPointerDown={(event) => {
              dragRef.current = { x: event.clientX, y: event.clientY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!dragRef.current) return;
              const dx = event.clientX - dragRef.current.x;
              const dy = event.clientY - dragRef.current.y;
              dragRef.current = { x: event.clientX, y: event.clientY };
              setCamera((current) => orbitCamera(current, dx * 0.35, -dy * 0.25));
            }}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerCancel={() => { dragRef.current = null; }}
            onWheel={(event) => {
              event.preventDefault();
              setCamera((current) => orbitCamera(current, 0, 0, event.deltaY > 0 ? 1.08 : 0.93));
            }}
          >
            <div className={`mx-auto h-full max-h-full ${aspect === '16:9' ? 'aspect-video' : aspect === '1:1' ? 'aspect-square' : ''} max-w-full overflow-hidden border border-[#9db2ce] bg-[#dce6f3] shadow-[0_10px_35px_rgba(15,23,42,0.16)]`}>
              <RenderSvg spheres={spheres} camera={camera} lighting={lighting} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
            </div>
            {ghost.suggestion?.workspace === 'render' && (
              <div className="pointer-events-none absolute bottom-4 left-4 max-w-sm border-l border-dashed border-[#38bdf8] bg-[#0b1a33]/85 px-3 py-2 text-[11px] italic text-[#dbeafe]">
                {typeof ghost.suggestion.data.summary === 'string' ? ghost.suggestion.data.summary : 'Look-dev suggestion ready.'}
              </div>
            )}
          </div>
          <div className="flex h-9 shrink-0 items-center gap-2 border-t border-[var(--hi-border)] px-2 text-[10px]">
            <span>{spheres.length} objects</span>
            <span>·</span>
            <span>{Math.round(camera.yaw)}° yaw / {Math.round(camera.pitch)}° pitch · {camera.distance.toFixed(1)} m</span>
            <span>·</span>
            <span>unfactored look-dev preview</span>
            <GhostHintBar
              suggestion={ghost.suggestion}
              status={ghost.status}
              isLocal={ghost.isLocal}
              onAccept={() => void ghost.accept()}
              onRefresh={ghost.refresh}
              onDismiss={ghost.dismiss}
              className="ml-auto"
            />
          </div>
        </div>

        <aside className="w-64 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] pb-8">
          <StudioSection title="Scene">
            {spheres.length === 0 && <p className="text-[10px] text-[var(--hi-text-muted)]">No objects. Add a sphere from the left rail.</p>}
            <div className="space-y-1">
              {spheres.map((sphere) => (
                <button
                  key={sphere.id}
                  type="button"
                  onClick={() => setSelectedId(sphere.id)}
                  className={`flex w-full items-center gap-2 border px-2 py-1 text-left text-[10px] ${selected?.id === sphere.id ? 'border-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'}`}
                >
                  <span className="h-3 w-3 rounded-full border border-black/20" style={{ background: sphere.color }} />
                  <span className="truncate">{sphere.id}</span>
                  <span className="ml-auto text-[var(--hi-text-muted)]">r {sphere.r.toFixed(1)}</span>
                </button>
              ))}
            </div>
          </StudioSection>
          {selected && (
            <StudioSection title="Material">
              <div className="mb-2 text-[10px] text-[var(--hi-text-muted)]">{selected.id}</div>
              <StudioField label="Color">
                <div className="flex items-center gap-1">
                  <input type="color" value={selected.color} onChange={(event) => void updateSphere(selected.id, { color: event.target.value })} className="h-7 w-9 border border-[var(--hi-border)] bg-transparent p-0" />
                  <input type="text" value={selected.color} onChange={(event) => void updateSphere(selected.id, { color: event.target.value })} className={`${studioInput} flex-1`} />
                </div>
              </StudioField>
              <StudioField label={`Roughness ${((selected.roughness ?? 0.45) * 100).toFixed(0)}%`}>
                <input type="range" min={0} max={1} step={0.01} value={selected.roughness ?? 0.45} onChange={(event) => void updateSphere(selected.id, { roughness: Number(event.target.value) })} className="w-full accent-[var(--hi-navy-accent)]" />
              </StudioField>
              <StudioField label={`Metalness ${((selected.metalness ?? 0.05) * 100).toFixed(0)}%`}>
                <input type="range" min={0} max={1} step={0.01} value={selected.metalness ?? 0.05} onChange={(event) => void updateSphere(selected.id, { metalness: Number(event.target.value) })} className="w-full accent-[var(--hi-navy-accent)]" />
              </StudioField>
              <div className="grid grid-cols-2 gap-1.5">
                {(['x', 'y', 'z', 'r'] as const).map((field) => (
                  <label key={field}>
                    <span className="mb-0.5 block text-[9.5px] uppercase text-[var(--hi-text-muted)]">{field}</span>
                    <input
                      type="number"
                      step={0.1}
                      value={selected[field]}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value) && (field !== 'r' || value > 0)) void updateSphere(selected.id, { [field]: value });
                      }}
                      className={studioInput}
                    />
                  </label>
                ))}
              </div>
            </StudioSection>
          )}
          <StudioSection title="Sun and output">
            <StudioField label={`Azimuth ${lighting.azimuth}°`}>
              <input type="range" min={0} max={360} value={lighting.azimuth} onChange={(event) => setLighting((current) => ({ ...current, azimuth: Number(event.target.value) }))} className="w-full accent-[var(--hi-navy-accent)]" />
            </StudioField>
            <StudioField label={`Elevation ${lighting.elevation}°`}>
              <input type="range" min={0} max={90} value={lighting.elevation} onChange={(event) => setLighting((current) => ({ ...current, elevation: Number(event.target.value) }))} className="w-full accent-[var(--hi-navy-accent)]" />
            </StudioField>
            <StudioField label="Frame aspect">
              <select value={aspect} onChange={(event) => setAspect(event.target.value as typeof aspect)} className={studioInput}>
                <option value="none">Fit viewport</option>
                <option value="16:9">16:9</option>
                <option value="1:1">1:1</option>
              </select>
            </StudioField>
            <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">Drag to orbit, wheel to zoom, and click a sphere to inspect it. The preview uses deterministic scene shading, not a production render.</p>
          </StudioSection>
        </aside>
      </div>
    </div>
  );
};

function mathClamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[character] ?? character));
}

export default HiRenderProjectWorkspace;
