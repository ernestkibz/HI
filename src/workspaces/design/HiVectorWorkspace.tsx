import React, { useMemo, useRef, useState } from 'react';
import {
  MousePointer2,
  PenTool,
  Square,
  Circle,
  Grid3x3,
  Download,
  RotateCcw,
  Check,
  Sparkles,
  Layers,
  Combine,
  Printer,
  Plus,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  AlignLeft,
  AlignCenter,
  AlignRight,
  GitBranch,
} from 'lucide-react';
import { useAiWorkspace } from '../../context/AiWorkspaceContext';
import {
  computeVectorDynamicSketch,
  type VectorAnchorPoint,
} from '../../utils/dynamicSketchEngine';

type VectorTool = 'select' | 'pen' | 'rect' | 'ellipse' | 'text';
type ArtboardId = 'mark' | 'icon' | 'print';
type BoolOp = 'none' | 'union' | 'subtract' | 'intersect';

interface VectorLayer {
  id: string;
  name: string;
  kind: 'Path' | 'Text' | 'Component' | 'Guide';
  visible: boolean;
  locked: boolean;
}

const INITIAL_LAYERS: VectorLayer[] = [
  { id: 'lay-mark', name: 'Primary Emblem Path', kind: 'Path', visible: true, locked: false },
  { id: 'lay-type', name: 'Wordmark Lockup', kind: 'Text', visible: true, locked: false },
  { id: 'lay-bool', name: 'Boolean Compound', kind: 'Component', visible: true, locked: false },
  { id: 'lay-phi', name: 'Golden-Ratio Guides', kind: 'Guide', visible: true, locked: true },
];

const INITIAL_NODES: VectorAnchorPoint[] = [
  { id: 'n1', x: 165, y: 210, cx1: 165, cy1: 145, cx2: 165, cy2: 275 },
  { id: 'n2', x: 265, y: 120, cx1: 205, cy1: 120, cx2: 325, cy2: 120 },
  { id: 'n3', x: 365, y: 210, cx1: 365, cy1: 145, cx2: 365, cy2: 275 },
  { id: 'n4', x: 265, y: 315, cx1: 325, cy1: 315, cx2: 205, cy2: 315 },
];

export const HiVectorWorkspace: React.FC = () => {
  const { settings } = useAiWorkspace();
  const [tool, setTool] = useState<VectorTool>('pen');
  const [artboard, setArtboard] = useState<ArtboardId>('mark');
  const [nodes, setNodes] = useState<VectorAnchorPoint[]>(INITIAL_NODES);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('n2');
  const [fillMode, setFillMode] = useState<'solid' | 'gradient'>('gradient');
  const [strokeHex, setStrokeHex] = useState('#38bdf8');
  const [strokeWidth, setStrokeWidth] = useState(3.5);
  const [showGrid, setShowGrid] = useState(true);
  const [showBleed, setShowBleed] = useState(false);
  const [boolOp, setBoolOp] = useState<BoolOp>('none');
  const [layers, setLayers] = useState<VectorLayer[]>(INITIAL_LAYERS);
  const [shapeOpacity, setShapeOpacity] = useState(100);
  const [wordmarkText, setWordmarkText] = useState('Human Intelligence');
  const [wordmarkSize, setWordmarkSize] = useState(34);
  const [wordmarkAlign, setWordmarkAlign] = useState<'start' | 'middle' | 'end'>('start');
  const [prototypeMode, setPrototypeMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{
    nodeId: string;
    part: 'anchor' | 'cx1' | 'cx2';
  } | null>(null);

  const layerVisible = (id: string) => layers.find((l) => l.id === id)?.visible ?? true;
  const layerLocked = (id: string) => layers.find((l) => l.id === id)?.locked ?? false;

  const alignSelectedNodes = (mode: 'left' | 'center' | 'right') => {
    const targetX = mode === 'left' ? 140 : mode === 'right' ? 380 : 265;
    setNodes((prev) => {
      const cx = prev.reduce((s, n) => s + n.x, 0) / Math.max(1, prev.length);
      const dx = targetX - cx;
      return prev.map((n) => ({ ...n, x: Math.round(n.x + dx), cx1: Math.round(n.cx1 + dx), cx2: Math.round(n.cx2 + dx) }));
    });
    flash(`Aligned emblem ${mode}`);
  };

  const svgRef = useRef<SVGSVGElement>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  };

  // REAL-TIME dynamic ghost sketch recalculated on EVERY node drag!
  const dynamicSketch = useMemo(() => computeVectorDynamicSketch(nodes), [nodes]);
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];

  const pathD = useMemo(() => {
    if (nodes.length < 2) return '';
    let d = `M ${nodes[0].x} ${nodes[0].y}`;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      d += ` C ${a.cx2} ${a.cy2}, ${b.cx1} ${b.cy1}, ${b.x} ${b.y}`;
    }
    return `${d} Z`;
  }, [nodes]);

  const toSvgCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 260, y: 220 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 260, y: 220 };
    const local = pt.matrixTransform(ctm.inverse());
    return { x: Math.round(Math.max(20, Math.min(760, local.x))), y: Math.round(Math.max(20, Math.min(440, local.y))) };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const { x, y } = toSvgCoords(e);
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== dragging.nodeId) return n;
        if (dragging.part === 'anchor') {
          const dx = x - n.x;
          const dy = y - n.y;
          return { ...n, x, y, cx1: n.cx1 + dx, cy1: n.cy1 + dy, cx2: n.cx2 + dx, cy2: n.cy2 + dy };
        }
        if (dragging.part === 'cx1') return { ...n, cx1: x, cy1: y };
        return { ...n, cx2: x, cy2: y };
      }),
    );
  };

  const snapSymmetric = () => {
    const cx = dynamicSketch.centerX;
    setNodes((prev) =>
      prev.map((n) => {
        const dist = Math.abs(n.x - cx);
        if (dist < 14) {
          const span = Math.abs(n.cx2 - n.cx1) / 2;
          return { ...n, x: cx, cx1: cx - span, cy1: n.y, cx2: cx + span, cy2: n.y };
        }
        return n;
      }),
    );
    flash('Applied dynamic symmetry & horizontal tangent snap');
  };

  const addAnchorNode = () => {
    const last = nodes[nodes.length - 1];
    const nx = Math.min(700, (last?.x ?? 260) + 55);
    const ny = Math.min(390, (last?.y ?? 220) - 30);
    const id = `n-${Date.now()}`;
    setNodes((prev) => [...prev, { id, x: nx, y: ny, cx1: nx - 35, cy1: ny, cx2: nx + 35, cy2: ny }]);
    setSelectedNodeId(id);
    flash('Added editable cubic Bézier anchor');
  };

  const exportFile = (format: 'svg' | 'json') => {
    const content =
      format === 'svg'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 460"><path d="${pathD}" fill="${fillMode === 'gradient' ? '#0f2c59' : '#081224'}" stroke="${strokeHex}" stroke-width="${strokeWidth}"/></svg>`
        : JSON.stringify({ artboard, nodes, boolOp, strokeHex, strokeWidth, preflight: 'CMYK/ISO Coated v2' }, null, 2);
    const blob = new Blob([content], { type: format === 'svg' ? 'image/svg+xml' : 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `human-intelligence-${artboard}.${format}`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash(`Exported .${format.toUpperCase()}`);
  };

  return (
    <div className="h-full flex flex-col bg-[#060b14] text-[#edf2fa] select-none overflow-hidden">
      {/* Top Vector Studio Bar */}
      <div className="h-10 bg-[#0a1222] border-b border-[#1c2f52] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#38bdf8]">Hi Vector</span>
          <div className="flex border border-[#1c2f52] bg-[#060b14] text-[10px] font-mono">
            {(
              [
                ['mark', 'Artboard 1 · Mark'],
                ['icon', 'Artboard 2 · Icon'],
                ['print', 'Artboard 3 · Print'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setArtboard(id)}
                className={`px-2 py-1 cursor-pointer whitespace-nowrap ${artboard === id ? 'bg-[#1d4ed8] text-white' : 'text-[#8ea4c6] hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 border-l border-[#1c2f52] pl-2">
            {(['none', 'union', 'subtract', 'intersect'] as BoolOp[]).map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => setBoolOp(op)}
                className={`px-2 py-0.5 text-[9.5px] font-mono uppercase border cursor-pointer ${
                  boolOp === op ? 'border-[#38bdf8] bg-[#132a4f] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'
                }`}
              >
                <Combine className="h-2.5 w-2.5 inline mr-1" />
                {op}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {toast && (
            <span className="text-[10px] font-mono text-[#38bdf8] flex items-center gap-1">
              <Check className="h-3 w-3" /> {toast}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`h-7 px-2 border text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1 ${
              showGrid ? 'border-[#38bdf8] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'
            }`}
          >
            <Grid3x3 className="h-3 w-3" /> Grid
          </button>
          <button
            type="button"
            onClick={() => setPrototypeMode((v) => !v)}
            className={`h-7 px-2 border text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1 ${
              prototypeMode ? 'border-[#38bdf8] bg-[#132a4f] text-[#38bdf8]' : 'border-[#1c2f52] text-[#8ea4c6]'
            }`}
          >
            <GitBranch className="h-3 w-3" /> Proto
          </button>
          <button
            type="button"
            onClick={() => setShowBleed((v) => !v)}
            className={`h-7 px-2 border text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1 ${
              showBleed ? 'border-rose-400 text-rose-300' : 'border-[#1c2f52] text-[#8ea4c6]'
            }`}
          >
            <Printer className="h-3 w-3" /> Bleed/CMYK
          </button>
          <button
            type="button"
            onClick={() => exportFile('svg')}
            className="h-7 px-2.5 bg-[#1d4ed8] hover:bg-[#3b82f6] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Download className="h-3 w-3" /> SVG
          </button>
          <button
            type="button"
            onClick={() => exportFile('json')}
            className="h-7 px-2 border border-[#1c2f52] text-[#b9cde8] text-[10px] font-mono hover:text-white cursor-pointer"
          >
            JSON
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Left Vector Toolbox */}
        <aside className="w-12 bg-[#0a1222] border-r border-[#1c2f52] py-2 flex flex-col items-center gap-1 shrink-0">
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Direct Select (A)' },
              { id: 'pen', icon: PenTool, label: 'Bézier Pen Node Tool (P)' },
              { id: 'rect', icon: Square, label: 'Rectangle Tool (M)' },
              { id: 'ellipse', icon: Circle, label: 'Ellipse Tool (L)' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              title={label}
              onClick={() => setTool(id)}
              className={`w-9 h-9 flex items-center justify-center cursor-pointer ${
                tool === id ? 'bg-[#1d4ed8] text-white' : 'text-[#8ea4c6] hover:bg-[#13223d] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
          <button
            type="button"
            title="Add Bézier Anchor"
            onClick={addAnchorNode}
            className="w-9 h-9 flex items-center justify-center text-[#38bdf8] hover:bg-[#13223d] cursor-pointer mt-2"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Reset Nodes"
            onClick={() => {
              setNodes(INITIAL_NODES);
              flash('Reset path geometry');
            }}
            className="mt-auto w-9 h-9 flex items-center justify-center text-[#8ea4c6] hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </aside>

        {/* Interactive Bézier Artboard + Real-Time Dynamic Ghost Sketch */}
        <div className="flex-1 overflow-auto bg-[#040811] flex items-center justify-center p-5 relative">
          <div className="w-full max-w-[820px] shadow-2xl border border-[#1c2f52] bg-white relative">
            <div className="px-3 py-1 bg-[#f3f6fb] border-b border-[#cfd9ea] flex items-center justify-between text-[10px] font-mono text-[#0f2c59]">
              <span>
                {artboard === 'mark' ? 'PRIMARY EMBLEM · 800×460' : artboard === 'icon' ? 'APP ICON · 512×512' : 'PRINT SHEET · A4 CMYK 3mm BLEED'}
              </span>
              <span className="text-[#1d4ed8]">
                Drag cyan squares (anchors) or diamond handles — Dynamic Ghost Sketch adapts live!
              </span>
            </div>

            <svg
              ref={svgRef}
              viewBox="0 0 800 460"
              className="w-full h-auto block cursor-crosshair"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={() => setDragging(null)}
              onPointerLeave={() => setDragging(null)}
            >
              <defs>
                <pattern id="vecGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#dbe5f4" strokeWidth="0.7" />
                </pattern>
                <linearGradient id="hiFillGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#071124" />
                  <stop offset="55%" stopColor="#0f2c59" />
                  <stop offset="100%" stopColor="#1d4ed8" />
                </linearGradient>
              </defs>

              <rect width="800" height="460" fill={showGrid ? 'url(#vecGrid)' : '#ffffff'} />

              {showBleed && (
                <rect
                  x="16"
                  y="16"
                  width="768"
                  height="428"
                  fill="none"
                  stroke="#e11d48"
                  strokeDasharray="6 4"
                  strokeWidth="1.2"
                />
              )}

              {/* LIVE DYNAMIC AI GHOST SKETCH (recomputes continuously on drag!) */}
              {settings.ghostMode !== 'hidden' && layerVisible('lay-phi') && (
                <g opacity={Math.max(0.45, settings.ghostOpacity)} className="pointer-events-none">
                  {/* Dynamic bounding box */}
                  <rect
                    x={dynamicSketch.boundingBox.x}
                    y={dynamicSketch.boundingBox.y}
                    width={dynamicSketch.boundingBox.w}
                    height={dynamicSketch.boundingBox.h}
                    fill="none"
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  {/* Dynamic φ optical ring */}
                  <circle
                    cx={dynamicSketch.centerX}
                    cy={dynamicSketch.centerY}
                    r={dynamicSketch.phiRadius}
                    fill="none"
                    stroke="#0284c7"
                    strokeDasharray="6 4"
                    strokeWidth="1.2"
                  />
                  {/* Dynamic snap & symmetry lines */}
                  {dynamicSketch.snapLines.map((ln, idx) => (
                    <g key={idx}>
                      <line
                        x1={ln.x1}
                        y1={ln.y1}
                        x2={ln.x2}
                        y2={ln.y2}
                        stroke="#0284c7"
                        strokeDasharray="3 3"
                        strokeWidth="0.9"
                      />
                      <text x={ln.x2 + 4} y={ln.y2 + 3} fontSize="8.5" fontFamily="JetBrains Mono" fill="#0f2c59">
                        {ln.label}
                      </text>
                    </g>
                  ))}
                  {/* Ghost label */}
                  <text
                    x={dynamicSketch.boundingBox.x}
                    y={dynamicSketch.boundingBox.y - 6}
                    fontSize="9.5"
                    fontFamily="JetBrains Mono"
                    fill="#0284c7"
                    fontWeight="700"
                  >
                    DYNAMIC SKETCH · φR={dynamicSketch.phiRadius}px · {nodes.length} NODES
                  </text>
                </g>
              )}

              {/* User editable closed cubic Bézier path */}
              {layerVisible('lay-mark') && (
                <path
                  d={pathD}
                  fill={fillMode === 'gradient' ? 'url(#hiFillGrad)' : '#0f2c59'}
                  stroke={strokeHex}
                  strokeWidth={strokeWidth}
                  opacity={shapeOpacity / 100}
                />
              )}

              {/* Boolean compound preview shape */}
              {boolOp !== 'none' && layerVisible('lay-bool') && (
                <circle
                  cx={dynamicSketch.centerX + 76}
                  cy={dynamicSketch.centerY}
                  r="58"
                  fill={boolOp === 'subtract' ? '#ffffff' : 'rgba(56,189,248,0.28)'}
                  stroke="#1d4ed8"
                  strokeDasharray={boolOp === 'intersect' ? '4 3' : undefined}
                  strokeWidth="2"
                />
              )}

              {/* Prototype link overlay */}
              {prototypeMode && (
                <g className="pointer-events-none">
                  <path
                    d="M 365 210 C 415 210, 415 112, 465 112"
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  <rect x="465" y="96" width="175" height="28" fill="#0f2c59" stroke="#38bdf8" strokeWidth="1" />
                  <text x="552" y="114" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#edf2fa">
                    ON CLICK → {artboard === 'mark' ? 'ARTBOARD 2 (ICON)' : 'ARTBOARD 3 (PRINT)'}
                  </text>
                </g>
              )}

              {/* Wordmark Preview */}
              {layerVisible('lay-type') && (
                <>
                  <text
                    x={wordmarkAlign === 'start' ? 455 : wordmarkAlign === 'middle' ? 600 : 750}
                    y="218"
                    textAnchor={wordmarkAlign}
                    fontSize={wordmarkSize}
                    fontWeight="800"
                    fill="#081224"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {wordmarkText}
                  </text>
                  <text
                    x={wordmarkAlign === 'start' ? 457 : wordmarkAlign === 'middle' ? 600 : 750}
                    y="242"
                    textAnchor={wordmarkAlign}
                    fontSize="11"
                    letterSpacing="2"
                    fill="#475569"
                    fontFamily="JetBrains Mono"
                  >
                    {showBleed ? 'PREFLIGHT: CMYK · 300 DPI · PASS' : 'LIVE BÉZIER PATH · VECTOR STUDIO'}
                  </text>
                </>
              )}

              {/* Editable Bezier Control Handles & Anchors */}
              {layerVisible('lay-mark') && !layerLocked('lay-mark') && nodes.map((n) => {
                const isSel = n.id === selectedNodeId;
                return (
                  <g key={n.id}>
                    <line x1={n.x} y1={n.y} x2={n.cx1} y2={n.cy1} stroke="#0284c7" strokeWidth="1" />
                    <line x1={n.x} y1={n.y} x2={n.cx2} y2={n.cy2} stroke="#0284c7" strokeWidth="1" />
                    <circle
                      cx={n.cx1}
                      cy={n.cy1}
                      r="4.2"
                      fill="#ffffff"
                      stroke="#0284c7"
                      strokeWidth="1.5"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(n.id);
                        setDragging({ nodeId: n.id, part: 'cx1' });
                      }}
                    />
                    <circle
                      cx={n.cx2}
                      cy={n.cy2}
                      r="4.2"
                      fill="#ffffff"
                      stroke="#0284c7"
                      strokeWidth="1.5"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(n.id);
                        setDragging({ nodeId: n.id, part: 'cx2' });
                      }}
                    />
                    <rect
                      x={n.x - 5.5}
                      y={n.y - 5.5}
                      width="11"
                      height="11"
                      fill={isSel ? '#1d4ed8' : '#38bdf8'}
                      stroke="#081224"
                      strokeWidth="1.4"
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(n.id);
                        setDragging({ nodeId: n.id, part: 'anchor' });
                      }}
                    />
                  </g>
                );
              })}
            </svg>

            <button
              type="button"
              onClick={snapSymmetric}
              className="absolute top-10 right-3 h-7 px-2.5 bg-[#0f2c59] hover:bg-[#1d4ed8] text-white text-[10px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer shadow"
            >
              <Sparkles className="h-3 w-3 text-[#38bdf8]" /> Snap Dynamic Sketch
            </button>
          </div>
        </div>

        {/* Right Vector Inspector */}
        <aside className="w-[260px] bg-[#0a1222] border-l border-[#1c2f52] p-3 flex flex-col gap-4 overflow-y-auto shrink-0 text-[11px]">
          <div>
            <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#38bdf8] mb-2">
              Anchor Node ({selectedNode?.id})
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono">
              <label className="bg-[#060b14] border border-[#1c2f52] px-2 py-1 flex justify-between">
                <span className="text-[#8ea4c6]">X</span>
                <span>{selectedNode?.x}</span>
              </label>
              <label className="bg-[#060b14] border border-[#1c2f52] px-2 py-1 flex justify-between">
                <span className="text-[#8ea4c6]">Y</span>
                <span>{selectedNode?.y}</span>
              </label>
            </div>
          </div>

          <div>
            <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6] mb-2">
              Fill & Stroke
            </div>
            <div className="flex gap-1 mb-2">
              {(['gradient', 'solid'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFillMode(m)}
                  className={`flex-1 py-1 text-[10px] uppercase border cursor-pointer ${
                    fillMode === m ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="block mb-2">
              <div className="flex justify-between font-mono text-[10px] text-[#8ea4c6]">
                <span>Stroke Weight</span>
                <span>{strokeWidth}px</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={10}
                step={0.5}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-full accent-[#38bdf8]"
              />
            </label>
            <div className="flex gap-1.5">
              {['#38bdf8', '#1d4ed8', '#0f2c59', '#f59e0b', '#10b981', '#081224'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStrokeHex(c)}
                  className={`h-6 flex-1 border cursor-pointer ${strokeHex === c ? 'border-white scale-105' : 'border-[#1c2f52]'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <label className="block mt-2">
              <div className="flex justify-between font-mono text-[10px] text-[#8ea4c6]">
                <span>Layer Opacity</span>
                <span>{shapeOpacity}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={100}
                value={shapeOpacity}
                onChange={(e) => setShapeOpacity(Number(e.target.value))}
                className="w-full accent-[#38bdf8]"
              />
            </label>
          </div>

          <div className="border-t border-[#1c2f52] pt-3 space-y-2">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              Align &amp; Typography
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button type="button" onClick={() => alignSelectedNodes('left')} aria-label="Align left" className="h-7 border border-[#1c2f52] hover:border-[#38bdf8] flex items-center justify-center cursor-pointer"><AlignLeft className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => alignSelectedNodes('center')} aria-label="Align center" className="h-7 border border-[#1c2f52] hover:border-[#38bdf8] flex items-center justify-center cursor-pointer"><AlignCenter className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => alignSelectedNodes('right')} aria-label="Align right" className="h-7 border border-[#1c2f52] hover:border-[#38bdf8] flex items-center justify-center cursor-pointer"><AlignRight className="h-3.5 w-3.5" /></button>
            </div>
            <input
              type="text"
              value={wordmarkText}
              onChange={(e) => setWordmarkText(e.target.value)}
              aria-label="Wordmark text"
              className="w-full h-7 px-2 bg-[#060b14] border border-[#1c2f52] text-[11px] text-white"
            />
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={20}
                max={46}
                value={wordmarkSize}
                onChange={(e) => setWordmarkSize(Number(e.target.value))}
                className="flex-1 accent-[#38bdf8]"
              />
              <span className="font-mono text-[10px] text-[#8ea4c6]">{wordmarkSize}px</span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono">
              {(['start', 'middle', 'end'] as const).map((al) => (
                <button
                  key={al}
                  type="button"
                  onClick={() => setWordmarkAlign(al)}
                  className={`py-1 border uppercase cursor-pointer ${
                    wordmarkAlign === al ? 'border-[#38bdf8] bg-[#132a4f] text-white' : 'border-[#1c2f52] text-[#8ea4c6]'
                  }`}
                >
                  {al}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#1c2f52] pt-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              <Layers className="h-3 w-3 text-[#38bdf8]" /> Layers &amp; Hierarchy ({layers.length})
            </div>
            <div className="space-y-1">
              {layers.map((lay) => (
                <div key={lay.id} className="px-2 py-1.5 border border-[#1c2f52] bg-[#060b14] flex items-center justify-between gap-2 text-[10px]">
                  <div className="min-w-0">
                    <div className="truncate text-[#edf2fa]">{lay.name}</div>
                    <div className="text-[9px] font-mono text-[#64748b]">{lay.kind}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Toggle visibility for ${lay.name}`}
                      onClick={() => setLayers((prev) => prev.map((l) => (l.id === lay.id ? { ...l, visible: !l.visible } : l)))}
                      className="p-0.5 text-[#8ea4c6] hover:text-white cursor-pointer"
                    >
                      {lay.visible ? <Eye className="h-3 w-3 text-[#38bdf8]" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Toggle lock for ${lay.name}`}
                      onClick={() => setLayers((prev) => prev.map((l) => (l.id === lay.id ? { ...l, locked: !l.locked } : l)))}
                      className="p-0.5 text-[#8ea4c6] hover:text-white cursor-pointer"
                    >
                      {lay.locked ? <Lock className="h-3 w-3 text-amber-400" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[#1c2f52] pt-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
              Dynamic Sketch Metrics
            </div>
            <div className="font-mono text-[10px] space-y-1 text-[#b9cde8]">
              <div className="flex justify-between"><span>φ Optical Radius</span><span>{dynamicSketch.phiRadius}px</span></div>
              <div className="flex justify-between"><span>Symmetry Axis X</span><span>{dynamicSketch.mirrorAxisX}px</span></div>
              <div className="flex justify-between"><span>Editable Nodes</span><span>{nodes.length}</span></div>
              <div className="flex justify-between"><span>Preflight Profile</span><span>{showBleed ? 'CMYK 3mm' : 'sRGB'}</span></div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
