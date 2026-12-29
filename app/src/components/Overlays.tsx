import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp, type SearchHit } from '../lib/context';
import { HELP_TOPICS, SHORTCUTS } from '../lib/help';
import {
  CAPABILITY_ENVIRONMENT_LABELS,
  CAPABILITY_STATUS_LABELS,
  CAPABILITY_STATUS_ORDER,
} from '../lib/capabilityRegistry';
import { THEMES, WORKSPACES, type CapabilityStatus, type ThemeId, type WorkspaceId } from '../lib/types';
import { Icon, WORKSPACE_ICONS, type IconName } from './Icon';
import { StatusPill } from './Common';

export function Modal({
  children,
  onClose,
  wide,
  className = '',
}: {
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  className?: string;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

/* ----------------------------- Notifications ------------------------- */

export function Notifications() {
  const { notifications, dismissNotification } = useApp();
  if (!notifications.length) return null;
  return (
    <div className="toast-stack">
      {notifications.map((item) => (
        <div key={item.id} className={`toast ${item.kind}`}>
          <span className="toast-icon">
            <Icon name={item.kind === 'error' ? 'help' : item.kind === 'success' ? 'check' : 'bell'} size={15} />
          </span>
          <div className="toast-body">
            <strong>{item.title}</strong>
            {item.message && <span>{item.message}</span>}
          </div>
          <button className="icon-btn tiny" onClick={() => dismissNotification(item.id)} title="Dismiss">
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------- Command palette ------------------------- */

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: IconName;
  run: () => void;
}

export function CommandPalette() {
  const { workspace, setWorkspace, setTheme, prefs, openOverlay, openFile, searchWorkspace } = useApp();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const wsName = WORKSPACES.find((item) => item.id === workspace)?.name || '';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commands = useMemo<CommandItem[]>(() => {
    const close = () => openOverlay(null);
    const items: CommandItem[] = [];
    items.push({
      id: 'go-home',
      group: 'Navigate',
      label: 'Go to Home overview',
      icon: 'home',
      run: () => {
        setWorkspace('home');
        close();
      },
    });
    for (const ws of WORKSPACES) {
      items.push({
        id: `go-${ws.id}`,
        group: 'Navigate',
        label: `Go to ${ws.name}`,
        hint: ws.tagline,
        icon: WORKSPACE_ICONS[ws.id],
        run: () => {
          setWorkspace(ws.id);
          close();
        },
      });
    }
    const toolShortcuts: { ws: WorkspaceId; tool: string; label: string; icon: IconName }[] = [
      { ws: 'office', tool: 'documents', label: 'Office · Documents', icon: 'file' },
      { ws: 'office', tool: 'sheets', label: 'Office · Sheets', icon: 'table' },
      { ws: 'office', tool: 'slides', label: 'Office · Presentations', icon: 'slides' },
      { ws: 'office', tool: 'data', label: 'Office · Data', icon: 'database' },
      { ws: 'office', tool: 'pdf', label: 'Office · PDF reader', icon: 'pdf' },
      { ws: 'office', tool: 'diagrams', label: 'Office · Diagrams', icon: 'diagram' },
      { ws: 'research', tool: 'references', label: 'Research · References', icon: 'book' },
      { ws: 'research', tool: 'pdf', label: 'Research · PDF and annotations', icon: 'pdf' },
      { ws: 'research', tool: 'writing', label: 'Research · Writing', icon: 'edit' },
    ];
    for (const tool of toolShortcuts) {
      items.push({
        id: `tool-${tool.ws}-${tool.tool}`,
        group: 'Tools',
        label: tool.label,
        icon: tool.icon,
        run: () => {
          openFile(tool.ws, undefined, tool.tool);
          close();
        },
      });
    }
    for (const theme of THEMES) {
      items.push({
        id: `theme-${theme.id}`,
        group: 'Appearance',
        label: `Theme: ${theme.label}`,
        hint: `${theme.hint}${prefs.theme === theme.id ? ' · current' : ''}`,
        icon: 'sun',
        run: () => {
          setTheme(theme.id as ThemeId);
          close();
        },
      });
    }
    items.push(
      { id: 'panel-engines', group: 'Panels', label: 'Open Engine readiness', icon: 'cpu', run: () => openOverlay('engines') },
      { id: 'panel-help', group: 'Panels', label: 'Open Help', hint: 'F1', icon: 'help', run: () => openOverlay('help') },
      { id: 'panel-settings', group: 'Panels', label: 'Open Settings and appearance', icon: 'settings', run: () => openOverlay('settings') },
      {
        id: 'panel-reset-layout',
        group: 'Panels',
        label: 'Reset workspace panel layout',
        hint: 'Restores every default panel width',
        icon: 'refresh',
        run: () => {
          try {
            const keys: string[] = [];
            for (let index = 0; index < window.localStorage.length; index += 1) {
              const key = window.localStorage.key(index);
              if (key && key.startsWith('hi.workbench.v1.')) keys.push(key);
            }
            keys.forEach((key) => window.localStorage.removeItem(key));
          } catch {
            /* storage unavailable — nothing to reset */
          }
          window.location.reload();
        },
      },
    );
    return items;
  }, [openFile, openOverlay, prefs.theme, setTheme, setWorkspace]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || workspace === 'home') {
      setHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await searchWorkspace(workspace, q);
        if (!cancelled) setHits(result);
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, workspace, searchWorkspace]);

  useEffect(() => {
    setIndex(0);
  }, [query, hits.length]);

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q) || (item.hint || '').toLowerCase().includes(q),
    );
  }, [commands, query]);

  const combined = useMemo<CommandItem[]>(() => {
    const fileItems: CommandItem[] = hits.map((hit) => ({
      id: `file-${hit.path}-${hit.line}`,
      group: `Files in ${wsName}`,
      label: `${hit.name} · line ${hit.line}`,
      hint: hit.snippet,
      icon: 'file',
      run: () => {
        openFile(workspace, hit.path);
      },
    }));
    return [...filteredCommands, ...fileItems].slice(0, 40);
  }, [filteredCommands, hits, openFile, workspace, wsName]);

  const runItem = (item: CommandItem) => {
    item.run();
  };

  return (
    <Modal onClose={() => openOverlay(null)} className="palette-modal">
      <div className="palette-input-row">
        <Icon name="search" size={18} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={workspace === 'home' ? 'Search workspaces, themes and commands…' : `Search files in ${wsName} or run a command…`}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIndex((current) => Math.min(combined.length - 1, current + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setIndex((current) => Math.max(0, current - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              const item = combined[Math.min(index, combined.length - 1)];
              if (item) runItem(item);
            } else if (event.key === 'Escape') {
              openOverlay(null);
            }
          }}
        />
        {searching && <span className="spinner small" />}
      </div>
      <div className="palette-results">
        {combined.length === 0 && (
          <div className="palette-empty">
            {query.trim().length >= 2 && workspace === 'home'
              ? 'Open a workspace first to search its files.'
              : 'No commands or files match this text.'}
          </div>
        )}
        {combined.map((item, itemIndex) => {
          const showHeader = itemIndex === 0 || combined[itemIndex - 1].group !== item.group;
          return (
            <div key={item.id}>
              {showHeader && <div className="palette-group">{item.group}</div>}
              <button
                className={`palette-item ${itemIndex === index ? 'active' : ''}`}
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={() => runItem(item)}
              >
                <span className="palette-icon">
                  <Icon name={item.icon} size={15} />
                </span>
                <span className="palette-label">{item.label}</span>
                {item.hint && <span className="palette-hint">{item.hint}</span>}
              </button>
            </div>
          );
        })}
      </div>
      <div className="palette-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
        <span><kbd>Enter</kbd> open</span>
        <span><kbd>Esc</kbd> close</span>
        <span className="palette-scope">{workspace === 'home' ? 'Home' : `Searching ${wsName}`}</span>
      </div>
    </Modal>
  );
}

/* -------------------------------- Help ------------------------------- */

export function HelpPanel() {
  const { workspace, openOverlay } = useApp();
  const initial = workspace === 'home' ? 'overview' : workspace;
  const [topic, setTopic] = useState(initial);
  const topics = ['overview', ...WORKSPACES.map((ws) => ws.id)];
  const content = HELP_TOPICS[topic] || HELP_TOPICS.overview;

  return (
    <Modal onClose={() => openOverlay(null)} wide className="help-modal">
      <div className="help-layout">
        <nav className="help-nav">
          <div className="eyebrow">HI Help</div>
          {topics.map((id) => (
            <button
              key={id}
              className={`help-nav-item ${topic === id ? 'active' : ''}`}
              onClick={() => setTopic(id)}
            >
              <Icon name={id === 'overview' ? 'home' : WORKSPACE_ICONS[id]} size={15} />
              {id === 'overview' ? 'Overview and shortcuts' : WORKSPACES.find((ws) => ws.id === id)?.name}
            </button>
          ))}
        </nav>
        <div className="help-content">
          <div className="pane-heading">
            <h2 className="serif">{content.title}</h2>
            <button className="icon-btn" onClick={() => openOverlay(null)} title="Close help">
              <Icon name="close" size={16} />
            </button>
          </div>
          <p className="lead">{content.intro}</p>
          <h3>How to use it</h3>
          <ul className="help-steps">
            {content.steps.map((step, stepIndex) => (
              <li key={stepIndex}>{step}</li>
            ))}
          </ul>
          <h3>Current limits and next work</h3>
          <ul className="help-limits">
            {content.limits.map((limit, limitIndex) => (
              <li key={limitIndex}>{limit}</li>
            ))}
          </ul>
          {topic === 'overview' && (
            <>
              <h3>Keyboard shortcuts</h3>
              <table className="data-table shortcuts-table">
                <tbody>
                  {SHORTCUTS.map((item) => (
                    <tr key={item.keys}>
                      <td><kbd>{item.keys}</kbd></td>
                      <td>{item.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------ Settings ----------------------------- */

const THEME_SWATCHES: Record<ThemeId, string[]> = {
  obsidian: ['#000000', '#4a5680', '#94a4ce'],
  morning: ['#fbf8f2', '#9a6b2f', '#2a251e'],
  afternoon: ['#f5ebd8', '#b0722a', '#3a2c1c'],
  evening: ['#2b2420', '#d28b5e', '#f0e3d2'],
  night: ['#15181d', '#8fb0d8', '#e6e3dc'],
};

export function SettingsPanel() {
  const { prefs, updatePrefs, setTheme, openOverlay, paths, notify, versionInfo } = useApp();
  return (
    <Modal onClose={() => openOverlay(null)} className="settings-modal">
      <div className="pane-heading">
        <div>
          <div className="eyebrow">Preferences</div>
          <h2 className="serif">Settings</h2>
        </div>
        <button className="icon-btn" onClick={() => openOverlay(null)} title="Close settings">
          <Icon name="close" size={16} />
        </button>
      </div>

      <section className="settings-section">
        <h3>Appearance</h3>
        <p className="muted">Use one visual system across all six workspaces. HI Folio keeps a white-to-cream paper foundation through the day, and Obsidian for the reference dark desk.</p>
        <div className="theme-grid">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              className={`theme-card ${prefs.theme === theme.id ? 'active' : ''}`}
              onClick={() => setTheme(theme.id)}
            >
              <div className="theme-swatches">
                {THEME_SWATCHES[theme.id].map((color) => (
                  <span key={color} style={{ background: color }} />
                ))}
              </div>
              <strong>{theme.label}</strong>
              <span className="muted small-text">{theme.hint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <h3>Editor and layout</h3>
        <div className="setting-row">
          <div>
            <strong>Editor font size</strong>
            <span className="muted small-text">Applies to the Code editor.</span>
          </div>
          <div className="font-size-control">
            <input
              type="range"
              min={12}
              max={20}
              value={prefs.fontSize}
              onChange={(event) => updatePrefs({ fontSize: Number(event.target.value) })}
            />
            <span>{prefs.fontSize}px</span>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Show status bar</strong>
            <span className="muted small-text">Shows workspace mode, engine readiness and version at the bottom.</span>
          </div>
          <button
            className={`switch ${prefs.showStatusBar ? 'on' : ''}`}
            role="switch"
            aria-checked={prefs.showStatusBar}
            onClick={() => updatePrefs({ showStatusBar: !prefs.showStatusBar })}
          >
            <span />
          </button>
        </div>
      </section>

      <section className="settings-section">
        <h3>Local data</h3>
        <dl className="meta-list inline">
          <div>
            <dt>Mode</dt>
            <dd>{paths?.desktop ? 'Desktop app' : 'Browser preview'}</dd>
          </div>
          <div>
            <dt>Workspace folder</dt>
            <dd className="break-all">{paths?.dataDir || '—'}</dd>
          </div>
          <div>
            <dt>HI repository</dt>
            <dd className="break-all">{paths?.repoRoot || '—'}</dd>
          </div>
          <div>
            <dt>HI version</dt>
            <dd>{versionInfo ? `${versionInfo.appVersion} · contracts ${versionInfo.contractsVersion}` : '—'}</dd>
          </div>
          <div>
            <dt>Capability registry</dt>
            <dd>
              {versionInfo
                ? `${versionInfo.capabilities.counts.total} IDs · ${versionInfo.capabilities.counts.partial} partial · ${versionInfo.capabilities.counts.unavailable} unavailable`
                : '—'}
            </dd>
          </div>
        </dl>
        <button
          className="btn ghost small"
          onClick={() => {
            updatePrefs({ trainingNoticeAccepted: false });
            notify('info', 'Clinical notice reset', 'The synthetic-data notice will show again in Clinical.');
          }}
        >
          Show the Clinical training notice again
        </button>
      </section>

      <div className="modal-actions">
        <button className="btn primary" onClick={() => openOverlay(null)}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/* --------------------------- Engine readiness ------------------------ */

export function EnginePanel() {
  const { engines, enginesLoading, versionInfo, refreshEngines, openOverlay, paths } = useApp();
  const [capStatus, setCapStatus] = useState<'all' | CapabilityStatus>('all');
  const [capEnv, setCapEnv] = useState('all');
  const groups = useMemo(() => {
    const map = new Map<string, typeof engines>();
    for (const engine of engines) {
      const list = map.get(engine.workspace) || [];
      list.push(engine);
      map.set(engine.workspace, list);
    }
    return map;
  }, [engines]);
  const available = engines.filter((engine) => engine.available).length;
  const manifest = versionInfo?.capabilities ?? null;
  const environments = useMemo(() => {
    if (!manifest) return [] as string[];
    return Array.from(new Set(manifest.capabilities.map((entry) => entry.environment)));
  }, [manifest]);
  const filteredCapabilities = useMemo(() => {
    if (!manifest) return [];
    return manifest.capabilities.filter(
      (entry) =>
        (capStatus === 'all' || entry.status === capStatus) &&
        (capEnv === 'all' || entry.environment === capEnv),
    );
  }, [manifest, capStatus, capEnv]);

  return (
    <Modal onClose={() => openOverlay(null)} wide className="engines-modal">
      <div className="pane-heading">
        <div>
          <div className="eyebrow">System</div>
          <h2 className="serif">Engine readiness</h2>
          <p className="muted small-text">
            {enginesLoading ? 'Checking installed engines…' : `${available} of ${engines.length} engines are ready on this device.`}
          </p>
        </div>
        <div className="toolbar-group">
          <button className="btn ghost small" onClick={refreshEngines} disabled={enginesLoading}>
            <Icon name="refresh" size={13} /> Re-check
          </button>
          <button className="icon-btn" onClick={() => openOverlay(null)} title="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>
      <div className="engines-body">
        {WORKSPACES.map((ws) => {
          const list = groups.get(ws.id);
          if (!list || !list.length) return null;
          return (
            <section key={ws.id} className="engine-group">
              <div className="eyebrow">
                <Icon name={WORKSPACE_ICONS[ws.id]} size={13} /> {ws.name}
              </div>
              <div className="engine-table">
                {list.map((engine) => (
                  <div className="engine-row" key={engine.id}>
                    <div className="engine-main">
                      <strong>{engine.name}</strong>
                      <span className="engine-project">{engine.project}</span>
                      <span className="engine-detail">{engine.detail}</span>
                      {engine.capabilities.length > 0 && (
                        <span className="engine-capabilities">
                          Capabilities: {engine.capabilities.map((capability) => capability.replaceAll('-', ' ')).join(' · ')}
                        </span>
                      )}
                      <span className="engine-capabilities">
                        {engine.versionState === 'reported'
                          ? `Version ${engine.version}`
                          : engine.versionState === 'bundled'
                            ? 'Bundled with HI'
                            : 'Version not reported'}
                      </span>
                      {engine.available && engine.command && engine.command !== 'bundled' && (
                        <span className="engine-path" title={engine.command}>{engine.command}</span>
                      )}
                    </div>
                    <StatusPill ok={engine.readiness === 'ready'} label={engine.readiness === 'ready' ? 'Ready' : 'Not detected'} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {!enginesLoading && engines.length === 0 && (
          <div className="palette-empty">No engine status is available. Open this in the desktop app to check local engines.</div>
        )}
        <section className="engine-group capability-registry" aria-label="Capability registry">
          <div className="eyebrow">
            <Icon name="cpu" size={13} /> Capability registry
          </div>
          {versionInfo && manifest ? (
            <>
              <p className="muted small-text capability-meta">
                {versionInfo.product} {versionInfo.appVersion} · contracts {versionInfo.contractsVersion} ·{' '}
                {versionInfo.platform} · {manifest.counts.total} inventory IDs from {manifest.source}
              </p>
              <div className="capability-summary" role="group" aria-label="Filter by capability status">
                <button
                  type="button"
                  className={`capability-chip ${capStatus === 'all' ? 'active' : ''}`}
                  onClick={() => setCapStatus('all')}
                >
                  All {manifest.counts.total}
                </button>
                {CAPABILITY_STATUS_ORDER.map((status) => (
                  <button
                    type="button"
                    key={status}
                    className={`capability-chip ${status} ${capStatus === status ? 'active' : ''}`}
                    onClick={() => setCapStatus(status)}
                  >
                    {CAPABILITY_STATUS_LABELS[status]} {manifest.counts[status]}
                  </button>
                ))}
              </div>
              <div className="capability-filters">
                <label>
                  Environment
                  <select value={capEnv} onChange={(event) => setCapEnv(event.target.value)}>
                    <option value="all">All environments</option>
                    {environments.map((environment) => (
                      <option key={environment} value={environment}>
                        {CAPABILITY_ENVIRONMENT_LABELS[environment] || environment}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="muted small-text">
                  Showing {filteredCapabilities.length} of {manifest.counts.total} capabilities. Status is recorded honestly;
                  nothing is marked implemented without a verified Windows desktop workflow.
                </span>
              </div>
              <div className="capability-list">
                {filteredCapabilities.map((entry) => (
                  <div className="capability-row" key={entry.id}>
                    <div className="capability-main">
                      <strong>
                        {entry.id} · {entry.title}
                      </strong>
                      <span className="engine-detail">{entry.evidence}</span>
                    </div>
                    <span className={`capability-status ${entry.status}`}>
                      {CAPABILITY_STATUS_LABELS[entry.status]}
                    </span>
                  </div>
                ))}
                {filteredCapabilities.length === 0 && (
                  <div className="palette-empty">No capability matches these filters.</div>
                )}
              </div>
            </>
          ) : (
            <div className="palette-empty">Version and capability information is not available from the native layer.</div>
          )}
        </section>
      </div>
      <div className="palette-footer">
        <span>Engines marked Not detected stay unavailable in tools. HI never fakes an engine result.</span>
        <span className="palette-scope">{paths?.desktop ? 'Desktop app' : 'Browser preview'}</span>
      </div>
    </Modal>
  );
}
