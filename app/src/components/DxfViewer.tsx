import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { fileExt } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { dxfColor, parseDxf, renderDxfSvg, type DxfDocument } from '../lib/dxf';

export function DxfViewer() {
  const { filesByWorkspace, notify } = useApp();
  const available = useMemo(
    () => (filesByWorkspace['architecture-drawing'] ?? [])
      .filter((entry) => !entry.isDir && fileExt(entry.path) === 'dxf')
      .map((entry) => entry.path),
    [filesByWorkspace],
  );
  const [path, setPath] = useState('');
  const [document, setDocument] = useState<DxfDocument | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPath((current) => current && available.includes(current) ? current : available[0] ?? '');
  }, [available]);

  useEffect(() => {
    if (!path) {
      setDocument(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    workspaceStore.readText('architecture-drawing', path)
      .then((text) => {
        if (cancelled) return;
        setDocument(parseDxf(text));
        setHidden([]);
        setSelectedIndex(-1);
      })
      .catch((error) => {
        if (!cancelled) {
          setDocument(null);
          notify('error', 'DXF could not be opened', String(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [path, notify]);

  const toggleLayer = (name: string) => setHidden((current) =>
    current.includes(name) ? current.filter((item) => item !== name) : [...current, name]);

  const selected = document && selectedIndex >= 0 ? document.entities[selectedIndex] : null;

  return (
    <div className="dxf-viewer">
      <div className="dxf-toolbar">
        <select value={path} onChange={(event) => setPath(event.target.value)}>
          <option value="">Choose a DXF file</option>
          {available.map((item) => <option key={item} value={item}>{item.split('/').pop()}</option>)}
        </select>
        {document && (
          <>
            <span className="chip static">{document.version}</span>
            <span className="chip static">{document.unitLabel}</span>
            <span className="muted small-text">
              {document.entities.length} entities · extents {Math.round(document.extents.maxX - document.extents.minX)} × {Math.round(document.extents.maxY - document.extents.minY)}
            </span>
          </>
        )}
      </div>

      {!path ? (
        <div className="engine-unavailable">
          <strong>No DXF drawing in this workspace</strong>
          <p>Import an ASCII DXF file in the Architecture workspace to inspect it here.</p>
        </div>
      ) : loading ? (
        <div className="engine-unavailable">Reading DXF…</div>
      ) : document ? (
        <div className="dxf-body">
          <aside className="dxf-layers">
            <div className="eyebrow">Layers</div>
            {[{ name: '0', color: 7, linetype: 'Continuous', visible: true }, ...document.layers.filter((layer) => layer.name !== '0')].map((layer) => (
              <label key={layer.name} className="dxf-layer-row">
                <input
                  type="checkbox"
                  checked={!hidden.includes(layer.name)}
                  onChange={() => toggleLayer(layer.name)}
                />
                <span className="dxf-swatch" style={{ background: dxfColor(layer.color) }} />
                <span>{layer.name}</span>
                <small>{layer.linetype}</small>
              </label>
            ))}
            <div className="eyebrow dxf-counts-title">Entity counts</div>
            <div className="chip-row">
              {Object.entries(document.counts).map(([type, count]) => (
                <span key={type} className="chip static">{type} {count}</span>
              ))}
            </div>
            {document.unsupported.length > 0 && (
              <p className="muted small-text">Reported without rendering: {document.unsupported.join(', ')}</p>
            )}
          </aside>

          <div className="dxf-canvas" dangerouslySetInnerHTML={{ __html: renderDxfSvg(document, hidden) }} />

          <aside className="dxf-properties">
            <div className="eyebrow">Entities</div>
            <div className="dxf-entity-list">
              {document.entities.map((entity, index) => (
                <button
                  key={`${entity.type}-${index}`}
                  className={selectedIndex === index ? 'active' : ''}
                  onClick={() => setSelectedIndex(index)}
                >
                  <strong>{entity.type}</strong>
                  <span>{entity.layer}</span>
                </button>
              ))}
            </div>
            {selected && (
              <div className="dxf-selected">
                <div className="eyebrow">Selected</div>
                <dl>
                  <dt>Type</dt><dd>{selected.type}</dd>
                  <dt>Layer</dt><dd>{selected.layer}</dd>
                  <dt>Colour</dt><dd>{selected.color}</dd>
                  {selected.x !== undefined && <><dt>X</dt><dd>{selected.x}</dd></>}
                  {selected.y !== undefined && <><dt>Y</dt><dd>{selected.y}</dd></>}
                  {selected.radius !== undefined && <><dt>Radius</dt><dd>{selected.radius}</dd></>}
                  {selected.text !== undefined && <><dt>Text</dt><dd>{selected.text}</dd></>}
                  {selected.closed !== undefined && <><dt>Closed</dt><dd>{selected.closed ? 'Yes' : 'No'}</dd></>}
                </dl>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="engine-unavailable">Choose a DXF file to inspect.</div>
      )}
    </div>
  );
}
