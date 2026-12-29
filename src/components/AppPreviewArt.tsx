import React from 'react';
import type { AppModuleId } from '../types/workspace';

interface AppPreviewArtProps {
  appId: AppModuleId;
  mode?: 'hero' | 'card';
}

export const AppPreviewArt: React.FC<AppPreviewArtProps> = ({ appId, mode = 'card' }) => {
  const isHero = mode === 'hero';

  switch (appId) {
    case 'code':
      return (
        <div className="w-full h-full flex flex-col bg-[#f4f4f2] text-[#111] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-[#111]/10 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-semibold tracking-[0.16em] uppercase`}>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 bg-[#1d4ed8]" />
              <span>HiCode</span>
            </span>
            <span className="hidden sm:flex items-center gap-4 text-[#111]/55">
              <span>Explorer</span>
              <span>Search</span>
              <span>Git</span>
              <span>Terminal</span>
            </span>
            <span className="bg-[#111] text-white px-2 py-0.5">v2.6</span>
          </div>
          <div className={`flex items-center justify-between border-b border-[#111]/12 bg-white ${isHero ? 'px-5 py-3' : 'px-3 py-1.5'}`}>
            <svg viewBox="0 0 90 36" className={isHero ? 'h-10 w-auto' : 'h-5 w-auto'} aria-hidden="true">
              <path d="M4 6H24C34 6 34 30 24 30H4M48 6H36C28 6 28 30 36 30H48" fill="none" stroke="#111" strokeWidth="7" />
              <rect x="60" y="6" width="8" height="24" fill="#111" />
              <circle cx="80" cy="18" r="7" fill="#1d4ed8" />
            </svg>
            <div className={`font-extrabold tracking-[-0.04em] leading-none text-[#111] ${isHero ? 'text-[clamp(2rem,4.5vw,3.6rem)]' : 'text-xl'}`}>
              Hi Code
            </div>
          </div>
          <div className={`flex-1 bg-gradient-to-br from-[#071124] via-[#0f2c59] to-[#1d4ed8] text-white flex flex-col justify-between ${isHero ? 'p-6' : 'p-3'}`}>
            <div className="flex items-start justify-between gap-4">
              <div className="bg-[#050a14] border border-[#38bdf8]/30 p-2 font-mono text-[8px] leading-[1.45] text-[#dbeafe] shadow-lg shrink-0 hidden sm:block">
                <div><span className="text-[#a5b4fc]">export</span> <span className="text-[#67e8f9]">fn</span> stream()</div>
                <div className="pl-2 text-white/80">const hz = 120;</div>
                <div className="pl-2 text-[#c4b5fd]">return sync(hz);</div>
              </div>
              <div className="flex-1 text-left">
                <div className={`font-semibold tracking-tight leading-[1.08] ${isHero ? 'text-[clamp(1.2rem,2.4vw,2rem)]' : 'text-[11px]'}`}>
                  Precision IDE for
                  <br />
                  Systems &amp; Web
                </div>
                {isHero && (
                  <div className="mt-2 font-mono text-[10px] text-white/80">
                    telemetry-gateway.ts · TypeScript AST · Integrated Shell
                  </div>
                )}
              </div>
              {isHero && (
                <div className="text-[9px] tracking-[0.2em] uppercase text-white/85 whitespace-nowrap">
                  Open IDE →
                </div>
              )}
            </div>
            <div className="flex items-end justify-between border-t border-white/20 pt-2.5">
              <div className={isHero ? 'max-w-[260px] text-[10px] leading-snug text-white/85' : 'text-[7px] text-white/80 truncate'}>
                Virtual file tree, instant search, syntax engine, and terminal execution.
              </div>
              <div className="font-mono text-[8px] uppercase tracking-[0.2em] text-white/70">
                .TS / .TSX
              </div>
            </div>
          </div>
        </div>
      );

    case 'vector':
      return (
        <div className="w-full h-full flex flex-col bg-[#f9f6f0] text-[#1f1e1c] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-[#1f1e1c]/12 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase`}>
            <span>Hi Vector · Artboard 01</span>
            <span>Bezier SVG</span>
          </div>
          <div className="flex-1 relative bg-[#f3ede2] overflow-hidden flex items-center justify-center">
            <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(#282828 1px, transparent 1px), linear-gradient(90deg, #282828 1px, transparent 1px)', backgroundSize: isHero ? '28px 28px' : '18px 18px' }} />
            <svg viewBox="0 0 320 180" className="relative w-full h-full" preserveAspectRatio="xMidYMid meet">
              <path d="M40 135 C 95 25, 195 160, 280 42" fill="none" stroke="#d97706" strokeWidth="4" />
              <line x1="40" y1="135" x2="95" y2="25" stroke="#282828" strokeWidth="1" strokeDasharray="3 3" />
              <line x1="280" y1="42" x2="195" y2="160" stroke="#282828" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx="95" cy="25" r="4" fill="#fff" stroke="#282828" strokeWidth="1.8" />
              <circle cx="195" cy="160" r="4" fill="#fff" stroke="#282828" strokeWidth="1.8" />
              <rect x="35" y="130" width="10" height="10" fill="#282828" />
              <rect x="275" y="37" width="10" height="10" fill="#282828" />
              <circle cx="160" cy="95" r="34" fill="#cec4e2" fillOpacity="0.82" stroke="#282828" strokeWidth="1.5" />
              <polygon points="160,68 184,110 136,110" fill="#282828" />
            </svg>
          </div>
          <div className={`bg-[#282828] text-[#f2f1ed] flex items-center justify-between ${isHero ? 'px-5 py-2.5 text-[10px]' : 'px-3 py-1.5 text-[7px]'} font-mono`}>
            <span>PATH: 4 NODES · STROKE 4.0PX</span>
            <span className="text-[#cec4e2]">#D97706</span>
          </div>
        </div>
      );

    case 'raster':
      return (
        <div className="w-full h-full flex flex-col bg-[#16181d] text-[#f1f3f5] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-white/10 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase text-white/75`}>
            <span>Hi Raster · Layers 04</span>
            <span>RGB 16-BIT</span>
          </div>
          <div className="flex-1 flex">
            <div className="flex-1 relative bg-gradient-to-br from-[#0f172a] via-[#1e3a8a] to-[#cec4e2] flex items-center justify-center p-4 overflow-hidden">
              <div className="w-3/4 h-3/4 border border-white/40 bg-gradient-to-tr from-[#09090b]/80 via-[#2563eb]/50 to-[#f8fafc]/30 shadow-2xl flex items-end p-2.5">
                <div className={`font-extrabold tracking-tight text-white leading-none ${isHero ? 'text-2xl' : 'text-xs'}`}>
                  TONAL
                  <br />
                  STUDIO
                </div>
              </div>
            </div>
            <div className={`${isHero ? 'w-36 p-3.5' : 'w-16 p-2'} border-l border-white/10 bg-[#1e2128] flex flex-col justify-between`}>
              <div className="space-y-1">
                {[82, 58, 95, 42, 70].map((w, i) => (
                  <div key={i} className="h-1.5 bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#60a5fa]" style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
              <div className="flex items-end gap-[2px] h-10 pt-2">
                {[28, 44, 65, 82, 92, 60, 48, 76, 52, 34].map((h, i) => (
                  <div key={i} className="flex-1 bg-[#cec4e2]/80" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      );

    case 'arch':
      return (
        <div className="w-full h-full flex flex-col bg-[#f5f4ef] text-[#1f2937] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-[#1f2937]/15 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase`}>
            <span>Hi Arch · Level 01 Plan</span>
            <span>Scale 1:100</span>
          </div>
          <div className="flex-1 relative p-3 flex items-center justify-center">
            <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
              <rect x="24" y="20" width="272" height="140" fill="#ffffff" stroke="#111827" strokeWidth="5" />
              <line x1="120" y1="20" x2="120" y2="160" stroke="#111827" strokeWidth="4" />
              <line x1="210" y1="20" x2="210" y2="108" stroke="#111827" strokeWidth="3" />
              <line x1="120" y1="108" x2="296" y2="108" stroke="#111827" strokeWidth="3" />
              <path d="M120 108 A 28 28 0 0 1 148 80" fill="none" stroke="#0284c7" strokeWidth="1.8" />
              <path d="M180 160 A 26 26 0 0 0 206 134" fill="none" stroke="#0284c7" strokeWidth="1.8" />
              <rect x="24" y="20" width="96" height="140" fill="#cec4e2" fillOpacity="0.28" />
              <text x="42" y="92" fontSize="11" fontWeight="700" fill="#111827">ATRIUM</text>
              <text x="140" y="68" fontSize="10" fontWeight="600" fill="#374151">STUDIO</text>
              <text x="228" y="68" fontSize="10" fontWeight="600" fill="#374151">GALLERY</text>
              <text x="172" y="140" fontSize="10" fontWeight="600" fill="#374151">NORTH WING</text>
            </svg>
          </div>
          <div className={`bg-[#0284c7] text-white flex items-center justify-between font-mono ${isHero ? 'px-5 py-2 text-[9px]' : 'px-3 py-1 text-[7px]'}`}>
            <span>BIM GFA: 1,420 M²</span>
            <span>.PLN REV 4</span>
          </div>
        </div>
      );

    case 'cad':
      return (
        <div className="w-full h-full flex flex-col bg-[#0d1624] text-[#dbeafe] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-white/15 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-mono uppercase tracking-[0.16em]`}>
            <span>Hi CAD · MODEL</span>
            <span className="text-[#f87171]">ORTHO ON</span>
          </div>
          <div className="flex-1 relative overflow-hidden">
            <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'linear-gradient(#60a5fa 1px, transparent 1px), linear-gradient(90deg, #60a5fa 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
            <svg viewBox="0 0 320 180" className="relative w-full h-full" preserveAspectRatio="xMidYMid meet">
              <circle cx="110" cy="92" r="46" fill="none" stroke="#93c5fd" strokeWidth="1.5" />
              <circle cx="110" cy="92" r="24" fill="none" stroke="#f87171" strokeWidth="1.2" strokeDasharray="4 3" />
              <line x1="30" y1="92" x2="290" y2="92" stroke="#60a5fa" strokeWidth="0.9" strokeDasharray="8 4 2 4" />
              <line x1="110" y1="22" x2="110" y2="162" stroke="#60a5fa" strokeWidth="0.9" strokeDasharray="8 4 2 4" />
              <rect x="190" y="54" width="90" height="76" fill="none" stroke="#f8fafc" strokeWidth="1.8" />
              <line x1="190" y1="54" x2="280" y2="130" stroke="#93c5fd" strokeWidth="0.9" />
              <line x1="156" y1="38" x2="280" y2="38" stroke="#facc15" strokeWidth="1" />
              <text x="198" y="33" fontSize="9" fill="#facc15" fontFamily="monospace">12,400 MM</text>
            </svg>
          </div>
          <div className={`bg-[#09101a] border-t border-white/15 font-mono text-[#93c5fd] ${isHero ? 'px-5 py-2 text-[9px]' : 'px-3 py-1 text-[7px]'}`}>
            CMD: _LINE · X: 142.50 Y: 88.00
          </div>
        </div>
      );

    case 'struct':
      return (
        <div className="w-full h-full flex flex-col bg-[#f7f8f6] text-[#14201b] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-[#14201b]/15 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase`}>
            <span>Hi Struct · Bending Moment</span>
            <span className="text-[#059669]">EC3 PASS</span>
          </div>
          <div className="flex-1 p-3 flex items-center justify-center">
            <svg viewBox="0 0 320 160" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
              <line x1="26" y1="74" x2="294" y2="74" stroke="#14201b" strokeWidth="5" />
              <polygon points="26,77 18,96 34,96" fill="#14201b" />
              <polygon points="294,77 286,96 302,96" fill="#14201b" />
              <path d="M26 74 Q 160 175 294 74 Z" fill="#059669" fillOpacity="0.22" stroke="#059669" strokeWidth="2.5" />
              <path d="M26 30 L 294 118" fill="none" stroke="#dc2626" strokeWidth="1.5" strokeDasharray="4 3" />
              <text x="128" y="138" fontSize="11" fontWeight="700" fill="#065f46" fontFamily="monospace">M_max = 184 kNm</text>
              <text x="36" y="24" fontSize="9" fill="#b91c1c" fontFamily="monospace">V_Ed = 92 kN</text>
            </svg>
          </div>
          <div className={`bg-[#059669] text-white flex items-center justify-between font-mono ${isHero ? 'px-5 py-2 text-[9px]' : 'px-3 py-1 text-[7px]'}`}>
            <span>S355 · UB 457x191x67</span>
            <span>UTIL 0.74</span>
          </div>
        </div>
      );

    case 'render':
      return (
        <div className="w-full h-full flex flex-col bg-[#1b1a18] text-[#f5f3ee] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-white/10 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase text-white/75`}>
            <span>Hi Render · Sun Study</span>
            <span className="text-[#fb923c]">16:40 HR</span>
          </div>
          <div className="flex-1 bg-gradient-to-b from-[#2c251f] via-[#5c4330] to-[#1a1816] flex items-center justify-center relative overflow-hidden">
            <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
              <circle cx="248" cy="48" r="24" fill="#fb923c" fillOpacity="0.9" />
              <polygon points="160,34 252,78 160,122 68,78" fill="#e2ded3" />
              <polygon points="68,78 160,122 160,162 68,118" fill="#9c9586" />
              <polygon points="252,78 160,122 160,162 252,118" fill="#5e594f" />
              <polygon points="104,76 160,48 216,76 160,104" fill="#282828" fillOpacity="0.72" />
            </svg>
          </div>
        </div>
      );

    case 'writer':
      return (
        <div className="w-full h-full flex flex-col bg-[#e9e6de] text-[#282828] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-[#282828]/12 bg-[#f2f1ed] ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.16em] uppercase`}>
            <span>Hi Writer · SOP Rev 4</span>
            <span>A4 PRINT</span>
          </div>
          <div className="flex-1 p-4 flex items-center justify-center">
            <div className="w-[78%] h-full bg-white shadow-md p-4 flex flex-col gap-2 border border-[#282828]/10">
              <div className={`font-extrabold tracking-tight text-[#282828] leading-tight ${isHero ? 'text-lg' : 'text-[9px]'}`}>
                Facility Operations
                <br />
                Standard Procedure
              </div>
              <div className="h-1 w-10 bg-[#cec4e2]" />
              <div className="space-y-1.5 mt-1">
                <div className="h-1.5 bg-[#282828]/15 w-full" />
                <div className="h-1.5 bg-[#282828]/15 w-11/12" />
                <div className="h-1.5 bg-[#282828]/15 w-4/5" />
                <div className="h-1.5 bg-[#282828]/10 w-full mt-2" />
                <div className="h-1.5 bg-[#282828]/10 w-3/4" />
              </div>
            </div>
          </div>
        </div>
      );

    case 'sheets':
      return (
        <div className="w-full h-full flex flex-col bg-white text-[#1f2937] overflow-hidden select-none">
          <div className={`flex items-center justify-between bg-[#15803d] text-white ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.16em] uppercase`}>
            <span>Hi Sheets · Q4 Ledger</span>
            <span>=SUM(B2:B8)</span>
          </div>
          <div className="flex-1 p-3 flex flex-col gap-2.5">
            <div className="grid grid-cols-4 border border-[#282828]/15 text-[8px] font-mono tabular-nums">
              {['METRIC', 'Q3', 'Q4', 'DELTA'].map((h) => (
                <div key={h} className="bg-[#f2f1ed] font-bold px-2 py-1 border-b border-r border-[#282828]/15">
                  {h}
                </div>
              ))}
              {['REV', '412K', '528K', '+28%'].map((v, i) => (
                <div key={`r1-${i}`} className="px-2 py-1 border-b border-r border-[#282828]/10">{v}</div>
              ))}
              {['COST', '290K', '304K', '+4.8%'].map((v, i) => (
                <div key={`r2-${i}`} className="px-2 py-1 border-b border-r border-[#282828]/10">{v}</div>
              ))}
              {['NET', '122K', '224K', '+83%'].map((v, i) => (
                <div key={`r3-${i}`} className="px-2 py-1 font-bold text-[#15803d] border-r border-[#282828]/10">{v}</div>
              ))}
            </div>
            <div className="flex-1 flex items-end gap-2 px-1">
              {[38, 52, 46, 68, 61, 88, 96].map((h, i) => (
                <div key={i} className={`flex-1 ${i === 6 ? 'bg-[#15803d]' : 'bg-[#cec4e2]'}`} style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
      );

    case 'slides':
      return (
        <div className="w-full h-full flex flex-col bg-[#201c1a] text-[#f2f1ed] overflow-hidden select-none">
          <div className={`flex items-center justify-between border-b border-white/10 ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.16em] uppercase text-white/70`}>
            <span>Hi Slides · Deck 01 / 06</span>
            <span>16:9</span>
          </div>
          <div className="flex-1 p-5 flex flex-col justify-between bg-gradient-to-br from-[#c2410c] via-[#9a3412] to-[#1c1917]">
            <div className="w-10 h-1 bg-[#cec4e2]" />
            <div>
              <div className={`font-extrabold tracking-tight leading-[1.05] ${isHero ? 'text-3xl' : 'text-sm'}`}>
                Executive
                <br />
                Board Deck
              </div>
              {isHero && <div className="mt-2 text-xs text-white/80">Q4 Strategic Performance &amp; Capital Allocation</div>}
            </div>
            <div className="flex items-center justify-between text-[8px] font-mono tracking-[0.2em] uppercase text-white/75">
              <span>Keynote</span>
              <span>Deck</span>
            </div>
          </div>
        </div>
      );

    case 'clinical':
    default:
      return (
        <div className="w-full h-full flex flex-col bg-[#f2f5f4] text-[#0f2927] overflow-hidden select-none">
          <div className={`flex items-center justify-between bg-[#0f766e] text-white ${isHero ? 'px-5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[7px]'} font-bold tracking-[0.18em] uppercase`}>
            <span>Hi Clinical · MRN-40819</span>
            <span>SOAP EHR</span>
          </div>
          <div className="flex-1 p-4 flex flex-col justify-between">
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
              {[
                { label: 'HR', val: '72 bpm' },
                { label: 'BP', val: '118/76' },
                { label: 'SpO2', val: '99%' },
              ].map((v) => (
                <div key={v.label} className="bg-white border border-[#0f766e]/20 p-2">
                  <div className="text-[7px] text-[#0f766e] tracking-[0.18em] font-bold">{v.label}</div>
                  <div className={`font-extrabold ${isHero ? 'text-sm' : 'text-[9px]'}`}>{v.val}</div>
                </div>
              ))}
            </div>
            <svg viewBox="0 0 320 68" className="w-full h-14 mt-2" preserveAspectRatio="none">
              <polyline
                fill="none"
                stroke="#0f766e"
                strokeWidth="2.4"
                points="0,38 35,38 48,14 60,56 72,30 85,38 140,38 152,16 164,54 176,32 190,38 250,38 262,14 274,56 286,32 320,38"
              />
            </svg>
            <div className="border-t border-[#0f766e]/15 pt-1.5 text-[8px] font-mono text-[#0f766e] flex justify-between">
              <span>SINUS RHYTHM</span>
              <span>DR. H. SATO</span>
            </div>
          </div>
        </div>
      );
  }
};
