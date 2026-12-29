import { useEffect, useMemo } from 'react';
import { FileExplorer } from '../components/FileExplorer';
import { EmptyState, StatusPill } from '../components/Common';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { fileExt } from '../lib/backend';
import { useApp } from '../lib/context';
import { DxfViewer } from '../components/DxfViewer';
import { CadEditor } from '../components/CadEditor';

const MODEL_EXTENSIONS = ['ifc', '3dm', 'dxf'];

export default function Architecture() {
  const { filesByWorkspace, openRequest, consumeOpenRequest, notify, engines } = useApp();
  const [moduleId, setModuleId] = useWorkspaceModule('architecture-drawing', 'models');
  const activeModule = resolveModule('architecture-drawing', moduleId);

  const files = filesByWorkspace['architecture-drawing'] || [];
  const models = useMemo(
    () => files.filter((f) => !f.isDir && MODEL_EXTENSIONS.includes(fileExt(f.path))),
    [files],
  );
  const engineeringEngines = engines.filter((engine) => engine.workspace === 'architecture-drawing');

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'architecture-drawing') {
      consumeOpenRequest();
    }
  }, [openRequest, consumeOpenRequest]);

  return (
    <div className="workspace">
      <div className="ws-sidebar">
        <FileExplorer
          workspace="architecture-drawing"
          onOpen={(target) => {
            if (!MODEL_EXTENSIONS.includes(fileExt(target))) {
              notify('info', 'Model files only', 'Import .ifc, .3dm or .dxf files. Other files stay in the workspace list.');
            }
          }}
          activePath={null}
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Model exchange</div>
          <p>HI-owned DXF viewing (open the DXF file) and the 2D CAD editor (Drafting → CAD editor) are available now. HI-owned IFC and 3DM engines are still planned.</p>
          {models.length > 0 && (
            <div className="chip-row">
              {models.slice(0, 5).map((model) => (
                <span key={model.path} className="chip static">{model.name}</span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="ws-main">
        <WorkspaceModuleBar
          workspace="architecture-drawing"
          modules={WORKSPACE_MODULES['architecture-drawing']}
          active={moduleId}
          onSelect={setModuleId}
          meta={<span className="tool-tabs-info">{models.length} model files in workspace</span>}
        />
        {moduleId !== 'models' && moduleId !== 'dxf' && moduleId !== 'cad' && (
          <div className="tool-surface model-surface">
            <ModulePlaceholder
              workspace="architecture-drawing"
              module={activeModule}
              note={
                <p className="muted small-text">
                  Model files imported into this workspace stay listed in the file explorer for when the
                  HI-owned engine for this area is built.
                </p>
              }
            />
          </div>
        )}
        {moduleId === 'dxf' && (
          <div className="tool-surface model-surface dxf-surface">
            <DxfViewer />
          </div>
        )}
        {moduleId === 'cad' && (
          <div className="tool-surface model-surface dxf-surface">
            <CadEditor />
          </div>
        )}
        {moduleId === 'models' && <div className="tool-surface model-surface">
          <div className="engine-unavailable">
            <strong>Model inspection — not yet available</strong>
            <p>
              The HI-owned DXF viewer and 2D CAD editor handle DXF files now; HI-owned IFC and 3DM
              inspection engines are still planned.{' '}
              <code>ifcopenshell</code> and <code>rhino3dm</code> are prohibited reference-project
              libraries and have been removed in Sprint S0. You can import and store model files in
              this workspace now; inspection will work once the HI engines are built.
            </p>
            {models.length > 0 && (
              <div className="chip-row">
                <span className="muted small-text">{models.length} model file{models.length === 1 ? '' : 's'} in workspace:</span>
                {models.map((model) => (
                  <span key={model.path} className="chip static">{model.name}</span>
                ))}
              </div>
            )}
          </div>
        </div>}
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
        <h3>Engines</h3>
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
