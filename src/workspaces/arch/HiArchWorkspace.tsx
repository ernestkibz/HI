import React, { useState } from 'react';
import {
  MousePointer2,
  Square,
  DoorOpen,
  Grid3x3,
  Ruler,
  Layers,
  Columns,
  Building2,
  ChevronDown,
  ChevronRight,
  Plus,
  Minus,
  Type,
  Box,
  RotateCw,
  Wind,
  Moon,
  Sun,
  Trash2,
  BookOpen,
} from 'lucide-react';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';

type BimStory = 'Ground Floor' | 'First Floor' | 'Roof Level';
type BimTool = 'select' | 'wall' | 'door' | 'window' | 'column' | 'beam' | 'zone' | 'text';

interface BimElement {
  id: string;
  story: BimStory;
  type: 'wall' | 'door' | 'window' | 'column' | 'zone';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  thicknessMm: number;
  heightMm: number;
  material: string;
  layer: string;
  fireRating: string;
  keynote: string;
  idsStatus: 'Pass' | 'Check';
}

const INITIAL_ELEMENTS: BimElement[] = [
  { id: 'w-n', story: 'Ground Floor', type: 'wall', label: 'W-01 Exterior North', x: 110, y: 78, w: 560, h: 16, thicknessMm: 320, heightMm: 3400, material: 'Insulated Precast Concrete', layer: 'A-WALL-EXTR', fireRating: 'REI 120', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'w-s', story: 'Ground Floor', type: 'wall', label: 'W-02 Exterior South', x: 110, y: 406, w: 560, h: 16, thicknessMm: 320, heightMm: 3400, material: 'Insulated Precast Concrete', layer: 'A-WALL-EXTR', fireRating: 'REI 120', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'w-w', story: 'Ground Floor', type: 'wall', label: 'W-03 Exterior West', x: 110, y: 78, w: 16, h: 344, thicknessMm: 320, heightMm: 3400, material: 'Insulated Precast Concrete', layer: 'A-WALL-EXTR', fireRating: 'REI 120', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'w-e', story: 'Ground Floor', type: 'wall', label: 'W-04 Exterior East', x: 654, y: 78, w: 16, h: 344, thicknessMm: 320, heightMm: 3400, material: 'Insulated Precast Concrete', layer: 'A-WALL-EXTR', fireRating: 'REI 120', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'w-core', story: 'Ground Floor', type: 'wall', label: 'W-05 Central Spine', x: 355, y: 94, w: 12, h: 312, thicknessMm: 180, heightMm: 3400, material: 'Acoustic Blockwork Core', layer: 'A-WALL-INTR', fireRating: 'EI 90', keynote: 'KN-04.22', idsStatus: 'Pass' },
  { id: 'w-sub', story: 'Ground Floor', type: 'wall', label: 'W-06 Conf Partition', x: 126, y: 248, w: 229, h: 10, thicknessMm: 120, heightMm: 3400, material: 'Double-Layer Gypsum', layer: 'A-WALL-INTR', fireRating: 'EI 60', keynote: 'KN-09.21', idsStatus: 'Pass' },
  { id: 'win-n1', story: 'Ground Floor', type: 'window', label: 'CW-01 North Curtain Wall', x: 170, y: 76, w: 140, h: 20, thicknessMm: 150, heightMm: 2200, material: 'Triple-Glazed Low-E Alu', layer: 'A-GLAZ', fireRating: 'None', keynote: 'KN-08.44', idsStatus: 'Pass' },
  { id: 'win-n2', story: 'Ground Floor', type: 'window', label: 'CW-02 Studio Glazing', x: 420, y: 76, w: 185, h: 20, thicknessMm: 150, heightMm: 2200, material: 'Triple-Glazed Low-E Alu', layer: 'A-GLAZ', fireRating: 'None', keynote: 'KN-08.44', idsStatus: 'Pass' },
  { id: 'win-e', story: 'Ground Floor', type: 'window', label: 'GL-03 East Window', x: 652, y: 170, w: 20, h: 140, thicknessMm: 150, heightMm: 2100, material: 'Triple-Glazed Low-E Alu', layer: 'A-GLAZ', fireRating: 'None', keynote: 'KN-08.51', idsStatus: 'Check' },
  { id: 'd-01', story: 'Ground Floor', type: 'door', label: 'D-01 Main Entrance', x: 200, y: 404, w: 54, h: 22, thicknessMm: 65, heightMm: 2300, material: 'Anodized Glass Pivot', layer: 'A-DOOR', fireRating: 'EI 30', keynote: 'KN-08.11', idsStatus: 'Pass' },
  { id: 'd-02', story: 'Ground Floor', type: 'door', label: 'D-02 Studio Access', x: 350, y: 310, w: 46, h: 20, thicknessMm: 50, heightMm: 2100, material: 'Solid Core Oak', layer: 'A-DOOR', fireRating: 'EI 30', keynote: 'KN-08.14', idsStatus: 'Pass' },
  { id: 'col-1', story: 'Ground Floor', type: 'column', label: 'C-01 Steel HEB 280', x: 110, y: 78, w: 20, h: 20, thicknessMm: 280, heightMm: 3400, material: 'Steel S355', layer: 'S-COLS', fireRating: 'R 90', keynote: 'KN-05.12', idsStatus: 'Pass' },
  { id: 'col-2', story: 'Ground Floor', type: 'column', label: 'C-02 Steel HEB 280', x: 351, y: 78, w: 20, h: 20, thicknessMm: 280, heightMm: 3400, material: 'Steel S355', layer: 'S-COLS', fireRating: 'R 90', keynote: 'KN-05.12', idsStatus: 'Pass' },
  { id: 'col-3', story: 'Ground Floor', type: 'column', label: 'C-03 Steel HEB 280', x: 650, y: 78, w: 20, h: 20, thicknessMm: 280, heightMm: 3400, material: 'Steel S355', layer: 'S-COLS', fireRating: 'R 90', keynote: 'KN-05.12', idsStatus: 'Pass' },
  { id: 'z-1', story: 'Ground Floor', type: 'zone', label: '01 · Conference Room · 34.8 m²', x: 132, y: 100, w: 216, h: 142, thicknessMm: 0, heightMm: 3400, material: 'Oak Herringbone', layer: 'A-ZONE', fireRating: 'N/A', keynote: 'KN-09.64', idsStatus: 'Pass' },
  { id: 'z-2', story: 'Ground Floor', type: 'zone', label: '02 · Reception Lobby · 38.2 m²', x: 132, y: 264, w: 216, h: 136, thicknessMm: 0, heightMm: 3400, material: 'Honed Terrazzo', layer: 'A-ZONE', fireRating: 'N/A', keynote: 'KN-09.66', idsStatus: 'Pass' },
  { id: 'z-3', story: 'Ground Floor', type: 'zone', label: '03 · Engineering Studio · 92.6 m²', x: 374, y: 100, w: 274, h: 300, thicknessMm: 0, heightMm: 3400, material: 'Acoustic Plank', layer: 'A-ZONE', fireRating: 'N/A', keynote: 'KN-09.65', idsStatus: 'Pass' },
  { id: 'f1-wn', story: 'First Floor', type: 'wall', label: 'W-11 North Slab Edge', x: 110, y: 78, w: 560, h: 16, thicknessMm: 260, heightMm: 3100, material: 'Precast Concrete Panel', layer: 'A-WALL-EXTR', fireRating: 'REI 90', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'f1-ws', story: 'First Floor', type: 'wall', label: 'W-12 South Slab Edge', x: 110, y: 406, w: 560, h: 16, thicknessMm: 260, heightMm: 3100, material: 'Precast Concrete Panel', layer: 'A-WALL-EXTR', fireRating: 'REI 90', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'f1-ww', story: 'First Floor', type: 'wall', label: 'W-13 West Wall', x: 110, y: 78, w: 16, h: 344, thicknessMm: 260, heightMm: 3100, material: 'Precast Concrete Panel', layer: 'A-WALL-EXTR', fireRating: 'REI 90', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'f1-we', story: 'First Floor', type: 'wall', label: 'W-14 East Wall', x: 654, y: 78, w: 16, h: 344, thicknessMm: 260, heightMm: 3100, material: 'Precast Concrete Panel', layer: 'A-WALL-EXTR', fireRating: 'REI 90', keynote: 'KN-03.34', idsStatus: 'Pass' },
  { id: 'f1-z1', story: 'First Floor', type: 'zone', label: 'L1 · Executive Floorplate · 165.4 m²', x: 132, y: 100, w: 516, h: 300, thicknessMm: 0, heightMm: 3100, material: 'Modular Carpet Tile', layer: 'A-ZONE', fireRating: 'N/A', keynote: 'KN-09.68', idsStatus: 'Pass' },
  { id: 'r-1', story: 'Roof Level', type: 'wall', label: 'Parapet & PV Array Deck', x: 110, y: 78, w: 560, h: 344, thicknessMm: 200, heightMm: 950, material: 'Zinc Seam Roofing', layer: 'A-ROOF', fireRating: 'REI 60', keynote: 'KN-07.41', idsStatus: 'Pass' },
];

const KEYNOTE_LEGEND = [
  { code: 'KN-03.34', title: 'Insulated Precast Concrete Facade Wall', spec: 'U = 0.16 W/m²K, REI 120 acoustic sandwich panel' },
  { code: 'KN-04.22', title: 'Acoustic Blockwork Spine Core', spec: '180mm dense concrete block, STC 58 rated' },
  { code: 'KN-05.12', title: 'Hot-Rolled Steel Column HEB 280', spec: 'S355 steel, intumescent paint R90 protection' },
  { code: 'KN-07.41', title: 'Standing Seam Zinc Roofing & PV Rail', spec: '0.8mm titanium-zinc with ballasted mounting' },
  { code: 'KN-08.11', title: 'Anodized Aluminum Glass Pivot Entrance', spec: 'Low-E double laminated safety glazing, EI 30' },
  { code: 'KN-08.44', title: 'Triple-Glazed Low-E Curtain Wall', spec: 'Thermal break frame, Ug = 0.6 W/m²K' },
  { code: 'KN-09.21', title: 'Double-Layer Acoustic Gypsum Partition', spec: '120mm metal stud cavity w/ mineral wool' },
  { code: 'KN-09.64', title: 'Engineered Oak Herringbone Flooring', spec: '15mm European oak over acoustic underlay' },
];

export const HiArchWorkspace: React.FC = () => {
  const [activeStory, setActiveStory] = useState<BimStory>('Ground Floor');
  const [activeTool, setActiveTool] = useState<BimTool>('select');
  const [elements, setElements] = useState<BimElement[]>(INITIAL_ELEMENTS);
  const [selectedId, setSelectedId] = useState<string>('w-n');
  const [navTab, setNavTab] = useState<'project' | 'view' | 'layout'>('project');
  const [viewMode, setViewMode] = useState<'plan' | 'elevation' | '3d' | 'schedule' | 'keynotes' | 'coordination' | 'takeoff' | 'ifc'>('plan');
  const [clashes, setClashes] = useState([
    { id: 'CL-104', pair: 'HVAC Supply Duct × Steel Beam B-101', zone: 'Grid B / L1', severity: 'Hard', status: 'Open', rfi: 'RFI-019' },
    { id: 'CL-108', pair: 'Fire Damper Access × Acoustic Partition', zone: 'Core B2', severity: 'Clearance', status: 'Open', rfi: 'RFI-022' },
    { id: 'CL-112', pair: 'Cable Tray × Glazing Mullion CW-01', zone: 'North Facade', severity: 'Soft', status: 'Resolved', rfi: 'BCF-011' },
  ]);
  const [clashFilter, setClashFilter] = useState<'All' | 'Open' | 'Resolved'>('All');
  const [newClashPair, setNewClashPair] = useState('');
  const [newClashZone, setNewClashZone] = useState('Grid C / L1');
  const [newClashSeverity, setNewClashSeverity] = useState<'Hard' | 'Clearance' | 'Soft'>('Hard');
  const [designOption, setDesignOption] = useState('Option A · Steel Diagrid');
  const [projectTitle, setProjectTitle] = useState('North Wing Research Lab');
  const [projectClient, setProjectClient] = useState('HI Civic Works');
  const [projectCode, setProjectCode] = useState('NW-2026-R4');
  const [phases, setPhases] = useState<Array<{ id: string; label: string; status: 'ISSUED' | 'COORDINATION' | 'DRAFT' }>>([
    { id: 'ph1', label: 'Phase 1 · Substructure & Core', status: 'ISSUED' },
    { id: 'ph2', label: 'Phase 2 · Superstructure & Facade', status: 'COORDINATION' },
    { id: 'ph3', label: 'Phase 3 · MEP Fit-out & Commissioning', status: 'DRAFT' },
  ]);
  const [idsChecks, setIdsChecks] = useState([
    { id: 'id1', rule: 'IfcWall fire rating property populated', passed: true },
    { id: 'id2', rule: 'IfcDoor accessibility width ≥ 900 mm', passed: true },
    { id: 'id3', rule: 'IfcWindow thermal U-value declared', passed: false },
  ]);
  const [scale, setScale] = useState('1:100');
  const [storiesOpen, setStoriesOpen] = useState(true);
  const [showMepOverlay, setShowMepOverlay] = useState(false);
  const [darkUi, setDarkUi] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const visibleElements = elements.filter((el) => el.story === activeStory);
  const selected = elements.find((el) => el.id === selectedId) ?? visibleElements[0] ?? null;

  const rotateSelected90 = () => {
    if (!selected) return;
    setElements((prev) =>
      prev.map((el) => {
        if (el.id !== selected.id) return el;
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        return { ...el, x: Math.round(cx - el.h / 2), y: Math.round(cy - el.w / 2), w: el.h, h: el.w };
      })
    );
    flash(`Rotated ${selected.label} 90°`);
  };

  const deleteSelected = () => {
    if (!selected) return;
    setElements((prev) => prev.filter((el) => el.id !== selected.id));
    setSelectedId('');
    flash(`Deleted ${selected.label}`);
  };

  const runIdsCheck = () => {
    setViewMode('schedule');
    flash(`IDS openBIM check complete: ${elements.filter((e) => e.idsStatus === 'Pass').length}/${elements.length} passed`);
  };

  const handlePlanClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeTool === 'select' || activeTool === 'text' || activeTool === 'beam') {
      if (activeTool === 'beam') flash('Click-drag beams in 3D or edit HEB profile in Schedule');
      if (activeTool === 'text') flash('Keynote callout linked to selected BIM element');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 780);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 500);
    const id = `bim-${Date.now()}`;
    const next: BimElement =
      activeTool === 'wall'
        ? { id, story: activeStory, type: 'wall', label: `W-${elements.length + 1} Partition`, x: x - 55, y: y - 6, w: 110, h: 12, thicknessMm: 180, heightMm: 3400, material: 'Acoustic Blockwork', layer: 'A-WALL-INTR', fireRating: 'EI 60', keynote: 'KN-04.22', idsStatus: 'Pass' }
        : activeTool === 'door'
          ? { id, story: activeStory, type: 'door', label: `D-${elements.length + 1} Timber Door`, x: x - 20, y: y - 8, w: 40, h: 16, thicknessMm: 50, heightMm: 2100, material: 'Flush Oak', layer: 'A-DOOR', fireRating: 'EI 30', keynote: 'KN-08.11', idsStatus: 'Pass' }
          : activeTool === 'window'
            ? { id, story: activeStory, type: 'window', label: `GL-${elements.length + 1} Window`, x: x - 35, y: y - 6, w: 70, h: 12, thicknessMm: 120, heightMm: 1800, material: 'Aluminum Frame', layer: 'A-GLAZ', fireRating: 'None', keynote: 'KN-08.44', idsStatus: 'Check' }
            : activeTool === 'column'
              ? { id, story: activeStory, type: 'column', label: `C-${elements.length + 1} Column`, x: x - 10, y: y - 10, w: 20, h: 20, thicknessMm: 280, heightMm: 3400, material: 'Steel S355', layer: 'S-COLS', fireRating: 'R 90', keynote: 'KN-05.12', idsStatus: 'Pass' }
              : { id, story: activeStory, type: 'zone', label: `Zone ${elements.length + 1} · 16.4 m²`, x: x - 50, y: y - 35, w: 100, h: 70, thicknessMm: 0, heightMm: 3400, material: 'Polished Concrete', layer: 'A-ZONE', fireRating: 'N/A', keynote: 'KN-09.64', idsStatus: 'Pass' };
    setElements((prev) => [...prev, next]);
    setSelectedId(id);
    setActiveTool('select');
    flash(`Placed ${next.label}`);
  };

  const menus: Record<string, Array<{ label: string; action: () => void }>> = {
    File: [
      { label: 'New BIM Project (.pln)', action: () => { setElements(INITIAL_ELEMENTS); setActiveStory('Ground Floor'); flash('Reset to template project'); } },
      { label: 'Save Snapshot', action: () => flash('Saved NorthWing_Level01_Rev4.pln') },
      { label: 'Export IFC 4.3 Package', action: () => flash('Exported IFC 4.3 openBIM model') },
    ],
    Edit: [
      { label: 'Quick Rotate 90°', action: rotateSelected90 },
      { label: 'Delete Selected Element', action: deleteSelected },
    ],
    View: [
      { label: 'Ground Floor Plan', action: () => { setActiveStory('Ground Floor'); setViewMode('plan'); } },
      { label: 'North Elevation (E-01)', action: () => setViewMode('elevation') },
      { label: '3D Axonometric', action: () => setViewMode('3d') },
      { label: 'Toggle MEP Designer Overlay', action: () => setShowMepOverlay((v) => !v) },
      { label: darkUi ? 'Switch to Light Mode' : 'Switch to Dark Mode', action: () => setDarkUi((d) => !d) },
    ],
    Design: [
      { label: 'Wall Tool', action: () => setActiveTool('wall') },
      { label: 'Column Tool', action: () => setActiveTool('column') },
      { label: 'Door Tool', action: () => setActiveTool('door') },
      { label: 'Window Tool', action: () => setActiveTool('window') },
      { label: 'Zone Stamp Tool', action: () => setActiveTool('zone') },
    ],
    Document: [
      { label: 'Interactive BIM Schedule', action: () => setViewMode('schedule') },
      { label: 'Keynote Workflow & Legend', action: () => setViewMode('keynotes') },
    ],
    Options: [
      { label: 'Run IDS openBIM Compliance Check', action: runIdsCheck },
      { label: 'Reset Scale 1:100', action: () => { setScale('1:100'); flash('Scale set to 1:100'); } },
    ],
    Teamwork: [
      { label: 'Send & Receive Changes', action: () => flash('Teamwork synced · 0 conflicts') },
      { label: 'Reserve Selected Element', action: () => flash(selected ? `Reserved ${selected.label}` : 'Select an element first') },
    ],
    Window: [
      { label: 'Project Map', action: () => setNavTab('project') },
      { label: 'View Map', action: () => setNavTab('view') },
      { label: 'Layout Book', action: () => setNavTab('layout') },
    ],
  };

  const chromeBg = darkUi ? 'bg-[#0a1222] text-slate-100 border-[#1e3256]' : 'bg-[#f4f7fc] text-slate-900 border-slate-300';
  const barBg = darkUi ? 'bg-[#0c162b] text-slate-100 border-[#1e3256]' : 'bg-white text-slate-900 border-slate-300';

  return (
    <div className={`h-full flex flex-col overflow-hidden select-none text-xs ${darkUi ? 'bg-[#070d19] text-slate-100' : 'bg-[#eef2f9] text-slate-900'}`} onClick={() => openMenu && setOpenMenu(null)}>
      {/* Desktop Menu Bar */}
      <div className={`h-7 border-b px-3 flex items-center justify-between text-[11px] shrink-0 relative ${chromeBg}`}>
        <div className="flex items-center gap-1 overflow-x-auto">
          <span className="font-bold text-sky-500 flex items-center gap-1 mr-2"><Building2 className="h-3.5 w-3.5" />Hi Arch 29</span>
          {Object.keys(menus).map((m) => (
            <div key={m} className="relative">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpenMenu(openMenu === m ? null : m); }}
                className={`px-2 py-0.5 rounded whitespace-nowrap ${openMenu === m ? 'bg-sky-700 text-white' : darkUi ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-700 hover:bg-slate-200'}`}
              >
                {m}
              </button>
              {openMenu === m && (
                <div className={`absolute left-0 top-full mt-0.5 z-50 min-w-[215px] rounded border shadow-xl py-1 ${barBg}`}>
                  {menus[m].map((item) => (
                    <button key={item.label} type="button" onClick={() => { item.action(); setOpenMenu(null); }} className="w-full text-left px-3 py-1.5 text-[11px] hover:bg-sky-700 hover:text-white">
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {toast && <span className="text-emerald-500 font-medium hidden sm:inline">{toast}</span>}
          <span className="font-mono opacity-60 hidden lg:inline">NorthWing_Level01_Rev4.pln</span>
        </div>
      </div>

      {/* Archicad 29 Info Box */}
      <div className={`h-10 border-b px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto ${barBg}`}>
        <div className="flex items-center gap-1.5">
          {([
            { id: 'plan', label: '0. Plan' },
            { id: 'elevation', label: 'E-01 Elev' },
            { id: '3d', label: '3D Axo' },
            { id: 'schedule', label: 'BIM Schedule' },
            { id: 'keynotes', label: 'Keynotes' },
            { id: 'coordination', label: 'Clash / BCF' },
            { id: 'takeoff', label: 'Takeoff' },
            { id: 'ifc', label: 'IFC / Phases' },
          ] as const).map((v) => (
            <button key={v.id} type="button" onClick={() => setViewMode(v.id)} className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${viewMode === v.id ? 'bg-sky-700 text-white' : darkUi ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-600 hover:bg-slate-100'}`}>
              {v.label}
            </button>
          ))}
          <span className="h-4 w-px bg-slate-400/40 mx-1" />
          <button type="button" onClick={() => { setShowMepOverlay((v) => !v); flash(!showMepOverlay ? 'MEP Designer duct overlay ON' : 'MEP Designer overlay OFF'); }} className={`px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap ${showMepOverlay ? 'bg-teal-600 text-white' : darkUi ? 'hover:bg-slate-700' : 'hover:bg-slate-100'}`}>
            <Wind className="h-3.5 w-3.5" /> MEP Routes
          </button>
          <button type="button" onClick={rotateSelected90} title="Quick Rotate 90°" className={`px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap ${darkUi ? 'hover:bg-slate-700' : 'hover:bg-slate-100'}`}>
            <RotateCw className="h-3.5 w-3.5" /> 90°
          </button>
          <button type="button" onClick={() => setDarkUi((d) => !d)} title="Toggle Dark Mode" className={`p-1 rounded ${darkUi ? 'hover:bg-slate-700 text-amber-400' : 'hover:bg-slate-100 text-slate-600'}`}>
            {darkUi ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <button type="button" onClick={() => setActiveTool('wall')} className="px-2.5 py-1 bg-sky-700 hover:bg-sky-800 text-white rounded flex items-center gap-1 font-medium shrink-0">
          <Plus className="h-3.5 w-3.5" /> Wall
        </button>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Left BIM Toolbox */}
        <aside aria-label="BIM toolbox" className={`w-[50px] border-r py-2 px-1 flex flex-col items-center gap-1 shrink-0 ${chromeBg}`}>
          {([
            { id: 'select', icon: MousePointer2, label: 'Arrow Select' },
            { id: 'wall', icon: Square, label: 'Wall Tool' },
            { id: 'column', icon: Columns, label: 'Column Tool' },
            { id: 'beam', icon: Minus, label: 'Beam Tool' },
            { id: 'door', icon: DoorOpen, label: 'Door Tool' },
            { id: 'window', icon: Grid3x3, label: 'Window Tool' },
            { id: 'zone', icon: Layers, label: 'Zone Stamp' },
            { id: 'text', icon: Type, label: 'Keynote Label' },
          ] as const).map(({ id, icon: Icon, label }) => (
            <button key={id} type="button" title={label} aria-label={label} onClick={() => { setActiveTool(id); flash(`Tool: ${label}`); }} className={`w-full h-8 rounded flex items-center justify-center ${activeTool === id ? 'bg-sky-700 text-white' : darkUi ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-600 hover:bg-slate-200'}`}>
              <Icon className="h-4 w-4" />
            </button>
          ))}
          <button type="button" title="3D View" onClick={() => setViewMode('3d')} className={`mt-auto w-full h-8 rounded flex items-center justify-center ${viewMode === '3d' ? 'bg-sky-700 text-white' : darkUi ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-600 hover:bg-slate-200'}`}>
            <Box className="h-4 w-4" />
          </button>
        </aside>

        {/* Viewport */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className={`px-3 pt-2 shrink-0 ${darkUi ? 'bg-[#060b14]' : 'bg-[#f1f5fb]'}`}>
            <WorkspaceGhostBanner compact />
          </div>
          <div className={`flex-1 overflow-auto flex items-center justify-center p-4 ${darkUi ? 'bg-[#060b14]' : 'bg-white'}`}>
          {viewMode === 'plan' && (
            <svg viewBox="0 0 780 500" onClick={handlePlanClick} className={`w-full max-w-[960px] h-auto border border-slate-200 bg-white ${activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'}`}>
              <defs>
                <pattern id="arch-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#64748b" strokeWidth="1" />
                </pattern>
              </defs>

              {[118, 361, 662].map((gx, i) => (
                <g key={gx}>
                  <line x1={gx} y1={32} x2={gx} y2={468} stroke="#94a3b8" strokeWidth="0.7" strokeDasharray="8 4 2 4" />
                  <circle cx={gx} cy={22} r={11} fill="#fff" stroke="#475569" strokeWidth="1" />
                  <text x={gx} y={26} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#0f172a">{String.fromCharCode(65 + i)}</text>
                </g>
              ))}
              {[86, 253, 414].map((gy, i) => (
                <g key={gy}>
                  <line x1={46} y1={gy} x2={730} y2={gy} stroke="#94a3b8" strokeWidth="0.7" strokeDasharray="8 4 2 4" />
                  <circle cx={34} cy={gy} r={11} fill="#fff" stroke="#475569" strokeWidth="1" />
                  <text x={34} y={gy + 3.5} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#0f172a">{i + 1}</text>
                </g>
              ))}

              {visibleElements.filter((e) => e.type === 'zone').map((el) => (
                <g key={el.id} onClick={(e) => { e.stopPropagation(); setSelectedId(el.id); }} className="cursor-pointer">
                  <rect x={el.x} y={el.y} width={el.w} height={el.h} fill={el.id === selectedId ? '#e0f2fe' : '#f8fafc'} stroke={el.id === selectedId ? '#0284c7' : '#e2e8f0'} />
                </g>
              ))}

              {activeStory === 'Ground Floor' && (
                <g stroke="#64748b" strokeWidth="0.9" fill="none">
                  <rect x={182} y={145} width={114} height={46} rx={4} fill="#f1f5f9" />
                  {[192, 222, 252, 280].map((cx) => (
                    <React.Fragment key={cx}>
                      <rect x={cx} y={132} width={14} height={10} rx={2} />
                      <rect x={cx} y={194} width={14} height={10} rx={2} />
                    </React.Fragment>
                  ))}
                  <path d="M 150 320 L 235 320 L 235 340 L 170 340 L 170 370 L 150 370 Z" fill="#e2e8f0" />
                  {[410, 520].map((dx) => (
                    <React.Fragment key={dx}>
                      <rect x={dx} y={135} width={92} height={44} fill="#f1f5f9" />
                      <line x1={dx} y1={157} x2={dx + 92} y2={157} />
                      <rect x={dx + 16} y={124} width={16} height={8} rx={2} />
                      <rect x={dx + 60} y={124} width={16} height={8} rx={2} />
                      <rect x={dx + 16} y={182} width={16} height={8} rx={2} />
                      <rect x={dx + 60} y={182} width={16} height={8} rx={2} />
                    </React.Fragment>
                  ))}
                  <rect x={548} y={295} width={96} height={96} fill="#ffffff" stroke="#334155" />
                  {Array.from({ length: 9 }).map((_, i) => (
                    <line key={i} x1={548 + i * 10.6} y1={295} x2={548 + i * 10.6} y2={391} stroke="#475569" strokeWidth="0.8" />
                  ))}
                  <line x1={556} y1={343} x2={636} y2={343} stroke="#0f172a" strokeWidth="1" />
                  <path d="M 628 338 L 636 343 L 628 348" fill="none" stroke="#0f172a" strokeWidth="1" />
                  <rect x={553} y={329} width={38} height={11} rx={2} fill="#ffffff" stroke="none" />
                  <text x={556} y={337} fontSize="7" fontFamily="JetBrains Mono" fontWeight="600" fill="#0f172a" stroke="none">UP 16R</text>
                </g>
              )}

              {/* MEP Designer Duct & Supply Route Overlay (Archicad 29) */}
              {showMepOverlay && (
                <g pointerEvents="none">
                  <path d="M 155 118 H 620 V 275 H 410" fill="none" stroke="#0d9488" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.35" />
                  <path d="M 155 118 H 620 V 275 H 410" fill="none" stroke="#0f766e" strokeWidth="2" strokeDasharray="8 5" />
                  <rect x={232} y={110} width={16} height={16} fill="#0d9488" opacity="0.85" />
                  <rect x={448} y={110} width={16} height={16} fill="#0d9488" opacity="0.85" />
                  <rect x={402} y={267} width={16} height={16} fill="#0d9488" opacity="0.85" />
                  <rect x={470} y={96} width={120} height={15} rx={2} fill="#0f766e" />
                  <text x={530} y={107} textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono" fill="#ffffff">HVAC SUPPLY 400×250</text>
                </g>
              )}

              {visibleElements.filter((e) => e.type === 'zone').map((el) => {
                const offsetX = el.label.includes('Reception') ? 26 : 0;
                const offsetY = el.label.includes('Reception') ? -26 : 0;
                return (
                  <g key={`${el.id}-lbl`} pointerEvents="none">
                    <rect x={el.x + el.w / 2 - 76 + offsetX} y={el.y + el.h / 2 - 12 + offsetY} width={152} height={24} fill="rgba(255,255,255,0.92)" stroke="#94a3b8" strokeWidth="0.6" />
                    <text x={el.x + el.w / 2 + offsetX} y={el.y + el.h / 2 + 3 + offsetY} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#0f172a">
                      {el.label}
                    </text>
                  </g>
                );
              })}

              {visibleElements.filter((e) => e.type !== 'zone').map((el) => {
                const isSel = el.id === selectedId;
                return (
                  <g key={el.id} onClick={(e) => { e.stopPropagation(); setSelectedId(el.id); }} className="cursor-pointer">
                    {el.type === 'wall' && <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="url(#arch-hatch)" stroke={isSel ? '#0284c7' : '#0f172a'} strokeWidth={isSel ? 2 : 1.2} />}
                    {el.type === 'column' && <rect x={el.x} y={el.y} width={el.w} height={el.h} fill={isSel ? '#0284c7' : '#0f172a'} stroke="#fff" strokeWidth="1" />}
                    {el.type === 'door' && (
                      <>
                        <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="#fff" stroke={isSel ? '#0284c7' : '#0f172a'} />
                        <path d={`M ${el.x} ${el.y} A ${el.w} ${el.w} 0 0 1 ${el.x + el.w} ${el.y - el.w}`} fill="none" stroke="#475569" strokeWidth="1" />
                        <line x1={el.x} y1={el.y} x2={el.x} y2={el.y - el.w} stroke="#0f172a" strokeWidth="1.8" />
                      </>
                    )}
                    {el.type === 'window' && (
                      <>
                        <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="#e0f2fe" stroke={isSel ? '#0284c7' : '#0369a1'} strokeWidth="1.5" />
                        {el.w > el.h ? (
                          <line x1={el.x} y1={el.y + el.h / 2} x2={el.x + el.w} y2={el.y + el.h / 2} stroke="#0369a1" strokeWidth="1" />
                        ) : (
                          <line x1={el.x + el.w / 2} y1={el.y} x2={el.x + el.w / 2} y2={el.y + el.h} stroke="#0369a1" strokeWidth="1" />
                        )}
                      </>
                    )}
                  </g>
                );
              })}

              <g stroke="#0f172a" strokeWidth="0.9" fontFamily="JetBrains Mono" fontSize="9.5" fill="#0f172a">
                <line x1={110} y1={452} x2={670} y2={452} />
                <line x1={110} y1={446} x2={110} y2={458} />
                <line x1={361} y1={446} x2={361} y2={458} />
                <line x1={670} y1={446} x2={670} y2={458} />
                <text x={235} y={447} textAnchor="middle">7,850</text>
                <text x={515} y={447} textAnchor="middle">9,650</text>
                <line x1={110} y1={474} x2={670} y2={474} />
                <text x={390} y={470} textAnchor="middle" fontWeight="600">17,500 mm (OVERALL)</text>
              </g>
            </svg>
          )}

          {viewMode === 'elevation' && (
            <svg viewBox="0 0 780 420" className="w-full max-w-[920px] h-auto border border-slate-200 bg-gradient-to-b from-sky-100/60 to-white">
              <line x1={30} y1={350} x2={750} y2={350} stroke="#0f172a" strokeWidth="2.5" />
              <rect x={140} y={230} width={500} height={120} fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
              <rect x={140} y={110} width={500} height={120} fill="#f1f5f9" stroke="#334155" strokeWidth="1.5" />
              <rect x={130} y={96} width={520} height={14} fill="#334155" />
              {[180, 290, 400, 510].map((wx) => (
                <React.Fragment key={wx}>
                  <rect x={wx} y={136} width={78} height={62} fill="#bae6fd" stroke="#0369a1" strokeWidth="1.3" />
                  <line x1={wx + 39} y1={136} x2={wx + 39} y2={198} stroke="#0369a1" strokeWidth="0.9" />
                  <rect x={wx} y={256} width={78} height={62} fill="#bae6fd" stroke="#0369a1" strokeWidth="1.3" />
                  <line x1={wx + 39} y1={256} x2={wx + 39} y2={318} stroke="#0369a1" strokeWidth="0.9" />
                </React.Fragment>
              ))}
              {[{ y: 350, l: 'GF ±0.00 m' }, { y: 230, l: 'L1 +3.40 m' }, { y: 110, l: 'RF +6.50 m' }].map((lv) => (
                <g key={lv.l}>
                  <line x1={70} y1={lv.y} x2={135} y2={lv.y} stroke="#64748b" strokeDasharray="4 3" />
                  <text x={66} y={lv.y + 4} textAnchor="end" fontSize="10" fontFamily="JetBrains Mono" fill="#0f172a">{lv.l}</text>
                </g>
              ))}
            </svg>
          )}

          {viewMode === '3d' && (
            <svg viewBox="0 0 780 440" className="w-full max-w-[920px] h-auto border border-slate-200 bg-gradient-to-b from-slate-100 to-slate-200">
              <polygon points="390,340 160,235 390,130 620,235" fill="#cbd5e1" stroke="#64748b" />
              <polygon points="210,215 390,132 390,220 210,302" fill="#e2e8f0" stroke="#334155" />
              <polygon points="390,132 570,215 570,302 390,220" fill="#94a3b8" stroke="#334155" />
              <polygon points="250,155 410,82 540,142 380,215" fill="#f8fafc" stroke="#334155" />
              <polygon points="250,155 380,215 380,268 250,208" fill="#bae6fd" stroke="#0369a1" />
              <polygon points="380,215 540,142 540,195 380,268" fill="#0284c7" stroke="#075985" />
              <text x={390} y={405} textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono" fill="#334155">
                3D Axonometric Cutaway — NorthWing_Level01_Rev4.pln
              </text>
            </svg>
          )}

          {viewMode === 'schedule' && (
            <div className="w-full max-w-5xl self-start">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold">Interactive BIM Element Schedule ({elements.length} items)</h2>
                <button type="button" onClick={runIdsCheck} className="px-2.5 py-1 bg-sky-700 text-white rounded text-xs font-medium">Run IDS openBIM Audit</button>
              </div>
              <div className="overflow-x-auto border border-slate-300 rounded bg-white text-slate-900">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">ID / Name</th>
                      <th className="py-2 px-3">Keynote</th>
                      <th className="py-2 px-3">Story</th>
                      <th className="py-2 px-3">Layer</th>
                      <th className="py-2 px-3">Material</th>
                      <th className="py-2 px-3 text-right">Height (mm)</th>
                      <th className="py-2 px-3">IDS openBIM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {elements.map((el) => (
                      <tr key={el.id} onClick={() => setSelectedId(el.id)} className={`cursor-pointer ${el.id === selectedId ? 'bg-sky-50' : 'hover:bg-slate-50'}`}>
                        <td className="py-1.5 px-3 font-medium">{el.label}</td>
                        <td className="py-1.5 px-3 font-mono text-sky-700">{el.keynote}</td>
                        <td className="py-1.5 px-3">{el.story}</td>
                        <td className="py-1.5 px-3 font-mono">{el.layer}</td>
                        <td className="py-1.5 px-3 text-slate-600">{el.material}</td>
                        <td className="py-1.5 px-3 font-mono tabular-nums text-right">{el.heightMm}</td>
                        <td className="py-1.5 px-3 font-mono font-semibold">
                          <span className={el.idsStatus === 'Pass' ? 'text-emerald-700' : 'text-amber-700'}>{el.idsStatus}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {viewMode === 'keynotes' && (
            <div className="w-full max-w-4xl self-start space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-1.5"><BookOpen className="h-4 w-4 text-sky-600" /> Keynotes Legend</h2>
                <button type="button" onClick={() => flash('Placed Keynote Legend on Layout A-101')} className="px-2.5 py-1 bg-sky-700 text-white rounded text-xs">Place on Sheet A-101</button>
              </div>
              <div className="border border-slate-300 rounded overflow-hidden bg-white text-slate-900">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-300 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Code</th>
                      <th className="py-2 px-3">Title</th>
                      <th className="py-2 px-3">Specification</th>
                      <th className="py-2 px-3 text-right">Linked Items</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {KEYNOTE_LEGEND.map((kn) => {
                      const count = elements.filter((e) => e.keynote === kn.code).length;
                      return (
                        <tr key={kn.code} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono font-semibold text-sky-700">{kn.code}</td>
                          <td className="py-2 px-3 font-medium">{kn.title}</td>
                          <td className="py-2 px-3 text-slate-600">{kn.spec}</td>
                          <td className="py-2 px-3 font-mono text-right">{count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {viewMode === 'coordination' && (() => {
            const visibleClashes = clashes.filter((c) => clashFilter === 'All' || c.status === clashFilter);
            const cardCls = darkUi ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900';
            const inputCls = darkUi ? 'border-slate-600 bg-slate-800 text-slate-100 placeholder:text-slate-400' : 'border-slate-300 bg-slate-50 text-slate-900';
            const theadCls = darkUi ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-600';
            const divideCls = darkUi ? 'divide-slate-700' : 'divide-slate-200';
            const accentText = darkUi ? 'text-sky-400' : 'text-sky-700';
            return (
              <div className="w-full max-w-5xl self-start space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">BIM Coordination · Clash Detection, BCF &amp; RFI Log</h2>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono">
                    {(['All', 'Open', 'Resolved'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setClashFilter(f)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${clashFilter === f ? 'bg-sky-700 text-white border-sky-700' : darkUi ? 'bg-slate-800 text-slate-200 border-slate-600' : 'bg-white text-slate-700 border-slate-300'}`}
                      >
                        {f}
                      </button>
                    ))}
                    <span className="ml-2 text-amber-600 tabular-nums">{clashes.filter((c) => c.status === 'Open').length} open</span>
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newClashPair.trim()) return;
                    const nextNum = 113 + clashes.length;
                    setClashes((prev) => [
                      { id: `CL-${nextNum}`, pair: newClashPair.trim(), zone: newClashZone.trim() || 'Grid A', severity: newClashSeverity, status: 'Open', rfi: `RFI-0${23 + clashes.length}` },
                      ...prev,
                    ]);
                    setNewClashPair('');
                    flash(`Logged clash CL-${nextNum} and generated RFI`);
                  }}
                  className={`grid grid-cols-1 md:grid-cols-12 gap-2 p-3 border rounded text-xs ${cardCls}`}
                >
                  <input
                    value={newClashPair}
                    onChange={(e) => setNewClashPair(e.target.value)}
                    placeholder="New RFI / BCF clash pair (e.g. Pipe Riser × Slab Edge)"
                    aria-label="New clash pair"
                    className={`md:col-span-5 px-2.5 py-1.5 border rounded ${inputCls}`}
                  />
                  <input
                    value={newClashZone}
                    onChange={(e) => setNewClashZone(e.target.value)}
                    placeholder="Zone"
                    aria-label="Clash zone"
                    className={`md:col-span-3 px-2.5 py-1.5 border rounded ${inputCls}`}
                  />
                  <select
                    value={newClashSeverity}
                    onChange={(e) => setNewClashSeverity(e.target.value as typeof newClashSeverity)}
                    aria-label="Clash severity"
                    className={`md:col-span-2 px-2 py-1.5 border rounded ${inputCls}`}
                  >
                    <option value="Hard">Hard</option>
                    <option value="Clearance">Clearance</option>
                    <option value="Soft">Soft</option>
                  </select>
                  <button type="submit" className="md:col-span-2 px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded font-semibold cursor-pointer">
                    Log Issue
                  </button>
                </form>
                <div className={`border rounded overflow-hidden ${cardCls}`}>
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className={`border-b ${theadCls}`}>
                      <tr>
                        <th className="py-2 px-3">ID</th>
                        <th className="py-2 px-3">Clash Pair</th>
                        <th className="py-2 px-3">Zone</th>
                        <th className="py-2 px-3">Severity</th>
                        <th className="py-2 px-3">BCF/RFI</th>
                        <th className="py-2 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${divideCls}`}>
                      {visibleClashes.map((c) => (
                        <tr key={c.id}>
                          <td className={`py-2 px-3 font-mono font-semibold ${accentText}`}>{c.id}</td>
                          <td className="py-2 px-3 font-medium">{c.pair}</td>
                          <td className="py-2 px-3">{c.zone}</td>
                          <td className="py-2 px-3 font-mono">{c.severity}</td>
                          <td className={`py-2 px-3 font-mono ${accentText}`}>{c.rfi}</td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setClashes((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: x.status === 'Open' ? 'Resolved' : 'Open' } : x)));
                                flash(`${c.id} marked ${c.status === 'Open' ? 'Resolved' : 'Open'}`);
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                                c.status === 'Resolved'
                                  ? darkUi ? 'bg-emerald-900/40 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                                  : darkUi ? 'bg-amber-900/40 text-amber-300' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {c.status}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {viewMode === 'takeoff' && (() => {
            const wallCount = elements.filter((e) => e.type === 'wall').length;
            const colCount = elements.filter((e) => e.type === 'column').length;
            const openCount = elements.filter((e) => e.type === 'door' || e.type === 'window').length;
            const zoneCount = elements.filter((e) => e.type === 'zone').length;
            const costRows = [
              { code: '03.30', item: 'Precast / Core Walls', qty: wallCount * 28, unit: 'm²', rate: 215 },
              { code: '05.12', item: 'Steel Columns HEB 280', qty: colCount, unit: 'ea', rate: 1850 },
              { code: '08.40', item: 'Curtain Wall & Doors', qty: openCount, unit: 'ea', rate: 3400 },
              { code: '09.60', item: 'Interior Floor Finishes', qty: zoneCount * 42, unit: 'm²', rate: 95 },
            ];
            const totalEst = costRows.reduce((sum, r) => sum + r.qty * r.rate, 0);
            const cardCls = darkUi ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900';
            const theadCls = darkUi ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-600';
            const tfootCls = darkUi ? 'bg-slate-800/70 border-slate-700' : 'bg-slate-50 border-slate-300';
            const divideCls = darkUi ? 'divide-slate-700' : 'divide-slate-200';
            const accentText = darkUi ? 'text-sky-400' : 'text-sky-700';
            return (
              <div className="w-full max-w-4xl self-start space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Live Quantity Takeoff (Derived from {elements.length} BIM Elements)</h2>
                  <span className="text-[10.5px] font-mono text-slate-500">Illustrative unit-rate preview</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Walls', value: wallCount, unit: 'segments' },
                    { label: 'Columns', value: colCount, unit: 'HEB 280' },
                    { label: 'Openings', value: openCount, unit: 'doors/win' },
                    { label: 'Zones', value: zoneCount, unit: 'spaces' },
                  ].map((k) => (
                    <div key={k.label} className={`p-3 border rounded ${cardCls}`}>
                      <div className="text-[10px] uppercase font-mono text-slate-500">{k.label}</div>
                      <div className={`text-2xl font-bold font-mono tabular-nums ${accentText}`}>{k.value}</div>
                      <div className="text-[10px] text-slate-500">{k.unit}</div>
                    </div>
                  ))}
                </div>
                <div className={`border rounded overflow-hidden ${cardCls}`}>
                  <table className="w-full text-xs text-left border-collapse font-mono">
                    <thead className={`border-b ${theadCls}`}>
                      <tr>
                        <th className="py-2 px-3">CSI</th>
                        <th className="py-2 px-3">Assembly</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Unit Rate</th>
                        <th className="py-2 px-3 text-right">Extended</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y tabular-nums ${divideCls}`}>
                      {costRows.map((r) => (
                        <tr key={r.code}>
                          <td className={`py-2 px-3 ${accentText}`}>{r.code}</td>
                          <td className="py-2 px-3 font-sans font-medium">{r.item}</td>
                          <td className="py-2 px-3 text-right">{r.qty} {r.unit}</td>
                          <td className="py-2 px-3 text-right">${r.rate.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right font-semibold">${(r.qty * r.rate).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className={`border-t font-bold tabular-nums ${tfootCls}`}>
                      <tr>
                        <td colSpan={4} className="py-2 px-3 text-right">Estimated Subtotal (Preview)</td>
                        <td className={`py-2 px-3 text-right ${accentText}`}>${totalEst.toLocaleString()}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            );
          })()}

          {viewMode === 'ifc' && (() => {
            const cardCls = darkUi ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900';
            const inputCls = darkUi ? 'border-slate-600 bg-slate-800 text-slate-100' : 'border-slate-300 bg-slate-50 text-slate-900';
            const selectCls = darkUi ? 'border-slate-600 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white text-slate-900';
            const rowBorder = darkUi ? 'border-slate-700' : 'border-slate-200';
            return (
              <div className="w-full max-w-4xl self-start space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">IFC 4.3 Schema, Design Options &amp; Project Phasing</h2>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Active Design Option"
                      value={designOption}
                      onChange={(e) => { setDesignOption(e.target.value); flash(`Switched to ${e.target.value}`); }}
                      className={`px-2 py-1 border rounded text-xs ${selectCls}`}
                    >
                      <option>Option A · Steel Diagrid</option>
                      <option>Option B · Hybrid CLT</option>
                      <option>Option C · Precast Core</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([`ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Hi Arch IFC4.3 - ${designOption}'),'2;1');\nENDSEC;\nDATA;\n/* Project: ${projectTitle} (${projectCode}) */\n/* ${elements.length} elements */\nENDSEC;\nEND-ISO-10303-21;\n`], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${projectCode}.ifc`;
                        a.click();
                        URL.revokeObjectURL(url);
                        flash(`Downloaded ${projectCode}.ifc`);
                      }}
                      className="px-2.5 py-1 bg-sky-700 hover:bg-sky-800 text-white rounded text-xs cursor-pointer"
                    >
                      Export .IFC
                    </button>
                  </div>
                </div>
                <div className={`grid grid-cols-1 md:grid-cols-3 gap-2 p-3 border rounded text-xs ${cardCls}`}>
                  <label className="space-y-1">
                    <span className="text-[10px] font-mono uppercase text-slate-500">Project Title</span>
                    <input value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className={`w-full px-2 py-1 border rounded ${inputCls}`} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-mono uppercase text-slate-500">Client</span>
                    <input value={projectClient} onChange={(e) => setProjectClient(e.target.value)} className={`w-full px-2 py-1 border rounded ${inputCls}`} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-mono uppercase text-slate-500">Code</span>
                    <input value={projectCode} onChange={(e) => setProjectCode(e.target.value)} className={`w-full px-2 py-1 border rounded font-mono ${inputCls}`} />
                  </label>
                </div>
                <div className={`border rounded p-3 font-mono text-xs space-y-2 ${cardCls}`}>
                  {phases.map((ph) => (
                    <div key={ph.id} className={`flex items-center justify-between border-b last:border-b-0 pb-1.5 last:pb-0 ${rowBorder}`}>
                      <span>{ph.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const order: Array<'DRAFT' | 'COORDINATION' | 'ISSUED'> = ['DRAFT', 'COORDINATION', 'ISSUED'];
                          const next = order[(order.indexOf(ph.status) + 1) % order.length];
                          setPhases((prev) => prev.map((x) => (x.id === ph.id ? { ...x, status: next } : x)));
                          flash(`${ph.label} → ${next}`);
                        }}
                        className={`font-semibold px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                          ph.status === 'ISSUED'
                            ? darkUi ? 'bg-emerald-900/40 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
                            : ph.status === 'COORDINATION'
                              ? darkUi ? 'bg-sky-900/40 text-sky-300' : 'bg-sky-100 text-sky-700'
                              : darkUi ? 'bg-amber-900/40 text-amber-300' : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {ph.status}
                      </button>
                    </div>
                  ))}
                </div>
                <div className={`border rounded p-3 text-xs space-y-2 ${cardCls}`}>
                  <div className="font-semibold text-[11px] uppercase font-mono text-slate-500">openBIM Validation Checklist</div>
                  {idsChecks.map((chk) => (
                    <label key={chk.id} className="flex items-center justify-between cursor-pointer">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={chk.passed}
                          onChange={() => setIdsChecks((prev) => prev.map((x) => (x.id === chk.id ? { ...x, passed: !x.passed } : x)))}
                          className="accent-sky-700"
                        />
                        <span>{chk.rule}</span>
                      </span>
                      <span className={`font-mono text-[10px] ${chk.passed ? (darkUi ? 'text-emerald-400' : 'text-emerald-600') : (darkUi ? 'text-amber-400' : 'text-amber-600')}`}>
                        {chk.passed ? 'PASS' : 'CHECK'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })()}
          </div>
        </div>

        {/* Right Navigator + Selection Inspector */}
        <aside className={`w-60 border-l flex-col shrink-0 hidden md:flex overflow-y-auto ${chromeBg}`}>
          <div className={`flex border-b text-[11px] font-medium ${barBg}`}>
            {(['project', 'view', 'layout'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setNavTab(t)} className={`flex-1 py-2 capitalize border-b-2 ${navTab === t ? 'border-sky-600 text-sky-600' : 'border-transparent opacity-60'}`}>
                {t}
              </button>
            ))}
          </div>

          {navTab === 'project' && (
            <div className="p-2.5 border-b border-slate-400/30 space-y-1">
              <button type="button" onClick={() => setStoriesOpen((o) => !o)} className="w-full flex items-center gap-1 font-semibold py-0.5">
                {storiesOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Stories
              </button>
              {storiesOpen && (
                <div className="pl-4 space-y-0.5">
                  {(['Roof Level', 'First Floor', 'Ground Floor'] as BimStory[]).map((st) => (
                    <button key={st} type="button" onClick={() => { setActiveStory(st); setViewMode('plan'); }} className={`w-full text-left px-2 py-1 rounded ${activeStory === st && viewMode === 'plan' ? 'bg-sky-700 text-white font-semibold' : 'hover:bg-slate-400/20'}`}>
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {navTab === 'view' && (
            <div className="p-2.5 border-b border-slate-400/30 space-y-1">
              <div className="text-[10px] font-bold opacity-60 mb-1">SAVED VIEWS</div>
              {[
                { label: '00 · Ground Floor Arch', fn: () => { setActiveStory('Ground Floor'); setViewMode('plan'); setShowMepOverlay(false); } },
                { label: '01 · MEP Supply Coordination', fn: () => { setActiveStory('Ground Floor'); setViewMode('plan'); setShowMepOverlay(true); } },
                { label: '02 · North Facade E-01', fn: () => setViewMode('elevation') },
                { label: '03 · 3D Massing Cutaway', fn: () => setViewMode('3d') },
                { label: '04 · Keynote Legend Sheet', fn: () => setViewMode('keynotes') },
              ].map((v) => (
                <button key={v.label} type="button" onClick={v.fn} className="w-full text-left px-2 py-1 rounded hover:bg-slate-400/20">{v.label}</button>
              ))}
            </div>
          )}

          {navTab === 'layout' && (
            <div className="p-2.5 border-b border-slate-400/30 space-y-1">
              <div className="text-[10px] font-bold opacity-60 mb-1">LAYOUT BOOK (A1 SHEETS)</div>
              {[
                { code: 'A-101 Ground Floor Plan', fn: () => { setViewMode('plan'); flash('Opened Layout A-101'); } },
                { code: 'A-201 North Elevation', fn: () => { setViewMode('elevation'); flash('Opened Layout A-201'); } },
                { code: 'A-501 Door & Window Schedule', fn: () => { setViewMode('schedule'); flash('Opened Layout A-501'); } },
                { code: 'A-601 Keynote Specifications', fn: () => { setViewMode('keynotes'); flash('Opened Layout A-601'); } },
              ].map((s) => (
                <button key={s.code} type="button" onClick={s.fn} className="w-full text-left px-2 py-1 rounded hover:bg-slate-400/20">{s.code}</button>
              ))}
            </div>
          )}

          <div className="p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold opacity-60 text-[10px]">SELECTION PROPERTIES</span>
              {selected && (
                <button type="button" onClick={deleteSelected} title="Delete element" className="text-red-500 hover:underline"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
            {selected ? (
              <>
                <div className="font-semibold">{selected.label}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className={`p-1.5 border rounded ${barBg}`}><div className="text-[9px] opacity-60">THICK</div><div className="font-mono font-semibold">{selected.thicknessMm} mm</div></div>
                  <div className={`p-1.5 border rounded ${barBg}`}><div className="text-[9px] opacity-60">HEIGHT</div><div className="font-mono font-semibold">{selected.heightMm} mm</div></div>
                </div>
                <div className="text-[11px]"><span className="opacity-60">Keynote:</span> <span className="font-mono text-sky-500">{selected.keynote}</span></div>
                <div className="text-[11px]"><span className="opacity-60">Material:</span> {selected.material}</div>
                <div className="text-[11px]"><span className="opacity-60">Layer:</span> <span className="font-mono">{selected.layer}</span></div>
                <div className="text-[11px]"><span className="opacity-60">Fire Rating:</span> <span className="font-mono">{selected.fireRating}</span></div>
                <div className="text-[11px]"><span className="opacity-60">IDS Status:</span> <span className={`font-mono font-semibold ${selected.idsStatus === 'Pass' ? 'text-emerald-500' : 'text-amber-500'}`}>{selected.idsStatus}</span></div>
              </>
            ) : <div className="opacity-60">Click an element to inspect.</div>}
          </div>
        </aside>
      </div>

      <footer className={`h-7 border-t px-3 flex items-center justify-between text-[11px] font-mono shrink-0 ${chromeBg}`}>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5">
            <Ruler className="h-3 w-3" />
            <select value={scale} onChange={(e) => { setScale(e.target.value); flash(`Drawing scale ${e.target.value}`); }} className="bg-transparent font-mono focus:outline-none">
              <option>1:50</option>
              <option>1:100</option>
              <option>1:200</option>
            </select>
          </label>
          <span>{visibleElements.length} elements · {activeStory}</span>
        </div>
        <span>Millimeters · Tool: {activeTool}</span>
      </footer>
    </div>
  );
};
