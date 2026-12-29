import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  Square,
  Crop,
  Droplet,
  Sparkles,
  Download,
  RotateCcw,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Layers,
  Check,
  Wand2,
  Plus,
  Trash2,
} from 'lucide-react';
import rasterAtriumImg from '../../assets/images/raster_studio_hero_1798576704739.jpg';
import { useAiWorkspace } from '../../context/AiWorkspaceContext';

type RasterTool = 'brush' | 'eraser' | 'heal' | 'marquee' | 'crop' | 'rect' | 'eyedrop';
type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

interface RasterLayer {
  id: string;
  name: string;
  visible: boolean;
  blend: BlendMode;
  opacity: number;
}

const INITIAL_RASTER_LAYERS: RasterLayer[] = [
  { id: 'rl-paint', name: 'Retouch Ink Layer', visible: true, blend: 'normal', opacity: 100 },
  { id: 'rl-lut', name: 'Navy Glass Grade', visible: true, blend: 'overlay', opacity: 45 },
  { id: 'rl-bg', name: 'Atrium_Raw_16bit.dng', visible: true, blend: 'normal', opacity: 100 },
];

export const HiRasterWorkspace: React.FC = () => {
  const { settings } = useAiWorkspace();
  const [tool, setTool] = useState<RasterTool>('brush');
  const [brushSize, setBrushSize] = useState(14);
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [brightness, setBrightness] = useState(104);
  const [contrast, setContrast] = useState(112);
  const [saturation, setSaturation] = useState(108);
  const [hueRotate, setHueRotate] = useState(0);
  const [blurPx, setBlurPx] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [curveMid, setCurveMid] = useState(50);
  const [channels, setChannels] = useState({ r: true, g: true, b: true });
  const [layers, setLayers] = useState<RasterLayer[]>(INITIAL_RASTER_LAYERS);
  const [selectedLayerId, setSelectedLayerId] = useState('rl-paint');
  const [compareSplit, setCompareSplit] = useState(false);
  const [splitPct, setSplitPct] = useState(52);
  const [maskActive, setMaskActive] = useState(true);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cropBox, setCropBox] = useState(false);
  const [history, setHistory] = useState<string[]>(['Open Atrium_Raw_16bit.dng', 'Apply Navy Glass LUT', 'Add Skylight Mask']);
  const [toast, setToast] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);

  const paintLayer = layers.find((l) => l.id === 'rl-paint');
  const lutLayer = layers.find((l) => l.id === 'rl-lut');
  const activeLayer = layers.find((l) => l.id === selectedLayerId) ?? layers[0];

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1600);
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = 960;
    c.height = 540;
  }, []);

  const histogramBars = useMemo(() => {
    const bars: number[] = [];
    const shift = (brightness - 100) * 0.6 + (curveMid - 50) * 0.5;
    for (let i = 0; i < 28; i++) {
      const x = (i - (10 + shift * 0.15)) / 5.5;
      const peak1 = Math.exp(-x * x) * 0.72;
      const x2 = (i - (20 + (contrast - 100) * 0.08)) / 4.2;
      const peak2 = Math.exp(-x2 * x2) * 0.55;
      bars.push(Math.min(100, Math.round((peak1 + peak2) * 88 + 6)));
    }
    return bars;
  }, [brightness, contrast, curveMid]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    setIsDrawing(true);
    setStartPt(pt);

    if (tool === 'eyedrop') {
      setBrushColor('#1d4ed8');
      flash('Sampled swatch #1D4ED8');
      setIsDrawing(false);
      return;
    }

    if (tool === 'heal') {
      const grad = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, brushSize * 1.6);
      grad.addColorStop(0, 'rgba(203,213,225,0.45)');
      grad.addColorStop(1, 'rgba(203,213,225,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize * 1.6, 0, Math.PI * 2);
      ctx.fill();
      setHistory((h) => ['Spot Healing Retouch', ...h.slice(0, 7)]);
      flash('Applied healing spot');
      setIsDrawing(false);
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brushSize;
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = brushColor;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = getCanvasPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    if (tool === 'brush' || tool === 'eraser') {
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else if ((tool === 'marquee' || tool === 'rect') && startPt) {
      setMarquee({
        x: Math.min(startPt.x, pt.x),
        y: Math.min(startPt.y, pt.y),
        w: Math.abs(pt.x - startPt.x),
        h: Math.abs(pt.y - startPt.y),
      });
    }
  };

  const onPointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const ctx = canvasRef.current?.getContext('2d');
    if (tool === 'rect' && marquee && ctx) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = brushColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(marquee.x, marquee.y, marquee.w, marquee.h);
      setHistory((h) => ['Draw Shape Overlay', ...h.slice(0, 7)]);
      setMarquee(null);
    } else if (tool === 'brush' || tool === 'eraser') {
      setHistory((h) => [`${tool === 'brush' ? 'Brush' : 'Eraser'} Stroke`, ...h.slice(0, 7)]);
    }
  };

  const channelFilter = `${channels.r ? '' : 'grayscale(1) '}brightness(${brightness + (curveMid - 50) * 0.6}%) contrast(${contrast}%) saturate(${channels.b ? saturation : Math.round(saturation * 0.55)}%) hue-rotate(${hueRotate}deg) blur(${blurPx}px)`;

  const exportManifest = () => {
    const manifest = JSON.stringify({
      format: 'PSD-MANIFEST-JSON',
      resolution: '960x540 (300 ppi master)',
      adjustments: { brightness, contrast, saturation, curveMid, channels },
      maskActive,
      history,
    }, null, 2);
    const blob = new Blob([manifest], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'atrium-retouch-manifest.json';
    a.click();
    URL.revokeObjectURL(a.href);
    flash('Exported PSD manifest');
  };

  return (
    <div className="h-full flex flex-col bg-[#060b14] text-[#edf2fa] select-none overflow-hidden">
      {/* Top Options Bar */}
      <div className="h-10 bg-[#0a1222] border-b border-[#1c2f52] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-3 text-[11px]">
          <span className="font-extrabold uppercase tracking-[0.14em] text-[#38bdf8]">Hi Raster</span>
          <label className="flex items-center gap-1.5 font-mono text-[10px] text-[#b9cde8]">
            Size
            <input type="range" min={2} max={48} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-20 accent-[#38bdf8]" />
            <span>{brushSize}px</span>
          </label>
          <input type="color" value={brushColor} onChange={(e) => setBrushColor(e.target.value)} className="w-6 h-5 border border-[#1c2f52] bg-transparent cursor-pointer" />
          <button
            type="button"
            onClick={() => setCompareSplit((v) => !v)}
            className={`px-2 py-1 border text-[10px] font-mono uppercase cursor-pointer ${compareSplit ? 'border-[#38bdf8] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'}`}
          >
            Compare Wipe
          </button>
          <button
            type="button"
            onClick={() => setCropBox((v) => !v)}
            className={`px-2 py-1 border text-[10px] font-mono uppercase cursor-pointer ${cropBox ? 'border-amber-400 text-amber-300' : 'border-[#1c2f52] text-[#8ea4c6]'}`}
          >
            Crop Frame
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {toast && (
            <span className="text-[10px] font-mono text-[#38bdf8] flex items-center gap-1">
              <Check className="h-3 w-3" /> {toast}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              const ctx = canvasRef.current?.getContext('2d');
              ctx?.clearRect(0, 0, 960, 540);
              setMarquee(null);
              flash('Cleared paint layer');
            }}
            className="h-7 px-2 border border-[#1c2f52] text-[10px] text-[#8ea4c6] hover:text-white cursor-pointer flex items-center gap-1"
          >
            <RotateCcw className="h-3 w-3" /> Clear Ink
          </button>
          <button
            type="button"
            onClick={exportManifest}
            className="h-7 px-2.5 bg-[#1d4ed8] hover:bg-[#3b82f6] text-white text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1"
          >
            <Download className="h-3 w-3" /> Export
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Left Functional Raster Toolbox */}
        <aside className="w-12 bg-[#0a1222] border-r border-[#1c2f52] py-2 flex flex-col items-center gap-1 shrink-0">
          {(
            [
              { id: 'brush', icon: Brush, label: 'Brush Tool (B)' },
              { id: 'eraser', icon: Eraser, label: 'Eraser Tool (E)' },
              { id: 'heal', icon: Wand2, label: 'Spot Healing Brush (J)' },
              { id: 'marquee', icon: Square, label: 'Rectangular Marquee (M)' },
              { id: 'rect', icon: Layers, label: 'Vector Shape Box (U)' },
              { id: 'crop', icon: Crop, label: 'Crop Overlay (C)' },
              { id: 'eyedrop', icon: Droplet, label: 'Eyedropper (I)' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              title={label}
              onClick={() => {
                setTool(id);
                if (id === 'crop') setCropBox(true);
              }}
              className={`w-9 h-9 flex items-center justify-center cursor-pointer ${
                tool === id ? 'bg-[#1d4ed8] text-white' : 'text-[#8ea4c6] hover:bg-[#13223d] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </aside>

        {/* Center Photo + Painting Canvas + Dynamic Ghost Mask */}
        <div className="flex-1 overflow-auto bg-[#040811] flex items-center justify-center p-4">
          <div className="relative w-full max-w-[920px] aspect-[16/9] border border-[#1c2f52] shadow-2xl overflow-hidden bg-black">
            <img
              src={rasterAtriumImg}
              alt="Brutalist concrete atrium studio plate"
              className="absolute inset-0 w-full h-full object-cover transition-[filter,transform]"
              style={{ filter: channelFilter, transform: `rotate(${rotateDeg}deg) scale(${rotateDeg !== 0 ? 1.06 : 1})` }}
            />

            {lutLayer?.visible && (
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#0f2c59]/60 via-transparent to-[#38bdf8]/25"
                style={{ mixBlendMode: lutLayer.blend, opacity: lutLayer.opacity / 100 }}
              />
            )}

            {compareSplit && (
              <div
                className="absolute inset-y-0 left-0 overflow-hidden pointer-events-none border-r-2 border-[#38bdf8]"
                style={{ width: `${splitPct}%` }}
              >
                <img
                  src={rasterAtriumImg}
                  alt="Original raw plate before grading"
                  className="w-full h-full object-cover"
                  style={{ maxWidth: 'none', width: `${10000 / Math.max(5, splitPct)}%` }}
                />
              </div>
            )}

            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
              className="absolute inset-0 w-full h-full cursor-crosshair"
              style={{
                opacity: paintLayer?.visible ? (paintLayer.opacity / 100) : 0,
                mixBlendMode: paintLayer?.blend ?? 'normal',
                pointerEvents: paintLayer?.visible ? 'auto' : 'none',
              }}
            />

            {/* Dynamic Marquee Selection Overlay */}
            {marquee && (
              <div
                className="pointer-events-none absolute border border-dashed border-[#38bdf8] bg-[#38bdf8]/12"
                style={{
                  left: `${(marquee.x / 960) * 100}%`,
                  top: `${(marquee.y / 540) * 100}%`,
                  width: `${(marquee.w / 960) * 100}%`,
                  height: `${(marquee.h / 540) * 100}%`,
                }}
              />
            )}

            {/* Dynamic Crop Rule-of-Thirds Frame */}
            {cropBox && (
              <div className="pointer-events-none absolute inset-[8%] border-2 border-amber-400">
                <div className="absolute left-1/3 inset-y-0 w-px bg-amber-400/50" />
                <div className="absolute left-2/3 inset-y-0 w-px bg-amber-400/50" />
                <div className="absolute top-1/3 inset-x-0 h-px bg-amber-400/50" />
                <div className="absolute top-2/3 inset-x-0 h-px bg-amber-400/50" />
              </div>
            )}

            {/* Dynamic Ghost Mask & Straighten Guides */}
            {settings.ghostMode !== 'hidden' && maskActive && (
              <svg className="pointer-events-none absolute inset-0 w-full h-full" viewBox="0 0 960 540" opacity={settings.ghostOpacity}>
                <polygon
                  points="430,24 890,24 720,210 430,210"
                  fill="rgba(56,189,248,0.08)"
                  stroke="#38bdf8"
                  strokeDasharray="6 5"
                  strokeWidth="1.6"
                />
                <text x="444" y="48" fontSize="13" fontFamily="JetBrains Mono" fill="#edf2fa" fontWeight="700">
                  DYNAMIC MASK · TOOL: {tool.toUpperCase()} · EV {(brightness - 100) / 20 >= 0 ? '+' : ''}{((brightness - 100) / 20).toFixed(2)}
                </text>
                <line x1="330" y1="0" x2="330" y2="540" stroke="#38bdf8" strokeDasharray="4 4" strokeWidth="1" />
                <line x1="650" y1="0" x2="650" y2="540" stroke="#38bdf8" strokeDasharray="4 4" strokeWidth="1" />
              </svg>
            )}

            {compareSplit && (
              <input
                type="range"
                min={10}
                max={90}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                aria-label="Before after comparison split"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 w-56 accent-[#38bdf8] z-10"
              />
            )}

            <button
              type="button"
              onClick={() => {
                setBrightness(100);
                setContrast(116);
                setCurveMid(54);
                flash('Applied skylight recovery curve');
              }}
              className="absolute top-3 left-3 h-7 px-2.5 bg-[#071022]/90 border border-[#38bdf8]/60 text-[#38bdf8] text-[10px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="h-3 w-3" /> Auto-Recover Highlights
            </button>
          </div>
        </div>

        {/* Right Grading / Curves / Channels / History Panel */}
        <aside className="w-[270px] bg-[#0a1222] border-l border-[#1c2f52] p-3 flex flex-col gap-3.5 overflow-y-auto shrink-0 text-[11px]">
          <div>
            <div className="flex justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#38bdf8] mb-1.5">
              <span>Live Histogram · 16-Bit</span>
              <span>sRGB</span>
            </div>
            <div className="h-14 flex items-end gap-[2px] bg-[#060b14] border border-[#1c2f52] p-1">
              {histogramBars.map((h, i) => (
                <div key={i} className="flex-1 bg-gradient-to-t from-[#1d4ed8] to-[#38bdf8]" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6] mb-1">
              <span className="flex items-center gap-1"><SlidersHorizontal className="h-3 w-3 text-[#38bdf8]" /> Curves & Levels</span>
              <span>Mid {curveMid}%</span>
            </div>
            <svg viewBox="0 0 180 68" className="w-full h-14 bg-[#060b14] border border-[#1c2f52] mb-1.5">
              <line x1="0" y1="68" x2="180" y2="0" stroke="#1e3256" strokeDasharray="3 3" />
              <path d={`M 0 68 Q 90 ${68 - curveMid * 0.85} 180 0`} fill="none" stroke="#38bdf8" strokeWidth="2" />
            </svg>
            <input type="range" min={15} max={85} value={curveMid} onChange={(e) => setCurveMid(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
          </div>

          <div className="space-y-2">
            {(
              [
                ['Brightness', brightness, setBrightness, 50, 160, '%'],
                ['Contrast', contrast, setContrast, 60, 180, '%'],
                ['Saturation', saturation, setSaturation, 0, 200, '%'],
                ['Hue Shift', hueRotate, setHueRotate, -180, 180, '°'],
                ['Gaussian Blur', blurPx, setBlurPx, 0, 8, 'px'],
                ['Straighten', rotateDeg, setRotateDeg, -10, 10, '°'],
              ] as const
            ).map(([label, val, setter, min, max, unit]) => (
              <label key={label} className="block">
                <div className="flex justify-between text-[10px] font-mono text-[#b9cde8]">
                  <span>{label}</span>
                  <span>{val}{unit}</span>
                </div>
                <input type="range" min={min} max={max} value={val} onChange={(e) => setter(Number(e.target.value))} className="w-full accent-[#38bdf8]" />
              </label>
            ))}
          </div>

          <div className="flex gap-1 text-[10px] font-mono">
            {(['r', 'g', 'b'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannels((prev) => ({ ...prev, [ch]: !prev[ch] }))}
                className={`flex-1 py-1 border uppercase cursor-pointer ${
                  channels[ch] ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#64748b]'
                }`}
              >
                CH:{ch}
              </button>
            ))}
          </div>

          <div className="border-t border-[#1c2f52] pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              <span>Swatches</span>
              <span className="text-[#38bdf8]">{brushColor.toUpperCase()}</span>
            </div>
            <div className="flex gap-1">
              {['#38bdf8', '#1d4ed8', '#0f2c59', '#f59e0b', '#e2e8f0', '#020617'].map((sw) => (
                <button
                  key={sw}
                  type="button"
                  aria-label={`Select swatch ${sw}`}
                  onClick={() => setBrushColor(sw)}
                  className={`h-5 flex-1 border cursor-pointer ${brushColor.toLowerCase() === sw ? 'border-white' : 'border-[#1c2f52]'}`}
                  style={{ backgroundColor: sw }}
                />
              ))}
            </div>
          </div>

          <div className="border-t border-[#1c2f52] pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              <span>Layers ({layers.length})</span>
              <button
                type="button"
                onClick={() => {
                  const id = `rl-${Date.now()}`;
                  setLayers((prev) => [{ id, name: `Adjustment ${prev.length + 1}`, visible: true, blend: 'normal', opacity: 80 }, ...prev]);
                  setSelectedLayerId(id);
                  flash('Added adjustment layer');
                }}
                className="text-[#38bdf8] flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
            {activeLayer && (
              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                <select
                  value={activeLayer.blend}
                  aria-label="Layer blend mode"
                  onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === activeLayer.id ? { ...l, blend: e.target.value as BlendMode } : l)))}
                  className="bg-[#060b14] border border-[#1c2f52] px-1.5 py-1 text-white"
                >
                  <option value="normal">Normal</option>
                  <option value="multiply">Multiply</option>
                  <option value="screen">Screen</option>
                  <option value="overlay">Overlay</option>
                </select>
                <input
                  type="range"
                  min={0}
                  max={100}
                  aria-label="Layer opacity"
                  value={activeLayer.opacity}
                  onChange={(e) => setLayers((prev) => prev.map((l) => (l.id === activeLayer.id ? { ...l, opacity: Number(e.target.value) } : l)))}
                  className="w-full accent-[#38bdf8]"
                />
              </div>
            )}
            <div className="space-y-1">
              {layers.map((l) => (
                <div
                  key={l.id}
                  onClick={() => setSelectedLayerId(l.id)}
                  className={`px-2 py-1 border flex items-center justify-between gap-1 text-[10px] cursor-pointer ${
                    l.id === selectedLayerId ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  <span className="truncate">{l.name}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-[9px] opacity-70">{l.opacity}%</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLayers((prev) => prev.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)));
                      }}
                    >
                      {l.visible ? <Eye className="h-3 w-3 text-[#38bdf8]" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                    {l.id !== 'rl-bg' && l.id !== 'rl-paint' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLayers((prev) => prev.filter((x) => x.id !== l.id));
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

          <div className="border-t border-[#1c2f52] pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              <span>Layer Mask</span>
              <button type="button" onClick={() => setMaskActive((v) => !v)} className="text-[#38bdf8] flex items-center gap-1 cursor-pointer">
                {maskActive ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {maskActive ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6] pt-1">History ({history.length})</div>
            <div className="space-y-1 max-h-20 overflow-y-auto">
              {history.map((h, i) => (
                <div key={`${h}-${i}`} className={`px-2 py-1 text-[10px] font-mono border ${i === 0 ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#8ea4c6]'}`}>
                  {h}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
