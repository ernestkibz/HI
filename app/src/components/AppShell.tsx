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
import { ServicesPanel } from './ServicesPanel';

const THEME_ORDER: ThemeId[] = ['obsidian', 'morning', 'afternoon', 'evening', 'night'];

const NAV_LABELS: Record<string, string> = {
  home: 'Home',
  office: 'Office',
  code: 'Code',
  design: 'Design',
  'architecture-drawing': 'Architecture',
  research: 'Research',
  clinical: 'Clinical',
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
  const navIds: WorkspaceId[] = ['home', ...WORKSPACES.map((item) => item.id)];

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openOverlay('palette');
      } else if (event.altKey && /^[0-7]$/.test(event.key)) {
        const workspaceIds: WorkspaceId[] = ['home', ...WORKSPACES.map((item) => item.id)];
        const target = workspaceIds[Number(event.key)];
        if (target) {
          event.preventDefault();
          setWorkspace(target);
        }
      } else if (event.key === 'F1') {
        event.preventDefault();
        openOverlay('help');
      } else if (event.key === 'Escape' && overlay) {
        openOverlay(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openOverlay, overlay, setWorkspace]);

  const cycleTheme = () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(prefs.theme) + 1) % THEME_ORDER.length];
    setTheme(next);
  };

  return (
    <div className="app-shell">
      <header className="hi-topbar">
        <button
          type="button"
          className="hi-brand"
          onClick={() => setWorkspace('home')}
          aria-label="Human Intelligence (HI) — go to Home"
          title="Human Intelligence (HI) — Home"
        >
          <span className="hi-brand-mark" aria-hidden="true">
            HI
          </span>
          <span className="hi-brand-word">
            Human Intelligence <span className="hi-brand-paren">(HI)</span>
          </span>
        </button>

        <nav className="hi-nav" aria-label="Primary navigation">
          {navIds.map((id, index) => {
            const definition = WORKSPACES.find((item) => item.id === id);
            return (
              <button
                key={id}
                type="button"
                className={`hi-nav-item ${workspace === id ? 'active' : ''}`}
                onClick={() => setWorkspace(id)}
                aria-current={workspace === id ? 'page' : undefined}
                title={`${definition ? `${definition.name} — ${definition.tagline}` : 'Home overview'} (Alt+${index})`}
              >
                <Icon name={WORKSPACE_ICONS[id]} size={15} />
                <span className="hi-nav-label">{NAV_LABELS[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="hi-topbar-actions">
          <button
            type="button"
            className="hi-search"
            onClick={() => openOverlay('palette')}
            aria-label="Search files or run a command (Ctrl K)"
            title="Search files or run a command"
          >
            <Icon name="search" size={15} />
            <span className="hi-search-label">Search or run a command</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            type="button"
            className="topbar-pill hi-engines"
            onClick={() => openOverlay('engines')}
            title="Engine readiness"
            aria-label={`Engine readiness: ${engines.length ? `${availableEngines} of ${engines.length} ready` : 'checking'}`}
          >
            <span className={`engine-dot ${availableEngines > 0 ? 'ok' : ''}`} />
            <Icon name="cpu" size={15} />
            <span className="hi-engines-label">
              {engines.length ? `${availableEngines}/${engines.length}` : 'Engines'}
            </span>
          </button>
          <button
            type="button"
            className="icon-btn"
            title={`Theme: ${themeLabel}. Click for the next appearance.`}
            aria-label={`Theme: ${themeLabel}. Switch to the next theme.`}
            onClick={cycleTheme}
          >
            <Icon name="sun" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn hi-services"
            title="Shared services — platform administration"
            aria-label="Shared services and administration"
            onClick={() => openOverlay('services')}
          >
            <Icon name="infra" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Help (F1)"
            aria-label="Help (F1)"
            onClick={() => openOverlay('help')}
          >
            <Icon name="help" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Settings"
            aria-label="Settings"
            onClick={() => openOverlay('settings')}
          >
            <Icon name="settings" size={17} />
          </button>
        </div>
      </header>

      <div className="app-body">
        <main className="app-main">
          {workspace === 'home' && <Home />}
          {workspace === 'office' && <Office />}
          {workspace === 'code' && <Code />}
          {workspace === 'design' && <Design />}
          {workspace === 'architecture-drawing' && <Architecture />}
          {workspace === 'research' && <Research />}
          {workspace === 'clinical' && <Clinical />}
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
      {overlay === 'services' && <ServicesPanel />}
    </div>
  );
}
