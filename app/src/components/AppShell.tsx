import { useEffect } from 'react';
import { useApp } from '../lib/context';
import { THEMES, WORKSPACES, type ThemeId, type WorkspaceId } from '../lib/types';
import { Icon, WORKSPACE_ICONS } from './Icon';
import { CommandPalette, EnginePanel, HelpPanel, Notifications, SettingsPanel } from './Overlays';
import Home from '../workspaces/Home';
import Office from '../workspaces/Office';
import Code from '../workspaces/Code';
import Design from '../workspaces/Design';
import Architecture from '../workspaces/Architecture';
import Research from '../workspaces/Research';
import Clinical from '../workspaces/Clinical';
import Infrastructure from '../workspaces/Infrastructure';

const RAIL_LABELS: Record<string, string> = {
  home: 'Start',
  office: 'Office',
  code: 'Code',
  design: 'Design',
  'architecture-drawing': 'Arch',
  research: 'Research',
  clinical: 'Clinical',
  'shared-infrastructure': 'Infra',
};

export function AppShell() {
  const {
    workspace,
    prefs,
    setWorkspace,
    setTheme,
    openOverlay,
    overlay,
    engines,
    versionInfo,
    paths,
  } = useApp();
  const current = WORKSPACES.find((item) => item.id === workspace) || null;
  const availableEngines = engines.filter((engine) => engine.available).length;
  const themeLabel = THEMES.find((theme) => theme.id === prefs.theme)?.label || '';

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openOverlay('palette');
      } else if (event.key === 'F1') {
        event.preventDefault();
        openOverlay('help');
      } else if (event.key === 'Escape' && overlay) {
        openOverlay(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openOverlay, overlay]);

  const cycleTheme = () => {
    const order: ThemeId[] = ['morning', 'afternoon', 'evening', 'night'];
    const next = order[(order.indexOf(prefs.theme) + 1) % order.length];
    setTheme(next);
  };

  return (
    <div className="app-shell">
      <nav className="rail" aria-label="Workspaces">
        <button className="rail-logo" onClick={() => setWorkspace('home')} title="HI Home">
          HI
        </button>
        <div className="rail-nav">
          {(['home', ...WORKSPACES.map((item) => item.id)] as WorkspaceId[]).map((id) => (
            <button
              key={id}
              className={`rail-item ${workspace === id ? 'active' : ''}`}
              onClick={() => setWorkspace(id)}
              title={id === 'home' ? 'Home overview' : `${WORKSPACES.find((item) => item.id === id)?.name} — ${WORKSPACES.find((item) => item.id === id)?.tagline}`}
            >
              <Icon name={WORKSPACE_ICONS[id]} size={19} />
              <span className="rail-label">{RAIL_LABELS[id]}</span>
            </button>
          ))}
        </div>
        <div className="rail-bottom">
          <button className="rail-item small" onClick={() => openOverlay('help')} title="Help (F1)">
            <Icon name="help" size={18} />
          </button>
          <button className="rail-item small" onClick={() => openOverlay('settings')} title="Settings">
            <Icon name="settings" size={18} />
          </button>
        </div>
      </nav>

      <div className="app-body">
        <header className="topbar">
          <div className="topbar-title">
            <span className="eyebrow">{current ? current.name : 'Home'}</span>
            <strong className="serif">{current ? current.name : 'HI'}</strong>
            <span className="topbar-tagline">{current ? current.tagline : 'Unified professional workspace'}</span>
          </div>
          <button className="search-trigger" onClick={() => openOverlay('palette')}>
            <Icon name="search" size={15} />
            <span>Search files or run a command</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="topbar-actions">
            <button className="icon-btn" title={`Theme: ${themeLabel}. Click for the next appearance.`} onClick={cycleTheme}>
              <Icon name="sun" size={17} />
            </button>
            <button className="topbar-pill" onClick={() => openOverlay('engines')} title="Engine readiness">
              <span className={`engine-dot ${availableEngines > 0 ? 'ok' : ''}`} />
              <Icon name="cpu" size={15} />
              <span>Engines {engines.length ? `${availableEngines}/${engines.length}` : ''}</span>
            </button>
            <button className="icon-btn" title="Help (F1)" onClick={() => openOverlay('help')}>
              <Icon name="help" size={17} />
            </button>
            <button className="icon-btn" title="Settings" onClick={() => openOverlay('settings')}>
              <Icon name="settings" size={17} />
            </button>
          </div>
        </header>

        <main className="app-main">
          {workspace === 'home' && <Home />}
          {workspace === 'office' && <Office />}
          {workspace === 'code' && <Code />}
          {workspace === 'design' && <Design />}
          {workspace === 'architecture-drawing' && <Architecture />}
          {workspace === 'research' && <Research />}
          {workspace === 'clinical' && <Clinical />}
          {workspace === 'shared-infrastructure' && <Infrastructure />}
        </main>

        {prefs.showStatusBar && (
          <footer className="statusbar">
            <span className="status-mode">
              <span className={`mode-dot ${paths?.desktop ? 'desktop' : ''}`} />
              {paths?.desktop ? 'Desktop app' : 'Browser preview'}
            </span>
            <span className="status-path" title={paths?.dataDir || ''}>
              {current ? current.name : 'Home'} workspace
            </span>
            <span className="status-spacer" />
            <span>{engines.length ? `${availableEngines}/${engines.length} engines ready` : 'Checking engines…'}</span>
            <span>Theme: {themeLabel}</span>
            <span title={versionInfo ? `Contracts ${versionInfo.contractsVersion} · ${versionInfo.platform}` : undefined}>
              HI {versionInfo?.appVersion || '—'}
            </span>
          </footer>
        )}
      </div>

      <Notifications />
      {overlay === 'palette' && <CommandPalette />}
      {overlay === 'help' && <HelpPanel />}
      {overlay === 'settings' && <SettingsPanel />}
      {overlay === 'engines' && <EnginePanel />}
    </div>
  );
}
