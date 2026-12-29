import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  Minus,
  Play,
  Plus,
  Presentation,
  Square,
  Trash2,
  Type,
  X,
  ArrowUp,
  ArrowDown,
  Sigma,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { predictSlideGhostBullet } from '../../utils/dynamicSketchEngine';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';
import campusAerialImg from '../../assets/images/slides_city_aerial_1798576706942.jpg';

type RibbonTab = 'home' | 'insert' | 'design' | 'transitions' | 'slideshow';
type TransitionType = 'none' | 'fade' | 'push' | 'wipe';
type SlideLayout = 'title' | 'content' | 'two-column' | 'kpi';

interface SlideShape {
  id: string;
  kind: 'rect' | 'circle' | 'callout';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SlideItem {
  id: string;
  layout: SlideLayout;
  title: string;
  subtitle: string;
  bullets: string[];
  rightColumn?: string[];
  kpis?: { label: string; value: string; delta: string }[];
  notes: string;
  shapes: SlideShape[];
}

interface DeckTheme {
  id: string;
  name: string;
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  accent: string;
}

const THEMES: DeckTheme[] = [
  { id: 'slate', name: 'Executive Slate', bg: '#0f172a', surface: '#1e293b', fg: '#f8fafc', muted: '#94a3b8', accent: '#3b82f6' },
  { id: 'paper', name: 'Clean Swiss', bg: '#ffffff', surface: '#f1f5f9', fg: '#0f172a', muted: '#475569', accent: '#c43e1c' },
  { id: 'steel', name: 'Industrial Steel', bg: '#18181b', surface: '#27272a', fg: '#fafafa', muted: '#a1a1aa', accent: '#f59e0b' },
  { id: 'cobalt', name: 'Boardroom Navy', bg: '#0c2340', surface: '#16355c', fg: '#f8fafc', muted: '#cbd5e1', accent: '#38bdf8' },
  { id: 'emerald', name: 'Civic Forest', bg: '#064e3b', surface: '#065f46', fg: '#ecfdf5', muted: '#a7f3d0', accent: '#fbbf24' },
  { id: 'sand', name: 'Warm Architectural', bg: '#f5f0e8', surface: '#e7e0d2', fg: '#292524', muted: '#57534e', accent: '#b45309' },
];

const INITIAL_SLIDES: SlideItem[] = [
  {
    id: 'sl1',
    layout: 'title',
    title: 'Human Intelligence Platform',
    subtitle: 'Q4 Cross-Discipline Operations & Infrastructure Review',
    bullets: ['Prepared by Operations Architecture  •  December 2026'],
    notes: 'Open with the unified workspace status across developers, design/architecture, office, and clinical operations.',
    shapes: [],
  },
  {
    id: 'sl2',
    layout: 'kpi',
    title: 'FY2026 Operational Benchmarks',
    subtitle: 'Verified metrics across engineering, design, and facility systems',
    bullets: [],
    kpis: [
      { label: 'Core Availability', value: '99.96%', delta: '+0.04% YoY' },
      { label: 'Active Workstations', value: '418', delta: '+64 seats' },
      { label: 'Structural Sign-Offs', value: '27', delta: '100% on time' },
      { label: 'Q4 Cost Variance', value: '-$9.4k', delta: 'Under budget' },
    ],
    notes: 'Highlight that operating cost stayed $9,400 under approved Q4 allocation while expanding workstation capacity.',
    shapes: [],
  },
  {
    id: 'sl3',
    layout: 'two-column',
    title: 'Unified Desktop Engineering Suite',
    subtitle: 'Consolidating legacy toolchains into a single controlled workspace',
    bullets: [
      'Hi Code: full source control, terminal, and debug workbench',
      'Hi Vector & Hi Raster: print-ready vector and pixel editing',
      'Hi Arch & Hi CAD: coordinated BIM plans and DWG drafting',
    ],
    rightColumn: [
      'Hi Struct (MasterSeries): Eurocode 3 steel frame checks',
      'Hi Render: real-time sun study and architectural massing',
      'Hi Clinical: inpatient EHR, orders, labs, and SOAP notes',
    ],
    notes: 'Stress that every discipline uses consistent keyboard shortcuts, export pipelines, and local revision tracking.',
    shapes: [],
  },
  {
    id: 'sl4',
    layout: 'content',
    title: 'Q1 2027 Rollout Milestones',
    subtitle: 'Phased deployment across North Wing and Regional Clinic',
    bullets: [
      'Week 1–2: Complete structural strain-gauge calibration on portal frame B-04',
      'Week 3–4: Migrate drafting template libraries and CAD pen-weight tables',
      'Week 5–6: Physician shadow sessions for inpatient CPOE quick order sets',
      'Week 7–8: Quarterly security audit and disaster recovery transfer test',
    ],
    notes: 'Confirm owners and freeze dates with R. Patel and Dr. H. Sato prior to January kickoff.',
    shapes: [],
  },
];

export const HiSlidesWorkspace: React.FC = () => {
  const [slides, setSlides] = useState<SlideItem[]>(INITIAL_SLIDES);
  const [activeId, setActiveId] = useState('sl1');
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [themeId, setThemeId] = useState('paper');
  const [transition, setTransition] = useState<TransitionType>('fade');
  const [zoom, setZoom] = useState(100);
  const [presenting, setPresenting] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  const [showNotes, setShowNotes] = useState(true);
  const [slideBrightness, setSlideBrightness] = useState(100);
  const [slideContrast, setSlideContrast] = useState(100);
  const [showAerialBackdrop, setShowAerialBackdrop] = useState(true);
  const [ghostAltIdx, setGhostAltIdx] = useState(0);
  const [ghostHidden, setGhostHidden] = useState(false);
  const [entranceAnim, setEntranceAnim] = useState<'none' | 'fade-up' | 'zoom' | 'slide-in'>('fade-up');
  const [animDurationMs, setAnimDurationMs] = useState(450);
  const [showComments, setShowComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [slideComments, setSlideComments] = useState<Array<{ id: string; slideId: string; author: string; text: string; resolved: boolean }>>([
    { id: 'sc-1', slideId: 'sl2', author: 'R. Patel', text: 'Confirm Q4 variance matches final ledger sheet.', resolved: false },
    { id: 'sc-2', slideId: 'sl4', author: 'Dr. H. Sato', text: 'Update clinic rollout owner to Dr. Mensah.', resolved: true },
  ]);

  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const activeIdx = Math.max(0, slides.findIndex((s) => s.id === activeId));
  const slide = slides[activeIdx];
  const slideGhost = predictSlideGhostBullet(slide.title, slide.bullets);
  const activeGhostBullet = ghostAltIdx === 0 ? slideGhost.ghostText : slideGhost.alternates[(ghostAltIdx - 1) % slideGhost.alternates.length];
  const nextSlide = slides[activeIdx + 1] ?? null;

  useEffect(() => {
    if (!presenting) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [presenting]);

  useEffect(() => {
    if (!presenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false);
      else if (e.key === 'ArrowRight' || e.key === ' ') {
        setActiveId((prev) => {
          const i = slides.findIndex((s) => s.id === prev);
          return slides[Math.min(slides.length - 1, i + 1)].id;
        });
        setAnimKey((k) => k + 1);
      } else if (e.key === 'ArrowLeft') {
        setActiveId((prev) => {
          const i = slides.findIndex((s) => s.id === prev);
          return slides[Math.max(0, i - 1)].id;
        });
        setAnimKey((k) => k + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presenting, slides]);

  const updateSlide = (patch: Partial<SlideItem>) => {
    setSlides((prev) => prev.map((s) => (s.id === slide.id ? { ...s, ...patch } : s)));
  };

  const addSlide = (layout: SlideLayout) => {
    const id = `sl-${Date.now()}`;
    const newSlide: SlideItem = {
      id,
      layout,
      title: layout === 'title' ? 'Section Title' : layout === 'kpi' ? 'Key Metrics Overview' : 'New Slide Title',
      subtitle: 'Click to edit subtitle',
      bullets: layout === 'kpi' ? [] : ['First key point', 'Second key point'],
      rightColumn: layout === 'two-column' ? ['Supporting detail A', 'Supporting detail B'] : undefined,
      kpis:
        layout === 'kpi'
          ? [
              { label: 'Metric A', value: '94.2%', delta: '+2.1%' },
              { label: 'Metric B', value: '128', delta: '+14' },
              { label: 'Metric C', value: '$42k', delta: '-3%' },
            ]
          : undefined,
      notes: '',
      shapes: [],
    };
    const next = [...slides];
    next.splice(activeIdx + 1, 0, newSlide);
    setSlides(next);
    setActiveId(id);
    setAnimKey((k) => k + 1);
  };

  const duplicateSlide = () => {
    const copy: SlideItem = { ...slide, id: `sl-${Date.now()}`, shapes: slide.shapes.map((sh) => ({ ...sh })) };
    const next = [...slides];
    next.splice(activeIdx + 1, 0, copy);
    setSlides(next);
    setActiveId(copy.id);
  };

  const deleteSlide = () => {
    if (slides.length <= 1) return;
    const next = slides.filter((s) => s.id !== slide.id);
    setSlides(next);
    setActiveId(next[Math.max(0, activeIdx - 1)].id);
  };

  const moveSlide = (dir: -1 | 1) => {
    const target = activeIdx + dir;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [moved] = next.splice(activeIdx, 1);
    next.splice(target, 0, moved);
    setSlides(next);
  };

  const addShape = (kind: SlideShape['kind'], labelOverride?: string) => {
    const shape: SlideShape = {
      id: `sh-${Date.now()}`,
      kind,
      label: labelOverride ?? (kind === 'callout' ? 'Key Callout' : ''),
      x: 68,
      y: 74,
      w: labelOverride ? 26 : kind === 'circle' ? 14 : 24,
      h: kind === 'circle' ? 14 : 12,
    };
    updateSlide({ shapes: [...slide.shapes, shape] });
  };

  const exportOutline = () => {
    const html = slides
      .map(
        (s, i) =>
          `<section style="border:1px solid #cbd5e1;padding:32px;margin:20px auto;max-width:860px;background:${theme.bg};color:${theme.fg};font-family:sans-serif;"><div style="font-size:11px;opacity:0.6">Slide ${i + 1}</div><h2>${s.title}</h2><p style="opacity:0.8">${s.subtitle}</p><ul>${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul></section>`
      )
      .join('');
    const blob = new Blob([`<!doctype html><html><head><meta charset="utf-8"><title>Presentation Deck</title></head><body>${html}</body></html>`], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Executive_Board_Deck_Q4.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportDeckJson = () => {
    const blob = new Blob([JSON.stringify({ deck: 'Executive_Board_Deck_Q4', theme: theme.name, transition, slides }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Executive_Board_Deck_Q4.pptx-spec.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderSlideContent = (s: SlideItem, compact = false) => {
    const useBackdrop = showAerialBackdrop && s.layout === 'title';
    return (
    <div
      style={{ backgroundColor: theme.bg, color: useBackdrop ? '#f8fbff' : theme.fg }}
      className="relative w-full h-full flex flex-col justify-between overflow-hidden rounded-[2px]"
    >
      {useBackdrop && (
        <>
          <img
            src={campusAerialImg}
            alt="Twilight harbor engineering campus aerial"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#040914]/92 via-[#091833]/75 to-[#0f2c59]/45" />
        </>
      )}
      <div className="relative z-10 h-1.5 w-full shrink-0" style={{ backgroundColor: useBackdrop ? '#38bdf8' : theme.accent }} />
      <div className={`relative z-10 flex-1 flex flex-col ${s.layout === 'title' ? 'justify-center' : 'justify-start'} ${compact ? 'p-2.5' : 'px-12 py-9'}`}>
        <div
          className={`font-display font-bold tracking-tight leading-tight ${
            compact ? 'text-[8px]' : s.layout === 'title' ? 'text-[38px]' : 'text-[26px]'
          }`}
        >
          {s.title}
        </div>
        <div
          style={{ color: useBackdrop ? '#b9cde8' : theme.muted }}
          className={`${compact ? 'text-[6px] mt-0.5' : s.layout === 'title' ? 'text-[17px] mt-3' : 'text-[13px] mt-1.5'}`}
        >
          {s.subtitle}
        </div>

        {s.layout === 'title' && !compact && (
          <div className="mt-8 pt-4 border-t" style={{ borderColor: theme.muted + '40', color: theme.muted }}>
            <div className="text-[12.5px]">{s.bullets[0]}</div>
          </div>
        )}

        {s.layout === 'content' && (
          <ul className={`${compact ? 'mt-1.5 space-y-0.5 text-[5.5px]' : 'mt-7 space-y-3 text-[15px]'}`}>
            {s.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: theme.accent }} />
                <span>{b}</span>
              </li>
            ))}
            {!compact && !ghostHidden && (
              <li className="flex items-start gap-2.5 opacity-60 italic border border-dashed border-[#38bdf8]/60 px-2.5 py-1.5 bg-[#0f2c59]/10">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 bg-[#38bdf8]" />
                <span className="flex-1 text-[13px]">{activeGhostBullet}</span>
                <button
                  type="button"
                  onClick={() => updateSlide({ bullets: [...slide.bullets, activeGhostBullet] })}
                  className="not-italic text-[10px] font-mono font-bold px-2 py-0.5 bg-[#1d4ed8] text-white shrink-0 cursor-pointer"
                >
                  Tab · Accept
                </button>
              </li>
            )}
          </ul>
        )}

        {s.layout === 'two-column' && (
          <div className={`grid grid-cols-2 ${compact ? 'gap-2 mt-1.5 text-[5px]' : 'gap-6 mt-7 text-[14px]'}`}>
            <ul className={`${compact ? 'space-y-0.5 p-1' : 'space-y-3 p-5 rounded-md'}`} style={{ backgroundColor: theme.surface }}>
              {s.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: theme.accent }} />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <ul className={`${compact ? 'space-y-0.5 p-1' : 'space-y-3 p-5 rounded-md'}`} style={{ backgroundColor: theme.surface }}>
              {(s.rightColumn ?? []).map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: theme.accent }} />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {s.layout === 'kpi' && (
          <div className={`grid ${compact ? 'grid-cols-2 gap-1 mt-1.5' : 'grid-cols-4 gap-4 mt-10'}`}>
            {(s.kpis ?? []).map((k, i) => (
              <div key={i} style={{ backgroundColor: theme.surface }} className={`${compact ? 'p-1 rounded-sm' : 'p-5 rounded-md'}`}>
                <div style={{ color: theme.muted }} className={`${compact ? 'text-[4.5px]' : 'text-[11px] uppercase tracking-wider'}`}>
                  {k.label}
                </div>
                <div className={`font-display font-bold tabular-nums ${compact ? 'text-[7px]' : 'text-[30px] mt-1.5'}`}>{k.value}</div>
                {!compact && (
                  <div style={{ color: theme.accent }} className="text-[11.5px] font-semibold mt-1 tabular-nums">
                    {k.delta}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {!compact &&
          s.shapes.map((sh) => (
            <div
              key={sh.id}
              style={{
                left: `${sh.x}%`,
                top: `${sh.y}%`,
                width: `${sh.w}%`,
                height: `${sh.h}%`,
                backgroundColor: theme.accent + '22',
                borderColor: theme.accent,
                color: theme.fg,
              }}
              className={`group absolute border-2 flex items-center justify-center text-[11px] font-semibold px-2 ${
                sh.kind === 'circle' ? 'rounded-full' : 'rounded-md'
              }`}
            >
              <span>{sh.label}</span>
              <button
                type="button"
                title="Remove shape"
                onClick={(e) => {
                  e.stopPropagation();
                  updateSlide({ shapes: slide.shapes.filter((x) => x.id !== sh.id) });
                }}
                className="opacity-0 group-hover:opacity-100 absolute -top-2 -right-2 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] flex items-center justify-center"
              >
                ×
              </button>
            </div>
          ))}
      </div>
      {!compact && (
        <div
          style={{ color: theme.muted, borderColor: theme.muted + '25' }}
          className="px-12 py-2.5 border-t text-[10px] flex items-center justify-between tabular-nums shrink-0"
        >
          <span>Human Intelligence — Controlled Presentation</span>
          <span>
            {slides.findIndex((x) => x.id === s.id) + 1} / {slides.length}
          </span>
        </div>
      )}
    </div>
    );
  };

  const fmtTimer = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="flex flex-col h-full bg-[#e5e7eb] dark:bg-[#070c16] text-slate-900 dark:text-slate-100 overflow-hidden select-none">
      <div className="h-9 bg-[#0f2c59] text-white flex items-center justify-between px-3 shrink-0 border-b border-[#1d4ed8]/35">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 pr-2 border-r border-white/25">
            <Presentation className="w-4 h-4 text-[#38bdf8]" />
            <span className="text-[12px] font-semibold whitespace-nowrap">Hi Slides</span>
          </div>
          <span className="text-[12px] font-medium">Executive_Board_Deck_Q4.pptx</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPresenting(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-white/20 hover:bg-white/30 font-medium"
          >
            <Play className="w-3 h-3 fill-white" />
            Present
          </button>
          <button
            onClick={exportDeckJson}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            .PPTX-Spec
          </button>
          <button
            onClick={exportOutline}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] hover:bg-white/15 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      <div className="bg-[#fafbfc] dark:bg-[#252526] border-b border-slate-200 dark:border-slate-700 shrink-0">
        <div className="flex items-center gap-1 px-3 h-7 border-b border-slate-200/80 dark:border-slate-700 text-[11.5px] bg-white dark:bg-[#252526]">
          {(
            [
              ['home', 'Home'],
              ['insert', 'Insert'],
              ['design', 'Design'],
              ['transitions', 'Transitions'],
              ['slideshow', 'Slide Show'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`px-3 h-full border-b-2 transition-colors ${
                activeTab === id
                  ? 'border-[#1d4ed8] text-[#0f2c59] dark:text-[#38bdf8] font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-[70px] px-3 py-1.5 flex items-stretch gap-3 overflow-x-auto">
          {activeTab === 'home' && (
            <>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    onClick={() => addSlide('content')}
                    className="flex flex-col items-center px-2.5 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10px] gap-0.5"
                  >
                    <Plus className="w-4 h-4 text-[#c43e1c]" /> New Slide
                  </button>
                  <button
                    onClick={duplicateSlide}
                    className="flex flex-col items-center px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10px] gap-0.5"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  <button
                    onClick={deleteSlide}
                    disabled={slides.length <= 1}
                    className="flex flex-col items-center px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40 text-[10px] gap-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                  <button
                    onClick={() => moveSlide(-1)}
                    disabled={activeIdx === 0}
                    className="flex flex-col items-center px-1.5 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-35 text-[10px] gap-0.5"
                    title="Move slide up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" /> Up
                  </button>
                  <button
                    onClick={() => moveSlide(1)}
                    disabled={activeIdx === slides.length - 1}
                    className="flex flex-col items-center px-1.5 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-35 text-[10px] gap-0.5"
                    title="Move slide down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" /> Down
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Slides</span>
              </div>
              <div className="flex flex-col justify-between shrink-0">
                <div className="flex items-center gap-1.5 pt-1">
                  {(['title', 'content', 'two-column', 'kpi'] as SlideLayout[]).map((lay) => (
                    <button
                      key={lay}
                      onClick={() => addSlide(lay)}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-[#c43e1c] text-[10.5px] capitalize"
                    >
                      + {lay.replace('-', ' ')}
                    </button>
                  ))}
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Layouts</span>
              </div>
            </>
          )}

          {activeTab === 'insert' && (
            <div className="flex items-center gap-2 pt-1">
              <button onClick={() => addShape('rect')} className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 text-[10.5px] gap-1">
                <Square className="w-4 h-4 text-[#c43e1c]" /> Rectangle
              </button>
              <button onClick={() => addShape('circle')} className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 text-[10.5px] gap-1">
                <Circle className="w-4 h-4 text-[#c43e1c]" /> Circle
              </button>
              <button onClick={() => addShape('callout')} className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 text-[10.5px] gap-1">
                <Type className="w-4 h-4 text-[#c43e1c]" /> Callout Box
              </button>
              <button onClick={() => addShape('rect', 'Σ(M_Ed / M_Rd) ≤ 1.0')} className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 text-[10.5px] gap-1 font-mono">
                <Sigma className="w-4 h-4 text-[#c43e1c]" /> Equation
              </button>
            </div>
          )}

          {activeTab === 'design' && (
            <div className="flex items-center gap-2 pt-0.5">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setThemeId(t.id)}
                  className={`p-1.5 rounded border text-left w-[96px] transition-colors ${
                    themeId === t.id ? 'border-[#c43e1c] ring-1 ring-[#c43e1c]/40' : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  <div className="h-7 rounded-sm p-1 flex flex-col justify-between" style={{ backgroundColor: t.bg }}>
                    <div className="h-1 w-8 rounded-full" style={{ backgroundColor: t.accent }} />
                    <div className="h-1 w-12 rounded-full opacity-75" style={{ backgroundColor: t.fg }} />
                  </div>
                  <div className="text-[9.5px] mt-1 truncate">{t.name}</div>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'transitions' && (
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase text-slate-500 mr-1">Transition</span>
                {(['none', 'fade', 'push', 'wipe'] as TransitionType[]).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => {
                      setTransition(tr);
                      setAnimKey((k) => k + 1);
                    }}
                    className={`px-2.5 py-1 rounded border text-[11px] capitalize cursor-pointer ${
                      transition === tr
                        ? 'border-[#c43e1c] bg-orange-50 dark:bg-orange-950/40 text-[#c43e1c] font-semibold'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                    }`}
                  >
                    {tr}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pl-3 border-l border-slate-300 dark:border-slate-700 text-[10.5px]">
                <span className="font-mono uppercase text-slate-500">Animation</span>
                <select
                  aria-label="Entrance animation"
                  value={entranceAnim}
                  onChange={(e) => { setEntranceAnim(e.target.value as typeof entranceAnim); setAnimKey((k) => k + 1); }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                >
                  <option value="none">None</option>
                  <option value="fade-up">Fade Up</option>
                  <option value="zoom">Zoom In</option>
                  <option value="slide-in">Slide Left</option>
                </select>
                <label className="flex items-center gap-1.5 font-mono tabular-nums">
                  <span>{animDurationMs}ms</span>
                  <input type="range" min={200} max={1200} step={50} value={animDurationMs} onChange={(e) => setAnimDurationMs(Number(e.target.value))} className="w-20 accent-[#c43e1c]" />
                </label>
              </div>
            </div>
          )}

          {activeTab === 'slideshow' && (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => {
                  setActiveId(slides[0].id);
                  setPresenting(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#c43e1c] text-white text-[11px] font-medium"
              >
                <Play className="w-3.5 h-3.5 fill-white" /> From Beginning
              </button>
              <button
                onClick={() => setPresenting(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px]"
              >
                <Play className="w-3.5 h-3.5" /> From Current Slide
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="w-48 bg-[#f1f5f9] dark:bg-[#252526] border-r border-slate-300 dark:border-slate-700 overflow-y-auto p-2.5 space-y-2.5 shrink-0">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              onClick={() => {
                setActiveId(s.id);
                setAnimKey((k) => k + 1);
              }}
              className="w-full flex items-start gap-1.5 group text-left"
            >
              <span className="text-[10px] text-slate-500 font-semibold w-4 pt-1 tabular-nums">{idx + 1}</span>
              <div
                className={`flex-1 aspect-[16/9] rounded-sm overflow-hidden border-2 shadow-sm transition-colors ${
                  s.id === activeId ? 'border-[#c43e1c]' : 'border-transparent group-hover:border-slate-400'
                }`}
              >
                {renderSlideContent(s, true)}
              </div>
            </button>
          ))}
        </aside>

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="px-4 pt-2 shrink-0 bg-[#d6d9df] dark:bg-[#050911]">
            <WorkspaceGhostBanner compact />
          </div>
          <main className="flex-1 overflow-auto flex items-center justify-center p-6 bg-[#d6d9df] dark:bg-[#050911]">
            <div
              key={animKey}
              style={{
                width: `${Math.round(840 * (zoom / 100))}px`,
                filter: `brightness(${slideBrightness}%) contrast(${slideContrast}%)`,
                transitionDuration: `${animDurationMs}ms`,
                transform: entranceAnim === 'zoom' ? 'scale(1)' : entranceAnim === 'slide-in' ? 'translateX(0)' : 'none',
              }}
              className="aspect-[16/9] doc-page-shadow border border-slate-300 dark:border-[#1e3256] transition-all"
            >
              {renderSlideContent(slide)}
            </div>
          </main>

          {showNotes && (
            <div className="h-24 bg-white dark:bg-[#252526] border-t border-slate-300 dark:border-slate-700 px-4 py-2 shrink-0 flex flex-col">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                <span>Speaker Notes</span>
                <span className="capitalize">Transition: {transition}</span>
              </div>
              <textarea
                value={slide.notes}
                onChange={(e) => updateSlide({ notes: e.target.value })}
                placeholder="Click to add presenter notes..."
                className="flex-1 resize-none bg-transparent outline-none text-[11.5px] text-slate-700 dark:text-slate-200 select-text"
              />
            </div>
          )}
        </div>

        <aside className="w-60 bg-white dark:bg-[#252526] border-l border-slate-200 dark:border-slate-700 p-3 overflow-y-auto shrink-0 space-y-3 text-[11.5px]">
          <div className="font-semibold text-[11px] uppercase tracking-wider text-slate-500">Slide Content</div>
          <div>
            <label className="text-[10.5px] text-slate-500 block mb-1">Title</label>
            <input
              value={slide.title}
              onChange={(e) => updateSlide({ title: e.target.value })}
              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 outline-none text-[11.5px]"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-slate-500 block mb-1">Subtitle</label>
            <input
              value={slide.subtitle}
              onChange={(e) => updateSlide({ subtitle: e.target.value })}
              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 outline-none text-[11.5px]"
            />
          </div>
          {slide.bullets.length > 0 && (
            <div>
              <label className="text-[10.5px] text-slate-500 block mb-1">Bullets (one per line)</label>
              <textarea
                rows={5}
                value={slide.bullets.join('\n')}
                onChange={(e) => updateSlide({ bullets: e.target.value.split('\n') })}
                className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 outline-none text-[11px] resize-none"
              />
              <div className="mt-2 p-2 border border-dashed border-[#38bdf8]/60 bg-[#0f2c59]/10 space-y-1.5">
                <div className="flex items-center justify-between text-[9.5px] font-mono text-[#38bdf8]">
                  <span className="flex items-center gap-1"><Sparkles className="w-2.5 h-2.5" /> {slideGhost.label}</span>
                  <span>{slideGhost.confidence}%</span>
                </div>
                <p className="text-[10.5px] italic opacity-80 leading-snug">{activeGhostBullet}</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => updateSlide({ bullets: [...slide.bullets, activeGhostBullet] })}
                    className="flex-1 py-0.5 bg-[#1d4ed8] text-white text-[10px] font-mono font-bold cursor-pointer"
                  >
                    Insert Bullet
                  </button>
                  <button
                    type="button"
                    onClick={() => setGhostAltIdx((i) => i + 1)}
                    className="px-2 py-0.5 border border-[#38bdf8]/40 text-[10px] font-mono cursor-pointer"
                  >
                    Alt
                  </button>
                  <button
                    type="button"
                    onClick={() => setGhostHidden((h) => !h)}
                    className="px-1.5 py-0.5 border border-slate-400/40 text-[10px] font-mono cursor-pointer"
                  >
                    {ghostHidden ? 'Show' : 'Hide'}
                  </button>
                </div>
              </div>
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-slate-500 block mb-1">Theme</label>
            <select
              value={themeId}
              onChange={(e) => setThemeId(e.target.value)}
              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-[11px]"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <div className="text-[10.5px] font-semibold text-slate-500 flex items-center gap-1"><SlidersHorizontal className="w-3 h-3" /> In-App Image Adjust</div>
            <label className="block">
              <div className="flex justify-between text-[10px]"><span>Brightness</span><span>{slideBrightness}%</span></div>
              <input type="range" min={70} max={130} value={slideBrightness} onChange={(e) => setSlideBrightness(Number(e.target.value))} className="w-full accent-[#c43e1c]" />
            </label>
            <label className="block">
              <div className="flex justify-between text-[10px]"><span>Contrast</span><span>{slideContrast}%</span></div>
              <input type="range" min={70} max={140} value={slideContrast} onChange={(e) => setSlideContrast(Number(e.target.value))} className="w-full accent-[#c43e1c]" />
            </label>
            <button type="button" onClick={() => setShowAerialBackdrop((v) => !v)} className="w-full py-1 rounded border border-[#1d4ed8]/45 text-[#0f2c59] dark:text-[#38bdf8] text-[10.5px] font-medium cursor-pointer">
              {showAerialBackdrop ? 'Hide Aerial Backdrop' : 'Use Campus Aerial'}
            </button>
            <button type="button" onClick={() => { setSlideBrightness(100); setSlideContrast(100); }} className="w-full py-1 rounded border border-slate-300 dark:border-slate-600 text-[10.5px] cursor-pointer">Reset Adjust</button>
          </div>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[10.5px] font-semibold text-slate-500">Review Comments ({slideComments.filter((c) => c.slideId === slide.id).length})</div>
              <button type="button" onClick={() => setShowComments((v) => !v)} className="text-[10px] font-mono text-[#1d4ed8] dark:text-[#38bdf8] cursor-pointer">
                {showComments ? 'Hide' : 'Open'}
              </button>
            </div>
            {showComments && (
              <div className="space-y-1.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!commentDraft.trim()) return;
                    setSlideComments((prev) => [{ id: `sc-${Date.now()}`, slideId: slide.id, author: 'You', text: commentDraft.trim(), resolved: false }, ...prev]);
                    setCommentDraft('');
                  }}
                  className="flex gap-1"
                >
                  <input value={commentDraft} onChange={(e) => setCommentDraft(e.target.value)} placeholder="Add comment..." aria-label="New slide comment" className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-[10.5px]" />
                  <button type="submit" className="px-2 py-1 rounded bg-[#1d4ed8] text-white text-[10px] cursor-pointer">Post</button>
                </form>
                {slideComments.filter((c) => c.slideId === slide.id).map((c) => (
                  <div key={c.id} className="p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-1 text-[10.5px]">
                    <div className="flex justify-between">
                      <strong className="text-[10px]">{c.author}</strong>
                      <button
                        type="button"
                        onClick={() => setSlideComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))}
                        className="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 cursor-pointer"
                      >
                        {c.resolved ? 'Resolved' : 'Resolve'}
                      </button>
                    </div>
                    <p className={c.resolved ? 'line-through opacity-60' : ''}>{c.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="h-6 bg-[#0f2c59] text-white/95 text-[10.5px] px-3 flex items-center justify-between shrink-0 tabular-nums">
        <div className="flex items-center gap-4">
          <span>
            Slide {activeIdx + 1} of {slides.length}
          </span>
          <button onClick={() => setShowNotes((v) => !v)} className="hover:underline cursor-pointer">
            {showNotes ? 'Hide Notes' : 'Show Notes'}
          </button>
          <button onClick={() => setShowComments((v) => !v)} className="hover:underline cursor-pointer">
            {showComments ? 'Hide Comments' : 'Review Comments'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setZoom((z) => Math.max(60, z - 10))} className="hover:bg-white/15 rounded p-0.5">
            <Minus className="w-3 h-3" />
          </button>
          <input type="range" min={60} max={125} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-20 accent-white" />
          <button onClick={() => setZoom((z) => Math.min(125, z + 10))} className="hover:bg-white/15 rounded p-0.5">
            <Plus className="w-3 h-3" />
          </button>
          <span className="w-9 text-right">{zoom}%</span>
        </div>
      </footer>

      {presenting && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="flex-1 flex items-center justify-center p-6 gap-6">
            <div key={animKey} className="w-full max-w-[1040px] aspect-[16/9] shadow-2xl">
              {renderSlideContent(slide)}
            </div>
            {nextSlide && (
              <div className="hidden xl:flex flex-col w-64 shrink-0 gap-2 text-white/80 font-mono text-[10px]">
                <div className="uppercase tracking-[0.12em] text-[#38bdf8]">Next Slide ({activeIdx + 2})</div>
                <div className="aspect-[16/9] border border-white/20 overflow-hidden opacity-85">
                  {renderSlideContent(nextSlide, true)}
                </div>
                <div className="text-[11px] text-white/70 font-sans leading-snug">{slide.notes || 'No presenter notes.'}</div>
              </div>
            )}
          </div>
          <div className="h-11 bg-slate-950/90 text-white px-5 flex items-center justify-between text-[12px] tabular-nums">
            <div className="flex items-center gap-4">
              <span className="font-mono text-amber-400">{fmtTimer(elapsedSec)}</span>
              <span>
                Slide {activeIdx + 1} / {slides.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (activeIdx > 0) {
                    setActiveId(slides[activeIdx - 1].id);
                    setAnimKey((k) => k + 1);
                  }
                }}
                disabled={activeIdx === 0}
                className="p-1.5 rounded hover:bg-white/15 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  if (activeIdx < slides.length - 1) {
                    setActiveId(slides[activeIdx + 1].id);
                    setAnimKey((k) => k + 1);
                  }
                }}
                disabled={activeIdx === slides.length - 1}
                className="p-1.5 rounded hover:bg-white/15 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPresenting(false)}
                className="ml-2 flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-[11px]"
              >
                <X className="w-3.5 h-3.5" /> End Show
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
