import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Code2,
  PenTool,
  Layers,
  Building2,
  Compass,
  Calculator,
  Box,
  FileText,
  Table2,
  Presentation,
  Stethoscope,
  Search,
  Sun,
  Moon,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ArrowRight,
  MessageSquare,
} from 'lucide-react';
import { HiCenterEmblem, HiLogo } from './components/HiLogo';
import { OverviewHub } from './components/OverviewHub';
import { QuickOpenModal } from './components/QuickOpenModal';
import { FloatingAiPanel } from './components/FloatingAiPanel';
import { JarvisHudOverlay } from './components/JarvisHudFrame';
import { AiWorkspaceProvider, useAiWorkspace } from './context/AiWorkspaceContext';
import { HiCodeWorkspace } from './workspaces/developers/HiCodeWorkspace';
import { HiVectorWorkspace } from './workspaces/design/HiVectorWorkspace';
import { HiVectorProjectWorkspace } from './workspaces/design/HiVectorProjectWorkspace';
import { HiRasterProjectWorkspace } from './workspaces/design/HiRasterProjectWorkspace';
import { HiRasterWorkspace } from './workspaces/design/HiRasterWorkspace';
import { HiArchWorkspace } from './workspaces/arch/HiArchWorkspace';
import { HiArchProjectWorkspace } from './workspaces/arch/HiArchProjectWorkspace';
import { HiCadProjectWorkspace } from './workspaces/arch/HiCadProjectWorkspace';
import { HiRenderProjectWorkspace } from './workspaces/arch/HiRenderProjectWorkspace';
import { HiCadWorkspace } from './workspaces/arch/HiCadWorkspace';
import { HiStructWorkspace } from './workspaces/arch/HiStructWorkspace';
import { HiRenderWorkspace } from './workspaces/arch/HiRenderWorkspace';
import { HiWriterWorkspace } from './workspaces/office/HiWriterWorkspace';
import { HiSheetsProjectWorkspace } from './workspaces/office/HiSheetsProjectWorkspace';
import { HiWriterProjectWorkspace } from './workspaces/office/HiWriterProjectWorkspace';
import { HiSlidesProjectWorkspace } from './workspaces/office/HiSlidesProjectWorkspace';
import { HiCodeProjectWorkspace } from './workspaces/code/HiCodeProjectWorkspace';
import { HiStructProjectWorkspace } from './workspaces/struct/HiStructProjectWorkspace';
import { HiClinicalProjectWorkspace } from './workspaces/medical/HiClinicalProjectWorkspace';
import { ProjectProvider } from './context/ProjectContext';
import { ProjectBar } from './components/ProjectBar';
import { SettingsPanel } from './components/SettingsPanel';
import { JobsPanel } from './components/JobsPanel';
import { HiSlidesWorkspace } from './workspaces/office/HiSlidesWorkspace';
import { HiClinicalWorkspace } from './workspaces/medical/HiClinicalWorkspace';
import { APP_MODULES, type AppModuleId } from './types/workspace';

type SidebarSection = 'overview' | 'developers' | 'design' | 'arch-eng' | 'office' | 'medical';

function AppShell({
  activeApp,
  openApp,
  designSubGroup,
  setDesignSubGroup,
  darkShell,
  setDarkShell,
}: {
  activeApp: AppModuleId;
  openApp: (appId: AppModuleId) => void;
  designSubGroup: 'design' | 'arch-eng';
  setDesignSubGroup: React.Dispatch<React.SetStateAction<'design' | 'arch-eng'>>;
  darkShell: boolean;
  setDarkShell: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const [quickOpen, setQuickOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [jobsOpen, setJobsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const { panelOpen, setPanelOpen, telemetry } = useAiWorkspace();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleOpen = (appId: AppModuleId) => {
    openApp(appId);
    setMobileNavOpen(false);
    setSidebarExpanded(false);
  };

  const activeSection: SidebarSection =
    activeApp === 'overview'
      ? 'overview'
      : activeApp === 'code'
        ? 'developers'
        : activeApp === 'vector' || activeApp === 'raster'
          ? 'design'
          : activeApp === 'arch' ||
              activeApp === 'cad' ||
              activeApp === 'struct' ||
              activeApp === 'render'
            ? 'arch-eng'
            : activeApp === 'writer' || activeApp === 'sheets' || activeApp === 'slides'
              ? 'office'
              : 'medical';

  const isOverview = activeApp === 'overview';
  const isDesignArchContext = activeSection === 'design' || activeSection === 'arch-eng';
  const isOfficeContext = activeSection === 'office';
  const activeMeta = APP_MODULES.find((m) => m.id === activeApp);

  const renderWorkbench = () => {
    switch (activeApp) {
      case 'code':
        return <HiCodeProjectWorkspace />;
      case 'vector':
        return <HiVectorProjectWorkspace />;
      case 'raster':
        return <HiRasterProjectWorkspace />;
      case 'arch':
        return <HiArchProjectWorkspace />;
      case 'cad':
        return <HiCadProjectWorkspace />;
      case 'struct':
        return <HiStructProjectWorkspace />;
      case 'render':
        return <HiRenderProjectWorkspace />;
      case 'writer':
        return <HiWriterProjectWorkspace />;
      case 'sheets':
        return <HiSheetsProjectWorkspace />;
      case 'slides':
        return <HiSlidesProjectWorkspace />;
      case 'clinical':
        return <HiClinicalProjectWorkspace />;
      default:
        return <OverviewHub onOpenApp={handleOpen} />;
    }
  };

  const compactRail = !sidebarExpanded;

  const navContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      <nav aria-label="Primary workspaces" className={`space-y-1 ${collapsed ? 'p-1.5' : 'p-2.5'}`}>
        {(
          [
            { id: 'overview', section: 'overview', icon: LayoutGrid, label: 'Showcase', hasSub: false },
            { id: 'code', section: 'developers', icon: Code2, label: 'Developers', hasSub: false },
            { id: 'vector', section: 'design', icon: PenTool, label: 'Design Studio', hasSub: true },
            { id: 'arch', section: 'arch-eng', icon: Building2, label: 'Architects & Eng.', hasSub: true },
            { id: 'sheets', section: 'office', icon: Table2, label: 'Office Suite', hasSub: true },
            { id: 'clinical', section: 'medical', icon: Stethoscope, label: 'Medical (MD)', hasSub: false },
          ] as const
        ).map(({ id, section, icon: Icon, label, hasSub }) => {
          const active = activeSection === section;
          return (
            <button
              key={section}
              type="button"
              title={label}
              onClick={() => handleOpen(id)}
              className={`w-full flex items-center text-[11px] font-bold uppercase tracking-[0.08em] transition-colors whitespace-nowrap cursor-pointer ${
                collapsed ? 'justify-center h-9' : 'justify-between gap-2 px-2.5 py-2'
              } ${
                active
                  ? 'bg-[#0f2c59] text-white dark:bg-[#1d4ed8] dark:text-white'
                  : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c] hover:text-[#081224] dark:hover:text-[#edf2fa]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{label}</span>}
              </span>
              {!collapsed && hasSub && <ChevronRight className="h-3.5 w-3.5 opacity-60 shrink-0" />}
            </button>
          );
        })}
      </nav>

      {!collapsed ? (
        <div className="mt-2 pt-3 border-t border-[#c9d5e6] dark:border-[#1b2a47] px-2.5 flex-1 overflow-y-auto">
          {isDesignArchContext && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#e6edf7] dark:bg-[#0f182b] text-[10px] font-bold uppercase tracking-[0.12em]">
                <button
                  type="button"
                  onClick={() => {
                    setDesignSubGroup('design');
                    handleOpen('vector');
                  }}
                  className={`py-1.5 transition-colors cursor-pointer ${
                    designSubGroup === 'design'
                      ? 'bg-[#0f2c59] text-white dark:bg-[#1d4ed8]'
                      : 'text-[#465a78] dark:text-[#8ea4c6]'
                  }`}
                >
                  Design
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDesignSubGroup('arch-eng');
                    handleOpen('arch');
                  }}
                  className={`py-1.5 transition-colors cursor-pointer ${
                    designSubGroup === 'arch-eng'
                      ? 'bg-[#0f2c59] text-white dark:bg-[#1d4ed8]'
                      : 'text-[#465a78] dark:text-[#8ea4c6]'
                  }`}
                >
                  Arch &amp; Eng
                </button>
              </div>

              {designSubGroup === 'design' ? (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6]">
                    Design Software
                  </div>
                  {(
                    [
                      { id: 'vector', icon: PenTool, name: 'Hi Vector', ref: 'Illustrator' },
                      { id: 'raster', icon: Layers, name: 'Hi Raster', ref: 'Photoshop' },
                    ] as const
                  ).map(({ id, icon: Icon, name, ref }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleOpen(id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        activeApp === id
                          ? 'bg-[#1d4ed8]/15 dark:bg-[#1d4ed8]/25 text-[#0f2c59] dark:text-white font-bold border border-[#1d4ed8]/40 dark:border-[#38bdf8]/40'
                          : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        <span className="block">{name}</span>
                        <span className="block text-[10px] font-normal opacity-75">{ref}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6]">
                    Architects &amp; Engineers
                  </div>
                  {(
                    [
                      { id: 'arch', icon: Building2, name: 'Hi Arch', ref: 'ArchiCAD BIM' },
                      { id: 'cad', icon: Compass, name: 'Hi CAD', ref: 'AutoCAD 2D' },
                      { id: 'struct', icon: Calculator, name: 'Hi Struct', ref: 'MasterSeries' },
                      { id: 'render', icon: Box, name: 'Hi Render', ref: 'Lumion / Blender' },
                    ] as const
                  ).map(({ id, icon: Icon, name, ref }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleOpen(id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        activeApp === id
                          ? 'bg-[#1d4ed8]/15 dark:bg-[#1d4ed8]/25 text-[#0f2c59] dark:text-white font-bold border border-[#1d4ed8]/40 dark:border-[#38bdf8]/40'
                          : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate">{name}</span>
                        <span className="block text-[10px] font-normal opacity-75">{ref}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isOfficeContext && (
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6] mb-1.5">
                Office Applications
              </div>
              {(
                [
                  { id: 'writer', icon: FileText, name: 'Hi Writer', ref: 'Word' },
                  { id: 'sheets', icon: Table2, name: 'Hi Sheets', ref: 'Excel' },
                  { id: 'slides', icon: Presentation, name: 'Hi Slides', ref: 'PowerPoint' },
                ] as const
              ).map(({ id, icon: Icon, name, ref }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleOpen(id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    activeApp === id
                      ? 'bg-[#1d4ed8]/15 dark:bg-[#1d4ed8]/25 text-[#0f2c59] dark:text-white font-bold border border-[#1d4ed8]/40 dark:border-[#38bdf8]/40'
                      : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="block">{name}</span>
                    <span className="block text-[10px] font-normal opacity-75">{ref}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {!isDesignArchContext && !isOfficeContext && (
            <div className="px-2 text-[11px] text-[#465a78] dark:text-[#8ea4c6] leading-relaxed">
              Press <kbd className="font-mono px-1 py-0.5 bg-[#e6edf7] dark:bg-[#0f182b] text-[10px]">Ctrl+K</kbd> to jump between any workbench, tool directory, or file.
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2 pt-2 border-t border-[#c9d5e6] dark:border-[#1b2a47] px-1.5 flex-1 overflow-y-auto space-y-1">
          {isDesignArchContext &&
            (
              [
                { id: 'vector', icon: PenTool, title: 'Hi Vector' },
                { id: 'raster', icon: Layers, title: 'Hi Raster' },
                { id: 'arch', icon: Building2, title: 'Hi Arch' },
                { id: 'cad', icon: Compass, title: 'Hi CAD' },
                { id: 'struct', icon: Calculator, title: 'Hi Struct' },
                { id: 'render', icon: Box, title: 'Hi Render' },
              ] as const
            ).map(({ id, icon: Icon, title }) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => handleOpen(id)}
                className={`w-full h-8 flex items-center justify-center transition-colors cursor-pointer ${
                  activeApp === id
                    ? 'bg-[#1d4ed8]/20 dark:bg-[#1d4ed8]/35 text-[#0f2c59] dark:text-[#38bdf8]'
                    : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          {isOfficeContext &&
            (
              [
                { id: 'writer', icon: FileText, title: 'Hi Writer' },
                { id: 'sheets', icon: Table2, title: 'Hi Sheets' },
                { id: 'slides', icon: Presentation, title: 'Hi Slides' },
              ] as const
            ).map(({ id, icon: Icon, title }) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => handleOpen(id)}
                className={`w-full h-8 flex items-center justify-center transition-colors cursor-pointer ${
                  activeApp === id
                    ? 'bg-[#1d4ed8]/20 dark:bg-[#1d4ed8]/35 text-[#0f2c59] dark:text-[#38bdf8]'
                    : 'text-[#465a78] dark:text-[#8ea4c6] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
        </div>
      )}

      <div
        className={`border-t border-[#c9d5e6] dark:border-[#1b2a47] flex items-center text-[10px] font-bold uppercase tracking-[0.12em] text-[#465a78] dark:text-[#8ea4c6] ${
          collapsed ? 'flex-col gap-1 py-2' : 'justify-between p-2.5'
        }`}
      >
        {!collapsed && <span>Theme</span>}
        <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
          <button
            type="button"
            onClick={() => setDarkShell((d) => !d)}
            aria-label="Toggle shell theme"
            title="Toggle obsidian dark / studio light mode"
            className="p-1.5 hover:bg-[#e6edf7] dark:hover:bg-[#10192c] text-[#081224] dark:text-[#edf2fa] cursor-pointer"
          >
            {darkShell ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setSidebarExpanded((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand navigation rail' : 'Collapse for full workbench width'}
            className="hidden lg:flex p-1.5 hover:bg-[#e6edf7] dark:hover:bg-[#10192c] text-[#081224] dark:text-[#edf2fa] cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--hi-canvas)] text-[var(--hi-text)]">
      {isOverview ? (
        <header className="h-[74px] px-4 lg:px-8 border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f8fafd] dark:bg-[#070b14] grid grid-cols-[1fr_auto_1fr] items-center gap-4 shrink-0 z-30">
          <div className="flex items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-1.5 text-[#081224] dark:text-[#edf2fa] hover:bg-[#e6edf7] dark:hover:bg-[#10192c]"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <nav
              aria-label="Primary suite links"
              className="hidden lg:flex items-center gap-5 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#081224] dark:text-[#edf2fa]"
            >
              {(
                [
                  { label: 'Developers', target: 'code' },
                  { label: 'Design', target: 'vector' },
                  { label: 'Arch & Eng', target: 'arch' },
                  { label: 'Office', target: 'sheets' },
                  { label: 'Medical', target: 'clinical' },
                ] as const
              ).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleOpen(item.target)}
                  className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <button
            type="button"
            onClick={() => handleOpen('overview')}
            aria-label="Human Intelligence home"
            className="focus:outline-none cursor-pointer justify-self-center"
          >
            <HiCenterEmblem />
          </button>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="h-8 px-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0b1324] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] text-[#081224] dark:text-[#edf2fa] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden md:inline font-mono text-[9.5px] text-[#465a78] dark:text-[#8ea4c6] pl-0.5">⌘K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setDarkShell((d) => !d)}
              aria-label="Toggle shell theme"
              title="Toggle obsidian dark / studio light mode"
              className="h-8 w-8 flex items-center justify-center border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0b1324] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] text-[#081224] dark:text-[#edf2fa] cursor-pointer transition-colors"
            >
              {darkShell ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => handleOpen('code')}
              className="hidden sm:inline-flex hi-highlight-cta px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#081224] dark:text-[#edf2fa] cursor-pointer whitespace-nowrap"
            >
              <span>Launch IDE</span>
              <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
            </button>
          </div>
        </header>
      ) : (
        <header className="h-10 px-3 lg:px-4 border-b border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f8fafd] dark:bg-[#070b14] flex items-center justify-between gap-4 shrink-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              aria-label="Toggle navigation sidebar"
              className="lg:hidden p-1.5 hover:bg-[#e6edf7] dark:hover:bg-[#10192c]"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleOpen('overview')}
              aria-label="Human Intelligence home"
              className="focus:outline-none cursor-pointer"
            >
              <HiLogo size="sm" showWordmark />
            </button>
            {activeMeta && (
              <div className="hidden sm:flex items-center gap-2 pl-2.5 ml-1 border-l border-[#c9d5e6] dark:border-[#1b2a47] text-[11px] min-w-0">
                <span className="font-bold uppercase tracking-[0.08em] text-[#081224] dark:text-[#edf2fa] truncate">
                  {activeMeta.name}
                </span>
                <span className="text-[#465a78] dark:text-[#8ea4c6] truncate hidden md:inline">
                  {activeMeta.category}
                </span>
              </div>
            )}
          </div>

          <nav
            aria-label="Top workspace navigation"
            className="hidden md:flex items-center gap-5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#465a78] dark:text-[#8ea4c6]"
          >
            {(
              [
                { label: 'Showcase', target: 'overview', active: false },
                { label: 'Developers', target: 'code', active: activeSection === 'developers' },
                { label: 'Design', target: 'vector', active: activeSection === 'design' },
                { label: 'Arch & Eng', target: 'arch', active: activeSection === 'arch-eng' },
                { label: 'Office', target: 'sheets', active: activeSection === 'office' },
                { label: 'Medical', target: 'clinical', active: activeSection === 'medical' },
              ] as const
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleOpen(item.target)}
                className={`whitespace-nowrap shrink-0 h-10 border-b-2 transition-colors cursor-pointer ${
                  item.active
                    ? 'border-[#1d4ed8] dark:border-[#38bdf8] text-[#081224] dark:text-[#edf2fa]'
                    : 'border-transparent hover:text-[#081224] dark:hover:text-[#edf2fa]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPanelOpen(!panelOpen)}
              className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                panelOpen
                  ? 'bg-[#0f2c59] border-[#1d4ed8] text-white'
                  : 'bg-white dark:bg-[#0b1324] border-[#c9d5e6] dark:border-[#1b2a47] text-[#081224] dark:text-[#edf2fa] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8]'
              }`}
            >
              <MessageSquare className="h-3 w-3 text-[#38bdf8]" />
              <span>Assistant</span>
              <span className="font-mono text-[9.5px] opacity-80 tabular-nums">{telemetry.pendingCount}</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] border border-[#c9d5e6] dark:border-[#1b2a47] bg-white dark:bg-[#0b1324] hover:border-[#1d4ed8] dark:hover:border-[#38bdf8] text-[#081224] dark:text-[#edf2fa] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3 w-3" />
              <span className="hidden sm:inline">Quick Open</span>
              <kbd className="hidden sm:inline font-mono text-[9.5px] text-[#465a78] dark:text-[#8ea4c6] pl-0.5">⌘K</kbd>
            </button>
          </div>
        </header>
      )}

      <div className="flex-1 flex min-h-0 relative">
        {!isOverview && (
          <aside
            className={`hidden lg:block border-r border-[#c9d5e6] dark:border-[#1b2a47] bg-[#f8fafd] dark:bg-[#070b14] shrink-0 transition-[width] duration-150 ${
              compactRail ? 'w-12' : 'w-52'
            }`}
          >
            {navContent(compactRail)}
          </aside>
        )}

        {mobileNavOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-[#020612]/65"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              className={`w-64 h-full bg-[#f8fafd] dark:bg-[#070b14] border-r border-[#c9d5e6] dark:border-[#1b2a47] ${
                isOverview ? 'pt-[74px]' : 'pt-10'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {navContent(false)}
            </aside>
          </div>
        )}

        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <ProjectBar
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenJobs={() => setJobsOpen(true)}
          />
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{renderWorkbench()}</div>
        </main>
      </div>

      {/* Hovering AI Assistant + Settings Drawer available across EVERY workspace */}
      <FloatingAiPanel />

      {/* Adaptive JARVIS predictive guide lines & ghost review strip (active workbenches only) */}
      {!isOverview && <JarvisHudOverlay />}

      <QuickOpenModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onOpenApp={handleOpen}
      />

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <JobsPanel open={jobsOpen} onClose={() => setJobsOpen(false)} />
    </div>
  );
}

export default function App() {
  const [activeApp, setActiveApp] = useState<AppModuleId>('overview');
  const [designSubGroup, setDesignSubGroup] = useState<'design' | 'arch-eng'>('design');
  // Default to obsidian black + navy blue dark mode; toggle switches cleanly to crisp studio white + same navy blue
  const [darkShell, setDarkShell] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkShell);
  }, [darkShell]);

  const openApp = (appId: AppModuleId) => {
    setActiveApp(appId);
    if (appId === 'vector' || appId === 'raster') setDesignSubGroup('design');
    if (appId === 'arch' || appId === 'cad' || appId === 'struct' || appId === 'render') {
      setDesignSubGroup('arch-eng');
    }
  };

  return (
    <ProjectProvider>
      <AiWorkspaceProvider activeApp={activeApp}>
        <AppShell
          activeApp={activeApp}
          openApp={openApp}
          designSubGroup={designSubGroup}
          setDesignSubGroup={setDesignSubGroup}
          darkShell={darkShell}
          setDarkShell={setDarkShell}
        />
      </AiWorkspaceProvider>
    </ProjectProvider>
  );
}
