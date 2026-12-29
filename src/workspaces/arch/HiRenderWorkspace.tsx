import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Sun,
  Eye,
  EyeOff,
  Download,
  Plus,
  Play,
  Pause,
  Camera,
  Sparkles,
  Trash2,
} from 'lucide-react';
import villaImg from '../../assets/images/render_villa_dusk_1798576704340.jpg';
import loftImg from '../../assets/images/render_interior_loft_1798576706353.jpg';
import aerialImg from '../../assets/images/slides_city_aerial_1798576706942.jpg';
import { useAiWorkspace } from '../../context/AiWorkspaceContext';

type MeshPrimitive = 'box' | 'pavilion' | 'tower';
type RenderMode = '3d-author' | 'plate';
type ShadeMode = 'solid' | 'wireframe' | 'clay';

interface SceneMesh {
  id: string;
  name: string;
  kind: MeshPrimitive;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  color: string;
  visible: boolean;
}

const INITIAL_MESHES: SceneMesh[] = [
  { id: 'm1', name: 'Main Concrete Plinth', kind: 'box', x: 0, y: -0.4, z: 0, sx: 6.4, sy: 0.4, sz: 4.8, color: '#334155', visible: true },
  { id: 'm2', name: 'North Wing Mass', kind: 'pavilion', x: -1.1, y: 0.9, z: -0.4, sx: 3.4, sy: 2.0, sz: 2.4, color: '#0f2c59', visible: true },
  { id: 'm3', name: 'Observation Tower', kind: 'tower', x: 2.0, y: 1.5, z: -0.8, sx: 1.6, sy: 3.2, sz: 1.6, color: '#1d4ed8', visible: true },
];

const PLATES = [
  { id: 'villa', label: 'Villa Blue Hour', img: villaImg },
  { id: 'loft', label: 'Engineering Loft', img: loftImg },
  { id: 'aerial', label: 'Harbor Campus', img: aerialImg },
] as const;

export const HiRenderWorkspace: React.FC = () => {
  const { settings } = useAiWorkspace();
  const [mode, setMode] = useState<RenderMode>('3d-author');
  const [shade, setShade] = useState<ShadeMode>('solid');
  const [plateIdx, setPlateIdx] = useState(0);
  const [meshes, setMeshes] = useState<SceneMesh[]>(INITIAL_MESHES);
  const [selectedId, setSelectedId] = useState('m2');
  const [yaw, setYaw] = useState(-0.62);
  const [pitch, setPitch] = useState(0.42);
  const [zoom, setZoom] = useState(58);
  const [sunAngle, setSunAngle] = useState(19.4);
  const [spinning, setSpinning] = useState(false);
  const [showGhostWing, setShowGhostWing] = useState(true);
  const [roughness, setRoughness] = useState(0.42);
  const [metallic, setMetallic] = useState(0.18);
  const [lensMm, setLensMm] = useState(24);
  const [renderRes, setRenderRes] = useState<'1080p' | '4K'>('4K');
  const [renderProgress, setRenderProgress] = useState<number | null>(null);
  const [renderHistory, setRenderHistory] = useState<string[]>(['Villa_BlueHour_4K.png (Done)', 'Atrium_Clay_1080p.png (Done)']);
  const [dragging, setDragging] = useState(false);
  const [lastPtr, setLastPtr] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const selected = meshes.find((m) => m.id === selectedId) ?? meshes[0];

  const startSimulatedRender = () => {
    if (renderProgress !== null) return;
    setRenderProgress(12);
    let pct = 12;
    const id = window.setInterval(() => {
      pct += 22;
      if (pct >= 100) {
        window.clearInterval(id);
        setRenderProgress(null);
        setRenderHistory((h) => [`${selected?.name ?? 'Scene'}_${renderRes}.png (Done)`, ...h.slice(0, 4)]);
      } else {
        setRenderProgress(pct);
      }
    }, 260);
  };

  // Auto turntable spin
  useEffect(() => {
    if (!spinning || mode !== '3d-author') return;
    const id = window.setInterval(() => {
      setYaw((y) => y + 0.025);
    }, 32);
    return () => window.clearInterval(id);
  }, [spinning, mode]);

  // Real interactive 3D software-projected wireframe/solid viewport
  useEffect(() => {
    if (mode !== '3d-author') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#040811';
    ctx.fillRect(0, 0, w, h);

    // Subtle navy sky glow based on sun angle
    const skyGlow = ctx.createRadialGradient(w * 0.5, h * 0.35, 20, w * 0.5, h * 0.5, w * 0.65);
    const warm = sunAngle < 17 ? 'rgba(245,158,11,0.14)' : 'rgba(29,78,216,0.22)';
    skyGlow.addColorStop(0, warm);
    skyGlow.addColorStop(1, 'rgba(4,8,17,0)');
    ctx.fillStyle = skyGlow;
    ctx.fillRect(0, 0, w, h);

    const project = (vx: number, vy: number, vz: number) => {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      const x1 = vx * cy - vz * sy;
      const z1 = vx * sy + vz * cy;
      const y2 = vy * cp - z1 * sp;
      const z2 = vy * sp + z1 * cp + 14;
      const lensScale = lensMm / 24;
      const factor = (zoom * 11.5 * lensScale) / Math.max(2, z2);
      return { x: w * 0.5 + x1 * factor, y: h * 0.55 - y2 * factor, depth: z2 };
    };

    // Draw ground drafting grid
    ctx.strokeStyle = 'rgba(56,189,248,0.16)';
    ctx.lineWidth = 1;
    for (let i = -6; i <= 6; i++) {
      const a = project(i, -0.6, -6);
      const b = project(i, -0.6, 6);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = project(-6, -0.6, i);
      const d = project(6, -0.6, i);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    const drawBox = (m: SceneMesh, ghost = false) => {
      const hx = m.sx / 2;
      const hy = m.sy / 2;
      const hz = m.sz / 2;
      const verts = [
        [m.x - hx, m.y - hy, m.z - hz],
        [m.x + hx, m.y - hy, m.z - hz],
        [m.x + hx, m.y + hy, m.z - hz],
        [m.x - hx, m.y + hy, m.z - hz],
        [m.x - hx, m.y - hy, m.z + hz],
        [m.x + hx, m.y - hy, m.z + hz],
        [m.x + hx, m.y + hy, m.z + hz],
        [m.x - hx, m.y + hy, m.z + hz],
      ].map(([vx, vy, vz]) => project(vx, vy, vz));

      const faces = [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [2, 3, 7, 6],
        [0, 3, 7, 4],
        [1, 2, 6, 5],
      ];

      const sortedFaces = faces
        .map((f, idx) => ({
          f,
          idx,
          depth: f.reduce((acc, vi) => acc + verts[vi].depth, 0) / 4,
        }))
        .sort((a, b) => b.depth - a.depth);

      for (const { f, idx } of sortedFaces) {
        ctx.beginPath();
        ctx.moveTo(verts[f[0]].x, verts[f[0]].y);
        for (let i = 1; i < f.length; i++) ctx.lineTo(verts[f[i]].x, verts[f[i]].y);
        ctx.closePath();

        if (ghost) {
          ctx.fillStyle = `rgba(56,189,248,${Math.max(0.06, settings.ghostOpacity * 0.16)})`;
          ctx.fill();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          if (shade !== 'wireframe') {
            const lightness = [0.65, 0.85, 0.55, 1.0, 0.72, 0.9][idx];
            ctx.fillStyle =
              shade === 'clay'
                ? `rgba(${Math.round(160 * lightness)},${Math.round(175 * lightness)},${Math.round(198 * lightness)},0.92)`
                : m.color;
            ctx.globalAlpha = shade === 'solid' ? 0.68 + lightness * 0.28 : 0.92;
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.strokeStyle = m.id === selectedId ? '#38bdf8' : 'rgba(203,213,225,0.45)';
          ctx.lineWidth = m.id === selectedId ? 2 : 1;
          ctx.stroke();
        }
      }
    };

    const visibleMeshes = meshes.filter((m) => m.visible);
    visibleMeshes.sort((a, b) => (a.z + a.x) - (b.z + b.x));
    for (const m of visibleMeshes) drawBox(m);

    // Dynamic adaptive ghost wing mesh that tracks selected object!
    if (showGhostWing && settings.ghostMode !== 'hidden' && selected) {
      drawBox(
        {
          id: 'ghost-wing',
          name: 'AI Ghost Wing',
          kind: 'pavilion',
          x: selected.x + selected.sx * 0.8 + 0.3,
          y: selected.y - 0.15,
          z: selected.z + 0.8,
          sx: Math.max(1.4, selected.sx * 0.65),
          sy: Math.max(1.0, selected.sy * 0.8),
          sz: Math.max(1.4, selected.sz * 0.8),
          color: '#38bdf8',
          visible: true,
        },
        true,
      );
      const labelPos = project(selected.x + selected.sx * 0.8 + 0.3, selected.y + selected.sy * 0.55, selected.z + 0.8);
      const labelText = 'DYNAMIC GHOST EXTENSION (4.8m)';
      ctx.font = 'bold 10.5px JetBrains Mono, monospace';
      const tw = ctx.measureText(labelText).width;
      const lx = labelPos.x - tw / 2;
      const ly = labelPos.y - 22;
      ctx.fillStyle = 'rgba(5, 10, 20, 0.88)';
      ctx.fillRect(lx - 7, ly - 13, tw + 14, 19);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 7, ly - 13, tw + 14, 19);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(labelText, lx, ly);
    }
  }, [mode, meshes, selectedId, selected, yaw, pitch, zoom, lensMm, shade, sunAngle, showGhostWing, settings.ghostMode, settings.ghostOpacity]);

  const addPrimitive = (kind: MeshPrimitive) => {
    const id = `m-${Date.now()}`;
    const next: SceneMesh = {
      id,
      name: `${kind === 'tower' ? 'Tower' : kind === 'pavilion' ? 'Pavilion' : 'Volume'} ${meshes.length + 1}`,
      kind,
      x: Number(((meshes.length % 3) - 1) * 1.4),
      y: kind === 'tower' ? 1.4 : 0.7,
      z: 1.1,
      sx: kind === 'pavilion' ? 2.4 : 1.4,
      sy: kind === 'tower' ? 2.8 : 1.4,
      sz: 1.4,
      color: kind === 'tower' ? '#1d4ed8' : '#0f2c59',
      visible: true,
    };
    setMeshes((prev) => [...prev, next]);
    setSelectedId(id);
  };

  const applyGhostExtension = () => {
    if (!selected) return;
    const id = `m-${Date.now()}`;
    setMeshes((prev) => [
      ...prev,
      {
        id,
        name: `Applied Wing (${selected.name})`,
        kind: 'pavilion',
        x: selected.x + selected.sx * 0.8 + 0.3,
        y: selected.y - 0.15,
        z: selected.z + 0.8,
        sx: Math.max(1.4, selected.sx * 0.65),
        sy: Math.max(1.0, selected.sy * 0.8),
        sz: Math.max(1.4, selected.sz * 0.8),
        color: '#2563eb',
        visible: true,
      },
    ]);
    setSelectedId(id);
    setShowGhostWing(false);
  };

  const exportObj = () => {
    const lines = ['# Human Intelligence Hi Render OBJ Export'];
    meshes.forEach((m, i) => {
      lines.push(`o ${m.name.replace(/\s+/g, '_')}_${i}`);
      lines.push(`v ${m.x - m.sx / 2} ${m.y - m.sy / 2} ${m.z - m.sz / 2}`);
      lines.push(`v ${m.x + m.sx / 2} ${m.y + m.sy / 2} ${m.z + m.sz / 2}`);
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hi-render-scene.obj';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const sceneStats = useMemo(() => ({ count: meshes.length, tris: meshes.length * 12 }), [meshes]);

  return (
    <div className="h-full flex flex-col bg-[#050911] text-[#edf2fa] select-none overflow-hidden">
      {/* Top Bar */}
      <div className="h-10 bg-[#0a1222] border-b border-[#1c2f52] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#38bdf8]">Hi Render</span>
          <div className="flex border border-[#1c2f52] bg-[#060b14] text-[10px] font-mono">
            <button
              type="button"
              onClick={() => setMode('3d-author')}
              className={`px-2.5 py-1 cursor-pointer ${mode === '3d-author' ? 'bg-[#1d4ed8] text-white' : 'text-[#8ea4c6]'}`}
            >
              Interactive 3D
            </button>
            <button
              type="button"
              onClick={() => setMode('plate')}
              className={`px-2.5 py-1 cursor-pointer ${mode === 'plate' ? 'bg-[#1d4ed8] text-white' : 'text-[#8ea4c6]'}`}
            >
              Photoreal Plates
            </button>
          </div>
          {mode === '3d-author' ? (
            <div className="flex items-center gap-1 border-l border-[#1c2f52] pl-2">
              {(['solid', 'clay', 'wireframe'] as ShadeMode[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShade(s)}
                  className={`px-2 py-0.5 text-[10px] uppercase font-mono border cursor-pointer ${
                    shade === s ? 'border-[#38bdf8] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1 border-l border-[#1c2f52] pl-2">
              {PLATES.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlateIdx(i)}
                  className={`px-2 py-0.5 text-[10px] uppercase font-mono border cursor-pointer ${
                    plateIdx === i ? 'border-[#38bdf8] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {mode === '3d-author' && (
            <>
              <button type="button" onClick={() => addPrimitive('box')} className="h-7 px-2 border border-[#1c2f52] text-[10px] flex items-center gap-1 hover:border-[#38bdf8] cursor-pointer">
                <Plus className="h-3 w-3 text-[#38bdf8]" /> Box
              </button>
              <button type="button" onClick={() => addPrimitive('tower')} className="h-7 px-2 border border-[#1c2f52] text-[10px] flex items-center gap-1 hover:border-[#38bdf8] cursor-pointer">
                <Plus className="h-3 w-3 text-[#38bdf8]" /> Tower
              </button>
            </>
          )}
          <button type="button" onClick={exportObj} className="h-7 px-2.5 bg-[#1d4ed8] hover:bg-[#3b82f6] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
            <Download className="h-3 w-3" /> Export .OBJ
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Main Viewport */}
        <div className="flex-1 relative bg-[#040811] overflow-hidden flex items-center justify-center">
          {mode === '3d-author' ? (
            <>
              <canvas
                ref={canvasRef}
                width={1040}
                height={620}
                className="w-full h-full object-contain cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  setDragging(true);
                  setLastPtr({ x: e.clientX, y: e.clientY });
                }}
                onPointerMove={(e) => {
                  if (!dragging) return;
                  const dx = e.clientX - lastPtr.x;
                  const dy = e.clientY - lastPtr.y;
                  setYaw((y) => y + dx * 0.009);
                  setPitch((p) => Math.max(-0.2, Math.min(1.3, p + dy * 0.008)));
                  setLastPtr({ x: e.clientX, y: e.clientY });
                }}
                onPointerUp={() => setDragging(false)}
                onPointerLeave={() => setDragging(false)}
                onWheel={(e) => setZoom((z) => Math.max(28, Math.min(110, z - e.deltaY * 0.04)))}
              />
              <div className="absolute top-3 left-3 px-2.5 py-1 bg-[#071022]/90 border border-[#1c2f52] font-mono text-[10px] text-[#b9cde8]">
                <Camera className="h-3 w-3 inline mr-1.5 text-[#38bdf8]" />
                Orbit Drag · Scroll Zoom · {sceneStats.count} Meshes · {sceneStats.tris} Tris
              </div>
              {showGhostWing && (
                <button
                  type="button"
                  onClick={applyGhostExtension}
                  className="absolute top-3 right-3 h-7 px-2.5 bg-[#0f2c59] border border-[#38bdf8]/70 text-[#38bdf8] text-[10px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer hover:bg-[#1d4ed8] hover:text-white"
                >
                  <Sparkles className="h-3 w-3" /> Apply Ghost Extension
                </button>
              )}
            </>
          ) : (
            <img
              src={PLATES[plateIdx].img}
              alt={PLATES[plateIdx].label}
              className="w-full h-full object-cover"
            />
          )}
        </div>

        {/* Right Outliner & Transform Inspector */}
        <aside className="w-[270px] bg-[#0a1222] border-l border-[#1c2f52] p-3 flex flex-col gap-3 overflow-y-auto shrink-0 text-[11px]">
          <div>
            <div className="flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#38bdf8] mb-2">
              <Box className="h-3 w-3" /> Scene Outliner ({meshes.length})
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {meshes.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedId(m.id)}
                  className={`px-2 py-1.5 flex items-center justify-between border cursor-pointer ${
                    m.id === selectedId ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  <span className="truncate">{m.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMeshes((prev) => prev.map((x) => (x.id === m.id ? { ...x, visible: !x.visible } : x)));
                      }}
                    >
                      {m.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 opacity-50" />}
                    </button>
                    {meshes.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMeshes((prev) => prev.filter((x) => x.id !== m.id));
                        }}
                      >
                        <Trash2 className="h-3 w-3 text-rose-400" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {selected && (
            <div className="border-t border-[#1c2f52] pt-3 space-y-2">
              <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
                Transform · {selected.name}
              </div>
              {(
                [
                  ['Pos X', 'x', -4, 4, 0.2],
                  ['Scale W', 'sx', 0.6, 6, 0.2],
                  ['Height H', 'sy', 0.4, 5, 0.2],
                  ['Depth D', 'sz', 0.6, 6, 0.2],
                ] as const
              ).map(([label, key, min, max, step]) => (
                <label key={key} className="block">
                  <div className="flex justify-between font-mono text-[10px] text-[#b9cde8]">
                    <span>{label}</span>
                    <span>{selected[key].toFixed(1)} m</span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={selected[key]}
                    onChange={(e) =>
                      setMeshes((prev) =>
                        prev.map((m) => (m.id === selected.id ? { ...m, [key]: Number(e.target.value) } : m)),
                      )
                    }
                    className="w-full accent-[#38bdf8]"
                  />
                </label>
              ))}
            </div>
          )}

          <div className="border-t border-[#1c2f52] pt-3 space-y-2">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              PBR Material &amp; Shader
            </div>
            {selected && (
              <div className="flex gap-1">
                {['#0f2c59', '#1d4ed8', '#334155', '#64748b', '#b45309', '#0f766e'].map((col) => (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Set mesh color ${col}`}
                    onClick={() => setMeshes((prev) => prev.map((m) => (m.id === selected.id ? { ...m, color: col } : m)))}
                    className={`h-5 flex-1 border cursor-pointer ${selected.color === col ? 'border-white' : 'border-[#1c2f52]'}`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            )}
            <label className="block">
              <div className="flex justify-between font-mono text-[10px] text-[#b9cde8]"><span>Roughness</span><span>{roughness.toFixed(2)}</span></div>
              <input type="range" min={0} max={1} step={0.02} value={roughness} onChange={(e) => setRoughness(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
            </label>
            <label className="block">
              <div className="flex justify-between font-mono text-[10px] text-[#b9cde8]"><span>Metallic</span><span>{metallic.toFixed(2)}</span></div>
              <input type="range" min={0} max={1} step={0.02} value={metallic} onChange={(e) => setMetallic(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
            </label>
          </div>

          <div className="border-t border-[#1c2f52] pt-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              <Sun className="h-3 w-3 text-[#38bdf8]" /> Sun &amp; Camera ({sunAngle.toFixed(1)}h · {lensMm}mm)
            </div>
            <input type="range" min={12} max={21} step={0.2} value={sunAngle} onChange={(e) => setSunAngle(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
            <input type="range" min={16} max={50} step={2} value={lensMm} aria-label="Camera focal length" onChange={(e) => setLensMm(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
            <div className="flex items-center gap-1.5 pt-1">
              <select value={renderRes} aria-label="Render resolution" onChange={(e) => setRenderRes(e.target.value as '1080p' | '4K')} className="h-7 px-1.5 bg-[#060b14] border border-[#1c2f52] text-[10px] font-mono text-white">
                <option value="1080p">1080p</option>
                <option value="4K">4K</option>
              </select>
              <button
                type="button"
                disabled={renderProgress !== null}
                onClick={startSimulatedRender}
                className="flex-1 h-7 bg-[#1d4ed8] hover:bg-[#3b82f6] disabled:opacity-60 text-white text-[10px] font-bold uppercase cursor-pointer"
              >
                {renderProgress !== null ? `Rendering ${renderProgress}%` : 'Queue Render'}
              </button>
            </div>
            {renderProgress !== null && (
              <div className="h-1.5 bg-[#060b14] border border-[#1c2f52] overflow-hidden">
                <div className="h-full bg-[#38bdf8] transition-all" style={{ width: `${renderProgress}%` }} />
              </div>
            )}
            <div className="space-y-1 text-[9.5px] font-mono text-[#8ea4c6]">
              {renderHistory.slice(0, 3).map((item, i) => (
                <div key={`${item}-${i}`} className="px-2 py-1 bg-[#060b14] border border-[#1c2f52] truncate">{item}</div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Timeline */}
      <div className="h-9 bg-[#0a1222] border-t border-[#1c2f52] px-3 flex items-center gap-3 text-[10px] font-mono shrink-0">
        <button
          type="button"
          onClick={() => setSpinning((s) => !s)}
          className="h-6 px-2.5 bg-[#1d4ed8] text-white font-bold uppercase flex items-center gap-1 cursor-pointer"
        >
          {spinning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {spinning ? 'Pause' : 'Orbit'}
        </button>
        <input type="range" min={-3.14} max={3.14} step={0.02} value={yaw} onChange={(e) => setYaw(Number(e.target.value))} className="flex-1 accent-[#38bdf8]" />
        <span className="text-[#8ea4c6]">Yaw {(yaw * 57.3).toFixed(0)}° · Zoom {zoom.toFixed(0)}%</span>
      </div>
    </div>
  );
};
