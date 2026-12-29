import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Pin,
  LayoutGrid,
  List,
  ArrowUpDown,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import {
  APP_MODULES,
  RECENT_FILES,
  type AppModuleId,
  type AppModuleMeta,
  type RecentFileItem,
} from '../types/workspace';
import { AppPreviewArt } from './AppPreviewArt';
import { HiLogo } from './HiLogo';
import heroStudioBg from '../assets/images/overview_hero_studio_1798576706864.jpg';
import {
  DIRECTORY_CATEGORIES,
  DOMAIN_LABELS,
  SOFTWARE_DIRECTORY,
  type DirectoryDomain,
} from '../data/softwareDirectory';

interface OverviewHubProps {
  onOpenApp: (appId: AppModuleId, fileName?: string) => void;
}

const STAMP_LABEL: Record<string, string> = {
  code: 'DEV',
  vector: 'DESIGN',
  raster: 'DESIGN',
  arch: 'BIM',
  cad: 'CAD',
  struct: 'STRUCT',
  render: '3D',
  writer: 'OFFICE',
  sheets: 'OFFICE',
  slides: 'OFFICE',
  clinical: 'MD',
};

const APP_DOMAIN_MAP: Record<string, DirectoryDomain> = {
  code: 'developers',
  vector: 'aec-design',
  raster: 'aec-design',
  arch: 'aec-design',
  cad: 'aec-design',
  struct: 'aec-design',
  render: 'aec-design',
  writer: 'office',
  sheets: 'office',
  slides: 'office',
  clinical: 'medical',
};

const APP_NAME_BY_ID: Record<string, string> = Object.fromEntries(
  APP_MODULES.map((m) => [m.id, m.name]),
);

const GALLERY_FILTERS = [
  { id: 'all', label: 'All Workbenches' },
  { id: 'developers', label: 'Developers' },
  { id: 'design', label: 'Design' },
  { id: 'arch-eng', label: 'Arch & Eng' },
  { id: 'office', label: 'Office' },
  { id: 'medical', label: 'Medical' },
] as const;

const FILE_FILTERS = [
  'All',
  'Developers',
  'Design',
  'Architecture',
  'Engineering',
  'Office',
  'Medical',
] as const;

const FEATURED_ORDER: AppModuleId[] = [
  'code',
  'arch',
  'cad',
  'struct',
  'vector',
  'render',
  'sheets',
  'clinical',
];

type SortField = 'name' | 'app' | 'suiteLabel' | 'owner' | 'modified' | 'size';

function parseSizeToKb(size: string): number {
  const num = parseFloat(size) || 0;
  if (size.toUpperCase().includes('MB')) return num * 1024;
  return num;
}

const STORAGE_KEY_PINNED = 'hi_overview_pinned_apps';

interface SpecRingProps {
  value: string;
  label: string;
  fraction: number;
  accent: string;
}

const SpecRing: React.FC<SpecRingProps> = ({ value, label, fraction, accent }) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0.08, Math.min(1, fraction));
  const dashOffset = circ * (1 - clamped);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-[58px] w-[58px] flex items-center justify-center">
        <svg className="h-[58px] w-[58px] -rotate-90" viewBox="0 0 58 58" aria-hidden="true">
          <circle
            cx="29"
            cy="29"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="text-[#c9d5e6] dark:text-[#1b2a47]"
          />
          <circle
            cx="29"
            cy="29"
            r={r}
            fill="none"
            stroke={accent}
            strokeWidth="2.5"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className="absolute font-mono text-[13px] font-bold tabular-nums text-[#081224] dark:text-[#edf2fa]">
          {value}
        </span>
      </div>
      <span className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#465a78] dark:text-[#8ea4c6]">
        {label}
      </span>
    </div>
  );
};

export const OverviewHub: React.FC<OverviewHubProps> = ({ onOpenApp }) => {
  const [heroIndex, setHeroIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [galleryFilter, setGalleryFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [suiteFilter, setSuiteFilter] = useState<string>('All');
  const [sortField, setSortField] = useState<SortField>('modified');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Unified software directory state
  const [dirDomain, setDirDomain] = useState<DirectoryDomain | 'all'>('all');
  const [dirCategory, setDirCategory] = useState<string>('All');
  const [dirQuery, setDirQuery] = useState('');
  const [expandedDirId, setExpandedDirId] = useState<string | null>('dev-vscode');

  const [pinnedIds, setPinnedIds] = useState<AppModuleId[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PINNED);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PINNED, JSON.stringify(pinnedIds));
    } catch {
      // ignore storage errors
    }
  }, [pinnedIds]);

  const togglePin = (id: AppModuleId, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  // Real counts from SOFTWARE_DIRECTORY by domain
  const domainCounts = useMemo(() => {
    const counts: Record<DirectoryDomain, number> = {
      developers: 0,
      'aec-design': 0,
      office: 0,
      medical: 0,
    };
    for (const item of SOFTWARE_DIRECTORY) {
      counts[item.domain] += 1;
    }
    return counts;
  }, []);

  const featuredMod = useMemo(() => {
    const id = FEATURED_ORDER[heroIndex % FEATURED_ORDER.length];
    return APP_MODULES.find((m) => m.id === id) ?? APP_MODULES[0];
  }, [heroIndex]);

  const featuredDomain = APP_DOMAIN_MAP[featuredMod.id] ?? 'developers';
  const featuredDirCount = domainCounts[featuredDomain];
  const featuredModulePos = APP_MODULES.findIndex((m) => m.id === featuredMod.id) + 1;
  const featuredFilesCount = useMemo(
    () => RECENT_FILES.filter((f) => f.appId === featuredMod.id).length,
    [featuredMod.id],
  );

  const normalizedQuery = query.trim().toLowerCase();

  const matchesGalleryFilter = (mod: AppModuleMeta) => {
    if (galleryFilter === 'all') return true;
    if (galleryFilter === 'developers') return mod.suite === 'developers';
    if (galleryFilter === 'design') return mod.group === 'design';
    if (galleryFilter === 'arch-eng') return mod.group === 'arch-eng';
    if (galleryFilter === 'office') return mod.suite === 'office';
    if (galleryFilter === 'medical') return mod.suite === 'medical';
    return true;
  };

  const filteredModules = useMemo(() => {
    return APP_MODULES.filter((mod) => {
      if (!matchesGalleryFilter(mod)) return false;
      if (!normalizedQuery) return true;
      return (
        mod.name.toLowerCase().includes(normalizedQuery) ||
        mod.category.toLowerCase().includes(normalizedQuery) ||
        mod.description.toLowerCase().includes(normalizedQuery) ||
        mod.fileExt.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [galleryFilter, normalizedQuery]);

  const pinnedModules = useMemo(
    () =>
      pinnedIds
        .map((id) => APP_MODULES.find((m) => m.id === id))
        .filter((m): m is AppModuleMeta => Boolean(m) && matchesGalleryFilter(m!)),
    [pinnedIds, galleryFilter],
  );

  const filteredDirectory = useMemo(() => {
    const dq = dirQuery.trim().toLowerCase();
    return SOFTWARE_DIRECTORY.filter((item) => {
      if (dirDomain !== 'all' && item.domain !== dirDomain) return false;
      if (dirCategory !== 'All' && item.category !== dirCategory) return false;
      if (!dq) return true;
      return (
        item.name.toLowerCase().includes(dq) ||
        item.category.toLowerCase().includes(dq) ||
        item.role.toLowerCase().includes(dq) ||
        item.capabilities.some((c) => c.toLowerCase().includes(dq))
      );
    });
  }, [dirDomain, dirCategory, dirQuery]);

  const availableDirCategories = useMemo(() => {
    if (dirDomain === 'all') {
      return ['All'];
    }
    return ['All', ...DIRECTORY_CATEGORIES[dirDomain]];
  }, [dirDomain]);

  const filteredFiles = useMemo(() => {
    const base = RECENT_FILES.filter((file) => {
      const matchesSuite = suiteFilter === 'All' || file.suiteLabel === suiteFilter;
      const appName = (APP_NAME_BY_ID[file.appId] ?? '').toLowerCase();
      const matchesQuery =
        !normalizedQuery ||
        file.name.toLowerCase().includes(normalizedQuery) ||
        file.owner.toLowerCase().includes(normalizedQuery) ||
        file.suiteLabel.toLowerCase().includes(normalizedQuery) ||
        appName.includes(normalizedQuery);
      return matchesSuite && matchesQuery;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    const orderIndex = (f: RecentFileItem) => RECENT_FILES.indexOf(f);

    return [...base].sort((a, b) => {
      if (sortField === 'modified') return (orderIndex(a) - orderIndex(b)) * dir;
      if (sortField === 'size') return (parseSizeToKb(a.size) - parseSizeToKb(b.size)) * dir;
      if (sortField === 'app') {
        const an = APP_NAME_BY_ID[a.appId] ?? '';
        const bn = APP_NAME_BY_ID[b.appId] ?? '';
        return an.localeCompare(bn) * dir;
      }
      return String(a[sortField]).localeCompare(String(b[sortField])) * dir;
    });
  }, [suiteFilter, normalizedQuery, sortField, sortDir]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderShowcaseCard = (mod: AppModuleMeta) => {
    const pinned = pinnedIds.includes(mod.id);
    const domain = APP_DOMAIN_MAP[mod.id] ?? 'developers';
    const stamp = STAMP_LABEL[mod.id] ?? 'APP';
    const toolCount = domainCounts[domain];
    return (
      <article
        key={mod.id}
        className="group relative flex flex-col bg-white dark:bg-[#0a101d] border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#081224] dark:hover:border-[#1d4ed8] transition-colors"
      >
        <div className="hi-card-mat p-3 border-b border-[#c9d5e6] dark:border-[#1b2a47] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="px-1.5 py-0.5 bg-[#081224] text-[#f3f6fb] font-mono text-[9.5px] font-bold uppercase tracking-[0.14em]">
              {stamp}
            </span>
            <button
              type="button"
              onClick={(e) => togglePin(mod.id, e)}
              title={pinned ? 'Unpin workbench' : 'Pin workbench'}
              aria-label={pinned ? `Unpin ${mod.name}` : `Pin ${mod.name}`}
              className={`h-6 w-6 flex items-center justify-center bg-white/95 dark:bg-[#05080f]/90 border border-[#c9d5e6] dark:border-[#1b2a47] transition-opacity cursor-pointer ${
                pinned
                  ? 'opacity-100 text-[#081224] dark:text-[#1d4ed8]'
                  : 'opacity-70 group-hover:opacity-100 focus-visible:opacity-100 text-[#465a78] hover:text-[#081224] dark:hover:text-[#edf2fa]'
              }`}
            >
              <Pin className={`h-3 w-3 ${pinned ? 'fill-current' : ''}`} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenApp(mod.id)}
            aria-label={`Launch ${mod.name}`}
            className="block w-full aspect-[16/10] overflow-hidden border border-[#081224]/15 dark:border-white/10 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#081224]"
          >
            <div className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]">
              <AppPreviewArt appId={mod.id} mode="card" />
            </div>
          </button>
        </div>

        <div className="flex-1 flex flex-col p-4 gap-2">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenApp(mod.id)}
              className="text-left cursor-pointer focus:outline-none"
            >
              <h3 className="font-display text-[15px] font-extrabold uppercase tracking-[0.02em] text-[#081224] dark:text-[#edf2fa] group-hover:underline decoration-[#1d4ed8] decoration-2 underline-offset-4">
                {mod.name}
              </h3>
            </button>
            <span className="font-mono text-[10.5px] text-[#465a78] dark:text-[#8ea4c6] shrink-0 pt-0.5">
              {mod.fileExt}
            </span>
          </div>

          <p className="text-[12px] leading-relaxed text-[#465a78] dark:text-[#8ea4c6] line-clamp-2">
            {mod.description}
          </p>

          <div className="mt-auto pt-3 border-t border-[#e6edf7] dark:border-[#2a2925] flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em]">
            <span className="text-[#465a78] dark:text-[#8ea4c6] font-mono">
              {toolCount} indexed tools
            </span>
            <button
              type="button"
              onClick={() => onOpenApp(mod.id)}
              className="inline-flex items-center gap-1 text-[#0f2c59] dark:text-[#edf2fa] hover:text-[#1d4ed8] dark:hover:text-[#38bdf8] cursor-pointer"
            >
              <span>Launch</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-[#f3f6fb] dark:bg-[#05080f] text-[#081224] dark:text-[#edf2fa]">
      {/* ================================================================= */}
      {/* 1. CSSDA SIGNATURE FEATURED STAGE (WOTD-style Hero Showcase)       */}
      {/* ================================================================= */}
      <section aria-label="Featured workbench showcase" className="border-b border-[#c9d5e6] dark:border-[#1b2a47]">
        <div className="grid grid-cols-1 lg:grid-cols-[52px_1fr_52px] items-stretch">
          {/* Left vertical edge label */}
          <div className="hidden lg:flex items-center justify-center border-r border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f3f6fb] dark:bg-[#05080f]">
            <span className="-rotate-90 whitespace-nowrap font-mono text-[9.5px] font-semibold uppercase tracking-[0.26em] text-[#465a78] dark:text-[#8ea4c6]">
              HUMAN INTELLIGENCE
            </span>
          </div>

          {/* Center drafting grid + obsidian studio backdrop + monitor frame */}
          <div className="relative hi-draft-mat px-5 py-7 sm:px-10 sm:py-9 lg:px-14 lg:py-10 flex flex-col items-center justify-center gap-4 overflow-hidden">
            <img
              src={heroStudioBg}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-18 dark:opacity-35 mix-blend-multiply dark:mix-blend-screen"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#f3f6fb]/75 dark:to-[#05080f]/80"
            />
            <div className="relative z-10 w-full max-w-[920px] flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.22em] text-[#081224] dark:text-[#edf2fa]">
              <span className="inline-flex items-center gap-2 px-2 py-0.5 bg-[#f3f6fb]/95 dark:bg-[#05080f]/90 border border-[#1d4ed8]/30 dark:border-[#38bdf8]/35">
                Featured Workbench · {STAMP_LABEL[featuredMod.id]}
              </span>
              <span className="font-mono px-2 py-0.5 bg-[#f3f6fb]/95 dark:bg-[#05080f]/90 border border-[#1d4ed8]/30 dark:border-[#38bdf8]/35">
                {String(heroIndex + 1).padStart(2, '0')} / {String(FEATURED_ORDER.length).padStart(2, '0')}
              </span>
            </div>

            <div className="relative z-10 w-full max-w-[920px] flex items-center gap-3">
              <button
                type="button"
                onClick={() => setHeroIndex((i) => (i - 1 + FEATURED_ORDER.length) % FEATURED_ORDER.length)}
                aria-label="Previous featured workbench"
                className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center bg-[#f3f6fb]/95 dark:bg-[#05080f]/90 border border-[#081224]/30 dark:border-white/20 text-[#081224] dark:text-[#edf2fa] hover:bg-[#081224] hover:text-[#f3f6fb] transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenApp(featuredMod.id)}
                aria-label={`Open ${featuredMod.name}`}
                className="group flex-1 aspect-[16/9] max-h-[380px] overflow-hidden border border-[#081224]/40 bg-white hi-frame-shadow cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
              >
                <div className="w-full h-full transition-transform duration-500 group-hover:scale-[1.015]">
                  <AppPreviewArt appId={featuredMod.id} mode="hero" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHeroIndex((i) => (i + 1) % FEATURED_ORDER.length)}
                aria-label="Next featured workbench"
                className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center bg-[#f3f6fb]/95 dark:bg-[#05080f]/90 border border-[#081224]/30 dark:border-white/20 text-[#081224] dark:text-[#edf2fa] hover:bg-[#081224] hover:text-[#f3f6fb] transition-colors cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Minimal switcher dots */}
            <div className="relative z-10 flex items-center gap-2 pt-1">
              {FEATURED_ORDER.map((id, idx) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setHeroIndex(idx)}
                  aria-label={`Preview ${APP_NAME_BY_ID[id] ?? id}`}
                  className={`h-1.5 transition-all cursor-pointer ${
                    idx === heroIndex
                      ? 'w-7 bg-[#081224] dark:bg-[#1d4ed8]'
                      : 'w-2 bg-[#081224]/35 dark:bg-white/35 hover:bg-[#081224]/70'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Right vertical index label */}
          <div className="hidden lg:flex items-center justify-center border-l border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f3f6fb] dark:bg-[#05080f]">
            <span className="rotate-90 whitespace-nowrap font-mono text-[9.5px] font-semibold uppercase tracking-[0.26em] text-[#465a78] dark:text-[#8ea4c6]">
              {APP_MODULES.length} APPS · {SOFTWARE_DIRECTORY.length} TOOLS
            </span>
          </div>
        </div>

        {/* Hero Metadata & CSSDA Radial Spec Rings Bar */}
        <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#465a78] dark:text-[#8ea4c6]">
              {DOMAIN_LABELS[featuredDomain]} · {featuredMod.category} ·{' '}
              <span className="font-mono">{featuredMod.fileExt}</span>
            </div>
            <h1 className="font-display text-[32px] sm:text-[40px] font-extrabold uppercase tracking-[-0.02em] leading-[1.02] text-[#081224] dark:text-[#edf2fa]">
              {featuredMod.name}
            </h1>
            <p className="text-[13.5px] leading-relaxed text-[#465a78] dark:text-[#8ea4c6]">
              {featuredMod.description}
            </p>
          </div>

          {/* Three authentic CSSDA circular SVG rings (real computed counts) */}
          <div className="flex flex-wrap items-center gap-6 lg:gap-8">
            <div className="flex items-center gap-5">
              <SpecRing
                value={String(featuredDirCount)}
                label="Dir Tools"
                fraction={featuredDirCount / Math.max(...Object.values(domainCounts))}
                accent={featuredMod.accent}
              />
              <SpecRing
                value={String(featuredFilesCount)}
                label="Files"
                fraction={featuredFilesCount / 3}
                accent="#081224"
              />
              <SpecRing
                value={`${String(featuredModulePos).padStart(2, '0')}`}
                label={`Of ${APP_MODULES.length}`}
                fraction={featuredModulePos / APP_MODULES.length}
                accent="#8b7ab8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 lg:pl-4 lg:border-l border-[#c9d5e6] dark:border-[#1b2a47]">
              <button
                type="button"
                onClick={() => onOpenApp(featuredMod.id)}
                className="hi-highlight-cta px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#081224] dark:text-[#edf2fa] cursor-pointer"
              >
                <span>Open Workbench</span>
                <ArrowRight className="h-3.5 w-3.5 ml-2" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('hi-directory')}
                className="px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.14em] border border-[#081224]/30 dark:border-white/25 hover:border-[#081224] dark:hover:border-[#edf2fa] text-[#081224] dark:text-[#edf2fa] cursor-pointer transition-colors"
              >
                Browse Directory
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-12 space-y-16">
        {/* ================================================================= */}
        {/* 2. WORKBENCHES 3-COLUMN GALLERY (CSSDA Nominees/Showcase Grid)    */}
        {/* ================================================================= */}
        <section id="hi-workbenches" className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#c9d5e6] dark:border-[#1b2a47]">
            <div className="space-y-2">
              <h2 className="hi-section-label font-display text-[20px] font-extrabold uppercase tracking-[0.06em] text-[#081224] dark:text-[#edf2fa]">
                Workbenches
              </h2>
              <p className="text-[12.5px] text-[#465a78] dark:text-[#8ea4c6]">
                Eleven unified desktop-grade applications across software engineering, design, architecture, office, and medicine.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#465a78] dark:text-[#8ea4c6] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter workbenches..."
                  aria-label="Filter workbenches"
                  className="h-8 pl-8 pr-7 w-52 text-[12px] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0a101d] text-[#081224] dark:text-[#edf2fa] placeholder:text-[#465a78] outline-none focus:border-[#081224] dark:focus:border-[#1d4ed8]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#465a78] hover:text-[#081224]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0a101d]">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Gallery grid view"
                  aria-label="Grid view"
                  className={`h-8 w-8 flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#081224] text-[#f3f6fb] dark:bg-[#edf2fa] dark:text-[#05080f]'
                      : 'text-[#465a78] hover:text-[#081224]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  title="Editorial index list"
                  aria-label="List view"
                  className={`h-8 w-8 flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#081224] text-[#f3f6fb] dark:bg-[#edf2fa] dark:text-[#05080f]'
                      : 'text-[#465a78] hover:text-[#081224]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[10.5px] font-bold uppercase tracking-[0.16em]">
            {GALLERY_FILTERS.map((f) => {
              const active = galleryFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setGalleryFilter(f.id)}
                  className={`pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[#081224] dark:border-[#1d4ed8] text-[#081224] dark:text-[#edf2fa]'
                      : 'border-transparent text-[#465a78] dark:text-[#8ea4c6] hover:text-[#081224] dark:hover:text-[#edf2fa]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {pinnedModules.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#465a78] dark:text-[#8ea4c6]">
                Pinned ({pinnedModules.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {pinnedModules.map(renderShowcaseCard)}
              </div>
            </div>
          )}

          {viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredModules.map(renderShowcaseCard)}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0a101d] border border-[#c9d5e6] dark:border-[#1b2a47] divide-y divide-[#c9d5e6] dark:divide-[#1b2a47]">
              {filteredModules.map((mod) => {
                const pinned = pinnedIds.includes(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 hover:bg-[#e6edf7]/40 dark:hover:bg-[#0f182b] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenApp(mod.id)}
                      className="w-full sm:w-32 aspect-[16/10] shrink-0 overflow-hidden border border-[#081224]/15 cursor-pointer"
                    >
                      <AppPreviewArt appId={mod.id} mode="card" />
                    </button>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenApp(mod.id)}
                          className="font-display text-[14px] font-extrabold uppercase tracking-[0.04em] hover:underline cursor-pointer"
                        >
                          {mod.name}
                        </button>
                        <span className="font-mono text-[10px] text-[#465a78] dark:text-[#8ea4c6]">
                          {mod.fileExt}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6]">
                          · {STAMP_LABEL[mod.id]}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#465a78] dark:text-[#8ea4c6]">
                        {mod.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => togglePin(mod.id, e)}
                        aria-label={pinned ? `Unpin ${mod.name}` : `Pin ${mod.name}`}
                        className="p-2 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-[#081224] cursor-pointer"
                      >
                        <Pin className={`h-3.5 w-3.5 ${pinned ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenApp(mod.id)}
                        className="px-3 py-2 bg-[#081224] text-[#f3f6fb] dark:bg-[#edf2fa] dark:text-[#05080f] text-[10px] font-bold uppercase tracking-[0.14em] cursor-pointer"
                      >
                        Launch →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredModules.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#465a78] dark:text-[#8ea4c6] border border-dashed border-[#c9d5e6] dark:border-[#1b2a47]">
              No workbenches match &ldquo;{query}&rdquo;.
            </div>
          )}
        </section>

        {/* ================================================================= */}
        {/* 3. UNIFIED INDUSTRY SOFTWARE DIRECTORY (All 4 Attached Directories) */}
        {/* ================================================================= */}
        <section id="hi-directory" className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#c9d5e6] dark:border-[#1b2a47]">
            <div className="space-y-2">
              <h2 className="hi-section-label font-display text-[20px] font-extrabold uppercase tracking-[0.06em] text-[#081224] dark:text-[#edf2fa]">
                Software Directory
              </h2>
              <p className="text-[12.5px] text-[#465a78] dark:text-[#8ea4c6]">
                {SOFTWARE_DIRECTORY.length} industry tools organized across Developer, AEC &amp; Design, Office &amp; Admin, and Medical Research workflows.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {dirDomain !== 'all' && (
                <select
                  value={dirCategory}
                  onChange={(e) => setDirCategory(e.target.value)}
                  aria-label="Filter directory category"
                  className="h-8 px-2.5 text-[11.5px] font-medium border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0a101d] text-[#081224] dark:text-[#edf2fa] outline-none"
                >
                  {availableDirCategories.map((c) => (
                    <option key={c} value={c}>
                      {c === 'All' ? 'All Categories' : c}
                    </option>
                  ))}
                </select>
              )}

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#465a78] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={dirQuery}
                  onChange={(e) => setDirQuery(e.target.value)}
                  placeholder={`Search ${SOFTWARE_DIRECTORY.length} tools or capabilities...`}
                  aria-label="Search software directory"
                  className="h-8 pl-8 pr-7 w-64 text-[12px] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0a101d] text-[#081224] dark:text-[#edf2fa] placeholder:text-[#465a78] outline-none focus:border-[#081224] dark:focus:border-[#1d4ed8]"
                />
                {dirQuery && (
                  <button
                    type="button"
                    onClick={() => setDirQuery('')}
                    aria-label="Clear directory search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#465a78] hover:text-[#081224]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[10.5px] font-bold uppercase tracking-[0.16em]">
            <button
              type="button"
              onClick={() => {
                setDirDomain('all');
                setDirCategory('All');
              }}
              className={`pb-1 border-b-2 transition-colors cursor-pointer ${
                dirDomain === 'all'
                  ? 'border-[#081224] dark:border-[#1d4ed8] text-[#081224] dark:text-[#edf2fa]'
                  : 'border-transparent text-[#465a78] hover:text-[#081224]'
              }`}
            >
              All ({SOFTWARE_DIRECTORY.length})
            </button>
            {(['developers', 'aec-design', 'office', 'medical'] as DirectoryDomain[]).map((dom) => (
              <button
                key={dom}
                type="button"
                onClick={() => {
                  setDirDomain(dom);
                  setDirCategory('All');
                }}
                className={`pb-1 border-b-2 transition-colors cursor-pointer ${
                  dirDomain === dom
                    ? 'border-[#081224] dark:border-[#1d4ed8] text-[#081224] dark:text-[#edf2fa]'
                    : 'border-transparent text-[#465a78] hover:text-[#081224]'
                }`}
              >
                {DOMAIN_LABELS[dom]} ({domainCounts[dom]})
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0a101d] border border-[#c9d5e6] dark:border-[#1b2a47] divide-y divide-[#c9d5e6] dark:divide-[#1b2a47]">
            <div className="hidden md:grid grid-cols-[1.2fr_1fr_1.8fr_auto] gap-4 px-5 py-2.5 bg-[#e6edf7]/55 dark:bg-[#0f182b] text-[10px] font-bold uppercase tracking-[0.16em] text-[#465a78] dark:text-[#8ea4c6]">
              <span>Platform / Tool</span>
              <span>Category</span>
              <span>Primary Role</span>
              <span className="text-right">Action</span>
            </div>

            {filteredDirectory.slice(0, dirQuery || dirDomain !== 'all' ? 200 : 18).map((item) => {
              const isExpanded = expandedDirId === item.id;
              return (
                <div key={item.id} className="transition-colors hover:bg-[#f3f6fb]/60 dark:hover:bg-[#0f182b]/60">
                  <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr_1.8fr_auto] gap-3 md:gap-4 items-center px-5 py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedDirId(isExpanded ? null : item.id)}
                      className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-[#465a78] shrink-0" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-[#465a78] shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold text-[#081224] dark:text-[#edf2fa] truncate">
                          {item.name}
                        </span>
                        <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6] md:hidden">
                          {DOMAIN_LABELS[item.domain]} · {item.category}
                        </span>
                      </span>
                    </button>

                    <div className="hidden md:block text-[11.5px] text-[#465a78] dark:text-[#8ea4c6] truncate">
                      {item.category}
                      <span className="block text-[9.5px] font-bold uppercase tracking-[0.12em] opacity-75">
                        {DOMAIN_LABELS[item.domain]}
                      </span>
                    </div>

                    <div className="text-[12px] text-[#334155] dark:text-[#c7c4ba]">
                      {item.role}
                      {item.accessNote && (
                        <span className="block text-[10.5px] font-mono text-[#465a78] dark:text-[#8ea4c6] mt-0.5">
                          {item.accessNote}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenApp(item.targetApp)}
                        className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] border border-[#081224]/25 dark:border-white/20 hover:bg-[#081224] hover:text-[#f3f6fb] dark:hover:bg-[#edf2fa] dark:hover:text-[#05080f] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {APP_NAME_BY_ID[item.targetApp]}
                      </button>
                      <a
                        href={item.officialUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${item.name} documentation`}
                        className="p-1.5 text-[#465a78] hover:text-[#081224] dark:hover:text-[#edf2fa]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1 md:pl-11 border-t border-dashed border-[#e6edf7] dark:border-[#2a2925] bg-[#f3f6fb]/40 dark:bg-[#05080f]/40">
                      <div className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#465a78] dark:text-[#8ea4c6] mb-2">
                        Documented Capabilities
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[12px] text-[#081224] dark:text-[#edf2fa]">
                        {item.capabilities.map((cap) => (
                          <div key={cap} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 bg-[#1d4ed8] shrink-0" />
                            <span>{cap}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {filteredDirectory.length === 0 && (
              <div className="px-5 py-8 text-center text-[13px] text-[#465a78] dark:text-[#8ea4c6]">
                No directory tools match the current filters.
              </div>
            )}
          </div>

          {!dirQuery && dirDomain === 'all' && filteredDirectory.length > 18 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setDirDomain('developers')}
                className="hi-highlight-cta px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#081224] dark:text-[#edf2fa] cursor-pointer"
              >
                <span>Explore all {filteredDirectory.length} tools by domain</span>
                <ArrowRight className="h-3.5 w-3.5 ml-2" />
              </button>
            </div>
          )}
        </section>

        {/* ================================================================= */}
        {/* 4. RECENT FILES LEDGER                                            */}
        {/* ================================================================= */}
        <section id="hi-files" className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-[#c9d5e6] dark:border-[#1b2a47]">
            <h2 className="hi-section-label font-display text-[20px] font-extrabold uppercase tracking-[0.06em] text-[#081224] dark:text-[#edf2fa]">
              Recent Files
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-[10.5px] font-bold uppercase tracking-[0.14em]">
              {FILE_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSuiteFilter(f)}
                  className={`pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    suiteFilter === f
                      ? 'border-[#081224] dark:border-[#1d4ed8] text-[#081224] dark:text-[#edf2fa]'
                      : 'border-transparent text-[#465a78] hover:text-[#081224]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0a101d] border border-[#c9d5e6] dark:border-[#1b2a47] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#c9d5e6] dark:border-[#1b2a47] text-[10px] font-bold uppercase tracking-[0.16em] text-[#465a78] dark:text-[#8ea4c6] bg-[#e6edf7]/55 dark:bg-[#0f182b]">
                    {(
                      [
                        ['name', 'Name', 'text-left'],
                        ['app', 'Workbench', 'text-left'],
                        ['suiteLabel', 'Discipline', 'text-left'],
                        ['owner', 'Owner', 'text-left'],
                        ['modified', 'Modified', 'text-left'],
                        ['size', 'Size', 'text-right'],
                      ] as const
                    ).map(([field, label, align]) => (
                      <th key={field} className={`py-2.5 px-4 ${align}`}>
                        <button
                          type="button"
                          onClick={() => toggleSort(field)}
                          className={`inline-flex items-center gap-1 hover:text-[#081224] dark:hover:text-[#edf2fa] whitespace-nowrap cursor-pointer ${
                            align === 'text-right' ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>{label}</span>
                          <ArrowUpDown
                            className={`h-3 w-3 ${sortField === field ? 'opacity-100' : 'opacity-40'}`}
                          />
                        </button>
                      </th>
                    ))}
                    <th className="py-2.5 px-4 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6edf7] dark:divide-[#2a2925] text-[12.5px]">
                  {filteredFiles.map((file) => (
                    <tr
                      key={file.id}
                      onClick={() => onOpenApp(file.appId, file.name)}
                      className="hover:bg-[#f3f6fb] dark:hover:bg-[#0f182b] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-[12px] font-semibold text-[#081224] dark:text-[#edf2fa] whitespace-nowrap">
                        {file.name}
                      </td>
                      <td className="py-3 px-4 text-[#081224] dark:text-[#edf2fa] whitespace-nowrap">
                        {APP_NAME_BY_ID[file.appId] ?? file.appId}
                      </td>
                      <td className="py-3 px-4 text-[#465a78] dark:text-[#8ea4c6] whitespace-nowrap">
                        {file.suiteLabel}
                      </td>
                      <td className="py-3 px-4 text-[#465a78] dark:text-[#8ea4c6] whitespace-nowrap">
                        {file.owner}
                      </td>
                      <td className="py-3 px-4 text-[#465a78] dark:text-[#8ea4c6] tabular-nums whitespace-nowrap">
                        {file.modified}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11.5px] text-[#465a78] dark:text-[#8ea4c6] tabular-nums text-right whitespace-nowrap">
                        {file.size}
                      </td>
                      <td className="py-3 px-4 text-[11px] font-bold uppercase tracking-[0.08em] text-[#081224] dark:text-[#edf2fa] whitespace-nowrap">
                        {file.status}
                      </td>
                    </tr>
                  ))}
                  {filteredFiles.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[12.5px] text-[#465a78]">
                        No files match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* ================================================================= */}
      {/* 5. SIGNATURE CSSDA HIGH-CONTRAST CHARCOAL FOOTER                  */}
      {/* ================================================================= */}
      <footer className="bg-[#050a14] text-[#edf2fa] border-t border-[#1b2a47] mt-8 pb-14">
        <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5">
            <HiLogo size="md" inverted showWordmark />
            <p className="text-[12px] text-[#8ea4c6] max-w-md">
              Unified desktop-grade workbench suite for software engineers, designers, architects, structural engineers, office teams, and physicians.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#b9cde8]">
            <button type="button" onClick={() => onOpenApp('code')} className="hover:text-[#38bdf8] cursor-pointer">
              Developers
            </button>
            <button type="button" onClick={() => onOpenApp('vector')} className="hover:text-[#38bdf8] cursor-pointer">
              Design
            </button>
            <button type="button" onClick={() => onOpenApp('arch')} className="hover:text-[#38bdf8] cursor-pointer">
              Arch &amp; Eng
            </button>
            <button type="button" onClick={() => onOpenApp('sheets')} className="hover:text-[#38bdf8] cursor-pointer">
              Office
            </button>
            <button type="button" onClick={() => onOpenApp('clinical')} className="hover:text-[#38bdf8] cursor-pointer">
              Medical
            </button>
          </div>
        </div>
        <div className="border-t border-[#1b2a47]">
          <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.14em] text-[#8ea4c6]">
            <span>Human Intelligence (Hi)</span>
            <span>
              {APP_MODULES.length} Workbenches · {SOFTWARE_DIRECTORY.length} Indexed Tools · {RECENT_FILES.length} Recent Files
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
