import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { THEMES, WORKSPACES, type WorkspaceId } from '../lib/types';
import { Icon } from '../components/Icon';
import { WorkspaceAtlas, WorkspaceInspector } from '../components/WorkspaceAtlas';

type InspectFileCount = number | 'loading' | 'unavailable';

export default function Home() {
  const {
    setWorkspace,
    recent,
    openFile,
    engines,
    enginesLoading,
    paths,
    openOverlay,
    prefs,
    filesByWorkspace,
    refreshWorkspaceFiles,
  } = useApp();

  const available = engines.filter((engine) => engine.available).length;
  const themeLabel = THEMES.find((theme) => theme.id === prefs.theme)?.label || '';
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [inspectingId, setInspectingId] = useState<WorkspaceId | null>(null);
  const [inspectCount, setInspectCount] = useState<InspectFileCount>('loading');

  const inspecting = useMemo(
    () => WORKSPACES.find((item) => item.id === inspectingId) || null,
    [inspectingId],
  );

  useEffect(() => {
    if (!inspectingId) return;
    const loaded = filesByWorkspace[inspectingId];
    if (loaded) {
      setInspectCount(loaded.length);
      return;
    }
    let cancelled = false;
    setInspectCount('loading');
    refreshWorkspaceFiles(inspectingId)
      .then((files) => {
        if (!cancelled) setInspectCount(files.length);
      })
      .catch(() => {
        if (!cancelled) setInspectCount('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [inspectingId, filesByWorkspace, refreshWorkspaceFiles]);

  const toggleFlip = useCallback((id: WorkspaceId) => {
    setFlipped((current) => ({ ...current, [id]: !current[id] }));
  }, []);

  const enterWorkspace = useCallback(
    (id: WorkspaceId) => {
      setInspectingId(null);
      setWorkspace(id);
    },
    [setWorkspace],
  );

  const closeInspector = useCallback(() => setInspectingId(null), []);

  const navigateInspector = useCallback((direction: -1 | 1) => {
    setInspectingId((current) => {
      if (!current) return current;
      const index = WORKSPACES.findIndex((item) => item.id === current);
      const next = (index + direction + WORKSPACES.length) % WORKSPACES.length;
      return WORKSPACES[next].id;
    });
  }, []);

  const resume = recent[0] || null;

  return (
    <div className="hi-home">
      <section className="hi-hero">
        <div className="hi-hero-copy">
          <div className="hi-kicker">Human Intelligence · Local workspace</div>
          <h1 className="hi-hero-title">
            Six professions.
            <br />
            One drafting table.
          </h1>
          <p className="hi-hero-copytext">
            HI brings writing, code, design, drawing, research and clinical training into one local-first
            workspace, with shared services as a platform layer. One file model, one appearance system, one
            place to begin.
          </p>
          <div className="hi-hero-actions">
            <button type="button" className="hi-btn hi-btn--primary" onClick={() => openOverlay('palette')}>
              <Icon name="search" size={15} />
              Search or run a command
              <kbd>Ctrl K</kbd>
            </button>
            {resume && (
              <button
                type="button"
                className="hi-btn hi-btn--ghost"
                onClick={() => openFile(resume.workspace, resume.path)}
                title={`Resume ${resume.name}`}
              >
                <Icon name="history" size={15} />
                Resume <strong>{resume.name}</strong>
              </button>
            )}
          </div>
        </div>

        <div className="hi-hero-stats" aria-label="Workspace summary">
          <div className="hi-stat">
            <span className="hi-stat-value">{WORKSPACES.length}</span>
            <span className="hi-stat-label">unified workspaces</span>
          </div>
          <div className="hi-stat">
            <span className="hi-stat-value">{recent.length}</span>
            <span className="hi-stat-label">files in recent work</span>
          </div>
          <div className="hi-stat">
            <span className="hi-stat-value">
              {enginesLoading ? '—' : engines.length ? `${available}/${engines.length}` : '—'}
            </span>
            <span className="hi-stat-label">
              {enginesLoading ? 'checking engines' : 'engines ready on this device'}
            </span>
          </div>
        </div>
      </section>

      <section className="hi-section" aria-labelledby="hi-atlas-heading">
        <div className="hi-section-head">
          <div>
            <div className="hi-kicker">Workspace atlas</div>
            <h2 id="hi-atlas-heading" className="hi-section-title">
              Choose a discipline
            </h2>
          </div>
          <div className="hi-section-tools">
            <button
              type="button"
              className="hi-btn hi-btn--ghost hi-btn--small"
              onClick={() => setFlipped({})}
              disabled={!Object.values(flipped).some(Boolean)}
            >
              Show fronts
            </button>
            <span className="hi-section-note">Flip a card to read its description</span>
          </div>
        </div>
        <WorkspaceAtlas
          workspaces={WORKSPACES}
          flipped={flipped}
          onFlip={toggleFlip}
          onEnter={enterWorkspace}
          onInspect={setInspectingId}
        />
      </section>

      <section className="hi-lower">
        <section className="hi-panel hi-recent" aria-labelledby="hi-recent-heading">
          <div className="hi-panel-head">
            <div>
              <div className="hi-kicker">Index</div>
              <h2 id="hi-recent-heading" className="hi-panel-title">
                Recent work
              </h2>
            </div>
            <span className="hi-panel-note">
              {recent.length} {recent.length === 1 ? 'file' : 'files'}
            </span>
          </div>
          {recent.length === 0 ? (
            <div className="hi-empty">
              <Icon name="folder-open" size={20} />
              <strong>Nothing opened yet</strong>
              <p>Files you open in any workspace appear here, ready to resume. Start with Office or use search.</p>
              <button type="button" className="hi-btn hi-btn--ghost hi-btn--small" onClick={() => setWorkspace('office')}>
                Open Office <Icon name="chevron-right" size={14} />
              </button>
            </div>
          ) : (
            <table className="hi-recent-table">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">Workspace</th>
                  <th scope="col">Opened</th>
                </tr>
              </thead>
              <tbody>
                {recent.slice(0, 6).map((item) => (
                  <tr key={`${item.workspace}-${item.path}`}>
                    <td>
                      <button
                        type="button"
                        className="hi-recent-file"
                        onClick={() => openFile(item.workspace, item.path)}
                        title={`Open ${item.name}`}
                      >
                        <Icon name="file" size={14} />
                        <span>{item.name}</span>
                      </button>
                    </td>
                    <td className="hi-recent-workspace">
                      {WORKSPACES.find((ws) => ws.id === item.workspace)?.name || item.workspace}
                    </td>
                    <td className="hi-recent-date">{new Date(item.at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="hi-panel hi-system" aria-labelledby="hi-system-heading">
          <div className="hi-panel-head">
            <div>
              <div className="hi-kicker">System</div>
              <h2 id="hi-system-heading" className="hi-panel-title">
                Readiness
              </h2>
            </div>
            <span className={`hi-status ${available > 0 ? 'is-ready' : ''}`}>
              <span className={`engine-dot ${available > 0 ? 'ok' : ''}`} />
              {paths?.desktop ? 'Desktop app' : 'Browser preview'}
            </span>
          </div>
          <dl className="hi-system-list">
            <div>
              <dt>Engines ready</dt>
              <dd>
                {enginesLoading ? 'Checking…' : engines.length ? `${available} of ${engines.length}` : 'No engine data'}
              </dd>
            </div>
            <div>
              <dt>Appearance</dt>
              <dd>{themeLabel || '—'}</dd>
            </div>
            <div>
              <dt>Workspace folder</dt>
              <dd className="hi-truncate" title={paths?.dataDir || ''}>
                {paths?.dataDir || 'Not reported'}
              </dd>
            </div>
          </dl>
          <div className="hi-system-actions">
            <button type="button" className="hi-btn hi-btn--ghost hi-btn--small" onClick={() => openOverlay('engines')}>
              <Icon name="cpu" size={14} /> Engine readiness
            </button>
            <button type="button" className="hi-btn hi-btn--ghost hi-btn--small" onClick={() => openOverlay('settings')}>
              <Icon name="settings" size={14} /> Settings
            </button>
          </div>
        </section>
      </section>

      {inspecting && (
        <WorkspaceInspector
          workspace={inspecting}
          fileCount={inspectCount}
          onClose={closeInspector}
          onEnter={enterWorkspace}
          onNavigate={navigateInspector}
        />
      )}
    </div>
  );
}
