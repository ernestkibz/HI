import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, AlertTriangle, Printer, ChevronRight, Sparkles } from 'lucide-react';
import { analyzeSteelBeam, STEEL_SECTIONS, type SupportType } from '../../utils/structuralMath';
import { computeStructDynamicGhost } from '../../utils/dynamicSketchEngine';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';

type MemberNode = 'beam-b101' | 'cant-c202' | 'portal-pf01' | 'conn-mc01' | 'masonry-w01';

export const HiStructWorkspace: React.FC = () => {
  const [activeMember, setActiveMember] = useState<MemberNode>('beam-b101');
  const [supportType, setSupportType] = useState<SupportType>('simply-supported');
  const [loadCase, setLoadCase] = useState<'uls-grav' | 'uls-wind' | 'sls'>('uls-grav');
  const [eurocodeGen, setEurocodeGen] = useState<'gen1' | 'gen2'>('gen2');
  const [spanM, setSpanM] = useState(6.0);
  const [udlKnPerM, setUdlKnPerM] = useState(22);
  const [pointLoadKn, setPointLoadKn] = useState(35);
  const [steelGradeMpa, setSteelGradeMpa] = useState<275 | 355>(355);
  const [sectionId, setSectionId] = useState('ipe360');
  const [diagramMode, setDiagramMode] = useState<'bmd' | 'sfd' | 'defl'>('bmd');
  const [structMode, setStructMode] = useState<'steel' | 'modal' | 'concrete' | 'mep'>('steel');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Whole-wall masonry yield-line parameters (EN 1996-1-1)
  const [wallHeightM, setWallHeightM] = useState(3.2);
  const [wallLengthM, setWallLengthM] = useState(5.4);
  const [windPressureKpa, setWindPressureKpa] = useState(0.85);
  const [soilClass, setSoilClass] = useState<'A' | 'B' | 'C' | 'D'>('C');

  const exportResultsCsv = () => {
    const csv = [
      'Check,DesignValue,Capacity,Utilization,Status',
      `Bending M_Ed,${analysis.maxMomentKnm} kNm,${analysis.momentCapacityKnm} kNm,${analysis.bendingUtilization.toFixed(3)},${analysis.bendingUtilization <= 1 ? 'OK' : 'FAIL'}`,
      `Shear V_Ed,${analysis.maxShearKn} kN,${analysis.shearCapacityKn} kN,${analysis.shearUtilization.toFixed(3)},${analysis.shearUtilization <= 1 ? 'OK' : 'FAIL'}`,
      `Deflection,${analysis.maxDeflectionMm} mm,${analysis.deflectionLimitMm} mm,${(analysis.maxDeflectionMm / analysis.deflectionLimitMm).toFixed(3)},${analysis.deflectionPass ? 'OK' : 'FAIL'}`,
      `Sway alpha_crit,${alphaCrit},10.0,,${alphaCrit >= 10 ? 'OK' : 'CHECK'}`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${activeMember}-ec3-report.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash('Exported CSV calculation report');
  };

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const section = STEEL_SECTIONS.find((s) => s.id === sectionId) ?? STEEL_SECTIONS[2];
  const loadFactor = loadCase === 'uls-grav' ? 1.0 : loadCase === 'uls-wind' ? 1.18 : 0.72;

  const analysis = useMemo(
    () =>
      analyzeSteelBeam({
        spanM,
        udlKnPerM: Math.round(udlKnPerM * loadFactor),
        pointLoadKn: Math.round(pointLoadKn * loadFactor),
        steelGradeMpa,
        section,
        supportType,
      }),
    [spanM, udlKnPerM, pointLoadKn, loadFactor, steelGradeMpa, section, supportType]
  );

  // Live Dynamic AI Optimization Ghost Curve reacting instantaneously to slider changes
  const dynamicGhost = useMemo(
    () => computeStructDynamicGhost(spanM, udlKnPerM, pointLoadKn, sectionId, steelGradeMpa, supportType, loadFactor),
    [spanM, udlKnPerM, pointLoadKn, sectionId, steelGradeMpa, supportType, loadFactor],
  );

  // Sway stability alpha_crit (SCI P399) simplified frame elasticity check
  const alphaCrit = useMemo(() => {
    const base = eurocodeGen === 'gen2' ? 12.8 : 11.4;
    const ratio = (section.inertiaCm4 / 16270) * (6.0 / Math.max(2, spanM)) * (22 / Math.max(10, udlKnPerM * loadFactor));
    return Math.max(2.4, Math.min(28.0, Number((base * ratio).toFixed(2))));
  }, [eurocodeGen, section.inertiaCm4, spanM, udlKnPerM, loadFactor]);

  // Masonry whole-wall utilization check
  const masonryUtil = useMemo(() => {
    const capKpa = 1.15 * (4.0 / Math.max(2.0, wallHeightM)) * (6.0 / Math.max(3.0, wallLengthM));
    return Number((windPressureKpa / Math.max(0.2, capKpa)).toFixed(3));
  }, [wallHeightM, wallLengthM, windPressureKpa]);

  const selectMember = (m: MemberNode) => {
    setActiveMember(m);
    if (m === 'cant-c202') { setSupportType('cantilever'); setSpanM(3.5); setUdlKnPerM(14); setPointLoadKn(20); }
    if (m === 'beam-b101') { setSupportType('simply-supported'); setSpanM(6.0); setUdlKnPerM(22); setPointLoadKn(35); }
    if (m === 'portal-pf01') { setSupportType('simply-supported'); setSpanM(10.0); setUdlKnPerM(18); setPointLoadKn(45); setSectionId('ub406'); }
  };

  const menus: Record<string, Array<{ label: string; action: () => void }>> = {
    File: [
      { label: 'New Calculation File (.msd)', action: () => { selectMember('beam-b101'); flash('Reset to Beam B-101 template'); } },
      { label: 'Export Calc Sheet (Print)', action: () => window.print() },
    ],
    Frame: [
      { label: 'Portal Rafter PF-01', action: () => selectMember('portal-pf01') },
      { label: 'Beam B-101 (Grid A)', action: () => selectMember('beam-b101') },
      { label: 'Cantilever Canopy C-202', action: () => selectMember('cant-c202') },
    ],
    Loads: [
      { label: 'LC1: 1.35G + 1.50Q (ULS)', action: () => setLoadCase('uls-grav') },
      { label: 'LC2: 1.20G + 1.20Q + 1.20W', action: () => setLoadCase('uls-wind') },
      { label: 'LC3: 1.00G + 1.00Q (SLS)', action: () => setLoadCase('sls') },
    ],
    Analysis: [
      { label: 'Bending Moment (BMD)', action: () => setDiagramMode('bmd') },
      { label: 'Shear Force (SFD)', action: () => setDiagramMode('sfd') },
      { label: 'Deflection Curve', action: () => setDiagramMode('defl') },
      { label: 'Run Sway α_crit Check (SCI P399)', action: () => flash(`α_crit = ${alphaCrit} (${alphaCrit >= 10 ? 'Non-sway' : alphaCrit >= 4 ? '2nd-order amp' : 'Full P-Delta'})`) },
    ],
    Steel: [
      { label: 'Switch to EN 1993-1-1 Gen 2 (2025)', action: () => { setEurocodeGen('gen2'); flash('Enabled 2nd Generation Eurocodes'); } },
      { label: 'Switch to EN 1993-1-1 Gen 1', action: () => { setEurocodeGen('gen1'); flash('Enabled 1st Generation Eurocodes'); } },
      { label: 'Toggle S275 / S355 Grade', action: () => setSteelGradeMpa((g) => (g === 355 ? 275 : 355)) },
    ],
    Concrete: [
      { label: 'RC Pad Foundation Check', action: () => flash('Bearing check: 142 / 200 kN/m² (OK)') },
    ],
    Masonry: [
      { label: 'Whole-Wall Yield-Line (EN 1996-1-1)', action: () => setActiveMember('masonry-w01') },
    ],
    Timber: [
      { label: 'Glulam GL28h Check', action: () => flash('Timber module loaded: σ_m,d / f_m,d = 0.64 (OK)') },
    ],
    Connections: [
      { label: 'Moment End-Plate MC-01 (SCI Green Book)', action: () => setActiveMember('conn-mc01') },
    ],
    Reports: [
      { label: 'Print Complete Calculation Output', action: () => window.print() },
    ],
  };

  const plotW = 540;
  const plotLeft = 60;
  const baseY = 148;
  const maxAbsVal = Math.max(
    1,
    ...analysis.samples.map((s) => Math.abs(diagramMode === 'bmd' ? s.momentKnm : diagramMode === 'sfd' ? s.shearKn : s.deflectionMm))
  );
  const scaleY = 66 / maxAbsVal;
  const polylinePoints = analysis.samples
    .map((s) => {
      const px = plotLeft + (s.xM / spanM) * plotW;
      const val = diagramMode === 'bmd' ? s.momentKnm : diagramMode === 'sfd' ? -s.shearKn : s.deflectionMm;
      return `${px.toFixed(1)},${(baseY + val * scaleY).toFixed(1)}`;
    })
    .join(' ');
  const fillPoints = `${plotLeft},${baseY} ${polylinePoints} ${plotLeft + plotW},${baseY}`;
  const ghostPoints = dynamicGhost.samples
    .map((s) => {
      const px = plotLeft + (s.xM / spanM) * plotW;
      const val = diagramMode === 'bmd' ? s.momentKnm : diagramMode === 'sfd' ? -s.shearKn : s.deflectionMm;
      return `${px.toFixed(1)},${(baseY + val * scaleY).toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="h-full flex flex-col bg-[#eef2f9] dark:bg-[#070d19] text-slate-900 dark:text-[#e6edf8] overflow-hidden text-xs" onClick={() => openMenu && setOpenMenu(null)}>
      {/* MasterSeries Menu Bar */}
      <div className="h-7 bg-[#f8f9fa] dark:bg-[#0a1222] border-b border-slate-300 dark:border-[#1e3256] px-3 flex items-center justify-between text-[11px] shrink-0 relative">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          <span className="font-bold text-[#0f2c59] dark:text-[#38bdf8] flex items-center gap-1 whitespace-nowrap mr-2"><Calculator className="h-3.5 w-3.5" />MasterSeries · Hi Struct</span>
          {Object.keys(menus).map((m) => (
            <div key={m} className="relative">
              <button type="button" onClick={(e) => { e.stopPropagation(); setOpenMenu(openMenu === m ? null : m); }} className={`px-2 py-0.5 rounded whitespace-nowrap ${openMenu === m ? 'bg-[#0f2c59] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#13223d]'}`}>
                {m}
              </button>
              {openMenu === m && (
                <div className="absolute left-0 top-full mt-0.5 z-50 min-w-[230px] bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded shadow-xl py-1">
                  {menus[m].map((item) => (
                    <button key={item.label} type="button" onClick={() => { item.action(); setOpenMenu(null); }} className="w-full text-left px-3 py-1.5 text-[11px] hover:bg-[#0f2c59] hover:text-white">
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
          <span className="font-mono text-slate-500 dark:text-[#8ea4c6] hidden lg:inline">PortalFrame_B04_S355.msd</span>
        </div>
      </div>

      {/* Engineering Toolbar */}
      <div className="h-10 bg-white dark:bg-[#0c1425] border-b border-slate-300 dark:border-[#1e3256] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {([
            { id: 'steel', label: 'Steel EC3' },
            { id: 'modal', label: '3D Frame / Modal' },
            { id: 'concrete', label: 'Concrete / Geo' },
            { id: 'mep', label: 'MEP / ETAP · HAP' },
          ] as const).map((m) => (
            <button key={m.id} type="button" onClick={() => setStructMode(m.id)} className={`px-2 py-1 text-[10px] font-mono uppercase border whitespace-nowrap cursor-pointer ${structMode === m.id ? 'bg-[#0f2c59] border-[#38bdf8] text-white' : 'border-slate-300 dark:border-[#1e3256] text-slate-600 dark:text-[#8ea4c6]'}`}>
              {m.label}
            </button>
          ))}
          <span className="h-4 w-px bg-slate-300 dark:bg-[#1e3256] mx-1" />
          {([
            { id: 'bmd', label: 'BMD' },
            { id: 'sfd', label: 'SFD' },
            { id: 'defl', label: 'Deflection' },
          ] as const).map((d) => (
            <button key={d.id} type="button" onClick={() => { setStructMode('steel'); setDiagramMode(d.id); if (activeMember === 'conn-mc01' || activeMember === 'masonry-w01') setActiveMember('beam-b101'); }} className={`px-2.5 py-1 rounded font-medium whitespace-nowrap cursor-pointer ${diagramMode === d.id && structMode === 'steel' && activeMember !== 'conn-mc01' && activeMember !== 'masonry-w01' ? 'bg-emerald-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#13223d]'}`}>
              {d.label}
            </button>
          ))}
          <span className="h-4 w-px bg-slate-300 mx-1" />
          <select value={loadCase} onChange={(e) => setLoadCase(e.target.value as typeof loadCase)} aria-label="Load combination" className="px-2 py-1 border border-slate-300 dark:border-[#1e3256] rounded font-mono bg-white dark:bg-[#070d19] text-slate-900 dark:text-[#e6edf8] text-[11px]">
            <option value="uls-grav">LC1: 1.35G + 1.50Q (ULS)</option>
            <option value="uls-wind">LC2: 1.20G + 1.20Q + 1.20W</option>
            <option value="sls">LC3: 1.00G + 1.00Q (SLS)</option>
          </select>
          <button type="button" onClick={() => { setEurocodeGen((g) => (g === 'gen2' ? 'gen1' : 'gen2')); flash(`Switched to Eurocode ${eurocodeGen === 'gen2' ? 'Gen 1' : 'Gen 2 (2025)'}`); }} className={`px-2 py-1 rounded border font-mono text-[10px] font-semibold whitespace-nowrap ${eurocodeGen === 'gen2' ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200' : 'border-slate-300 dark:border-[#1e3256] text-slate-600 dark:text-[#8ea4c6]'}`}>
            EC {eurocodeGen === 'gen2' ? 'Gen 2 (2025)' : 'Gen 1'}
          </button>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={exportResultsCsv} className="px-2.5 py-1 border border-slate-300 dark:border-[#1e3256] rounded hover:bg-slate-50 dark:hover:bg-[#13223d] font-mono text-[10px] cursor-pointer">
            CSV
          </button>
          <button type="button" onClick={() => window.print()} className="px-2.5 py-1 border border-slate-300 dark:border-[#1e3256] rounded hover:bg-slate-50 dark:hover:bg-[#13223d] flex items-center gap-1.5 font-medium shrink-0 cursor-pointer">
            <Printer className="h-3.5 w-3.5" /> Print Calc Sheet
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-auto">
        <aside className="w-full lg:w-64 bg-white dark:bg-[#0a1222] border-b lg:border-b-0 lg:border-r border-slate-300 dark:border-[#1e3256] flex flex-col shrink-0 overflow-y-auto">
          <div className="p-3 border-b border-slate-200 dark:border-[#1e3256] space-y-1">
            <div className="text-[10px] font-bold text-slate-500 dark:text-[#8ea4c6] mb-1.5">PROJECT MODEL TREE</div>
            {([
              { id: 'beam-b101', label: 'Beam B-101 (Grid A)' },
              { id: 'cant-c202', label: 'Cantilever Canopy C-202' },
              { id: 'portal-pf01', label: 'Portal Rafter PF-01' },
              { id: 'conn-mc01', label: 'Moment Connection MC-01' },
              { id: 'masonry-w01', label: 'Masonry Panel W-01 (Yield-Line)' },
            ] as const).map((node) => (
              <button key={node.id} type="button" onClick={() => selectMember(node.id)} className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-left text-[11px] ${activeMember === node.id ? 'bg-[#e8f0fe] dark:bg-[#132a4f] text-[#0f2c59] dark:text-[#38bdf8] font-semibold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#111f38]'}`}>
                <ChevronRight className="h-3 w-3 shrink-0" />
                {node.label}
              </button>
            ))}
          </div>

          {activeMember === 'masonry-w01' ? (
            <div className="p-3 space-y-3">
              <div className="text-[10px] font-bold text-slate-500">WHOLE-WALL MASONRY (EN 1996-1-1)</div>
              <div>
                <div className="flex justify-between mb-0.5"><span>Height (H)</span><span className="font-mono font-semibold">{wallHeightM.toFixed(1)} m</span></div>
                <input type="range" min={2} max={5} step={0.2} value={wallHeightM} onChange={(e) => setWallHeightM(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
              <div>
                <div className="flex justify-between mb-0.5"><span>Length (L)</span><span className="font-mono font-semibold">{wallLengthM.toFixed(1)} m</span></div>
                <input type="range" min={3} max={9} step={0.2} value={wallLengthM} onChange={(e) => setWallLengthM(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
              <div>
                <div className="flex justify-between mb-0.5"><span>Wind Pressure (Wk)</span><span className="font-mono font-semibold">{windPressureKpa.toFixed(2)} kPa</span></div>
                <input type="range" min={0.4} max={1.8} step={0.05} value={windPressureKpa} onChange={(e) => setWindPressureKpa(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
            </div>
          ) : (
            <div className="p-3 space-y-3">
              <div className="text-[10px] font-bold text-slate-500 dark:text-[#8ea4c6]">MEMBER PARAMETERS</div>
              <label className="block">
                <span className="text-slate-600 dark:text-[#9fb2ce] block mb-1">Support Type</span>
                <select value={supportType} onChange={(e) => setSupportType(e.target.value as SupportType)} className="w-full px-2 py-1 border border-slate-300 dark:border-[#243b67] rounded bg-white dark:bg-[#0c1425] text-slate-900 dark:text-[#edf2fa]">
                  <option value="simply-supported">Simply Supported</option>
                  <option value="cantilever">Cantilever (Fixed-Free)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 dark:text-[#9fb2ce] block mb-1">Steel Section</span>
                <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="w-full px-2 py-1 border border-slate-300 dark:border-[#243b67] rounded bg-white dark:bg-[#0c1425] text-slate-900 dark:text-[#edf2fa] font-mono">
                  {STEEL_SECTIONS.map((sec) => <option key={sec.id} value={sec.id}>{sec.name} ({sec.massKgPerM} kg/m)</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {([275, 355] as const).map((g) => (
                  <button key={g} type="button" onClick={() => setSteelGradeMpa(g)} className={`py-1 rounded border font-mono font-semibold cursor-pointer ${steelGradeMpa === g ? 'bg-emerald-700 text-white border-emerald-700' : 'border-slate-300 dark:border-[#243b67] text-slate-700 dark:text-[#cbd5e1] bg-white dark:bg-[#0c1425]'}`}>S{g}</button>
                ))}
              </div>
              <div>
                <div className="flex justify-between mb-0.5"><span>Span (L)</span><span className="font-mono font-semibold">{spanM.toFixed(1)} m</span></div>
                <input type="range" min={2} max={12} step={0.5} value={spanM} onChange={(e) => setSpanM(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
              <div>
                <div className="flex justify-between mb-0.5"><span>UDL (w)</span><span className="font-mono font-semibold">{udlKnPerM} kN/m</span></div>
                <input type="range" min={0} max={80} step={2} value={udlKnPerM} onChange={(e) => setUdlKnPerM(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
              <div>
                <div className="flex justify-between mb-0.5"><span>Point Load (P)</span><span className="font-mono font-semibold">{pointLoadKn} kN</span></div>
                <input type="range" min={0} max={120} step={5} value={pointLoadKn} onChange={(e) => setPointLoadKn(Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
            </div>
          )}
        </aside>

        {/* Center Engineering Workspace */}
        <div className="flex-1 p-4 space-y-4 overflow-y-auto">
          <div className="px-3 py-1.5 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-[10.5px] font-mono flex items-center justify-between gap-2">
            <span>Simulated frontend calculation preview — not a validated or stamped structural engineering calculation.</span>
            <span className="shrink-0 opacity-75">UI Design Phase</span>
          </div>
          <WorkspaceGhostBanner />
          {structMode === 'modal' ? (
            <div className="space-y-4">
              <div className="p-3 border bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#38bdf8]">3D Frame / Modal &amp; Response Spectrum</div>
                  <div className="text-sm font-semibold">ETABS / SAP2000-class Eigenvalue &amp; Drift Summary</div>
                </div>
                <div className="flex items-center gap-2">
                  <select value={soilClass} aria-label="EC8 Soil Class" onChange={(e) => setSoilClass(e.target.value as 'A' | 'B' | 'C' | 'D')} className="h-7 px-2 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19] font-mono text-[10.5px]">
                    <option value="A">Soil A (S=1.00)</option>
                    <option value="B">Soil B (S=1.20)</option>
                    <option value="C">Soil C (S=1.15)</option>
                    <option value="D">Soil D (S=1.35)</option>
                  </select>
                  <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold">ΣUx = 94.2% (≥90% OK)</span>
                </div>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] p-3">
                  <div className="text-xs font-semibold mb-2">EC8 Elastic Response Spectrum Se(T) · Soil {soilClass}</div>
                  <svg viewBox="0 0 420 180" className="w-full h-44">
                    <line x1="40" y1="150" x2="395" y2="150" stroke="#64748b" strokeWidth="1.2" />
                    <line x1="40" y1="20" x2="40" y2="150" stroke="#64748b" strokeWidth="1.2" />
                    <polyline
                      points={soilClass === 'A' ? '40,126 75,58 145,58 220,92 300,118 390,136' : soilClass === 'D' ? '40,112 75,26 175,26 235,62 310,98 390,122' : '40,120 75,38 155,38 220,76 300,112 390,132'}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.4"
                    />
                    <line x1="128" y1="20" x2="128" y2="150" stroke="#f59e0b" strokeDasharray="4 3" />
                    <text x="134" y="34" fontSize="9.5" fontFamily="JetBrains Mono" fill="#f59e0b">T1 = 0.64s</text>
                    <text x="215" y="170" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill="#8ea4c6">Fundamental Period T (seconds)</text>
                  </svg>
                </div>
                <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] overflow-hidden">
                  <table className="w-full text-xs border-collapse font-mono">
                    <thead className="bg-slate-100 dark:bg-[#070d19] text-slate-600 dark:text-[#8ea4c6]">
                      <tr>
                        <th className="py-2 px-3 text-left">Mode</th>
                        <th className="py-2 px-3 text-right">Period (s)</th>
                        <th className="py-2 px-3 text-right">Ux (%)</th>
                        <th className="py-2 px-3 text-right">Uy (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1e3256]">
                      {[
                        ['1 · X-Translational', '0.642', '71.4%', '2.1%'],
                        ['2 · Y-Translational', '0.588', '1.8%', '68.9%'],
                        ['3 · Torsional Rz', '0.412', '4.2%', '5.4%'],
                        ['4 · X-2nd Harmonic', '0.214', '16.8%', '1.2%'],
                      ].map(([m, t, ux, uy]) => (
                        <tr key={m}>
                          <td className="py-2 px-3">{m}</td>
                          <td className="py-2 px-3 text-right text-[#38bdf8]">{t}</td>
                          <td className="py-2 px-3 text-right">{ux}</td>
                          <td className="py-2 px-3 text-right">{uy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : structMode === 'concrete' ? (
            <div className="space-y-4">
              <div className="p-3 border bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256] flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#38bdf8]">EN 1992-1-1 Concrete &amp; Geotechnical</div>
                  <div className="text-sm font-semibold">RC Slab Punching Shear &amp; Pad Foundation Bearing Check</div>
                </div>
                <span className="font-mono text-xs text-emerald-500 font-semibold">PASS · 0.71 max unity</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { title: 'Pad Foundation PF-1 (2.4 × 2.4 × 0.65m)', rows: [['Soil Bearing Pressure', '142 / 200 kN/m² (0.71 OK)'], ['One-Way Shear vEd / vRd,c', '0.38 / 0.62 MPa (OK)'], ['Bottom Mesh Rebar', 'H16 @ 150 c/c B/W'], ['Settlement (Elastic)', '11.4 mm / 25 mm (OK)']] },
                  { title: 'Flat Slab Punching Perimeter C2 (300mm C32/40)', rows: [['Basic Control Perimeter u1', '3,840 mm @ 2d'], ['Design Shear Stress vEd', '0.84 MPa'], ['Concrete Capacity vRd,c', '1.19 MPa (0.706 OK)'], ['Links Required', 'None (Concrete Only)']] },
                ].map((card) => (
                  <div key={card.title} className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] p-3 space-y-2">
                    <div className="text-xs font-semibold text-[#0f2c59] dark:text-[#38bdf8]">{card.title}</div>
                    {card.rows.map(([k, v]) => (
                      <div key={k} className="flex justify-between py-1 border-b border-slate-200 dark:border-[#1a2b4c] text-xs font-mono last:border-0">
                        <span className="text-slate-600 dark:text-[#8ea4c6]">{k}</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">{v}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ) : structMode === 'mep' ? (
            <div className="space-y-4">
              <div className="p-3 border bg-white dark:bg-[#0c1425] border-slate-300 dark:border-[#1e3256] flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#38bdf8]">MEP · ETAP Short-Circuit &amp; Carrier HAP Thermal</div>
                  <div className="text-sm font-semibold">Electrical Bus Fault Study &amp; Peak HVAC Cooling Load Schedule</div>
                </div>
                <span className="font-mono text-xs text-[#38bdf8]">IEC 60909 · ASHRAE 90.1</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1e3256] text-xs font-semibold">ETAP Fault Level Bus Schedule</div>
                  <table className="w-full text-xs font-mono">
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1a2b4c]">
                      {[
                        ['MSB-01 (415V Main)', 'Ik″ = 34.2 kA', 'PASS (50kA)'],
                        ['DB-LAB-2 (400V Sub)', 'Ik″ = 18.6 kA', 'PASS (25kA)'],
                        ['UPS-CRIT (400V)', 'Ik″ = 11.4 kA', 'PASS (16kA)'],
                        ['Voltage Drop Worst', '2.38%', 'OK (≤4%)'],
                      ].map(([b, v, st]) => (
                        <tr key={b}>
                          <td className="py-2 px-3">{b}</td>
                          <td className="py-2 px-3 text-right text-[#38bdf8]">{v}</td>
                          <td className="py-2 px-3 text-right text-emerald-500">{st}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1e3256] text-xs font-semibold">Carrier HAP Peak Zone Cooling Loads</div>
                  <table className="w-full text-xs font-mono">
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1a2b4c]">
                      {[
                        ['Structural Lab (96 m²)', '18.4 kW', '1,420 L/s'],
                        ['Conf. Suite A1 (43 m²)', '7.2 kW', '560 L/s'],
                        ['Reception Lobby (34 m²)', '6.1 kW', '480 L/s'],
                        ['Chiller Plant Diversity', '31.7 kW Total', 'COP 4.6'],
                      ].map(([z, kw, flow]) => (
                        <tr key={z}>
                          <td className="py-2 px-3">{z}</td>
                          <td className="py-2 px-3 text-right text-[#38bdf8]">{kw}</td>
                          <td className="py-2 px-3 text-right text-slate-500 dark:text-[#8ea4c6]">{flow}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : activeMember === 'conn-mc01' ? (
            <div className="space-y-4">
              <div className="p-3 rounded-lg border bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
                <span className="font-semibold text-sm flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> Moment Connection MC-01 · SCI Green Book Extended End-Plate</span>
                <span className="font-mono">Unity: 0.742 / 1.000</span>
              </div>
              <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <svg viewBox="0 0 320 260" className="w-full h-64 border border-slate-200 dark:border-[#1e3256] bg-slate-50 dark:bg-[#070d19] rounded">
                  <rect x="40" y="20" width="52" height="220" fill="#cbd5e1" stroke="#0f172a" strokeWidth="2" />
                  <rect x="92" y="65" width="14" height="130" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.8" />
                  <rect x="106" y="88" width="180" height="84" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
                  {[82, 114, 146, 178].map((by) => (
                    <circle key={by} cx="99" cy={by} r="5" fill="#047857" stroke="#0f172a" strokeWidth="1" />
                  ))}
                  <text x="190" y="220" textAnchor="middle" fontFamily="JetBrains Mono" fontSize="11" fill="#64748b">4× M20 Gr 8.8 Bolt Rows · 15mm S355 End-Plate</text>
                </svg>
                <div className="space-y-2 text-xs">
                  <div className="font-bold text-slate-700 dark:text-[#38bdf8]">SCI P398 / EN 1993-1-8 CHECKS</div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-[#1a2b4c]"><span>Bolt Tension Row 1</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">0.684 OK</span></div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-[#1a2b4c]"><span>End-Plate Bending (T-Stub)</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">0.742 OK</span></div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-[#1a2b4c]"><span>Column Web Panel Shear</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">0.518 OK</span></div>
                  <div className="flex justify-between py-1"><span>Fillet Weld (8mm S355)</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">0.612 OK</span></div>
                </div>
              </div>
            </div>
          ) : activeMember === 'masonry-w01' ? (
            <div className="space-y-4">
              <div className={`p-3 rounded-lg border flex items-center justify-between ${masonryUtil <= 1 ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'}`}>
                <span className="font-semibold text-sm flex items-center gap-2">
                  {masonryUtil <= 1 ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  Whole-Wall Masonry Design (EN 1996-1-1) · Yield-Line Analysis
                </span>
                <span className="font-mono font-semibold">Utilization: {masonryUtil.toFixed(3)} / 1.000</span>
              </div>
              <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded-lg p-4">
                <svg viewBox="0 0 600 260" className="w-full h-60 border border-slate-200 dark:border-[#1e3256] bg-slate-50 dark:bg-[#070d19] rounded">
                  <rect x="90" y="30" width="420" height="200" fill="#fef3c7" stroke="#78350f" strokeWidth="2.5" />
                  <line x1="90" y1="30" x2="210" y2="130" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                  <line x1="90" y1="230" x2="210" y2="130" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                  <line x1="510" y1="30" x2="390" y2="130" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                  <line x1="510" y1="230" x2="390" y2="130" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" />
                  <line x1="210" y1="130" x2="390" y2="130" stroke="#dc2626" strokeWidth="2.5" />
                  <text x="300" y="21" textAnchor="middle" fontFamily="JetBrains Mono" fontSize="11" fill="#64748b">L = {wallLengthM.toFixed(1)} m · H = {wallHeightM.toFixed(1)} m · Wk = {windPressureKpa.toFixed(2)} kPa</text>
                  <rect x="192" y="138" width="216" height="22" rx="4" fill="#fffbeb" stroke="#fca5a5" strokeWidth="1" />
                  <text x="300" y="153" textAnchor="middle" fontFamily="JetBrains Mono" fontSize="11" fontWeight="700" fill="#991b1b">Critical Yield-Line Crack Pattern</text>
                </svg>
              </div>
            </div>
          ) : (
            <>
              <div className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3 ${analysis.overallPass ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'}`}>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {analysis.overallPass ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />}
                  <span>{section.name} (S{steelGradeMpa}) · {analysis.overallPass ? 'PASS — ALL CHECKS SATISFIED' : 'FAIL — CAPACITY EXCEEDED'}</span>
                </div>
                <span className="font-mono tabular-nums">Unity Ratio: <strong>{Math.max(analysis.bendingUtilization, analysis.shearUtilization).toFixed(3)}</strong> / 1.000</span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2 bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded-lg p-3">
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{diagramMode === 'bmd' ? 'Bending Moment Diagram M(x)' : diagramMode === 'sfd' ? 'Shear Force Diagram V(x)' : 'Deflection Curve δ(x)'}</span>
                    <span className="font-mono text-slate-500">L = {spanM.toFixed(1)} m</span>
                  </div>
                  <svg viewBox="0 0 660 250" className="w-full h-auto block">
                    <line x1={plotLeft} y1={baseY} x2={plotLeft + plotW} y2={baseY} stroke="#64748b" strokeWidth="3" />
                    {Array.from({ length: 11 }).map((_, i) => {
                      const lx = plotLeft + (i / 10) * plotW;
                      return (
                        <g key={i} stroke="#64748b" strokeWidth="1">
                          <line x1={lx} y1={34} x2={lx} y2={66} />
                          <path d={`M ${lx - 3} 60 L ${lx} 66 L ${lx + 3} 60`} fill="none" />
                        </g>
                      );
                    })}
                    <line x1={plotLeft} y1={34} x2={plotLeft + plotW} y2={34} stroke="#64748b" strokeWidth="1" />
                    <text x={plotLeft + plotW / 2} y={24} textAnchor="middle" fontSize="10.5" fontFamily="JetBrains Mono" fill="#94a3b8">
                      Factored w = {Math.round(udlKnPerM * loadFactor)} kN/m · P = {Math.round(pointLoadKn * loadFactor)} kN
                    </text>
                    <polygon points={fillPoints} fill={diagramMode === 'bmd' ? 'rgba(16,185,129,0.22)' : diagramMode === 'sfd' ? 'rgba(56,189,248,0.22)' : 'rgba(245,158,11,0.22)'} />
                    <polyline points={polylinePoints} fill="none" stroke={diagramMode === 'bmd' ? '#10b981' : diagramMode === 'sfd' ? '#0ea5e9' : '#f59e0b'} strokeWidth="2.5" />
                    {/* LIVE DYNAMIC GHOST OPTIMIZATION CURVE */}
                    <polyline points={ghostPoints} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeDasharray="6 4" />
                    <text x={plotLeft + 8} y={baseY - 76} fontSize="9.5" fontFamily="JetBrains Mono" fill="#38bdf8" fontWeight="700">
                      DYNAMIC GHOST · {dynamicGhost.note}
                    </text>
                    {supportType === 'simply-supported' ? (
                      <>
                        <polygon points={`${plotLeft},${baseY} ${plotLeft - 11},${baseY + 18} ${plotLeft + 11},${baseY + 18}`} fill="#64748b" />
                        <polygon points={`${plotLeft + plotW},${baseY} ${plotLeft + plotW - 11},${baseY + 18} ${plotLeft + plotW + 11},${baseY + 18}`} fill="#64748b" />
                      </>
                    ) : (
                      <rect x={plotLeft - 12} y={baseY - 36} width={12} height={72} fill="#64748b" />
                    )}
                    <text x={plotLeft} y={baseY + 34} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#94a3b8">Ra = {analysis.reactionLeftKn} kN</text>
                    {supportType === 'simply-supported' && <text x={plotLeft + plotW} y={baseY + 34} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#94a3b8">Rb = {analysis.reactionRightKn} kN</text>}
                  </svg>
                </div>

                <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded-lg p-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Section · {section.name}</span>
                    {dynamicGhost.recommendedSectionId !== sectionId && (
                      <button
                        type="button"
                        onClick={() => { setSectionId(dynamicGhost.recommendedSectionId); flash(`Applied dynamic ghost section ${dynamicGhost.recommendedSectionName}`); }}
                        className="px-2 py-0.5 bg-[#0f2c59] text-[#38bdf8] border border-[#38bdf8]/60 text-[9.5px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="h-2.5 w-2.5" /> Apply {dynamicGhost.recommendedSectionName}
                      </button>
                    )}
                  </div>
                  <svg viewBox="0 0 220 190" className="w-full h-40 mx-auto">
                    <line x1="20" y1="95" x2="200" y2="95" stroke="#94a3b8" strokeDasharray="4 3" />
                    <line x1="110" y1="15" x2="110" y2="175" stroke="#94a3b8" strokeDasharray="4 3" />
                    <path d="M 65 28 H 155 V 42 H 117 V 148 H 155 V 162 H 65 V 148 H 103 V 42 H 65 Z" fill="#cbd5e1" stroke="#475569" strokeWidth="1.8" />
                    <text x="110" y="18" textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono" fill="#94a3b8">B = {section.widthMm} mm</text>
                    <text x="166" y="99" fontSize="10" fontFamily="JetBrains Mono" fill="#94a3b8">D={section.depthMm}</text>
                  </svg>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 flex justify-between border-t border-slate-200 dark:border-[#1e3256] pt-2">
                    <span>Ixx: {section.inertiaCm4} cm⁴</span>
                    <span>{section.massKgPerM} kg/m</span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] rounded-lg overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 dark:bg-[#0a1222] border-b border-slate-200 dark:border-[#1e3256] font-semibold text-slate-700 dark:text-slate-100 flex items-center justify-between">
                  <span>Eurocode 3 (BS EN 1993-1-1 {eurocodeGen === 'gen2' ? '2nd Gen 2025' : '1st Gen'}) Design Output</span>
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-[#38bdf8]">SCI P399 Sway Mode</span>
                </div>
                <table className="w-full text-xs border-collapse">
                  <tbody className="divide-y divide-slate-200 dark:divide-[#1a2b4c]">
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">Cross-Section Classification</td>
                      <td className="py-2 px-4 font-mono text-right text-slate-800 dark:text-[#edf2fa]">Class 1 Plastic (γ_M0 = 1.00)</td>
                      <td className="py-2 px-4 font-mono text-right font-semibold text-emerald-700 dark:text-emerald-400">OK</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">Bending Resistance (M_Ed / M_c,Rd)</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-[#edf2fa]">{analysis.maxMomentKnm} kNm / {analysis.momentCapacityKnm} kNm</td>
                      <td className={`py-2 px-4 font-mono tabular-nums text-right font-semibold ${analysis.bendingUtilization <= 1 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                        {analysis.bendingUtilization.toFixed(3)} ({analysis.bendingUtilization <= 1 ? 'OK' : 'FAIL'})
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">Shear Resistance (V_Ed / V_pl,Rd)</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-[#edf2fa]">{analysis.maxShearKn} kN / {analysis.shearCapacityKn} kN</td>
                      <td className={`py-2 px-4 font-mono tabular-nums text-right font-semibold ${analysis.shearUtilization <= 1 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                        {analysis.shearUtilization.toFixed(3)} ({analysis.shearUtilization <= 1 ? 'OK' : 'FAIL'})
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">Deflection Check (δ_max / L/360)</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-[#edf2fa]">{analysis.maxDeflectionMm} mm / {analysis.deflectionLimitMm} mm</td>
                      <td className={`py-2 px-4 font-mono tabular-nums text-right font-semibold ${analysis.deflectionPass ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                        {analysis.deflectionPass ? 'OK' : 'FAIL'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">Sway Stability α_crit (SCI P399)</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-[#edf2fa]">α_crit = {alphaCrit} ({alphaCrit >= 10 ? 'Non-sway ≥ 10' : '2nd-Order Req'})</td>
                      <td className={`py-2 px-4 font-mono tabular-nums text-right font-semibold ${alphaCrit >= 10 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {alphaCrit >= 10 ? 'OK' : 'CHECK'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 text-slate-600 dark:text-[#9fb2ce]">End-Plate Connection (4× M20 Gr 8.8)</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-[#edf2fa]">V_Ed = {analysis.maxShearKn} kN / V_Rd = 376.4 kN</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {(analysis.maxShearKn / 376.4).toFixed(3)} (OK)
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
