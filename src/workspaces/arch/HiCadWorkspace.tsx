import React, { useState } from 'react';
import {
  MousePointer2,
  Minus,
  Circle,
  Square,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Check,
  Download,
  Sparkles,
} from 'lucide-react';
import { useAiWorkspace } from '../../context/AiWorkspaceContext';
import { parseCadCommand, type CadEntity } from '../../utils/cadParser';
import { computeCadDynamicSketch } from '../../utils/dynamicSketchEngine';

type CadTool = 'select' | 'line' | 'circle' | 'rect' | 'erase';
type CadDisciplineMode = 'drafting' | 'civil' | 'electrical' | 'takeoff';

interface CadLayer {
  id: string;
  name: string;
  color: string;
  weight: string;
  visible: boolean;
  locked: boolean;
}

const INITIAL_LAYERS: CadLayer[] = [
  { id: 'A-WALL', name: 'A-WALL', color: '#e2e8f0', weight: '0.50', visible: true, locked: false },
  { id: 'A-GLAZ', name: 'A-GLAZ', color: '#38bdf8', weight: '0.25', visible: true, locked: false },
  { id: 'A-DOOR', name: 'A-DOOR', color: '#f472b6', weight: '0.18', visible: true, locked: false },
  { id: 'S-GRID', name: 'S-GRID', color: '#f59e0b', weight: '0.13', visible: true, locked: true },
  { id: 'A-DIMS', name: 'A-DIMS', color: '#34d399', weight: '0.15', visible: true, locked: false },
  { id: 'A-MEP', name: 'A-MEP-DUCT', color: '#a78bfa', weight: '0.20', visible: true, locked: false },
  { id: 'A-REVCLOUD', name: 'A-REVCLOUD', color: '#fb7185', weight: '0.30', visible: true, locked: false },
];

export const HiCadWorkspace: React.FC = () => {
  const { settings, proposalStatuses, acceptProposal } = useAiWorkspace();
  const [tool, setTool] = useState<CadTool>('select');
  const [layers, setLayers] = useState<CadLayer[]>(INITIAL_LAYERS);
  const [activeLayer, setActiveLayer] = useState('A-WALL');
  const [layoutTab, setLayoutTab] = useState<'Model' | 'Layout1' | 'Layout2'>('Model');
  const [commandInput, setCommandInput] = useState('');
  const [commandLog, setCommandLog] = useState<string[]>([
    'Hi CAD 2026 Precision Drafting Engine initialized.',
    'Scale 1:100 · ISO 128 · Units: Millimeters.',
  ]);
  const [ortho, setOrtho] = useState(true);
  const [snap, setSnap] = useState(true);
  const [grid, setGrid] = useState(true);
  const [polar, setPolar] = useState(true);
  const [osnap, setOsnap] = useState(true);
  const [disciplineMode, setDisciplineMode] = useState<CadDisciplineMode>('drafting');
  const [entities, setEntities] = useState<CadEntity[]>([
    { id: 'seed-ln-1', type: 'line', layer: 'A-WALL', x1: 220, y1: 185, x2: 375, y2: 185 },
    { id: 'seed-ln-2', type: 'line', layer: 'A-WALL', x1: 375, y1: 185, x2: 375, y2: 270 },
  ]);
  const [cursorCoords, setCursorCoords] = useState({ x: 8400, y: 4200 });
  const [cursorSvg, setCursorSvg] = useState({ x: 375, y: 270 });
  const [gisDatum, setGisDatum] = useState<'WGS84 / UTM 30N' | 'ETRS89 / LCC' | 'NAD83 / SPCS'>('WGS84 / UTM 30N');
  const [drcEnabled, setDrcEnabled] = useState(true);
  const [placedBlocks, setPlacedBlocks] = useState<Array<{ id: string; kind: 'north' | 'door' | 'grid' | 'title'; x: number; y: number }>>([]);
  const [markups, setMarkups] = useState<Array<{ id: string; note: string; author: string; verified: boolean }>>([
    { id: 'mk-1', note: 'Verify fire egress swing at Door D-01', author: 'R. Patel', verified: true },
    { id: 'mk-2', note: 'Check curtain wall mullion spacing @ Grid B', author: 'E. Kibz', verified: false },
  ]);
  const [newMarkup, setNewMarkup] = useState('');

  const fireCoreAccepted = proposalStatuses['cad-1'] === 'accepted';
  const ductAccepted = proposalStatuses['cad-2'] === 'accepted';
  const dimsAccepted = proposalStatuses['cad-3'] === 'accepted';
  const showGhost = settings.ghostMode !== 'hidden';

  const isVisible = (id: string) => layers.find((l) => l.id === id)?.visible ?? true;

  const dynamicSketch = computeCadDynamicSketch(entities, cursorSvg);

  const exportDxf = () => {
    const header = '0\nSECTION\n2\nENTITIES\n';
    const body = entities
      .map((ent) => {
        if (ent.type === 'line' && ent.x2 !== undefined && ent.y2 !== undefined) {
          return `0\nLINE\n8\n${ent.layer}\n10\n${ent.x1}\n20\n${ent.y1}\n11\n${ent.x2}\n21\n${ent.y2}\n`;
        }
        if (ent.type === 'circle' && ent.radius) {
          return `0\nCIRCLE\n8\n${ent.layer}\n10\n${ent.x1}\n20\n${ent.y1}\n40\n${ent.radius}\n`;
        }
        return `0\nPOINT\n8\n${ent.layer}\n10\n${ent.x1}\n20\n${ent.y1}\n`;
      })
      .join('');
    const dxf = `${header}${body}0\nENDSEC\n0\nEOF\n`;
    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Site_Grid_Rev4.dxf';
    a.click();
    URL.revokeObjectURL(url);
    setCommandLog((l) => [...l.slice(-3), `Exported ${entities.length} entities to Site_Grid_Rev4.dxf.`]);
  };

  const applyClosingGhost = () => {
    if (!dynamicSketch.closingLine) return;
    const c = dynamicSketch.closingLine;
    setEntities((prev) => [
      ...prev,
      { id: `ghost-close-${Date.now()}`, type: 'line', layer: activeLayer, x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 },
    ]);
    setCommandLog((l) => [...l.slice(-3), `Dynamic closing sketch committed (${c.lengthMm.toLocaleString()} mm) on ${activeLayer}.`]);
  };

  const handleCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = commandInput.trim();
    if (!raw) return;
    const last = entities[entities.length - 1];
    const res = parseCadCommand(raw, activeLayer, entities.length, last);
    if (res.kind === 'add') {
      setEntities((prev) => [...prev, res.entity]);
      if (res.entity.type === 'line') setTool('line');
      if (res.entity.type === 'circle') setTool('circle');
      if (res.entity.type === 'rect') setTool('rect');
    } else if (res.kind === 'modify' && res.entity) {
      setEntities((prev) => [...prev, res.entity!]);
    } else if (res.kind === 'toggle') {
      if (res.target === 'grid') setGrid((v) => !v);
      if (res.target === 'snap') setSnap((v) => !v);
      if (res.target === 'ortho') setOrtho((v) => !v);
      if (res.target === 'polar') setPolar((v) => !v);
      if (res.target === 'osnap') setOsnap((v) => !v);
    } else if (res.kind === 'clear') {
      setEntities([]);
    }
    if (res.message) {
      setCommandLog((l) => [...l.slice(-3), res.message]);
    }
    setCommandInput('');
  };

  return (
    <div className="h-full flex flex-col bg-[#05080f] text-[#edf2fa]">
      {/* Top CAD Ribbon */}
      <div className="h-11 px-3 border-b border-[#1b2a47] bg-[#070d19] flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-extrabold uppercase tracking-[0.12em] text-[11px] text-[#38bdf8] pr-2.5 mr-1 border-r border-[#1b2a47]">
            Hi CAD 2026
          </span>
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Select' },
              { id: 'line', icon: Minus, label: 'Line' },
              { id: 'circle', icon: Circle, label: 'Circle' },
              { id: 'rect', icon: Square, label: 'Rect' },
              { id: 'erase', icon: Trash2, label: 'Erase' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              className={`h-8 px-2.5 text-[10.5px] font-bold uppercase tracking-[0.08em] flex items-center gap-1.5 border cursor-pointer ${
                tool === id
                  ? 'bg-[#1d4ed8] border-[#38bdf8] text-white'
                  : 'border-transparent text-[#8ea4c6] hover:bg-[#10192c] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10.5px] font-mono text-[#8ea4c6]">Layer:</span>
          <select
            value={activeLayer}
            onChange={(e) => setActiveLayer(e.target.value)}
            aria-label="Active CAD layer"
            className="h-7 px-2 font-mono text-[11px] bg-[#0b1324] border border-[#1b2a47] text-[#edf2fa]"
          >
            {layers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.weight}mm)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportDxf}
            className="h-7 px-2.5 bg-[#0b1324] hover:bg-[#101e3a] border border-[#1b2a47] text-[10px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer"
          >
            <Download className="h-3 w-3" /> .DXF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-7 px-2.5 bg-[#0f2c59] hover:bg-[#1d4ed8] border border-[#1d4ed8] text-[10px] font-bold uppercase tracking-[0.1em] flex items-center gap-1 cursor-pointer"
          >
            <Download className="h-3 w-3" /> Plot PDF
          </button>
        </div>
      </div>

      {/* Discipline Mode Switcher (Civil/GIS, Electrical/PCB, Takeoff) */}
      <div className="h-8 px-3 border-b border-[#1b2a47] bg-[#060b16] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1">
          {([
            { id: 'drafting', label: '2D Drafting (DWG/DXF)' },
            { id: 'civil', label: 'Civil & GIS · Contours' },
            { id: 'electrical', label: 'Electrical / PCB Schematics' },
            { id: 'takeoff', label: 'Takeoff & Markup' },
          ] as const).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setDisciplineMode(m.id)}
              className={`h-6 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] border cursor-pointer whitespace-nowrap ${
                disciplineMode === m.id
                  ? 'bg-[#0f2c59] border-[#38bdf8] text-[#38bdf8]'
                  : 'border-transparent text-[#8ea4c6] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[10px] font-mono text-[#8ea4c6] shrink-0">
          <span>Entities: <strong className="text-[#edf2fa]">{entities.length}</strong></span>
          {showGhost && dynamicSketch.closingLine && (
            <button
              type="button"
              onClick={applyClosingGhost}
              className="h-5 px-2 bg-[#0f2c59] hover:bg-[#1d4ed8] border border-[#38bdf8]/60 text-[#38bdf8] flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="h-2.5 w-2.5" /> Snap Dynamic Close ({dynamicSketch.closingLine.lengthMm.toLocaleString()} mm)
            </button>
          )}
        </div>
      </div>

      {/* Layers rail + Dense Technical CAD Viewport */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="w-[228px] shrink-0 border-r border-[#1b2a47] bg-[#080f1d] flex flex-col">
          <div className="p-3 border-b border-[#1b2a47]">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8ea4c6] mb-2">
              Layers ({layers.length})
            </div>
            <div className="space-y-1">
              {layers.map((layer) => (
                <div
                  key={layer.id}
                  className={`flex items-center gap-2 px-2 py-1.5 text-[11px] font-mono border ${
                    activeLayer === layer.id
                      ? 'bg-[#0f2c59] border-[#1d4ed8] text-white'
                      : 'border-transparent text-[#8ea4c6] hover:bg-[#10192c]'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: layer.color }} />
                  <button
                    type="button"
                    onClick={() => setActiveLayer(layer.id)}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    {layer.name}
                  </button>
                  <span className="text-[9.5px] opacity-65 tabular-nums">{layer.weight}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLayers((prev) =>
                        prev.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l)),
                      )
                    }
                    aria-label={`Toggle layer ${layer.name}`}
                    className="cursor-pointer opacity-75 hover:opacity-100"
                  >
                    {layer.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLayers((prev) =>
                        prev.map((l) => (l.id === layer.id ? { ...l, locked: !l.locked } : l)),
                      )
                    }
                    aria-label={`Lock layer ${layer.name}`}
                    className="cursor-pointer opacity-60 hover:opacity-100"
                  >
                    {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 text-[11px] font-mono space-y-1.5 text-[#8ea4c6]">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] mb-1">Sheet Properties</div>
            <div className="flex justify-between">
              <span>Drawing</span>
              <span className="text-[#edf2fa]">Site_Grid_Rev4.dwg</span>
            </div>
            <div className="flex justify-between">
              <span>Scale</span>
              <span className="text-[#edf2fa]">1:100 (A1)</span>
            </div>
            <div className="flex justify-between">
              <span>Span X</span>
              <span className="text-[#38bdf8] tabular-nums">16,800 mm</span>
            </div>
            <div className="flex justify-between">
              <span>Span Y</span>
              <span className="text-[#38bdf8] tabular-nums">10,400 mm</span>
            </div>
            <div className="flex justify-between">
              <span>Tool</span>
              <span className="text-[#edf2fa] uppercase">{tool}</span>
            </div>
          </div>

          <div className="p-3 border-t border-[#1b2a47] space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8ea4c6]">Block Library</div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
              {([
                { kind: 'north', label: 'North Arrow', x: 960, y: 90 },
                { kind: 'door', label: 'Door D1', x: 465, y: 315 },
                { kind: 'grid', label: 'Grid Bubble', x: 260, y: 120 },
                { kind: 'title', label: 'Title Tag', x: 560, y: 460 },
              ] as const).map((blk) => (
                <button
                  key={blk.kind}
                  type="button"
                  onClick={() => {
                    const offset = placedBlocks.length * 16;
                    setPlacedBlocks((prev) => [...prev, { id: `blk-${Date.now()}`, kind: blk.kind, x: blk.x - (offset % 64), y: blk.y + (offset % 48) }]);
                    setCommandLog((l) => [...l.slice(-3), `Inserted block "${blk.label}" onto ${activeLayer}.`]);
                  }}
                  className="px-2 py-1.5 bg-[#0f1a2e] hover:bg-[#0f2c59] border border-[#1b2a47] hover:border-[#38bdf8]/60 text-[#b9cde8] hover:text-white text-left cursor-pointer"
                >
                  + {blk.label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* High-Precision Vector Drafting Viewport */}
        <div
          className="relative flex-1 min-w-0 bg-[#050a14] overflow-hidden flex items-center justify-center p-4"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = Math.round(((e.clientX - rect.left) / rect.width) * 20000);
            const ny = Math.round(((rect.height - (e.clientY - rect.top)) / rect.height) * 12000);
            setCursorCoords({ x: nx, y: ny });
            setCursorSvg({
              x: Math.round(((e.clientX - rect.left) / rect.width) * 1120),
              y: Math.round(((e.clientY - rect.top) / rect.height) * 640),
            });
          }}
        >
          <svg
            viewBox="0 0 1120 640"
            className="w-full h-full max-w-[1080px]"
            aria-label="Hi CAD architectural structural drawing"
          >
            <defs>
              <pattern id="cadGridMinor" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(56,189,248,0.06)" strokeWidth="0.6" />
              </pattern>
              <pattern id="cadGridMajor" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#cadGridMinor)" />
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth="0.9" />
              </pattern>
              <pattern id="wallHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(148,163,184,0.45)" strokeWidth="1.2" />
              </pattern>
            </defs>

            {grid && <rect width="1120" height="640" fill="url(#cadGridMajor)" />}

            {/* Paper border & Engineering Title Block in Layout mode */}
            <rect x="24" y="18" width="1072" height="604" fill="none" stroke="#1e3a8a" strokeWidth="1.2" />

            {/* Structural Grid Lines & Bubbles (A–D, 1–3) */}
            {isVisible('S-GRID') && (
              <g stroke="#f59e0b" strokeDasharray="10 5 2 5" strokeWidth="0.9" opacity="0.72">
                {[
                  { x: 160, label: 'A' },
                  { x: 420, label: 'B' },
                  { x: 700, label: 'C' },
                  { x: 960, label: 'D' },
                ].map((g) => (
                  <g key={g.label}>
                    <line x1={g.x} y1="74" x2={g.x} y2="515" />
                    <circle cx={g.x} cy="58" r="14" fill="#050a14" stroke="#f59e0b" strokeDasharray="none" strokeWidth="1.3" />
                    <text x={g.x} y="62" textAnchor="middle" fill="#fbbf24" fontSize="11" fontFamily="JetBrains Mono" stroke="none">
                      {g.label}
                    </text>
                  </g>
                ))}
                {[
                  { y: 120, label: '1' },
                  { y: 310, label: '2' },
                  { y: 470, label: '3' },
                ].map((g) => (
                  <g key={g.label}>
                    <line x1="112" y1={g.y} x2="1008" y2={g.y} />
                    <circle cx="96" cy={g.y} r="14" fill="#050a14" stroke="#f59e0b" strokeDasharray="none" strokeWidth="1.3" />
                    <text x="96" y={g.y + 4} textAnchor="middle" fill="#fbbf24" fontSize="11" fontFamily="JetBrains Mono" stroke="none">
                      {g.label}
                    </text>
                  </g>
                ))}
              </g>
            )}

            {/* Double-line Structural Walls with Architectural Cross-Hatching */}
            {isVisible('A-WALL') && (
              <g fill="url(#wallHatch)" stroke="#e2e8f0" strokeWidth="1.8">
                {/* Outer envelope walls */}
                <rect x="150" y="110" width="820" height="18" />
                <rect x="150" y="462" width="820" height="18" />
                <rect x="150" y="110" width="18" height="370" />
                <rect x="952" y="110" width="18" height="370" />
                {/* Interior structural partitions */}
                <rect x="412" y="128" width="14" height="334" />
                <rect x="168" y="303" width="244" height="14" />
                <rect x="693" y="128" width="14" height="190" />
                {/* Structural steel column piers */}
                {[150, 412, 693, 952].map((cx) => (
                  <React.Fragment key={cx}>
                    <rect x={cx - 4} y="106" width="26" height="26" fill="#0f2c59" stroke="#38bdf8" strokeWidth="1.5" />
                    <rect x={cx - 4} y="458" width="26" height="26" fill="#0f2c59" stroke="#38bdf8" strokeWidth="1.5" />
                  </React.Fragment>
                ))}
              </g>
            )}

            {/* Glazing Mullions */}
            {isVisible('A-GLAZ') && (
              <g stroke="#38bdf8" strokeWidth="1.4" fill="rgba(56,189,248,0.12)">
                <rect x="210" y="113" width="160" height="12" />
                <line x1="210" y1="119" x2="370" y2="119" />
                <rect x="468" y="113" width="185" height="12" />
                <line x1="468" y1="119" x2="653" y2="119" />
                <rect x="955" y="185" width="12" height="145" />
                <line x1="961" y1="185" x2="961" y2="330" />
              </g>
            )}

            {/* Architectural Door Blocks with Swing Arcs */}
            {isVisible('A-DOOR') && (
              <g stroke="#f472b6" fill="none" strokeWidth="1.4">
                <line x1="230" y1="462" x2="230" y2="412" />
                <path d="M 230 412 A 50 50 0 0 1 280 462" strokeDasharray="4 3" />
                <line x1="412" y1="382" x2="462" y2="382" />
                <path d="M 462 382 A 50 50 0 0 1 412 432" strokeDasharray="4 3" />
              </g>
            )}

            {/* East Stair Core Treads */}
            <g stroke="#94a3b8" strokeWidth="1">
              {Array.from({ length: 12 }, (_, idx) => (
                <line key={idx} x1={742 + idx * 14} y1="158" x2={742 + idx * 14} y2="278" />
              ))}
              <rect x="742" y="158" width="168" height="120" fill="none" stroke="#e2e8f0" strokeWidth="1.3" />
              <line x1="752" y1="218" x2="898" y2="218" stroke="#38bdf8" strokeWidth="1.2" />
              <polyline points="886,210 898,218 886,226" fill="none" stroke="#38bdf8" strokeWidth="1.2" />
              <text x="760" y="206" fill="#cbd5e1" fontSize="10" fontFamily="JetBrains Mono">UP 16R @ 175mm</text>
            </g>

            {/* Room Labels & Workstations */}
            <g fill="#cbd5e1" fontFamily="JetBrains Mono" fontSize="11">
              <text x="288" y="218" textAnchor="middle" fontWeight="700">CONF. SUITE A1</text>
              <text x="288" y="234" textAnchor="middle" fill="#64748b" fontSize="9.5">42.6 m²</text>
              <text x="288" y="388" textAnchor="middle" fontWeight="700">RECEPTION LOBBY</text>
              <text x="288" y="404" textAnchor="middle" fill="#64748b" fontSize="9.5">34.2 m²</text>
              <text x="560" y="295" textAnchor="middle" fontWeight="700">STRUCTURAL LAB</text>
              <text x="560" y="311" textAnchor="middle" fill="#64748b" fontSize="9.5">96.4 m²</text>
              <text x="830" y="395" textAnchor="middle" fontWeight="700">MEP &amp; CORE B2</text>
            </g>

            {/* MEP Duct Riser + AI Ghost Offset Clash Fix */}
            {isVisible('A-MEP') && (
              <g>
                <rect
                  x={ductAccepted ? 355 : 448}
                  y="146"
                  width="200"
                  height="28"
                  fill={ductAccepted ? 'rgba(56,189,248,0.16)' : 'rgba(167,139,250,0.15)'}
                  stroke={ductAccepted ? '#38bdf8' : '#a78bfa'}
                  strokeDasharray={ductAccepted ? 'none' : '5 4'}
                  strokeWidth="1.4"
                />
                <text
                  x={ductAccepted ? 364 : 458}
                  y="164"
                  fill={ductAccepted ? '#38bdf8' : '#c4b5fd'}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono"
                >
                  {ductAccepted ? 'HVAC 450×300 · CLASH CLEARED' : 'HVAC 450×300 (CLASH @ GRID B)'}
                </text>
              </g>
            )}

            {/* AI Ghost Fire-Rated Stair Core Revision Cloud */}
            {showGhost && isVisible('A-REVCLOUD') && (
              <g style={{ opacity: fireCoreAccepted ? 0.96 : settings.ghostOpacity }}>
                <rect
                  x="730"
                  y="146"
                  width="192"
                  height="144"
                  fill={fireCoreAccepted ? 'rgba(56,189,248,0.12)' : 'rgba(251,113,133,0.08)'}
                  stroke={fireCoreAccepted ? '#38bdf8' : '#fb7185'}
                  strokeDasharray={fireCoreAccepted ? 'none' : '8 5'}
                  strokeWidth="2"
                />
                <text x="736" y="139" fill={fireCoreAccepted ? '#38bdf8' : '#fda4af'} fontSize="10" fontFamily="JetBrains Mono">
                  {fireCoreAccepted ? 'APPLIED · REI 120 FIRE CORE' : 'AI GHOST · ADD REI 120 ENCLOSURE'}
                </text>
              </g>
            )}

            {/* Multi-Tier ISO 128 Dimension Chains */}
            {(isVisible('A-DIMS') || dimsAccepted) && (
              <g stroke="#34d399" strokeWidth="1.1" fill="#34d399" fontFamily="JetBrains Mono" fontSize="10.5">
                {/* Segment dimensions */}
                <line x1="160" y1="518" x2="960" y2="518" />
                {[
                  { x1: 160, x2: 420, label: '5,400 mm' },
                  { x1: 420, x2: 700, label: '6,200 mm' },
                  { x1: 700, x2: 960, label: '5,200 mm' },
                ].map((seg) => (
                  <g key={seg.label}>
                    <line x1={seg.x1} y1="506" x2={seg.x1} y2="528" />
                    <line x1={seg.x2} y1="506" x2={seg.x2} y2="528" />
                    <text x={(seg.x1 + seg.x2) / 2} y="512" textAnchor="middle" stroke="none">
                      {seg.label}
                    </text>
                  </g>
                ))}
                {/* Overall dimension */}
                <line x1="160" y1="548" x2="960" y2="548" />
                <line x1="160" y1="538" x2="160" y2="558" />
                <line x1="960" y1="538" x2="960" y2="558" />
                <text x="560" y="542" textAnchor="middle" stroke="none" fontWeight="700">
                  16,800 mm OVERALL
                </text>
              </g>
            )}

            {/* Civil / GIS Topographic Contours Overlay */}
            {disciplineMode === 'civil' && (
              <g fill="none" stroke="#38bdf8" strokeOpacity="0.55" fontFamily="JetBrains Mono" fontSize="9">
                <path d="M 60 540 C 260 440, 420 510, 640 390 C 820 290, 960 330, 1080 220" strokeWidth="1.2" />
                <path d="M 60 490 C 240 390, 440 445, 650 325 C 830 225, 950 260, 1080 155" strokeWidth="1.1" strokeDasharray="6 3" />
                <path d="M 60 435 C 280 335, 450 385, 670 265 C 840 165, 970 195, 1080 98" strokeWidth="1.2" />
                <text x="860" y="218" fill="#38bdf8">RL +104.50 m</text>
                <text x="880" y="160" fill="#38bdf8">RL +105.00 m</text>
                <text x="900" y="102" fill="#38bdf8">RL +105.50 m</text>
              </g>
            )}

            {/* Electrical / PCB Bus & Trace Overlay */}
            {disciplineMode === 'electrical' && (
              <g stroke="#22d3ee" strokeWidth="1.8" fill="#070d19" fontFamily="JetBrains Mono" fontSize="9">
                <polyline points="200,200 320,200 340,220 520,220 540,200 680,200" fill="none" />
                <polyline points="200,245 350,245 370,265 560,265" fill="none" stroke="#a78bfa" />
                <rect x="172" y="185" width="44" height="72" stroke="#38bdf8" />
                <text x="194" y="224" textAnchor="middle" fill="#38bdf8" stroke="none">DB-1</text>
                <circle cx="520" cy="220" r="6" fill="#0f2c59" />
                <circle cx="680" cy="200" r="6" fill="#0f2c59" />
                <text x="410" y="212" fill="#22d3ee" stroke="none">3P+N+E 25mm² SWA · 415V</text>
              </g>
            )}

            {/* User-Drawn CAD Entities (from expanded cadParser commands) */}
            <g>
              {entities.map((ent) => {
                if (ent.type === 'line' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return <line key={ent.id} x1={ent.x1} y1={ent.y1} x2={ent.x2} y2={ent.y2} stroke="#38bdf8" strokeWidth="2.2" />;
                }
                if (ent.type === 'polyline' && ent.points && ent.points.length >= 2) {
                  return (
                    <polyline
                      key={ent.id}
                      points={ent.points.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#60a5fa"
                      strokeWidth="2.2"
                    />
                  );
                }
                if (ent.type === 'circle' && ent.radius) {
                  return <circle key={ent.id} cx={ent.x1} cy={ent.y1} r={ent.radius} fill="none" stroke="#38bdf8" strokeWidth="2" />;
                }
                if (ent.type === 'arc' && ent.radius) {
                  return (
                    <path
                      key={ent.id}
                      d={`M ${ent.x1 + ent.radius} ${ent.y1} A ${ent.radius} ${ent.radius} 0 0 1 ${ent.x1} ${ent.y1 + ent.radius}`}
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="2"
                    />
                  );
                }
                if (ent.type === 'rect' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <rect
                      key={ent.id}
                      x={Math.min(ent.x1, ent.x2)}
                      y={Math.min(ent.y1, ent.y2)}
                      width={Math.abs(ent.x2 - ent.x1)}
                      height={Math.abs(ent.y2 - ent.y1)}
                      fill="rgba(56,189,248,0.08)"
                      stroke="#38bdf8"
                      strokeWidth="1.8"
                    />
                  );
                }
                if (ent.type === 'hatch' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <rect
                      key={ent.id}
                      x={Math.min(ent.x1, ent.x2)}
                      y={Math.min(ent.y1, ent.y2)}
                      width={Math.abs(ent.x2 - ent.x1)}
                      height={Math.abs(ent.y2 - ent.y1)}
                      fill="url(#wallHatch)"
                      stroke="#94a3b8"
                      strokeDasharray="3 2"
                    />
                  );
                }
                if (ent.type === 'dim' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <g key={ent.id} stroke="#34d399" fill="#34d399" fontFamily="JetBrains Mono" fontSize="10">
                      <line x1={ent.x1} y1={ent.y1} x2={ent.x2} y2={ent.y2} strokeWidth="1.2" />
                      <text x={(ent.x1 + ent.x2) / 2} y={(ent.y1 + ent.y2) / 2 - 5} textAnchor="middle" stroke="none">
                        {ent.label}
                      </text>
                    </g>
                  );
                }
                return null;
              })}
              {placedBlocks.map((blk) => (
                <g key={blk.id} transform={`translate(${blk.x},${blk.y})`} fontFamily="JetBrains Mono" fontSize="9">
                  {blk.kind === 'north' && (
                    <g stroke="#38bdf8" fill="none">
                      <circle cx="0" cy="0" r="16" strokeWidth="1.2" />
                      <polygon points="0,-13 5,6 0,2 -5,6" fill="#38bdf8" />
                      <text x="0" y="-20" textAnchor="middle" fill="#38bdf8" stroke="none" fontWeight="700">N</text>
                    </g>
                  )}
                  {blk.kind === 'door' && (
                    <g stroke="#f472b6" fill="none">
                      <line x1="0" y1="0" x2="26" y2="0" strokeWidth="1.6" />
                      <path d="M 26 0 A 26 26 0 0 0 0 -26" strokeDasharray="3 2" strokeWidth="1" />
                      <text x="13" y="12" textAnchor="middle" fill="#f472b6" stroke="none">D1</text>
                    </g>
                  )}
                  {blk.kind === 'grid' && (
                    <g stroke="#f59e0b" fill="#070d19">
                      <circle cx="0" cy="0" r="12" strokeWidth="1.3" />
                      <text x="0" y="3" textAnchor="middle" fill="#f59e0b" stroke="none" fontWeight="700">B1</text>
                    </g>
                  )}
                  {blk.kind === 'title' && (
                    <g stroke="#34d399" fill="#070d19">
                      <rect x="-42" y="-12" width="84" height="24" strokeWidth="1.1" />
                      <text x="0" y="3" textAnchor="middle" fill="#34d399" stroke="none">TYP. DETAIL</text>
                    </g>
                  )}
                </g>
              ))}
            </g>

            {/* LIVE DYNAMIC CAD SKETCH OVERLAY (Closing Line + Offset + Snap Node) */}
            {showGhost && dynamicSketch.closingLine && (
              <g pointerEvents="none" fontFamily="JetBrains Mono">
                <line
                  x1={dynamicSketch.closingLine.x1}
                  y1={dynamicSketch.closingLine.y1}
                  x2={dynamicSketch.closingLine.x2}
                  y2={dynamicSketch.closingLine.y2}
                  stroke="#38bdf8"
                  strokeWidth="1.8"
                  strokeDasharray="6 4"
                />
                <g>
                  <rect
                    x={(dynamicSketch.closingLine.x1 + dynamicSketch.closingLine.x2) / 2 - 78}
                    y={(dynamicSketch.closingLine.y1 + dynamicSketch.closingLine.y2) / 2 + 12}
                    width="156"
                    height="16"
                    fill="rgba(5,10,20,0.92)"
                    stroke="#38bdf8"
                    strokeWidth="0.8"
                  />
                  <text
                    x={(dynamicSketch.closingLine.x1 + dynamicSketch.closingLine.x2) / 2}
                    y={(dynamicSketch.closingLine.y1 + dynamicSketch.closingLine.y2) / 2 + 23}
                    textAnchor="middle"
                    fill="#38bdf8"
                    fontSize="9"
                  >
                    {dynamicSketch.closingLine.label}
                  </text>
                </g>
                {dynamicSketch.offsetGhost && (
                  <line
                    x1={dynamicSketch.offsetGhost.x1}
                    y1={dynamicSketch.offsetGhost.y1}
                    x2={dynamicSketch.offsetGhost.x2}
                    y2={dynamicSketch.offsetGhost.y2}
                    stroke="#22d3ee"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                    strokeDasharray="3 4"
                  />
                )}
                <rect
                  x={dynamicSketch.snapNode.x - 5}
                  y={dynamicSketch.snapNode.y - 5}
                  width="10"
                  height="10"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="1.6"
                />
              </g>
            )}

            {/* UCS Icon */}
            <g transform="translate(56,558)" fontFamily="JetBrains Mono" fontSize="10">
              <line x1="0" y1="0" x2="40" y2="0" stroke="#f87171" strokeWidth="1.8" />
              <line x1="0" y1="0" x2="0" y2="-40" stroke="#34d399" strokeWidth="1.8" />
              <text x="45" y="4" fill="#f87171">X</text>
              <text x="-4" y="-46" fill="#34d399">Y</text>
            </g>

            {/* Engineering Title Block */}
            <g transform="translate(790,552)" fontFamily="JetBrains Mono">
              <rect width="290" height="58" fill="#070d19" stroke="#38bdf8" strokeOpacity="0.65" />
              <line x1="0" y1="22" x2="290" y2="22" stroke="#1b2a47" />
              <line x1="178" y1="22" x2="178" y2="58" stroke="#1b2a47" />
              <text x="10" y="15" fill="#edf2fa" fontSize="10.5" fontWeight="700">HUMAN INTELLIGENCE · A101</text>
              <text x="10" y="39" fill="#8ea4c6" fontSize="9">NORTH WING · STRUCTURAL GRID</text>
              <text x="10" y="51" fill="#38bdf8" fontSize="8.5">REV 4 · ISSUED FOR COORD.</text>
              <text x="188" y="39" fill="#edf2fa" fontSize="9">SCALE 1:100</text>
              <text x="188" y="51" fill="#8ea4c6" fontSize="8.5">{layoutTab.toUpperCase()}</text>
            </g>
          </svg>

          {disciplineMode === 'civil' && (
            <div className="absolute bottom-4 left-4 w-72 bg-[#070d19]/95 border border-[#1b2a47] p-3 font-mono text-[10.5px] space-y-2">
              <div className="text-[#38bdf8] font-bold uppercase tracking-[0.1em]">Civil / GIS Coordinate System</div>
              <select
                aria-label="Coordinate Datum Projection"
                value={gisDatum}
                onChange={(e) => {
                  setGisDatum(e.target.value as typeof gisDatum);
                  setCommandLog((l) => [...l.slice(-3), `CRS switched to ${e.target.value}.`]);
                }}
                className="w-full px-2 py-1 bg-[#05080f] border border-[#1b2a47] text-white text-[10px]"
              >
                <option>WGS84 / UTM 30N</option>
                <option>ETRS89 / LCC</option>
                <option>NAD83 / SPCS</option>
              </select>
              <div className="flex justify-between text-[#8ea4c6]"><span>Datum</span><span className="text-white">{gisDatum}</span></div>
              <div className="flex justify-between text-[#8ea4c6]"><span>Survey Bench</span><span className="text-[#38bdf8] tabular-nums">RL +104.50 m</span></div>
            </div>
          )}

          {disciplineMode === 'electrical' && (
            <div className="absolute bottom-4 left-4 w-80 bg-[#070d19]/95 border border-[#1b2a47] p-3 font-mono text-[10px] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#38bdf8] font-bold uppercase tracking-[0.1em]">Circuit Schedule &amp; DRC</span>
                <label className="flex items-center gap-1.5 text-[#b9cde8] cursor-pointer">
                  <input type="checkbox" checked={drcEnabled} onChange={(e) => setDrcEnabled(e.target.checked)} className="accent-[#38bdf8]" />
                  <span>DRC {drcEnabled ? 'ON' : 'OFF'}</span>
                </label>
              </div>
              <div className="divide-y divide-[#1b2a47] border border-[#1b2a47]">
                <div className="flex justify-between px-2 py-1"><span>DB-1 / C1 · Main Feed</span><span className="text-emerald-400 tabular-nums">415V · 63A</span></div>
                <div className="flex justify-between px-2 py-1"><span>DB-1 / C2 · HVAC Riser</span><span className="text-emerald-400 tabular-nums">415V · 32A</span></div>
                <div className="flex justify-between px-2 py-1"><span>DB-1 / C3 · Lab Rack</span><span className={drcEnabled ? 'text-amber-400 tabular-nums' : 'text-[#8ea4c6] tabular-nums'}>{drcEnabled ? 'Clearance!' : 'Unchecked'}</span></div>
              </div>
            </div>
          )}

          {disciplineMode === 'takeoff' && (
            <div className="absolute bottom-4 left-4 w-80 bg-[#070d19]/95 border border-[#1b2a47] p-3 font-mono text-[10.5px] space-y-2">
              <div className="text-[#38bdf8] font-bold uppercase tracking-[0.1em]">Markup &amp; Takeoff Summary</div>
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between"><span>Gross Floor Area</span><span className="text-white">173.2 m²</span></div>
                <div className="flex justify-between"><span>Exterior Wall Length</span><span className="text-white">54.4 m</span></div>
                <div className="flex justify-between"><span>Glazing Area</span><span className="text-white">21.8 m²</span></div>
                <div className="flex justify-between"><span>User CAD Entities / Blocks</span><span className="text-[#38bdf8]">{entities.length} / {placedBlocks.length}</span></div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newMarkup.trim()) return;
                  setMarkups((prev) => [{ id: `mk-${Date.now()}`, note: newMarkup.trim(), author: 'You', verified: false }, ...prev]);
                  setNewMarkup('');
                }}
                className="flex gap-1 pt-1 border-t border-[#1b2a47]"
              >
                <input
                  value={newMarkup}
                  onChange={(e) => setNewMarkup(e.target.value)}
                  placeholder="Add callout markup..."
                  aria-label="Add markup callout"
                  className="flex-1 min-w-0 px-1.5 py-1 bg-[#05080f] border border-[#1b2a47] text-white text-[10px]"
                />
                <button type="submit" className="px-2 py-1 bg-[#0f2c59] text-white text-[10px] cursor-pointer">Add</button>
              </form>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {markups.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 text-[9.5px] bg-[#0c1425] px-2 py-1 border border-[#1b2a47]">
                    <span className={m.verified ? 'line-through text-[#64748b] truncate' : 'text-[#edf2fa] truncate'}>{m.note}</span>
                    <button
                      type="button"
                      onClick={() => setMarkups((prev) => prev.map((x) => (x.id === m.id ? { ...x, verified: !x.verified } : x)))}
                      className={`shrink-0 px-1.5 py-0.5 cursor-pointer ${m.verified ? 'text-emerald-400' : 'text-amber-400'}`}
                    >
                      {m.verified ? 'Done' : 'Check'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showGhost && !fireCoreAccepted && (
            <button
              type="button"
              onClick={() => acceptProposal('cad-1')}
              className="absolute top-5 right-6 h-7 px-2.5 bg-[#0a1426]/90 hover:bg-[#1d4ed8] border border-[#38bdf8]/65 text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="h-3 w-3 text-[#38bdf8]" /> Apply REI 120 Core
            </button>
          )}
        </div>
      </div>

      {/* Command line + Status toggles */}
      <div className="border-t border-[#1b2a47] bg-[#070d19] shrink-0">
        <div className="px-3 pt-1.5 pb-1 text-[10.5px] font-mono text-[#64748b] space-y-0.5 max-h-14 overflow-hidden">
          {commandLog.slice(-2).map((line, i) => (
            <div key={`${line}-${i}`}>{line}</div>
          ))}
        </div>
        <form onSubmit={handleCommand} className="px-3 pb-2 flex items-center gap-2">
          <span className="font-mono text-[11px] font-bold text-[#38bdf8]">Command:</span>
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="LINE | PLINE | ARC | CIRCLE | RECT | HATCH | DIM | OFFSET 24 | POLAR | OSNAP | HELP"
            aria-label="CAD command line"
            className="flex-1 h-7 px-2.5 font-mono text-[11px] bg-[#05080f] border border-[#1b2a47] text-[#edf2fa] focus:outline-none focus:border-[#38bdf8]"
          />
        </form>
        <div className="h-7 px-3 border-t border-[#1b2a47] flex items-center justify-between text-[10px] font-mono">
          <div className="flex items-center gap-1">
            {(['Model', 'Layout1', 'Layout2'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setLayoutTab(tab)}
                className={`px-2 py-0.5 cursor-pointer ${
                  layoutTab === tab ? 'bg-[#1d4ed8] text-white font-bold' : 'text-[#8ea4c6] hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums text-[#8ea4c6]">
              X:{cursorCoords.x} Y:{cursorCoords.y}
            </span>
            <button
              type="button"
              onClick={() => setGrid((v) => !v)}
              className={`px-1.5 py-0.5 cursor-pointer ${grid ? 'bg-[#1d4ed8] text-white' : 'text-[#64748b]'}`}
            >
              GRID
            </button>
            <button
              type="button"
              onClick={() => setSnap((v) => !v)}
              className={`px-1.5 py-0.5 cursor-pointer ${snap ? 'bg-[#1d4ed8] text-white' : 'text-[#64748b]'}`}
            >
              SNAP
            </button>
            <button
              type="button"
              onClick={() => setOrtho((v) => !v)}
              className={`px-1.5 py-0.5 cursor-pointer ${ortho ? 'bg-[#1d4ed8] text-white' : 'text-[#64748b]'}`}
            >
              ORTHO
            </button>
            <button
              type="button"
              onClick={() => setPolar((v) => !v)}
              className={`px-1.5 py-0.5 cursor-pointer ${polar ? 'bg-[#1d4ed8] text-white' : 'text-[#64748b]'}`}
            >
              POLAR
            </button>
            <button
              type="button"
              onClick={() => setOsnap((v) => !v)}
              className={`px-1.5 py-0.5 cursor-pointer ${osnap ? 'bg-[#1d4ed8] text-white' : 'text-[#64748b]'}`}
            >
              OSNAP
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
