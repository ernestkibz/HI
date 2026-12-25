import { WORKSPACES, THEMES } from '../lib/types';
import { useApp } from '../lib/context';
import { Icon, WORKSPACE_ICONS } from '../components/Icon';

export default function Home() {
  const { setWorkspace, recent, openFile, engines, paths, openOverlay, prefs } = useApp();
  const available = engines.filter((engine) => engine.available).length;
  const themeLabel = THEMES.find((theme) => theme.id === prefs.theme)?.label;

  return (
    <div className="home">
      <section className="home-hero">
        <div className="hero-copy">
          <div className="eyebrow">HI · Unified Professional Workspace</div>
          <h1 className="serif">One workspace for seven professions.</h1>
          <p>
            HI is one independently engineered workspace with seven connected professional environments. Pick a workspace to
            write, calculate, read, draw, model, research, train or operate your local services. HI-owned engines for
            PDF, code editing, diagrams, models and clinical simulation are planned in upcoming sprints.
          </p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => setWorkspace('office')}>
              <Icon name="office" size={15} /> Open Office
            </button>
            <button className="btn" onClick={() => openOverlay('palette')}>
              <Icon name="search" size={15} /> Search and commands <kbd>Ctrl K</kbd>
            </button>
          </div>
        </div>
        <div className="hero-card">
          <div className="hero-card-head">
            <div className="brand-mark">HI</div>
            <div>
              <strong>System</strong>
              <span className="muted small-text">{paths?.desktop ? 'Desktop app' : 'Browser preview'}</span>
            </div>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value">{engines.length ? `${available}/${engines.length}` : '—'}</span>
            <span className="muted small-text">engines ready on this device</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value">7</span>
            <span className="muted small-text">unified workspaces</span>
          </div>
          <button className="btn ghost small" onClick={() => openOverlay('engines')}>
            <Icon name="cpu" size={14} /> Engine readiness
          </button>
        </div>
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2 className="serif">Workspaces</h2>
          <span className="muted small-text">{themeLabel ? themeLabel : ''}</span>
        </div>
        <div className="workspace-grid">
          {WORKSPACES.map((item) => (
            <button key={item.id} className="workspace-card" onClick={() => setWorkspace(item.id)}>
              <div className="workspace-card-head">
                <span className="workspace-card-icon">
                  <Icon name={WORKSPACE_ICONS[item.id]} size={20} />
                </span>
                <span className="workspace-card-arrow">
                  <Icon name="chevron-right" size={16} />
                </span>
              </div>
              <h3>{item.name}</h3>
              <p>{item.tagline}</p>
              <div className="workspace-card-projects">
                {item.projects.slice(0, 3).map((project) => (
                  <span key={project} className="chip static tiny">{project}</span>
                ))}
                {item.projects.length > 3 && <span className="chip static tiny">+{item.projects.length - 3}</span>}
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="home-lower">
        <div className="home-panel">
          <div className="section-head">
            <h2 className="serif">Recent work</h2>
            <span className="muted small-text">{recent.length} files</span>
          </div>
          {recent.length === 0 ? (
            <p className="muted">
              Files you open in any workspace appear here. Create a document in Office or import a PDF to begin.
            </p>
          ) : (
            <div className="recent-list">
              {recent.slice(0, 8).map((item) => (
                <button key={`${item.workspace}-${item.path}`} className="recent-row" onClick={() => openFile(item.workspace, item.path)}>
                  <Icon name={WORKSPACE_ICONS[item.workspace] || 'file'} size={16} />
                  <span className="recent-name">{item.name}</span>
                  <span className="recent-workspace">{WORKSPACES.find((w) => w.id === item.workspace)?.name}</span>
                  <span className="muted small-text">{new Date(item.at).toLocaleDateString()}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="home-panel">
          <div className="section-head">
            <h2 className="serif">Getting started</h2>
          </div>
          <ol className="start-list">
            <li>
              <strong>Open a workspace</strong>
              <span>Each workspace has focused tools and shared file management.</span>
            </li>
            <li>
              <strong>Import or create files</strong>
              <span>Imported files stay in the workspace folder on this device.</span>
            </li>
            <li>
              <strong>Use the engines</strong>
              <span>HI-owned engines are planned; prohibited prototype dependencies were removed in Sprint S0.</span>
            </li>
            <li>
              <strong>Check Help</strong>
              <span>Press F1 in any workspace for context help and current limits.</span>
            </li>
          </ol>
          <div className="hero-actions">
            <button className="btn small" onClick={() => openFile('office', undefined, 'document')}>
              <Icon name="plus" size={13} /> Open Office documents
            </button>
            <button className="btn ghost small" onClick={() => openOverlay('settings')}>
              <Icon name="settings" size={13} /> Appearance and settings
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
