import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileExplorer } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { fileExt } from '../lib/backend';
import { engineAdapter } from '../lib/platform';
import { useApp } from '../lib/context';
import type { ModelInspection, SidecarEngineId } from '../lib/types';

const MODEL_EXTENSIONS = ['ifc', '3dm', 'dxf'];

export default function Architecture() {
  const { filesByWorkspace, openRequest, consumeOpenRequest, notify, engines, addRecent } = useApp();
  const [path, setPath] = useState<string | null>(null);
  const [inspection, setInspection] = useState<ModelInspection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [error, setError] = useState('');

  const files = filesByWorkspace['architecture-drawing'] || [];
  const models = useMemo(
    () => files.filter((f) => !f.isDir && MODEL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );
  const engineeringEngines = engines.filter((engine) => engine.workspace === 'architecture-drawing');

  const inspect = useCallback(
    async (target: string) => {
      setInspecting(true);
      setError('');
      setInspection(null);
      try {
        const result = await engineAdapter.inspectModel('architecture-drawing', target);
        setInspection(result);
        addRecent('architecture-drawing', target);
      } catch (err) {
        setError(String(err));
      } finally {
        setInspecting(false);
      }
    },
    [addRecent],
  );

  const openModel = (target: string) => {
    if (!MODEL_EXTENSIONS.includes(fileExt(target))) return;
    setPath(target);
    inspect(target);
  };

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'architecture-drawing') {
      if (openRequest.path) {
        if (MODEL_EXTENSIONS.includes(fileExt(openRequest.path))) {
          setPath(openRequest.path);
          inspect(openRequest.path);
        } else {
          notify('info', 'Not a model file', 'Architecture Drawing inspects .ifc, .3dm and .dxf files.');
        }
      }
      consumeOpenRequest();
    }
  }, [openRequest, consumeOpenRequest, inspect, notify]);

  const launch = async (engineId: SidecarEngineId, label: string) => {
    if (!path) return;
    try {
      await engineAdapter.launchSidecar(engineId, 'architecture-drawing', path);
      notify('success', `${label} started`, path);
    } catch (err) {
      notify('error', `Could not start ${label}`, String(err));
    }
  };

  const librecad = engineeringEngines.find((e) => e.id === 'librecad');
  const freecad = engineeringEngines.find((e) => e.id === 'freecad');
  const canLibreCad = path && fileExt(path) === 'dxf' && librecad?.available;
  const canFreeCad = path && freecad?.available;

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <FileExplorer
          workspace="architecture-drawing"
          onOpen={(target) => {
            if (MODEL_EXTENSIONS.includes(fileExt(target))) openModel(target);
            else notify('info', 'Model files only', 'Import .ifc, .3dm or .dxf files to inspect them here. Other files stay in the workspace list.');
          }}
          activePath={path}
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Model exchange</div>
          <p>HI inspects IFC and 3DM models with the upstream IfcOpenShell and rhino3dm engines. DXF files get a fast entity summary.</p>
          {models.length > 0 && (
            <div className="chip-row">
              {models.slice(0, 5).map((model) => (
                <button key={model.path} className="chip" onClick={() => openModel(model.path)}>
                  {model.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="ws-main">
        <div className="tool-tabs">
          <div className="tool-tab active">
            <Icon name="cube" size={15} /> Model review
          </div>
          <div className="tool-tabs-info">
            {path ? `${models.length} models in workspace · viewing ${path.split('/').pop()}` : `${models.length} models in workspace`}
          </div>
        </div>
        <div className="tool-surface model-surface">
          {!path && (
            <EmptyState
              icon="cube"
              title="Inspect a BIM or CAD model"
              text="Import an .ifc, .3dm or .dxf file with the upload button in the file list, then select it to review storeys, spaces, element counts and layers."
            />
          )}
          {path && (
            <div className="model-view">
              <div className="model-head">
                <div>
                  <div className="eyebrow">Model review</div>
                  <h2 className="serif">{path}</h2>
                </div>
                <div className="toolbar-group">
                  {canLibreCad && (
                    <button className="btn ghost small" onClick={() => launch('librecad', 'LibreCAD')}>
                      <Icon name="external" size={13} /> Open in LibreCAD
                    </button>
                  )}
                  {canFreeCad && (
                    <button className="btn ghost small" onClick={() => launch('freecad', 'FreeCAD')}>
                      <Icon name="external" size={13} /> Open in FreeCAD
                    </button>
                  )}
                  <button className="btn primary small" onClick={() => inspect(path)} disabled={inspecting}>
                    <Icon name="refresh" size={13} /> {inspecting ? 'Inspecting…' : 'Inspect again'}
                  </button>
                </div>
              </div>

              {inspecting && (
                <div className="engine-waiting">
                  <div className="spinner" />
                  Running the model engine…
                </div>
              )}
              {error && !inspecting && (
                <div className="error-card">
                  <strong>Inspection failed</strong>
                  <p>{error}</p>
                </div>
              )}
              {inspection && !inspecting && (
                <div className="model-result">
                  <div className="inspect-hero">
                    <div className="inspect-badge">
                      <Icon name="cpu" size={18} />
                      <div>
                        <div className="eyebrow">Engine</div>
                        <strong>{inspection.engine}</strong>
                      </div>
                    </div>
                    <div className="inspect-stat">
                      <span className="eyebrow">Format</span>
                      <strong>{inspection.kind.toUpperCase()}</strong>
                    </div>
                    {inspection.schema && (
                      <div className="inspect-stat">
                        <span className="eyebrow">Schema</span>
                        <strong>{inspection.schema}</strong>
                      </div>
                    )}
                    {inspection.units && (
                      <div className="inspect-stat">
                        <span className="eyebrow">Units</span>
                        <strong>{inspection.units}</strong>
                      </div>
                    )}
                    {inspection.entityCount != null && (
                      <div className="inspect-stat">
                        <span className="eyebrow">Entities</span>
                        <strong>{inspection.entityCount}</strong>
                      </div>
                    )}
                  </div>

                  {(inspection.summary?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Element summary</h3>
                      <div className="stat-grid">
                        {inspection.summary!.map((item) => (
                          <div className="stat-card" key={item.label}>
                            <span className="stat-value">{item.count}</span>
                            <span className="stat-label">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {(inspection.details?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Properties</h3>
                      <dl className="meta-list inline">
                        {inspection.details!.map((detail) => (
                          <div key={detail.label}>
                            <dt>{detail.label}</dt>
                            <dd>{detail.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}

                  {(inspection.storeys?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Storeys</h3>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Elevation</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inspection.storeys!.map((storey, index) => (
                            <tr key={`${storey.name}-${index}`}>
                              <td>{storey.name}</td>
                              <td>{storey.elevation ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}

                  {(inspection.spaces?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Spaces <span className="muted">({inspection.spaces!.length})</span></h3>
                      <div className="chip-wrap">
                        {inspection.spaces!.map((space, index) => (
                          <span key={`${space}-${index}`} className="chip static">{space}</span>
                        ))}
                      </div>
                    </section>
                  )}

                  {(inspection.layers?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Layers <span className="muted">({inspection.layers!.length})</span></h3>
                      <div className="chip-wrap">
                        {inspection.layers!.map((layer, index) => {
                          const label = typeof layer === 'string' ? layer : layer.name;
                          return (
                            <span key={`${label}-${index}`} className="chip static">
                              {label}
                            </span>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {(inspection.namedObjects?.length || 0) > 0 && (
                    <section className="model-section">
                      <h3>Named objects</h3>
                      <div className="chip-wrap">
                        {inspection.namedObjects!.map((name, index) => (
                          <span key={`${name}-${index}`} className="chip static">{name}</span>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function EngineStatusList({ workspace }: { workspace: string }) {
  const { engines, refreshEngines, enginesLoading } = useApp();
  const list = engines.filter((engine) => engine.workspace === workspace);
  return (
    <div className="engine-list">
      <div className="pane-heading compact">
        <h3>Upstream engines</h3>
        <button className="btn ghost small" onClick={refreshEngines} disabled={enginesLoading}>
          <Icon name="refresh" size={13} /> Check again
        </button>
      </div>
      {list.map((engine) => (
        <div className="engine-row" key={engine.id}>
          <div>
            <strong>{engine.name}</strong>
            <span className="engine-project">{engine.project}</span>
            <span className="engine-detail">{engine.detail}</span>
          </div>
          <StatusPill ok={engine.available} label={engine.available ? (engine.version || 'Available') : 'Not detected'} />
        </div>
      ))}
    </div>
  );
}
