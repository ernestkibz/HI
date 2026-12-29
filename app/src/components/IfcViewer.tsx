import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { fileExt } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { parseIfcModel, searchIfcElements, type IfcElement, type IfcModel, type IfcSpatialNode } from '../lib/ifc-model';

function TreeNode({
  node, depth, selectedStorey, onSelectStorey,
}: {
  node: IfcSpatialNode;
  depth: number;
  selectedStorey: number | null;
  onSelectStorey: (id: number | null) => void;
}) {
  const label = node.class.replace(/^IFC/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  return (
    <div className="ifc-node" style={{ marginLeft: depth * 12 }}>
      <button
        className={`ifc-node-row ${selectedStorey === node.stepId ? 'active' : ''}`}
        onClick={() => onSelectStorey(node.class === 'IFCBUILDINGSTOREY' ? node.stepId : selectedStorey)}
        title={`${label}: ${node.name}`}
      >
        <strong>{node.name}</strong>
        <small>
          {label}
          {node.elevation !== null ? ` · ${node.elevation.toFixed(2)}` : ''}
          {node.elementIds.length ? ` · ${node.elementIds.length} elements` : ''}
        </small>
      </button>
      {node.children.map((child) => (
        <TreeNode key={child.stepId} node={child} depth={depth + 1} selectedStorey={selectedStorey} onSelectStorey={onSelectStorey} />
      ))}
    </div>
  );
}

export function IfcViewer() {
  const { filesByWorkspace, notify } = useApp();
  const available = useMemo(
    () => (filesByWorkspace['architecture-drawing'] ?? [])
      .filter((entry) => !entry.isDir && fileExt(entry.path) === 'ifc')
      .map((entry) => entry.path),
    [filesByWorkspace],
  );
  const [path, setPath] = useState('');
  const [model, setModel] = useState<IfcModel | null>(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [className, setClassName] = useState('');
  const [property, setProperty] = useState('');
  const [storey, setStorey] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    setPath((current) => (current && available.includes(current) ? current : available[0] ?? ''));
  }, [available]);

  useEffect(() => {
    if (!path) {
      setModel(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    workspaceStore.readText('architecture-drawing', path)
      .then((content) => {
        if (cancelled) return;
        setModel(parseIfcModel(content));
        setSelected(null);
        setStorey(null);
        setText('');
        setClassName('');
        setProperty('');
      })
      .catch((error) => {
        if (!cancelled) {
          setModel(null);
          notify('error', 'IFC could not be opened', String(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [path, notify]);

  const filtered = useMemo(() => {
    if (!model) return [];
    const base = searchIfcElements(model.elements, { text, className, property });
    return storey === null ? base : base.filter((element) => element.storeyId === storey);
  }, [model, text, className, property, storey]);

  const element: IfcElement | undefined = filtered.find((item) => item.stepId === selected) ?? undefined;

  return (
    <div className="ifc-viewer">
      <div className="dxf-toolbar">
        <select value={path} onChange={(event) => setPath(event.target.value)} aria-label="IFC file">
          <option value="">Choose an IFC file</option>
          {available.map((item) => (
            <option key={item} value={item}>{item.split('/').pop()}</option>
          ))}
        </select>
        {model && (
          <>
            <span className="chip static">{model.schema}</span>
            <span className="chip static">length {model.units.length}</span>
            <span className="chip static">{model.elements.length} elements</span>
            <span className="chip static">{model.entityCount} entities</span>
          </>
        )}
      </div>

      {!path ? (
        <div className="viewer-empty">
          <div className="viewer-empty-card">
            <strong>No IFC model in this workspace</strong>
            <p>Choose an IFC file above, or import an IFC2x3, IFC4 or IFC4.3 STEP file from the workspace panel.</p>
            <div className="viewer-empty-formats">
              <span>IFC2x3</span>
              <span>IFC4</span>
              <span>IFC4.3</span>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="viewer-empty">
          <div className="viewer-empty-card">
            <strong>Reading IFC…</strong>
            <p>The spatial tree and properties appear when the model has been read.</p>
          </div>
        </div>
      ) : model ? (
        <div className="ifc-body">
          <aside className="ifc-tree">
            <div className="eyebrow">Spatial structure</div>
            {model.tree.map((node) => (
              <TreeNode key={node.stepId} node={node} depth={0} selectedStorey={storey} onSelectStorey={setStorey} />
            ))}
            <div className="eyebrow">Units</div>
            <dl className="model-stats">
              <dt>Length</dt><dd>{model.units.length}</dd>
              <dt>Area</dt><dd>{model.units.area}</dd>
              <dt>Volume</dt><dd>{model.units.volume}</dd>
              <dt>Angle</dt><dd>{model.units.angle}</dd>
            </dl>
            <div className="eyebrow">File header</div>
            <dl className="model-stats">
              <dt>File</dt><dd>{model.header.fileName}</dd>
              <dt>Timestamp</dt><dd>{model.header.timeStamp}</dd>
              <dt>Author</dt><dd>{model.header.author}</dd>
              <dt>System</dt><dd>{model.header.originatingSystem}</dd>
            </dl>
            <div className="eyebrow">Class counts</div>
            <div className="chip-row">
              {Object.entries(model.counts).sort((a, b) => b[1] - a[1]).map(([type, count]) => (
                <button
                  key={type}
                  className={`chip ${className === type ? 'active' : ''}`}
                  onClick={() => setClassName(className === type ? '' : type)}
                >
                  {type.replace(/^IFC/, '')} {count}
                </button>
              ))}
            </div>
          </aside>

          <aside className="ifc-list">
            <div className="eyebrow">Elements</div>
            <input
              type="search"
              placeholder="Search name, class, GlobalId"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <input
              type="search"
              placeholder="Property name or value"
              value={property}
              onChange={(event) => setProperty(event.target.value)}
            />
            {storey !== null && (
              <button className="btn ghost small" onClick={() => setStorey(null)}>Clear storey filter</button>
            )}
            <span className="muted small-text">{filtered.length} of {model.elements.length}</span>
            <div className="dxf-entity-list">
              {filtered.map((item) => (
                <button
                  key={item.stepId}
                  className={selected === item.stepId ? 'active' : ''}
                  onClick={() => setSelected(item.stepId)}
                >
                  <strong>{item.name || '(unnamed)'}</strong>
                  <span>{item.class.replace(/^IFC/, '')}{item.storeyName ? ` · ${item.storeyName}` : ''}</span>
                </button>
              ))}
            </div>
          </aside>

          <aside className="ifc-properties">
            {element ? (
              <>
                <div className="eyebrow">Element</div>
                <dl className="model-stats">
                  <dt>Class</dt><dd>{element.class}</dd>
                  <dt>GlobalId</dt><dd>{element.globalId}</dd>
                  <dt>Name</dt><dd>{element.name || '—'}</dd>
                  <dt>Description</dt><dd>{element.description || '—'}</dd>
                  <dt>Object type</dt><dd>{element.objectType || '—'}</dd>
                  <dt>Predefined</dt><dd>{element.predefinedType || '—'}</dd>
                  <dt>Tag</dt><dd>{element.tag || '—'}</dd>
                  <dt>Storey</dt><dd>{element.storeyName || '—'}</dd>
                </dl>
                {element.materials.length > 0 && (
                  <>
                    <div className="eyebrow">Materials</div>
                    <ul className="ifc-plain">
                      {element.materials.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  </>
                )}
                {element.classifications.length > 0 && (
                  <>
                    <div className="eyebrow">Classification</div>
                    <ul className="ifc-plain">
                      {element.classifications.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  </>
                )}
                {element.propertySets.map((set, index) => (
                  <div key={`${set.name}-${index}`}>
                    <div className="eyebrow">{set.kind === 'qto' ? 'Quantities' : 'Property set'}: {set.name}</div>
                    <dl className="model-stats">
                      {set.properties.map((propertyItem) => (
                        <div key={propertyItem.name}>
                          <dt>{propertyItem.name}</dt><dd>{propertyItem.value || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
                {element.propertySets.length === 0 && (
                  <p className="muted small-text">No property sets attached to this element.</p>
                )}
              </>
            ) : (
              <p className="muted small-text">Select an element to inspect its properties.</p>
            )}
          </aside>
        </div>
      ) : (
        <div className="engine-unavailable">Choose an IFC file to inspect.</div>
      )}
    </div>
  );
}
